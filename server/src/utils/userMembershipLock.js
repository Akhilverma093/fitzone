import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { userRepository } from '../repositories/userRepository.js';
import { AppError } from './AppError.js';

function createLockError(message, statusCode, code, retryAfterSeconds) {
  const err = new AppError(message, statusCode);
  if (code) err.code = code;
  if (retryAfterSeconds) err.retryAfterSeconds = retryAfterSeconds;
  return err;
}

/**
 * Serializes per-user membership mutations via an atomic lease stored on the
 * User document. Replaces multi-document transactions on MongoDB Atlas M0 and
 * automatically recovers from crashed lease owners once leaseExpiresAt lapses.
 */
export async function withUserMembershipLock(
  userId,
  workFn,
  {
    userRepo = userRepository,
    leaseMs = env.MEMBERSHIP_LOCK_LEASE_MS,
    maxWaitMs = env.MEMBERSHIP_LOCK_WAIT_MS,
    retryDelayMs = 35,
    conflictStatusCode = 409,
    nowProvider = () => new Date(),
  } = {}
) {
  const lockId = crypto.randomUUID();
  const startedAtMs = Date.now();
  let acquired = false;
  let checkedUserExistence = false;

  while (!acquired) {
    const now = nowProvider();
    const leaseExpiresAt = new Date(now.getTime() + leaseMs);
    const locked = await userRepo.acquireMembershipLease({
      userId,
      lockId,
      now,
      leaseExpiresAt,
    });
    if (locked) {
      acquired = true;
      break;
    }

    if (!checkedUserExistence) {
      const exists = await userRepo.findById(userId);
      if (!exists) {
        throw new AppError('User account not found.', 404);
      }
      checkedUserExistence = true;
    }

    if (Date.now() - startedAtMs >= maxWaitMs) {
      throw createLockError(
        'Another membership update is currently in progress for this user. Please retry shortly.',
        conflictStatusCode,
        'MEMBERSHIP_LOCK_CONFLICT',
        2
      );
    }

    const jitter = Math.floor(Math.random() * 20);
    await new Promise((resolve) => setTimeout(resolve, retryDelayMs + jitter));
  }

  let heartbeatActive = true;
  const heartbeatIntervalMs = Math.max(50, Math.floor(leaseMs / 3));
  const timer =
    typeof userRepo.renewMembershipLease === 'function'
      ? setInterval(() => {
          if (!heartbeatActive) return;
          const nextExpiry = new Date(nowProvider().getTime() + leaseMs);
          userRepo
            .renewMembershipLease({ userId, lockId, leaseExpiresAt: nextExpiry })
            .catch(() => {});
        }, heartbeatIntervalMs)
      : null;

  if (timer && typeof timer.unref === 'function') {
    timer.unref();
  }

  try {
    return await workFn({ lockId });
  } finally {
    heartbeatActive = false;
    if (timer) clearInterval(timer);
    if (typeof userRepo.releaseMembershipLease === 'function') {
      await userRepo.releaseMembershipLease({ userId, lockId }).catch(() => {});
    }
  }
}
