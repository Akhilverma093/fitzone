import crypto from 'node:crypto';

/**
 * Phase 4 in-memory user store behind an async repository interface.
 * Phase 5 will replace the backing store with the Mongoose User model
 * without requiring changes to services, controllers, or middleware.
 */
const usersById = new Map();

export function sanitizeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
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
    for (const user of usersById.values()) {
      if (user.email === normalized) {
        return { ...user };
      }
    }
    return null;
  },

  async findById(id) {
    const user = usersById.get(id);
    return user ? { ...user } : null;
  },

  async findByResetTokenHash(tokenHash) {
    const now = Date.now();
    for (const user of usersById.values()) {
      if (
        user.resetPasswordToken &&
        user.resetPasswordToken === tokenHash &&
        user.resetPasswordExpires &&
        user.resetPasswordExpires > now
      ) {
        return { ...user };
      }
    }
    return null;
  },

  async create({ name, email, phone = '', passwordHash, role = 'user', isActive = true }) {
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const record = {
      id,
      name: name.trim(),
      email: email.trim().toLowerCase(),
      phone: phone.trim(),
      passwordHash,
      role,
      isActive,
      resetPasswordToken: null,
      resetPasswordExpires: null,
      createdAt: now,
      updatedAt: now,
    };
    usersById.set(id, record);
    return { ...record };
  },

  async updateById(id, updates) {
    const existing = usersById.get(id);
    if (!existing) return null;
    const updated = {
      ...existing,
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    usersById.set(id, updated);
    return { ...updated };
  },

  async clearAll() {
    usersById.clear();
  },
};
