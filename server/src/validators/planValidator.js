import mongoose from 'mongoose';
import { z } from 'zod';

export const planQuerySchema = z.object({
  activeOnly: z
    .enum(['true', 'false'])
    .optional()
    .default('true')
    .transform((val) => val !== 'false'),
});

export const planIdParamSchema = z.object({
  id: z
    .string({ required_error: 'Plan identifier is required.' })
    .trim()
    .refine(
      (val) => mongoose.Types.ObjectId.isValid(val),
      'Invalid plan identifier format.'
    ),
});
