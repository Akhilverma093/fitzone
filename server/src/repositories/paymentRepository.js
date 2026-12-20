import mongoose from 'mongoose';
import { Payment } from '../models/Payment.js';
import { escapeRegex } from '../utils/regex.js';
import { normalizePlanDoc } from './planRepository.js';
import { userRepository } from './userRepository.js';

export function normalizePaymentDoc(doc) {
  if (!doc) return null;
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  const populatedPlan =
    plain.planId && typeof plain.planId === 'object' && plain.planId._id
      ? normalizePlanDoc(plain.planId)
      : null;

  const populatedUser =
    plain.userId && typeof plain.userId === 'object' && plain.userId._id
      ? {
          id: String(plain.userId._id),
          name: plain.userId.name,
          email: plain.userId.email,
          phone: plain.userId.phone || '',
          role: plain.userId.role,
          isActive: plain.userId.isActive,
        }
      : null;

  const populatedMembership =
    plain.membershipId &&
    typeof plain.membershipId === 'object' &&
    plain.membershipId._id
      ? {
          id: String(plain.membershipId._id),
          startDate: plain.membershipId.startDate,
          endDate: plain.membershipId.endDate,
          status: plain.membershipId.status,
        }
      : null;

  return {
    id: String(plain._id || plain.id),
    schemaVersion: plain.schemaVersion ?? 1,
    userId: populatedUser ? populatedUser.id : String(plain.userId?._id || plain.userId),
    user: populatedUser,
    planId: populatedPlan ? populatedPlan.id : String(plain.planId),
    plan: populatedPlan || plain.planSnapshot || null,
    membershipId: populatedMembership
      ? populatedMembership.id
      : plain.membershipId
        ? String(plain.membershipId)
        : null,
    membership: populatedMembership,
    receipt: plain.receipt || null,
    idempotencyKey: plain.idempotencyKey || null,
    reservationStatus: plain.reservationStatus || 'created',
    reservationStartedAt: plain.reservationStartedAt || null,
    leaseExpiresAt: plain.leaseExpiresAt || null,
    reservationLockId: plain.reservationLockId || null,
    razorpayOrderId: plain.razorpayOrderId || null,
    razorpayPaymentId: plain.razorpayPaymentId || null,
    amount: plain.amount,
    amountPaise:
      plain.amountPaise !== undefined
        ? plain.amountPaise
        : Math.round((plain.amount || 0) * 100),
    currency: plain.currency || 'INR',
    planSnapshot: plain.planSnapshot || null,
    status: plain.status,
    verifiedVia: plain.verifiedVia || null,
    paymentMethod: plain.paymentMethod || '',
    failureReason: plain.failureReason || '',
    clientFailureNote: plain.clientFailureNote || '',
    paidAt: plain.paidAt || null,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
  };
}

export function sanitizePaymentForClient(payment) {
  if (!payment) return null;
  return {
    id: payment.id,
    planId: payment.planId,
    plan: payment.plan,
    membershipId: payment.membershipId,
    membership: payment.membership,
    receipt: payment.receipt,
    razorpayOrderId: payment.razorpayOrderId,
    razorpayPaymentId: payment.razorpayPaymentId,
    amount: payment.amount,
    amountPaise: payment.amountPaise,
    currency: payment.currency,
    planSnapshot: payment.planSnapshot,
    status: payment.status,
    verifiedVia: payment.verifiedVia,
    paymentMethod: payment.paymentMethod,
    failureReason: payment.failureReason,
    paidAt: payment.paidAt,
    createdAt: payment.createdAt,
    updatedAt: payment.updatedAt,
  };
}

export function sanitizePaymentForAdmin(payment) {
  if (!payment) return null;
  return {
    ...sanitizePaymentForClient(payment),
    userId: payment.userId,
    user: payment.user || null,
  };
}

export const paymentRepository = {
  async createReservation({
    userId,
    planId,
    receipt,
    idempotencyKey,
    amount,
    amountPaise,
    currency = 'INR',
    planSnapshot,
    reservationStartedAt,
    leaseExpiresAt,
    reservationLockId,
  }) {
    const doc = await Payment.create({
      schemaVersion: 2,
      userId,
      planId,
      receipt,
      idempotencyKey,
      reservationStatus: 'creating',
      reservationStartedAt,
      leaseExpiresAt,
      reservationLockId,
      amount,
      amountPaise,
      currency,
      planSnapshot,
      status: 'pending',
    });
    return normalizePaymentDoc(doc);
  },

  async findByUserIdAndIdempotencyKey(userId, idempotencyKey) {
    if (!userId || !mongoose.Types.ObjectId.isValid(userId) || !idempotencyKey) {
      return null;
    }
    const doc = await Payment.findOne({ userId, idempotencyKey })
      .populate('planId')
      .lean();
    return normalizePaymentDoc(doc);
  },

  async findByOrderId(razorpayOrderId, { session = null } = {}) {
    if (!razorpayOrderId) return null;
    const query = Payment.findOne({ razorpayOrderId }).populate('planId');
    if (session) query.session(session);
    const doc = await query.lean();
    return normalizePaymentDoc(doc);
  },

  async findByReceipt(receipt, { session = null } = {}) {
    if (!receipt) return null;
    const query = Payment.findOne({ receipt }).populate('planId');
    if (session) query.session(session);
    const doc = await query.lean();
    return normalizePaymentDoc(doc);
  },

  async findByOrderIdAndUserId(razorpayOrderId, userId) {
    if (
      !razorpayOrderId ||
      !userId ||
      !mongoose.Types.ObjectId.isValid(userId)
    ) {
      return null;
    }
    const doc = await Payment.findOne({ razorpayOrderId, userId })
      .populate('planId')
      .lean();
    return normalizePaymentDoc(doc);
  },

  async findById(id, { session = null } = {}) {
    if (!id || !mongoose.Types.ObjectId.isValid(id)) return null;
    const query = Payment.findById(id).populate('planId');
    if (session) query.session(session);
    const doc = await query.lean();
    return normalizePaymentDoc(doc);
  },

  async renewReservationLease({ id, lockId, leaseExpiresAt }) {
    if (!id || !lockId) return { modifiedCount: 0 };
    return Payment.updateOne(
      {
        _id: id,
        reservationStatus: 'creating',
        reservationLockId: lockId,
      },
      { $set: { leaseExpiresAt } }
    );
  },

  async finalizeCreatedOrder({ id, lockId, razorpayOrderId }) {
    const doc = await Payment.findOneAndUpdate(
      {
        _id: id,
        reservationStatus: 'creating',
        reservationLockId: lockId,
      },
      {
        $set: {
          razorpayOrderId,
          reservationStatus: 'created',
        },
        $unset: {
          reservationLockId: '',
          leaseExpiresAt: '',
        },
      },
      { returnDocument: 'after' }
    )
      .populate('planId')
      .lean();
    return normalizePaymentDoc(doc);
  },

  async promoteOrderOwnershipSafe({ id, razorpayOrderId }) {
    const doc = await Payment.findOneAndUpdate(
      {
        _id: id,
        reservationStatus: { $in: ['creating', 'reconciliation_required'] },
        $or: [
          { razorpayOrderId: { $exists: false } },
          { razorpayOrderId: null },
          { razorpayOrderId: '' },
          { razorpayOrderId },
        ],
      },
      {
        $set: {
          razorpayOrderId,
          reservationStatus: 'created',
        },
        $unset: {
          reservationLockId: '',
          leaseExpiresAt: '',
        },
      },
      { returnDocument: 'after' }
    )
      .populate('planId')
      .lean();
    return normalizePaymentDoc(doc);
  },

  async claimStaleReservationLease({
    userId,
    idempotencyKey,
    now,
    newLeaseExpiresAt,
    recoveryLockId,
  }) {
    const doc = await Payment.findOneAndUpdate(
      {
        userId,
        idempotencyKey,
        reservationStatus: 'creating',
        leaseExpiresAt: { $lte: now },
      },
      {
        $set: {
          leaseExpiresAt: newLeaseExpiresAt,
          reservationLockId: recoveryLockId,
        },
      },
      { returnDocument: 'after' }
    )
      .populate('planId')
      .lean();
    return normalizePaymentDoc(doc);
  },

  async markReconciliationRequired({ id, lockId }) {
    const doc = await Payment.findOneAndUpdate(
      {
        _id: id,
        reservationStatus: 'creating',
        reservationLockId: lockId,
      },
      {
        $set: {
          reservationStatus: 'reconciliation_required',
        },
        $unset: {
          reservationLockId: '',
          leaseExpiresAt: '',
        },
      },
      { returnDocument: 'after' }
    ).lean();
    return normalizePaymentDoc(doc);
  },

  async transitionToPaidAtomic(
    {
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
      verifiedVia,
      paymentMethod = '',
      paidAt = new Date(),
    },
    { session = null } = {}
  ) {
    const updateSet = {
      status: 'paid',
      razorpayPaymentId,
      verifiedVia,
      failureReason: '',
      paidAt,
      reservationStatus: 'created',
    };
    if (paymentMethod) {
      updateSet.paymentMethod = paymentMethod;
    }
    if (razorpaySignature) {
      updateSet.razorpaySignature = razorpaySignature;
    }

    const query = Payment.findOneAndUpdate(
      {
        razorpayOrderId,
        status: { $in: ['pending', 'failed'] },
      },
      {
        $set: updateSet,
        $unset: {
          reservationLockId: '',
          leaseExpiresAt: '',
        },
      },
      {
        returnDocument: 'after',
        ...(session ? { session } : {}),
      }
    ).populate('planId');

    const doc = await query.lean();
    return normalizePaymentDoc(doc);
  },

  async transitionPendingToFailed(
    { razorpayOrderId, failureReason = '', razorpayPaymentId = undefined },
    { session = null } = {}
  ) {
    const updateSet = {
      status: 'failed',
      failureReason: String(failureReason || 'Payment failed.').slice(0, 500),
    };
    if (razorpayPaymentId) {
      updateSet.razorpayPaymentId = razorpayPaymentId;
    }

    const query = Payment.findOneAndUpdate(
      {
        razorpayOrderId,
        status: 'pending',
      },
      { $set: updateSet },
      {
        returnDocument: 'after',
        ...(session ? { session } : {}),
      }
    ).populate('planId');

    const doc = await query.lean();
    return normalizePaymentDoc(doc);
  },

  async attachMembershipId({ paymentId, membershipId }, { session = null } = {}) {
    const query = Payment.findOneAndUpdate(
      {
        _id: paymentId,
        $or: [
          { membershipId: null },
          { membershipId: { $exists: false } },
          { membershipId },
        ],
      },
      { $set: { membershipId } },
      {
        returnDocument: 'after',
        ...(session ? { session } : {}),
      }
    )
      .populate('planId')
      .populate('membershipId');
    const doc = await query.lean();
    return normalizePaymentDoc(doc);
  },

  async deleteUnconfirmedReservation({ id, lockId }) {
    if (!id || !mongoose.Types.ObjectId.isValid(id)) return { deletedCount: 0 };
    return Payment.deleteOne({
      _id: id,
      reservationStatus: 'creating',
      ...(lockId ? { reservationLockId: lockId } : {}),
      $or: [
        { razorpayOrderId: { $exists: false } },
        { razorpayOrderId: null },
        { razorpayOrderId: '' },
      ],
    });
  },

  async findPaidWithoutMembership({ limit = 50 } = {}) {
    const docs = await Payment.find({
      status: 'paid',
      $or: [{ membershipId: null }, { membershipId: { $exists: false } }],
    })
      .sort({ paidAt: 1, createdAt: 1 })
      .limit(limit)
      .populate('planId')
      .lean();
    return docs.map(normalizePaymentDoc);
  },

  async recordClientFailureNote({ razorpayOrderId, userId, note }) {
    const doc = await Payment.findOneAndUpdate(
      {
        razorpayOrderId,
        userId,
        status: 'pending',
      },
      {
        $set: {
          clientFailureNote: String(note || '').slice(0, 500),
        },
      },
      { returnDocument: 'after' }
    ).lean();
    return normalizePaymentDoc(doc);
  },

  async findHistoryByUserId(userId, { page = 1, limit = 10 } = {}) {
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      return { docs: [], total: 0 };
    }
    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      Payment.find({ userId })
        .populate('planId')
        .populate('membershipId', 'startDate endDate status')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Payment.countDocuments({ userId }),
    ]);

    return {
      docs: docs.map(normalizePaymentDoc),
      total,
    };
  },

  async findAdminPaginated({
    status = 'all',
    search = '',
    fromDate = null,
    toDate = null,
    page = 1,
    limit = 10,
  } = {}) {
    const query = {};
    if (['pending', 'paid', 'failed', 'refunded'].includes(status)) {
      query.status = status;
    }

    if (fromDate || toDate) {
      query.createdAt = {};
      if (fromDate) query.createdAt.$gte = fromDate;
      if (toDate) query.createdAt.$lte = toDate;
    }

    const trimmedSearch = String(search || '').trim();
    if (trimmedSearch) {
      const regex = new RegExp(escapeRegex(trimmedSearch), 'i');
      const matchingIds = await userRepository.findMatchingUserIds(trimmedSearch, {
        limit: 500,
      });
      const searchClauses = [
        { razorpayOrderId: regex },
        { razorpayPaymentId: regex },
        { receipt: regex },
      ];
      if (matchingIds.length > 0) {
        searchClauses.push({ userId: { $in: matchingIds } });
      }
      query.$or = searchClauses;
    }

    const skip = (page - 1) * limit;
    const paidMatch = {
      ...query,
      status: 'paid',
    };
    const isExplicitNonPaidFilter =
      ['pending', 'failed', 'refunded'].includes(status);

    const [docs, total, paidAgg] = await Promise.all([
      Payment.find(query)
        .populate('userId', 'name email phone role isActive')
        .populate('planId')
        .populate('membershipId', 'startDate endDate status')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Payment.countDocuments(query),
      isExplicitNonPaidFilter
        ? Promise.resolve([])
        : Payment.aggregate([
            { $match: paidMatch },
            {
              $group: {
                _id: null,
                totalRevenue: { $sum: '$amount' },
                totalSuccessfulPayments: { $sum: 1 },
              },
            },
          ]),
    ]);

    const aggRow = paidAgg[0] || {
      totalRevenue: 0,
      totalSuccessfulPayments: 0,
    };

    return {
      docs: docs.map((doc) => sanitizePaymentForAdmin(normalizePaymentDoc(doc))),
      total,
      summary: {
        totalRevenue: aggRow.totalRevenue || 0,
        totalSuccessfulPayments: aggRow.totalSuccessfulPayments || 0,
      },
    };
  },

  async getAdminStatsSummary({ recentLimit = 5 } = {}) {
    const [paidAgg, recentDocs] = await Promise.all([
      Payment.aggregate([
        { $match: { status: 'paid' } },
        {
          $group: {
            _id: null,
            totalRevenue: { $sum: '$amount' },
            totalSuccessfulPayments: { $sum: 1 },
          },
        },
      ]),
      Payment.find({})
        .populate('userId', 'name email phone role isActive')
        .populate('planId')
        .populate('membershipId', 'startDate endDate status')
        .sort({ createdAt: -1 })
        .limit(recentLimit)
        .lean(),
    ]);

    const aggRow = paidAgg[0] || {
      totalRevenue: 0,
      totalSuccessfulPayments: 0,
    };

    return {
      totalRevenue: aggRow.totalRevenue || 0,
      totalSuccessfulPayments: aggRow.totalSuccessfulPayments || 0,
      recentTransactions: recentDocs.map((doc) =>
        sanitizePaymentForAdmin(normalizePaymentDoc(doc))
      ),
    };
  },

  async existsByUserId(userId, { session = null } = {}) {
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) return false;
    const query = Payment.exists({ userId });
    if (session) {
      query.session(session);
    }
    const existing = await query;
    return Boolean(existing);
  },

  async existsByPlanId(planId, { session = null } = {}) {
    if (!planId || !mongoose.Types.ObjectId.isValid(planId)) return false;
    const query = Payment.exists({ planId });
    if (session) {
      query.session(session);
    }
    const existing = await query;
    return Boolean(existing);
  },

  async countByPlanIds() {
    const rows = await Payment.aggregate([
      { $group: { _id: '$planId', count: { $sum: 1 } } },
    ]);
    return new Map(rows.map((row) => [String(row._id), row.count]));
  },

  async deleteByUserIds(userIds = []) {
    if (process.env.NODE_ENV !== 'test') {
      throw new Error('deleteByUserIds() is restricted to test environments.');
    }
    if (!userIds.length) return;
    await Payment.deleteMany({ userId: { $in: userIds } });
  },
};
