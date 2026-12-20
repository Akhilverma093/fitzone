export const VALID_MEMBERSHIP_PLAN_SLUGS = Object.freeze([
  'monthly',
  'half-yearly',
  'yearly',
]);

const VALID_PLAN_SLUG_SET = new Set(VALID_MEMBERSHIP_PLAN_SLUGS);
const AUTH_PATH_PREFIXES = ['/login', '/signup', '/register', '/forgot-password', '/reset-password'];

/**
 * Normalizes and validates a membership plan query parameter against supported slugs.
 * Returns the canonical slug (`monthly`, `half-yearly`, or `yearly`) or null when missing/invalid.
 */
export function sanitizePlanSlug(rawPlan) {
  if (typeof rawPlan !== 'string') {
    return null;
  }

  const normalized = rawPlan.trim().toLowerCase();
  return VALID_PLAN_SLUG_SET.has(normalized) ? normalized : null;
}

/**
 * Validates and reconstructs a safe internal redirect path (`pathname + search + hash`)
 * from router `location.state.from`, preventing open redirects and role-mismatched bounces.
 */
export function extractSafeInternalRedirect(fromLocation, { userRole } = {}) {
  const pathname = fromLocation?.pathname;
  if (typeof pathname !== 'string' || !pathname.startsWith('/') || pathname.startsWith('//')) {
    return null;
  }

  if (AUTH_PATH_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
    return null;
  }

  if (userRole !== 'admin' && (pathname === '/admin' || pathname.startsWith('/admin/'))) {
    return null;
  }

  const search =
    typeof fromLocation.search === 'string' && fromLocation.search.startsWith('?')
      ? fromLocation.search
      : '';
  const hash =
    typeof fromLocation.hash === 'string' && fromLocation.hash.startsWith('#')
      ? fromLocation.hash
      : '';

  return `${pathname}${search}${hash}`;
}

/**
 * Extracts a valid plan slug from either the current `?plan=` query param or a saved `from` search string.
 */
export function resolvePlanFromAuthContext({ planParam, fromLocation } = {}) {
  const direct = sanitizePlanSlug(planParam);
  if (direct) return direct;

  if (typeof fromLocation?.search === 'string' && fromLocation.search) {
    const fromParams = new URLSearchParams(fromLocation.search);
    return sanitizePlanSlug(fromParams.get('plan'));
  }

  return null;
}

/**
 * Builds the `/login` or `/signup` target path preserving valid `?plan=` context when switching auth forms.
 */
export function buildAuthSwitchPath(basePath, { planParam, fromLocation } = {}) {
  const validSlug = resolvePlanFromAuthContext({ planParam, fromLocation });
  if (validSlug) {
    return `${basePath}?plan=${encodeURIComponent(validSlug)}`;
  }
  return basePath;
}

/**
 * Computes the safe post-authentication redirect target from `/signup`.
 * Valid plan selections route standard users to `/dashboard/membership?plan=<slug>`;
 * otherwise preserves safe internal `fromLocation` or falls back to `/dashboard` / `/admin`.
 */
export function resolveSignupRedirectTarget({ planParam, fromLocation, userRole } = {}) {
  if (userRole === 'admin') {
    const safeAdminFrom = extractSafeInternalRedirect(fromLocation, { userRole });
    if (safeAdminFrom && (safeAdminFrom === '/admin' || safeAdminFrom.startsWith('/admin/'))) {
      return safeAdminFrom;
    }
    return '/admin';
  }

  const validSlug = sanitizePlanSlug(planParam);
  if (validSlug) {
    return `/dashboard/membership?plan=${encodeURIComponent(validSlug)}`;
  }

  const safeFrom = extractSafeInternalRedirect(fromLocation, { userRole });
  if (safeFrom) {
    return safeFrom;
  }

  return '/dashboard';
}

/**
 * Computes the safe post-authentication redirect target from `/login`.
 * Preserves full `location.state.from` (`pathname + search + hash`) when valid for the user's role;
 * otherwise preserves valid `?plan=<slug>` or falls back to `/admin` or `/dashboard`.
 */
export function resolveLoginRedirectTarget({ fromLocation, planParam, userRole } = {}) {
  if (userRole === 'admin') {
    return resolveSignupRedirectTarget({ fromLocation, planParam, userRole });
  }

  const safeFrom = extractSafeInternalRedirect(fromLocation, { userRole });
  if (safeFrom) {
    return safeFrom;
  }

  return resolveSignupRedirectTarget({ planParam, userRole });
}
