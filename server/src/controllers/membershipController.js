import { membershipService } from '../services/membershipService.js';

export const membershipController = {
  async getMyCurrent(req, res, next) {
    try {
      const result = await membershipService.getCurrentMembership(req.user.id);
      res.status(200).json({
        success: true,
        ...result,
      });
    } catch (error) {
      next(error);
    }
  },

  async getMyHistory(req, res, next) {
    try {
      const { page, limit } = req.validatedQuery;
      const result = await membershipService.getMembershipHistory(req.user.id, {
        page,
        limit,
      });
      res.status(200).json({
        success: true,
        ...result,
      });
    } catch (error) {
      next(error);
    }
  },
};
