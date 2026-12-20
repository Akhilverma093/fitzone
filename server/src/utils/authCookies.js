import crypto from 'node:crypto';
import { env } from '../config/env.js';

export function generateCsrfToken() {
  return crypto.randomBytes(32).toString('hex');
}

function deriveCsrfSigningKey(baseSecret = env.JWT_SECRET) {
  return crypto
    .createHmac('sha256', String(baseSecret || ''))
    .update('fitzone-csrf-token-v1')
    .digest();
}

export function createSignedCsrfToken({
  sessionId,
  secret = env.JWT_SECRET,
} = {}) {
  if (typeof sessionId !== 'string' || !sessionId.trim()) {
    throw new Error('A valid sessionId is required to bind a CSRF token.');
  }
  const normalizedSid = sessionId.trim();
  const nonce = generateCsrfToken();
  const key = deriveCsrfSigningKey(secret);
  const signature = crypto
    .createHmac('sha256', key)
    .update(`${normalizedSid}.${nonce}`)
    .digest('hex');
  return `${normalizedSid}.${nonce}.${signature}`;
}

export function verifySignedCsrfToken(
  rawToken,
  { secret = env.JWT_SECRET } = {}
) {
  if (typeof rawToken !== 'string') {
    return { valid: false, sessionId: null };
  }
  const parts = rawToken.trim().split('.');
  if (parts.length !== 3) {
    return { valid: false, sessionId: null };
  }

  const [sessionId, nonce, providedSignature] = parts;
  if (
    !sessionId ||
    sessionId.length < 8 ||
    sessionId.length > 128 ||
    !/^[a-zA-Z0-9_-]+$/.test(sessionId) ||
    !/^[a-f0-9]{32,128}$/.test(nonce) ||
    !/^[a-f0-9]{64}$/.test(providedSignature)
  ) {
    return { valid: false, sessionId: null };
  }

  const key = deriveCsrfSigningKey(secret);
  const expectedSignature = crypto
    .createHmac('sha256', key)
    .update(`${sessionId}.${nonce}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedSignature, 'hex');
  const providedBuf = Buffer.from(providedSignature, 'hex');
  if (
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    return { valid: false, sessionId: null };
  }

  return { valid: true, sessionId };
}

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function parseCookieEntries(cookieHeader) {
  const entries = [];
  if (!cookieHeader || typeof cookieHeader !== 'string') {
    return entries;
  }

  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const separatorIndex = pair.indexOf('=');
    if (separatorIndex <= 0) continue;
    const rawName = pair.slice(0, separatorIndex).trim();
    const rawValue = pair.slice(separatorIndex + 1).trim();
    if (!rawName) continue;
    entries.push([rawName, safeDecode(rawValue)]);
  }

  return entries;
}

export function parseCookieHeader(cookieHeader) {
  const cookies = {};
  for (const [name, value] of parseCookieEntries(cookieHeader)) {
    cookies[name] = value;
  }
  return cookies;
}

function resolveBaseCookieOptions(config = env) {
  const sameSite = config.COOKIE_SAME_SITE || 'lax';
  const secure =
    config.COOKIE_SECURE !== undefined
      ? Boolean(config.COOKIE_SECURE)
      : config.NODE_ENV === 'production';

  if (config.NODE_ENV === 'production' && !secure) {
    throw new Error('Secure cookies are required in production.');
  }

  const options = {
    secure,
    sameSite,
  };

  if (config.COOKIE_DOMAIN) {
    options.domain = config.COOKIE_DOMAIN;
  }

  return options;
}

export function getRefreshCookieOptions({ maxAgeMs, config = env } = {}) {
  const options = {
    ...resolveBaseCookieOptions(config),
    httpOnly: true,
    path: config.REFRESH_COOKIE_PATH || '/api/auth',
  };

  if (Number.isFinite(maxAgeMs) && maxAgeMs > 0) {
    options.maxAge = Math.floor(maxAgeMs);
  }

  return options;
}

export function getCsrfCookieOptions({ maxAgeMs, config = env } = {}) {
  const options = {
    ...resolveBaseCookieOptions(config),
    httpOnly: false,
    path: '/',
  };

  if (Number.isFinite(maxAgeMs) && maxAgeMs > 0) {
    options.maxAge = Math.floor(maxAgeMs);
  }

  return options;
}

export function setAuthCookies(
  res,
  { refreshToken, csrfToken, maxAgeMs, config = env } = {}
) {
  const refreshName = config.REFRESH_COOKIE_NAME || 'fitzone_rt';
  const csrfName = config.CSRF_COOKIE_NAME || 'fitzone_csrf';

  if (refreshToken) {
    res.cookie(
      refreshName,
      refreshToken,
      getRefreshCookieOptions({ maxAgeMs, config })
    );
  }

  if (csrfToken) {
    res.cookie(
      csrfName,
      csrfToken,
      getCsrfCookieOptions({ maxAgeMs, config })
    );
  }
}

export function clearAuthCookies(res, { config = env } = {}) {
  const refreshName = config.REFRESH_COOKIE_NAME || 'fitzone_rt';
  const csrfName = config.CSRF_COOKIE_NAME || 'fitzone_csrf';

  res.clearCookie(refreshName, getRefreshCookieOptions({ config }));
  res.clearCookie(csrfName, getCsrfCookieOptions({ config }));
}

export function inspectAuthCookies(req, { config = env } = {}) {
  const refreshName = config.REFRESH_COOKIE_NAME || 'fitzone_rt';
  const csrfName = config.CSRF_COOKIE_NAME || 'fitzone_csrf';

  const entries = parseCookieEntries(req?.headers?.cookie);
  let refreshCount = 0;
  let csrfCount = 0;
  let refreshToken = '';
  let csrfCookie = '';

  for (const [name, value] of entries) {
    if (name === refreshName) {
      refreshCount += 1;
      refreshToken = value;
    } else if (name === csrfName) {
      csrfCount += 1;
      csrfCookie = value;
    }
  }

  if (refreshCount === 0 && req?.cookies && typeof req.cookies[refreshName] === 'string') {
    refreshToken = req.cookies[refreshName];
  }
  if (csrfCount === 0 && req?.cookies && typeof req.cookies[csrfName] === 'string') {
    csrfCookie = req.cookies[csrfName];
  }

  return {
    refreshToken,
    csrfCookie,
    hasDuplicateRefreshCookie: refreshCount > 1,
    hasDuplicateCsrfCookie: csrfCount > 1,
  };
}

export function extractRefreshTokenFromRequest(req, { config = env } = {}) {
  return inspectAuthCookies(req, { config }).refreshToken;
}

export function extractCsrfCookieFromRequest(req, { config = env } = {}) {
  return inspectAuthCookies(req, { config }).csrfCookie;
}
