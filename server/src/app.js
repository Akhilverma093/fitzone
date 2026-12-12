import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import authRoutes from './routes/authRoutes.js';
import { protect } from './middlewares/authMiddleware.js';
import { requireRole } from './middlewares/roleMiddleware.js';
import { errorHandler, notFoundHandler } from './middlewares/errorMiddleware.js';

const app = express();

app.use(helmet());

const allowedOrigins = env.CLIENT_URL.split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      // Allow server-to-server / curl / test clients without Origin header
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error('CORS policy: Origin not allowed.'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

app.use(express.json({ limit: '16kb' }));

app.get('/api/health', (_req, res) => {
  res.status(200).json({
    success: true,
    status: 'ok',
    service: 'fitzone-api',
  });
});

app.use('/api/auth', authRoutes);

// Role-based access verification endpoints for Phase 4 protected/admin route checks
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

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
