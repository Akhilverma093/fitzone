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
  CLIENT_URL: process.env.CLIENT_URL || 'http://localhost:5173',
  JWT_SECRET: resolvedJwtSecret,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
  BCRYPT_ROUNDS: NODE_ENV === 'test' ? 10 : 12,
  RESET_TOKEN_EXPIRY_MS: 15 * 60 * 1000,
  SMTP_HOST: process.env.SMTP_HOST || '',
  SMTP_PORT: Number(process.env.SMTP_PORT) || 587,
  SMTP_USER: process.env.SMTP_USER || '',
  SMTP_PASS: process.env.SMTP_PASS || '',
  SMTP_FROM: process.env.SMTP_FROM || 'FitZone <no-reply@fitzone.in>',
};
