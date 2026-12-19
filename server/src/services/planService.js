import { AppError } from '../utils/AppError.js';
import { planRepository } from '../repositories/planRepository.js';

export const planService = {
  async listActivePlans() {
    return planRepository.findActivePlans();
  },

  async getActivePlanById(id) {
    const plan = await planRepository.findActiveById(id);
    if (!plan) {
      throw new AppError('Membership plan not found.', 404);
    }
    return plan;
  },
};
