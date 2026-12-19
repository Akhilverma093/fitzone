const STRICT_ISO_DATE_RE =
  /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|[+-]\d{2}:\d{2}))?$/;

const PLAN_MONTH_DAY_BOUNDS = Object.freeze({
  1: { min: 28, max: 31 },
  6: { min: 180, max: 186 },
  12: { min: 365, max: 366 },
});

export function isStrictIsoDateInput(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  const match = STRICT_ISO_DATE_RE.exec(trimmed);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;

  const checkCalendar = new Date(Date.UTC(year, month - 1, day));
  if (
    checkCalendar.getUTCFullYear() !== year ||
    checkCalendar.getUTCMonth() + 1 !== month ||
    checkCalendar.getUTCDate() !== day
  ) {
    return false;
  }

  return !Number.isNaN(Date.parse(trimmed));
}

export function isDateOnlyIsoString(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim());
}

export function parseBoundaryDate(value, isEndOfDay = false) {
  if (!value) return null;
  const trimmed = String(value).trim();
  if (!isStrictIsoDateInput(trimmed)) return null;
  if (isDateOnlyIsoString(trimmed)) {
    return new Date(`${trimmed}T${isEndOfDay ? '23:59:59.999' : '00:00:00.000'}Z`);
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function isValidPlanDurationPair(durationMonths, durationDays) {
  const bounds = PLAN_MONTH_DAY_BOUNDS[durationMonths];
  if (!bounds) return false;
  return (
    Number.isInteger(durationDays) &&
    durationDays >= bounds.min &&
    durationDays <= bounds.max
  );
}
