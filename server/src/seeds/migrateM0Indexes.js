import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../config/db.js';
import { runPhase7IndexMigration } from './migratePhase7Indexes.js';

async function collectionExists(db, name) {
  const cols = await db.listCollections({ name }).toArray();
  return cols.length > 0;
}

async function findDuplicateSingleField(collection, field, matchFilter) {
  return collection
    .aggregate([
      { $match: matchFilter },
      {
        $group: {
          _id: `$${field}`,
          count: { $sum: 1 },
          docIds: { $push: '$_id' },
        },
      },
      { $match: { count: { $gt: 1 } } },
    ])
    .toArray();
}

function hasSamePartialFilter(index, expectedFilter) {
  if (!index?.unique || !index?.partialFilterExpression) return false;
  return (
    JSON.stringify(index.partialFilterExpression) ===
    JSON.stringify(expectedFilter)
  );
}

async function ensureIndexSafe(collection, keys, options = {}) {
  const existingIndexes = await collection.indexes();
  const keyJson = JSON.stringify(keys);
  const matching = existingIndexes.find(
    (idx) => JSON.stringify(idx.key) === keyJson
  );

  if (matching) {
    if (
      options.partialFilterExpression &&
      !hasSamePartialFilter(matching, options.partialFilterExpression)
    ) {
      await collection.dropIndex(matching.name);
      await collection.createIndex(keys, options);
      return { action: 'replaced', name: options.name || matching.name };
    }
    return { action: 'kept', name: matching.name };
  }

  const createdName = await collection.createIndex(keys, options);
  return { action: 'created', name: createdName };
}

export async function runM0IndexMigration({
  dryRun = false,
  db = mongoose.connection.db,
} = {}) {
  if (!db) {
    throw new Error('Database connection is not initialized.');
  }

  const phase7Report = await runPhase7IndexMigration({ dryRun, db });

  const usersCol = db.collection('users');
  const plansCol = db.collection('plans');
  const sessionsCol = db.collection('refreshsessions');
  const tokenRecordsCol = db.collection('refreshtokenrecords');

  const [hasUsers, hasPlans, hasSessions, hasTokenRecords] = await Promise.all([
    collectionExists(db, 'users'),
    collectionExists(db, 'plans'),
    collectionExists(db, 'refreshsessions'),
    collectionExists(db, 'refreshtokenrecords'),
  ]);

  const conflicts = [];
  const stats = {
    refreshSessionsMissingCurrentHash: 0,
  };

  if (hasUsers) {
    const dupEmails = await findDuplicateSingleField(usersCol, 'email', {
      email: { $type: 'string', $gt: '' },
    });
    if (dupEmails.length > 0) {
      conflicts.push({ collection: 'users', field: 'email', duplicates: dupEmails });
    }
  }

  if (hasPlans) {
    const [dupSlugs, dupNames] = await Promise.all([
      findDuplicateSingleField(plansCol, 'slug', {
        slug: { $type: 'string', $gt: '' },
      }),
      findDuplicateSingleField(plansCol, 'name', {
        name: { $type: 'string', $gt: '' },
      }),
    ]);
    if (dupSlugs.length > 0) {
      conflicts.push({ collection: 'plans', field: 'slug', duplicates: dupSlugs });
    }
    if (dupNames.length > 0) {
      conflicts.push({ collection: 'plans', field: 'name', duplicates: dupNames });
    }
  }

  if (hasSessions) {
    stats.refreshSessionsMissingCurrentHash = await sessionsCol.countDocuments({
      $or: [
        { currentTokenHash: { $exists: false } },
        { currentTokenHash: null },
        { currentTokenHash: '' },
      ],
    });

    const [dupSessionIds, dupCurrentHashes] = await Promise.all([
      findDuplicateSingleField(sessionsCol, 'sessionId', {
        sessionId: { $type: 'string', $gt: '' },
      }),
      findDuplicateSingleField(sessionsCol, 'currentTokenHash', {
        currentTokenHash: { $type: 'string' },
      }),
    ]);

    if (dupSessionIds.length > 0) {
      conflicts.push({
        collection: 'refreshsessions',
        field: 'sessionId',
        duplicates: dupSessionIds,
      });
    }
    if (dupCurrentHashes.length > 0) {
      conflicts.push({
        collection: 'refreshsessions',
        field: 'currentTokenHash',
        duplicates: dupCurrentHashes,
      });
    }
  }

  if (hasTokenRecords) {
    const dupHashes = await findDuplicateSingleField(
      tokenRecordsCol,
      'tokenHash',
      { tokenHash: { $type: 'string', $gt: '' } }
    );
    if (dupHashes.length > 0) {
      conflicts.push({
        collection: 'refreshtokenrecords',
        field: 'tokenHash',
        duplicates: dupHashes,
      });
    }
  }

  if (conflicts.length > 0) {
    const err = new Error(
      `M0 index migration aborted due to duplicate key conflicts: ${JSON.stringify(
        conflicts
      )}`
    );
    err.conflicts = conflicts;
    throw err;
  }

  const report = {
    dryRun,
    stats,
    phase7Report,
    indexActions: [],
  };

  if (dryRun) {
    return report;
  }

  report.indexActions.push(
    {
      collection: 'users',
      ...(await ensureIndexSafe(usersCol, { email: 1 }, { name: 'email_1', unique: true })),
    },
    {
      collection: 'users',
      ...(await ensureIndexSafe(
        usersCol,
        { role: 1, isActive: 1 },
        { name: 'role_1_isActive_1' }
      )),
    },
    {
      collection: 'plans',
      ...(await ensureIndexSafe(plansCol, { slug: 1 }, { name: 'slug_1', unique: true })),
    },
    {
      collection: 'plans',
      ...(await ensureIndexSafe(plansCol, { name: 1 }, { name: 'name_1', unique: true })),
    },
    {
      collection: 'plans',
      ...(await ensureIndexSafe(
        plansCol,
        { isActive: 1, durationMonths: 1 },
        { name: 'isActive_1_durationMonths_1' }
      )),
    },
    {
      collection: 'refreshsessions',
      ...(await ensureIndexSafe(
        sessionsCol,
        { sessionId: 1 },
        { name: 'sessionId_1', unique: true }
      )),
    },
    {
      collection: 'refreshsessions',
      ...(await ensureIndexSafe(
        sessionsCol,
        { currentTokenHash: 1 },
        {
          name: 'currentTokenHash_1',
          unique: true,
          partialFilterExpression: { currentTokenHash: { $type: 'string' } },
        }
      )),
    },
    {
      collection: 'refreshsessions',
      ...(await ensureIndexSafe(
        sessionsCol,
        { previousTokenHashes: 1 },
        { name: 'previousTokenHashes_1' }
      )),
    },
    {
      collection: 'refreshsessions',
      ...(await ensureIndexSafe(
        sessionsCol,
        { userId: 1, revokedAt: 1, expiresAt: -1 },
        { name: 'userId_1_revokedAt_1_expiresAt_-1' }
      )),
    },
    {
      collection: 'refreshsessions',
      ...(await ensureIndexSafe(
        sessionsCol,
        { userId: 1, tokenVersionSnapshot: 1, revokedAt: 1, expiresAt: -1 },
        { name: 'userId_1_tokenVersionSnapshot_1_revokedAt_1_expiresAt_-1' }
      )),
    },
    {
      collection: 'refreshsessions',
      ...(await ensureIndexSafe(
        sessionsCol,
        { tokenFamily: 1, revokedAt: 1 },
        { name: 'tokenFamily_1_revokedAt_1' }
      )),
    },
    {
      collection: 'refreshsessions',
      ...(await ensureIndexSafe(
        sessionsCol,
        { purgeAt: 1 },
        { name: 'purgeAt_1', expireAfterSeconds: 0 }
      )),
    },
    {
      collection: 'refreshtokenrecords',
      ...(await ensureIndexSafe(
        tokenRecordsCol,
        { tokenHash: 1 },
        { name: 'tokenHash_1', unique: true }
      )),
    },
    {
      collection: 'refreshtokenrecords',
      ...(await ensureIndexSafe(
        tokenRecordsCol,
        { sessionId: 1, usedAt: 1, revokedAt: 1 },
        { name: 'sessionId_1_usedAt_1_revokedAt_1' }
      )),
    },
    {
      collection: 'refreshtokenrecords',
      ...(await ensureIndexSafe(
        tokenRecordsCol,
        { tokenFamily: 1, revokedAt: 1 },
        { name: 'tokenFamily_1_revokedAt_1' }
      )),
    },
    {
      collection: 'refreshtokenrecords',
      ...(await ensureIndexSafe(
        tokenRecordsCol,
        { userId: 1, revokedAt: 1 },
        { name: 'userId_1_revokedAt_1' }
      )),
    },
    {
      collection: 'refreshtokenrecords',
      ...(await ensureIndexSafe(
        tokenRecordsCol,
        { rotatedFromHash: 1 },
        { name: 'rotatedFromHash_1', sparse: true }
      )),
    },
    {
      collection: 'refreshtokenrecords',
      ...(await ensureIndexSafe(
        tokenRecordsCol,
        { purgeAt: 1 },
        { name: 'purgeAt_1', expireAfterSeconds: 0 }
      )),
    }
  );

  return report;
}

async function runCli() {
  const dryRun = process.argv.includes('--dry-run');
  try {
    await connectDB();
    const report = await runM0IndexMigration({ dryRun });
    console.info(
      `[FitZone M0 Migration] ${
        dryRun ? 'Preflight dry-run passed.' : 'Index migration completed.'
      }`,
      JSON.stringify(report, null, 2)
    );
  } finally {
    await disconnectDB();
  }
}

const isDirectExecution =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  runCli().catch((err) => {
    console.error('[FitZone M0 Migration] Failed:', err.message);
    process.exit(1);
  });
}
