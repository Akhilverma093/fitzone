import bcrypt from 'bcrypt';
import { env } from '../config/env.js';
import { sanitizeUser, userRepository } from '../repositories/userRepository.js';
import { refreshSessionRepository } from '../repositories/refreshSessionRepository.js';
import { AppError } from '../utils/AppError.js';

/**
 * Customer self-service profile and password business logic.
 */
export const userService = {
  async getProfile(userId) {
    const user = await userRepository.findById(userId);
    if (!user) {
      throw new AppError('User account not found.', 404);
    }
    if (!user.isActive) {
      throw new AppError('Account is inactive. Please contact support.', 403);
    }
    return sanitizeUser(user);
  },

  async updateProfile(userId, payload) {
    const existing = await userRepository.findById(userId);
    if (!existing) {
      throw new AppError('User account not found.', 404);
    }
    if (!existing.isActive) {
      throw new AppError('Account is inactive. Please contact support.', 403);
    }

    const updates = {};
    if (payload.name !== undefined) {
      updates.name = payload.name;
    }
    if (payload.phone !== undefined) {
      updates.phone = payload.phone;
    }

    const updated = await userRepository.updateById(userId, updates);
    if (!updated) {
      throw new AppError('User account not found.', 404);
    }

    return sanitizeUser(updated);
  },

  async changePassword(userId, { currentPassword, newPassword }) {
    const user = await userRepository.findByIdWithSecrets(userId);
    if (!user) {
      throw new AppError('User account not found.', 404);
    }
    if (!user.isActive) {
      throw new AppError('Account is inactive. Please contact support.', 403);
    }

    const isCurrentValid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isCurrentValid) {
      throw new AppError('Current password is incorrect.', 400);
    }

    const isSamePassword = await bcrypt.compare(newPassword, user.passwordHash);
    if (isSamePassword) {
      throw new AppError(
        'New password must be different from your current password.',
        400
      );
    }

    const passwordHash = await bcrypt.hash(newPassword, env.BCRYPT_ROUNDS);
    const now = new Date();
    const updated = await userRepository.incrementTokenVersion(userId, {
      passwordHash,
      resetPasswordToken: null,
      resetPasswordExpires: null,
    });

    if (!updated) {
      throw new AppError('User account not found.', 404);
    }

    await refreshSessionRepository.revokeAllSessionsForUser({
      userId,
      now,
      reason: 'password_change',
    });

    return {
      message: 'Password updated successfully.',
      user: sanitizeUser(updated),
    };
  },
};
