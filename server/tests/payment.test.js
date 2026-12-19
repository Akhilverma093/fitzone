import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import express from 'express';
import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config({ path: new URL('../.env', import.meta.url) });

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'fitzone-test-jwt-secret-32-chars-min';
process.env.CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';

const TEST_KEY_ID = 'rzp_test_fitzone_qa';
const TEST_KEY_SECRET = 'fitzone_test_razorpay_secret_123';
const TEST_WEBHOOK_SECRET = 'fitzone_test_webhook_secret_456';

const hasMongoUri = Boolean(process.env.MONGODB_URI);

const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { seedPlans } = await import('../src/seeds/seedDatabase.js');
const { runPhase7IndexMigration } = await import(
  '../src/seeds/migratePhase7Indexes.js'
);
const { userRepository } = await import('../src/repositories/userRepository.js');
const { membershipRepository } = await import(
  '../src/repositories/membershipRepository.js'
);
const { paymentRepository } = await import(
  '../src/repositories/paymentRepository.js'
);
const { webhookEventRepository } = await import(
  '../src/repositories/webhookEventRepository.js'
);
const { createPaymentService } = await import(
  '../src/services/paymentService.js'
);
const { createPaymentController } = await import(
  '../src/controllers/paymentController.js'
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
const { Plan } = await import('../src/models/Plan.js');
const { Payment } = await import('../src/models/Payment.js');
const { Membership } = await import('../src/models/Membership.js');

const TEST_EMAILS = ['phase7-user-a@fitzone.in', 'phase7-user-b@fitzone.in'];

function signCheckout(orderId, paymentId, secret = TEST_KEY_SECRET) {
  return crypto
    .createHmac('sha256', secret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
}

function signWebhook(rawBodyString, secret = TEST_WEBHOOK_SECRET) {
  return crypto
    .createHmac('sha256', secret)
    .update(rawBodyString)
    .digest('hex');
}

function createMockRazorpayState() {
  let orderCounter = 0;
  const state = {
    ordersCreateCalls: 0,
    ordersAllCalls: 0,
    ordersFetchCalls: 0,
    ordersFetchPaymentsCalls: 0,
    paymentsFetchCalls: 0,
    ordersById: new Map(),
    paymentsById: new Map(),
    paymentsByOrderId: new Map(),
    onOrdersCreate: null,
    onOrdersAll: null,
    onPaymentsFetch: null,
    onOrdersFetch: null,
    onOrdersFetchPayments: null,
  };

  const client = {
    orders: {
      async create(params) {
        state.ordersCreateCalls += 1;
        if (state.onOrdersCreate) {
          return state.onOrdersCreate(params, state);
        }
        orderCounter += 1;
        const order = {
          id: `order_mock_${Date.now()}_${orderCounter}`,
          amount: params.amount,
          currency: params.currency || 'INR',
          receipt: params.receipt,
          status: 'created',
        };
        state.ordersById.set(order.id, order);
        return order;
      },
      async all(params) {
        state.ordersAllCalls += 1;
        if (state.onOrdersAll) {
          return state.onOrdersAll(params, state);
        }
        const items = [...state.ordersById.values()].filter(
          (o) => !params?.receipt || o.receipt === params.receipt
        );
        return { items };
      },
      async fetch(orderId) {
        state.ordersFetchCalls += 1;
        if (state.onOrdersFetch) {
          return state.onOrdersFetch(orderId, state);
        }
        return state.ordersById.get(orderId) || null;
      },
      async fetchPayments(orderId) {
        state.ordersFetchPaymentsCalls += 1;
        if (state.onOrdersFetchPayments) {
          return state.onOrdersFetchPayments(orderId, state);
        }
        return { items: state.paymentsByOrderId.get(orderId) || [] };
      },
    },
    payments: {
      async fetch(paymentId) {
        state.paymentsFetchCalls += 1;
        if (state.onPaymentsFetch) {
          return state.onPaymentsFetch(paymentId, state);
        }
        return state.paymentsById.get(paymentId) || null;
      },
    },
  };

  return { state, client };
}

function buildTestHarness({
  mockClient,
  requestTimeoutMs = 5000,
  leaseMs = 45000,
  heartbeatMs = 15000,
  nowProvider = () => new Date(),
  enableInFlightSingleFlight = true,
}) {
  const service = createPaymentService({
    razorpayClientFactory: () => mockClient,
    keyIdProvider: () => TEST_KEY_ID,
    keySecretProvider: () => TEST_KEY_SECRET,
    webhookSecretProvider: () => TEST_WEBHOOK_SECRET,
    requestTimeoutMs,
    leaseMs,
    heartbeatMs,
    nowProvider,
    enableInFlightSingleFlight,
  });
  const controller = createPaymentController(service);

  const testApp = express();
  testApp.post(
    '/api/payments/webhook',
    express.raw({ type: 'application/json', limit: '64kb' }),
    controller.handleWebhook
  );
  testApp.use(express.json({ limit: '16kb' }));
  testApp.use('/api/auth', authRoutes);
  testApp.post(
    '/api/payments/create-order',
    protect,
    validateBody(createOrderSchema),
    controller.createOrder
  );
  testApp.post(
    '/api/payments/verify',
    protect,
    validateBody(verifyPaymentSchema),
    controller.verifyPayment
  );
  testApp.post(
    '/api/payments/report-failure',
    protect,
    validateBody(reportFailureSchema),
    controller.reportFailure
  );
  testApp.get(
    '/api/payments/my-history',
    protect,
    validateQuery(paymentHistoryQuerySchema),
    controller.getMyHistory
  );
  testApp.use(notFoundHandler);
  testApp.use(errorHandler);

  return { testApp, service };
}

async function httpJson(baseUrl, path, { method = 'GET', body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  return { status: res.status, headers: res.headers, data };
}

async function httpWebhook(
  baseUrl,
  payloadObj,
  { eventId = `evt_${crypto.randomUUID()}`, signature } = {}
) {
  const rawBody = JSON.stringify(payloadObj);
  const headers = {
    'Content-Type': 'application/json',
    'x-razorpay-signature': signature ?? signWebhook(rawBody),
  };
  if (eventId !== null) {
    headers['x-razorpay-event-id'] = eventId;
  }
  const res = await fetch(`${baseUrl}/api/payments/webhook`, {
    method: 'POST',
    headers,
    body: rawBody,
  });
  const data = await res.json();
  return { status: res.status, data };
}

describe('Phase 7 Payment Schema Compatibility & Validation', () => {
  it('requires Phase 7 fields on new Payments and prevents schemaVersion bypass', async () => {
    const userId = new mongoose.Types.ObjectId();
    const planId = new mongoose.Types.ObjectId();

    const missingFieldsPayment = new Payment({
      userId,
      planId,
      amount: 999,
      razorpayOrderId: 'order_new_missing',
    });

    await assert.rejects(() => missingFieldsPayment.validate(), (err) => {
      assert.ok(err.errors.receipt);
      assert.ok(err.errors.idempotencyKey);
      assert.ok(err.errors.amountPaise);
      assert.ok(err.errors.planSnapshot);
      return true;
    });

    const bypassAttempt = new Payment({
      schemaVersion: 1,
      userId,
      planId,
      amount: 999,
      razorpayOrderId: 'order_bypass_attempt',
    });

    await assert.rejects(() => bypassAttempt.validate(), (err) => {
      assert.ok(err.errors.schemaVersion);
      assert.ok(err.errors.receipt);
      return true;
    });
  });
});

describe(
  'Phase 7 Razorpay Integration, Crash Recovery & Index Migration',
  { skip: !hasMongoUri ? 'MONGODB_URI not set in server/.env' : false },
  () => {
    let seededPlans = [];
    let mockState;
    let mockClient;
    let server;
    let baseUrl;
    const trackedOrderIds = [];
    const trackedEventIds = [];

    before(async () => {
      await connectDB(process.env.MONGODB_URI);
      await seedPlans();
      seededPlans = await Plan.find({ isActive: true })
        .sort({ durationMonths: 1 })
        .lean();

      const mock = createMockRazorpayState();
      mockState = mock.state;
      mockClient = mock.client;

      const { testApp } = buildTestHarness({ mockClient });
      await new Promise((resolve) => {
        server = testApp.listen(0, () => {
          baseUrl = `http://127.0.0.1:${server.address().port}`;
          resolve();
        });
      });
    });

    async function cleanup() {
      const existingUsers = await Promise.all(
        TEST_EMAILS.map((email) => userRepository.findByEmail(email))
      );
      const userIds = existingUsers.filter(Boolean).map((u) => u.id);
      await membershipRepository.deleteByUserIds(userIds);
      await paymentRepository.deleteByUserIds(userIds);
      await userRepository.deleteByEmails(TEST_EMAILS);
      if (trackedOrderIds.length) {
        await webhookEventRepository.deleteByOrderIds(trackedOrderIds);
        trackedOrderIds.length = 0;
      }
      if (trackedEventIds.length) {
        await webhookEventRepository.deleteByEventIds(trackedEventIds);
        trackedEventIds.length = 0;
      }
      mockState.ordersCreateCalls = 0;
      mockState.ordersAllCalls = 0;
      mockState.ordersFetchCalls = 0;
      mockState.ordersFetchPaymentsCalls = 0;
      mockState.paymentsFetchCalls = 0;
      mockState.ordersById.clear();
      mockState.paymentsById.clear();
      mockState.paymentsByOrderId.clear();
      mockState.onOrdersCreate = null;
      mockState.onOrdersAll = null;
      mockState.onPaymentsFetch = null;
      mockState.onOrdersFetch = null;
      mockState.onOrdersFetchPayments = null;
    }

    after(async () => {
      await cleanup();
      if (server) {
        await new Promise((resolve) => server.close(resolve));
      }
      await disconnectDB();
    });

    beforeEach(async () => {
      await cleanup();
    });

    async function register(email, name = 'Phase 7 Tester') {
      const res = await httpJson(baseUrl, '/api/auth/register', {
        method: 'POST',
        body: {
          name,
          email,
          phone: '+91 98450 22222',
          password: 'Password123',
        },
      });
      assert.equal(res.status, 201);
      return res.data;
    }

    it('preserves and updates historical Payment records lacking Phase 7 fields', async () => {
      const { user, token } = await register('phase7-user-a@fitzone.in');
      const monthly = seededPlans.find((p) => p.slug === 'monthly');
      const legacyOrderId = `order_legacy_${Date.now()}`;
      trackedOrderIds.push(legacyOrderId);

      // Insert raw historical Payment document without schemaVersion, receipt, idempotencyKey, amountPaise, planSnapshot
      const insertRes = await Payment.collection.insertOne({
        userId: new mongoose.Types.ObjectId(user.id),
        planId: monthly._id,
        membershipId: null,
        razorpayOrderId: legacyOrderId,
        amount: monthly.price,
        currency: 'INR',
        status: 'pending',
        verifiedVia: null,
        paymentMethod: '',
        failureReason: '',
        paidAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      // 1. Load and save historical doc via Mongoose
      const loaded = await Payment.findById(insertRes.insertedId);
      assert.equal(loaded.schemaVersion, 1);
      loaded.clientFailureNote = 'Saved legacy record note';
      await loaded.save();

      // 2. Update historical doc via findOneAndUpdate with runValidators
      const updated = await Payment.findOneAndUpdate(
        { _id: insertRes.insertedId },
        { $set: { failureReason: 'Gateway retry' } },
        { runValidators: true, returnDocument: 'after' }
      ).lean();
      assert.equal(updated.failureReason, 'Gateway retry');
      assert.equal(updated.receipt, undefined);

      // 3. Verify historical pending payment can still settle cleanly via /verify
      const payId = `pay_legacy_${Date.now()}`;
      mockState.ordersById.set(legacyOrderId, {
        id: legacyOrderId,
        amount: monthly.price * 100,
        currency: 'INR',
        status: 'paid',
      });
      mockState.paymentsById.set(payId, {
        id: payId,
        order_id: legacyOrderId,
        amount: monthly.price * 100,
        currency: 'INR',
        status: 'captured',
        method: 'upi',
      });

      const verifyRes = await httpJson(baseUrl, '/api/payments/verify', {
        method: 'POST',
        token,
        body: {
          razorpay_order_id: legacyOrderId,
          razorpay_payment_id: payId,
          razorpay_signature: signCheckout(legacyOrderId, payId),
        },
      });
      assert.equal(verifyRes.status, 200);
      assert.equal(verifyRes.data.activated, true);
    });

    it('enforces mandatory UUID idempotencyKey, authoritative DB pricing, and pending order reuse', async () => {
      const { token } = await register('phase7-user-a@fitzone.in');
      const monthly = seededPlans.find((p) => p.slug === 'monthly');
      const yearly = seededPlans.find((p) => p.slug === 'yearly');

      // Missing idempotencyKey -> 400
      const missingKey = await httpJson(baseUrl, '/api/payments/create-order', {
        method: 'POST',
        token,
        body: { planId: String(monthly._id) },
      });
      assert.equal(missingKey.status, 400);

      // Client-submitted amount rejected by strict schema -> 400
      const key1 = crypto.randomUUID();
      const extraField = await httpJson(baseUrl, '/api/payments/create-order', {
        method: 'POST',
        token,
        body: { planId: String(monthly._id), idempotencyKey: key1, amount: 1 },
      });
      assert.equal(extraField.status, 400);

      // Valid order creation -> 201
      const create1 = await httpJson(baseUrl, '/api/payments/create-order', {
        method: 'POST',
        token,
        body: { planId: String(monthly._id), idempotencyKey: key1 },
      });
      assert.equal(create1.status, 201);
      assert.equal(create1.data.reused, false);
      assert.equal(create1.data.order.amount, monthly.price * 100);
      assert.equal(create1.data.order.keyId, TEST_KEY_ID);
      assert.equal(mockState.ordersCreateCalls, 1);

      // Retry with same idempotencyKey -> 200 reused, no extra Razorpay order
      const create2 = await httpJson(baseUrl, '/api/payments/create-order', {
        method: 'POST',
        token,
        body: { planId: String(monthly._id), idempotencyKey: key1 },
      });
      assert.equal(create2.status, 200);
      assert.equal(create2.data.reused, true);
      assert.equal(create2.data.order.orderId, create1.data.order.orderId);
      assert.equal(mockState.ordersCreateCalls, 1);

      // Reusing same key for a different plan -> 409
      const mismatchPlan = await httpJson(
        baseUrl,
        '/api/payments/create-order',
        {
          method: 'POST',
          token,
          body: { planId: String(yearly._id), idempotencyKey: key1 },
        }
      );
      assert.equal(mismatchPlan.status, 409);
    });

    it('keeps authorised-but-uncaptured payments and unpaid orders pending with zero activation', async () => {
      const { user, token } = await register('phase7-user-a@fitzone.in');
      const monthly = seededPlans.find((p) => p.slug === 'monthly');
      const key = crypto.randomUUID();

      const createRes = await httpJson(baseUrl, '/api/payments/create-order', {
        method: 'POST',
        token,
        body: { planId: String(monthly._id), idempotencyKey: key },
      });
      const orderId = createRes.data.order.orderId;

      // Case 1: Payment is only 'authorized' (not 'captured')
      const authPayId = `pay_auth_${Date.now()}`;
      mockState.ordersById.set(orderId, {
        id: orderId,
        amount: monthly.price * 100,
        currency: 'INR',
        status: 'attempted',
      });
      mockState.paymentsById.set(authPayId, {
        id: authPayId,
        order_id: orderId,
        amount: monthly.price * 100,
        currency: 'INR',
        status: 'authorized',
        method: 'card',
      });

      const authVerify = await httpJson(baseUrl, '/api/payments/verify', {
        method: 'POST',
        token,
        body: {
          razorpay_order_id: orderId,
          razorpay_payment_id: authPayId,
          razorpay_signature: signCheckout(orderId, authPayId),
        },
      });
      assert.equal(authVerify.status, 202);
      assert.equal(authVerify.data.activated, false);
      assert.equal(await Membership.countDocuments({ userId: user.id }), 0);

      // Case 2: Payment says captured but Order status is not 'paid'
      mockState.paymentsById.set(authPayId, {
        id: authPayId,
        order_id: orderId,
        amount: monthly.price * 100,
        currency: 'INR',
        status: 'captured',
        method: 'card',
      });
      const unpaidOrderVerify = await httpJson(baseUrl, '/api/payments/verify', {
        method: 'POST',
        token,
        body: {
          razorpay_order_id: orderId,
          razorpay_payment_id: authPayId,
          razorpay_signature: signCheckout(orderId, authPayId),
        },
      });
      assert.equal(unpaidOrderVerify.status, 202);
      assert.equal(unpaidOrderVerify.data.activated, false);
      assert.equal(await Membership.countDocuments({ userId: user.id }), 0);

      // Case 3: Now Order is 'paid' -> activates cleanly
      mockState.ordersById.set(orderId, {
        id: orderId,
        amount: monthly.price * 100,
        currency: 'INR',
        status: 'paid',
      });
      const capturedVerify = await httpJson(baseUrl, '/api/payments/verify', {
        method: 'POST',
        token,
        body: {
          razorpay_order_id: orderId,
          razorpay_payment_id: authPayId,
          razorpay_signature: signCheckout(orderId, authPayId),
        },
      });
      assert.equal(capturedVerify.status, 200);
      assert.equal(capturedVerify.data.activated, true);
      assert.equal(await Membership.countDocuments({ userId: user.id }), 1);
    });

    it('rejects tampered signatures, amount/currency mismatches, cross-user access, and duplicate /verify replays', async () => {
      const userA = await register('phase7-user-a@fitzone.in', 'User A');
      const userB = await register('phase7-user-b@fitzone.in', 'User B');
      const monthly = seededPlans.find((p) => p.slug === 'monthly');

      const createRes = await httpJson(baseUrl, '/api/payments/create-order', {
        method: 'POST',
        token: userA.token,
        body: {
          planId: String(monthly._id),
          idempotencyKey: crypto.randomUUID(),
        },
      });
      const orderId = createRes.data.order.orderId;
      const payId = `pay_sec_${Date.now()}`;

      // Cross-user /verify attempt -> 404
      const crossUserVerify = await httpJson(baseUrl, '/api/payments/verify', {
        method: 'POST',
        token: userB.token,
        body: {
          razorpay_order_id: orderId,
          razorpay_payment_id: payId,
          razorpay_signature: signCheckout(orderId, payId),
        },
      });
      assert.equal(crossUserVerify.status, 404);

      // Tampered HMAC signature -> 400
      const badSig = await httpJson(baseUrl, '/api/payments/verify', {
        method: 'POST',
        token: userA.token,
        body: {
          razorpay_order_id: orderId,
          razorpay_payment_id: payId,
          razorpay_signature: 'deadbeef'.repeat(8),
        },
      });
      assert.equal(badSig.status, 400);

      // Amount mismatch on Razorpay fetch -> 400
      mockState.ordersById.set(orderId, {
        id: orderId,
        amount: monthly.price * 100,
        currency: 'INR',
        status: 'paid',
      });
      mockState.paymentsById.set(payId, {
        id: payId,
        order_id: orderId,
        amount: 100, // tampered!
        currency: 'INR',
        status: 'captured',
      });
      const amountMismatch = await httpJson(baseUrl, '/api/payments/verify', {
        method: 'POST',
        token: userA.token,
        body: {
          razorpay_order_id: orderId,
          razorpay_payment_id: payId,
          razorpay_signature: signCheckout(orderId, payId),
        },
      });
      assert.equal(amountMismatch.status, 400);
      assert.equal(await Membership.countDocuments({ userId: userA.user.id }), 0);

      // Currency mismatch -> 400
      mockState.paymentsById.set(payId, {
        id: payId,
        order_id: orderId,
        amount: monthly.price * 100,
        currency: 'USD',
        status: 'captured',
      });
      const currencyMismatch = await httpJson(baseUrl, '/api/payments/verify', {
        method: 'POST',
        token: userA.token,
        body: {
          razorpay_order_id: orderId,
          razorpay_payment_id: payId,
          razorpay_signature: signCheckout(orderId, payId),
        },
      });
      assert.equal(currencyMismatch.status, 400);

      // Valid verify + duplicate replay
      mockState.paymentsById.set(payId, {
        id: payId,
        order_id: orderId,
        amount: monthly.price * 100,
        currency: 'INR',
        status: 'captured',
        method: 'netbanking',
      });
      const verify1 = await httpJson(baseUrl, '/api/payments/verify', {
        method: 'POST',
        token: userA.token,
        body: {
          razorpay_order_id: orderId,
          razorpay_payment_id: payId,
          razorpay_signature: signCheckout(orderId, payId),
        },
      });
      assert.equal(verify1.status, 200);
      assert.equal(verify1.data.alreadyProcessed, false);

      const verify2 = await httpJson(baseUrl, '/api/payments/verify', {
        method: 'POST',
        token: userA.token,
        body: {
          razorpay_order_id: orderId,
          razorpay_payment_id: payId,
          razorpay_signature: signCheckout(orderId, payId),
        },
      });
      assert.equal(verify2.status, 200);
      assert.equal(verify2.data.alreadyProcessed, true);
      assert.equal(await Membership.countDocuments({ userId: userA.user.id }), 1);

      // User B payment history isolation
      const userBHistory = await httpJson(baseUrl, '/api/payments/my-history', {
        token: userB.token,
      });
      assert.equal(userBHistory.status, 200);
      assert.equal(userBHistory.data.payments.length, 0);
    });

    it('handles webhook deduplication, missing event ID, order.paid, late capture after failure, and out-of-order failure safely', async () => {
      const { user, token } = await register('phase7-user-a@fitzone.in');
      const monthly = seededPlans.find((p) => p.slug === 'monthly');
      const halfYearly = seededPlans.find((p) => p.slug === 'half-yearly');

      // Order 1: test report-failure (non-authoritative), payment.failed -> late payment.captured -> duplicate eventId -> out-of-order payment.failed
      const o1 = await httpJson(baseUrl, '/api/payments/create-order', {
        method: 'POST',
        token,
        body: {
          planId: String(monthly._id),
          idempotencyKey: crypto.randomUUID(),
        },
      });
      const order1Id = o1.data.order.orderId;
      trackedOrderIds.push(order1Id);

      // Client failure report leaves Payment.status as pending
      const reportRes = await httpJson(baseUrl, '/api/payments/report-failure', {
        method: 'POST',
        token,
        body: {
          razorpay_order_id: order1Id,
          code: 'BAD_REQUEST_ERROR',
          reason: 'UPI declined',
        },
      });
      assert.equal(reportRes.status, 200);
      assert.equal(reportRes.data.payment.status, 'pending');

      // Missing x-razorpay-event-id -> 400
      const missingEvt = await httpWebhook(
        baseUrl,
        { event: 'payment.failed', payload: { payment: { entity: { order_id: order1Id } } } },
        { eventId: null }
      );
      assert.equal(missingEvt.status, 400);

      // Authoritative payment.failed webhook marks pending -> failed
      const failEvtId = `evt_fail_${Date.now()}`;
      trackedEventIds.push(failEvtId);
      const failWebhook = await httpWebhook(
        baseUrl,
        {
          event: 'payment.failed',
          payload: {
            payment: {
              entity: {
                id: `pay_fail_${Date.now()}`,
                order_id: order1Id,
                error_description: 'Bank timeout',
              },
            },
          },
        },
        { eventId: failEvtId }
      );
      assert.equal(failWebhook.status, 200);
      const afterFail = await paymentRepository.findByOrderId(order1Id);
      assert.equal(afterFail.status, 'failed');

      // Late payment.captured webhook recovers failed -> paid and activates once
      const latePayId = `pay_late_${Date.now()}`;
      const capEvtId = `evt_cap_${Date.now()}`;
      trackedEventIds.push(capEvtId);
      mockState.ordersById.set(order1Id, {
        id: order1Id,
        amount: monthly.price * 100,
        currency: 'INR',
        status: 'paid',
      });

      const lateCapturePayload = {
        event: 'payment.captured',
        payload: {
          payment: {
            entity: {
              id: latePayId,
              order_id: order1Id,
              amount: monthly.price * 100,
              currency: 'INR',
              status: 'captured',
              method: 'upi',
            },
          },
        },
      };

      const lateCaptureRes = await httpWebhook(baseUrl, lateCapturePayload, {
        eventId: capEvtId,
      });
      assert.equal(lateCaptureRes.status, 200);
      assert.equal(lateCaptureRes.data.activated, true);
      assert.equal(await Membership.countDocuments({ userId: user.id }), 1);

      // Duplicate webhook event ID -> deduplicated
      const dupWebhook = await httpWebhook(baseUrl, lateCapturePayload, {
        eventId: capEvtId,
      });
      assert.equal(dupWebhook.status, 200);
      assert.equal(dupWebhook.data.duplicate, true);
      assert.equal(await Membership.countDocuments({ userId: user.id }), 1);

      // Out-of-order payment.failed after paid must NOT downgrade paid
      const lateFailEvtId = `evt_late_fail_${Date.now()}`;
      trackedEventIds.push(lateFailEvtId);
      const outOfOrderFail = await httpWebhook(
        baseUrl,
        {
          event: 'payment.failed',
          payload: {
            payment: {
              entity: {
                id: latePayId,
                order_id: order1Id,
                error_description: 'Delayed failure event',
              },
            },
          },
        },
        { eventId: lateFailEvtId }
      );
      assert.equal(outOfOrderFail.status, 200);
      const stillPaid = await paymentRepository.findByOrderId(order1Id);
      assert.equal(stillPaid.status, 'paid');

      // Order 2: test order.paid webhook reconciliation using orders.fetchPayments
      const o2 = await httpJson(baseUrl, '/api/payments/create-order', {
        method: 'POST',
        token,
        body: {
          planId: String(halfYearly._id),
          idempotencyKey: crypto.randomUUID(),
        },
      });
      const order2Id = o2.data.order.orderId;
      const pay2Id = `pay_ordpaid_${Date.now()}`;
      const ordPaidEvtId = `evt_ordpaid_${Date.now()}`;
      trackedOrderIds.push(order2Id);
      trackedEventIds.push(ordPaidEvtId);

      mockState.paymentsByOrderId.set(order2Id, [
        {
          id: pay2Id,
          order_id: order2Id,
          amount: halfYearly.price * 100,
          currency: 'INR',
          status: 'captured',
          method: 'card',
        },
      ]);

      const orderPaidRes = await httpWebhook(
        baseUrl,
        {
          event: 'order.paid',
          payload: {
            order: {
              entity: {
                id: order2Id,
                amount: halfYearly.price * 100,
                currency: 'INR',
                status: 'paid',
              },
            },
          },
        },
        { eventId: ordPaidEvtId }
      );
      assert.equal(orderPaidRes.status, 200);
      assert.equal(orderPaidRes.data.activated, true);
      assert.equal(mockState.ordersFetchPaymentsCalls, 1);
      assert.equal(await Membership.countDocuments({ userId: user.id }), 2);
    });

    it('handles concurrent Checkout /verify and payment.captured webhook with exactly one activation', async () => {
      const { user, token } = await register('phase7-user-a@fitzone.in');
      const monthly = seededPlans.find((p) => p.slug === 'monthly');

      const o1 = await httpJson(baseUrl, '/api/payments/create-order', {
        method: 'POST',
        token,
        body: {
          planId: String(monthly._id),
          idempotencyKey: crypto.randomUUID(),
        },
      });
      const orderId = o1.data.order.orderId;
      const payId = `pay_race_${Date.now()}`;
      const evtId = `evt_race_${Date.now()}`;
      trackedOrderIds.push(orderId);
      trackedEventIds.push(evtId);

      mockState.ordersById.set(orderId, {
        id: orderId,
        amount: monthly.price * 100,
        currency: 'INR',
        status: 'paid',
      });
      mockState.paymentsById.set(payId, {
        id: payId,
        order_id: orderId,
        amount: monthly.price * 100,
        currency: 'INR',
        status: 'captured',
        method: 'upi',
      });

      const [verifyRes, webhookRes] = await Promise.all([
        httpJson(baseUrl, '/api/payments/verify', {
          method: 'POST',
          token,
          body: {
            razorpay_order_id: orderId,
            razorpay_payment_id: payId,
            razorpay_signature: signCheckout(orderId, payId),
          },
        }),
        httpWebhook(
          baseUrl,
          {
            event: 'payment.captured',
            payload: {
              payment: {
                entity: {
                  id: payId,
                  order_id: orderId,
                  amount: monthly.price * 100,
                  currency: 'INR',
                  status: 'captured',
                  method: 'upi',
                },
              },
            },
          },
          { eventId: evtId }
        ),
      ]);

      assert.equal(verifyRes.status, 200);
      assert.equal(webhookRes.status, 200);
      assert.equal(await Membership.countDocuments({ userId: user.id }), 1);

      const historyRes = await httpJson(baseUrl, '/api/payments/my-history', {
        token,
      });
      assert.equal(historyRes.status, 200);
      assert.equal(historyRes.data.payments.length, 1);
      assert.equal(historyRes.data.payments[0].status, 'paid');
      assert.equal(historyRes.data.payments[0].razorpaySignature, undefined);
    });

    it('recovers from crash after Razorpay orders.create() via receipt and handles multi-instance concurrency and uncertain outcomes', async () => {
      const { user } = await register('phase7-user-a@fitzone.in');
      const monthly = seededPlans.find((p) => p.slug === 'monthly');
      const planId = String(monthly._id);

      // Simulate two independent backend instances (single-flight disabled)
      const mock = createMockRazorpayState();
      let currentNow = new Date('2026-12-19T12:00:00.000Z');
      const instanceA = createPaymentService({
        razorpayClientFactory: () => mock.client,
        keyIdProvider: () => TEST_KEY_ID,
        keySecretProvider: () => TEST_KEY_SECRET,
        webhookSecretProvider: () => TEST_WEBHOOK_SECRET,
        leaseMs: 30000,
        heartbeatMs: 10000,
        nowProvider: () => currentNow,
        enableInFlightSingleFlight: false,
      });
      const instanceB = createPaymentService({
        razorpayClientFactory: () => mock.client,
        keyIdProvider: () => TEST_KEY_ID,
        keySecretProvider: () => TEST_KEY_SECRET,
        webhookSecretProvider: () => TEST_WEBHOOK_SECRET,
        leaseMs: 30000,
        heartbeatMs: 10000,
        nowProvider: () => currentNow,
        enableInFlightSingleFlight: false,
      });

      // Scenario A: Simulate crash leaving stale 'creating' reservation after Razorpay created the order
      const crashKey = crypto.randomUUID();
      const crashReceipt = `rcpt_${crypto.randomUUID().replace(/-/g, '').slice(0, 32)}`;
      const crashOrderId = `order_crashed_${Date.now()}`;
      mock.state.ordersById.set(crashOrderId, {
        id: crashOrderId,
        amount: monthly.price * 100,
        currency: 'INR',
        receipt: crashReceipt,
        status: 'created',
      });

      await paymentRepository.createReservation({
        userId: user.id,
        planId: monthly._id,
        receipt: crashReceipt,
        idempotencyKey: crashKey,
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
        reservationStartedAt: new Date(currentNow.getTime() - 60000),
        leaseExpiresAt: new Date(currentNow.getTime() - 10000),
        reservationLockId: 'crashed-process-lock',
      });

      // Concurrent stale recovery from Instance A and Instance B
      mock.state.onOrdersAll = async (params) => {
        await new Promise((r) => setTimeout(r, 40));
        const items = [...mock.state.ordersById.values()].filter(
          (o) => o.receipt === params.receipt
        );
        return { items };
      };

      const [recA, recB] = await Promise.allSettled([
        instanceA.createOrder({ user, planId, idempotencyKey: crashKey }),
        instanceB.createOrder({ user, planId, idempotencyKey: crashKey }),
      ]);

      const fulfilled = [recA, recB].filter((r) => r.status === 'fulfilled');
      const rejected = [recA, recB].filter((r) => r.status === 'rejected');
      assert.equal(fulfilled.length >= 1, true);
      assert.equal(fulfilled[0].value.order.orderId, crashOrderId);
      assert.equal(mock.state.ordersCreateCalls, 0);
      assert.equal(mock.state.ordersAllCalls, 1);
      if (rejected.length === 1) {
        assert.equal(rejected[0].reason.statusCode, 503);
      }

      // Scenario B: Uncertain Razorpay outcome -> marks reconciliation_required, never creates second order
      const uncertainKey = crypto.randomUUID();
      mock.state.ordersAllCalls = 0;
      mock.state.ordersCreateCalls = 0;
      mock.state.onOrdersCreate = async () => {
        throw new Error('ECONNRESET during orders.create');
      };
      mock.state.onOrdersAll = async () => ({ items: [] });

      await assert.rejects(
        () =>
          instanceA.createOrder({
            user,
            planId,
            idempotencyKey: uncertainKey,
          }),
        (err) => {
          assert.equal(err.statusCode, 503);
          assert.equal(err.code, 'ORDER_RECONCILIATION_REQUIRED');
          return true;
        }
      );

      const storedUncertain =
        await paymentRepository.findByUserIdAndIdempotencyKey(
          user.id,
          uncertainKey
        );
      assert.ok(storedUncertain);
      assert.equal(storedUncertain.reservationStatus, 'reconciliation_required');

      // Retrying with same uncertainKey must never call orders.create() again
      await assert.rejects(
        () =>
          instanceB.createOrder({
            user,
            planId,
            idempotencyKey: uncertainKey,
          }),
        (err) => {
          assert.equal(err.statusCode, 503);
          assert.equal(err.code, 'ORDER_RECONCILIATION_REQUIRED');
          return true;
        }
      );
      assert.equal(mock.state.ordersCreateCalls, 1);
    });

    it('renews reservation lease via heartbeat for slow orders.create(), blocks premature recovery, and promotes on ownership change', async () => {
      const { user } = await register('phase7-user-a@fitzone.in');
      const monthly = seededPlans.find((p) => p.slug === 'monthly');
      const planId = String(monthly._id);

      // Slow orders.create() (240ms) outlasting initial short lease (120ms) kept alive by heartbeat (35ms)
      const slowMock = createMockRazorpayState();
      slowMock.state.onOrdersCreate = async (params) => {
        await new Promise((r) => setTimeout(r, 240));
        return {
          id: `order_slow_${Date.now()}`,
          amount: params.amount,
          currency: 'INR',
          receipt: params.receipt,
          status: 'created',
        };
      };

      const slowService = createPaymentService({
        razorpayClientFactory: () => slowMock.client,
        keyIdProvider: () => TEST_KEY_ID,
        keySecretProvider: () => TEST_KEY_SECRET,
        webhookSecretProvider: () => TEST_WEBHOOK_SECRET,
        requestTimeoutMs: 2000,
        leaseMs: 120,
        heartbeatMs: 35,
        enableInFlightSingleFlight: false,
      });

      const slowKey = crypto.randomUUID();
      const slowOrderPromise = slowService.createOrder({
        user,
        planId,
        idempotencyKey: slowKey,
      });

      // Wait 140ms (past initial 120ms lease) while heartbeat has renewed lease; concurrent recovery must NOT steal lease
      await new Promise((r) => setTimeout(r, 140));
      await assert.rejects(
        () =>
          slowService.createOrder({
            user,
            planId,
            idempotencyKey: slowKey,
          }),
        (err) => {
          assert.equal(err.statusCode, 503);
          assert.equal(err.code, 'ORDER_CREATION_IN_PROGRESS');
          return true;
        }
      );
      assert.equal(slowMock.state.ordersAllCalls, 0);

      const slowCreated = await slowOrderPromise;
      assert.equal(slowCreated.statusCode, 201);
      assert.equal(slowMock.state.ordersCreateCalls, 1);

      // Ownership change / reconciliation_required right before slow orders.create() resolves -> safely promotes to created
      const stolenMock = createMockRazorpayState();
      const stolenKey = crypto.randomUUID();
      const lateOrderId = `order_late_promoted_${Date.now()}`;
      stolenMock.state.onOrdersCreate = async (params) => {
        // Simulate another instance marking reconciliation_required while slow request was paused
        await Payment.updateOne(
          { userId: user.id, idempotencyKey: stolenKey },
          {
            $set: { reservationStatus: 'reconciliation_required' },
            $unset: { reservationLockId: '', leaseExpiresAt: '' },
          }
        );
        return {
          id: lateOrderId,
          amount: params.amount,
          currency: 'INR',
          receipt: params.receipt,
          status: 'created',
        };
      };

      const stolenService = createPaymentService({
        razorpayClientFactory: () => stolenMock.client,
        keyIdProvider: () => TEST_KEY_ID,
        keySecretProvider: () => TEST_KEY_SECRET,
        webhookSecretProvider: () => TEST_WEBHOOK_SECRET,
        requestTimeoutMs: 2000,
        leaseMs: 5000,
        heartbeatMs: 1000,
        enableInFlightSingleFlight: false,
      });

      const promotedRes = await stolenService.createOrder({
        user,
        planId,
        idempotencyKey: stolenKey,
      });
      assert.equal(promotedRes.order.orderId, lateOrderId);

      const promotedDoc = await paymentRepository.findByUserIdAndIdempotencyKey(
        user.id,
        stolenKey
      );
      assert.equal(promotedDoc.reservationStatus, 'created');
      assert.equal(promotedDoc.razorpayOrderId, lateOrderId);
    });

    it('runs safe Phase 7 index migration preserving historical missing receipts and aborting on duplicate non-empty receipts', async () => {
      const testDbName1 = `fitzone_phase7_mig_hist_${Date.now()}`;
      const testDbName2 = `fitzone_phase7_mig_dup_${Date.now()}`;
      const migDb = mongoose.connection.client.db(testDbName1);
      const dupDb = mongoose.connection.client.db(testDbName2);

      try {
        const paymentsCol = migDb.collection('payments');
        const membershipsCol = migDb.collection('memberships');
        const uId = new mongoose.Types.ObjectId();
        const pId = new mongoose.Types.ObjectId();

        // 1. Multiple historical Payment docs missing receipt/idempotencyKey + legacy sparse index
        await paymentsCol.insertMany([
          {
            userId: uId,
            planId: pId,
            razorpayOrderId: 'order_hist_1',
            amount: 999,
            status: 'paid',
          },
          {
            userId: uId,
            planId: pId,
            razorpayOrderId: 'order_hist_2',
            receipt: null,
            amount: 999,
            status: 'pending',
          },
          {
            userId: uId,
            planId: pId,
            razorpayOrderId: 'order_hist_3',
            receipt: '',
            amount: 999,
            status: 'failed',
          },
        ]);
        await paymentsCol.createIndex(
          { razorpayPaymentId: 1 },
          { name: 'razorpayPaymentId_1', unique: true, sparse: true }
        );
        await paymentsCol.createIndex({ userId: 1, createdAt: -1 }, { name: 'unrelated_idx' });
        await membershipsCol.insertOne({ userId: uId, planId: pId, paymentId: null });

        const migResult = await runPhase7IndexMigration({
          dryRun: false,
          db: migDb,
        });
        assert.equal(migResult.historicalStats.paymentsMissingReceipt, 3);
        assert.equal(await paymentsCol.countDocuments({}), 3);

        const indexes = await paymentsCol.indexes();
        const unrelated = indexes.find((i) => i.name === 'unrelated_idx');
        const receiptIdx = indexes.find((i) => i.name === 'receipt_1');
        assert.ok(unrelated);
        assert.ok(receiptIdx?.unique);
        assert.ok(receiptIdx?.partialFilterExpression?.receipt);

        // 2. Duplicate non-empty receipts on pre-migration DB must abort without modifying docs or dropping indexes
        const dupPaymentsCol = dupDb.collection('payments');
        await dupPaymentsCol.insertMany([
          {
            userId: uId,
            planId: pId,
            receipt: 'rcpt_dup_conflict',
            razorpayOrderId: 'order_dup_1',
            amount: 999,
          },
          {
            userId: uId,
            planId: pId,
            receipt: 'rcpt_dup_conflict',
            razorpayOrderId: 'order_dup_2',
            amount: 999,
          },
        ]);
        await dupPaymentsCol.createIndex(
          { razorpayPaymentId: 1 },
          { name: 'razorpayPaymentId_1', unique: true, sparse: true }
        );

        await assert.rejects(
          () => runPhase7IndexMigration({ dryRun: false, db: dupDb }),
          /duplicate key conflicts/i
        );
        assert.equal(await dupPaymentsCol.countDocuments({ receipt: 'rcpt_dup_conflict' }), 2);
        const dupIndexes = await dupPaymentsCol.indexes();
        assert.ok(dupIndexes.find((i) => i.name === 'razorpayPaymentId_1'));
      } finally {
        await Promise.all([migDb.dropDatabase(), dupDb.dropDatabase()]);
      }
    });

    it('rejects placeholder webhook secrets in development and production environments', async () => {
      const placeholderSecret = 'your_razorpay_webhook_secret';
      const rawBody = Buffer.from(
        JSON.stringify({ event: 'payment.captured', payload: {} }),
        'utf8'
      );
      const forgedSig = signWebhook(rawBody.toString('utf8'), placeholderSecret);

      for (const envName of ['development', 'production']) {
        const svc = createPaymentService({
          razorpayClientFactory: () => mockClient,
          webhookSecretProvider: () => placeholderSecret,
          nodeEnvProvider: () => envName,
        });

        await assert.rejects(
          () =>
            svc.handleWebhook({
              rawBody,
              signature: forgedSig,
              eventId: `evt_placeholder_${envName}_${Date.now()}`,
            }),
          (err) => {
            assert.equal(err.statusCode, 503);
            return true;
          }
        );
      }
    });

    it('recovers incomplete creating and reconciliation_required reservations when payment.captured or order.paid webhook arrives', async () => {
      const { user } = await register('phase7-user-a@fitzone.in');
      const monthly = seededPlans.find((p) => p.slug === 'monthly');

      // 1. Stranded 'creating' reservation (crash after orders.create before saving razorpayOrderId)
      const receipt1 = `rcpt_${crypto.randomUUID().replace(/-/g, '').slice(0, 32)}`;
      const order1Id = `order_wh_recover_1_${Date.now()}`;
      const pay1Id = `pay_wh_recover_1_${Date.now()}`;
      const evt1Id = `evt_wh_recover_1_${Date.now()}`;
      trackedOrderIds.push(order1Id);
      trackedEventIds.push(evt1Id);

      await paymentRepository.createReservation({
        userId: user.id,
        planId: monthly._id,
        receipt: receipt1,
        idempotencyKey: crypto.randomUUID(),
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
        reservationStartedAt: new Date(),
        leaseExpiresAt: new Date(Date.now() + 30000),
        reservationLockId: 'crashed-lock-1',
      });

      mockState.ordersById.set(order1Id, {
        id: order1Id,
        receipt: receipt1,
        amount: monthly.price * 100,
        currency: 'INR',
        status: 'paid',
      });

      const capPayload = {
        event: 'payment.captured',
        payload: {
          payment: {
            entity: {
              id: pay1Id,
              order_id: order1Id,
              amount: monthly.price * 100,
              currency: 'INR',
              status: 'captured',
              method: 'upi',
            },
          },
        },
      };

      const recRes = await httpWebhook(baseUrl, capPayload, { eventId: evt1Id });
      assert.equal(recRes.status, 200);
      assert.equal(recRes.data.activated, true);

      const recoveredDoc = await paymentRepository.findByReceipt(receipt1);
      assert.equal(recoveredDoc.reservationStatus, 'created');
      assert.equal(recoveredDoc.razorpayOrderId, order1Id);
      assert.equal(recoveredDoc.status, 'paid');
      assert.equal(await Membership.countDocuments({ userId: user.id }), 1);

      // Duplicate webhook event after recovery is safely deduplicated
      const dupRecRes = await httpWebhook(baseUrl, capPayload, { eventId: evt1Id });
      assert.equal(dupRecRes.status, 200);
      assert.equal(dupRecRes.data.duplicate, true);
      assert.equal(await Membership.countDocuments({ userId: user.id }), 1);

      // 2. Stranded 'reconciliation_required' reservation recovered by order.paid webhook
      const receipt2 = `rcpt_${crypto.randomUUID().replace(/-/g, '').slice(0, 32)}`;
      const idem2 = crypto.randomUUID();
      const order2Id = `order_wh_recover_2_${Date.now()}`;
      const pay2Id = `pay_wh_recover_2_${Date.now()}`;
      const evt2Id = `evt_wh_recover_2_${Date.now()}`;
      trackedOrderIds.push(order2Id);
      trackedEventIds.push(evt2Id);

      const res2 = await paymentRepository.createReservation({
        userId: user.id,
        planId: monthly._id,
        receipt: receipt2,
        idempotencyKey: idem2,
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
        reservationStartedAt: new Date(),
        leaseExpiresAt: new Date(Date.now() + 30000),
        reservationLockId: 'crashed-lock-2',
      });
      await paymentRepository.markReconciliationRequired({
        id: res2.id,
        lockId: 'crashed-lock-2',
      });

      mockState.paymentsByOrderId.set(order2Id, [
        {
          id: pay2Id,
          order_id: order2Id,
          amount: monthly.price * 100,
          currency: 'INR',
          status: 'captured',
          method: 'card',
        },
      ]);

      const ordPaidRes = await httpWebhook(
        baseUrl,
        {
          event: 'order.paid',
          payload: {
            order: {
              entity: {
                id: order2Id,
                receipt: receipt2,
                amount: monthly.price * 100,
                currency: 'INR',
                status: 'paid',
              },
            },
          },
        },
        { eventId: evt2Id }
      );
      assert.equal(ordPaidRes.status, 200);
      assert.equal(ordPaidRes.data.activated, true);
      assert.equal(await Membership.countDocuments({ userId: user.id }), 2);
    });
  }
);
