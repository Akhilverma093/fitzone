import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config({ path: new URL('../.env', import.meta.url) });

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'fitzone-test-jwt-secret-32-chars-min';
process.env.CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';

const hasMongoUri = Boolean(process.env.MONGODB_URI);

const { default: app } = await import('../src/app.js');
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { seedPlans } = await import('../src/seeds/seedDatabase.js');
const { userRepository } = await import('../src/repositories/userRepository.js');
const { membershipRepository } = await import(
  '../src/repositories/membershipRepository.js'
);
const {
  MS_PER_DAY,
  calculateRecordRemainingDays,
  deriveMembershipStatus,
  membershipService,
} = await import('../src/services/membershipService.js');
const { Plan } = await import('../src/models/Plan.js');
const { Membership } = await import('../src/models/Membership.js');

const TEST_EMAILS = [
  'phase6-member-a@fitzone.in',
  'phase6-member-b@fitzone.in',
  'phase6-inactive@fitzone.in',
];

let server;
let baseUrl;
let seededPlans = [];

async function apiRequest(path, { method = 'GET', body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  return { status: response.status, data };
}

async function registerUser(email, name = 'Phase 6 Tester') {
  const res = await apiRequest('/api/auth/register', {
    method: 'POST',
    body: {
      name,
      email,
      phone: '+91 98450 11111',
      password: 'Password123',
    },
  });
  assert.equal(res.status, 201);
  return res.data;
}

describe('Phase 6 Membership Lifecycle Pure Helpers', () => {
  it('derives active, scheduled, expired, and cancelled states without counting queued days early', () => {
    const now = new Date('2026-06-15T10:00:00.000Z');

    const active = {
      status: 'active',
      startDate: new Date(now.getTime() - 5 * MS_PER_DAY),
      endDate: new Date(now.getTime() + 10 * MS_PER_DAY),
    };
    assert.equal(deriveMembershipStatus(active, now), 'active');
    assert.equal(calculateRecordRemainingDays(active, now), 10);

    const scheduled = {
      status: 'active',
      startDate: new Date(now.getTime() + 5 * MS_PER_DAY),
      endDate: new Date(now.getTime() + 35 * MS_PER_DAY),
    };
    assert.equal(deriveMembershipStatus(scheduled, now), 'scheduled');
    assert.equal(calculateRecordRemainingDays(scheduled, now), 0);

    const overdue = {
      status: 'active',
      startDate: new Date(now.getTime() - 35 * MS_PER_DAY),
      endDate: new Date(now.getTime() - 1 * MS_PER_DAY),
    };
    assert.equal(deriveMembershipStatus(overdue, now), 'expired');
    assert.equal(calculateRecordRemainingDays(overdue, now), 0);

    const cancelled = {
      status: 'cancelled',
      startDate: new Date(now.getTime() - 2 * MS_PER_DAY),
      endDate: new Date(now.getTime() + 28 * MS_PER_DAY),
    };
    assert.equal(deriveMembershipStatus(cancelled, now), 'cancelled');
    assert.equal(calculateRecordRemainingDays(cancelled, now), 0);
  });
});

describe(
  'Phase 6 Plans & Membership Management API',
  { skip: !hasMongoUri ? 'MONGODB_URI not set in server/.env' : false },
  () => {
    before(async () => {
      await connectDB(process.env.MONGODB_URI);
      await seedPlans();
      seededPlans = await Plan.find({ isActive: true })
        .sort({ durationMonths: 1 })
        .lean();

      await new Promise((resolve) => {
        server = app.listen(0, () => {
          const { port } = server.address();
          baseUrl = `http://127.0.0.1:${port}`;
          resolve();
        });
      });
    });

    async function cleanupTestRecords() {
      const existingUsers = await Promise.all(
        TEST_EMAILS.map((email) => userRepository.findByEmail(email))
      );
      const userIds = existingUsers.filter(Boolean).map((u) => u.id);
      await membershipRepository.deleteByUserIds(userIds);
      await userRepository.deleteByEmails(TEST_EMAILS);
    }

    after(async () => {
      await cleanupTestRecords();
      if (server) {
        await new Promise((resolve) => server.close(resolve));
      }
      await disconnectDB();
    });

    beforeEach(async () => {
      await cleanupTestRecords();
    });

    it('lists active plans sorted by duration and validates plan ID lookups', async () => {
      const listRes = await apiRequest('/api/plans');
      assert.equal(listRes.status, 200);
      assert.equal(listRes.data.success, true);
      assert.equal(listRes.data.plans.length, 3);
      assert.deepEqual(
        listRes.data.plans.map((p) => p.slug),
        ['monthly', 'half-yearly', 'yearly']
      );

      const monthlyPlan = listRes.data.plans[0];
      const byIdRes = await apiRequest(`/api/plans/${monthlyPlan.id}`);
      assert.equal(byIdRes.status, 200);
      assert.equal(byIdRes.data.plan.slug, 'monthly');

      // Slugs or malformed IDs must be rejected with 400 on /:id
      const slugRes = await apiRequest('/api/plans/yearly');
      assert.equal(slugRes.status, 400);

      const missingId = new mongoose.Types.ObjectId().toString();
      const notFoundRes = await apiRequest(`/api/plans/${missingId}`);
      assert.equal(notFoundRes.status, 404);

      // Inactive plans are excluded from public /api/plans and return 404 on /:id
      const halfYearly = listRes.data.plans[1];
      await Plan.updateOne({ _id: halfYearly.id }, { $set: { isActive: false } });
      try {
        const filteredList = await apiRequest('/api/plans');
        assert.equal(filteredList.status, 200);
        assert.deepEqual(
          filteredList.data.plans.map((p) => p.slug),
          ['monthly', 'yearly']
        );

        const inactiveSingle = await apiRequest(`/api/plans/${halfYearly.id}`);
        assert.equal(inactiveSingle.status, 404);
      } finally {
        await Plan.updateOne({ _id: halfYearly.id }, { $set: { isActive: true } });
      }
    });

    it('returns empty none state for users without membership history', async () => {
      const { token } = await registerUser('phase6-member-a@fitzone.in');

      const currentRes = await apiRequest('/api/memberships/my-current', { token });
      assert.equal(currentRes.status, 200);
      assert.equal(currentRes.data.status, 'none');
      assert.equal(currentRes.data.membership, null);
      assert.equal(currentRes.data.coverage.remainingDays, 0);
      assert.deepEqual(currentRes.data.queuedRenewals, []);

      const historyRes = await apiRequest('/api/memberships/my-history', { token });
      assert.equal(historyRes.status, 200);
      assert.deepEqual(historyRes.data.memberships, []);
      assert.equal(historyRes.data.pagination.total, 0);
    });

    it('prevents unauthenticated, deactivated, and cross-user membership access and exposes no activation endpoint', async () => {
      const noTokenRes = await apiRequest('/api/memberships/my-current');
      assert.equal(noTokenRes.status, 401);

      const userA = await registerUser('phase6-member-a@fitzone.in', 'User A');
      const userB = await registerUser('phase6-member-b@fitzone.in', 'User B');

      const noPostRoute = await apiRequest('/api/memberships', {
        method: 'POST',
        token: userA.token,
        body: { planId: String(seededPlans[0]._id) },
      });
      assert.equal(noPostRoute.status, 404);

      await membershipService.activateOrExtendMembership({
        userId: userA.user.id,
        plan: seededPlans[0],
      });

      // User B attempting to pass User A's ID must still only see User B's empty state
      const crossUserCurrent = await apiRequest(
        `/api/memberships/my-current?userId=${userA.user.id}`,
        { token: userB.token }
      );
      assert.equal(crossUserCurrent.status, 200);
      assert.equal(crossUserCurrent.data.status, 'none');
      assert.equal(crossUserCurrent.data.membership, null);

      const crossUserHistory = await apiRequest(
        `/api/memberships/my-history?userId=${userA.user.id}`,
        { token: userB.token }
      );
      assert.equal(crossUserHistory.status, 200);
      assert.deepEqual(crossUserHistory.data.memberships, []);

      // Deactivated user must be rejected with 403
      const inactiveUser = await registerUser('phase6-inactive@fitzone.in');
      await userRepository.updateById(inactiveUser.user.id, { isActive: false });
      const inactiveRes = await apiRequest('/api/memberships/my-current', {
        token: inactiveUser.token,
      });
      assert.equal(inactiveRes.status, 403);
    });

    it('preserves separate Membership records on renewal before expiry and computes continuous coverage', async () => {
      const { user, token } = await registerUser('phase6-member-a@fitzone.in');
      const monthly = seededPlans.find((p) => p.slug === 'monthly');
      const halfYearly = seededPlans.find((p) => p.slug === 'half-yearly');

      const now = new Date();
      const firstStart = new Date(now.getTime() - 10 * MS_PER_DAY);
      const firstEnd = new Date(now.getTime() + 20 * MS_PER_DAY);

      const firstRecord = await membershipRepository.create({
        userId: user.id,
        planId: monthly._id,
        startDate: firstStart,
        endDate: firstEnd,
        status: 'active',
      });

      const renewalResult = await membershipService.activateOrExtendMembership({
        userId: user.id,
        plan: halfYearly,
        now,
      });

      assert.equal(renewalResult.isRenewal, true);
      assert.notEqual(renewalResult.membership.id, firstRecord.id);
      assert.equal(
        new Date(renewalResult.membership.startDate).getTime(),
        firstEnd.getTime()
      );
      assert.equal(
        new Date(renewalResult.membership.endDate).getTime(),
        firstEnd.getTime() + halfYearly.durationDays * MS_PER_DAY
      );

      const currentRes = await apiRequest('/api/memberships/my-current', { token });
      assert.equal(currentRes.status, 200);
      assert.equal(currentRes.data.status, 'active');
      assert.equal(currentRes.data.membership.id, firstRecord.id);
      assert.equal(currentRes.data.queuedRenewals.length, 1);
      assert.equal(currentRes.data.queuedRenewals[0].effectiveStatus, 'scheduled');
      assert.equal(currentRes.data.queuedRenewals[0].remainingDays, 0);
      assert.equal(currentRes.data.coverage.queuedRenewalsCount, 1);
      assert.equal(currentRes.data.coverage.currentPeriodRemainingDays, 20);
      assert.equal(
        currentRes.data.coverage.remainingDays,
        20 + halfYearly.durationDays
      );

      const historyRes = await apiRequest('/api/memberships/my-history', { token });
      assert.equal(historyRes.status, 200);
      assert.equal(historyRes.data.memberships.length, 2);
      assert.equal(historyRes.data.pagination.total, 2);
    });

    it('chains multiple consecutive renewals cleanly across separate records', async () => {
      const { user, token } = await registerUser('phase6-member-a@fitzone.in');
      const monthly = seededPlans.find((p) => p.slug === 'monthly');
      const halfYearly = seededPlans.find((p) => p.slug === 'half-yearly');
      const yearly = seededPlans.find((p) => p.slug === 'yearly');

      const now = new Date();
      await membershipService.activateOrExtendMembership({
        userId: user.id,
        plan: monthly,
        now,
      });
      await membershipService.activateOrExtendMembership({
        userId: user.id,
        plan: halfYearly,
        now,
      });
      await membershipService.activateOrExtendMembership({
        userId: user.id,
        plan: yearly,
        now,
      });

      const currentRes = await apiRequest('/api/memberships/my-current', { token });
      assert.equal(currentRes.status, 200);
      assert.equal(currentRes.data.status, 'active');
      assert.equal(currentRes.data.queuedRenewals.length, 2);
      assert.equal(
        currentRes.data.coverage.remainingDays,
        monthly.durationDays + halfYearly.durationDays + yearly.durationDays
      );

      const historyRes = await apiRequest('/api/memberships/my-history', { token });
      assert.equal(historyRes.status, 200);
      assert.equal(historyRes.data.memberships.length, 3);
      assert.equal(historyRes.data.memberships[0].effectiveStatus, 'scheduled');
      assert.equal(historyRes.data.memberships[1].effectiveStatus, 'scheduled');
      assert.equal(historyRes.data.memberships[2].effectiveStatus, 'active');
    });

    it('treats future-start memberships as scheduled and does not count queued days before startDate', async () => {
      const { user, token } = await registerUser('phase6-member-a@fitzone.in');
      const monthly = seededPlans.find((p) => p.slug === 'monthly');

      const now = new Date();
      await membershipRepository.create({
        userId: user.id,
        planId: monthly._id,
        startDate: new Date(now.getTime() + 5 * MS_PER_DAY),
        endDate: new Date(now.getTime() + 35 * MS_PER_DAY),
        status: 'active',
      });

      const scheduledRes = await apiRequest('/api/memberships/my-current', { token });
      assert.equal(scheduledRes.status, 200);
      assert.equal(scheduledRes.data.status, 'scheduled');
      assert.equal(scheduledRes.data.coverage.remainingDays, 0);
      assert.equal(scheduledRes.data.coverage.startsInDays, 5);

      const historyRes = await apiRequest('/api/memberships/my-history', { token });
      assert.equal(historyRes.status, 200);
      assert.equal(historyRes.data.memberships[0].effectiveStatus, 'scheduled');
      assert.equal(historyRes.data.memberships[0].remainingDays, 0);

      // Add a currently active record ending BEFORE the future record (a calendar gap)
      const userB = await registerUser('phase6-member-b@fitzone.in', 'Gap Tester');
      await membershipRepository.create({
        userId: userB.user.id,
        planId: monthly._id,
        startDate: new Date(now.getTime() - 5 * MS_PER_DAY),
        endDate: new Date(now.getTime() + 10 * MS_PER_DAY),
        status: 'active',
      });
      await membershipRepository.create({
        userId: userB.user.id,
        planId: monthly._id,
        startDate: new Date(now.getTime() + 20 * MS_PER_DAY),
        endDate: new Date(now.getTime() + 50 * MS_PER_DAY),
        status: 'active',
      });

      const gapRes = await apiRequest('/api/memberships/my-current', {
        token: userB.token,
      });
      assert.equal(gapRes.status, 200);
      assert.equal(gapRes.data.status, 'active');
      assert.equal(gapRes.data.coverage.remainingDays, 10);
      assert.equal(gapRes.data.queuedRenewals.length, 0);
    });

    it('lazily syncs expired memberships in MongoDB and reports 0 remaining days', async () => {
      const { user, token } = await registerUser('phase6-member-a@fitzone.in');
      const monthly = seededPlans.find((p) => p.slug === 'monthly');

      const now = new Date();
      const overdueDoc = await membershipRepository.create({
        userId: user.id,
        planId: monthly._id,
        startDate: new Date(now.getTime() - 35 * MS_PER_DAY),
        endDate: new Date(now.getTime() - 5 * MS_PER_DAY),
        status: 'active',
      });

      const currentRes = await apiRequest('/api/memberships/my-current', { token });
      assert.equal(currentRes.status, 200);
      assert.equal(currentRes.data.status, 'expired');
      assert.equal(currentRes.data.coverage.remainingDays, 0);

      const persisted = await Membership.findById(overdueDoc.id).lean();
      assert.equal(persisted.status, 'expired');
    });

    it('preserves cancelled memberships with 0 remaining days and excludes them from renewal chaining', async () => {
      const { user, token } = await registerUser('phase6-member-a@fitzone.in');
      const monthly = seededPlans.find((p) => p.slug === 'monthly');
      const halfYearly = seededPlans.find((p) => p.slug === 'half-yearly');

      const now = new Date();
      const cancelledDoc = await membershipRepository.create({
        userId: user.id,
        planId: monthly._id,
        startDate: new Date(now.getTime() - 5 * MS_PER_DAY),
        endDate: new Date(now.getTime() + 25 * MS_PER_DAY),
        status: 'cancelled',
      });

      const currentRes = await apiRequest('/api/memberships/my-current', { token });
      assert.equal(currentRes.status, 200);
      assert.equal(currentRes.data.status, 'cancelled');
      assert.equal(currentRes.data.coverage.remainingDays, 0);

      const persistedCancelled = await Membership.findById(cancelledDoc.id).lean();
      assert.equal(persistedCancelled.status, 'cancelled');

      // New activation after a cancelled record starts from now (never chained onto cancelled endDate)
      const reactivated = await membershipService.activateOrExtendMembership({
        userId: user.id,
        plan: halfYearly,
        now,
      });
      assert.equal(reactivated.isRenewal, false);
      assert.equal(
        new Date(reactivated.membership.startDate).getTime(),
        now.getTime()
      );
    });
  }
);
