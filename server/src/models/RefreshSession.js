import mongoose from 'mongoose';

const REVOCATION_REASONS = [
  '',
  'logout',
  'logout_all',
  'password_change',
  'password_reset',
  'admin_deactivated',
  'reuse_detected',
  'expired',
  'session_cap',
];

const refreshSessionSchema = new mongoose.Schema(
  {
    sessionId: {
      type: String,
      required: [true, 'Session identifier is required.'],
      unique: true,
      trim: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required.'],
    },
    tokenFamily: {
      type: String,
      required: [true, 'Token family identifier is required.'],
      trim: true,
    },
    tokenVersionSnapshot: {
      type: Number,
      required: [true, 'Token version snapshot is required.'],
      min: [0, 'Token version snapshot cannot be negative.'],
    },
    userAgent: {
      type: String,
      trim: true,
      maxlength: [300, 'User agent metadata cannot exceed 300 characters.'],
      default: '',
    },
    ipAddress: {
      type: String,
      trim: true,
      maxlength: [64, 'IP address cannot exceed 64 characters.'],
      default: '',
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
    lastUsedAt: {
      type: Date,
      default: Date.now,
    },
    expiresAt: {
      type: Date,
      required: [true, 'Session expiration timestamp is required.'],
      validate: {
        validator(value) {
          return !this.createdAt || value > this.createdAt;
        },
        message: 'Session expiration must be after creation timestamp.',
      },
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    revokedReason: {
      type: String,
      enum: {
        values: REVOCATION_REASONS,
        message: 'Invalid session revocation reason.',
      },
      default: '',
    },
    reuseDetectedAt: {
      type: Date,
      default: null,
    },
    currentTokenHash: {
      type: String,
      trim: true,
      default: null,
      select: false,
    },
    previousTokenHashes: {
      type: [String],
      default: [],
      select: false,
    },
    rotationCount: {
      type: Number,
      default: 0,
      min: [0, 'Rotation count cannot be negative.'],
    },
    purgeAt: {
      type: Date,
      required: [true, 'Session purge timestamp is required.'],
    },
  },
  {
    timestamps: false,
  }
);

refreshSessionSchema.index({ userId: 1, revokedAt: 1, expiresAt: -1 });
refreshSessionSchema.index({
  userId: 1,
  tokenVersionSnapshot: 1,
  revokedAt: 1,
  expiresAt: -1,
});
refreshSessionSchema.index({ tokenFamily: 1, revokedAt: 1 });
refreshSessionSchema.index(
  { currentTokenHash: 1 },
  {
    unique: true,
    partialFilterExpression: { currentTokenHash: { $type: 'string' } },
  }
);
refreshSessionSchema.index({ previousTokenHashes: 1 });
refreshSessionSchema.index({ purgeAt: 1 }, { expireAfterSeconds: 0 });

export const RefreshSession = mongoose.model(
  'RefreshSession',
  refreshSessionSchema
);
