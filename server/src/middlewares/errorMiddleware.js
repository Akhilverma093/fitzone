import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

export function notFoundHandler(req, _res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404));
}

export function errorHandler(err, _req, res, _next) {
  const statusCode = err.statusCode || 500;
  const isServerError = statusCode >= 500;

  if (isServerError && env.NODE_ENV !== 'test') {
    console.error('[FitZone API Error]', err);
  }

  res.status(statusCode).json({
    success: false,
    message: isServerError && env.NODE_ENV === 'production'
      ? 'Internal server error.'
      : err.message || 'An unexpected error occurred.',
    errors: Array.isArray(err.errors) ? err.errors : [],
  });
}
