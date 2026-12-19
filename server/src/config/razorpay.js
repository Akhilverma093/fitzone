import Razorpay from 'razorpay';
import { env } from './env.js';
import { AppError } from '../utils/AppError.js';

let cachedClient = null;
let cachedCredentialsKey = '';

const PLACEHOLDER_VALUES = new Set([
  '',
  'rzp_test_your_key_id',
  'your_razorpay_key_secret',
  'your_razorpay_webhook_secret',
]);

export function isPlaceholderSecret(value) {
  return PLACEHOLDER_VALUES.has(String(value || '').trim());
}

export function hasValidRazorpayCredentials() {
  return (
    !isPlaceholderSecret(env.RAZORPAY_KEY_ID) &&
    !isPlaceholderSecret(env.RAZORPAY_KEY_SECRET)
  );
}

export function hasValidWebhookSecret() {
  return !isPlaceholderSecret(env.RAZORPAY_WEBHOOK_SECRET);
}

export function getRazorpayClient() {
  if (!hasValidRazorpayCredentials()) {
    throw new AppError(
      'Razorpay test/live credentials are not configured on the server.',
      503
    );
  }

  const credentialsKey = `${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`;
  if (cachedClient && cachedCredentialsKey === credentialsKey) {
    return cachedClient;
  }

  cachedClient = new Razorpay({
    key_id: env.RAZORPAY_KEY_ID,
    key_secret: env.RAZORPAY_KEY_SECRET,
  });
  cachedCredentialsKey = credentialsKey;
  return cachedClient;
}
