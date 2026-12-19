import mongoose from 'mongoose';
import { z } from 'zod';

export const createOrderSchema = z
  .object({
    planId: z
      .string({ required_error: 'Plan identifier is required.' })
      .trim()
      .refine(
        (val) => mongoose.Types.ObjectId.isValid(val),
        'Invalid plan identifier format.'
      ),
    idempotencyKey: z
      .string({ required_error: 'Idempotency key is required.' })
      .trim()
      .uuid('Idempotency key must be a valid UUID.'),
  })
  .strict();

export const verifyPaymentSchema = z
  .object({
    razorpay_order_id: z
      .string({ required_error: 'Razorpay order ID is required.' })
      .trim()
      .min(1, 'Razorpay order ID is required.'),
    razorpay_payment_id: z
      .string({ required_error: 'Razorpay payment ID is required.' })
      .trim()
      .min(1, 'Razorpay payment ID is required.'),
    razorpay_signature: z
      .string({ required_error: 'Razorpay signature is required.' })
      .trim()
      .min(1, 'Razorpay signature is required.'),
  })
  .strict();

export const reportFailureSchema = z
  .object({
    razorpay_order_id: z
      .string({ required_error: 'Razorpay order ID is required.' })
      .trim()
      .min(1, 'Razorpay order ID is required.'),
    reason: z.string().trim().max(300).optional().default(''),
    code: z.string().trim().max(100).optional().default(''),
  })
  .strict();

export const paymentHistoryQuerySchema = z.object({
  page: z.coerce
    .number()
    .int('Page must be a whole number.')
    .min(1, 'Page must be at least 1.')
    .default(1),
  limit: z.coerce
    .number()
    .int('Limit must be a whole number.')
    .min(1, 'Limit must be at least 1.')
    .max(50, 'Limit cannot exceed 50.')
    .default(10),
});
