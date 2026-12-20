import axios from 'axios';

const API_BASE_URL =
  import.meta.env?.VITE_API_URL || 'http://localhost:5000/api';
const CSRF_COOKIE_NAME = 'fitzone_csrf';
const AUTH_REFRESH_LOCK_NAME = 'fitzone_auth_refresh';

let tokenGetter = () => null;
let csrfTokenGetter = () => null;
let authSessionSetter = null;
let unauthorizedHandler = null;
let activeRefreshPromise = null;

/**
 * Extracts a named cookie value from document.cookie or a supplied cookie string.
 */
export function readCookieValue(
  name,
  cookieSource = typeof document !== 'undefined' ? document.cookie : ''
) {
  if (!cookieSource || typeof cookieSource !== 'string' || !name) {
    return null;
  }

  const pairs = cookieSource.split(';');
  for (const pair of pairs) {
    const separatorIndex = pair.indexOf('=');
    if (separatorIndex <= 0) continue;
    const key = pair.slice(0, separatorIndex).trim();
    if (key !== name) continue;
    const rawValue = pair.slice(separatorIndex + 1).trim();
    if (!rawValue) return null;
    try {
      return decodeURIComponent(rawValue);
    } catch {
      return rawValue;
    }
  }

  return null;
}

export function normalizeRequestPath(rawUrl = '') {
  const value = String(rawUrl || '').trim();
  if (!value) return '';

  let pathname = value;
  if (/^https?:\/\//i.test(value)) {
    try {
      pathname = new URL(value).pathname;
    } catch {
      pathname = value;
    }
  } else {
    pathname = value.split('?')[0].split('#')[0];
  }

  if (!pathname.startsWith('/')) {
    pathname = `/${pathname}`;
  }

  return pathname.replace(/^\/api(?=\/|$)/, '');
}

function isCookieCsrfAuthRoute(url) {
  const pathname = normalizeRequestPath(url);
  return (
    pathname === '/auth/refresh' ||
    pathname === '/auth/logout' ||
    pathname === '/auth/logout-all'
  );
}

function isRefreshSkippedAuthRoute(url) {
  const pathname = normalizeRequestPath(url);
  return (
    pathname === '/auth/login' ||
    pathname === '/auth/register' ||
    pathname === '/auth/refresh' ||
    pathname === '/auth/logout' ||
    pathname === '/auth/forgot-password' ||
    pathname === '/auth/reset-password' ||
    pathname.startsWith('/auth/reset-password/')
  );
}

function setRequestHeader(config, name, value) {
  if (!config.headers) {
    config.headers = {};
  }
  if (typeof config.headers.set === 'function') {
    config.headers.set(name, value);
  } else {
    config.headers[name] = value;
  }
}

function removeRequestHeader(config, name) {
  if (!config?.headers) return;
  if (typeof config.headers.delete === 'function') {
    config.headers.delete(name);
  } else {
    delete config.headers[name];
  }
}

function resolveCsrfToken() {
  const fromMemory =
    typeof csrfTokenGetter === 'function' ? csrfTokenGetter() : null;
  return fromMemory || readCookieValue(CSRF_COOKIE_NAME) || null;
}

/**
 * Allows AuthContext to register in-memory auth callbacks without circular imports.
 */
export function configureApiAuth({
  getToken,
  getCsrfToken,
  setAuthSession,
  onUnauthorized,
} = {}) {
  if (typeof getToken === 'function') {
    tokenGetter = getToken;
  }
  if (typeof getCsrfToken === 'function') {
    csrfTokenGetter = getCsrfToken;
  }
  if (typeof setAuthSession === 'function') {
    authSessionSetter = setAuthSession;
  }
  if (typeof onUnauthorized === 'function') {
    unauthorizedHandler = onUnauthorized;
  }
}

export function resetApiAuthState() {
  tokenGetter = () => null;
  csrfTokenGetter = () => null;
  authSessionSetter = null;
  unauthorizedHandler = null;
  activeRefreshPromise = null;
}

function normalizeAxiosError(error) {
  const status = error?.response?.status;
  const message =
    error?.normalizedMessage ||
    error?.response?.data?.message ||
    error?.message ||
    'An unexpected network error occurred.';

  return {
    ...error,
    normalizedMessage: message,
    status,
  };
}

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
});

async function executeRefreshRequest() {
  const runRefresh = async () => {
    const response = await api.post('/auth/refresh', {}, {
      skipAuthRefresh: true,
    });
    const payload = response?.data;
    if (!payload?.token) {
      const missingTokenErr = new Error('Refresh response missing access token.');
      missingTokenErr.response = {
        status: 401,
        data: { message: 'Unable to restore session.' },
      };
      throw missingTokenErr;
    }

    if (typeof authSessionSetter === 'function') {
      authSessionSetter({
        user: payload.user || null,
        token: payload.token,
        csrfToken: payload.csrfToken || null,
      });
    }

    return payload;
  };

  if (
    typeof navigator !== 'undefined' &&
    navigator.locks &&
    typeof navigator.locks.request === 'function'
  ) {
    const tokenBeforeLock =
      typeof tokenGetter === 'function' ? tokenGetter() : null;
    return navigator.locks.request(AUTH_REFRESH_LOCK_NAME, async () => {
      const tokenInsideLock =
        typeof tokenGetter === 'function' ? tokenGetter() : null;
      if (tokenInsideLock && tokenInsideLock !== tokenBeforeLock) {
        return {
          token: tokenInsideLock,
          csrfToken: resolveCsrfToken(),
          fromBroadcast: true,
        };
      }
      return runRefresh();
    });
  }

  return runRefresh();
}

/**
 * Coordinates silent token refresh across concurrent 401 responses or StrictMode mounts.
 */
export function performSingleFlightRefresh() {
  if (!activeRefreshPromise) {
    activeRefreshPromise = executeRefreshRequest()
      .catch((refreshError) => {
        const status = refreshError?.response?.status;
        if (
          (status === 401 || status === 403) &&
          typeof unauthorizedHandler === 'function'
        ) {
          unauthorizedHandler({
            status,
            message:
              refreshError?.response?.data?.message ||
              refreshError?.message ||
              null,
          });
        }
        throw refreshError;
      })
      .finally(() => {
        activeRefreshPromise = null;
      });
  }
  return activeRefreshPromise;
}

// Request interceptor: attach in-memory Authorization JWT and CSRF token for auth cookie mutations
api.interceptors.request.use(
  (config) => {
    config.withCredentials = true;

    const pathname = normalizeRequestPath(config.url);
    const token = typeof tokenGetter === 'function' ? tokenGetter() : null;

    if (pathname === '/auth/refresh') {
      removeRequestHeader(config, 'Authorization');
    } else if (token) {
      setRequestHeader(config, 'Authorization', `Bearer ${token}`);
    }

    const method = String(config.method || 'get').toUpperCase();
    if (
      isCookieCsrfAuthRoute(config.url) &&
      method !== 'GET' &&
      method !== 'HEAD' &&
      method !== 'OPTIONS'
    ) {
      const csrfToken = resolveCsrfToken();
      if (csrfToken) {
        setRequestHeader(config, 'X-CSRF-Token', csrfToken);
      }
    }

    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor: transparent single-flight refresh on 401 and normalized errors
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const status = error?.response?.status;
    const originalConfig = error?.config;

    const shouldAttemptRefresh =
      status === 401 &&
      Boolean(originalConfig) &&
      !originalConfig._retry &&
      !originalConfig.skipAuthRefresh &&
      !isRefreshSkippedAuthRoute(originalConfig.url);

    if (shouldAttemptRefresh) {
      originalConfig._retry = true;
      try {
        const refreshed = await performSingleFlightRefresh();
        setRequestHeader(
          originalConfig,
          'Authorization',
          `Bearer ${refreshed.token}`
        );
        return api(originalConfig);
      } catch (refreshError) {
        return Promise.reject(normalizeAxiosError(refreshError));
      }
    }

    if (
      status === 401 &&
      originalConfig?._retry &&
      typeof unauthorizedHandler === 'function'
    ) {
      unauthorizedHandler();
    }

    return Promise.reject(normalizeAxiosError(error));
  }
);

export default api;
