import mongoose from 'mongoose';

const planSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Plan name is required.'],
      unique: true,
      trim: true,
    },
    slug: {
      type: String,
      required: [true, 'Plan slug is required.'],
      unique: true,
      lowercase: true,
      trim: true,
      enum: {
        values: ['monthly', 'half-yearly', 'yearly'],
        message: 'Slug must be monthly, half-yearly, or yearly.',
      },
    },
    description: {
      type: String,
      required: [true, 'Plan description is required.'],
      trim: true,
    },
    price: {
      type: Number,
      required: [true, 'Plan price is required.'],
      min: [0, 'Plan price cannot be negative.'],
    },
    currency: {
      type: String,
      default: 'INR',
      uppercase: true,
      trim: true,
    },
    durationMonths: {
      type: Number,
      required: [true, 'Duration in months is required.'],
      enum: {
        values: [1, 6, 12],
        message: 'Duration months must be 1, 6, or 12.',
      },
    },
    durationDays: {
      type: Number,
      required: [true, 'Duration in days is required.'],
      min: [1, 'Duration days must be at least 1.'],
    },
    features: {
      type: [String],
      default: [],
    },
    isPopular: {
      type: Boolean,
      default: false,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    deleteLockId: {
      type: String,
      default: null,
      select: false,
    },
    deleteLockExpiresAt: {
      type: Date,
      default: null,
      select: false,
    },
  },
  {
    timestamps: true,
  }
);

planSchema.index({ isActive: 1, durationMonths: 1 });

export const Plan = mongoose.model('Plan', planSchema);
