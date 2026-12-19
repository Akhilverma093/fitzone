import { Router } from 'express';
import { membershipController } from '../controllers/membershipController.js';
import { protect } from '../middlewares/authMiddleware.js';
import { validateQuery } from '../middlewares/validateMiddleware.js';
import { membershipHistoryQuerySchema } from '../validators/membershipValidator.js';

const router = Router();

router.use(protect);

router.get('/my-current', membershipController.getMyCurrent);

router.get(
  '/my-history',
  validateQuery(membershipHistoryQuerySchema),
  membershipController.getMyHistory
);

export default router;
