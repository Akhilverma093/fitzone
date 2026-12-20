import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { RefreshSession } from '../models/RefreshSession.js';
import { RefreshTokenRecord } from '../models/RefreshTokenRecord.js';

export function hashRefreshToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken || '')).digest('hex');
}

function normalizeSessionDoc(doc) {
  if (!doc) return null;
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  return {
    ...plain,
    id: String(plain._id || plain.id),
    userId: String(plain.userId),
  };
}

function normalizeTokenRecordDoc(doc) {
  if (!doc) return null;
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  return {
    ...plain,
    id: String(plain._id || plain.id),
    userId: String(plain.userId),
  };
}

export const refreshSessionRepository = {
  async createSessionAndInitialToken(
    {
      sessionId,
      userId,
      tokenFamily,
      tokenVersionSnapshot,
      tokenHash,
      userAgent = '',
      ipAddress = '',
      expiresAt,
      purgeAt,
      now = new Date(),
    },
    { session = null } = {}
  ) {
    const saveOpts = session ? { session } : {};
    const [sessionDoc] = await RefreshSession.create(
      [
        {
          sessionId,
          userId,
          tokenFamily,
          tokenVersionSnapshot,
          currentTokenHash: tokenHash,
          previousTokenHashes: [],
          rotationCount: 0,
          userAgent: String(userAgent || '').slice(0, 300),
          ipAddress: String(ipAddress || '').slice(0, 64),
          createdAt: now,
          lastUsedAt: now,
          expiresAt,
          purgeAt,
        },
      ],
      saveOpts
    );

    try {
      const [tokenDoc] = await RefreshTokenRecord.create(
        [
          {
            tokenHash,
            sessionId,
            tokenFamily,
            userId,
            rotatedFromHash: null,
            createdAt: now,
            expiresAt,
            purgeAt,
          },
        ],
        saveOpts
      );

      return {
        session: normalizeSessionDoc(sessionDoc),
        tokenRecord: normalizeTokenRecordDoc(tokenDoc),
      };
    } catch (err) {
      if (!session) {
        await RefreshSession.deleteOne({ sessionId }).catch(() => {});
      }
      throw err;
    }
  },

  async enforceMaxActiveSessions(
    {
      userId,
      maxActiveSessions,
      currentSessionId = null,
      currentTokenVersion = null,
      now = new Date(),
    },
    { session = null } = {}
  ) {
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) return 0;
    const opts = session ? { session } : {};

    if (currentTokenVersion !== null && currentTokenVersion !== undefined) {
      await RefreshSession.updateMany(
        {
          userId,
          revokedAt: null,
          tokenVersionSnapshot: { $ne: currentTokenVersion },
        },
        { $set: { revokedAt: now, revokedReason: 'logout_all' } },
        opts
      );
    }

    const activeFilter = {
      userId,
      revokedAt: null,
      expiresAt: { $gt: now },
      ...(currentTokenVersion !== null && currentTokenVersion !== undefined
        ? { tokenVersionSnapshot: currentTokenVersion }
        : {}),
    };
    const query = RefreshSession.find(activeFilter)
      .sort({ lastUsedAt: 1, createdAt: 1, _id: 1 })
      .select('sessionId tokenFamily');
    if (session) {
      query.session(session);
    }

    const activeSessions = await query.lean();
    const excessCount = currentSessionId
      ? activeSessions.length - maxActiveSessions
      : activeSessions.length - (maxActiveSessions - 1);
    if (excessCount <= 0) return 0;

    const candidates = currentSessionId
      ? activeSessions.filter((item) => item.sessionId !== currentSessionId)
      : activeSessions;
    const toRevoke = candidates.slice(0, excessCount);
    const sessionIds = toRevoke.map((item) => item.sessionId);
    if (sessionIds.length === 0) return 0;

    await RefreshSession.updateMany(
      { sessionId: { $in: sessionIds }, revokedAt: null },
      { $set: { revokedAt: now, revokedReason: 'session_cap' } },
      opts
    );
    await RefreshTokenRecord.updateMany(
      { sessionId: { $in: sessionIds }, revokedAt: null },
      { $set: { revokedAt: now } },
      opts
    );

    return sessionIds.length;
  },

  async findSessionByCurrentTokenHash(tokenHash) {
    if (!tokenHash) return null;
    const doc = await RefreshSession.findOne({ currentTokenHash: tokenHash })
      .select('+currentTokenHash +previousTokenHashes')
      .lean();
    return normalizeSessionDoc(doc);
  },

  async findSessionByPreviousTokenHash(tokenHash) {
    if (!tokenHash) return null;
    const doc = await RefreshSession.findOne({ previousTokenHashes: tokenHash })
      .select('+currentTokenHash +previousTokenHashes')
      .lean();
    return normalizeSessionDoc(doc);
  },

  async findSessionByAnyTokenHash(tokenHash) {
    if (!tokenHash) return null;
    const current = await refreshSessionRepository.findSessionByCurrentTokenHash(
      tokenHash
    );
    if (current) return current;
    const previous = await refreshSessionRepository.findSessionByPreviousTokenHash(
      tokenHash
    );
    if (previous) return previous;
    const record = await refreshSessionRepository.findTokenRecordByHash(tokenHash);
    if (!record) return null;
    return {
      sessionId: record.sessionId,
      userId: record.userId,
      tokenFamily: record.tokenFamily,
    };
  },

  async rotateSessionTokenAtomic({
    sessionId,
    expectedTokenHash,
    nextTokenHash,
    expectedTokenVersion,
    now = new Date(),
  }) {
    if (!sessionId || !expectedTokenHash || !nextTokenHash) return null;
    const doc = await RefreshSession.findOneAndUpdate(
      {
        sessionId,
        currentTokenHash: expectedTokenHash,
        revokedAt: null,
        expiresAt: { $gt: now },
        tokenVersionSnapshot: expectedTokenVersion,
      },
      {
        $set: {
          currentTokenHash: nextTokenHash,
          lastUsedAt: now,
        },
        $push: {
          previousTokenHashes: {
            $each: [expectedTokenHash],
            $slice: -250,
          },
        },
        $inc: { rotationCount: 1 },
      },
      { returnDocument: 'after' }
    )
      .select('+currentTokenHash')
      .lean();

    return normalizeSessionDoc(doc);
  },

  async upgradeLegacySessionTokenAtomic({
    sessionId,
    nextTokenHash,
    expectedTokenVersion,
    previousTokenHash,
    now = new Date(),
  }) {
    if (!sessionId || !nextTokenHash || !previousTokenHash) return null;
    const doc = await RefreshSession.findOneAndUpdate(
      {
        sessionId,
        currentTokenHash: null,
        revokedAt: null,
        expiresAt: { $gt: now },
        tokenVersionSnapshot: expectedTokenVersion,
      },
      {
        $set: {
          currentTokenHash: nextTokenHash,
          lastUsedAt: now,
        },
        $push: {
          previousTokenHashes: {
            $each: [previousTokenHash],
            $slice: -250,
          },
        },
        $inc: { rotationCount: 1 },
      },
      { returnDocument: 'after' }
    )
      .select('+currentTokenHash')
      .lean();

    return normalizeSessionDoc(doc);
  },

  async revertRotatedSessionToken({
    sessionId,
    expectedCurrentTokenHash,
    previousTokenHash,
    previousLastUsedAt = null,
    wasLegacyNull = false,
  }) {
    if (!sessionId || !expectedCurrentTokenHash || !previousTokenHash) {
      return null;
    }
    const setFields = {
      currentTokenHash: wasLegacyNull ? null : previousTokenHash,
      ...(previousLastUsedAt ? { lastUsedAt: previousLastUsedAt } : {}),
    };
    const doc = await RefreshSession.findOneAndUpdate(
      {
        sessionId,
        currentTokenHash: expectedCurrentTokenHash,
        revokedAt: null,
      },
      {
        $set: setFields,
        $pull: { previousTokenHashes: previousTokenHash },
        $inc: { rotationCount: -1 },
      },
      { returnDocument: 'after' }
    ).lean();
    return normalizeSessionDoc(doc);
  },

  async restoreUnusedTokenRecord({ tokenHash, usedAt }) {
    if (!tokenHash || !usedAt) return false;
    const res = await RefreshTokenRecord.updateOne(
      { tokenHash, usedAt, revokedAt: null },
      { $set: { usedAt: null } }
    );
    return (res.modifiedCount || 0) > 0;
  },

  async deleteSessionById(sessionId) {
    if (!sessionId) return;
    await RefreshTokenRecord.deleteMany({ sessionId });
    await RefreshSession.deleteOne({ sessionId });
  },

  async consumeUnusedTokenRecord(
    { tokenHash, now = new Date() },
    { session = null } = {}
  ) {
    if (!tokenHash) return null;
    const query = RefreshTokenRecord.findOneAndUpdate(
      {
        tokenHash,
        usedAt: null,
        revokedAt: null,
        expiresAt: { $gt: now },
      },
      { $set: { usedAt: now } },
      {
        returnDocument: 'after',
        ...(session ? { session } : {}),
      }
    ).select('+tokenHash +rotatedFromHash');

    const doc = await query.lean();
    return normalizeTokenRecordDoc(doc);
  },

  async findTokenRecordByHash(tokenHash, { session = null } = {}) {
    if (!tokenHash) return null;
    const query = RefreshTokenRecord.findOne({ tokenHash }).select(
      '+tokenHash +rotatedFromHash'
    );
    if (session) {
      query.session(session);
    }
    const doc = await query.lean();
    return normalizeTokenRecordDoc(doc);
  },

  async createRotatedTokenRecord(
    {
      tokenHash,
      rotatedFromHash,
      sessionId,
      tokenFamily,
      userId,
      expiresAt,
      purgeAt,
      now = new Date(),
    },
    { session = null } = {}
  ) {
    const saveOpts = session ? { session } : {};
    const [tokenDoc] = await RefreshTokenRecord.create(
      [
        {
          tokenHash,
          rotatedFromHash,
          sessionId,
          tokenFamily,
          userId,
          createdAt: now,
          expiresAt,
          purgeAt,
        },
      ],
      saveOpts
    );
    return normalizeTokenRecordDoc(tokenDoc);
  },

  async findSessionById(
    sessionId,
    { session = null, includeTokenHashes = false } = {}
  ) {
    if (!sessionId) return null;
    const query = RefreshSession.findOne({ sessionId });
    if (includeTokenHashes) {
      query.select('+currentTokenHash +previousTokenHashes');
    }
    if (session) {
      query.session(session);
    }
    const doc = await query.lean();
    return normalizeSessionDoc(doc);
  },

  async updateSessionLastUsed({ sessionId, lastUsedAt }, { session = null } = {}) {
    if (!sessionId) return null;
    const doc = await RefreshSession.findOneAndUpdate(
      { sessionId },
      { $set: { lastUsedAt } },
      {
        returnDocument: 'after',
        ...(session ? { session } : {}),
      }
    ).lean();
    return normalizeSessionDoc(doc);
  },

  async isSessionActive({
    sessionId,
    userId,
    expectedTokenVersion = null,
    now = new Date(),
  }) {
    if (!sessionId || !userId || !mongoose.Types.ObjectId.isValid(userId)) {
      return false;
    }
    const existing = await RefreshSession.exists({
      sessionId,
      userId,
      revokedAt: null,
      expiresAt: { $gt: now },
      ...(expectedTokenVersion !== null && expectedTokenVersion !== undefined
        ? { tokenVersionSnapshot: expectedTokenVersion }
        : {}),
    });
    return Boolean(existing);
  },

  async revokeSessionById(
    { sessionId, userId = null, now = new Date(), reason = 'logout' },
    { session = null } = {}
  ) {
    if (!sessionId) return false;
    const sessionFilter = {
      sessionId,
      revokedAt: null,
      ...(userId ? { userId } : {}),
    };
    const tokenFilter = {
      sessionId,
      revokedAt: null,
      ...(userId ? { userId } : {}),
    };
    const opts = session ? { session } : {};

    const sessionRes = await RefreshSession.updateMany(
      sessionFilter,
      { $set: { revokedAt: now, revokedReason: reason } },
      opts
    );
    await RefreshTokenRecord.updateMany(
      tokenFilter,
      { $set: { revokedAt: now } },
      opts
    );

    return (sessionRes.modifiedCount || 0) > 0;
  },

  async revokeTokenFamily(
    { tokenFamily, now = new Date(), reason = 'reuse_detected', reuseDetectedAt = null },
    { session = null } = {}
  ) {
    if (!tokenFamily) return 0;
    const opts = session ? { session } : {};

    const sessionSet = {
      revokedAt: now,
      revokedReason: reason,
      ...(reuseDetectedAt ? { reuseDetectedAt } : {}),
    };

    const res = await RefreshSession.updateMany(
      { tokenFamily, revokedAt: null },
      { $set: sessionSet },
      opts
    );
    await RefreshTokenRecord.updateMany(
      { tokenFamily, revokedAt: null },
      { $set: { revokedAt: now } },
      opts
    );
    return res.modifiedCount || 0;
  },

  async revokeAllSessionsForUser(
    { userId, now = new Date(), reason = 'logout_all' },
    { session = null } = {}
  ) {
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) return 0;
    const opts = session ? { session } : {};

    const res = await RefreshSession.updateMany(
      { userId, revokedAt: null },
      { $set: { revokedAt: now, revokedReason: reason } },
      opts
    );
    await RefreshTokenRecord.updateMany(
      { userId, revokedAt: null },
      { $set: { revokedAt: now } },
      opts
    );
    return res.modifiedCount || 0;
  },

  async findSessionsByUserId(
    userId,
    { activeOnly = false, expectedTokenVersion = null, now = new Date() } = {}
  ) {
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) return [];
    const filter = { userId };
    if (activeOnly) {
      filter.revokedAt = null;
      filter.expiresAt = { $gt: now };
      if (expectedTokenVersion !== null && expectedTokenVersion !== undefined) {
        filter.tokenVersionSnapshot = expectedTokenVersion;
      }
    }
    const docs = await RefreshSession.find(filter)
      .sort({ lastUsedAt: -1, createdAt: -1 })
      .lean();
    return docs.map(normalizeSessionDoc);
  },

  async deleteByUserIds(userIds = []) {
    if (process.env.NODE_ENV !== 'test') {
      throw new Error('deleteByUserIds() is restricted to test environments.');
    }
    if (!userIds.length) return;
    await RefreshTokenRecord.deleteMany({ userId: { $in: userIds } });
    await RefreshSession.deleteMany({ userId: { $in: userIds } });
  },
};
