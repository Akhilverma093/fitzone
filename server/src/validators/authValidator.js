import { z } from 'zod';

export const nameField = z
  .string({ required_error: 'Full name is required.' })
  .trim()
  .min(2, 'Full name must be at least 2 characters.')
  .max(80, 'Full name cannot exceed 80 characters.');

export const phoneField = z
  .string()
  .trim()
  .refine(
    (val) => val === '' || /^[+\d\s()-]{7,20}$/.test(val),
    'Please enter a valid phone number.'
  );

export const passwordField = z
  .string({ required_error: 'Password is required.' })
  .min(8, 'Password must be at least 8 characters long.')
  .max(72, 'Password cannot exceed 72 characters.')
  .regex(/[A-Za-z]/, 'Password must include at least one letter.')
  .regex(/\d/, 'Password must include at least one number.');

export const registerSchema = z.object({
  name: nameField,
  email: z
    .string({ required_error: 'Email address is required.' })
    .trim()
    .toLowerCase()
    .email('Please enter a valid email address.'),
  phone: phoneField.optional().default(''),
  password: passwordField,
});

export const loginSchema = z.object({
  email: z
    .string({ required_error: 'Email address is required.' })
    .trim()
    .toLowerCase()
    .email('Please enter a valid email address.'),
  password: z
    .string({ required_error: 'Password is required.' })
    .min(1, 'Password is required.'),
  rememberMe: z.boolean().optional().default(false),
});

export const forgotPasswordSchema = z.object({
  email: z
    .string({ required_error: 'Email address is required.' })
    .trim()
    .toLowerCase()
    .email('Please enter a valid email address.'),
});

export const resetPasswordSchema = z.object({
  password: passwordField,
});
