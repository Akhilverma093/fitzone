import { contactService } from '../services/contactService.js';

export function createContactController(service = contactService) {
  return {
    async submitInquiry(req, res, next) {
      try {
        const result = await service.submitInquiry(req.validatedBody);
        res.status(201).json({
          success: true,
          ...result,
        });
      } catch (error) {
        next(error);
      }
    },
  };
}

export const contactController = createContactController();
