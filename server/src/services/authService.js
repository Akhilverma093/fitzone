import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { sanitizeUser, userRepository } from '../repositories/userRepository.js';
import {
  refreshSessionRepository,
  hashRefreshToken,
} from '../repositories/refreshSessionRepository.js';
import { createSignedCsrfToken } from '../utils/authCookies.js';
import { sendPasswordResetEmail } from './emailService.js';

function generateOpaqueToken() {
  return crypto.randomBytes(48).toString('base64url');
}

function getRefreshTtlMs({ role, rememberMe }) {
  const days = rememberMe
    ? env.REFRESH_REMEMBER_TTL_DAYS
    : env.REFRESH_TOKEN_TTL_DAYS;
  const baseMs = days * 24 * 60 * 60 * 1000;
  if (role === 'admin') {
    const adminCapMs = env.ADMIN_REFRESH_TTL_HOURS * 60 * 60 * 1000;
    return Math.min(baseMs, adminCapMs);
  }
  return baseMs;
}

function getPurgeAt(expiresAt) {
  return new Date(
    expiresAt.getTime() + env.REFRESH_RETENTION_GRACE_DAYS * 24 * 60 * 60 * 1000
  );
}

function signJwt(user, options = env.JWT_ACCESS_EXPIRES_IN) {
  const normalizedOptions =
    typeof options === 'string' ? { expiresIn: options } : options || {};
  const { expiresIn = env.JWT_ACCESS_EXPIRES_IN, sessionId = null } =
    normalizedOptions;

  const tokenVersion =
    Number.isInteger(user?.tokenVersion) && user.tokenVersion >= 0
      ? user.tokenVersion
      : 0;

  const payload = {
    sub: user.id,
    role: user.role,
    tv: tokenVersion,
    type: 'access',
    ...(sessionId ? { sid: sessionId } : {}),
  };

  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn,
    algorithm: 'HS256',
  });
}

function hashResetToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function createAuthService({
  userRepo = userRepository,
  refreshRepo = refreshSessionRepository,
} = {}) {
  return {
    async register({ name, email, phone, password, meta = {} }) {
      const existing = await userRepo.findByEmail(email);
      if (existing) {
        throw new AppError('An account with this email already exists.', 409);
      }

      const passwordHash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);
      const refreshToken = generateOpaqueToken();
      const tokenHash = hashRefreshToken(refreshToken);
      const sessionId = crypto.randomUUID();
      const csrfToken = createSignedCsrfToken({ sessionId });
      const tokenFamily = crypto.randomUUID();
      const now = new Date();
      const ttlMs = getRefreshTtlMs({ role: 'user', rememberMe: false });
      const expiresAt = new Date(now.getTime() + ttlMs);
      const purgeAt = getPurgeAt(expiresAt);

      let created;
      try {
        // Role is strictly assigned as 'user' on self-registration
        created = await userRepo.create({
          name,
          email,
          phone,
          passwordHash,
          role: 'user',
        });
      } catch (err) {
        if (err?.code === 11000) {
          throw new AppError('An account with this email already exists.', 409);
        }
        throw err;
      }

      try {
        await refreshRepo.createSessionAndInitialToken({
          sessionId,
          userId: created.id,
          tokenFamily,
          tokenVersionSnapshot: created.tokenVersion ?? 0,
          tokenHash,
          userAgent: meta.userAgent || '',
          ipAddress: meta.ipAddress || '',
          expiresAt,
          purgeAt,
          now,
        });
      } catch (err) {
        if (typeof refreshRepo.deleteSessionById === 'function') {
          await refreshRepo.deleteSessionById(sessionId).catch(() => {});
        }
        if (typeof userRepo.deleteById === 'function') {
          await userRepo.deleteById(created.id).catch(() => {});
        }
        throw err;
      }

      const token = signJwt(created, {
        expiresIn: env.JWT_ACCESS_EXPIRES_IN,
        sessionId,
      });

      return {
        user: sanitizeUser(created),
        token,
        csrfToken,
        refreshToken,
        cookieMaxAgeMs: ttlMs,
      };
    },

    async login({ email, password, rememberMe = false, meta = {} }) {
      const user = await userRepo.findByEmail(email);
      if (!user) {
        throw new AppError('Invalid email or password.', 401);
      }

      if (!user.isActive) {
        throw new AppError('Your account has been deactivated. Contact support.', 403);
      }

      const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
      if (!isPasswordValid) {
        throw new AppError('Invalid email or password.', 401);
      }

      const refreshToken = generateOpaqueToken();
      const tokenHash = hashRefreshToken(refreshToken);
      const sessionId = crypto.randomUUID();
      const csrfToken = createSignedCsrfToken({ sessionId });
      const tokenFamily = crypto.randomUUID();
      const now = new Date();
      const ttlMs = getRefreshTtlMs({ role: user.role, rememberMe });
      const expiresAt = new Date(now.getTime() + ttlMs);
      const purgeAt = getPurgeAt(expiresAt);

      const freshUser = await userRepo.findById(user.id);
      if (!freshUser) {
        throw new AppError('Invalid email or password.', 401);
      }
      if (!freshUser.isActive) {
        throw new AppError('Your account has been deactivated. Contact support.', 403);
      }

      const freshTokenVersion =
        Number.isInteger(freshUser.tokenVersion) && freshUser.tokenVersion >= 0
          ? freshUser.tokenVersion
          : 0;

      await refreshRepo.createSessionAndInitialToken({
        sessionId,
        userId: freshUser.id,
        tokenFamily,
        tokenVersionSnapshot: freshTokenVersion,
        tokenHash,
        userAgent: meta.userAgent || '',
        ipAddress: meta.ipAddress || '',
        expiresAt,
        purgeAt,
        now,
      });

      let activeUser = freshUser;
      try {
        const postCreateUser = await userRepo.findById(freshUser.id);
        if (!postCreateUser) {
          await refreshRepo.revokeSessionById({
            sessionId,
            userId: freshUser.id,
            now,
            reason: 'admin_deactivated',
          });
          throw new AppError('Invalid email or password.', 401);
        }
        if (!postCreateUser.isActive) {
          await refreshRepo.revokeSessionById({
            sessionId,
            userId: freshUser.id,
            now,
            reason: 'admin_deactivated',
          });
          throw new AppError(
            'Your account has been deactivated. Contact support.',
            403
          );
        }

        const postTokenVersion =
          Number.isInteger(postCreateUser.tokenVersion) &&
          postCreateUser.tokenVersion >= 0
            ? postCreateUser.tokenVersion
            : 0;
        if (postTokenVersion !== freshTokenVersion) {
          await refreshRepo.revokeSessionById({
            sessionId,
            userId: freshUser.id,
            now,
            reason: 'logout_all',
          });
          throw new AppError('Session invalidated. Please log in again.', 401);
        }

        activeUser = postCreateUser;

        await refreshRepo.enforceMaxActiveSessions({
          userId: activeUser.id,
          maxActiveSessions: env.MAX_ACTIVE_SESSIONS_PER_USER,
          currentSessionId: sessionId,
          currentTokenVersion: postTokenVersion,
          now,
        });
      } catch (err) {
        await refreshRepo
          .revokeSessionById({
            sessionId,
            userId: freshUser.id,
            now,
            reason: 'logout',
          })
          .catch(() => {});
        throw err;
      }

      const token = signJwt(activeUser, {
        expiresIn: env.JWT_ACCESS_EXPIRES_IN,
        sessionId,
      });

      return {
        user: sanitizeUser(activeUser),
        token,
        csrfToken,
        refreshToken,
        cookieMaxAgeMs: ttlMs,
      };
    },

  async getCurrentUser(userId) {
    const user = await userRepository.findById(userId);
    if (!user) {
      throw new AppError('User account not found.', 404);
    }
    if (!user.isActive) {
      throw new AppError('Your account has been deactivated.', 403);
    }
    return sanitizeUser(user);
  },

  async forgotPassword({ email }) {
    const genericMessage =
      'If an account exists for that email, password reset instructions have been sent.';

    const user = await userRepository.findByEmail(email);
    if (!user || !user.isActive) {
      return { message: genericMessage };
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashResetToken(rawToken);
    const expiresAt = Date.now() + env.RESET_TOKEN_EXPIRY_MS;

    await userRepository.updateById(user.id, {
      resetPasswordToken: tokenHash,
      resetPasswordExpires: expiresAt,
    });

    const resetUrl = `${env.CLIENT_URL}/reset-password/${rawToken}`;
    await sendPasswordResetEmail({
      to: user.email,
      name: user.name,
      resetUrl,
    });

    return { message: genericMessage };
  },

    async refreshSession({ rawRefreshToken, expectedSessionId = null }) {
      if (!rawRefreshToken || typeof rawRefreshToken !== 'string') {
        throw new AppError('Refresh token is missing.', 401);
      }

      const now = new Date();
      const presentedHash = hashRefreshToken(rawRefreshToken);
      const nextRefreshToken = generateOpaqueToken();
      const nextTokenHash = hashRefreshToken(nextRefreshToken);

      let isLegacyMigration = false;
      let sessionDoc = await refreshRepo.findSessionByCurrentTokenHash(
        presentedHash
      );

      if (!sessionDoc) {
        const replayedSession = await refreshRepo.findSessionByPreviousTokenHash(
          presentedHash
        );
        if (replayedSession) {
          if (
            expectedSessionId &&
            replayedSession.sessionId !== expectedSessionId
          ) {
            const csrfErr = new AppError(
              'CSRF protection: Token does not match active session.',
              403
            );
            csrfErr.preserveCookies = true;
            throw csrfErr;
          }
          await refreshRepo.revokeTokenFamily({
            tokenFamily: replayedSession.tokenFamily,
            now,
            reason: 'reuse_detected',
            reuseDetectedAt: now,
          });
          throw new AppError(
            'Refresh token reuse detected. Session has been revoked.',
            401
          );
        }

        const existingRecord = await refreshRepo.findTokenRecordByHash(
          presentedHash
        );
        if (!existingRecord) {
          throw new AppError('Invalid or expired refresh token.', 401);
        }

        if (expectedSessionId && existingRecord.sessionId !== expectedSessionId) {
          const csrfErr = new AppError(
            'CSRF protection: Token does not match active session.',
            403
          );
          csrfErr.preserveCookies = true;
          throw csrfErr;
        }

        if (existingRecord.usedAt != null) {
          await refreshRepo.revokeTokenFamily({
            tokenFamily: existingRecord.tokenFamily,
            now,
            reason: 'reuse_detected',
            reuseDetectedAt: now,
          });
          throw new AppError(
            'Refresh token reuse detected. Session has been revoked.',
            401
          );
        }

        if (
          existingRecord.revokedAt ||
          !existingRecord.expiresAt ||
          new Date(existingRecord.expiresAt) <= now
        ) {
          throw new AppError('Refresh token has expired or been revoked.', 401);
        }

        const legacySession = await refreshRepo.findSessionById(
          existingRecord.sessionId,
          { includeTokenHashes: true }
        );
        if (
          !legacySession ||
          legacySession.revokedAt ||
          (legacySession.status && legacySession.status !== 'active')
        ) {
          throw new AppError(
            'Session has been revoked. Please log in again.',
            401
          );
        }

        if (
          legacySession.currentTokenHash &&
          legacySession.currentTokenHash !== presentedHash
        ) {
          await refreshRepo.revokeTokenFamily({
            tokenFamily: legacySession.tokenFamily,
            now,
            reason: 'reuse_detected',
            reuseDetectedAt: now,
          });
          throw new AppError(
            'Refresh token reuse detected. Session has been revoked.',
            401
          );
        }

        isLegacyMigration = true;
        sessionDoc = legacySession;
      }

      if (expectedSessionId && sessionDoc.sessionId !== expectedSessionId) {
        const csrfErr = new AppError(
          'CSRF protection: Token does not match active session.',
          403
        );
        csrfErr.preserveCookies = true;
        throw csrfErr;
      }

      if (
        sessionDoc.revokedAt ||
        (sessionDoc.status && sessionDoc.status !== 'active')
      ) {
        throw new AppError('Session has been revoked. Please log in again.', 401);
      }

      if (!sessionDoc.expiresAt || new Date(sessionDoc.expiresAt) <= now) {
        await refreshRepo.revokeSessionById({
          sessionId: sessionDoc.sessionId,
          userId: sessionDoc.userId,
          now,
          reason: 'expired',
        });
        throw new AppError('Session has expired. Please log in again.', 401);
      }

      const user = await userRepo.findById(sessionDoc.userId);
      if (!user) {
        await refreshRepo.revokeSessionById({
          sessionId: sessionDoc.sessionId,
          userId: sessionDoc.userId,
          now,
          reason: 'admin_deactivated',
        });
        throw new AppError('The account for this session no longer exists.', 401);
      }

      if (!user.isActive) {
        await refreshRepo.revokeAllSessionsForUser({
          userId: user.id,
          now,
          reason: 'admin_deactivated',
        });
        throw new AppError('Your account has been deactivated.', 403);
      }

      const currentTokenVersion =
        Number.isInteger(user.tokenVersion) && user.tokenVersion >= 0
          ? user.tokenVersion
          : 0;
      if (sessionDoc.tokenVersionSnapshot !== currentTokenVersion) {
        await refreshRepo.revokeSessionById({
          sessionId: sessionDoc.sessionId,
          userId: user.id,
          now,
          reason: 'logout_all',
        });
        throw new AppError('Session invalidated. Please log in again.', 401);
      }

      let legacyConsumed = false;
      if (isLegacyMigration) {
        const consumedRecord = await refreshRepo.consumeUnusedTokenRecord({
          tokenHash: presentedHash,
          now,
        });
        if (!consumedRecord) {
          await refreshRepo.revokeTokenFamily({
            tokenFamily: sessionDoc.tokenFamily,
            now,
            reason: 'reuse_detected',
            reuseDetectedAt: now,
          });
          throw new AppError(
            'Refresh token reuse detected. Session has been revoked.',
            401
          );
        }
        legacyConsumed = true;
      }

      const rotated = isLegacyMigration
        ? await refreshRepo.upgradeLegacySessionTokenAtomic({
            sessionId: sessionDoc.sessionId,
            nextTokenHash,
            expectedTokenVersion: currentTokenVersion,
            previousTokenHash: presentedHash,
            now,
          })
        : await refreshRepo.rotateSessionTokenAtomic({
            sessionId: sessionDoc.sessionId,
            expectedTokenHash: presentedHash,
            nextTokenHash,
            expectedTokenVersion: currentTokenVersion,
            now,
          });

      if (!rotated) {
        if (legacyConsumed) {
          await refreshRepo
            .restoreUnusedTokenRecord({ tokenHash: presentedHash, usedAt: now })
            .catch(() => {});
        }
        const latestSession = await refreshRepo.findSessionById(
          sessionDoc.sessionId,
          { includeTokenHashes: true }
        );
        if (!latestSession || latestSession.revokedAt) {
          throw new AppError(
            'Session has been revoked. Please log in again.',
            401
          );
        }
        if (
          !latestSession.expiresAt ||
          new Date(latestSession.expiresAt) <= now
        ) {
          await refreshRepo.revokeSessionById({
            sessionId: sessionDoc.sessionId,
            userId: user.id,
            now,
            reason: 'expired',
          });
          throw new AppError('Session has expired. Please log in again.', 401);
        }
        if (latestSession.currentTokenHash !== presentedHash) {
          await refreshRepo.revokeTokenFamily({
            tokenFamily: latestSession.tokenFamily,
            now,
            reason: 'reuse_detected',
            reuseDetectedAt: now,
          });
          throw new AppError(
            'Refresh token reuse detected. Session has been revoked.',
            401
          );
        }
        throw new AppError('Session invalidated. Please log in again.', 401);
      }

      const postRotateUser = await userRepo.findById(user.id);
      if (!postRotateUser) {
        await refreshRepo.revokeSessionById({
          sessionId: sessionDoc.sessionId,
          userId: user.id,
          now,
          reason: 'admin_deactivated',
        });
        throw new AppError('The account for this session no longer exists.', 401);
      }
      if (!postRotateUser.isActive) {
        await refreshRepo.revokeAllSessionsForUser({
          userId: postRotateUser.id,
          now,
          reason: 'admin_deactivated',
        });
        throw new AppError('Your account has been deactivated.', 403);
      }
      const postTokenVersion =
        Number.isInteger(postRotateUser.tokenVersion) &&
        postRotateUser.tokenVersion >= 0
          ? postRotateUser.tokenVersion
          : 0;
      if (postTokenVersion !== currentTokenVersion) {
        await refreshRepo.revokeSessionById({
          sessionId: sessionDoc.sessionId,
          userId: postRotateUser.id,
          now,
          reason: 'logout_all',
        });
        throw new AppError('Session invalidated. Please log in again.', 401);
      }

      const sessionExpiresAt = new Date(sessionDoc.expiresAt);
      const purgeAt = getPurgeAt(sessionExpiresAt);
      let consumedAudit = isLegacyMigration;

      try {
        if (!isLegacyMigration) {
          await refreshRepo.consumeUnusedTokenRecord({
            tokenHash: presentedHash,
            now,
          });
          consumedAudit = true;
        }

        await refreshRepo.createRotatedTokenRecord({
          tokenHash: nextTokenHash,
          rotatedFromHash: presentedHash,
          sessionId: sessionDoc.sessionId,
          tokenFamily: sessionDoc.tokenFamily,
          userId: postRotateUser.id,
          expiresAt: sessionExpiresAt,
          purgeAt,
          now,
        });
      } catch (auditErr) {
        if (consumedAudit) {
          await refreshRepo
            .restoreUnusedTokenRecord({ tokenHash: presentedHash, usedAt: now })
            .catch(() => {});
        }
        await refreshRepo
          .revertRotatedSessionToken({
            sessionId: sessionDoc.sessionId,
            expectedCurrentTokenHash: nextTokenHash,
            previousTokenHash: presentedHash,
            previousLastUsedAt: sessionDoc.lastUsedAt || null,
            wasLegacyNull: isLegacyMigration,
          })
          .catch(() => {});
        throw auditErr;
      }

      const cookieMaxAgeMs = Math.max(
        0,
        sessionExpiresAt.getTime() - now.getTime()
      );
      const csrfToken = createSignedCsrfToken({
        sessionId: sessionDoc.sessionId,
      });
      const token = signJwt(postRotateUser, {
        expiresIn: env.JWT_ACCESS_EXPIRES_IN,
        sessionId: sessionDoc.sessionId,
      });

      return {
        user: sanitizeUser(postRotateUser),
        token,
        csrfToken,
        refreshToken: nextRefreshToken,
        cookieMaxAgeMs,
      };
    },

    async logout(params) {
      if (typeof params === 'string') {
        await userRepo.incrementTokenVersion(params);
        return;
      }

      const {
        userId = null,
        sessionId = null,
        rawRefreshToken = null,
        expectedSessionId = null,
      } = params || {};
      const now = new Date();

      if (sessionId) {
        if (expectedSessionId && sessionId !== expectedSessionId) {
          throw new AppError(
            'CSRF protection: Token does not match active session.',
            403
          );
        }
        await refreshRepo.revokeSessionById({
          sessionId,
          userId,
          now,
          reason: 'logout',
        });
        return;
      }

      if (rawRefreshToken && typeof rawRefreshToken === 'string') {
        const tokenHash = hashRefreshToken(rawRefreshToken);
        const sessionMatch =
          typeof refreshRepo.findSessionByAnyTokenHash === 'function'
            ? await refreshRepo.findSessionByAnyTokenHash(tokenHash)
            : await refreshRepo.findTokenRecordByHash(tokenHash);
        if (sessionMatch) {
          if (expectedSessionId && sessionMatch.sessionId !== expectedSessionId) {
            throw new AppError(
              'CSRF protection: Token does not match active session.',
              403
            );
          }
          await refreshRepo.revokeSessionById({
            sessionId: sessionMatch.sessionId,
            userId: sessionMatch.userId,
            now,
            reason: 'logout',
          });
        }
        return;
      }

      if (userId) {
        await userRepo.incrementTokenVersion(userId);
      }
    },

    async logoutAll(userId) {
      const now = new Date();
      await userRepo.incrementTokenVersion(userId);
      await refreshRepo.revokeAllSessionsForUser({
        userId,
        now,
        reason: 'logout_all',
      });
    },

    async resetPassword({ token, password }) {
      if (!token || typeof token !== 'string' || token.trim().length < 16) {
        throw new AppError('Invalid or expired password reset token.', 400);
      }

      const tokenHash = hashResetToken(token.trim());
      const user = await userRepo.findByResetTokenHash(tokenHash);
      if (!user || !user.isActive) {
        throw new AppError('Invalid or expired password reset token.', 400);
      }

      const passwordHash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);
      const now = new Date();

      const updated = await userRepo.consumeResetTokenAndUpdatePassword({
        userId: user.id,
        tokenHash,
        passwordHash,
        now,
      });
      if (!updated) {
        throw new AppError('Invalid or expired password reset token.', 400);
      }

      await refreshRepo.revokeAllSessionsForUser({
        userId: updated.id,
        now,
        reason: 'password_reset',
      });

      return {
        message: 'Your password has been reset successfully. You can now log in.',
      };
    },
  };
}

export const authService = createAuthService();
