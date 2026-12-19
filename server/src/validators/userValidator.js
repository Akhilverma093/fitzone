import { z } from 'zod';
import { nameField, passwordField, phoneField } from './authValidator.js';

export const updateUserProfileSchema = z
  .object({
    name: nameField.optional(),
    phone: phoneField.optional(),
  })
  .strict()
  .refine(
    (payload) => payload.name !== undefined || payload.phone !== undefined,
    {
      message: 'Provide at least one field to update (name or phone).',
    }
  );

export const changePasswordSchema = z
  .object({
    currentPassword: z
      .string({ required_error: 'Current password is required.' })
      .min(1, 'Current password is required.')
      .max(72, 'Password cannot exceed 72 characters.'),
    newPassword: passwordField,
    confirmPassword: z
      .string({ required_error: 'Password confirmation is required.' })
      .min(1, 'Password confirmation is required.')
      .max(72, 'Password cannot exceed 72 characters.'),
  })
  .strict()
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'New password and confirmation do not match.',
    path: ['confirmPassword'],
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    message: 'New password must be different from your current password.',
    path: ['newPassword'],
  });
