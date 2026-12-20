import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.NODE_ENV === 'test' ? 1000 : 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many authentication attempts. Please try again later.',
    errors: [],
  },
});

export function createRefreshRateLimiter(max = env.NODE_ENV === 'test' ? 1000 : 60) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      message: 'Too many refresh requests. Please try again shortly.',
      errors: [],
    },
  });
}

export function createLogoutRateLimiter(max = env.NODE_ENV === 'test' ? 1000 : 120) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      message: 'Too many logout requests. Please try again shortly.',
      errors: [],
    },
  });
}

export function createLogoutAllRateLimiter(max = env.NODE_ENV === 'test' ? 1000 : 30) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      message: 'Too many global logout requests. Please try again later.',
      errors: [],
    },
  });
}

export const refreshRateLimiter = createRefreshRateLimiter();
export const logoutRateLimiter = createLogoutRateLimiter();
export const logoutAllRateLimiter = createLogoutAllRateLimiter();

export const paymentRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.NODE_ENV === 'test' ? 1000 : 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many payment requests. Please try again shortly.',
    errors: [],
  },
});

export const contactRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.NODE_ENV === 'test' ? 1000 : 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many contact inquiries sent. Please try again later.',
    errors: [],
  },
});
