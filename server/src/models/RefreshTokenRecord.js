import mongoose from 'mongoose';

const refreshTokenRecordSchema = new mongoose.Schema(
  {
    tokenHash: {
      type: String,
      required: [true, 'Hashed refresh token is required.'],
      unique: true,
      trim: true,
      select: false,
    },
    sessionId: {
      type: String,
      required: [true, 'Session identifier is required.'],
      trim: true,
    },
    tokenFamily: {
      type: String,
      required: [true, 'Token family identifier is required.'],
      trim: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required.'],
    },
    rotatedFromHash: {
      type: String,
      trim: true,
      default: null,
      select: false,
    },
    usedAt: {
      type: Date,
      default: null,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
    expiresAt: {
      type: Date,
      required: [true, 'Refresh token expiration timestamp is required.'],
      validate: {
        validator(value) {
          return !this.createdAt || value > this.createdAt;
        },
        message: 'Refresh token expiration must be after creation timestamp.',
      },
    },
    purgeAt: {
      type: Date,
      required: [true, 'Refresh token purge timestamp is required.'],
    },
  },
  {
    timestamps: false,
  }
);

refreshTokenRecordSchema.index({ sessionId: 1, usedAt: 1, revokedAt: 1 });
refreshTokenRecordSchema.index({ tokenFamily: 1, revokedAt: 1 });
refreshTokenRecordSchema.index({ userId: 1, revokedAt: 1 });
refreshTokenRecordSchema.index({ rotatedFromHash: 1 }, { sparse: true });
refreshTokenRecordSchema.index({ purgeAt: 1 }, { expireAfterSeconds: 0 });

export const RefreshTokenRecord = mongoose.model(
  'RefreshTokenRecord',
  refreshTokenRecordSchema
);
