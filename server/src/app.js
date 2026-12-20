import mongoose from 'mongoose';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import authRoutes from './routes/authRoutes.js';
import planRoutes from './routes/planRoutes.js';
import membershipRoutes from './routes/membershipRoutes.js';
import paymentRoutes from './routes/paymentRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import userRoutes from './routes/userRoutes.js';
import contactRoutes from './routes/contactRoutes.js';
import { paymentController } from './controllers/paymentController.js';
import { protect } from './middlewares/authMiddleware.js';
import { requireRole } from './middlewares/roleMiddleware.js';
import {
  parseAllowedOrigins,
  parseStrictOriginHeader,
} from './middlewares/csrfMiddleware.js';
import { errorHandler, notFoundHandler } from './middlewares/errorMiddleware.js';
import { AppError } from './utils/AppError.js';

const app = express();

app.set('trust proxy', env.TRUST_PROXY);

app.use(helmet());

const allowedOrigins = parseAllowedOrigins(env.CLIENT_URL);

export function createCorsOptions(originsList = allowedOrigins) {
  return {
    origin(origin, callback) {
      if (origin === undefined) {
        return callback(null, true);
      }
      const normalized = parseStrictOriginHeader(origin);
      if (normalized && originsList.includes(normalized)) {
        return callback(null, true);
      }
      return callback(new AppError('CORS policy: Origin not allowed.', 403));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token'],
    optionsSuccessStatus: 204,
  };
}

app.use(cors(createCorsOptions(allowedOrigins)));

// Mount raw-body Razorpay webhook route BEFORE global express.json()
app.post(
  '/api/payments/webhook',
  express.raw({ type: 'application/json', limit: '64kb' }),
  paymentController.handleWebhook
);

app.use(express.json({ limit: '16kb' }));

app.get('/api/health', (_req, res) => {
  const readyStateMap = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };
  res.status(200).json({
    success: true,
    status: 'ok',
    service: 'fitzone-api',
    database: readyStateMap[mongoose.connection.readyState] || 'unknown',
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/plans', planRoutes);
app.use('/api/memberships', membershipRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/contact', contactRoutes);

app.get('/api/protected-check', protect, (req, res) => {
  res.status(200).json({
    success: true,
    user: req.user,
  });
});

app.get('/api/admin/access-check', protect, requireRole('admin'), (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Admin authorization verified.',
    user: req.user,
  });
});

app.use('/api/admin', adminRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
