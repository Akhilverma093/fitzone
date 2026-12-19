import mongoose from 'mongoose';

const membershipSchema = new mongoose.Schema(
  {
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
    paymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment',
      default: null,
    },
    startDate: {
      type: Date,
      required: [true, 'Start date is required.'],
    },
    endDate: {
      type: Date,
      required: [true, 'Expiry date is required.'],
      validate: {
        validator(value) {
          return !this.startDate || value > this.startDate;
        },
        message: 'Expiry date must be after start date.',
      },
    },
    status: {
      type: String,
      enum: {
        values: ['active', 'expired', 'cancelled'],
        message: 'Membership status must be active, expired, or cancelled.',
      },
      default: 'active',
    },
    autoDerivedExpiry: {
      type: Boolean,
      default: true,
    },
    source: {
      type: String,
      enum: {
        values: ['razorpay', 'admin_grant'],
        message: 'Membership source must be razorpay or admin_grant.',
      },
      default: 'razorpay',
    },
    grantedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
    auditTrail: {
      type: [
        {
          action: {
            type: String,
            enum: ['granted', 'extended', 'cancelled', 'reactivated', 'updated'],
            required: true,
          },
          actorId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
          },
          actorEmail: {
            type: String,
            trim: true,
            default: '',
          },
          note: {
            type: String,
            trim: true,
            default: '',
          },
          previousEndDate: {
            type: Date,
            default: null,
          },
          newEndDate: {
            type: Date,
            default: null,
          },
          previousStatus: {
            type: String,
            default: null,
          },
          newStatus: {
            type: String,
            default: null,
          },
          at: {
            type: Date,
            default: Date.now,
          },
        },
      ],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

membershipSchema.index({ userId: 1, status: 1, endDate: -1 });
membershipSchema.index({ status: 1, endDate: 1 });
membershipSchema.index(
  { paymentId: 1 },
  {
    unique: true,
    partialFilterExpression: { paymentId: { $type: 'objectId' } },
  }
);

export const Membership = mongoose.model('Membership', membershipSchema);
