import mongoose from 'mongoose';

const contactInquirySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Full name is required.'],
      trim: true,
      minlength: [2, 'Full name must be at least 2 characters.'],
      maxlength: [80, 'Full name cannot exceed 80 characters.'],
    },
    email: {
      type: String,
      required: [true, 'Email address is required.'],
      lowercase: true,
      trim: true,
      maxlength: [120, 'Email address cannot exceed 120 characters.'],
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Please enter a valid email address.'],
    },
    phone: {
      type: String,
      required: [true, 'Phone number is required.'],
      trim: true,
      maxlength: [20, 'Phone number cannot exceed 20 characters.'],
    },
    message: {
      type: String,
      required: [true, 'Message is required.'],
      trim: true,
      minlength: [10, 'Message must be at least 10 characters.'],
      maxlength: [2000, 'Message cannot exceed 2000 characters.'],
    },
    status: {
      type: String,
      enum: {
        values: ['new', 'in_progress', 'resolved', 'archived'],
        message: 'Invalid contact inquiry status.',
      },
      default: 'new',
    },
    adminNote: {
      type: String,
      trim: true,
      maxlength: [500, 'Admin note cannot exceed 500 characters.'],
      default: '',
    },
    notificationStatus: {
      type: String,
      enum: {
        values: ['pending', 'sent', 'dev_fallback', 'failed'],
        message: 'Invalid notification status.',
      },
      default: 'pending',
    },
    notificationError: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
    notifiedAt: {
      type: Date,
      default: null,
    },
    resolvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    resolvedByEmail: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

contactInquirySchema.index({ status: 1, createdAt: -1 });
contactInquirySchema.index({ notificationStatus: 1, createdAt: -1 });
contactInquirySchema.index({ email: 1, createdAt: -1 });
contactInquirySchema.index({ createdAt: -1 });

export const ContactInquiry = mongoose.model('ContactInquiry', contactInquirySchema);
