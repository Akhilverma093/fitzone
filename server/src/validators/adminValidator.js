import mongoose from 'mongoose';
import { z } from 'zod';
import {
  isStrictIsoDateInput,
  isValidPlanDurationPair,
  parseBoundaryDate,
} from '../utils/adminValidationHelpers.js';

const objectIdField = (message = 'Invalid identifier format.') =>
  z
    .string({ error: message })
    .trim()
    .refine((val) => mongoose.Types.ObjectId.isValid(val), message);

const dateInputField = (message = 'Invalid ISO date format (expected YYYY-MM-DD or ISO-8601 datetime).') =>
  z
    .string()
    .trim()
    .refine((val) => isStrictIsoDateInput(val), message);

export const adminIdParamSchema = z.object({
  id: objectIdField('Invalid record identifier format.'),
});

export const adminUsersQuerySchema = z.object({
  search: z.string().trim().max(100).optional().default(''),
  role: z.enum(['all', 'user', 'admin']).optional().default('all'),
  isActive: z.enum(['all', 'true', 'false']).optional().default('all'),
  page: z.coerce
    .number()
    .int('Page must be a whole number.')
    .min(1, 'Page must be at least 1.')
    .default(1),
  limit: z.coerce
    .number()
    .int('Limit must be a whole number.')
    .min(1, 'Limit must be at least 1.')
    .max(100, 'Limit cannot exceed 100.')
    .default(10),
});

export const adminUpdateUserSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters.')
      .max(80, 'Full name cannot exceed 80 characters.')
      .optional(),
    phone: z
      .string()
      .trim()
      .refine(
        (val) => val === '' || /^[+\d\s()-]{7,20}$/.test(val),
        'Please enter a valid phone number.'
      )
      .optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine(
    (payload) => Object.keys(payload).length > 0,
    'At least one updatable user field is required.'
  );

export const adminMembershipsQuerySchema = z.object({
  status: z
    .enum(['all', 'active', 'expired', 'scheduled', 'cancelled'])
    .optional()
    .default('all'),
  search: z.string().trim().max(100).optional().default(''),
  page: z.coerce
    .number()
    .int('Page must be a whole number.')
    .min(1, 'Page must be at least 1.')
    .default(1),
  limit: z.coerce
    .number()
    .int('Limit must be a whole number.')
    .min(1, 'Limit must be at least 1.')
    .max(100, 'Limit cannot exceed 100.')
    .default(10),
});

export const adminGrantMembershipSchema = z
  .object({
    userId: objectIdField('Invalid user identifier format.'),
    planId: objectIdField('Invalid plan identifier format.'),
    startDate: dateInputField('Invalid start date format.').optional(),
    notes: z.string().trim().max(500).optional().default(''),
  })
  .strict();

export const adminUpdateMembershipSchema = z
  .object({
    status: z.enum(['active', 'cancelled']).optional(),
    endDate: dateInputField('Invalid expiry date format.').optional(),
    extendDays: z.coerce
      .number()
      .int('Extension days must be a whole number.')
      .min(1, 'Extension must be at least 1 day.')
      .max(3650, 'Extension cannot exceed 3650 days.')
      .optional(),
    notes: z.string().trim().max(500).optional(),
  })
  .strict()
  .refine(
    (payload) => Object.keys(payload).length > 0,
    'At least one membership update field is required.'
  )
  .refine(
    (payload) => !(payload.endDate !== undefined && payload.extendDays !== undefined),
    'Specify either endDate or extendDays, not both.'
  );

export const adminPaymentsQuerySchema = z
  .object({
    status: z
      .enum(['all', 'pending', 'paid', 'failed', 'refunded'])
      .optional()
      .default('all'),
    search: z.string().trim().max(100).optional().default(''),
    from: dateInputField('Invalid start date filter.').optional(),
    to: dateInputField('Invalid end date filter.').optional(),
    page: z.coerce
      .number()
      .int('Page must be a whole number.')
      .min(1, 'Page must be at least 1.')
      .default(1),
    limit: z.coerce
      .number()
      .int('Limit must be a whole number.')
      .min(1, 'Limit must be at least 1.')
      .max(100, 'Limit cannot exceed 100.')
      .default(10),
  })
  .refine(
    (query) => {
      if (!query.from || !query.to) return true;
      const fromDate = parseBoundaryDate(query.from, false);
      const toDate = parseBoundaryDate(query.to, true);
      if (!fromDate || !toDate) return false;
      return fromDate.getTime() <= toDate.getTime();
    },
    { message: 'From date must be on or before To date.', path: ['from'] }
  );

export const adminCreatePlanSchema = z
  .object({
    name: z
      .string({ error: 'Plan name is required.' })
      .trim()
      .min(2, 'Plan name must be at least 2 characters.')
      .max(80, 'Plan name cannot exceed 80 characters.'),
    slug: z.enum(['monthly', 'half-yearly', 'yearly'], {
      error: 'Slug must be monthly, half-yearly, or yearly.',
    }),
    description: z
      .string({ error: 'Plan description is required.' })
      .trim()
      .min(5, 'Plan description must be at least 5 characters.')
      .max(500, 'Plan description cannot exceed 500 characters.'),
    price: z
      .number({
        error: (iss) =>
          iss.input === undefined
            ? 'Plan price is required.'
            : 'Plan price must be a valid number.',
      })
      .finite('Plan price must be a valid number.')
      .min(0, 'Plan price cannot be negative.')
      .max(1000000, 'Plan price exceeds allowed maximum.'),
    currency: z.literal('INR').optional().default('INR'),
    durationMonths: z
      .number({
        error: (iss) =>
          iss.input === undefined
            ? 'Duration in months is required.'
            : 'Duration months must be a whole number.',
      })
      .int('Duration months must be a whole number.')
      .refine(
        (val) => [1, 6, 12].includes(val),
        'Duration months must be 1, 6, or 12.'
      ),
    durationDays: z
      .number({
        error: (iss) =>
          iss.input === undefined
            ? 'Duration in days is required.'
            : 'Duration days must be a whole number.',
      })
      .int('Duration days must be a whole number.')
      .min(1, 'Duration days must be at least 1.')
      .max(3650, 'Duration days cannot exceed 3650.'),
    features: z
      .array(z.string().trim().min(1).max(200))
      .max(20, 'Cannot exceed 20 features per plan.')
      .optional()
      .default([]),
    isPopular: z.boolean().optional().default(false),
    isActive: z.boolean().optional().default(true),
  })
  .strict()
  .refine(
    (payload) =>
      isValidPlanDurationPair(payload.durationMonths, payload.durationDays),
    {
      message:
        'durationDays must match durationMonths (1m: 28-31d, 6m: 180-186d, 12m: 365-366d).',
      path: ['durationDays'],
    }
  );

export const adminUpdatePlanSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Plan name must be at least 2 characters.')
      .max(80, 'Plan name cannot exceed 80 characters.')
      .optional(),
    description: z
      .string()
      .trim()
      .min(5, 'Plan description must be at least 5 characters.')
      .max(500, 'Plan description cannot exceed 500 characters.')
      .optional(),
    price: z
      .number()
      .finite('Plan price must be a valid number.')
      .min(0, 'Plan price cannot be negative.')
      .max(1000000, 'Plan price exceeds allowed maximum.')
      .optional(),
    durationMonths: z
      .number()
      .int('Duration months must be a whole number.')
      .refine(
        (val) => [1, 6, 12].includes(val),
        'Duration months must be 1, 6, or 12.'
      )
      .optional(),
    durationDays: z
      .number()
      .int('Duration days must be a whole number.')
      .min(1, 'Duration days must be at least 1.')
      .max(3650, 'Duration days cannot exceed 3650.')
      .optional(),
    features: z
      .array(z.string().trim().min(1).max(200))
      .max(20, 'Cannot exceed 20 features per plan.')
      .optional(),
    isPopular: z.boolean().optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine(
    (payload) => Object.keys(payload).length > 0,
    'At least one updatable plan field is required.'
  )
  .refine(
    (payload) => {
      if (
        payload.durationMonths !== undefined &&
        payload.durationDays !== undefined
      ) {
        return isValidPlanDurationPair(
          payload.durationMonths,
          payload.durationDays
        );
      }
      return true;
    },
    {
      message:
        'durationDays must match durationMonths (1m: 28-31d, 6m: 180-186d, 12m: 365-366d).',
      path: ['durationDays'],
    }
  );

export const adminEnquiriesQuerySchema = z.object({
  status: z
    .enum(['all', 'new', 'in_progress', 'resolved', 'archived'])
    .optional()
    .default('all'),
  notificationStatus: z
    .enum(['all', 'pending', 'sent', 'dev_fallback', 'failed'])
    .optional()
    .default('all'),
  search: z.string().trim().max(100).optional().default(''),
  page: z.coerce
    .number()
    .int('Page must be a whole number.')
    .min(1, 'Page must be at least 1.')
    .default(1),
  limit: z.coerce
    .number()
    .int('Limit must be a whole number.')
    .min(1, 'Limit must be at least 1.')
    .max(100, 'Limit cannot exceed 100.')
    .default(10),
});

export const adminUpdateEnquirySchema = z
  .object({
    status: z
      .enum(['new', 'in_progress', 'resolved', 'archived'])
      .optional(),
    adminNote: z
      .string()
      .trim()
      .max(500, 'Admin note cannot exceed 500 characters.')
      .optional(),
  })
  .strict()
  .refine(
    (payload) => payload.status !== undefined || payload.adminNote !== undefined,
    'Provide at least one updatable enquiry field (status or adminNote).'
  );
