import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { sanitizeUser, userRepository } from '../repositories/userRepository.js';
import { sendPasswordResetEmail } from './emailService.js';

function signJwt(user, expiresIn = env.JWT_EXPIRES_IN) {
  return jwt.sign(
    { sub: user.id, role: user.role },
    env.JWT_SECRET,
    { expiresIn }
  );
}

function hashResetToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export const authService = {
  async register({ name, email, phone, password }) {
    const existing = await userRepository.findByEmail(email);
    if (existing) {
      throw new AppError('An account with this email already exists.', 409);
    }

    const passwordHash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);
    // Role is strictly assigned as 'user' on self-registration
    const created = await userRepository.create({
      name,
      email,
      phone,
      passwordHash,
      role: 'user',
    });

    const token = signJwt(created);
    return {
      user: sanitizeUser(created),
      token,
    };
  },

  async login({ email, password, rememberMe = false }) {
    const user = await userRepository.findByEmail(email);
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

    const expiresIn = rememberMe ? '30d' : env.JWT_EXPIRES_IN;
    const token = signJwt(user, expiresIn);

    return {
      user: sanitizeUser(user),
      token,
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

  async resetPassword({ token, password }) {
    if (!token || typeof token !== 'string' || token.trim().length < 16) {
      throw new AppError('Invalid or expired password reset token.', 400);
    }

    const tokenHash = hashResetToken(token.trim());
    const user = await userRepository.findByResetTokenHash(tokenHash);
    if (!user) {
      throw new AppError('Invalid or expired password reset token.', 400);
    }

    const passwordHash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);
    await userRepository.updateById(user.id, {
      passwordHash,
      resetPasswordToken: null,
      resetPasswordExpires: null,
    });

    return {
      message: 'Your password has been reset successfully. You can now log in.',
    };
  },
};
