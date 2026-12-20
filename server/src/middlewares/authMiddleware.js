import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { sanitizeUser, userRepository } from '../repositories/userRepository.js';
import {
  hashRefreshToken,
  refreshSessionRepository,
} from '../repositories/refreshSessionRepository.js';
import { extractRefreshTokenFromRequest } from '../utils/authCookies.js';

export async function protect(req, _res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return next(new AppError('Authentication required. Please log in.', 401));
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return next(new AppError('Authentication token missing.', 401));
    }

    let decoded;
    try {
      decoded = jwt.verify(token, env.JWT_SECRET, {
        algorithms: ['HS256'],
      });
    } catch {
      return next(new AppError('Invalid or expired session token.', 401));
    }

    if (decoded.type && decoded.type !== 'access') {
      return next(new AppError('Invalid or expired session token.', 401));
    }

    const user = await userRepository.findById(decoded.sub);
    if (!user) {
      return next(new AppError('The account for this token no longer exists.', 401));
    }

    if (!user.isActive) {
      return next(new AppError('Your account has been deactivated.', 403));
    }

    const currentTokenVersion =
      Number.isInteger(user.tokenVersion) && user.tokenVersion >= 0
        ? user.tokenVersion
        : 0;
    if (
      !Number.isInteger(decoded.tv) ||
      decoded.tv < 0 ||
      decoded.tv !== currentTokenVersion
    ) {
      return next(
        new AppError(
          'Session has expired or been invalidated. Please log in again.',
          401
        )
      );
    }

    if (decoded.sid !== undefined && decoded.sid !== null) {
      if (typeof decoded.sid !== 'string' || !decoded.sid.trim()) {
        return next(new AppError('Invalid or expired session token.', 401));
      }

      const sessionActive = await refreshSessionRepository.isSessionActive({
        sessionId: decoded.sid,
        userId: user.id,
        expectedTokenVersion: currentTokenVersion,
      });
      if (!sessionActive) {
        return next(
          new AppError(
            'Session has expired or been invalidated. Please log in again.',
            401
          )
        );
      }

      req.authSessionId = decoded.sid;
    } else {
      req.authSessionId = null;
    }

    req.user = sanitizeUser(user);
    return next();
  } catch (error) {
    return next(error);
  }
}

export async function authenticateLogoutSession(req, res, next) {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    return protect(req, res, async (err) => {
      if (!err) {
        return next();
      }

      // Allow logout to proceed via a valid refresh cookie ONLY when the
      // Bearer token has a valid FitZone HS256 signature that merely expired
      // (e.g., 15-minute access token lapsed before clicking Logout).
      const rawRefreshToken = extractRefreshTokenFromRequest(req);
      if (token && rawRefreshToken) {
        try {
          jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
        } catch (verifyErr) {
          if (verifyErr?.name === 'TokenExpiredError') {
            try {
              const decodedExpired = jwt.verify(token, env.JWT_SECRET, {
                algorithms: ['HS256'],
                ignoreExpiration: true,
              });
              if (!decodedExpired.type || decodedExpired.type === 'access') {
                const sessionMatch =
                  await refreshSessionRepository.findSessionByAnyTokenHash(
                    hashRefreshToken(rawRefreshToken)
                  );
                if (
                  sessionMatch &&
                  (!decodedExpired.sid ||
                    sessionMatch.sessionId === decodedExpired.sid)
                ) {
                  req.logoutRefreshToken = rawRefreshToken;
                  req.authSessionId = sessionMatch.sessionId;
                  return next();
                }
              }
            } catch {
              // Fall through to original protect error
            }
          }
        }
      }

      return next(err);
    });
  }

  const rawRefreshToken = extractRefreshTokenFromRequest(req);
  if (rawRefreshToken) {
    req.logoutRefreshToken = rawRefreshToken;
    req.authSessionId = null;
    return next();
  }

  return next(new AppError('Authentication required. Please log in.', 401));
}
