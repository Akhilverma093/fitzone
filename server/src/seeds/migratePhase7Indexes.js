import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../config/db.js';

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

async function findDuplicateCompound(collection, fields, matchFilter) {
  const groupId = Object.fromEntries(fields.map((f) => [f, `$${f}`]));
  return collection
    .aggregate([
      { $match: matchFilter },
      {
        $group: {
          _id: groupId,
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

async function ensurePartialUniqueIndex(
  collection,
  keys,
  partialFilterExpression,
  indexName
) {
  const existingIndexes = await collection.indexes();
  const keyJson = JSON.stringify(keys);

  const matchingByKey = existingIndexes.find(
    (idx) => JSON.stringify(idx.key) === keyJson
  );

  if (matchingByKey) {
    if (hasSamePartialFilter(matchingByKey, partialFilterExpression)) {
      return { action: 'kept', name: matchingByKey.name };
    }
    // Drop only the obsolete index whose definition differs from the required partial unique spec
    await collection.dropIndex(matchingByKey.name);
  }

  await collection.createIndex(keys, {
    name: indexName,
    unique: true,
    partialFilterExpression,
  });

  return {
    action: matchingByKey ? 'replaced' : 'created',
    name: indexName,
  };
}

export async function runPhase7IndexMigration({
  dryRun = false,
  db = mongoose.connection.db,
} = {}) {
  if (!db) {
    throw new Error('Database connection is not initialized.');
  }

  const paymentsCol = db.collection('payments');
  const membershipsCol = db.collection('memberships');
  const webhookEventsCol = db.collection('webhookevents');

  const hasPayments = await collectionExists(db, 'payments');
  const hasMemberships = await collectionExists(db, 'memberships');
  const hasWebhookEvents = await collectionExists(db, 'webhookevents');

  const report = {
    dryRun,
    historicalStats: {
      paymentsMissingReceipt: 0,
      paymentsMissingIdempotencyKey: 0,
      paymentsMissingOrderId: 0,
    },
    conflicts: [],
    indexActions: [],
  };

  if (hasPayments) {
    const missingOrEmpty = (field) => ({
      $or: [{ [field]: { $exists: false } }, { [field]: null }, { [field]: '' }],
    });

    const [missingReceipt, missingIdem, missingOrderId] = await Promise.all([
      paymentsCol.countDocuments(missingOrEmpty('receipt')),
      paymentsCol.countDocuments(missingOrEmpty('idempotencyKey')),
      paymentsCol.countDocuments(missingOrEmpty('razorpayOrderId')),
    ]);

    report.historicalStats = {
      paymentsMissingReceipt: missingReceipt,
      paymentsMissingIdempotencyKey: missingIdem,
      paymentsMissingOrderId: missingOrderId,
    };

    const nonEmptyString = (field) => ({
      [field]: { $type: 'string', $gt: '' },
    });

    const [dupReceipts, dupOrders, dupPayments, dupIdem] = await Promise.all([
      findDuplicateSingleField(paymentsCol, 'receipt', nonEmptyString('receipt')),
      findDuplicateSingleField(
        paymentsCol,
        'razorpayOrderId',
        nonEmptyString('razorpayOrderId')
      ),
      findDuplicateSingleField(
        paymentsCol,
        'razorpayPaymentId',
        nonEmptyString('razorpayPaymentId')
      ),
      findDuplicateCompound(
        paymentsCol,
        ['userId', 'idempotencyKey'],
        nonEmptyString('idempotencyKey')
      ),
    ]);

    if (dupReceipts.length > 0) {
      report.conflicts.push({
        collection: 'payments',
        field: 'receipt',
        duplicates: dupReceipts,
      });
    }
    if (dupOrders.length > 0) {
      report.conflicts.push({
        collection: 'payments',
        field: 'razorpayOrderId',
        duplicates: dupOrders,
      });
    }
    if (dupPayments.length > 0) {
      report.conflicts.push({
        collection: 'payments',
        field: 'razorpayPaymentId',
        duplicates: dupPayments,
      });
    }
    if (dupIdem.length > 0) {
      report.conflicts.push({
        collection: 'payments',
        field: 'userId+idempotencyKey',
        duplicates: dupIdem,
      });
    }
  }

  if (hasMemberships) {
    const dupMembershipPayments = await findDuplicateSingleField(
      membershipsCol,
      'paymentId',
      { paymentId: { $type: 'objectId' } }
    );
    if (dupMembershipPayments.length > 0) {
      report.conflicts.push({
        collection: 'memberships',
        field: 'paymentId',
        duplicates: dupMembershipPayments,
      });
    }
  }

  if (hasWebhookEvents) {
    const dupEvents = await findDuplicateSingleField(
      webhookEventsCol,
      'eventId',
      { eventId: { $type: 'string', $gt: '' } }
    );
    if (dupEvents.length > 0) {
      report.conflicts.push({
        collection: 'webhookevents',
        field: 'eventId',
        duplicates: dupEvents,
      });
    }
  }

  if (report.conflicts.length > 0) {
    const err = new Error(
      `Phase 7 index migration aborted due to duplicate key conflicts: ${JSON.stringify(
        report.conflicts
      )}`
    );
    err.report = report;
    throw err;
  }

  if (dryRun) {
    return report;
  }

  // Only reached when 0 conflicts exist and dryRun is false
  const nonEmptyFilter = (field) => ({
    [field]: { $type: 'string', $gt: '' },
  });

  report.indexActions.push(
    {
      collection: 'payments',
      ...(await ensurePartialUniqueIndex(
        paymentsCol,
        { receipt: 1 },
        nonEmptyFilter('receipt'),
        'receipt_1'
      )),
    },
    {
      collection: 'payments',
      ...(await ensurePartialUniqueIndex(
        paymentsCol,
        { razorpayOrderId: 1 },
        nonEmptyFilter('razorpayOrderId'),
        'razorpayOrderId_1'
      )),
    },
    {
      collection: 'payments',
      ...(await ensurePartialUniqueIndex(
        paymentsCol,
        { razorpayPaymentId: 1 },
        nonEmptyFilter('razorpayPaymentId'),
        'razorpayPaymentId_1'
      )),
    },
    {
      collection: 'payments',
      ...(await ensurePartialUniqueIndex(
        paymentsCol,
        { userId: 1, idempotencyKey: 1 },
        nonEmptyFilter('idempotencyKey'),
        'userId_1_idempotencyKey_1'
      )),
    },
    {
      collection: 'memberships',
      ...(await ensurePartialUniqueIndex(
        membershipsCol,
        { paymentId: 1 },
        { paymentId: { $type: 'objectId' } },
        'paymentId_1'
      )),
    }
  );

  await webhookEventsCol.createIndex(
    { eventId: 1 },
    { name: 'eventId_1', unique: true }
  );
  report.indexActions.push({
    collection: 'webhookevents',
    action: 'ensured',
    name: 'eventId_1',
  });

  return report;
}

async function runCli() {
  const dryRun = process.argv.includes('--dry-run');
  try {
    await connectDB();
    const report = await runPhase7IndexMigration({ dryRun });
    console.info(
      `[FitZone Phase 7 Migration] ${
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
    console.error('[FitZone Phase 7 Migration] Failed:', err.message);
    process.exit(1);
  });
}
