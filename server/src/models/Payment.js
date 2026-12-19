import mongoose from 'mongoose';

function isPhase7Payment() {
  return this.isNew || (this.schemaVersion != null && this.schemaVersion >= 2);
}

const planSnapshotSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, trim: true },
    durationMonths: { type: Number, required: true, min: 1 },
    durationDays: { type: Number, required: true, min: 1 },
    price: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const paymentSchema = new mongoose.Schema(
  {
    schemaVersion: {
      type: Number,
      enum: [1, 2],
      immutable: true,
      get(value) {
        return value == null ? 1 : value;
      },
      default() {
        return this.isNew ? 2 : 1;
      },
      validate: {
        validator(value) {
          return !this.isNew || value === 2;
        },
        message: 'New payments must use schemaVersion 2.',
      },
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required.'],
    },
    planId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Plan',
      required: [true, 'Plan reference is required.'],
    },
    membershipId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Membership',
      default: null,
    },
    receipt: {
      type: String,
      trim: true,
      required: [isPhase7Payment, 'Order receipt is required.'],
    },
    idempotencyKey: {
      type: String,
      trim: true,
      required: [isPhase7Payment, 'Idempotency key is required.'],
    },
    reservationStatus: {
      type: String,
      enum: {
        values: ['creating', 'created', 'reconciliation_required'],
        message:
          'Reservation status must be creating, created, or reconciliation_required.',
      },
      default: 'created',
    },
    reservationStartedAt: {
      type: Date,
      default: Date.now,
    },
    leaseExpiresAt: {
      type: Date,
      default: undefined,
    },
    reservationLockId: {
      type: String,
      default: undefined,
    },
    razorpayOrderId: {
      type: String,
      trim: true,
      default: undefined,
    },
    razorpayPaymentId: {
      type: String,
      trim: true,
      default: undefined,
    },
    razorpaySignature: {
      type: String,
      select: false,
    },
    amount: {
      type: Number,
      required: [true, 'Payment amount is required.'],
      min: [0, 'Payment amount cannot be negative.'],
    },
    amountPaise: {
      type: Number,
      min: [0, 'Amount in paise cannot be negative.'],
      required: [isPhase7Payment, 'Amount in paise is required.'],
    },
    currency: {
      type: String,
      default: 'INR',
      uppercase: true,
      trim: true,
    },
    planSnapshot: {
      type: planSnapshotSchema,
      default: undefined,
      required: [isPhase7Payment, 'Plan snapshot is required.'],
    },
    status: {
      type: String,
      enum: {
        values: ['pending', 'paid', 'failed', 'refunded'],
        message: 'Payment status must be pending, paid, failed, or refunded.',
      },
      default: 'pending',
    },
    verifiedVia: {
      type: String,
      enum: ['checkout', 'webhook', null],
      default: null,
    },
    paymentMethod: {
      type: String,
      trim: true,
      default: '',
    },
    failureReason: {
      type: String,
      trim: true,
      default: '',
    },
    clientFailureNote: {
      type: String,
      trim: true,
      default: '',
    },
    paidAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

paymentSchema.index(
  { receipt: 1 },
  {
    unique: true,
    partialFilterExpression: { receipt: { $type: 'string', $gt: '' } },
  }
);
paymentSchema.index(
  { razorpayOrderId: 1 },
  {
    unique: true,
    partialFilterExpression: { razorpayOrderId: { $type: 'string', $gt: '' } },
  }
);
paymentSchema.index(
  { razorpayPaymentId: 1 },
  {
    unique: true,
    partialFilterExpression: { razorpayPaymentId: { $type: 'string', $gt: '' } },
  }
);
paymentSchema.index(
  { userId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: 'string', $gt: '' } },
  }
);
paymentSchema.index({ userId: 1, createdAt: -1 });
paymentSchema.index({ status: 1, paidAt: -1 });

export const Payment = mongoose.model('Payment', paymentSchema);
