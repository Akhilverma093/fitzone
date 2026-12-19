import crypto from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config();

const NODE_ENV = process.env.NODE_ENV || 'development';

let resolvedJwtSecret = process.env.JWT_SECRET;
if (!resolvedJwtSecret) {
  if (NODE_ENV === 'production') {
    throw new Error('FATAL: JWT_SECRET environment variable must be set in production.');
  }
  resolvedJwtSecret = crypto.randomBytes(32).toString('hex');
  if (NODE_ENV !== 'test') {
    console.warn(
      '[FitZone Config] JWT_SECRET not set in server/.env; using an ephemeral dev secret for this process.'
    );
  }
}

export const env = {
  PORT: Number(process.env.PORT) || 5000,
  NODE_ENV,
  MONGODB_URI: process.env.MONGODB_URI || '',
  CLIENT_URL: process.env.CLIENT_URL || 'http://localhost:5173',
  JWT_SECRET: resolvedJwtSecret,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
  BCRYPT_ROUNDS: NODE_ENV === 'test' ? 10 : 12,
  RESET_TOKEN_EXPIRY_MS: 15 * 60 * 1000,
  ADMIN_NAME: process.env.ADMIN_NAME || 'FitZone Admin',
  ADMIN_EMAIL: process.env.ADMIN_EMAIL || '',
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || '',
  SMTP_HOST: process.env.SMTP_HOST || '',
  SMTP_PORT: Number(process.env.SMTP_PORT) || 587,
  SMTP_USER: process.env.SMTP_USER || '',
  SMTP_PASS: process.env.SMTP_PASS || '',
  SMTP_FROM: process.env.SMTP_FROM || 'FitZone <no-reply@fitzone.in>',
  RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID || '',
  RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET || '',
  RAZORPAY_WEBHOOK_SECRET: process.env.RAZORPAY_WEBHOOK_SECRET || '',
  RAZORPAY_REQUEST_TIMEOUT_MS:
    Number(process.env.RAZORPAY_REQUEST_TIMEOUT_MS) || 15000,
  RESERVATION_LEASE_MS: Number(process.env.RESERVATION_LEASE_MS) || 45000,
  LEASE_HEARTBEAT_INTERVAL_MS:
    Number(process.env.LEASE_HEARTBEAT_INTERVAL_MS) || 15000,
};
