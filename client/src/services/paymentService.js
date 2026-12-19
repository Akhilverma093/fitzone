import api from './api';

const RAZORPAY_SCRIPT_URL = 'https://checkout.razorpay.com/v1/checkout.js';
let scriptLoadPromise = null;

export function loadRazorpayScript() {
  if (typeof window !== 'undefined' && typeof window.Razorpay === 'function') {
    return Promise.resolve(true);
  }
  if (scriptLoadPromise) {
    return scriptLoadPromise;
  }

  scriptLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(
      `script[src="${RAZORPAY_SCRIPT_URL}"]`
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(true), { once: true });
      existing.addEventListener(
        'error',
        () => {
          scriptLoadPromise = null;
          reject(new Error('Failed to load Razorpay Checkout script.'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = RAZORPAY_SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => {
      scriptLoadPromise = null;
      reject(new Error('Failed to load Razorpay Checkout script.'));
    };
    document.body.appendChild(script);
  });

  return scriptLoadPromise;
}

export function generateIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  throw new Error('Secure UUID generation is unavailable in this browser.');
}

export const paymentService = {
  async createOrder({ planId, idempotencyKey }) {
    const { data } = await api.post('/payments/create-order', {
      planId,
      idempotencyKey,
    });
    return data;
  },

  async verifyPayment(payload) {
    const response = await api.post('/payments/verify', payload);
    return response.data;
  },

  async reportPaymentFailure(payload) {
    const { data } = await api.post('/payments/report-failure', payload);
    return data;
  },

  async getMyPaymentHistory({ page = 1, limit = 10 } = {}) {
    const { data } = await api.get('/payments/my-history', {
      params: { page, limit },
    });
    return data;
  },
};
