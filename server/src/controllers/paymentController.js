import { paymentService } from '../services/paymentService.js';

export function createPaymentController(service = paymentService) {
  return {
    async createOrder(req, res, next) {
      try {
        const result = await service.createOrder({
          user: req.user,
          planId: req.validatedBody.planId,
          idempotencyKey: req.validatedBody.idempotencyKey,
        });
        res.status(result.statusCode || 201).json({
          success: true,
          reused: Boolean(result.reused),
          order: result.order,
        });
      } catch (error) {
        next(error);
      }
    },

    async verifyPayment(req, res, next) {
      try {
        const result = await service.verifyCheckoutPayment({
          userId: req.user.id,
          ...req.validatedBody,
        });
        res.status(result.statusCode || 200).json({
          success: true,
          activated: Boolean(result.activated),
          alreadyProcessed: Boolean(result.alreadyProcessed),
          message: result.message,
          payment: result.payment,
          membership: result.membership,
        });
      } catch (error) {
        next(error);
      }
    },

    async reportFailure(req, res, next) {
      try {
        const result = await service.reportClientFailure({
          userId: req.user.id,
          ...req.validatedBody,
        });
        res.status(200).json({
          success: true,
          ...result,
        });
      } catch (error) {
        next(error);
      }
    },

    async handleWebhook(req, res, next) {
      try {
        const result = await service.handleWebhook({
          rawBody: req.body,
          signature: req.headers['x-razorpay-signature'],
          eventId: req.headers['x-razorpay-event-id'],
        });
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
        const result = await service.getUserPaymentHistory(req.user.id, {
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
}

export const paymentController = createPaymentController();
