import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

let tokenGetter = () => null;
let unauthorizedHandler = null;

/**
 * Allows AuthContext to register a token provider without creating circular imports.
 */
export function configureApiAuth({ getToken, onUnauthorized }) {
  if (typeof getToken === 'function') {
    tokenGetter = getToken;
  }
  if (typeof onUnauthorized === 'function') {
    unauthorizedHandler = onUnauthorized;
  }
}

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
});

// Request interceptor: attach Authorization header when a token is available
api.interceptors.request.use(
  (config) => {
    const token = tokenGetter();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor: normalize API errors and invoke unauthorized hook on 401
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    if (status === 401 && typeof unauthorizedHandler === 'function') {
      unauthorizedHandler();
    }

    const message =
      error?.response?.data?.message ||
      error?.message ||
      'An unexpected network error occurred.';

    return Promise.reject({
      ...error,
      normalizedMessage: message,
      status,
    });
  }
);

export default api;
