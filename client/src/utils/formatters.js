/**
 * Formats a numeric value as Indian Rupees (e.g., ₹8,999).
 */
export function formatINR(amount) {
  if (typeof amount !== 'number' || Number.isNaN(amount)) return '₹0';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

/**
 * Formats an ISO date or Date instance as DD MMM YYYY (e.g., 12 Dec 2026).
 */
export function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

/**
 * Formats an ISO date or Date instance with time (e.g., 19 Dec 2026, 07:14 PM).
 */
export function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

const SHOWCASE_ORDER = {
  monthly: 0,
  yearly: 1,
  'half-yearly': 2,
};

const BILLING_SUFFIX_BY_SLUG = {
  monthly: '/ month',
  'half-yearly': '/ 6 months',
  yearly: '/ year (Save 25%)',
};

/**
 * Preserves the Stitch 3-column showcase order (Monthly | Yearly | Half-Yearly).
 */
export function sortPlansForShowcase(plans = []) {
  return [...plans].sort((a, b) => {
    const orderA = SHOWCASE_ORDER[a.slug] ?? 99;
    const orderB = SHOWCASE_ORDER[b.slug] ?? 99;
    if (orderA !== orderB) return orderA - orderB;
    return (a.durationMonths || 0) - (b.durationMonths || 0);
  });
}

/**
 * Maps a MongoDB Plan document into PlanCard display props.
 */
export function formatPlanForDisplay(plan) {
  if (!plan) return null;
  const months = Number(plan.durationMonths) || 1;
  const features = Array.isArray(plan.features) ? plan.features : [];

  return {
    ...plan,
    durationLabel: `Duration: ${months} ${months === 1 ? 'Month' : 'Months'}`,
    billingSuffix:
      BILLING_SUFFIX_BY_SLUG[plan.slug] ||
      `/ ${months} ${months === 1 ? 'month' : 'months'}`,
    homeFeatures: features.slice(0, 3),
  };
}

/**
 * Formats remaining days cleanly for UI display.
 */
export function formatRemainingDays(days) {
  const safeDays = Math.max(0, Number(days) || 0);
  return `${safeDays} ${safeDays === 1 ? 'Day' : 'Days'}`;
}

/**
 * Computes active membership coverage progress percentages cleanly for UI bars.
 */
export function calculateCoverageProgress({ startDate, endDate, remainingDays } = {}) {
  const start = startDate ? new Date(startDate).getTime() : NaN;
  const end = endDate ? new Date(endDate).getTime() : NaN;
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) {
    return { totalDays: 0, remainingPercent: 0, elapsedPercent: 0 };
  }

  const totalDays = Math.max(1, Math.ceil((end - start) / (24 * 60 * 60 * 1000)));
  const safeRemaining = Math.min(totalDays, Math.max(0, Number(remainingDays) || 0));
  const remainingPercent = Math.round((safeRemaining / totalDays) * 100);
  const elapsedPercent = Math.max(0, 100 - remainingPercent);

  return { totalDays, remainingPercent, elapsedPercent };
}

/**
 * Returns the primary customer-facing reference string for a payment record.
 */
export function getPrimaryPaymentReference(payment) {
  if (!payment) return '—';
  return (
    payment.razorpayPaymentId ||
    payment.razorpayOrderId ||
    payment.receipt ||
    '—'
  );
}
