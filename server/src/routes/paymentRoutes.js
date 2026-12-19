import { Router } from 'express';
import { paymentController } from '../controllers/paymentController.js';
import { protect } from '../middlewares/authMiddleware.js';
import { paymentRateLimiter } from '../middlewares/rateLimitMiddleware.js';
import {
  validateBody,
  validateQuery,
} from '../middlewares/validateMiddleware.js';
import {
  createOrderSchema,
  paymentHistoryQuerySchema,
  reportFailureSchema,
  verifyPaymentSchema,
} from '../validators/paymentValidator.js';

const router = Router();

router.use(protect);

router.post(
  '/create-order',
  paymentRateLimiter,
  validateBody(createOrderSchema),
  paymentController.createOrder
);

router.post(
  '/verify',
  paymentRateLimiter,
  validateBody(verifyPaymentSchema),
  paymentController.verifyPayment
);

router.post(
  '/report-failure',
  paymentRateLimiter,
  validateBody(reportFailureSchema),
  paymentController.reportFailure
);

router.get(
  '/my-history',
  validateQuery(paymentHistoryQuerySchema),
  paymentController.getMyHistory
);

export default router;
