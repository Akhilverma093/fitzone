export const PLAN_MONTH_DAY_BOUNDS = Object.freeze({
  1: { min: 28, max: 31, defaultDays: 30 },
  6: { min: 180, max: 186, defaultDays: 180 },
  12: { min: 365, max: 366, defaultDays: 365 },
});

const VALID_PLAN_SLUGS = new Set(['monthly', 'half-yearly', 'yearly']);
const OBJECT_ID_RE = /^[a-fA-F0-9]{24}$/;
const ISO_DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidObjectId(value) {
  return typeof value === 'string' && OBJECT_ID_RE.test(value.trim());
}

export function isValidPlanDurationPair(durationMonths, durationDays) {
  const months = Number(durationMonths);
  const days = Number(durationDays);
  const bounds = PLAN_MONTH_DAY_BOUNDS[months];
  if (!bounds) return false;
  return Number.isInteger(days) && days >= bounds.min && days <= bounds.max;
}

export function validateUserUpdateForm({ name = '', phone = '' }) {
  const errors = {};
  const trimmedName = name.trim();
  if (trimmedName.length < 2 || trimmedName.length > 80) {
    errors.name = 'Full name must be between 2 and 80 characters.';
  }

  const trimmedPhone = phone.trim();
  if (trimmedPhone && !/^[+\d\s()-]{7,20}$/.test(trimmedPhone)) {
    errors.phone = 'Please enter a valid phone number.';
  }
  return errors;
}

export function validateGrantMembershipForm({
  userId = '',
  planId = '',
  startDate = '',
  notes = '',
}) {
  const errors = {};
  if (!isValidObjectId(userId)) {
    errors.userId = 'Please select a valid member account.';
  }
  if (!isValidObjectId(planId)) {
    errors.planId = 'Please select a valid active membership plan.';
  }

  const trimmedDate = String(startDate || '').trim();
  if (trimmedDate) {
    if (!ISO_DATE_ONLY_RE.test(trimmedDate)) {
      errors.startDate = 'Start date must be in YYYY-MM-DD format.';
    } else {
      const todayUtc = new Date().toISOString().slice(0, 10);
      if (trimmedDate < todayUtc) {
        errors.startDate = 'Manual grant start date cannot be backdated before today.';
      }
    }
  }

  if (String(notes || '').trim().length > 500) {
    errors.notes = 'Audit notes cannot exceed 500 characters.';
  }
  return errors;
}

export function validateMembershipUpdateForm({
  extendDays = '',
  endDate = '',
  notes = '',
  currentStartDate,
}) {
  const errors = {};
  const hasExtend = String(extendDays || '').trim() !== '';
  const hasEndDate = String(endDate || '').trim() !== '';

  if (hasExtend && hasEndDate) {
    errors.extendDays = 'Choose either Extend Days or Expiry Date, not both.';
  }

  if (hasExtend) {
    const parsedDays = Number(extendDays);
    if (!Number.isInteger(parsedDays) || parsedDays < 1 || parsedDays > 3650) {
      errors.extendDays = 'Extension days must be a whole number between 1 and 3650.';
    }
  }

  if (hasEndDate) {
    if (!ISO_DATE_ONLY_RE.test(String(endDate).trim())) {
      errors.endDate = 'Expiry date must be in YYYY-MM-DD format.';
    } else if (currentStartDate) {
      const nextEnd = new Date(`${String(endDate).trim()}T23:59:59.999Z`);
      if (nextEnd <= new Date(currentStartDate)) {
        errors.endDate = 'Expiry date must be strictly after membership start date.';
      }
    }
  }

  if (String(notes || '').trim().length > 500) {
    errors.notes = 'Audit notes cannot exceed 500 characters.';
  }

  return errors;
}

export function validatePlanForm(
  {
    name = '',
    slug = '',
    description = '',
    price = '',
    durationMonths = 1,
    durationDays = 30,
    featuresText = '',
  },
  { isEdit = false } = {}
) {
  const errors = {};
  const trimmedName = name.trim();
  if (trimmedName.length < 2 || trimmedName.length > 80) {
    errors.name = 'Plan name must be between 2 and 80 characters.';
  }

  if (!isEdit) {
    const normalizedSlug = String(slug || '').trim().toLowerCase();
    if (!VALID_PLAN_SLUGS.has(normalizedSlug)) {
      errors.slug = 'Slug must be monthly, half-yearly, or yearly.';
    }
  }

  const trimmedDesc = description.trim();
  if (trimmedDesc.length < 5 || trimmedDesc.length > 500) {
    errors.description = 'Description must be between 5 and 500 characters.';
  }

  const numericPrice = Number(price);
  if (
    price === '' ||
    price === null ||
    Number.isNaN(numericPrice) ||
    !Number.isFinite(numericPrice) ||
    numericPrice < 0 ||
    numericPrice > 1000000
  ) {
    errors.price = 'Price must be a valid number between ₹0 and ₹10,00,000.';
  }

  const months = Number(durationMonths);
  if (![1, 6, 12].includes(months)) {
    errors.durationMonths = 'Duration months must be 1, 6, or 12.';
  }

  const days = Number(durationDays);
  if (!isValidPlanDurationPair(months, days)) {
    const bounds = PLAN_MONTH_DAY_BOUNDS[months];
    errors.durationDays = bounds
      ? `For ${months} month(s), duration days must be ${bounds.min}–${bounds.max}.`
      : 'Duration days must match the selected duration months.';
  }

  const features = String(featuresText || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  if (features.length > 20) {
    errors.featuresText = 'Cannot exceed 20 features per plan.';
  } else if (features.some((item) => item.length > 200)) {
    errors.featuresText = 'Each feature line cannot exceed 200 characters.';
  }

  return errors;
}

export function validatePaymentDateRange({ from = '', to = '' }) {
  const trimmedFrom = from.trim();
  const trimmedTo = to.trim();
  if (trimmedFrom && !ISO_DATE_ONLY_RE.test(trimmedFrom)) {
    return 'From date must be in YYYY-MM-DD format.';
  }
  if (trimmedTo && !ISO_DATE_ONLY_RE.test(trimmedTo)) {
    return 'To date must be in YYYY-MM-DD format.';
  }
  if (trimmedFrom && trimmedTo && trimmedFrom > trimmedTo) {
    return 'From date must be on or before To date.';
  }
  return '';
}

const VALID_ENQUIRY_STATUSES = new Set([
  'new',
  'in_progress',
  'resolved',
  'archived',
]);

export function validateEnquiryUpdateForm({
  status = 'new',
  adminNote = '',
} = {}) {
  const errors = {};
  if (!VALID_ENQUIRY_STATUSES.has(status)) {
    errors.status = 'Please select a valid enquiry status.';
  }
  if (String(adminNote || '').trim().length > 500) {
    errors.adminNote = 'Admin note cannot exceed 500 characters.';
  }
  return errors;
}
