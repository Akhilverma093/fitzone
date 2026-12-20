import { Router } from 'express';
import { contactController } from '../controllers/contactController.js';
import { contactRateLimiter } from '../middlewares/rateLimitMiddleware.js';
import { validateBody } from '../middlewares/validateMiddleware.js';
import { createContactInquirySchema } from '../validators/contactValidator.js';

/**
 * Creates the public contact inquiry router.
 */
export function createContactRoutes({
  limiter = contactRateLimiter,
  controller = contactController,
} = {}) {
  const router = Router();

  router.post(
    '/',
    limiter,
    validateBody(createContactInquirySchema),
    controller.submitInquiry
  );

  return router;
}

export default createContactRoutes();
