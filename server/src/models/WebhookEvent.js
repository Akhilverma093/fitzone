import mongoose from 'mongoose';

const webhookEventSchema = new mongoose.Schema(
  {
    eventId: {
      type: String,
      required: [true, 'Razorpay event ID is required.'],
      unique: true,
      trim: true,
    },
    eventType: {
      type: String,
      required: [true, 'Webhook event type is required.'],
      trim: true,
    },
    razorpayOrderId: {
      type: String,
      trim: true,
      default: '',
      index: true,
    },
    razorpayPaymentId: {
      type: String,
      trim: true,
      default: '',
    },
    status: {
      type: String,
      enum: ['processed', 'ignored'],
      default: 'processed',
    },
    processedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

export const WebhookEvent = mongoose.model('WebhookEvent', webhookEventSchema);
