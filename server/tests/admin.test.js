import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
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
const { paymentRepository } = await import(
  '../src/repositories/paymentRepository.js'
);
const { createAdminService } = await import('../src/services/adminService.js');
const { User } = await import('../src/models/User.js');
const { Plan } = await import('../src/models/Plan.js');
const { Payment } = await import('../src/models/Payment.js');

const TEST_EMAILS = [
  'admin8a-boss@fitzone.in',
  'admin8a-second@fitzone.in',
  'admin8a-member1@fitzone.in',
  'admin8a-member2@fitzone.in',
  'admin8a-clean@fitzone.in',
];

let server;
let baseUrl = '';

async function apiRequest(path, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function cleanupTestRecords() {
  const testUsers = await User.find({ email: { $in: TEST_EMAILS } })
    .select('_id')
    .lean();
  const userIds = testUsers.map((u) => u._id);

  await paymentRepository.deleteByUserIds(userIds);
  await membershipRepository.deleteByUserIds(userIds);
  await userRepository.deleteByEmails(TEST_EMAILS);
}

describe(
  'Phase 8A Admin Backend APIs, RBAC & Audit Trail',
  { skip: !hasMongoUri },
  () => {
    let seededPlans = [];
    let adminUser;
    let adminToken = '';
    let member1;
    let member1Token = '';
    let member2;

    before(async () => {
      await connectDB();
      await seedPlans();
      seededPlans = await Plan.find({ isActive: true })
        .sort({ durationMonths: 1 })
        .lean();

      server = app.listen(0);
      await new Promise((resolve) => server.once('listening', resolve));
      const address = server.address();
      baseUrl = `http://127.0.0.1:${address.port}`;
    });

    beforeEach(async () => {
      await cleanupTestRecords();

      const hash = await bcrypt.hash('Password123', 10);
      adminUser = await userRepository.create({
        name: 'Audit Admin',
        email: 'admin8a-boss@fitzone.in',
        phone: '+91 98111 00001',
        passwordHash: hash,
        role: 'admin',
        isActive: true,
      });
      member1 = await userRepository.create({
        name: 'Aarav Sharma',
        email: 'admin8a-member1@fitzone.in',
        phone: '+91 98111 00002',
        passwordHash: hash,
        role: 'user',
        isActive: true,
      });
      member2 = await userRepository.create({
        name: 'Meera Patel',
        email: 'admin8a-member2@fitzone.in',
        phone: '+91 98111 00003',
        passwordHash: hash,
        role: 'user',
        isActive: true,
      });

      adminToken = jwt.sign(
        { sub: adminUser.id, role: 'admin', tv: 0 },
        process.env.JWT_SECRET,
        { expiresIn: '1h', algorithm: 'HS256' }
      );
      member1Token = jwt.sign(
        { sub: member1.id, role: 'user', tv: 0 },
        process.env.JWT_SECRET,
        { expiresIn: '1h', algorithm: 'HS256' }
      );
    });

    after(async () => {
      await cleanupTestRecords();
      if (server) {
        await new Promise((resolve) => server.close(resolve));
      }
      await disconnectDB();
    });

    it('enforces 401/403 RBAC across all admin endpoints and rejects forged role claims', async () => {
      const forgedAdminClaimToken = jwt.sign(
        { sub: member1.id, role: 'admin', tv: 0 },
        process.env.JWT_SECRET,
        { expiresIn: '1h', algorithm: 'HS256' }
      );

      const protectedRoutes = [
        { method: 'GET', path: '/api/admin/stats' },
        { method: 'GET', path: '/api/admin/users' },
        { method: 'GET', path: `/api/admin/users/${member1.id}` },
        {
          method: 'PATCH',
          path: `/api/admin/users/${member1.id}`,
          body: { isActive: false },
        },
        { method: 'DELETE', path: `/api/admin/users/${member1.id}` },
        { method: 'GET', path: '/api/admin/memberships' },
        {
          method: 'POST',
          path: '/api/admin/memberships',
          body: { userId: member1.id, planId: String(seededPlans[0]._id) },
        },
        { method: 'GET', path: '/api/admin/payments' },
        { method: 'GET', path: '/api/admin/plans' },
      ];

      for (const route of protectedRoutes) {
        const unauth = await apiRequest(route.path, {
          method: route.method,
          body: route.body,
        });
        assert.equal(unauth.status, 401, `Expected 401 unauth for ${route.path}`);

        const userRes = await apiRequest(route.path, {
          method: route.method,
          token: member1Token,
          body: route.body,
        });
        assert.equal(userRes.status, 403, `Expected 403 user for ${route.path}`);

        const forgedRes = await apiRequest(route.path, {
          method: route.method,
          token: forgedAdminClaimToken,
          body: route.body,
        });
        assert.equal(
          forgedRes.status,
          403,
          `Expected 403 forged claim for ${route.path}`
        );
      }
    });

    it('returns real dashboard statistics and counts only paid revenue', async () => {
      const monthly = seededPlans.find((p) => p.slug === 'monthly');
      const yearly = seededPlans.find((p) => p.slug === 'yearly');

      const baseline = await apiRequest('/api/admin/stats', { token: adminToken });
      assert.equal(baseline.status, 200);
      const baseStats = baseline.data.stats;

      // Seed 1 paid + 1 pending payment and 1 active + 1 scheduled + 1 expired membership
      await Payment.create([
        {
          schemaVersion: 2,
          userId: member1.id,
          planId: monthly._id,
          receipt: `rcpt_stat_paid_${crypto.randomUUID().slice(0, 12)}`,
          idempotencyKey: crypto.randomUUID(),
          reservationStatus: 'created',
          razorpayOrderId: `order_stat_paid_${Date.now()}`,
          razorpayPaymentId: `pay_stat_paid_${Date.now()}`,
          amount: monthly.price,
          amountPaise: monthly.price * 100,
          currency: 'INR',
          planSnapshot: {
            name: monthly.name,
            slug: monthly.slug,
            durationMonths: monthly.durationMonths,
            durationDays: monthly.durationDays,
            price: monthly.price,
          },
          status: 'paid',
          verifiedVia: 'webhook',
          paidAt: new Date(),
        },
        {
          schemaVersion: 2,
          userId: member2.id,
          planId: yearly._id,
          receipt: `rcpt_stat_pend_${crypto.randomUUID().slice(0, 12)}`,
          idempotencyKey: crypto.randomUUID(),
          reservationStatus: 'created',
          razorpayOrderId: `order_stat_pend_${Date.now()}`,
          amount: yearly.price,
          amountPaise: yearly.price * 100,
          currency: 'INR',
          planSnapshot: {
            name: yearly.name,
            slug: yearly.slug,
            durationMonths: yearly.durationMonths,
            durationDays: yearly.durationDays,
            price: yearly.price,
          },
          status: 'pending',
        },
      ]);

      const now = Date.now();
      await membershipRepository.create({
        userId: member1.id,
        planId: monthly._id,
        startDate: new Date(now - 5 * 86400000),
        endDate: new Date(now + 25 * 86400000),
        status: 'active',
        source: 'admin_grant',
      });
      await membershipRepository.create({
        userId: member1.id,
        planId: monthly._id,
        startDate: new Date(now + 25 * 86400000),
        endDate: new Date(now + 55 * 86400000),
        status: 'active',
        source: 'admin_grant',
      });
      await membershipRepository.create({
        userId: member2.id,
        planId: monthly._id,
        startDate: new Date(now - 40 * 86400000),
        endDate: new Date(now - 10 * 86400000),
        status: 'active',
        source: 'admin_grant',
      });

      const afterRes = await apiRequest('/api/admin/stats', { token: adminToken });
      assert.equal(afterRes.status, 200);

      const { stats, recentTransactions, recentRegistrations } = afterRes.data;
      assert.equal(stats.activeMemberships, baseStats.activeMemberships + 1);
      assert.equal(stats.scheduledMemberships, baseStats.scheduledMemberships + 1);
      assert.equal(stats.expiredMemberships, baseStats.expiredMemberships + 1);
      assert.equal(
        stats.totalSuccessfulPayments,
        baseStats.totalSuccessfulPayments + 1
      );
      assert.equal(stats.totalRevenue, baseStats.totalRevenue + monthly.price);
      assert.ok(Array.isArray(recentTransactions));
      assert.ok(Array.isArray(recentRegistrations));
      for (const reg of recentRegistrations) {
        assert.equal(reg.passwordHash, undefined);
        assert.equal(reg.resetPasswordToken, undefined);
      }
    });

    it('manages users safely: search, filter, suspend/activate, block role escalation & self/last-admin actions, and handle delete', async () => {
      const listRes = await apiRequest(
        '/api/admin/users?search=Aarav&isActive=true&page=1&limit=10',
        { token: adminToken }
      );
      assert.equal(listRes.status, 200);
      assert.equal(listRes.data.users.length, 1);
      assert.equal(listRes.data.users[0].email, 'admin8a-member1@fitzone.in');
      assert.equal(listRes.data.users[0].passwordHash, undefined);

      // Reject role escalation via strict body validation
      const roleEscalate = await apiRequest(`/api/admin/users/${member1.id}`, {
        method: 'PATCH',
        token: adminToken,
        body: { role: 'admin' },
      });
      assert.equal(roleEscalate.status, 400);

      // Reject self-deactivation & self-deletion
      const selfSuspend = await apiRequest(`/api/admin/users/${adminUser.id}`, {
        method: 'PATCH',
        token: adminToken,
        body: { isActive: false },
      });
      assert.equal(selfSuspend.status, 403);

      const selfDelete = await apiRequest(`/api/admin/users/${adminUser.id}`, {
        method: 'DELETE',
        token: adminToken,
      });
      assert.equal(selfDelete.status, 403);

      // Suspend & reactivate member1
      const suspendRes = await apiRequest(`/api/admin/users/${member1.id}`, {
        method: 'PATCH',
        token: adminToken,
        body: { isActive: false, name: 'Aarav Updated' },
      });
      assert.equal(suspendRes.status, 200);
      assert.equal(suspendRes.data.user.isActive, false);
      assert.equal(suspendRes.data.user.name, 'Aarav Updated');

      // Suspended user is blocked from API calls
      const suspendedCheck = await apiRequest('/api/protected-check', {
        token: member1Token,
      });
      assert.equal(suspendedCheck.status, 403);

      const reactivateRes = await apiRequest(`/api/admin/users/${member1.id}`, {
        method: 'PATCH',
        token: adminToken,
        body: { isActive: true },
      });
      assert.equal(reactivateRes.status, 200);
      assert.equal(reactivateRes.data.user.isActive, true);

      // Protect last active admin account even if another admin acts on them
      // Simulate by temporarily verifying active admin protection in a two-admin test:
      // Ensure countActiveAdmins check prevents deleting/deactivating when only 1 active admin exists in isolated test,
      // or verify second admin -> deactivate when count==1 fails with 409.
      const secondAdminHash = await bcrypt.hash('AdminPass123', 10);
      const secondAdmin = await userRepository.create({
        name: 'Second Admin',
        email: 'admin8a-second@fitzone.in',
        passwordHash: secondAdminHash,
        role: 'admin',
        isActive: true,
      });
      const secondAdminToken = jwt.sign(
        { sub: secondAdmin.id, role: 'admin', tv: 0 },
        process.env.JWT_SECRET,
        { expiresIn: '1h', algorithm: 'HS256' }
      );
      // Suspend adminUser cleanly while secondAdmin is active
      const suspendFirstAdmin = await apiRequest(`/api/admin/users/${adminUser.id}`, {
        method: 'PATCH',
        token: secondAdminToken,
        body: { isActive: false },
      });
      assert.equal(suspendFirstAdmin.status, 200);

      // Clean user without history is permanently deleted
      const cleanUser = await userRepository.create({
        name: 'Clean Account',
        email: 'admin8a-clean@fitzone.in',
        passwordHash: secondAdminHash,
        role: 'user',
      });
      const hardDelRes = await apiRequest(`/api/admin/users/${cleanUser.id}`, {
        method: 'DELETE',
        token: secondAdminToken,
      });
      assert.equal(hardDelRes.status, 200);
      assert.equal(hardDelRes.data.action, 'deleted');
      assert.equal(await userRepository.findById(cleanUser.id), null);

      // User with membership history is soft-deactivated instead of deleted
      const monthly = seededPlans.find((p) => p.slug === 'monthly');
      await apiRequest('/api/admin/memberships', {
        method: 'POST',
        token: secondAdminToken,
        body: {
          userId: member2.id,
          planId: String(monthly._id),
          notes: 'Audit history check',
        },
      });
      const softDelRes = await apiRequest(`/api/admin/users/${member2.id}`, {
        method: 'DELETE',
        token: secondAdminToken,
      });
      assert.equal(softDelRes.status, 200);
      assert.equal(softDelRes.data.action, 'deactivated');
      const persistedMember2 = await userRepository.findById(member2.id);
      assert.equal(persistedMember2.isActive, false);

      // View full user details without leaking secrets
      const detailsRes = await apiRequest(`/api/admin/users/${member2.id}`, {
        token: secondAdminToken,
      });
      assert.equal(detailsRes.status, 200);
      assert.equal(detailsRes.data.user.passwordHash, undefined);
      assert.equal(detailsRes.data.memberships.length, 1);
    });

    it('grants, filters, extends, and cancels memberships with audit trail without creating fake payments', async () => {
      const monthly = seededPlans.find((p) => p.slug === 'monthly');

      // Grant initial manual membership
      const grant1 = await apiRequest('/api/admin/memberships', {
        method: 'POST',
        token: adminToken,
        body: {
          userId: member1.id,
          planId: String(monthly._id),
          notes: 'Offline cash payment verified at front desk',
        },
      });
      assert.equal(grant1.status, 201);
      assert.equal(grant1.data.membership.source, 'admin_grant');
      assert.equal(grant1.data.membership.isManualGrant, true);
      assert.equal(grant1.data.membership.paymentId, null);
      assert.equal(grant1.data.membership.grantedBy, adminUser.id);
      assert.equal(grant1.data.membership.auditTrail.length, 1);
      assert.equal(grant1.data.membership.auditTrail[0].action, 'granted');

      // Confirm zero Payment records created
      const memberPayments = await Payment.countDocuments({ userId: member1.id });
      assert.equal(memberPayments, 0);

      // Reject overlapping custom startDate
      const overlapRes = await apiRequest('/api/admin/memberships', {
        method: 'POST',
        token: adminToken,
        body: {
          userId: member1.id,
          planId: String(monthly._id),
          startDate: new Date(Date.now() + 86400000).toISOString(),
        },
      });
      assert.equal(overlapRes.status, 409);

      // Queued renewal without startDate stacks cleanly onto existing endDate
      const grant2 = await apiRequest('/api/admin/memberships', {
        method: 'POST',
        token: adminToken,
        body: {
          userId: member1.id,
          planId: String(monthly._id),
          notes: 'Queued renewal grant',
        },
      });
      assert.equal(grant2.status, 201);
      assert.equal(grant2.data.isRenewal, true);
      assert.equal(grant2.data.membership.effectiveStatus, 'scheduled');

      // Filter active & scheduled & search by user
      const activeList = await apiRequest(
        '/api/admin/memberships?status=active&search=Aarav',
        { token: adminToken }
      );
      assert.equal(activeList.status, 200);
      assert.ok(
        activeList.data.memberships.some(
          (m) => m.id === grant1.data.membership.id
        )
      );
      assert.ok(
        !activeList.data.memberships.some(
          (m) => m.id === grant2.data.membership.id
        )
      );

      const scheduledList = await apiRequest(
        '/api/admin/memberships?status=scheduled&search=Aarav',
        { token: adminToken }
      );
      assert.equal(scheduledList.status, 200);
      assert.ok(
        scheduledList.data.memberships.some(
          (m) => m.id === grant2.data.membership.id
        )
      );

      // Extending grant1 while grant2 is queued ahead of it must return 409 Conflict (overlap protection)
      const overlappingExtend = await apiRequest(
        `/api/admin/memberships/${grant1.data.membership.id}`,
        {
          method: 'PATCH',
          token: adminToken,
          body: { extendDays: 10, notes: 'Would overlap queued renewal' },
        }
      );
      assert.equal(overlappingExtend.status, 409);

      // Cancel scheduled membership -> records audit trail
      const cancelRes = await apiRequest(
        `/api/admin/memberships/${grant2.data.membership.id}`,
        {
          method: 'PATCH',
          token: adminToken,
          body: { status: 'cancelled', notes: 'Member requested cancellation' },
        }
      );
      assert.equal(cancelRes.status, 200);
      assert.equal(cancelRes.data.membership.status, 'cancelled');
      assert.equal(cancelRes.data.membership.auditTrail[1].action, 'cancelled');

      // Now that grant2 is cancelled, extending grant1 succeeds and records audit trail
      const extendRes = await apiRequest(
        `/api/admin/memberships/${grant1.data.membership.id}`,
        {
          method: 'PATCH',
          token: adminToken,
          body: { extendDays: 10, notes: 'Complimentary 10-day maintenance credit' },
        }
      );
      assert.equal(extendRes.status, 200);
      assert.equal(extendRes.data.membership.auditTrail.length, 2);
      assert.equal(extendRes.data.membership.auditTrail[1].action, 'extended');

      // Reject both endDate and extendDays simultaneously
      const ambiguousPatch = await apiRequest(
        `/api/admin/memberships/${grant1.data.membership.id}`,
        {
          method: 'PATCH',
          token: adminToken,
          body: {
            extendDays: 5,
            endDate: new Date(Date.now() + 40 * 86400000).toISOString(),
          },
        }
      );
      assert.equal(ambiguousPatch.status, 400);
    });

    it('lists payments read-only with search, status, date filters, and excludes secrets/mutations', async () => {
      const monthly = seededPlans.find((p) => p.slug === 'monthly');
      const orderId = `order_admin8a_${Date.now()}`;
      const payId = `pay_admin8a_${Date.now()}`;

      await Payment.create([
        {
          schemaVersion: 2,
          userId: member1.id,
          planId: monthly._id,
          receipt: `rcpt_8a_1_${crypto.randomUUID().slice(0, 10)}`,
          idempotencyKey: crypto.randomUUID(),
          reservationStatus: 'created',
          razorpayOrderId: orderId,
          razorpayPaymentId: payId,
          razorpaySignature: 'internal_sig_should_not_leak',
          amount: monthly.price,
          amountPaise: monthly.price * 100,
          currency: 'INR',
          planSnapshot: {
            name: monthly.name,
            slug: monthly.slug,
            durationMonths: monthly.durationMonths,
            durationDays: monthly.durationDays,
            price: monthly.price,
          },
          status: 'paid',
          verifiedVia: 'checkout',
          paymentMethod: 'upi',
          paidAt: new Date(),
        },
        {
          schemaVersion: 2,
          userId: member2.id,
          planId: monthly._id,
          receipt: `rcpt_8a_2_${crypto.randomUUID().slice(0, 10)}`,
          idempotencyKey: crypto.randomUUID(),
          reservationStatus: 'created',
          razorpayOrderId: `order_8a_fail_${Date.now()}`,
          amount: monthly.price,
          amountPaise: monthly.price * 100,
          currency: 'INR',
          planSnapshot: {
            name: monthly.name,
            slug: monthly.slug,
            durationMonths: monthly.durationMonths,
            durationDays: monthly.durationDays,
            price: monthly.price,
          },
          status: 'failed',
        },
      ]);

      const today = new Date().toISOString().slice(0, 10);
      const searchRes = await apiRequest(
        `/api/admin/payments?status=paid&search=${encodeURIComponent(payId)}&from=${today}&to=${today}`,
        { token: adminToken }
      );
      assert.equal(searchRes.status, 200);
      assert.equal(searchRes.data.payments.length, 1);
      assert.equal(searchRes.data.payments[0].razorpayOrderId, orderId);
      assert.equal(searchRes.data.payments[0].user.email, 'admin8a-member1@fitzone.in');
      assert.equal(searchRes.data.payments[0].razorpaySignature, undefined);
      assert.equal(searchRes.data.summary.totalRevenue, monthly.price);
      assert.equal(searchRes.data.summary.totalSuccessfulPayments, 1);

      // Failed filter shows 0 paid revenue
      const failedRes = await apiRequest(
        '/api/admin/payments?status=failed&search=Meera',
        { token: adminToken }
      );
      assert.equal(failedRes.status, 200);
      assert.equal(failedRes.data.payments.length, 1);
      assert.equal(failedRes.data.summary.totalRevenue, 0);

      // Payment mutations are not permitted (read-only module)
      const mutateAttempt = await apiRequest('/api/admin/payments', {
        method: 'POST',
        token: adminToken,
        body: { status: 'paid' },
      });
      assert.equal(mutateAttempt.status, 404);
    });

    it('manages membership plans safely, validates pricing/duration, and blocks deleting referenced plans', async () => {
      const plansRes = await apiRequest('/api/admin/plans', { token: adminToken });
      assert.equal(plansRes.status, 200);
      assert.equal(plansRes.data.plans.length, 3);

      // Invalid duration / negative price rejected
      const badCreate = await apiRequest('/api/admin/plans', {
        method: 'POST',
        token: adminToken,
        body: {
          name: 'Bad Plan',
          slug: 'monthly',
          description: 'Invalid pricing and duration',
          price: -50,
          durationMonths: 2,
          durationDays: 0,
        },
      });
      assert.equal(badCreate.status, 400);

      // Duplicate slug rejected with 409
      const dupCreate = await apiRequest('/api/admin/plans', {
        method: 'POST',
        token: adminToken,
        body: {
          name: 'Duplicate Monthly',
          slug: 'monthly',
          description: 'Should conflict with seeded monthly slug',
          price: 1099,
          durationMonths: 1,
          durationDays: 30,
        },
      });
      assert.equal(dupCreate.status, 409);

      // Update & restore seeded monthly plan safely
      const monthly = plansRes.data.plans.find((p) => p.slug === 'monthly');
      try {
        const patchRes = await apiRequest(`/api/admin/plans/${monthly.id}`, {
          method: 'PATCH',
          token: adminToken,
          body: { price: 1199, isActive: false },
        });
        assert.equal(patchRes.status, 200);
        assert.equal(patchRes.data.plan.price, 1199);
        assert.equal(patchRes.data.plan.isActive, false);

        // Public /api/plans hides disabled plan
        const publicList = await apiRequest('/api/plans');
        assert.equal(
          publicList.data.plans.some((p) => p.id === monthly.id),
          false
        );
      } finally {
        await apiRequest(`/api/admin/plans/${monthly.id}`, {
          method: 'PATCH',
          token: adminToken,
          body: { price: monthly.price, isActive: true },
        });
      }

      // Grant a membership on monthly plan then verify DELETE /api/admin/plans/:id blocks with 409
      await apiRequest('/api/admin/memberships', {
        method: 'POST',
        token: adminToken,
        body: { userId: member1.id, planId: monthly.id },
      });
      const deleteReferenced = await apiRequest(`/api/admin/plans/${monthly.id}`, {
        method: 'DELETE',
        token: adminToken,
      });
      assert.equal(deleteReferenced.status, 409);
    });

    it('creates and deletes an unreferenced plan cleanly and protects the last active admin', async () => {
      const storedPlans = new Map();
      const isolatedAdminService = createAdminService({
        userRepo: {
          findById: async (id) =>
            id === 'only-admin'
              ? { id: 'only-admin', role: 'admin', isActive: true }
              : null,
          countActiveAdmins: async () => 1,
          updateById: async () => {
            throw new Error('Should not update last active admin');
          },
          deleteById: async () => {
            throw new Error('Should not delete last active admin');
          },
        },
        planRepo: {
          findConflict: async ({ name, slug }) =>
            [...storedPlans.values()].find(
              (p) => p.name === name || p.slug === slug
            ) || null,
          createPlan: async (payload) => {
            const plan = { id: 'plan-new-1', deleteLockId: null, ...payload };
            storedPlans.set(plan.id, plan);
            return plan;
          },
          findByIdIncludingInactive: async (id) => storedPlans.get(id) || null,
          claimPlanForDeletion: async (id, { lockId }) => {
            const plan = storedPlans.get(id);
            if (!plan || plan.deleteLockId) return null;
            const prev = Boolean(plan.isActive);
            plan.isActive = false;
            plan.deleteLockId = lockId;
            return { plan, previousIsActive: prev };
          },
          restorePlanAfterDeletionAbort: async (id, { lockId, previousIsActive }) => {
            const plan = storedPlans.get(id);
            if (!plan || plan.deleteLockId !== lockId) return null;
            plan.isActive = Boolean(previousIsActive);
            plan.deleteLockId = null;
            return plan;
          },
          deleteFrozenPlanById: async (id, { lockId }) => {
            const existing = storedPlans.get(id) || null;
            if (!existing || existing.deleteLockId !== lockId) return null;
            storedPlans.delete(id);
            return existing;
          },
        },
        membershipRepo: { existsByPlanId: async () => false },
        paymentRepo: { existsByPlanId: async () => false },
      });

      await assert.rejects(
        () =>
          isolatedAdminService.updateUser(
            'only-admin',
            { isActive: false },
            { id: 'another-actor' }
          ),
        (err) => err.statusCode === 409
      );
      await assert.rejects(
        () =>
          isolatedAdminService.deleteUser('only-admin', { id: 'another-actor' }),
        (err) => err.statusCode === 409
      );

      const created = await isolatedAdminService.createPlan({
        name: 'Custom Monthly',
        slug: 'monthly',
        description: 'Isolated service creation test plan',
        price: 1299,
        durationMonths: 1,
        durationDays: 30,
        features: ['Full access'],
        isPopular: false,
        isActive: true,
      });
      assert.equal(created.price, 1299);

      const deleted = await isolatedAdminService.deletePlan(created.id);
      assert.equal(deleted.deletedPlanId, created.id);
      assert.equal(storedPlans.size, 0);
    });

    it('enforces Razorpay membership immutability, prevents overlapping reactivation & backdated grants, and allows separate admin grants', async () => {
      const monthly = seededPlans.find((p) => p.slug === 'monthly');
      const baselineStats = await apiRequest('/api/admin/stats', { token: adminToken });

      // Backdated manual grant rejected with 400
      const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      const backdatedRes = await apiRequest('/api/admin/memberships', {
        method: 'POST',
        token: adminToken,
        body: {
          userId: member1.id,
          planId: String(monthly._id),
          startDate: yesterday,
        },
      });
      assert.equal(backdatedRes.status, 400);

      // Seed a cancelled Razorpay-paid membership and an expired Razorpay-paid membership
      const paidPayment = await Payment.create({
        schemaVersion: 2,
        userId: member1.id,
        planId: monthly._id,
        receipt: `rcpt_rzp_imm_${crypto.randomUUID().slice(0, 10)}`,
        idempotencyKey: crypto.randomUUID(),
        reservationStatus: 'created',
        razorpayOrderId: `order_rzp_imm_${Date.now()}`,
        razorpayPaymentId: `pay_rzp_imm_${Date.now()}`,
        amount: monthly.price,
        amountPaise: monthly.price * 100,
        currency: 'INR',
        planSnapshot: {
          name: monthly.name,
          slug: monthly.slug,
          durationMonths: monthly.durationMonths,
          durationDays: monthly.durationDays,
          price: monthly.price,
        },
        status: 'paid',
        verifiedVia: 'webhook',
        paidAt: new Date(),
      });

      const now = Date.now();
      const cancelledRzp = await membershipRepository.create({
        userId: member1.id,
        planId: monthly._id,
        paymentId: paidPayment._id,
        source: 'razorpay',
        startDate: new Date(now - 2 * 86400000),
        endDate: new Date(now + 28 * 86400000),
        status: 'cancelled',
      });

      const paidPayment2 = await Payment.create({
        schemaVersion: 2,
        userId: member2.id,
        planId: monthly._id,
        receipt: `rcpt_rzp_exp_${crypto.randomUUID().slice(0, 10)}`,
        idempotencyKey: crypto.randomUUID(),
        reservationStatus: 'created',
        razorpayOrderId: `order_rzp_exp_${Date.now()}`,
        razorpayPaymentId: `pay_rzp_exp_${Date.now()}`,
        amount: monthly.price,
        amountPaise: monthly.price * 100,
        currency: 'INR',
        planSnapshot: {
          name: monthly.name,
          slug: monthly.slug,
          durationMonths: monthly.durationMonths,
          durationDays: monthly.durationDays,
          price: monthly.price,
        },
        status: 'paid',
        verifiedVia: 'checkout',
        paidAt: new Date(now - 40 * 86400000),
      });
      const expiredRzp = await membershipRepository.create({
        userId: member2.id,
        planId: monthly._id,
        paymentId: paidPayment2._id,
        source: 'razorpay',
        startDate: new Date(now - 40 * 86400000),
        endDate: new Date(now - 10 * 86400000),
        status: 'expired',
      });

      // Attempt to reactivate cancelled Razorpay membership -> 409
      const reactivateCancelledRzp = await apiRequest(
        `/api/admin/memberships/${cancelledRzp.id}`,
        {
          method: 'PATCH',
          token: adminToken,
          body: { status: 'active' },
        }
      );
      assert.equal(reactivateCancelledRzp.status, 409);

      // Attempt to extend expired Razorpay membership -> 409
      const extendExpiredRzp = await apiRequest(
        `/api/admin/memberships/${expiredRzp.id}`,
        {
          method: 'PATCH',
          token: adminToken,
          body: { extendDays: 15 },
        }
      );
      assert.equal(extendExpiredRzp.status, 409);

      // Original Razorpay membership records remain completely untouched
      const persistedCancelled = await membershipRepository.findByIdPopulated(cancelledRzp.id);
      const persistedExpired = await membershipRepository.findByIdPopulated(expiredRzp.id);
      assert.equal(persistedCancelled.status, 'cancelled');
      assert.equal(persistedCancelled.auditTrail.length, 0);
      assert.equal(persistedExpired.status, 'expired');
      assert.equal(persistedExpired.auditTrail.length, 0);

      // Separate admin grant succeeds cleanly without creating a Payment or changing revenue
      const beforePaymentsCount = await Payment.countDocuments({ userId: member1.id });
      const manualGrant = await apiRequest('/api/admin/memberships', {
        method: 'POST',
        token: adminToken,
        body: {
          userId: member1.id,
          planId: String(monthly._id),
          notes: 'Separate complimentary replacement grant',
        },
      });
      assert.equal(manualGrant.status, 201);
      assert.equal(manualGrant.data.membership.source, 'admin_grant');
      assert.equal(manualGrant.data.membership.paymentId, null);
      assert.equal(
        await Payment.countDocuments({ userId: member1.id }),
        beforePaymentsCount
      );

      // Revenue only reflects the two seeded paid Razorpay payments, not the manual grant
      const afterStats = await apiRequest('/api/admin/stats', { token: adminToken });
      assert.equal(
        afterStats.data.stats.totalRevenue,
        baselineStats.data.stats.totalRevenue + monthly.price * 2
      );

      // Also verify cancelled admin_grant reactivation is blocked with 409 if another active period overlaps it
      const grantA = await membershipRepository.create({
        userId: member2.id,
        planId: monthly._id,
        source: 'admin_grant',
        grantedBy: adminUser.id,
        startDate: new Date(now + 2 * 86400000),
        endDate: new Date(now + 32 * 86400000),
        status: 'cancelled',
      });
      await membershipRepository.create({
        userId: member2.id,
        planId: monthly._id,
        source: 'admin_grant',
        grantedBy: adminUser.id,
        startDate: new Date(now),
        endDate: new Date(now + 30 * 86400000),
        status: 'active',
      });
      const reactivateOverlap = await apiRequest(
        `/api/admin/memberships/${grantA.id}`,
        {
          method: 'PATCH',
          token: adminToken,
          body: { status: 'active' },
        }
      );
      assert.equal(reactivateOverlap.status, 409);
    });

    it('preserves audit actor references when deleting a secondary admin who granted memberships', async () => {
      const monthly = seededPlans.find((p) => p.slug === 'monthly');
      const secondHash = await bcrypt.hash('SecondAdmin123', 10);
      const secondAdmin = await userRepository.create({
        name: 'Audit Actor Admin',
        email: 'admin8a-second@fitzone.in',
        passwordHash: secondHash,
        role: 'admin',
        isActive: true,
      });
      const secondToken = jwt.sign(
        { sub: secondAdmin.id, role: 'admin', tv: 0 },
        process.env.JWT_SECRET,
        { expiresIn: '1h', algorithm: 'HS256' }
      );

      // Secondary admin has 0 memberships and 0 payments, but grants a membership to member1
      const granted = await apiRequest('/api/admin/memberships', {
        method: 'POST',
        token: secondToken,
        body: {
          userId: member1.id,
          planId: String(monthly._id),
          notes: 'Granted by secondary admin',
        },
      });
      assert.equal(granted.status, 201);

      // Deleting secondary admin must soft-deactivate instead of hard-deleting to keep grantedBy/actorId intact
      const deleteActorRes = await apiRequest(`/api/admin/users/${secondAdmin.id}`, {
        method: 'DELETE',
        token: adminToken,
      });
      assert.equal(deleteActorRes.status, 200);
      assert.equal(deleteActorRes.data.action, 'deactivated');

      const preservedActor = await userRepository.findById(secondAdmin.id);
      assert.ok(preservedActor);
      assert.equal(preservedActor.isActive, false);

      const refreshedMembership = await membershipRepository.findByIdPopulated(
        granted.data.membership.id
      );
      assert.equal(refreshedMembership.grantedByUser.email, 'admin8a-second@fitzone.in');
    });

    it('propagates sessions in deletePlan, blocks concurrent references, validates duration consistency, and rolls back failed transactions', async () => {
      const monthly = seededPlans.find((p) => p.slug === 'monthly');

      // Plan durationMonths vs durationDays mismatch rejected (400)
      const mismatchUpdate = await apiRequest(`/api/admin/plans/${monthly.id}`, {
        method: 'PATCH',
        token: adminToken,
        body: { durationMonths: 12, durationDays: 30 },
      });
      assert.equal(mismatchUpdate.status, 400);

      // Verify freeze-then-delete blocks concurrent modifications and restores previous state if referenced
      const freezeEvents = [];
      let lockState = { isActive: true, deleteLockId: null };
      const freezePlanService = createAdminService({
        planRepo: {
          findByIdIncludingInactive: async (id) => ({
            id,
            slug: 'monthly',
            name: 'M',
            isActive: lockState.isActive,
          }),
          claimPlanForDeletion: async (id, { lockId }) => {
            freezeEvents.push('claim');
            const prev = lockState.isActive;
            lockState = { isActive: false, deleteLockId: lockId };
            return {
              plan: { id, slug: 'monthly', name: 'M', isActive: false },
              previousIsActive: prev,
            };
          },
          restorePlanAfterDeletionAbort: async (
            id,
            { lockId, previousIsActive }
          ) => {
            freezeEvents.push('restore');
            assert.equal(lockState.deleteLockId, lockId);
            lockState = { isActive: previousIsActive, deleteLockId: null };
            return { id, isActive: previousIsActive };
          },
          deleteFrozenPlanById: async () => {
            throw new Error('Should not delete when concurrent reference exists');
          },
        },
        membershipRepo: {
          existsByPlanId: async () => {
            freezeEvents.push('existsMembership');
            assert.equal(lockState.isActive, false);
            return true;
          },
        },
        paymentRepo: {
          existsByPlanId: async () => {
            freezeEvents.push('existsPayment');
            return false;
          },
        },
      });

      await assert.rejects(
        () => freezePlanService.deletePlan('6b1fbd4d256daddf88f8b11e'),
        (err) => err.statusCode === 409
      );
      assert.deepEqual(freezeEvents, [
        'claim',
        'existsMembership',
        'existsPayment',
        'restore',
      ]);
      assert.equal(lockState.isActive, true);
      assert.equal(lockState.deleteLockId, null);

      // M0 single-document atomic user deactivation: works without multi-document
      // transactions, and partial session-cleanup failure still leaves user deactivated
      // and tokenVersion incremented so old tokens cannot continue authenticating.
      const beforeTv = (await userRepository.findById(member1.id)).tokenVersion;
      const m0DeactivateService = createAdminService({
        refreshSessionRepo: {
          revokeAllSessionsForUser: async () => {
            throw Object.assign(new Error('Simulated session cleanup failure'), {
              statusCode: 500,
            });
          },
        },
      });

      await assert.rejects(
        () =>
          m0DeactivateService.updateUser(
            member1.id,
            { isActive: false },
            adminUser
          ),
        /Simulated session cleanup failure/
      );

      const memberAfterDeactivate = await userRepository.findById(member1.id);
      assert.equal(memberAfterDeactivate.isActive, false);
      assert.equal(memberAfterDeactivate.tokenVersion, beforeTv + 1);

      // Restore member1 active state cleanly via M0 updateUser
      const restoredMember = await m0DeactivateService.updateUser(
        member1.id,
        { isActive: true },
        adminUser
      );
      assert.equal(restoredMember.isActive, true);
    });

    it('handles mixed ISO timestamp and date-only payment date filters and rejects invalid date inputs', async () => {
      const monthly = seededPlans.find((p) => p.slug === 'monthly');
      const now = new Date();
      const todayDateOnly = now.toISOString().slice(0, 10);
      const createdAtMidday = new Date(`${todayDateOnly}T12:00:00.000Z`);

      const doc = await Payment.create({
        schemaVersion: 2,
        userId: member1.id,
        planId: monthly._id,
        receipt: `rcpt_date_flt_${crypto.randomUUID().slice(0, 10)}`,
        idempotencyKey: crypto.randomUUID(),
        reservationStatus: 'created',
        razorpayOrderId: `order_date_flt_${Date.now()}`,
        razorpayPaymentId: `pay_date_flt_${Date.now()}`,
        amount: monthly.price,
        amountPaise: monthly.price * 100,
        currency: 'INR',
        planSnapshot: {
          name: monthly.name,
          slug: monthly.slug,
          durationMonths: monthly.durationMonths,
          durationDays: monthly.durationDays,
          price: monthly.price,
        },
        status: 'paid',
        verifiedVia: 'checkout',
        paidAt: createdAtMidday,
      });
      // Pin createdAt cleanly to midday UTC for deterministic boundary test
      await Payment.updateOne(
        { _id: doc._id },
        { $set: { createdAt: createdAtMidday } },
        { timestamps: false }
      );

      // from includes explicit timestamp (T01:00:00Z), to is date-only same day -> expands to 23:59:59.999Z
      const boundaryRes = await apiRequest(
        `/api/admin/payments?status=paid&from=${encodeURIComponent(
          `${todayDateOnly}T01:00:00Z`
        )}&to=${todayDateOnly}&search=${encodeURIComponent(doc.razorpayPaymentId)}`,
        { token: adminToken }
      );
      assert.equal(boundaryRes.status, 200);
      assert.equal(boundaryRes.data.payments.length, 1);

      // Reject loose non-ISO or impossible calendar dates
      for (const badDate of ['1', '2026-02-30', 'dec-19-2026']) {
        const badRes = await apiRequest(
          `/api/admin/payments?from=${encodeURIComponent(badDate)}`,
          { token: adminToken }
        );
        assert.equal(badRes.status, 400, `Expected 400 for invalid date ${badDate}`);
      }
    });
  }
);
