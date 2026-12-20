import mongoose from 'mongoose';
import { ContactInquiry } from '../models/ContactInquiry.js';
import { escapeRegex } from '../utils/regex.js';

function normalizePopulatedAdmin(userDoc) {
  if (!userDoc || typeof userDoc !== 'object' || !userDoc._id) return null;
  return {
    id: String(userDoc._id),
    name: userDoc.name,
    email: userDoc.email,
    role: userDoc.role,
    isActive: userDoc.isActive,
  };
}

export function normalizeInquiryDoc(doc) {
  if (!doc) return null;
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  const populatedResolver = normalizePopulatedAdmin(plain.resolvedBy);

  return {
    id: String(plain._id || plain.id),
    name: plain.name,
    email: plain.email,
    phone: plain.phone,
    message: plain.message,
    status: plain.status || 'new',
    adminNote: plain.adminNote || '',
    notificationStatus: plain.notificationStatus || 'pending',
    notificationError: plain.notificationError || '',
    notifiedAt: plain.notifiedAt || null,
    resolvedBy: populatedResolver
      ? populatedResolver.id
      : plain.resolvedBy
        ? String(plain.resolvedBy._id || plain.resolvedBy)
        : null,
    resolvedByEmail: plain.resolvedByEmail || populatedResolver?.email || '',
    resolvedByUser: populatedResolver,
    resolvedAt: plain.resolvedAt || null,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
  };
}

export function sanitizeInquiryForPublic(inquiry) {
  if (!inquiry) return null;
  return {
    id: inquiry.id,
    name: inquiry.name,
    email: inquiry.email,
    phone: inquiry.phone,
    message: inquiry.message,
    status: inquiry.status,
    createdAt: inquiry.createdAt,
  };
}

export function sanitizeInquiryForAdmin(inquiry) {
  if (!inquiry) return null;
  return {
    id: inquiry.id,
    name: inquiry.name,
    email: inquiry.email,
    phone: inquiry.phone,
    message: inquiry.message,
    status: inquiry.status,
    adminNote: inquiry.adminNote || '',
    notificationStatus: inquiry.notificationStatus,
    notificationError: inquiry.notificationError || '',
    notifiedAt: inquiry.notifiedAt || null,
    resolvedBy: inquiry.resolvedBy || null,
    resolvedByEmail: inquiry.resolvedByEmail || '',
    resolvedByUser: inquiry.resolvedByUser || null,
    resolvedAt: inquiry.resolvedAt || null,
    createdAt: inquiry.createdAt,
    updatedAt: inquiry.updatedAt,
  };
}

export const contactRepository = {
  async create({ name, email, phone, message }) {
    const doc = await ContactInquiry.create({
      name,
      email,
      phone,
      message,
      status: 'new',
      notificationStatus: 'pending',
    });
    return normalizeInquiryDoc(doc);
  },

  async updateNotificationState(
    id,
    { notificationStatus, notifiedAt = null, notificationError = '' }
  ) {
    if (!id || !mongoose.Types.ObjectId.isValid(id)) return null;
    const doc = await ContactInquiry.findOneAndUpdate(
      { _id: id, notificationStatus: 'pending' },
      {
        $set: {
          notificationStatus,
          notifiedAt,
          notificationError: String(notificationError || '').slice(0, 300),
        },
      },
      { returnDocument: 'after', runValidators: true }
    ).lean();
    return normalizeInquiryDoc(doc);
  },

  async findByIdPopulated(id, { session = null } = {}) {
    if (!id || !mongoose.Types.ObjectId.isValid(id)) return null;
    const query = ContactInquiry.findById(id).populate(
      'resolvedBy',
      'name email role isActive'
    );
    if (session) {
      query.session(session);
    }
    const doc = await query.lean();
    return normalizeInquiryDoc(doc);
  },

  async updateAdminById(id, updates, { session = null } = {}) {
    if (!id || !mongoose.Types.ObjectId.isValid(id)) return null;
    const query = ContactInquiry.findByIdAndUpdate(
      id,
      { $set: updates },
      {
        returnDocument: 'after',
        runValidators: true,
        ...(session ? { session } : {}),
      }
    ).populate('resolvedBy', 'name email role isActive');
    const doc = await query.lean();
    return normalizeInquiryDoc(doc);
  },

  async findAdminPaginated({
    status = 'all',
    notificationStatus = 'all',
    search = '',
    page = 1,
    limit = 10,
  } = {}) {
    const query = {};
    if (['new', 'in_progress', 'resolved', 'archived'].includes(status)) {
      query.status = status;
    }
    if (
      ['pending', 'sent', 'dev_fallback', 'failed'].includes(notificationStatus)
    ) {
      query.notificationStatus = notificationStatus;
    }

    const trimmedSearch = String(search || '').trim();
    if (trimmedSearch) {
      const regex = new RegExp(escapeRegex(trimmedSearch), 'i');
      query.$or = [
        { name: regex },
        { email: regex },
        { phone: regex },
        { message: regex },
      ];
    }

    const skip = (page - 1) * limit;
    const [docs, total, summaryAgg] = await Promise.all([
      ContactInquiry.find(query)
        .populate('resolvedBy', 'name email role isActive')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      ContactInquiry.countDocuments(query),
      ContactInquiry.aggregate([
        {
          $group: {
            _id: null,
            totalAll: { $sum: 1 },
            newCount: {
              $sum: { $cond: [{ $eq: ['$status', 'new'] }, 1, 0] },
            },
            inProgressCount: {
              $sum: { $cond: [{ $eq: ['$status', 'in_progress'] }, 1, 0] },
            },
            resolvedCount: {
              $sum: { $cond: [{ $eq: ['$status', 'resolved'] }, 1, 0] },
            },
            archivedCount: {
              $sum: { $cond: [{ $eq: ['$status', 'archived'] }, 1, 0] },
            },
            failedNotifications: {
              $sum: { $cond: [{ $eq: ['$notificationStatus', 'failed'] }, 1, 0] },
            },
          },
        },
      ]),
    ]);

    const summaryRow = summaryAgg[0] || {
      totalAll: 0,
      newCount: 0,
      inProgressCount: 0,
      resolvedCount: 0,
      archivedCount: 0,
      failedNotifications: 0,
    };

    return {
      docs: docs.map((doc) => sanitizeInquiryForAdmin(normalizeInquiryDoc(doc))),
      total,
      summary: {
        total: summaryRow.totalAll,
        new: summaryRow.newCount,
        in_progress: summaryRow.inProgressCount,
        resolved: summaryRow.resolvedCount,
        archived: summaryRow.archivedCount,
        failedNotifications: summaryRow.failedNotifications,
      },
    };
  },

  async existsResolvedByUserId(userId, { session = null } = {}) {
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) return false;
    const query = ContactInquiry.exists({ resolvedBy: userId });
    if (session) {
      query.session(session);
    }
    const existing = await query;
    return Boolean(existing);
  },

  async deleteByEmails(emails = []) {
    if (process.env.NODE_ENV !== 'test') {
      throw new Error('deleteByEmails() is restricted to test environments.');
    }
    if (!emails.length) return;
    await ContactInquiry.deleteMany({
      email: { $in: emails.map((e) => String(e).trim().toLowerCase()) },
    });
  },
};
