import { Router } from 'express';
import { userController } from '../controllers/userController.js';
import { protect } from '../middlewares/authMiddleware.js';
import { authRateLimiter } from '../middlewares/rateLimitMiddleware.js';
import { validateBody } from '../middlewares/validateMiddleware.js';
import {
  changePasswordSchema,
  updateUserProfileSchema,
} from '../validators/userValidator.js';

/**
 * Creates the authenticated user profile and password router.
 */
export function createUserRoutes({ changePasswordLimiter = authRateLimiter } = {}) {
  const router = Router();

  router.use(protect);

  router.get('/profile', userController.getProfile);
  router.put(
    '/profile',
    validateBody(updateUserProfileSchema),
    userController.updateProfile
  );
  router.put(
    '/change-password',
    changePasswordLimiter,
    validateBody(changePasswordSchema),
    userController.changePassword
  );

  return router;
}

export default createUserRoutes();
