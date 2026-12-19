import { Router } from 'express';
import { planController } from '../controllers/planController.js';
import { validateParams, validateQuery } from '../middlewares/validateMiddleware.js';
import { planIdParamSchema, planQuerySchema } from '../validators/planValidator.js';

const router = Router();

router.get('/', validateQuery(planQuerySchema), planController.listPlans);

router.get('/:id', validateParams(planIdParamSchema), planController.getPlanById);

export default router;
