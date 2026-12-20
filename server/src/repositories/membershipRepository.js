import mongoose from 'mongoose';
import { Membership } from '../models/Membership.js';
import { normalizePlanDoc } from './planRepository.js';
import { userRepository } from './userRepository.js';

function normalizePopulatedUser(userDoc) {
  if (!userDoc || typeof userDoc !== 'object' || !userDoc._id) return null;
  return {
    id: String(userDoc._id),
    name: userDoc.name,
    email: userDoc.email,
    phone: userDoc.phone || '',
    role: userDoc.role,
    isActive: userDoc.isActive,
  };
}

export function normalizeMembershipDoc(doc) {
  if (!doc) return null;
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  const populatedPlan =
    plain.planId && typeof plain.planId === 'object' && plain.planId._id
      ? normalizePlanDoc(plain.planId)
      : null;
  const populatedUser = normalizePopulatedUser(plain.userId);
  const populatedGrantedBy = normalizePopulatedUser(plain.grantedBy);
  const paymentId = plain.paymentId ? String(plain.paymentId._id || plain.paymentId) : null;
  const source = plain.source || (paymentId ? 'razorpay' : 'admin_grant');

  return {
    id: String(plain._id || plain.id),
    userId: populatedUser ? populatedUser.id : String(plain.userId?._id || plain.userId),
    user: populatedUser,
    planId: populatedPlan ? populatedPlan.id : String(plain.planId),
    plan: populatedPlan,
    paymentId,
    source,
    isManualGrant: source === 'admin_grant' || !paymentId,
    grantedBy: populatedGrantedBy
      ? populatedGrantedBy.id
      : plain.grantedBy
        ? String(plain.grantedBy._id || plain.grantedBy)
        : null,
    grantedByUser: populatedGrantedBy,
    startDate: plain.startDate,
    endDate: plain.endDate,
    status: plain.status,
    autoDerivedExpiry: Boolean(plain.autoDerivedExpiry),
    notes: plain.notes || '',
    auditTrail: Array.isArray(plain.auditTrail)
      ? plain.auditTrail.map((entry) => ({
          id: entry._id ? String(entry._id) : undefined,
          action: entry.action,
          actorId: entry.actorId ? String(entry.actorId._id || entry.actorId) : null,
          actorEmail: entry.actorEmail || '',
          note: entry.note || '',
          previousEndDate: entry.previousEndDate || null,
          newEndDate: entry.newEndDate || null,
          previousStatus: entry.previousStatus || null,
          newStatus: entry.newStatus || null,
          at: entry.at,
        }))
      : [],
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
  };
}

export const membershipRepository = {
  async syncExpiredByUserId(userId, now = new Date(), { session = null } = {}) {
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      return { modifiedCount: 0 };
    }
    return Membership.updateMany(
      {
        userId,
        status: 'active',
        endDate: { $lte: now },
      },
      { $set: { status: 'expired' } },
      session ? { session } : undefined
    );
  },

  async syncAllExpired(now = new Date(), { session = null } = {}) {
    return Membership.updateMany(
      {
        status: 'active',
        endDate: { $lte: now },
      },
      { $set: { status: 'expired' } },
      session ? { session } : undefined
    );
  },

  async findById(id, { session = null } = {}) {
    if (!id || !mongoose.Types.ObjectId.isValid(id)) return null;
    const query = Membership.findById(id).populate('planId');
    if (session) {
      query.session(session);
    }
    const doc = await query.lean();
    return normalizeMembershipDoc(doc);
  },

  async findByPaymentId(paymentId, { session = null } = {}) {
    if (!paymentId || !mongoose.Types.ObjectId.isValid(paymentId)) return null;
    const query = Membership.findOne({ paymentId })
      .populate('planId')
      .populate('userId', 'name email phone role isActive')
      .populate('grantedBy', 'name email role isActive');
    if (session) {
      query.session(session);
    }
    const doc = await query.lean();
    return normalizeMembershipDoc(doc);
  },

  async deleteById(id) {
    if (!id || !mongoose.Types.ObjectId.isValid(id)) return null;
    const doc = await Membership.findByIdAndDelete(id).lean();
    return normalizeMembershipDoc(doc);
  },

  async findAllByUserId(userId, { session = null } = {}) {
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) return [];
    const query = Membership.find({ userId })
      .populate('planId')
      .sort({ startDate: 1, createdAt: 1 });
    if (session) {
      query.session(session);
    }
    const docs = await query.lean();
    return docs.map(normalizeMembershipDoc);
  },

  async findLatestNonCancelledActiveByUserId(
    userId,
    now = new Date(),
    { session = null } = {}
  ) {
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) return null;
    const query = Membership.findOne({
      userId,
      status: 'active',
      endDate: { $gt: now },
    }).sort({ endDate: -1, startDate: -1, createdAt: -1 });
    if (session) {
      query.session(session);
    }
    const doc = await query.lean();
    return normalizeMembershipDoc(doc);
  },

  async findHistoryByUserId(
    userId,
    { page = 1, limit = 10, session = null } = {}
  ) {
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      return { docs: [], total: 0 };
    }
    const skip = (page - 1) * limit;

    const listQuery = Membership.find({ userId })
      .populate('planId')
      .sort({ startDate: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit);
    const countQuery = Membership.countDocuments({ userId });

    if (session) {
      listQuery.session(session);
      countQuery.session(session);
    }

    const [docs, total] = await Promise.all([listQuery.lean(), countQuery]);
    return {
      docs: docs.map(normalizeMembershipDoc),
      total,
    };
  },

  async create(
    {
      userId,
      planId,
      paymentId = null,
      startDate,
      endDate,
      status = 'active',
      autoDerivedExpiry = true,
      source = paymentId ? 'razorpay' : 'admin_grant',
      grantedBy = null,
      notes = '',
      auditTrail = [],
    },
    { session = null } = {}
  ) {
    const doc = new Membership({
      userId,
      planId,
      paymentId,
      startDate,
      endDate,
      status,
      autoDerivedExpiry,
      source,
      grantedBy,
      notes,
      auditTrail,
    });
    await doc.save(session ? { session } : undefined);
    const populatedQuery = Membership.findById(doc._id)
      .populate('planId')
      .populate('userId', 'name email phone role isActive')
      .populate('grantedBy', 'name email role isActive');
    if (session) {
      populatedQuery.session(session);
    }
    const populated = await populatedQuery.lean();
    return normalizeMembershipDoc(populated);
  },

  async findByIdPopulated(id, { session = null } = {}) {
    if (!id || !mongoose.Types.ObjectId.isValid(id)) return null;
    const query = Membership.findById(id)
      .populate('planId')
      .populate('userId', 'name email phone role isActive')
      .populate('grantedBy', 'name email role isActive');
    if (session) {
      query.session(session);
    }
    const doc = await query.lean();
    return normalizeMembershipDoc(doc);
  },

  async updateByIdWithAudit(
    id,
    updates,
    auditEntry,
    { session = null, expectedState = null } = {}
  ) {
    if (!id || !mongoose.Types.ObjectId.isValid(id)) return null;
    const filter = { _id: id };
    if (expectedState) {
      if (expectedState.status !== undefined) {
        filter.status = expectedState.status;
      }
      if (expectedState.endDate !== undefined) {
        filter.endDate = new Date(expectedState.endDate);
      }
      if (expectedState.updatedAt !== undefined) {
        filter.updatedAt = new Date(expectedState.updatedAt);
      }
    }
    const updateQuery = {
      ...(Object.keys(updates).length > 0 ? { $set: updates } : {}),
      ...(auditEntry ? { $push: { auditTrail: auditEntry } } : {}),
    };
    const query = Membership.findOneAndUpdate(filter, updateQuery, {
      returnDocument: 'after',
      runValidators: true,
      ...(session ? { session } : {}),
    })
      .populate('planId')
      .populate('userId', 'name email phone role isActive')
      .populate('grantedBy', 'name email role isActive');
    const doc = await query.lean();
    return normalizeMembershipDoc(doc);
  },

  async findAdminPaginated({
    status = 'all',
    search = '',
    page = 1,
    limit = 10,
    now = new Date(),
  } = {}) {
    const query = {};
    if (status === 'active') {
      query.status = 'active';
      query.startDate = { $lte: now };
      query.endDate = { $gt: now };
    } else if (status === 'scheduled') {
      query.status = 'active';
      query.startDate = { $gt: now };
      query.endDate = { $gt: now };
    } else if (status === 'expired') {
      query.$or = [
        { status: 'expired' },
        { status: 'active', endDate: { $lte: now } },
      ];
    } else if (status === 'cancelled') {
      query.status = 'cancelled';
    }

    const trimmedSearch = String(search || '').trim();
    if (trimmedSearch) {
      const matchingIds = await userRepository.findMatchingUserIds(trimmedSearch, {
        limit: 500,
      });
      if (matchingIds.length === 0) {
        return { docs: [], total: 0 };
      }
      query.userId = { $in: matchingIds };
    }

    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      Membership.find(query)
        .populate('planId')
        .populate('userId', 'name email phone role isActive')
        .populate('grantedBy', 'name email role isActive')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Membership.countDocuments(query),
    ]);

    return {
      docs: docs.map(normalizeMembershipDoc),
      total,
    };
  },

  async countAdminStats(now = new Date()) {
    const [active, scheduled, expired, cancelled] = await Promise.all([
      Membership.countDocuments({
        status: 'active',
        startDate: { $lte: now },
        endDate: { $gt: now },
      }),
      Membership.countDocuments({
        status: 'active',
        startDate: { $gt: now },
        endDate: { $gt: now },
      }),
      Membership.countDocuments({
        $or: [
          { status: 'expired' },
          { status: 'active', endDate: { $lte: now } },
        ],
      }),
      Membership.countDocuments({ status: 'cancelled' }),
    ]);

    return { active, scheduled, expired, cancelled };
  },

  async existsByUserId(userId, { session = null } = {}) {
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) return false;
    const query = Membership.exists({ userId });
    if (session) {
      query.session(session);
    }
    const existing = await query;
    return Boolean(existing);
  },

  async existsActorReferenceByUserId(userId, { session = null } = {}) {
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) return false;
    const query = Membership.exists({
      $or: [{ grantedBy: userId }, { 'auditTrail.actorId': userId }],
    });
    if (session) {
      query.session(session);
    }
    const existing = await query;
    return Boolean(existing);
  },

  async existsByPlanId(planId, { session = null } = {}) {
    if (!planId || !mongoose.Types.ObjectId.isValid(planId)) return false;
    const query = Membership.exists({ planId });
    if (session) {
      query.session(session);
    }
    const existing = await query;
    return Boolean(existing);
  },

  async countByPlanIds() {
    const rows = await Membership.aggregate([
      { $group: { _id: '$planId', count: { $sum: 1 } } },
    ]);
    return new Map(rows.map((row) => [String(row._id), row.count]));
  },

  async deleteByUserIds(userIds = []) {
    if (process.env.NODE_ENV !== 'test') {
      throw new Error('deleteByUserIds() is restricted to test environments.');
    }
    if (!userIds.length) return;
    await Membership.deleteMany({ userId: { $in: userIds } });
  },
};
