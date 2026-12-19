import mongoose from 'mongoose';
import { Plan } from '../models/Plan.js';

export function normalizePlanDoc(doc) {
  if (!doc) return null;
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  return {
    id: String(plain._id || plain.id),
    name: plain.name,
    slug: plain.slug,
    description: plain.description,
    price: plain.price,
    currency: plain.currency || 'INR',
    durationMonths: plain.durationMonths,
    durationDays: plain.durationDays,
    features: Array.isArray(plain.features) ? plain.features : [],
    isPopular: Boolean(plain.isPopular),
    isActive: Boolean(plain.isActive),
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
  };
}

export const planRepository = {
  async findActivePlans() {
    const docs = await Plan.find({ isActive: true })
      .sort({ durationMonths: 1 })
      .lean();
    return docs.map(normalizePlanDoc);
  },

  async findActiveById(id) {
    if (!id || !mongoose.Types.ObjectId.isValid(id)) return null;
    const doc = await Plan.findOne({ _id: id, isActive: true }).lean();
    return normalizePlanDoc(doc);
  },

  async findByIdIncludingInactive(id, { session = null } = {}) {
    if (!id || !mongoose.Types.ObjectId.isValid(id)) return null;
    const query = Plan.findById(id);
    if (session) {
      query.session(session);
    }
    const doc = await query.lean();
    return normalizePlanDoc(doc);
  },

  async findBySlug(slug) {
    const normalized = String(slug || '').trim().toLowerCase();
    if (!normalized) return null;
    const doc = await Plan.findOne({ slug: normalized }).lean();
    return normalizePlanDoc(doc);
  },

  async findAllIncludingInactive() {
    const docs = await Plan.find({})
      .sort({ durationMonths: 1, createdAt: 1 })
      .lean();
    return docs.map(normalizePlanDoc);
  },

  async findConflict({ name, slug, excludeId = null } = {}) {
    const conditions = [];
    if (name) {
      conditions.push({ name: String(name).trim() });
    }
    if (slug) {
      conditions.push({ slug: String(slug).trim().toLowerCase() });
    }
    if (conditions.length === 0) return null;

    const query = { $or: conditions };
    if (excludeId && mongoose.Types.ObjectId.isValid(excludeId)) {
      query._id = { $ne: excludeId };
    }
    const doc = await Plan.findOne(query).lean();
    return normalizePlanDoc(doc);
  },

  async createPlan(payload) {
    const doc = await Plan.create(payload);
    return normalizePlanDoc(doc);
  },

  async updatePlanById(id, updates) {
    if (!id || !mongoose.Types.ObjectId.isValid(id)) return null;
    const doc = await Plan.findByIdAndUpdate(
      id,
      { $set: updates },
      { returnDocument: 'after', runValidators: true }
    ).lean();
    return normalizePlanDoc(doc);
  },

  async deletePlanById(id, { session = null } = {}) {
    if (!id || !mongoose.Types.ObjectId.isValid(id)) return null;
    const query = Plan.findByIdAndDelete(id);
    if (session) {
      query.session(session);
    }
    const doc = await query.lean();
    return normalizePlanDoc(doc);
  },
};
