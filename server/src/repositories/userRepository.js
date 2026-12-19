import mongoose from 'mongoose';
import { User } from '../models/User.js';
import { escapeRegex } from '../utils/regex.js';

function normalizeUserDoc(doc) {
  if (!doc) return null;
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  return {
    ...plain,
    id: String(plain._id || plain.id),
  };
}

export function sanitizeUser(user) {
  if (!user) return null;
  const id = user._id ? String(user._id) : String(user.id);
  return {
    id,
    name: user.name,
    email: user.email,
    phone: user.phone || '',
    role: user.role,
    isActive: user.isActive,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export const userRepository = {
  async findByEmail(email) {
    const normalized = String(email || '').trim().toLowerCase();
    if (!normalized) return null;
    const doc = await User.findOne({ email: normalized })
      .select('+passwordHash +resetPasswordToken +resetPasswordExpires')
      .lean();
    return normalizeUserDoc(doc);
  },

  async findById(id, { session = null } = {}) {
    if (!id || !mongoose.Types.ObjectId.isValid(id)) return null;
    const query = User.findById(id);
    if (session) {
      query.session(session);
    }
    const doc = await query.lean();
    return normalizeUserDoc(doc);
  },

  async findByIdWithSecrets(id, { session = null } = {}) {
    if (!id || !mongoose.Types.ObjectId.isValid(id)) return null;
    const query = User.findById(id).select(
      '+passwordHash +resetPasswordToken +resetPasswordExpires'
    );
    if (session) {
      query.session(session);
    }
    const doc = await query.lean();
    return normalizeUserDoc(doc);
  },

  async findByResetTokenHash(tokenHash) {
    if (!tokenHash) return null;
    const doc = await User.findOne({
      resetPasswordToken: tokenHash,
      resetPasswordExpires: { $gt: new Date() },
    })
      .select('+passwordHash +resetPasswordToken +resetPasswordExpires')
      .lean();
    return normalizeUserDoc(doc);
  },

  async create({ name, email, phone = '', passwordHash, role = 'user', isActive = true }) {
    const created = await User.create({
      name: name.trim(),
      email: email.trim().toLowerCase(),
      phone: phone.trim(),
      passwordHash,
      role,
      isActive,
    });
    return normalizeUserDoc(created);
  },

  async updateById(id, updates, { session = null } = {}) {
    if (!id || !mongoose.Types.ObjectId.isValid(id)) return null;
    const query = User.findByIdAndUpdate(
      id,
      { $set: updates },
      {
        returnDocument: 'after',
        runValidators: true,
        ...(session ? { session } : {}),
      }
    ).select('+passwordHash +resetPasswordToken +resetPasswordExpires');
    const doc = await query.lean();
    return normalizeUserDoc(doc);
  },

  async findAdminPaginated({
    search = '',
    role = 'all',
    isActive = 'all',
    page = 1,
    limit = 10,
  } = {}) {
    const query = {};
    if (role === 'user' || role === 'admin') {
      query.role = role;
    }
    if (isActive === true || isActive === 'true') {
      query.isActive = true;
    } else if (isActive === false || isActive === 'false') {
      query.isActive = false;
    }

    const trimmedSearch = String(search || '').trim();
    if (trimmedSearch) {
      const regex = new RegExp(escapeRegex(trimmedSearch), 'i');
      query.$or = [{ name: regex }, { email: regex }];
    }

    const skip = (page - 1) * limit;
    const [docs, total] = await Promise.all([
      User.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      User.countDocuments(query),
    ]);

    return {
      docs: docs.map((doc) => sanitizeUser(normalizeUserDoc(doc))),
      total,
    };
  },

  async countAdminStats({ session = null } = {}) {
    const totalQuery = User.countDocuments({});
    const activeQuery = User.countDocuments({ isActive: true });
    const adminQuery = User.countDocuments({ role: 'admin', isActive: true });
    if (session) {
      totalQuery.session(session);
      activeQuery.session(session);
      adminQuery.session(session);
    }
    const [totalUsers, activeUsers, activeAdmins] = await Promise.all([
      totalQuery,
      activeQuery,
      adminQuery,
    ]);
    return { totalUsers, activeUsers, activeAdmins };
  },

  async countActiveAdmins({ session = null } = {}) {
    const query = User.countDocuments({ role: 'admin', isActive: true });
    if (session) {
      query.session(session);
    }
    return query;
  },

  async findRecentUsers(limit = 5) {
    const docs = await User.find({})
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
    return docs.map((doc) => sanitizeUser(normalizeUserDoc(doc)));
  },

  async findMatchingUserIds(search, { limit = 500 } = {}) {
    const trimmed = String(search || '').trim();
    if (!trimmed) return [];
    const regex = new RegExp(escapeRegex(trimmed), 'i');
    const docs = await User.find({
      $or: [{ name: regex }, { email: regex }],
    })
      .select('_id')
      .limit(limit)
      .lean();
    return docs.map((doc) => doc._id);
  },

  async deleteById(id, { session = null } = {}) {
    if (!id || !mongoose.Types.ObjectId.isValid(id)) return null;
    const query = User.findByIdAndDelete(id);
    if (session) {
      query.session(session);
    }
    return query.lean();
  },

  async deleteByEmails(emails = []) {
    if (process.env.NODE_ENV !== 'test') {
      throw new Error('deleteByEmails() is restricted to test environments.');
    }
    if (!emails.length) return;
    await User.deleteMany({
      email: { $in: emails.map((e) => String(e).trim().toLowerCase()) },
    });
  },
};
