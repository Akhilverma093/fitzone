import crypto from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config();

const NODE_ENV = process.env.NODE_ENV || 'development';

export function parseTrustProxyConfig(rawValue) {
  if (rawValue === undefined || rawValue === null) {
    return false;
  }
  const trimmed = String(rawValue).trim();
  if (!trimmed || trimmed.toLowerCase() === 'false' || trimmed === '0') {
    return false;
  }
  if (trimmed.toLowerCase() === 'true') {
    return true;
  }
  if (/^\d+$/.test(trimmed)) {
    const hops = Number(trimmed);
    return hops > 0 ? hops : false;
  }
  return trimmed;
}

const EMAIL_FORMAT_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function clampTimeoutMs(rawValue, fallbackMs) {
  if (rawValue === undefined || rawValue === null || String(rawValue).trim() === '') {
    return fallbackMs;
  }
  const parsed = Number(rawValue);
  if (!Number.isFinite(parsed) || parsed < 1000) {
    return fallbackMs;
  }
  return Math.min(Math.floor(parsed), 60000);
}

function clampRecoveryIntervalMs(rawValue, fallbackMs = 90000) {
  if (rawValue === undefined || rawValue === null || String(rawValue).trim() === '') {
    return fallbackMs;
  }
  const parsed = Number(rawValue);
  if (!Number.isFinite(parsed) || parsed < 60000) {
    return fallbackMs;
  }
  return Math.min(Math.floor(parsed), 120000);
}

export function parseSmtpConfig(sourceEnv = process.env) {
  const host = String(sourceEnv.SMTP_HOST || '').trim();
  const rawPort =
    sourceEnv.SMTP_PORT !== undefined ? String(sourceEnv.SMTP_PORT).trim() : '';
  const port = rawPort ? Number(rawPort) : 587;
  const user = String(sourceEnv.SMTP_USER || '').trim();
  const pass = String(sourceEnv.SMTP_PASS || '').trim();
  const from = String(sourceEnv.SMTP_FROM || 'FitZone <no-reply@fitzone.in>').trim();
  const adminNotificationEmail = String(
    sourceEnv.ADMIN_NOTIFICATION_EMAIL ||
      sourceEnv.CONTACT_NOTIFICATION_EMAIL ||
      sourceEnv.ADMIN_EMAIL ||
      ''
  ).trim();

  const connectionTimeoutMs = clampTimeoutMs(
    sourceEnv.SMTP_CONNECTION_TIMEOUT_MS,
    10000
  );
  const greetingTimeoutMs = clampTimeoutMs(
    sourceEnv.SMTP_GREETING_TIMEOUT_MS,
    10000
  );
  const socketTimeoutMs = clampTimeoutMs(
    sourceEnv.SMTP_SOCKET_TIMEOUT_MS,
    15000
  );

  return {
    host,
    port,
    user,
    pass,
    from,
    adminNotificationEmail,
    connectionTimeoutMs,
    greetingTimeoutMs,
    socketTimeoutMs,
  };
}

export function validateSmtpState(smtpConfig, nodeEnv = NODE_ENV) {
  const host = String(smtpConfig?.host || '').trim();
  const user = String(smtpConfig?.user || '').trim();
  const pass = String(smtpConfig?.pass || '').trim();
  const from = String(smtpConfig?.from || '').trim();
  const port = Number(smtpConfig?.port);

  const hasAnyCredential = Boolean(host || user || pass);
  const hasAllCredentials = Boolean(host && user && pass);

  if (!hasAnyCredential) {
    if (nodeEnv === 'production') {
      return {
        status: 'unconfigured',
        canSend: false,
        fallbackAllowed: false,
        error: 'SMTP credentials are not configured.',
      };
    }
    return {
      status: 'unconfigured',
      canSend: false,
      fallbackAllowed: true,
      error: '',
    };
  }

  if (!hasAllCredentials) {
    return {
      status: 'invalid',
      canSend: false,
      fallbackAllowed: false,
      error: 'Incomplete SMTP configuration. Verify host and credentials.',
    };
  }

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return {
      status: 'invalid',
      canSend: false,
      fallbackAllowed: false,
      error: 'Invalid SMTP_PORT configuration.',
    };
  }

  if (!from || from.includes('\r') || from.includes('\n')) {
    return {
      status: 'invalid',
      canSend: false,
      fallbackAllowed: false,
      error: 'Invalid SMTP_FROM sender address configuration.',
    };
  }

  return {
    status: 'ready',
    canSend: true,
    fallbackAllowed: false,
    error: '',
  };
}

export function isValidEmailAddress(value) {
  return EMAIL_FORMAT_REGEX.test(String(value || '').trim());
}

const parsedSmtp = parseSmtpConfig(process.env);

const MIN_PRODUCTION_JWT_SECRET_LENGTH = 32;
const PLACEHOLDER_JWT_SECRETS = new Set([
  'replace_with_a_strong_random_secret_key',
  'your_jwt_secret',
  'jwt_secret',
  'secret',
  'changeme',
  'default',
  'fitzone_secret',
]);

export function resolveJwtSecret(rawSecret, nodeEnv = NODE_ENV) {
  const secret = String(rawSecret ?? '');
  const trimmed = secret.trim();

  if (nodeEnv === 'production') {
    if (!trimmed) {
      throw new Error(
        'FATAL: JWT_SECRET environment variable must be set in production.'
      );
    }
    if (PLACEHOLDER_JWT_SECRETS.has(trimmed.toLowerCase())) {
      throw new Error(
        'FATAL: JWT_SECRET cannot use a placeholder or default value in production.'
      );
    }
    if (trimmed.length < MIN_PRODUCTION_JWT_SECRET_LENGTH) {
      throw new Error(
        `FATAL: JWT_SECRET must be at least ${MIN_PRODUCTION_JWT_SECRET_LENGTH} characters long in production.`
      );
    }
    return secret;
  }

  if (!trimmed) {
    const ephemeral = crypto.randomBytes(32).toString('hex');
    if (nodeEnv !== 'test') {
      console.warn(
        '[FitZone Config] JWT_SECRET not set in server/.env; using an ephemeral dev secret for this process.'
      );
    }
    return ephemeral;
  }

  return secret;
}

const VALID_SAME_SITE_VALUES = new Set(['lax', 'strict', 'none']);

function parsePositiveIntegerInRange(
  rawValue,
  fallbackValue,
  minValue,
  maxValue,
  label
) {
  if (rawValue === undefined || rawValue === null || String(rawValue).trim() === '') {
    return fallbackValue;
  }
  const trimmed = String(rawValue).trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new Error(`Invalid ${label} configuration: expected a positive integer.`);
  }
  const parsed = Number(trimmed);
  if (!Number.isInteger(parsed) || parsed < minValue || parsed > maxValue) {
    throw new Error(
      `Invalid ${label} configuration: expected an integer between ${minValue} and ${maxValue}.`
    );
  }
  return parsed;
}

export function parseAuthCookieAndSessionConfig(
  sourceEnv = process.env,
  nodeEnv = NODE_ENV
) {
  const jwtAccessExpiresIn =
    String(sourceEnv.JWT_ACCESS_EXPIRES_IN || '15m').trim() || '15m';
  const refreshTokenTtlDays = parsePositiveIntegerInRange(
    sourceEnv.REFRESH_TOKEN_TTL_DAYS,
    7,
    1,
    90,
    'REFRESH_TOKEN_TTL_DAYS'
  );
  const rawRememberTtlDays = parsePositiveIntegerInRange(
    sourceEnv.REFRESH_REMEMBER_TTL_DAYS,
    30,
    1,
    90,
    'REFRESH_REMEMBER_TTL_DAYS'
  );
  const refreshRememberTtlDays = Math.max(rawRememberTtlDays, refreshTokenTtlDays);
  const adminRefreshTtlHours = parsePositiveIntegerInRange(
    sourceEnv.ADMIN_REFRESH_TTL_HOURS,
    12,
    1,
    72,
    'ADMIN_REFRESH_TTL_HOURS'
  );
  const maxActiveSessionsPerUser = parsePositiveIntegerInRange(
    sourceEnv.MAX_ACTIVE_SESSIONS_PER_USER,
    5,
    1,
    25,
    'MAX_ACTIVE_SESSIONS_PER_USER'
  );
  const refreshRetentionGraceDays = parsePositiveIntegerInRange(
    sourceEnv.REFRESH_RETENTION_GRACE_DAYS,
    7,
    1,
    30,
    'REFRESH_RETENTION_GRACE_DAYS'
  );

  const rawSameSite = String(sourceEnv.COOKIE_SAME_SITE || 'lax')
    .trim()
    .toLowerCase();
  if (!VALID_SAME_SITE_VALUES.has(rawSameSite)) {
    throw new Error(
      'Invalid COOKIE_SAME_SITE configuration: must be lax, strict, or none.'
    );
  }

  let cookieSecure = nodeEnv === 'production';
  if (
    sourceEnv.COOKIE_SECURE !== undefined &&
    String(sourceEnv.COOKIE_SECURE).trim() !== ''
  ) {
    const rawSecure = String(sourceEnv.COOKIE_SECURE).trim().toLowerCase();
    if (rawSecure === 'true') {
      cookieSecure = true;
    } else if (rawSecure === 'false') {
      cookieSecure = false;
    } else {
      throw new Error(
        'Invalid COOKIE_SECURE configuration: must be true or false.'
      );
    }
  }

  if (nodeEnv === 'production' && rawSameSite === 'none' && !cookieSecure) {
    throw new Error(
      'FATAL: COOKIE_SAME_SITE=none requires COOKIE_SECURE=true in production.'
    );
  }

  if (nodeEnv === 'production' && !cookieSecure) {
    throw new Error(
      'FATAL: COOKIE_SECURE=true is required in production.'
    );
  }

  const cookieDomain = String(sourceEnv.COOKIE_DOMAIN || '').trim();
  if (cookieDomain && /[\s;\r\n]/.test(cookieDomain)) {
    throw new Error('Invalid COOKIE_DOMAIN configuration.');
  }

  return {
    jwtAccessExpiresIn,
    refreshTokenTtlDays,
    refreshRememberTtlDays,
    adminRefreshTtlHours,
    maxActiveSessionsPerUser,
    refreshRetentionGraceDays,
    cookieSameSite: rawSameSite,
    cookieSecure,
    cookieDomain,
    refreshCookieName: 'fitzone_rt',
    csrfCookieName: 'fitzone_csrf',
    refreshCookiePath: '/api/auth',
  };
}

const parsedAuthSession = parseAuthCookieAndSessionConfig(process.env, NODE_ENV);
const resolvedJwtSecret = resolveJwtSecret(process.env.JWT_SECRET, NODE_ENV);

export const env = {
  PORT: Number(process.env.PORT) || 5000,
  NODE_ENV,
  MONGODB_URI: process.env.MONGODB_URI || '',
  CLIENT_URL: process.env.CLIENT_URL || 'http://localhost:5173',
  TRUST_PROXY: parseTrustProxyConfig(process.env.TRUST_PROXY),
  JWT_SECRET: resolvedJwtSecret,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
  JWT_ACCESS_EXPIRES_IN: parsedAuthSession.jwtAccessExpiresIn,
  REFRESH_TOKEN_TTL_DAYS: parsedAuthSession.refreshTokenTtlDays,
  REFRESH_REMEMBER_TTL_DAYS: parsedAuthSession.refreshRememberTtlDays,
  ADMIN_REFRESH_TTL_HOURS: parsedAuthSession.adminRefreshTtlHours,
  MAX_ACTIVE_SESSIONS_PER_USER: parsedAuthSession.maxActiveSessionsPerUser,
  REFRESH_RETENTION_GRACE_DAYS: parsedAuthSession.refreshRetentionGraceDays,
  COOKIE_SAME_SITE: parsedAuthSession.cookieSameSite,
  COOKIE_SECURE: parsedAuthSession.cookieSecure,
  COOKIE_DOMAIN: parsedAuthSession.cookieDomain,
  REFRESH_COOKIE_NAME: parsedAuthSession.refreshCookieName,
  CSRF_COOKIE_NAME: parsedAuthSession.csrfCookieName,
  REFRESH_COOKIE_PATH: parsedAuthSession.refreshCookiePath,
  BCRYPT_ROUNDS: NODE_ENV === 'test' ? 10 : 12,
  RESET_TOKEN_EXPIRY_MS: 15 * 60 * 1000,
  ADMIN_NAME: process.env.ADMIN_NAME || 'FitZone Admin',
  ADMIN_EMAIL: process.env.ADMIN_EMAIL || '',
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || '',
  ADMIN_NOTIFICATION_EMAIL: parsedSmtp.adminNotificationEmail,
  CONTACT_NOTIFICATION_EMAIL: parsedSmtp.adminNotificationEmail,
  SMTP_HOST: parsedSmtp.host,
  SMTP_PORT: parsedSmtp.port,
  SMTP_USER: parsedSmtp.user,
  SMTP_PASS: parsedSmtp.pass,
  SMTP_FROM: parsedSmtp.from,
  SMTP_CONNECTION_TIMEOUT_MS: parsedSmtp.connectionTimeoutMs,
  SMTP_GREETING_TIMEOUT_MS: parsedSmtp.greetingTimeoutMs,
  SMTP_SOCKET_TIMEOUT_MS: parsedSmtp.socketTimeoutMs,
  RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID || '',
  RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET || '',
  RAZORPAY_WEBHOOK_SECRET: process.env.RAZORPAY_WEBHOOK_SECRET || '',
  RAZORPAY_REQUEST_TIMEOUT_MS:
    Number(process.env.RAZORPAY_REQUEST_TIMEOUT_MS) || 15000,
  RESERVATION_LEASE_MS: Number(process.env.RESERVATION_LEASE_MS) || 45000,
  LEASE_HEARTBEAT_INTERVAL_MS:
    Number(process.env.LEASE_HEARTBEAT_INTERVAL_MS) || 15000,
  MEMBERSHIP_LOCK_LEASE_MS:
    Number(process.env.MEMBERSHIP_LOCK_LEASE_MS) || 15000,
  MEMBERSHIP_LOCK_WAIT_MS:
    Number(process.env.MEMBERSHIP_LOCK_WAIT_MS) || 5000,
  PLAN_DELETE_LOCK_LEASE_MS:
    Number(process.env.PLAN_DELETE_LOCK_LEASE_MS) || 15000,
  PAYMENT_RECOVERY_INTERVAL_MS: clampRecoveryIntervalMs(
    process.env.PAYMENT_RECOVERY_INTERVAL_MS,
    90000
  ),
};
