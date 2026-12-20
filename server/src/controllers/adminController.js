import { adminService } from '../services/adminService.js';

export function createAdminController(service = adminService) {
  return {
    async getStats(_req, res, next) {
      try {
        const result = await service.getDashboardStats();
        res.status(200).json({
          success: true,
          ...result,
        });
      } catch (error) {
        next(error);
      }
    },

    async listUsers(req, res, next) {
      try {
        const result = await service.listUsers(req.validatedQuery);
        res.status(200).json({
          success: true,
          ...result,
        });
      } catch (error) {
        next(error);
      }
    },

    async getUserDetails(req, res, next) {
      try {
        const result = await service.getUserDetails(req.validatedParams.id);
        res.status(200).json({
          success: true,
          ...result,
        });
      } catch (error) {
        next(error);
      }
    },

    async updateUser(req, res, next) {
      try {
        const user = await service.updateUser(
          req.validatedParams.id,
          req.validatedBody,
          req.user
        );
        res.status(200).json({
          success: true,
          message: 'User updated successfully.',
          user,
        });
      } catch (error) {
        next(error);
      }
    },

    async deleteUser(req, res, next) {
      try {
        const result = await service.deleteUser(req.validatedParams.id, req.user);
        res.status(200).json({
          success: true,
          ...result,
        });
      } catch (error) {
        next(error);
      }
    },

    async listMemberships(req, res, next) {
      try {
        const result = await service.listMemberships(req.validatedQuery);
        res.status(200).json({
          success: true,
          ...result,
        });
      } catch (error) {
        next(error);
      }
    },

    async getMembershipById(req, res, next) {
      try {
        const membership = await service.getMembershipById(req.validatedParams.id);
        res.status(200).json({
          success: true,
          membership,
        });
      } catch (error) {
        next(error);
      }
    },

    async grantMembership(req, res, next) {
      try {
        const result = await service.grantMembership(req.validatedBody, req.user);
        res.status(201).json({
          success: true,
          message: 'Membership granted successfully.',
          ...result,
        });
      } catch (error) {
        next(error);
      }
    },

    async updateMembership(req, res, next) {
      try {
        const membership = await service.updateMembership(
          req.validatedParams.id,
          req.validatedBody,
          req.user
        );
        res.status(200).json({
          success: true,
          message: 'Membership updated successfully.',
          membership,
        });
      } catch (error) {
        next(error);
      }
    },

    async listPayments(req, res, next) {
      try {
        const result = await service.listPayments(req.validatedQuery);
        res.status(200).json({
          success: true,
          ...result,
        });
      } catch (error) {
        next(error);
      }
    },

    async listPlans(_req, res, next) {
      try {
        const plans = await service.listPlans();
        res.status(200).json({
          success: true,
          plans,
        });
      } catch (error) {
        next(error);
      }
    },

    async createPlan(req, res, next) {
      try {
        const plan = await service.createPlan(req.validatedBody);
        res.status(201).json({
          success: true,
          message: 'Membership plan created successfully.',
          plan,
        });
      } catch (error) {
        next(error);
      }
    },

    async updatePlan(req, res, next) {
      try {
        const plan = await service.updatePlan(
          req.validatedParams.id,
          req.validatedBody
        );
        res.status(200).json({
          success: true,
          message: 'Membership plan updated successfully.',
          plan,
        });
      } catch (error) {
        next(error);
      }
    },

    async deletePlan(req, res, next) {
      try {
        const result = await service.deletePlan(req.validatedParams.id);
        res.status(200).json({
          success: true,
          ...result,
        });
      } catch (error) {
        next(error);
      }
    },

    async listEnquiries(req, res, next) {
      try {
        const result = await service.listEnquiries(req.validatedQuery);
        res.status(200).json({
          success: true,
          ...result,
        });
      } catch (error) {
        next(error);
      }
    },

    async getEnquiryById(req, res, next) {
      try {
        const enquiry = await service.getEnquiryById(req.validatedParams.id);
        res.status(200).json({
          success: true,
          enquiry,
        });
      } catch (error) {
        next(error);
      }
    },

    async updateEnquiry(req, res, next) {
      try {
        const enquiry = await service.updateEnquiry(
          req.validatedParams.id,
          req.validatedBody,
          req.user
        );
        res.status(200).json({
          success: true,
          message: 'Contact inquiry updated successfully.',
          enquiry,
        });
      } catch (error) {
        next(error);
      }
    },
  };
}

export const adminController = createAdminController();
