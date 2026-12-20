import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import {
  inspectAuthCookies,
  verifySignedCsrfToken,
} from '../utils/authCookies.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function normalizeOrigin(rawValue) {
  if (typeof rawValue !== 'string') {
    return null;
  }

  const trimmed = rawValue.trim();
  if (!trimmed || trimmed === '*' || trimmed.toLowerCase() === 'null') {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function parseStrictOriginHeader(rawValue) {
  if (typeof rawValue !== 'string') {
    return null;
  }

  const trimmed = rawValue.trim();
  if (
    !trimmed ||
    trimmed === '*' ||
    trimmed.toLowerCase() === 'null' ||
    trimmed.includes('?') ||
    trimmed.includes('#') ||
    trimmed.endsWith('/')
  ) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    if (parsed.pathname !== '/' || parsed.search !== '' || parsed.hash !== '') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function parseAllowedOrigins(rawClientUrl = env.CLIENT_URL) {
  if (typeof rawClientUrl !== 'string') {
    return [];
  }

  const entries = rawClientUrl
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);

  const normalized = [];
  for (const entry of entries) {
    if (entry === '*') {
      throw new Error(
        'CORS/CSRF policy cannot use wildcard "*" with credentialed requests.'
      );
    }
    const origin = normalizeOrigin(entry);
    if (origin && !normalized.includes(origin)) {
      normalized.push(origin);
    }
  }

  return normalized;
}

export function timingSafeTokenEqual(expected, actual) {
  if (typeof expected !== 'string' || typeof actual !== 'string') {
    return false;
  }
  if (!expected || !actual) {
    return false;
  }
  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(actual, 'utf8');
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

function validateOriginOrReferer(req, allowedOriginsSet, { required }) {
  const rawOrigin = req.headers?.origin;
  const rawReferer = req.headers?.referer;

  if (rawOrigin !== undefined) {
    const originValue = Array.isArray(rawOrigin) ? rawOrigin[0] : rawOrigin;
    const normalized = parseStrictOriginHeader(originValue);
    if (!normalized || !allowedOriginsSet.has(normalized)) {
      return {
        ok: false,
        message: 'CSRF protection: Untrusted request origin.',
      };
    }
    return { ok: true, origin: normalized };
  }

  if (rawReferer !== undefined) {
    const refererValue = Array.isArray(rawReferer) ? rawReferer[0] : rawReferer;
    const normalized = normalizeOrigin(refererValue);
    if (!normalized || !allowedOriginsSet.has(normalized)) {
      return {
        ok: false,
        message: 'CSRF protection: Untrusted request referer.',
      };
    }
    return { ok: true, origin: normalized };
  }

  if (required) {
    return {
      ok: false,
      message: 'CSRF protection: Request Origin or Referer header is required.',
    };
  }

  return { ok: true, origin: null };
}

export function createCsrfMiddleware({
  alwaysEnforce = false,
  allowedOriginsResolver = () => parseAllowedOrigins(env.CLIENT_URL),
  config = env,
} = {}) {
  return function csrfProtectionMiddleware(req, _res, next) {
    const method = String(req.method || 'GET').toUpperCase();
    if (SAFE_METHODS.has(method)) {
      return next();
    }

    const allowedOrigins = allowedOriginsResolver();
    const allowedSet = new Set(allowedOrigins);

    const {
      refreshToken: refreshCookie,
      csrfCookie,
      hasDuplicateRefreshCookie,
      hasDuplicateCsrfCookie,
    } = inspectAuthCookies(req, { config });

    if (hasDuplicateRefreshCookie || hasDuplicateCsrfCookie) {
      return next(
        new AppError(
          'CSRF protection: Duplicate authentication cookies are not permitted.',
          403
        )
      );
    }

    const authHeader =
      typeof req.headers?.authorization === 'string'
        ? req.headers.authorization.trim()
        : '';
    const hasBearerToken =
      authHeader.startsWith('Bearer ') && authHeader.slice(7).trim().length > 0;
    const hasAuthCookies = Boolean(refreshCookie || csrfCookie);

    // Requests authenticated exclusively via Bearer tokens (no auth cookies)
    // do not need double-submit CSRF tokens, though explicit untrusted
    // Origin/Referer headers are still rejected.
    if (!alwaysEnforce && hasBearerToken && !hasAuthCookies) {
      const originCheck = validateOriginOrReferer(req, allowedSet, {
        required: false,
      });
      if (!originCheck.ok) {
        return next(new AppError(originCheck.message, 403));
      }
      return next();
    }

    // Completely unauthenticated requests (neither cookies nor Bearer) on
    // optional-cookie routes like /logout or /logout-all pass origin check (if present)
    // and let auth middleware handle missing credentials with 401.
    if (!alwaysEnforce && !hasAuthCookies && !hasBearerToken) {
      const originCheck = validateOriginOrReferer(req, allowedSet, {
        required: false,
      });
      if (!originCheck.ok) {
        return next(new AppError(originCheck.message, 403));
      }
      return next();
    }

    // Cookie-authenticated state-changing requests (and always-cookie endpoints
    // like /api/auth/refresh) must satisfy Origin/Referer, double-submit equality,
    // and cryptographic HMAC session binding.
    const originCheck = validateOriginOrReferer(req, allowedSet, {
      required: true,
    });
    if (!originCheck.ok) {
      return next(new AppError(originCheck.message, 403));
    }

    const rawHeaderToken = req.headers?.['x-csrf-token'];
    const headerToken =
      typeof rawHeaderToken === 'string' ? rawHeaderToken.trim() : '';

    if (
      !csrfCookie ||
      !headerToken ||
      !timingSafeTokenEqual(csrfCookie, headerToken)
    ) {
      return next(
        new AppError('CSRF protection: Missing or invalid CSRF token.', 403)
      );
    }

    const verified = verifySignedCsrfToken(csrfCookie, {
      secret: config.JWT_SECRET,
    });
    if (!verified.valid) {
      return next(
        new AppError('CSRF protection: Invalid or tampered CSRF token.', 403)
      );
    }

    req.csrfSessionId = verified.sessionId;
    return next();
  };
}

export const requireCsrfProtection = createCsrfMiddleware({
  alwaysEnforce: true,
});

export const cookieCsrfProtection = createCsrfMiddleware({
  alwaysEnforce: false,
});
