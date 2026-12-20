import { z } from 'zod';
import { nameField } from './authValidator.js';

const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export const createContactInquirySchema = z
  .object({
    name: nameField,
    email: z
      .string({ error: 'Email address is required.' })
      .trim()
      .toLowerCase()
      .max(120, 'Email address cannot exceed 120 characters.')
      .email('Please enter a valid email address.'),
    phone: z
      .string({ error: 'Phone number is required.' })
      .trim()
      .refine(
        (val) => /^[+\d\s()-]{7,20}$/.test(val),
        'Please enter a valid phone number.'
      ),
    message: z
      .string({ error: 'Message is required.' })
      .transform((val) => val.replace(CONTROL_CHARS_RE, '').trim())
      .refine(
        (val) => val.length >= 10,
        'Please enter a message (at least 10 characters).'
      )
      .refine(
        (val) => val.length <= 2000,
        'Message cannot exceed 2000 characters.'
      ),
    website: z
      .string()
      .max(0, 'Invalid form submission.')
      .optional(),
  })
  .strict();
