import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import dotenv from 'dotenv';

dotenv.config({ path: new URL('../.env', import.meta.url) });

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'fitzone-test-jwt-secret-32-chars-min';
process.env.CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';

const hasMongoUri = Boolean(process.env.MONGODB_URI);

const { default: app } = await import('../src/app.js');
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { userRepository } = await import('../src/repositories/userRepository.js');
const { User } = await import('../src/models/User.js');
const { Plan } = await import('../src/models/Plan.js');
const { Membership } = await import('../src/models/Membership.js');
const { Payment } = await import('../src/models/Payment.js');

const TEST_EMAILS = [
  'test-arjun@fitzone.in',
  'test-priya@fitzone.in',
  'test-rohan@fitzone.in',
  'test-member@fitzone.in',
  'test-admin@fitzone.in',
  'test-kavya@fitzone.in',
];

let server;
let baseUrl;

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

describe('Phase 5 Mongoose Models Schema Validation', () => {
  it('validates User, Plan, Membership, and Payment model constraints', async () => {
    const validUser = new User({
      name: 'Schema Tester',
      email: 'schema@fitzone.in',
      passwordHash: '$2b$10$abcdefghijklmnopqrstuv',
    });
    await validUser.validate();
    assert.equal(validUser.role, 'user');

    const invalidPlan = new Plan({
      name: 'Invalid',
      slug: 'weekly',
      description: 'Bad slug',
      price: -10,
      durationMonths: 2,
      durationDays: 0,
    });
    await assert.rejects(() => invalidPlan.validate(), (err) => {
      assert.ok(err.errors.slug);
      assert.ok(err.errors.price);
      assert.ok(err.errors.durationMonths);
      assert.ok(err.errors.durationDays);
      return true;
    });

    const now = new Date();
    const invalidMembership = new Membership({
      userId: validUser._id,
      planId: invalidPlan._id,
      startDate: now,
      endDate: new Date(now.getTime() - 1000),
    });
    await assert.rejects(() => invalidMembership.validate(), (err) => {
      assert.ok(err.errors.endDate);
      return true;
    });

    const validPayment = new Payment({
      userId: validUser._id,
      planId: invalidPlan._id,
      receipt: 'rcpt_schema_test_123',
      idempotencyKey: crypto.randomUUID(),
      razorpayOrderId: 'order_test_123',
      amount: 999,
      amountPaise: 99900,
      planSnapshot: {
        name: 'Monthly Plan',
        slug: 'monthly',
        durationMonths: 1,
        durationDays: 30,
        price: 999,
      },
    });
    await validPayment.validate();
    assert.equal(validPayment.status, 'pending');
    assert.equal(validPayment.razorpayPaymentId, undefined);
  });
});

describe(
  'Phase 5 MongoDB Persistence, Auth & RBAC API',
  { skip: !hasMongoUri ? 'MONGODB_URI not set in server/.env' : false },
  () => {
    before(async () => {
      await connectDB(process.env.MONGODB_URI);
      await User.syncIndexes();
      await new Promise((resolve) => {
        server = app.listen(0, () => {
          const { port } = server.address();
          baseUrl = `http://127.0.0.1:${port}`;
          resolve();
        });
      });
    });

    after(async () => {
      await userRepository.deleteByEmails(TEST_EMAILS);
      if (server) {
        await new Promise((resolve) => server.close(resolve));
      }
      await disconnectDB();
    });

    beforeEach(async () => {
      await userRepository.deleteByEmails(TEST_EMAILS);
    });

    it('reports connected database status on /api/health', async () => {
      const { status, data } = await apiRequest('/api/health');
      assert.equal(status, 200);
      assert.equal(data.database, 'connected');
    });

    it('registers a user in MongoDB, hashes password with bcrypt, and rejects duplicates', async () => {
      const res = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: {
          name: 'Arjun Mehta',
          email: 'test-arjun@fitzone.in',
          phone: '+91 98450 12345',
          password: 'Password123',
          role: 'admin',
        },
      });

      assert.equal(res.status, 201);
      assert.ok(res.data.token);
      assert.equal(res.data.user.role, 'user');
      assert.equal(res.data.user.passwordHash, undefined);

      const stored = await userRepository.findByEmail('test-arjun@fitzone.in');
      assert.ok(stored);
      assert.ok(stored.passwordHash.startsWith('$2'));
      assert.notEqual(stored.passwordHash, 'Password123');
      assert.equal(await bcrypt.compare('Password123', stored.passwordHash), true);

      const dupRes = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: {
          name: 'Arjun Duplicate',
          email: 'test-arjun@fitzone.in',
          password: 'Password123',
        },
      });
      assert.equal(dupRes.status, 409);
    });

    it('authenticates persisted user, rejects invalid credentials and inactive users', async () => {
      await apiRequest('/api/auth/register', {
        method: 'POST',
        body: {
          name: 'Priya Nair',
          email: 'test-priya@fitzone.in',
          password: 'StrongPass1',
        },
      });

      const badPass = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: 'test-priya@fitzone.in', password: 'WrongPassword1' },
      });
      assert.equal(badPass.status, 401);

      const goodLogin = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: 'test-priya@fitzone.in', password: 'StrongPass1' },
      });
      assert.equal(goodLogin.status, 200);
      assert.ok(goodLogin.data.token);

      const stored = await userRepository.findByEmail('test-priya@fitzone.in');
      await userRepository.updateById(stored.id, { isActive: false });

      const inactiveLogin = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: 'test-priya@fitzone.in', password: 'StrongPass1' },
      });
      assert.equal(inactiveLogin.status, 403);
    });

    it('enforces JWT protection and user/admin RBAC against MongoDB records', async () => {
      const noToken = await apiRequest('/api/auth/me');
      assert.equal(noToken.status, 401);

      const userReg = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: {
          name: 'Regular Member',
          email: 'test-member@fitzone.in',
          password: 'Password123',
        },
      });

      const denied = await apiRequest('/api/admin/access-check', {
        token: userReg.data.token,
      });
      assert.equal(denied.status, 403);

      const adminHash = await bcrypt.hash('AdminPass123', 10);
      await userRepository.create({
        name: 'Club Admin',
        email: 'test-admin@fitzone.in',
        passwordHash: adminHash,
        role: 'admin',
      });

      const adminLogin = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: 'test-admin@fitzone.in', password: 'AdminPass123' },
      });
      assert.equal(adminLogin.status, 200);
      assert.equal(adminLogin.data.user.role, 'admin');

      const allowed = await apiRequest('/api/admin/access-check', {
        token: adminLogin.data.token,
      });
      assert.equal(allowed.status, 200);
    });

    it('persists single-use password reset tokens in MongoDB', async () => {
      await apiRequest('/api/auth/register', {
        method: 'POST',
        body: {
          name: 'Kavya Menon',
          email: 'test-kavya@fitzone.in',
          password: 'OldPassword1',
        },
      });

      const rawResetToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto
        .createHash('sha256')
        .update(rawResetToken)
        .digest('hex');

      const stored = await userRepository.findByEmail('test-kavya@fitzone.in');
      await userRepository.updateById(stored.id, {
        resetPasswordToken: tokenHash,
        resetPasswordExpires: new Date(Date.now() + 60_000),
      });

      const resetRes = await apiRequest(`/api/auth/reset-password/${rawResetToken}`, {
        method: 'POST',
        body: { password: 'NewPassword1' },
      });
      assert.equal(resetRes.status, 200);

      const reuseRes = await apiRequest(`/api/auth/reset-password/${rawResetToken}`, {
        method: 'POST',
        body: { password: 'AnotherPassword1' },
      });
      assert.equal(reuseRes.status, 400);

      const newLogin = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: 'test-kavya@fitzone.in', password: 'NewPassword1' },
      });
      assert.equal(newLogin.status, 200);
    });
  }
);
