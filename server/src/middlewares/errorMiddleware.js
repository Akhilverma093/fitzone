import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

export function notFoundHandler(req, _res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404));
}

export function errorHandler(err, _req, res, _next) {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'An unexpected error occurred.';
  let errors = Array.isArray(err.errors) ? err.errors : [];

  // Mongoose duplicate key error (e.g., unique email, slug, razorpayOrderId)
  if (err?.code === 11000) {
    statusCode = 409;
    const duplicateField = Object.keys(err.keyPattern || {})[0] || 'field';
    message =
      duplicateField === 'email'
        ? 'An account with this email already exists.'
        : `Duplicate value for ${duplicateField}.`;
  } else if (err?.name === 'ValidationError') {
    statusCode = 400;
    errors = Object.values(err.errors || {}).map((item) => ({
      field: item.path || 'field',
      message: item.message,
    }));
    message = errors[0]?.message || 'Database validation failed.';
  } else if (err?.name === 'CastError') {
    statusCode = 400;
    message = `Invalid ${err.path || 'identifier'} format.`;
  }

  const isServerError = statusCode >= 500;
  if (isServerError && env.NODE_ENV !== 'test') {
    console.error('[FitZone API Error]', err);
  }

  if (err?.retryAfterSeconds) {
    res.set('Retry-After', String(err.retryAfterSeconds));
  }

  res.status(statusCode).json({
    success: false,
    ...(err?.code && typeof err.code === 'string' ? { code: err.code } : {}),
    message:
      isServerError && env.NODE_ENV === 'production'
        ? 'Internal server error.'
        : message,
    errors,
  });
}
