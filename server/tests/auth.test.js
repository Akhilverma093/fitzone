import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';

dotenv.config({ path: new URL('../.env', import.meta.url) });

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'fitzone-test-jwt-secret-32-chars-min';
process.env.CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';

const hasMongoUri = Boolean(process.env.MONGODB_URI);

const { default: app } = await import('../src/app.js');
const { resolveJwtSecret } = await import('../src/config/env.js');
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { authService } = await import('../src/services/authService.js');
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

describe('Phase 11C JWT Configuration & Secret Validation', () => {
  it('rejects missing, weak, and placeholder JWT_SECRET values in production without leaking secrets', () => {
    assert.throws(
      () => resolveJwtSecret('', 'production'),
      /FATAL: JWT_SECRET environment variable must be set in production\./
    );
    assert.throws(
      () => resolveJwtSecret('   ', 'production'),
      /FATAL: JWT_SECRET environment variable must be set in production\./
    );

    const weakSecret = 'short-weak-secret-123';
    assert.throws(
      () => resolveJwtSecret(weakSecret, 'production'),
      (err) => {
        assert.match(err.message, /at least 32 characters/);
        assert.equal(err.message.includes(weakSecret), false);
        return true;
      }
    );

    const placeholderSecret = 'replace_with_a_strong_random_secret_key';
    assert.throws(
      () => resolveJwtSecret(placeholderSecret, 'production'),
      (err) => {
        assert.match(err.message, /placeholder or default value/);
        assert.equal(err.message.includes(placeholderSecret), false);
        return true;
      }
    );

    const strongSecret = 'prod-strong-secret-key-with-more-than-32-chars!';
    assert.equal(resolveJwtSecret(strongSecret, 'production'), strongSecret);

    // Non-production modes preserve short/custom dev or test secrets and generate fallback when absent
    assert.equal(resolveJwtSecret('dev-short-key', 'development'), 'dev-short-key');
    const ephemeral = resolveJwtSecret('', 'test');
    assert.equal(ephemeral.length, 64);
  });

  it('fails module startup in production when JWT_SECRET is weak or a placeholder', () => {
    const assertStartupFails = (secretValue) => {
      assert.throws(
        () =>
          execFileSync(
            process.execPath,
            ['--input-type=module', '-e', "import './src/config/env.js';"],
            {
              cwd: new URL('..', import.meta.url),
              env: {
                ...process.env,
                NODE_ENV: 'production',
                JWT_SECRET: secretValue,
              },
              stdio: 'pipe',
            }
          ),
        (err) => {
          const stderr = String(err?.stderr || '');
          assert.match(stderr, /FATAL: JWT_SECRET/);
          if (secretValue) {
            assert.equal(stderr.includes(secretValue), false);
          }
          return true;
        }
      );
    };

    assertStartupFails('too-short-secret');
    assertStartupFails('replace_with_a_strong_random_secret_key');
  });
});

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

    it('signs HS256 JWTs and rejects tokens signed with unsupported algorithms', async () => {
      const regRes = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: {
          name: 'JWT Algorithm Tester',
          email: 'test-member@fitzone.in',
          password: 'Password123',
        },
      });
      assert.equal(regRes.status, 201);

      const validToken = regRes.data.token;
      const [encodedHeader, encodedPayload] = validToken.split('.');
      const decodedHeader = JSON.parse(
        Buffer.from(encodedHeader, 'base64url').toString('utf8')
      );
      const decodedPayload = JSON.parse(
        Buffer.from(encodedPayload, 'base64url').toString('utf8')
      );
      assert.equal(decodedHeader.alg, 'HS256');
      assert.equal(decodedPayload.sub, regRes.data.user.id);
      assert.equal(decodedPayload.role, 'user');

      const validMe = await apiRequest('/api/auth/me', { token: validToken });
      assert.equal(validMe.status, 200);
      assert.equal(validMe.data.user.email, 'test-member@fitzone.in');

      // Tokens signed with HS384 or HS512 using the exact same secret must be rejected
      const hs384Token = jwt.sign(
        { sub: regRes.data.user.id, role: 'user' },
        process.env.JWT_SECRET,
        { algorithm: 'HS384', expiresIn: '1h' }
      );
      const hs512Token = jwt.sign(
        { sub: regRes.data.user.id, role: 'user' },
        process.env.JWT_SECRET,
        { algorithm: 'HS512', expiresIn: '1h' }
      );
      const algNoneToken = `${Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url')}.${encodedPayload}.`;

      assert.equal(
        (await apiRequest('/api/auth/me', { token: hs384Token })).status,
        401
      );
      assert.equal(
        (await apiRequest('/api/auth/me', { token: hs512Token })).status,
        401
      );
      assert.equal(
        (await apiRequest('/api/auth/me', { token: algNoneToken })).status,
        401
      );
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

    it('enforces atomic single-use reset-token consumption under expiry and concurrency', async () => {
      const regRes = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: {
          name: 'Reset Race Tester',
          email: 'test-kavya@fitzone.in',
          password: 'OldPassword1',
        },
      });
      assert.equal(regRes.status, 201);
      const userId = regRes.data.user.id;
      const preResetToken = regRes.data.token;

      // Expired reset token must be rejected without modifying password or tokenVersion
      const expiredRaw = crypto.randomBytes(32).toString('hex');
      const expiredHash = crypto.createHash('sha256').update(expiredRaw).digest('hex');
      await User.findByIdAndUpdate(userId, {
        $set: {
          resetPasswordToken: expiredHash,
          resetPasswordExpires: new Date(Date.now() - 5_000),
        },
      });
      const expiredRes = await apiRequest(`/api/auth/reset-password/${expiredRaw}`, {
        method: 'POST',
        body: { password: 'ShouldNotWork1' },
      });
      assert.equal(expiredRes.status, 400);
      assert.equal((await userRepository.findById(userId)).tokenVersion, 0);
      assert.equal(
        (await apiRequest('/api/auth/me', { token: preResetToken })).status,
        200
      );

      // Two concurrent requests using the same valid reset token: only ONE can succeed
      const raceRaw = crypto.randomBytes(32).toString('hex');
      const raceHash = crypto.createHash('sha256').update(raceRaw).digest('hex');
      await User.findByIdAndUpdate(userId, {
        $set: {
          resetPasswordToken: raceHash,
          resetPasswordExpires: new Date(Date.now() + 60_000),
        },
      });

      const [r1, r2] = await Promise.all([
        apiRequest(`/api/auth/reset-password/${raceRaw}`, {
          method: 'POST',
          body: { password: 'WinnerPass111' },
        }),
        apiRequest(`/api/auth/reset-password/${raceRaw}`, {
          method: 'POST',
          body: { password: 'WinnerPass222' },
        }),
      ]);

      const statuses = [r1.status, r2.status].sort((a, b) => a - b);
      assert.deepEqual(statuses, [200, 400]);

      const winningPassword =
        r1.status === 200 ? 'WinnerPass111' : 'WinnerPass222';
      const losingPassword =
        r1.status === 200 ? 'WinnerPass222' : 'WinnerPass111';

      // Token version incremented strictly once and existing session immediately invalidated
      const updatedUser = await userRepository.findById(userId);
      assert.equal(updatedUser.tokenVersion, 1);
      assert.equal(
        (await apiRequest('/api/auth/me', { token: preResetToken })).status,
        401
      );

      // Reused token rejected cleanly
      const replayRes = await apiRequest(`/api/auth/reset-password/${raceRaw}`, {
        method: 'POST',
        body: { password: 'ReplayPass333' },
      });
      assert.equal(replayRes.status, 400);

      // Only the winning password can log in
      assert.equal(
        (
          await apiRequest('/api/auth/login', {
            method: 'POST',
            body: { email: 'test-kavya@fitzone.in', password: losingPassword },
          })
        ).status,
        401
      );
      const winLogin = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: 'test-kavya@fitzone.in', password: winningPassword },
      });
      assert.equal(winLogin.status, 200);
    });

    it('embeds tokenVersion in JWTs and revokes previous tokens on logout, password change, and password reset', async () => {
      const regRes = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: {
          name: 'Token Revocation Tester',
          email: 'test-arjun@fitzone.in',
          password: 'Password123',
        },
      });
      assert.equal(regRes.status, 201);
      const tokenV0 = regRes.data.token;
      const decodedV0 = jwt.verify(tokenV0, process.env.JWT_SECRET, {
        algorithms: ['HS256'],
      });
      assert.equal(decodedV0.tv, 0);

      // Concurrent/sibling session at version 0
      const loginV0Res = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: 'test-arjun@fitzone.in', password: 'Password123' },
      });
      assert.equal(loginV0Res.status, 200);
      const siblingTokenV0 = loginV0Res.data.token;

      // Ordinary profile update must NOT invalidate active sessions
      const profileUpdateRes = await apiRequest('/api/users/profile', {
        method: 'PUT',
        token: tokenV0,
        body: { name: 'Token Tester Updated' },
      });
      assert.equal(profileUpdateRes.status, 200);
      assert.equal((await apiRequest('/api/auth/me', { token: tokenV0 })).status, 200);
      assert.equal(
        (await apiRequest('/api/auth/me', { token: siblingTokenV0 })).status,
        200
      );

      // Single-device logout invalidates only current session tokenV0
      const logoutRes = await apiRequest('/api/auth/logout', {
        method: 'POST',
        token: tokenV0,
      });
      assert.equal(logoutRes.status, 200);
      assert.equal((await apiRequest('/api/auth/me', { token: tokenV0 })).status, 401);
      assert.equal(
        (await apiRequest('/api/auth/me', { token: siblingTokenV0 })).status,
        200
      );

      // Logout-all invalidates all sessions and bumps tokenVersion
      const logoutAllRes = await apiRequest('/api/auth/logout-all', {
        method: 'POST',
        token: siblingTokenV0,
      });
      assert.equal(logoutAllRes.status, 200);
      assert.equal(
        (await apiRequest('/api/auth/me', { token: siblingTokenV0 })).status,
        401
      );

      // New login receives incremented tokenVersion = 1 and works
      const loginV1Res = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: 'test-arjun@fitzone.in', password: 'Password123' },
      });
      assert.equal(loginV1Res.status, 200);
      const tokenV1 = loginV1Res.data.token;
      const decodedV1 = jwt.verify(tokenV1, process.env.JWT_SECRET, {
        algorithms: ['HS256'],
      });
      assert.equal(decodedV1.tv, 1);
      assert.equal((await apiRequest('/api/auth/me', { token: tokenV1 })).status, 200);

      // Password change invalidates v1 tokens
      const changePwRes = await apiRequest('/api/users/change-password', {
        method: 'PUT',
        token: tokenV1,
        body: {
          currentPassword: 'Password123',
          newPassword: 'UpdatedPass456',
          confirmPassword: 'UpdatedPass456',
        },
      });
      assert.equal(changePwRes.status, 200);
      assert.equal((await apiRequest('/api/auth/me', { token: tokenV1 })).status, 401);

      // Login after password change gets tv = 2
      const loginV2Res = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: 'test-arjun@fitzone.in', password: 'UpdatedPass456' },
      });
      assert.equal(loginV2Res.status, 200);
      const tokenV2 = loginV2Res.data.token;
      assert.equal(
        jwt.verify(tokenV2, process.env.JWT_SECRET, { algorithms: ['HS256'] }).tv,
        2
      );
      assert.equal((await apiRequest('/api/auth/me', { token: tokenV2 })).status, 200);

      // Password reset invalidates v2 tokens
      const rawResetToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto
        .createHash('sha256')
        .update(rawResetToken)
        .digest('hex');
      await User.findByIdAndUpdate(regRes.data.user.id, {
        $set: {
          resetPasswordToken: tokenHash,
          resetPasswordExpires: new Date(Date.now() + 60_000),
        },
      });
      const resetRes = await apiRequest(`/api/auth/reset-password/${rawResetToken}`, {
        method: 'POST',
        body: { password: 'ResetFinal789' },
      });
      assert.equal(resetRes.status, 200);
      assert.equal((await apiRequest('/api/auth/me', { token: tokenV2 })).status, 401);

      // Post-reset login receives tv = 3
      const loginV3Res = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: 'test-arjun@fitzone.in', password: 'ResetFinal789' },
      });
      assert.equal(loginV3Res.status, 200);
      assert.equal(
        jwt.verify(loginV3Res.data.token, process.env.JWT_SECRET, {
          algorithms: ['HS256'],
        }).tv,
        3
      );
    });

    it('handles legacy tokens and legacy DB documents safely, rejects deactivated users, and increments concurrently without lost updates', async () => {
      const regRes = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: {
          name: 'Legacy & Concurrency Tester',
          email: 'test-priya@fitzone.in',
          password: 'Password123',
        },
      });
      assert.equal(regRes.status, 201);
      const userId = regRes.data.user.id;

      // Legacy tokens (missing tv or invalid tv type/negative) must fail cleanly with 401
      const legacyNoTvToken = jwt.sign(
        { sub: userId, role: 'user' },
        process.env.JWT_SECRET,
        { expiresIn: '1h', algorithm: 'HS256' }
      );
      const invalidTvStringToken = jwt.sign(
        { sub: userId, role: 'user', tv: '0' },
        process.env.JWT_SECRET,
        { expiresIn: '1h', algorithm: 'HS256' }
      );
      const negativeTvToken = jwt.sign(
        { sub: userId, role: 'user', tv: -1 },
        process.env.JWT_SECRET,
        { expiresIn: '1h', algorithm: 'HS256' }
      );
      assert.equal(
        (await apiRequest('/api/auth/me', { token: legacyNoTvToken })).status,
        401
      );
      assert.equal(
        (await apiRequest('/api/auth/me', { token: invalidTvStringToken })).status,
        401
      );
      assert.equal(
        (await apiRequest('/api/auth/me', { token: negativeTvToken })).status,
        401
      );

      // Simulate legacy DB user document lacking tokenVersion field
      await User.collection.updateOne(
        { _id: regRes.data.user.id ? new (await import('mongoose')).default.Types.ObjectId(userId) : null },
        { $unset: { tokenVersion: '' } }
      );
      const legacyDocLogin = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: 'test-priya@fitzone.in', password: 'Password123' },
      });
      assert.equal(legacyDocLogin.status, 200);
      const legacyDocToken = legacyDocLogin.data.token;
      assert.equal(
        jwt.verify(legacyDocToken, process.env.JWT_SECRET, {
          algorithms: ['HS256'],
        }).tv,
        0
      );
      assert.equal(
        (await apiRequest('/api/auth/me', { token: legacyDocToken })).status,
        200
      );

      // Concurrent invalidations must never lose increments (0 -> 3 across 3 parallel calls)
      await Promise.all([
        authService.logout(userId),
        authService.logout(userId),
        authService.logout(userId),
      ]);
      const dbAfterConcurrent = await userRepository.findById(userId);
      assert.equal(dbAfterConcurrent.tokenVersion, 3);
      assert.equal(
        (await apiRequest('/api/auth/me', { token: legacyDocToken })).status,
        401
      );

      // Fresh login picks up tv = 3, then deactivation immediately rejects with 403
      const freshLogin = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: 'test-priya@fitzone.in', password: 'Password123' },
      });
      assert.equal(freshLogin.status, 200);
      const activeToken = freshLogin.data.token;
      assert.equal(
        (await apiRequest('/api/auth/me', { token: activeToken })).status,
        200
      );

      await userRepository.incrementTokenVersion(userId, { isActive: false });
      assert.equal(
        (await apiRequest('/api/auth/me', { token: activeToken })).status,
        403
      );
      // Even if reactivated, pre-deactivation token stays revoked (401)
      await userRepository.updateById(userId, { isActive: true });
      assert.equal(
        (await apiRequest('/api/auth/me', { token: activeToken })).status,
        401
      );
    });
  }
);
