import { planService } from '../services/planService.js';

export const planController = {
  async listPlans(_req, res, next) {
    try {
      const plans = await planService.listActivePlans();
      res.status(200).json({
        success: true,
        plans,
      });
    } catch (error) {
      next(error);
    }
  },

  async getPlanById(req, res, next) {
    try {
      const plan = await planService.getActivePlanById(req.validatedParams.id);
      res.status(200).json({
        success: true,
        plan,
      });
    } catch (error) {
      next(error);
    }
  },
};
