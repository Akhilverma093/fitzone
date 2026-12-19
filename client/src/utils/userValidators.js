const PHONE_REGEX = /^[+\d\s()-]{7,20}$/;

/**
 * Validates customer profile update inputs matching backend Zod rules.
 */
export function validateProfileForm({ name = '', phone = '' } = {}) {
  const errors = {};
  const trimmedName = String(name).trim();
  const trimmedPhone = String(phone).trim();

  if (trimmedName.length < 2) {
    errors.name = 'Full name must be at least 2 characters.';
  } else if (trimmedName.length > 80) {
    errors.name = 'Full name cannot exceed 80 characters.';
  }

  if (trimmedPhone !== '' && !PHONE_REGEX.test(trimmedPhone)) {
    errors.phone = 'Please enter a valid phone number.';
  }

  return errors;
}

/**
 * Returns true when editable profile fields differ from the persisted user profile.
 */
export function hasProfileChanges(profile, form) {
  if (!profile || !form) return false;
  const savedName = String(profile.name || '').trim();
  const savedPhone = String(profile.phone || '').trim();
  const nextName = String(form.name || '').trim();
  const nextPhone = String(form.phone || '').trim();

  return savedName !== nextName || savedPhone !== nextPhone;
}

/**
 * Validates password change inputs matching backend password strength rules.
 */
export function validatePasswordForm({
  currentPassword = '',
  newPassword = '',
  confirmPassword = '',
} = {}) {
  const errors = {};
  const current = String(currentPassword);
  const next = String(newPassword);
  const confirm = String(confirmPassword);

  if (!current) {
    errors.currentPassword = 'Current password is required.';
  } else if (current.length > 72) {
    errors.currentPassword = 'Password cannot exceed 72 characters.';
  }

  if (next.length < 8) {
    errors.newPassword = 'Password must be at least 8 characters long.';
  } else if (next.length > 72) {
    errors.newPassword = 'Password cannot exceed 72 characters.';
  } else if (!/[A-Za-z]/.test(next)) {
    errors.newPassword = 'Password must include at least one letter.';
  } else if (!/\d/.test(next)) {
    errors.newPassword = 'Password must include at least one number.';
  } else if (current && next === current) {
    errors.newPassword =
      'New password must be different from your current password.';
  }

  if (!confirm) {
    errors.confirmPassword = 'Password confirmation is required.';
  } else if (confirm !== next) {
    errors.confirmPassword = 'New password and confirmation do not match.';
  }

  return errors;
}
