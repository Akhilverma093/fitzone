import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcrypt';
import dotenv from 'dotenv';

dotenv.config({ path: new URL('../.env', import.meta.url) });

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'fitzone-test-jwt-secret-32-chars-min';
process.env.CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';

const hasMongoUri = Boolean(process.env.MONGODB_URI);

const { default: app } = await import('../src/app.js');
const { createUserRoutes } = await import('../src/routes/userRoutes.js');
const { errorHandler, notFoundHandler } = await import(
  '../src/middlewares/errorMiddleware.js'
);
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { userRepository } = await import('../src/repositories/userRepository.js');
const { User } = await import('../src/models/User.js');

const TEST_EMAILS = [
  'user9-test-primary@fitzone.in',
  'user9-test-secondary@fitzone.in',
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
  return { status: response.status, headers: response.headers, data };
}

async function registerUser({
  name = 'Aarav Sharma',
  email = TEST_EMAILS[0],
  phone = '+91 98111 22334',
  password = 'Password123',
} = {}) {
  const res = await apiRequest('/api/auth/register', {
    method: 'POST',
    body: { name, email, phone, password },
  });
  assert.equal(res.status, 201);
  return res.data;
}

function assertSanitizedUserShape(user) {
  assert.ok(user);
  const expectedKeys = [
    'id',
    'name',
    'email',
    'phone',
    'role',
    'isActive',
    'createdAt',
    'updatedAt',
  ];
  assert.deepEqual(Object.keys(user).sort(), expectedKeys.sort());
  assert.equal(user.passwordHash, undefined);
  assert.equal(user.resetPasswordToken, undefined);
  assert.equal(user.resetPasswordExpires, undefined);
  assert.equal(user.__v, undefined);
}

describe(
  'Phase 9 Subtask 9.1 Customer Profile & Password APIs',
  { skip: !hasMongoUri ? 'MONGODB_URI not set in server/.env' : false },
  () => {
    before(async () => {
      await connectDB(process.env.MONGODB_URI);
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

    it('rejects unauthenticated requests to profile and password endpoints with 401', async () => {
      const getRes = await apiRequest('/api/users/profile');
      assert.equal(getRes.status, 401);
      assert.equal(getRes.data.success, false);

      const putProfileRes = await apiRequest('/api/users/profile', {
        method: 'PUT',
        body: { name: 'Unauthorized User' },
      });
      assert.equal(putProfileRes.status, 401);
      assert.equal(putProfileRes.data.success, false);

      const putPasswordRes = await apiRequest('/api/users/change-password', {
        method: 'PUT',
        body: {
          currentPassword: 'Password123',
          newPassword: 'NewPassword123',
          confirmPassword: 'NewPassword123',
        },
      });
      assert.equal(putPasswordRes.status, 401);
      assert.equal(putPasswordRes.data.success, false);
    });

    it('retrieves sanitized authenticated user profile with all required fields', async () => {
      const { token, user: created } = await registerUser();

      const res = await apiRequest('/api/users/profile', { token });
      assert.equal(res.status, 200);
      assert.equal(res.data.success, true);
      assertSanitizedUserShape(res.data.user);
      assert.equal(res.data.user.id, created.id);
      assert.equal(res.data.user.name, 'Aarav Sharma');
      assert.equal(res.data.user.email, TEST_EMAILS[0]);
      assert.equal(res.data.user.phone, '+91 98111 22334');
      assert.equal(res.data.user.role, 'user');
      assert.equal(res.data.user.isActive, true);
      assert.ok(res.data.user.createdAt);
      assert.ok(res.data.user.updatedAt);
    });

    it('updates name and phone only for the authenticated user and supports partial updates', async () => {
      const primary = await registerUser({
        name: 'Primary Member',
        email: TEST_EMAILS[0],
        phone: '+91 98111 22334',
      });
      const secondary = await registerUser({
        name: 'Secondary Member',
        email: TEST_EMAILS[1],
        phone: '+91 99999 88888',
      });

      // Partial update: name only preserves existing phone
      const nameOnlyRes = await apiRequest('/api/users/profile', {
        method: 'PUT',
        token: primary.token,
        body: { name: '  Primary Updated  ' },
      });
      assert.equal(nameOnlyRes.status, 200);
      assert.equal(nameOnlyRes.data.success, true);
      assertSanitizedUserShape(nameOnlyRes.data.user);
      assert.equal(nameOnlyRes.data.user.name, 'Primary Updated');
      assert.equal(nameOnlyRes.data.user.phone, '+91 98111 22334');

      // Full update: both name and phone
      const bothRes = await apiRequest('/api/users/profile', {
        method: 'PUT',
        token: primary.token,
        body: { name: 'Primary Final', phone: '+91 98765 43210' },
      });
      assert.equal(bothRes.status, 200);
      assertSanitizedUserShape(bothRes.data.user);
      assert.equal(bothRes.data.user.name, 'Primary Final');
      assert.equal(bothRes.data.user.phone, '+91 98765 43210');

      // Clearing phone explicitly
      const clearPhoneRes = await apiRequest('/api/users/profile', {
        method: 'PUT',
        token: primary.token,
        body: { phone: '' },
      });
      assert.equal(clearPhoneRes.status, 200);
      assert.equal(clearPhoneRes.data.user.phone, '');
      assert.equal(clearPhoneRes.data.user.name, 'Primary Final');

      // Ownership check: secondary user untouched
      const secondaryDb = await userRepository.findById(secondary.user.id);
      assert.equal(secondaryDb.name, 'Secondary Member');
      assert.equal(secondaryDb.phone, '+91 99999 88888');
    });

    it('rejects invalid input, empty payloads, unexpected fields, email modification, and role escalation with 400', async () => {
      const { token, user } = await registerUser();

      const emptyRes = await apiRequest('/api/users/profile', {
        method: 'PUT',
        token,
        body: {},
      });
      assert.equal(emptyRes.status, 400);

      const invalidNameRes = await apiRequest('/api/users/profile', {
        method: 'PUT',
        token,
        body: { name: 'A' },
      });
      assert.equal(invalidNameRes.status, 400);

      const invalidPhoneRes = await apiRequest('/api/users/profile', {
        method: 'PUT',
        token,
        body: { phone: 'not-a-phone!!' },
      });
      assert.equal(invalidPhoneRes.status, 400);

      const unexpectedFieldRes = await apiRequest('/api/users/profile', {
        method: 'PUT',
        token,
        body: { name: 'Valid Name', loyaltyPoints: 9999 },
      });
      assert.equal(unexpectedFieldRes.status, 400);

      const roleEscalationRes = await apiRequest('/api/users/profile', {
        method: 'PUT',
        token,
        body: { name: 'Valid Name', role: 'admin' },
      });
      assert.equal(roleEscalationRes.status, 400);

      const activeTamperRes = await apiRequest('/api/users/profile', {
        method: 'PUT',
        token,
        body: { isActive: false },
      });
      assert.equal(activeTamperRes.status, 400);

      const emailModifyRes = await apiRequest('/api/users/profile', {
        method: 'PUT',
        token,
        body: { name: 'Valid Name', email: 'hijacked@fitzone.in' },
      });
      assert.equal(emailModifyRes.status, 400);

      const dbUser = await userRepository.findById(user.id);
      assert.equal(dbUser.role, 'user');
      assert.equal(dbUser.email, TEST_EMAILS[0]);
      assert.equal(dbUser.isActive, true);
    });

    it('rejects incorrect current password, weak new passwords, confirmation mismatch, unexpected fields, and password reuse', async () => {
      const { token, user } = await registerUser({ password: 'Password123' });

      // Incorrect current password
      const wrongCurrentRes = await apiRequest('/api/users/change-password', {
        method: 'PUT',
        token,
        body: {
          currentPassword: 'WrongPassword123',
          newPassword: 'StrongPassword99',
          confirmPassword: 'StrongPassword99',
        },
      });
      assert.equal(wrongCurrentRes.status, 400);
      assert.match(wrongCurrentRes.data.message, /current password/i);

      // Weak new password (too short & no digit)
      const weakShortRes = await apiRequest('/api/users/change-password', {
        method: 'PUT',
        token,
        body: {
          currentPassword: 'Password123',
          newPassword: 'short',
          confirmPassword: 'short',
        },
      });
      assert.equal(weakShortRes.status, 400);

      const weakNoDigitRes = await apiRequest('/api/users/change-password', {
        method: 'PUT',
        token,
        body: {
          currentPassword: 'Password123',
          newPassword: 'NoDigitsHereAtAll',
          confirmPassword: 'NoDigitsHereAtAll',
        },
      });
      assert.equal(weakNoDigitRes.status, 400);

      // Confirm password mismatch
      const mismatchRes = await apiRequest('/api/users/change-password', {
        method: 'PUT',
        token,
        body: {
          currentPassword: 'Password123',
          newPassword: 'NewPassword123',
          confirmPassword: 'DifferentPassword123',
        },
      });
      assert.equal(mismatchRes.status, 400);

      // Unexpected field
      const unexpectedRes = await apiRequest('/api/users/change-password', {
        method: 'PUT',
        token,
        body: {
          currentPassword: 'Password123',
          newPassword: 'NewPassword123',
          confirmPassword: 'NewPassword123',
          role: 'admin',
        },
      });
      assert.equal(unexpectedRes.status, 400);

      // Password reuse
      const reuseRes = await apiRequest('/api/users/change-password', {
        method: 'PUT',
        token,
        body: {
          currentPassword: 'Password123',
          newPassword: 'Password123',
          confirmPassword: 'Password123',
        },
      });
      assert.equal(reuseRes.status, 400);
      assert.match(reuseRes.data.message, /different from your current password/i);

      // Ensure original password hash remains active
      const dbUser = await userRepository.findByIdWithSecrets(user.id);
      assert.equal(await bcrypt.compare('Password123', dbUser.passwordHash), true);
    });

    it('changes password securely, clears reset tokens, sanitizes response, and updates login credentials', async () => {
      const { token, user } = await registerUser({ password: 'Password123' });

      // Simulate active reset token prior to password change
      await User.findByIdAndUpdate(user.id, {
        $set: {
          resetPasswordToken: 'simulated_token_hash_123',
          resetPasswordExpires: new Date(Date.now() + 30 * 60 * 1000),
        },
      });

      const res = await apiRequest('/api/users/change-password', {
        method: 'PUT',
        token,
        body: {
          currentPassword: 'Password123',
          newPassword: 'UpdatedPassword456',
          confirmPassword: 'UpdatedPassword456',
        },
      });

      assert.equal(res.status, 200);
      assert.equal(res.data.success, true);
      assert.ok(res.headers.get('ratelimit-limit'));
      assertSanitizedUserShape(res.data.user);

      // Verify password hash updated and reset tokens cleared in MongoDB
      const dbUser = await userRepository.findByIdWithSecrets(user.id);
      assert.equal(
        await bcrypt.compare('UpdatedPassword456', dbUser.passwordHash),
        true
      );
      assert.equal(await bcrypt.compare('Password123', dbUser.passwordHash), false);
      assert.equal(dbUser.resetPasswordToken, null);
      assert.equal(dbUser.resetPasswordExpires, null);

      // Verify old password cannot log in, new password logs in cleanly
      const oldLoginRes = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: TEST_EMAILS[0], password: 'Password123' },
      });
      assert.equal(oldLoginRes.status, 401);

      const newLoginRes = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: TEST_EMAILS[0], password: 'UpdatedPassword456' },
      });
      assert.equal(newLoginRes.status, 200);
      assert.ok(newLoginRes.data.token);
      assertSanitizedUserShape(newLoginRes.data.user);
    });

    it('enforces rate limiting on PUT /api/users/change-password', async () => {
      const { token } = await registerUser({ password: 'Password123' });

      const strictLimiter = rateLimit({
        windowMs: 60 * 1000,
        max: 2,
        standardHeaders: true,
        legacyHeaders: false,
        message: {
          success: false,
          message: 'Too many authentication attempts. Please try again later.',
          errors: [],
        },
      });

      const rateLimitedApp = express();
      rateLimitedApp.use(express.json({ limit: '16kb' }));
      rateLimitedApp.use(
        '/api/users',
        createUserRoutes({ changePasswordLimiter: strictLimiter })
      );
      rateLimitedApp.use(notFoundHandler);
      rateLimitedApp.use(errorHandler);

      let limitedServer;
      let limitedBaseUrl;
      await new Promise((resolve) => {
        limitedServer = rateLimitedApp.listen(0, () => {
          const { port } = limitedServer.address();
          limitedBaseUrl = `http://127.0.0.1:${port}`;
          resolve();
        });
      });

      try {
        const sendAttempt = () =>
          fetch(`${limitedBaseUrl}/api/users/change-password`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              currentPassword: 'WrongPassword123',
              newPassword: 'UpdatedPassword456',
              confirmPassword: 'UpdatedPassword456',
            }),
          });

        const r1 = await sendAttempt();
        const r2 = await sendAttempt();
        const r3 = await sendAttempt();

        assert.equal(r1.status, 400);
        assert.equal(r2.status, 400);
        assert.equal(r3.status, 429);
        const body3 = await r3.json();
        assert.equal(body3.success, false);
        assert.match(body3.message, /too many authentication attempts/i);
      } finally {
        await new Promise((resolve) => limitedServer.close(resolve));
      }
    });
  }
);
