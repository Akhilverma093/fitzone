import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import express from 'express';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config({ path: new URL('../.env', import.meta.url) });

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'fitzone-test-jwt-secret-32-chars-min';
process.env.CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';

const TEST_KEY_ID = 'rzp_test_m0_suite_key';
const TEST_KEY_SECRET = 'rzp_test_m0_suite_secret_12345';
const TEST_WEBHOOK_SECRET = 'rzp_webhook_m0_suite_secret_12345';
process.env.RAZORPAY_KEY_ID = TEST_KEY_ID;
process.env.RAZORPAY_KEY_SECRET = TEST_KEY_SECRET;
process.env.RAZORPAY_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;

const hasMongoUri = Boolean(process.env.MONGODB_URI);
const M0_FULL_TEST_DB = 'fitzone_m0_full_test';

const { disconnectDB } = await import('../src/config/db.js');
const { createPaymentService } = await import(
  '../src/services/paymentService.js'
);
const { createPaymentController } = await import(
  '../src/controllers/paymentController.js'
);
const { createAdminService } = await import('../src/services/adminService.js');
const { membershipService } = await import(
  '../src/services/membershipService.js'
);
const { protect } = await import('../src/middlewares/authMiddleware.js');
const { validateBody, validateQuery } = await import(
  '../src/middlewares/validateMiddleware.js'
);
const {
  createOrderSchema,
  paymentHistoryQuerySchema,
  reportFailureSchema,
  verifyPaymentSchema,
} = await import('../src/validators/paymentValidator.js');
const { errorHandler, notFoundHandler } = await import(
  '../src/middlewares/errorMiddleware.js'
);
const authRoutes = (await import('../src/routes/authRoutes.js')).default;
const adminRoutes = (await import('../src/routes/adminRoutes.js')).default;
const { membershipRepository } = await import(
  '../src/repositories/membershipRepository.js'
);
const { paymentRepository } = await import(
  '../src/repositories/paymentRepository.js'
);
const { planRepository } = await import('../src/repositories/planRepository.js');
const { User } = await import('../src/models/User.js');
const { Plan } = await import('../src/models/Plan.js');
const { Membership } = await import('../src/models/Membership.js');
const { Payment } = await import('../src/models/Payment.js');
const { WebhookEvent } = await import('../src/models/WebhookEvent.js');
const { RefreshSession } = await import('../src/models/RefreshSession.js');
const { RefreshTokenRecord } = await import(
  '../src/models/RefreshTokenRecord.js'
);
const { runM0IndexMigration } = await import(
  '../src/seeds/migrateM0Indexes.js'
);
const { createPaymentRecoveryScheduler } = await import(
  '../src/utils/paymentRecoveryScheduler.js'
);

let server;
let baseUrl;
let originalStartSession;
let orderSeq = 0;

function signCheckout(orderId, paymentId) {
  return crypto
    .createHmac('sha256', TEST_KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
}

function signWebhook(rawBodyString) {
  return crypto
    .createHmac('sha256', TEST_WEBHOOK_SECRET)
    .update(Buffer.from(rawBodyString, 'utf8'))
    .digest('hex');
}

function createMockRazorpay() {
  const ordersById = new Map();
  const paymentsById = new Map();
  const paymentsByOrderId = new Map();
  let ordersCreateCalls = 0;

  return {
    state: {
      ordersById,
      paymentsById,
      paymentsByOrderId,
      get ordersCreateCalls() {
        return ordersCreateCalls;
      },
      reset() {
        ordersCreateCalls = 0;
        ordersById.clear();
        paymentsById.clear();
        paymentsByOrderId.clear();
      },
    },
    client: {
      orders: {
        async create(opts) {
          ordersCreateCalls += 1;
          orderSeq += 1;
          const id = `order_m0_${Date.now()}_${orderSeq}`;
          const order = {
            id,
            amount: opts.amount,
            currency: opts.currency,
            receipt: opts.receipt,
            status: 'created',
          };
          ordersById.set(id, order);
          return order;
        },
        async fetch(orderId) {
          return ordersById.get(orderId) || null;
        },
        async all({ receipt }) {
          const items = [...ordersById.values()].filter(
            (o) => !receipt || o.receipt === receipt
          );
          return { items };
        },
        async fetchPayments(orderId) {
          return { items: paymentsByOrderId.get(orderId) || [] };
        },
      },
      payments: {
        async fetch(paymentId) {
          return paymentsById.get(paymentId) || null;
        },
      },
    },
  };
}

async function httpJson(path, { method = 'GET', body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  return { status: res.status, data };
}

async function httpWebhook(payloadObj, { eventId } = {}) {
  const rawBody = JSON.stringify(payloadObj);
  const headers = {
    'Content-Type': 'application/json',
    'x-razorpay-signature': signWebhook(rawBody),
  };
  if (eventId) headers['x-razorpay-event-id'] = eventId;
  const res = await fetch(`${baseUrl}/api/payments/webhook`, {
    method: 'POST',
    headers,
    body: rawBody,
  });
  const data = await res.json();
  return { status: res.status, data };
}

async function cleanAllCollections() {
  await Promise.all([
    WebhookEvent.deleteMany({}),
    Membership.deleteMany({}),
    Payment.deleteMany({}),
    RefreshTokenRecord.deleteMany({}),
    RefreshSession.deleteMany({}),
    Plan.deleteMany({}),
    User.deleteMany({}),
  ]);
}

async function seedPlan(slug = 'monthly', price = 999, days = 30) {
  return Plan.create({
    name: `${slug} M0 Plan`,
    slug,
    description: 'M0 test plan',
    price,
    currency: 'INR',
    durationMonths: slug === 'yearly' ? 12 : slug === 'half-yearly' ? 6 : 1,
    durationDays: days,
    features: ['Gym access'],
    isPopular: slug === 'yearly',
    isActive: true,
  });
}

async function registerCustomer(email = 'm0-cust@fitzone.in') {
  const res = await httpJson('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'M0 Customer',
      email,
      password: 'Password123',
    },
  });
  assert.equal(res.status, 201);
  return { user: res.data.user, token: res.data.token };
}

describe(
  'MongoDB Atlas M0 Non-Transactional Payments, Plans, Memberships & Index Migration',
  { skip: !hasMongoUri },
  () => {
    let sharedMock;

    before(async () => {
      await disconnectDB();
      await mongoose.connect(process.env.MONGODB_URI, {
        dbName: M0_FULL_TEST_DB,
        serverSelectionTimeoutMS: 10000,
      });

      await Promise.all([
        User.init(),
        Plan.init(),
        Membership.init(),
        Payment.init(),
        WebhookEvent.init(),
        RefreshSession.init(),
        RefreshTokenRecord.init(),
      ]);
      await cleanAllCollections();

      sharedMock = createMockRazorpay();
      const paymentSvc = createPaymentService({
        razorpayClientFactory: () => sharedMock.client,
        keyIdProvider: () => TEST_KEY_ID,
        keySecretProvider: () => TEST_KEY_SECRET,
        webhookSecretProvider: () => TEST_WEBHOOK_SECRET,
        enableInFlightSingleFlight: false,
      });
      const payController = createPaymentController(paymentSvc);

      const testApp = express();
      testApp.post(
        '/api/payments/webhook',
        express.raw({ type: 'application/json', limit: '256kb' }),
        payController.handleWebhook
      );
      testApp.use(express.json({ limit: '16kb' }));
      testApp.use('/api/auth', authRoutes);
      testApp.use('/api/admin', adminRoutes);
      testApp.post(
        '/api/payments/create-order',
        protect,
        validateBody(createOrderSchema),
        payController.createOrder
      );
      testApp.post(
        '/api/payments/verify',
        protect,
        validateBody(verifyPaymentSchema),
        payController.verifyPayment
      );
      testApp.post(
        '/api/payments/report-failure',
        protect,
        validateBody(reportFailureSchema),
        payController.reportFailure
      );
      testApp.get(
        '/api/payments/my-history',
        protect,
        validateQuery(paymentHistoryQuerySchema),
        payController.getMyHistory
      );
      testApp.use(notFoundHandler);
      testApp.use(errorHandler);

      // Globally prohibit multi-document transactions across this entire suite
      originalStartSession = mongoose.startSession;
      mongoose.startSession = () => {
        throw new Error(
          'M0_NO_TRANSACTIONS: Multi-document transactions are disabled on MongoDB M0.'
        );
      };

      await new Promise((resolve) => {
        server = testApp.listen(0, () => {
          const address = server.address();
          baseUrl = `http://127.0.0.1:${address.port}`;
          resolve();
        });
      });
    });

    beforeEach(async () => {
      await cleanAllCollections();
      sharedMock.state.reset();
    });

    after(async () => {
      if (originalStartSession) {
        mongoose.startSession = originalStartSession;
      }
      if (mongoose.connection.readyState === 1) {
        await mongoose.connection.db.dropDatabase();
      }
      if (server) {
        await new Promise((resolve) => server.close(resolve));
      }
      await disconnectDB();
    });

    it('settles concurrent /verify, payment.captured, and order.paid callbacks cleanly with exactly one membership', async () => {
      const plan = await seedPlan('monthly', 999, 30);
      const { user, token } = await registerCustomer('m0-pay-race@fitzone.in');

      const orderRes = await httpJson('/api/payments/create-order', {
        method: 'POST',
        token,
        body: {
          planId: String(plan._id),
          idempotencyKey: crypto.randomUUID(),
        },
      });
      assert.equal(orderRes.status, 201);
      const orderId = orderRes.data.order.orderId;
      const payId = `pay_race_${Date.now()}`;

      sharedMock.state.ordersById.set(orderId, {
        id: orderId,
        amount: plan.price * 100,
        currency: 'INR',
        status: 'paid',
      });
      const rzpPayObj = {
        id: payId,
        order_id: orderId,
        amount: plan.price * 100,
        currency: 'INR',
        status: 'captured',
        method: 'upi',
      };
      sharedMock.state.paymentsById.set(payId, rzpPayObj);
      sharedMock.state.paymentsByOrderId.set(orderId, [rzpPayObj]);

      const evtCap = `evt_cap_race_${Date.now()}`;
      const evtOrd = `evt_ord_race_${Date.now()}`;

      const [verifyRes, capWebhookRes, ordWebhookRes] = await Promise.all([
        httpJson('/api/payments/verify', {
          method: 'POST',
          token,
          body: {
            razorpay_order_id: orderId,
            razorpay_payment_id: payId,
            razorpay_signature: signCheckout(orderId, payId),
          },
        }),
        httpWebhook(
          {
            event: 'payment.captured',
            payload: { payment: { entity: rzpPayObj } },
          },
          { eventId: evtCap }
        ),
        httpWebhook(
          {
            event: 'order.paid',
            payload: {
              order: {
                entity: {
                  id: orderId,
                  amount: plan.price * 100,
                  currency: 'INR',
                  status: 'paid',
                },
              },
            },
          },
          { eventId: evtOrd }
        ),
      ]);

      assert.equal(verifyRes.status, 200);
      assert.equal(capWebhookRes.status, 200);
      assert.equal(ordWebhookRes.status, 200);
      assert.equal(await Membership.countDocuments({ userId: user.id }), 1);

      const finalPayment = await paymentRepository.findByOrderId(orderId);
      assert.equal(finalPayment.status, 'paid');
      assert.ok(finalPayment.membershipId);
      assert.ok(await WebhookEvent.findOne({ eventId: evtCap }).lean());
      assert.ok(await WebhookEvent.findOne({ eventId: evtOrd }).lean());
    });

    it('handles payment.failed webhook without transactions, deduplicates eventIds, and never downgrades paid payments', async () => {
      const plan = await seedPlan('monthly', 999, 30);
      const { user, token } = await registerCustomer('m0-failwh@fitzone.in');

      const o1 = await httpJson('/api/payments/create-order', {
        method: 'POST',
        token,
        body: {
          planId: String(plan._id),
          idempotencyKey: crypto.randomUUID(),
        },
      });
      const orderId = o1.data.order.orderId;

      const failEvtId = `evt_m0_fail_${Date.now()}`;
      const failPayload = {
        event: 'payment.failed',
        payload: {
          payment: {
            entity: {
              id: `pay_fail_${Date.now()}`,
              order_id: orderId,
              error_description: 'Issuer bank down',
            },
          },
        },
      };

      const fail1 = await httpWebhook(failPayload, { eventId: failEvtId });
      assert.equal(fail1.status, 200);
      assert.equal(fail1.data.handled, true);
      assert.equal(
        (await paymentRepository.findByOrderId(orderId)).status,
        'failed'
      );

      // Duplicate payment.failed webhook eventId
      const fail2 = await httpWebhook(failPayload, { eventId: failEvtId });
      assert.equal(fail2.status, 200);
      assert.equal(fail2.data.duplicate, true);

      // Late capture settles to paid
      const capPayId = `pay_late_${Date.now()}`;
      sharedMock.state.ordersById.set(orderId, {
        id: orderId,
        amount: plan.price * 100,
        currency: 'INR',
        status: 'paid',
      });
      const capRes = await httpWebhook(
        {
          event: 'payment.captured',
          payload: {
            payment: {
              entity: {
                id: capPayId,
                order_id: orderId,
                amount: plan.price * 100,
                currency: 'INR',
                status: 'captured',
                method: 'card',
              },
            },
          },
        },
        { eventId: `evt_late_cap_${Date.now()}` }
      );
      assert.equal(capRes.status, 200);
      assert.equal(capRes.data.activated, true);
      assert.equal(await Membership.countDocuments({ userId: user.id }), 1);

      // Out-of-order payment.failed after paid does NOT downgrade paid payment
      const lateFail = await httpWebhook(
        {
          event: 'payment.failed',
          payload: {
            payment: {
              entity: {
                id: capPayId,
                order_id: orderId,
                error_description: 'Stale delayed failure',
              },
            },
          },
        },
        { eventId: `evt_stale_fail_${Date.now()}` }
      );
      assert.equal(lateFail.status, 200);
      assert.equal(
        (await paymentRepository.findByOrderId(orderId)).status,
        'paid'
      );
    });

    it('recovers forward from crash between Payment settlement and Membership activation and handles duplicate paymentId errors', async () => {
      const plan = await seedPlan('monthly', 999, 30);
      const { user, token } = await registerCustomer('m0-crash@fitzone.in');

      const orderRes = await httpJson('/api/payments/create-order', {
        method: 'POST',
        token,
        body: {
          planId: String(plan._id),
          idempotencyKey: crypto.randomUUID(),
        },
      });
      const orderId = orderRes.data.order.orderId;
      const payId = `pay_crash_${Date.now()}`;

      const rzpPay = {
        id: payId,
        order_id: orderId,
        amount: plan.price * 100,
        currency: 'INR',
        status: 'captured',
        method: 'upi',
      };
      sharedMock.state.ordersById.set(orderId, {
        id: orderId,
        amount: plan.price * 100,
        currency: 'INR',
        status: 'paid',
      });
      sharedMock.state.paymentsById.set(payId, rzpPay);

      // Case A: Simulate crash right when membership activation runs after Payment became 'paid'
      const failingMembershipSvc = {
        ...membershipService,
        async activateOrExtendMembership() {
          throw new Error('Simulated crash before Membership insert');
        },
      };
      const crashPayService = createPaymentService({
        razorpayClientFactory: () => sharedMock.client,
        keyIdProvider: () => TEST_KEY_ID,
        keySecretProvider: () => TEST_KEY_SECRET,
        webhookSecretProvider: () => TEST_WEBHOOK_SECRET,
        membershipSvc: failingMembershipSvc,
      });

      const evtCrashId = `evt_crash_rec_${Date.now()}`;
      const rawWebhookBody = JSON.stringify({
        event: 'payment.captured',
        payload: { payment: { entity: rzpPay } },
      });

      await assert.rejects(
        () =>
          crashPayService.handleWebhook({
            rawBody: Buffer.from(rawWebhookBody, 'utf8'),
            signature: signWebhook(rawWebhookBody),
            eventId: evtCrashId,
          }),
        /Simulated crash before Membership insert/
      );

      // Payment is paid without membershipId, and WebhookEvent was NOT marked processed!
      const intermediatePay = await paymentRepository.findByOrderId(orderId);
      assert.equal(intermediatePay.status, 'paid');
      assert.equal(intermediatePay.membershipId, null);
      assert.equal(await Membership.countDocuments({ userId: user.id }), 0);
      assert.equal(
        await WebhookEvent.findOne({ eventId: evtCrashId }).lean(),
        null
      );

      // Retry with the same webhook eventId recovers cleanly and creates exactly 1 Membership!
      const recoveredWebhook = await httpWebhook(JSON.parse(rawWebhookBody), {
        eventId: evtCrashId,
      });
      assert.equal(recoveredWebhook.status, 200);
      assert.equal(recoveredWebhook.data.activated, true);
      assert.equal(await Membership.countDocuments({ userId: user.id }), 1);
      const afterPay = await paymentRepository.findByOrderId(orderId);
      assert.ok(afterPay.membershipId);
      assert.ok(await WebhookEvent.findOne({ eventId: evtCrashId }).lean());

      // Case B: Simulate pre-existing Membership with same paymentId (crash before attachMembershipId + E11000)
      const o2 = await httpJson('/api/payments/create-order', {
        method: 'POST',
        token,
        body: {
          planId: String(plan._id),
          idempotencyKey: crypto.randomUUID(),
        },
      });
      const order2Id = o2.data.order.orderId;
      const pay2 = await paymentRepository.findByOrderId(order2Id);
      await Payment.updateOne(
        { _id: pay2.id },
        {
          $set: {
            status: 'paid',
            razorpayPaymentId: `pay_orphan_${Date.now()}`,
            verifiedVia: 'checkout',
            paidAt: new Date(),
          },
        }
      );
      const orphanMembership = await Membership.create({
        userId: user.id,
        planId: plan._id,
        paymentId: pay2.id,
        startDate: new Date(Date.now() + 86400000),
        endDate: new Date(Date.now() + 31 * 86400000),
        status: 'active',
        source: 'razorpay',
      });

      const dupErrSvc = {
        ...membershipService,
        async activateOrExtendMembership(args) {
          // Force genuine MongoDB E11000 on Membership.paymentId unique index
          return membershipService.activateOrExtendMembership(args);
        },
      };
      // Trigger E11000 path even when bypassing initial findByPaymentId
      const raceRepo = {
        ...membershipRepository,
        findByPaymentId: (() => {
          let calls = 0;
          return async (pid) => {
            calls += 1;
            if (calls === 1) return null; // simulate concurrent creation before our insert
            return membershipRepository.findByPaymentId(pid);
          };
        })(),
      };
      const recService = createPaymentService({
        razorpayClientFactory: () => sharedMock.client,
        keyIdProvider: () => TEST_KEY_ID,
        keySecretProvider: () => TEST_KEY_SECRET,
        webhookSecretProvider: () => TEST_WEBHOOK_SECRET,
        membershipRepo: raceRepo,
        membershipSvc: dupErrSvc,
      });

      const recoveryResult = await recService.recoverPaidPaymentMembership(pay2.id);
      assert.equal(recoveryResult.recovered, true);
      assert.equal(
        String(recoveryResult.membership.id),
        String(orphanMembership._id)
      );
      assert.equal(
        String(recoveryResult.payment.membershipId),
        String(orphanMembership._id)
      );
      assert.equal(await Membership.countDocuments({ userId: user.id }), 2);
    });

    it('serializes concurrent membership grants for the same user and rejects concurrent conflicting updates with 409', async () => {
      const plan = await seedPlan('monthly', 999, 30);
      const { user } = await registerCustomer('m0-admingrants@fitzone.in');
      const admin = await User.create({
        name: 'M0 Grant Admin',
        email: 'm0-grant-admin@fitzone.in',
        passwordHash: await bcrypt.hash('AdminPass123!', 10),
        role: 'admin',
        isActive: true,
      });
      const adminSvc = createAdminService();

      // Fire 3 concurrent grants for the same user -> serialized cleanly into contiguous periods
      const grants = await Promise.all([
        adminSvc.grantMembership(
          { userId: user.id, planId: String(plan._id), notes: 'Grant 1' },
          { id: admin.id, email: admin.email }
        ),
        adminSvc.grantMembership(
          { userId: user.id, planId: String(plan._id), notes: 'Grant 2' },
          { id: admin.id, email: admin.email }
        ),
        adminSvc.grantMembership(
          { userId: user.id, planId: String(plan._id), notes: 'Grant 3' },
          { id: admin.id, email: admin.email }
        ),
      ]);
      assert.equal(grants.length, 3);

      const userMemberships = await Membership.find({ userId: user.id })
        .sort({ startDate: 1 })
        .lean();
      assert.equal(userMemberships.length, 3);
      for (let i = 1; i < userMemberships.length; i++) {
        assert.ok(
          new Date(userMemberships[i].startDate).getTime() >=
            new Date(userMemberships[i - 1].endDate).getTime(),
          'Expected non-overlapping serialized membership windows'
        );
      }

      // Verify optimistic concurrency when expectedState is stale -> 409
      const targetId = String(userMemberships[0]._id);
      const cancelledMiddle = await adminSvc.updateMembership(
        String(userMemberships[1]._id),
        { status: 'cancelled', notes: 'Clear slot 2' },
        { id: admin.id, email: admin.email }
      );
      assert.equal(cancelledMiddle.status, 'cancelled');

      // Extending slot 0 into slot 2's active window must fail with 409
      await assert.rejects(
        () =>
          adminSvc.updateMembership(
            targetId,
            { extendDays: 45 },
            { id: admin.id, email: admin.email }
          ),
        (err) => err.statusCode === 409
      );

      // Direct optimistic CAS race: stale updatedAt rejected
      const staleRepo = {
        ...membershipRepository,
        async updateByIdWithAudit(id, updates, auditEntry, opts) {
          if (opts?.expectedState) {
            await Membership.updateOne(
              { _id: id },
              { $set: { notes: 'Concurrent admin touched first' } }
            );
          }
          return membershipRepository.updateByIdWithAudit(
            id,
            updates,
            auditEntry,
            opts
          );
        },
      };
      const staleAdminSvc = createAdminService({ membershipRepo: staleRepo });
      await assert.rejects(
        () =>
          staleAdminSvc.updateMembership(
            String(userMemberships[2]._id),
            { extendDays: 5 },
            { id: admin.id, email: admin.email }
          ),
        (err) => err.statusCode === 409
      );
    });

    it('recovers from expired per-user membership lease after process crash', async () => {
      const plan = await seedPlan('monthly', 999, 30);
      const { user } = await registerCustomer('m0-lease@fitzone.in');
      const admin = await User.create({
        name: 'M0 Lease Admin',
        email: 'm0-lease-admin@fitzone.in',
        passwordHash: await bcrypt.hash('AdminPass123!', 10),
        role: 'admin',
        isActive: true,
      });

      // Simulate crashed worker that left an expired lease on User
      await User.updateOne(
        { _id: user.id },
        {
          $set: {
            membershipLockId: 'crashed-worker-lock',
            membershipLockExpiresAt: new Date(Date.now() - 10_000),
          },
        }
      );

      const adminSvc = createAdminService();
      const granted = await adminSvc.grantMembership(
        { userId: user.id, planId: String(plan._id), notes: 'After expired lease' },
        { id: admin.id, email: admin.email }
      );
      assert.ok(granted.membership.id);

      const userAfter = await User.findById(user.id)
        .select('+membershipLockId +membershipLockExpiresAt')
        .lean();
      assert.equal(userAfter.membershipLockId, null);
      assert.equal(userAfter.membershipLockExpiresAt, null);

      // Active unexpired lease rejects with 409 once maxWaitMs elapses
      await User.updateOne(
        { _id: user.id },
        {
          $set: {
            membershipLockId: 'active-other-worker',
            membershipLockExpiresAt: new Date(Date.now() + 30_000),
          },
        }
      );
      const shortWaitAdminSvc = createAdminService({
        membershipLeaseWaitMs: 60,
      });
      await assert.rejects(
        () =>
          shortWaitAdminSvc.grantMembership(
            { userId: user.id, planId: String(plan._id) },
            { id: admin.id, email: admin.email }
          ),
        (err) => err.statusCode === 409
      );
    });

    it('blocks checkout when plan is frozen for deletion and restores plan when payment reference wins race', async () => {
      const plan = await seedPlan('monthly', 999, 30);
      const { user, token } = await registerCustomer('m0-planrace@fitzone.in');
      const admin = await User.create({
        name: 'M0 Plan Admin',
        email: 'm0-plan-admin@fitzone.in',
        passwordHash: await bcrypt.hash('AdminPass123!', 10),
        role: 'admin',
        isActive: true,
      });
      const adminLogin = await httpJson('/api/auth/login', {
        method: 'POST',
        body: { email: admin.email, password: 'AdminPass123!' },
      });

      // Scenario 1: Checkout begins while deletePlan holds the freeze lock ->
      // paymentService sees inactive/locked plan AFTER reservation, cleans reservation, never calls Razorpay!
      let checkoutPromise;
      const slowCheckMembershipRepo = {
        ...membershipRepository,
        async existsByPlanId(pid) {
          // Trigger checkout mid-flight while Plan is frozen!
          checkoutPromise = createPaymentService({
            razorpayClientFactory: () => sharedMock.client,
            keyIdProvider: () => TEST_KEY_ID,
            keySecretProvider: () => TEST_KEY_SECRET,
            webhookSecretProvider: () => TEST_WEBHOOK_SECRET,
          }).createOrder({
            user,
            planId: String(plan._id),
            idempotencyKey: crypto.randomUUID(),
          });
          await checkoutPromise.catch(() => {});
          return membershipRepository.existsByPlanId(pid);
        },
      };

      const racyAdminSvc = createAdminService({
        membershipRepo: slowCheckMembershipRepo,
      });
      const deleted = await racyAdminSvc.deletePlan(String(plan._id));
      assert.equal(deleted.deletedPlanId, String(plan._id));

      await assert.rejects(
        () => checkoutPromise,
        (err) => err.statusCode === 404 || err.statusCode === 409
      );
      assert.equal(sharedMock.state.ordersCreateCalls, 0);
      assert.equal(await Payment.countDocuments({ planId: plan._id }), 0);

      // Scenario 2: Plan has a payment created right before freeze -> deletePlan rejects 409 & restores isActive: true
      const plan2 = await seedPlan('yearly', 8999, 365);
      const create2 = await httpJson('/api/payments/create-order', {
        method: 'POST',
        token,
        body: {
          planId: String(plan2._id),
          idempotencyKey: crypto.randomUUID(),
        },
      });
      assert.equal(create2.status, 201);

      const delRefRes = await httpJson(`/api/admin/plans/${plan2._id}`, {
        method: 'DELETE',
        token: adminLogin.data.token,
      });
      assert.equal(delRefRes.status, 409);

      const restoredPlan2 = await planRepository.findByIdIncludingInactive(
        String(plan2._id)
      );
      assert.equal(restoredPlan2.isActive, true);
    });

    it('runs explicit idempotent M0 index migration safely without dropping existing data', async () => {
      const plan = await seedPlan('monthly', 999, 30);
      const { user } = await registerCustomer('m0-idx@fitzone.in');
      await Membership.create({
        userId: user.id,
        planId: plan._id,
        paymentId: null,
        startDate: new Date(),
        endDate: new Date(Date.now() + 30 * 86400000),
        status: 'active',
        source: 'admin_grant',
      });

      const dryRunReport = await runM0IndexMigration({ dryRun: true });
      assert.equal(dryRunReport.dryRun, true);
      assert.equal(dryRunReport.indexActions.length, 0);

      const firstRun = await runM0IndexMigration({ dryRun: false });
      assert.ok(firstRun.indexActions.length >= 15);

      const secondRun = await runM0IndexMigration({ dryRun: false });
      for (const item of secondRun.indexActions) {
        assert.ok(['kept', 'ensured'].includes(item.action));
      }
    });

    it('isolates failing items, prevents duplicates across repeated/concurrent recoverUnlinkedPaidPayments runs, and prevents overlapping scheduler sweeps', async () => {
      const plan = await seedPlan('monthly', 999, 30);
      const user1 = (await registerCustomer('m0-rec-u1@fitzone.in')).user;
      const user2 = (await registerCustomer('m0-rec-u2@fitzone.in')).user;

      const createUnlinkedPaid = async (uid, suffix) =>
        Payment.create({
          schemaVersion: 2,
          userId: uid,
          planId: plan._id,
          receipt: `rcpt_rec_${suffix}_${Date.now()}`,
          idempotencyKey: crypto.randomUUID(),
          reservationStatus: 'created',
          razorpayOrderId: `order_rec_${suffix}_${Date.now()}`,
          razorpayPaymentId: `pay_rec_${suffix}_${Date.now()}`,
          amount: plan.price,
          amountPaise: plan.price * 100,
          currency: 'INR',
          planSnapshot: {
            name: plan.name,
            slug: plan.slug,
            durationMonths: plan.durationMonths,
            durationDays: plan.durationDays,
            price: plan.price,
          },
          status: 'paid',
          verifiedVia: 'webhook',
          paidAt: new Date(Date.now() - (suffix === 'bad' ? 5000 : 1000)),
          membershipId: null,
        });

      // 1. One failing item (deleted/missing user causes 404 inside lock) followed by one valid paid payment
      const missingUserId = new mongoose.Types.ObjectId();
      const badPayment = await createUnlinkedPaid(missingUserId, 'bad');
      const goodPayment = await createUnlinkedPaid(user1.id, 'good');

      const recoverySvc = createPaymentService({
        razorpayClientFactory: () => sharedMock.client,
        keyIdProvider: () => TEST_KEY_ID,
        keySecretProvider: () => TEST_KEY_SECRET,
        webhookSecretProvider: () => TEST_WEBHOOK_SECRET,
      });

      const batch1 = await recoverySvc.recoverUnlinkedPaidPayments();
      assert.equal(batch1.scanned, 2);
      assert.equal(batch1.failedCount, 1);
      assert.equal(batch1.failures[0].paymentId, String(badPayment._id));
      assert.equal(batch1.recoveredCount, 1);
      assert.equal(batch1.recovered[0].paymentId, String(goodPayment._id));

      // Bad payment stays paid (never downgraded), good payment now has 1 membership
      assert.equal(
        (await Payment.findById(badPayment._id).lean()).status,
        'paid'
      );
      assert.equal(await Membership.countDocuments({ userId: user1.id }), 1);

      // Remove unlinked bad payment before testing clean repeated & concurrent sweeps
      await Payment.deleteOne({ _id: badPayment._id });

      // 2. Repeated run scans 0 unlinked payments and creates 0 duplicates
      const batch2 = await recoverySvc.recoverUnlinkedPaidPayments();
      assert.equal(batch2.scanned, 0);
      assert.equal(batch2.recoveredCount, 0);
      assert.equal(batch2.failedCount, 0);
      assert.equal(await Membership.countDocuments({ userId: user1.id }), 1);

      // 3. Concurrent multi-instance recovery sweeps on same unlinked payment create exactly 1 membership
      const concurrentPay = await createUnlinkedPaid(user2.id, 'conc');
      const [sweepA, sweepB] = await Promise.all([
        recoverySvc.recoverUnlinkedPaidPayments(),
        recoverySvc.recoverUnlinkedPaidPayments(),
      ]);

      assert.equal(sweepA.failedCount, 0);
      assert.equal(sweepB.failedCount, 0);
      assert.equal(sweepA.recoveredCount + sweepB.recoveredCount, 1);
      assert.equal(await Membership.countDocuments({ userId: user2.id }), 1);
      const linkedConcurrent = await Payment.findById(concurrentPay._id).lean();
      assert.ok(linkedConcurrent.membershipId);

      // 4. Scheduler overlap guard & graceful shutdown wait
      let releaseSweep;
      let sweepExecutions = 0;
      const slowScheduler = createPaymentRecoveryScheduler({
        recoverFn: () =>
          new Promise((resolve) => {
            sweepExecutions += 1;
            releaseSweep = () =>
              resolve({
                scanned: 1,
                recoveredCount: 1,
                skippedCount: 0,
                failedCount: 0,
                recovered: [],
                failures: [],
              });
          }),
        intervalMs: 60000,
        logger: { info() {}, error() {} },
      });

      const firstSweepPromise = slowScheduler.runSweep('startup');
      assert.equal(slowScheduler.isRunning(), true);
      const overlapped = await slowScheduler.runSweep('interval');
      assert.deepEqual(overlapped, { skipped: true, reason: 'overlap' });
      assert.equal(sweepExecutions, 1);

      let stopResolved = false;
      const stopPromise = slowScheduler.stop().then(() => {
        stopResolved = true;
      });
      await Promise.resolve();
      assert.equal(stopResolved, false);

      releaseSweep();
      const firstResult = await firstSweepPromise;
      await stopPromise;
      assert.equal(stopResolved, true);
      assert.equal(firstResult.recoveredCount, 1);
      assert.deepEqual(await slowScheduler.runSweep('after-stop'), {
        skipped: true,
        reason: 'stopped',
      });
    });
  }
);
