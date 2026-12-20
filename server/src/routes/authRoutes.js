import { Router } from 'express';
import { authController } from '../controllers/authController.js';
import {
  authenticateLogoutSession,
  protect,
} from '../middlewares/authMiddleware.js';
import {
  cookieCsrfProtection,
  requireCsrfProtection,
} from '../middlewares/csrfMiddleware.js';
import {
  authRateLimiter,
  logoutAllRateLimiter,
  logoutRateLimiter,
  refreshRateLimiter,
} from '../middlewares/rateLimitMiddleware.js';
import { validateBody } from '../middlewares/validateMiddleware.js';
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
} from '../validators/authValidator.js';

const router = Router();

router.post(
  '/register',
  authRateLimiter,
  validateBody(registerSchema),
  authController.register
);

router.post(
  '/login',
  authRateLimiter,
  validateBody(loginSchema),
  authController.login
);

router.post(
  '/refresh',
  refreshRateLimiter,
  requireCsrfProtection,
  authController.refresh
);

router.post(
  '/logout',
  logoutRateLimiter,
  cookieCsrfProtection,
  authenticateLogoutSession,
  authController.logout
);

router.post(
  '/logout-all',
  logoutAllRateLimiter,
  cookieCsrfProtection,
  protect,
  authController.logoutAll
);

router.get('/me', protect, authController.me);

router.post(
  '/forgot-password',
  authRateLimiter,
  validateBody(forgotPasswordSchema),
  authController.forgotPassword
);

router.post(
  '/reset-password/:token',
  authRateLimiter,
  validateBody(resetPasswordSchema),
  authController.resetPassword
);

export default router;
