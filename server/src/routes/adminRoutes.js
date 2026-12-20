import { Router } from 'express';
import { adminController } from '../controllers/adminController.js';
import { protect } from '../middlewares/authMiddleware.js';
import { requireRole } from '../middlewares/roleMiddleware.js';
import {
  validateBody,
  validateParams,
  validateQuery,
} from '../middlewares/validateMiddleware.js';
import {
  adminCreatePlanSchema,
  adminEnquiriesQuerySchema,
  adminGrantMembershipSchema,
  adminIdParamSchema,
  adminMembershipsQuerySchema,
  adminPaymentsQuerySchema,
  adminUpdateEnquirySchema,
  adminUpdateMembershipSchema,
  adminUpdatePlanSchema,
  adminUpdateUserSchema,
  adminUsersQuerySchema,
} from '../validators/adminValidator.js';

const router = Router();

router.use(protect, requireRole('admin'));

router.get('/stats', adminController.getStats);

router.get('/users', validateQuery(adminUsersQuerySchema), adminController.listUsers);
router.get(
  '/users/:id',
  validateParams(adminIdParamSchema),
  adminController.getUserDetails
);
router.patch(
  '/users/:id',
  validateParams(adminIdParamSchema),
  validateBody(adminUpdateUserSchema),
  adminController.updateUser
);
router.delete(
  '/users/:id',
  validateParams(adminIdParamSchema),
  adminController.deleteUser
);

router.get(
  '/memberships',
  validateQuery(adminMembershipsQuerySchema),
  adminController.listMemberships
);
router.get(
  '/memberships/:id',
  validateParams(adminIdParamSchema),
  adminController.getMembershipById
);
router.post(
  '/memberships',
  validateBody(adminGrantMembershipSchema),
  adminController.grantMembership
);
router.patch(
  '/memberships/:id',
  validateParams(adminIdParamSchema),
  validateBody(adminUpdateMembershipSchema),
  adminController.updateMembership
);

router.get(
  '/payments',
  validateQuery(adminPaymentsQuerySchema),
  adminController.listPayments
);

router.get('/plans', adminController.listPlans);
router.post('/plans', validateBody(adminCreatePlanSchema), adminController.createPlan);
router.patch(
  '/plans/:id',
  validateParams(adminIdParamSchema),
  validateBody(adminUpdatePlanSchema),
  adminController.updatePlan
);
router.delete(
  '/plans/:id',
  validateParams(adminIdParamSchema),
  adminController.deletePlan
);

router.get(
  '/enquiries',
  validateQuery(adminEnquiriesQuerySchema),
  adminController.listEnquiries
);
router.get(
  '/enquiries/:id',
  validateParams(adminIdParamSchema),
  adminController.getEnquiryById
);
router.patch(
  '/enquiries/:id',
  validateParams(adminIdParamSchema),
  validateBody(adminUpdateEnquirySchema),
  adminController.updateEnquiry
);

export default router;
