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
const M0_TEST_DB_NAME = 'fitzone_m0_auth_test';

const { default: app } = await import('../src/app.js');
const { env } = await import('../src/config/env.js');
const { disconnectDB } = await import('../src/config/db.js');
const { createAuthService } = await import('../src/services/authService.js');
const { createAdminService } = await import('../src/services/adminService.js');
const { userService } = await import('../src/services/userService.js');
const { userRepository } = await import('../src/repositories/userRepository.js');
const {
  refreshSessionRepository,
  hashRefreshToken,
} = await import('../src/repositories/refreshSessionRepository.js');
const { User } = await import('../src/models/User.js');
const { RefreshSession } = await import('../src/models/RefreshSession.js');
const { RefreshTokenRecord } = await import(
  '../src/models/RefreshTokenRecord.js'
);

let server;
let baseUrl;
let originalStartSession;

function extractSetCookies(response) {
  const rawList =
    typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : [];
  const parsed = {};
  for (const header of rawList) {
    const firstPart = header.split(';')[0];
    const eqIdx = firstPart.indexOf('=');
    if (eqIdx > 0) {
      const name = firstPart.slice(0, eqIdx).trim();
      const val = decodeURIComponent(firstPart.slice(eqIdx + 1).trim());
      parsed[name] = { value: val, raw: header };
    }
  }
  return { rawList, parsed };
}

async function apiRequest(
  path,
  { method = 'GET', body, token, cookies = {}, headers: extraHeaders = {} } = {}
) {
  const headers = { 'Content-Type': 'application/json', ...extraHeaders };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const cookiePairs = Object.entries(cookies)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([name, value]) => `${name}=${encodeURIComponent(value)}`);
  if (cookiePairs.length > 0) {
    headers.Cookie = cookiePairs.join('; ');
  }

  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  const { rawList, parsed } = extractSetCookies(response);
  return {
    status: response.status,
    data,
    setCookies: parsed,
    rawSetCookies: rawList,
  };
}

function withSessionCsrf(rtValue, csrfValue) {
  return {
    cookies: {
      [env.REFRESH_COOKIE_NAME]: rtValue,
      [env.CSRF_COOKIE_NAME]: csrfValue,
    },
    headers: {
      Origin: env.CLIENT_URL,
      'X-CSRF-Token': csrfValue,
    },
  };
}

async function cleanDatabase() {
  await Promise.all([
    RefreshTokenRecord.deleteMany({}),
    RefreshSession.deleteMany({}),
    User.deleteMany({}),
  ]);
}

describe(
  'MongoDB Atlas M0 Non-Transactional Auth & Session Integration',
  { skip: !hasMongoUri },
  () => {
    before(async () => {
      await disconnectDB();
      await mongoose.connect(process.env.MONGODB_URI, {
        dbName: M0_TEST_DB_NAME,
        serverSelectionTimeoutMS: 10000,
      });

      await Promise.all([
        User.init(),
        RefreshSession.init(),
        RefreshTokenRecord.init(),
      ]);
      await cleanDatabase();

      // Simulate MongoDB Atlas M0 transaction prohibition across ALL tests here
      originalStartSession = mongoose.startSession;
      mongoose.startSession = () => {
        throw new Error(
          'M0_NO_TRANSACTIONS: Multi-document transactions are forbidden in auth/session flows.'
        );
      };

      await new Promise((resolve) => {
        server = app.listen(0, () => {
          const address = server.address();
          baseUrl = `http://127.0.0.1:${address.port}`;
          resolve();
        });
      });
    });

    beforeEach(async () => {
      await cleanDatabase();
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

    it('handles simultaneous refresh requests atomically without transactions and revokes the family on conflict', async () => {
      const regRes = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: {
          name: 'M0 Race User',
          email: 'm0-race@fitzone.in',
          password: 'Password123',
        },
      });
      assert.equal(regRes.status, 201);
      const rt1 = regRes.setCookies[env.REFRESH_COOKIE_NAME].value;
      const csrf1 = regRes.setCookies[env.CSRF_COOKIE_NAME].value;

      // Fire 5 simultaneous refresh requests with the exact same rt1
      const results = await Promise.all(
        Array.from({ length: 5 }, () =>
          apiRequest('/api/auth/refresh', {
            method: 'POST',
            ...withSessionCsrf(rt1, csrf1),
          })
        )
      );

      const winners = results.filter((r) => r.status === 200);
      const losers = results.filter((r) => r.status === 401);
      assert.equal(winners.length, 1);
      assert.equal(losers.length, 4);

      const rt2 = winners[0].setCookies[env.REFRESH_COOKIE_NAME].value;
      const csrf2 = winners[0].setCookies[env.CSRF_COOKIE_NAME].value;
      assert.notEqual(rt2, rt1);

      // Conflict triggered reuse detection & family revocation
      const followUp = await apiRequest('/api/auth/refresh', {
        method: 'POST',
        ...withSessionCsrf(rt2, csrf2),
      });
      assert.equal(followUp.status, 401);

      const accessCheck = await apiRequest('/api/auth/me', {
        token: winners[0].data.token,
      });
      assert.equal(accessCheck.status, 401);
    });

    it('detects refresh-token reuse after multiple rotations and revokes the token family', async () => {
      const regRes = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: {
          name: 'M0 Multi Rotate',
          email: 'm0-multirotate@fitzone.in',
          password: 'Password123',
        },
      });
      assert.equal(regRes.status, 201);
      const rt1 = regRes.setCookies[env.REFRESH_COOKIE_NAME].value;
      const csrf1 = regRes.setCookies[env.CSRF_COOKIE_NAME].value;

      // rt1 -> rt2
      const r2 = await apiRequest('/api/auth/refresh', {
        method: 'POST',
        ...withSessionCsrf(rt1, csrf1),
      });
      assert.equal(r2.status, 200);
      const rt2 = r2.setCookies[env.REFRESH_COOKIE_NAME].value;
      const csrf2 = r2.setCookies[env.CSRF_COOKIE_NAME].value;

      // rt2 -> rt3
      const r3 = await apiRequest('/api/auth/refresh', {
        method: 'POST',
        ...withSessionCsrf(rt2, csrf2),
      });
      assert.equal(r3.status, 200);
      const rt3 = r3.setCookies[env.REFRESH_COOKIE_NAME].value;
      const csrf3 = r3.setCookies[env.CSRF_COOKIE_NAME].value;

      const decoded3 = jwt.verify(r3.data.token, process.env.JWT_SECRET, {
        algorithms: ['HS256'],
      });
      const sessionBeforeReuse = await RefreshSession.findOne({
        sessionId: decoded3.sid,
      }).lean();
      assert.equal(sessionBeforeReuse.rotationCount, 2);

      // Replay oldest token rt1 -> must trigger family revocation
      const reuseRes = await apiRequest('/api/auth/refresh', {
        method: 'POST',
        ...withSessionCsrf(rt1, csrf1),
      });
      assert.equal(reuseRes.status, 401);
      assert.match(reuseRes.data.message, /reuse detected/i);

      const sessionAfterReuse = await RefreshSession.findOne({
        sessionId: decoded3.sid,
      }).lean();
      assert.ok(sessionAfterReuse.revokedAt);
      assert.equal(sessionAfterReuse.revokedReason, 'reuse_detected');
      assert.ok(sessionAfterReuse.reuseDetectedAt);

      // Active rt3 and access JWT are now rejected
      assert.equal(
        (
          await apiRequest('/api/auth/refresh', {
            method: 'POST',
            ...withSessionCsrf(rt3, csrf3),
          })
        ).status,
        401
      );
      assert.equal(
        (await apiRequest('/api/auth/me', { token: r3.data.token })).status,
        401
      );
    });

    it('supports single-device logout, logout-all, password change, password reset, and admin deactivation/deletion without transactions', async () => {
      // Create active admin + 2 user sessions
      const adminHash = await bcrypt.hash('AdminPass123!', 10);
      const primaryAdmin = await User.create({
        name: 'M0 Admin',
        email: 'm0-admin@fitzone.in',
        passwordHash: adminHash,
        role: 'admin',
        isActive: true,
      });
      const adminLogin = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: 'm0-admin@fitzone.in', password: 'AdminPass123!' },
      });
      assert.equal(adminLogin.status, 200);

      const regRes = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: {
          name: 'M0 Multi Lifecycle',
          email: 'm0-lifecycle@fitzone.in',
          password: 'Password123',
        },
      });
      assert.equal(regRes.status, 201);
      const userId = regRes.data.user.id;

      const login2 = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: 'm0-lifecycle@fitzone.in', password: 'Password123' },
      });
      assert.equal(login2.status, 200);

      // Single-device logout on session 1 leaves session 2 intact
      const logout1 = await apiRequest('/api/auth/logout', {
        method: 'POST',
        token: regRes.data.token,
      });
      assert.equal(logout1.status, 200);
      assert.equal(
        (await apiRequest('/api/auth/me', { token: regRes.data.token })).status,
        401
      );
      assert.equal(
        (await apiRequest('/api/auth/me', { token: login2.data.token })).status,
        200
      );

      // Open session 3 and call logout-all -> both session 2 and 3 die
      const login3 = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: 'm0-lifecycle@fitzone.in', password: 'Password123' },
      });
      const rt3 = login3.setCookies[env.REFRESH_COOKIE_NAME].value;
      const csrf3 = login3.setCookies[env.CSRF_COOKIE_NAME].value;

      const logoutAllRes = await apiRequest('/api/auth/logout-all', {
        method: 'POST',
        token: login2.data.token,
      });
      assert.equal(logoutAllRes.status, 200);
      assert.equal(
        (await apiRequest('/api/auth/me', { token: login2.data.token })).status,
        401
      );
      assert.equal(
        (await apiRequest('/api/auth/me', { token: login3.data.token })).status,
        401
      );
      assert.equal(
        (
          await apiRequest('/api/auth/refresh', {
            method: 'POST',
            ...withSessionCsrf(rt3, csrf3),
          })
        ).status,
        401
      );

      // Password change invalidates sessions
      const login4 = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: 'm0-lifecycle@fitzone.in', password: 'Password123' },
      });
      const rt4 = login4.setCookies[env.REFRESH_COOKIE_NAME].value;
      const csrf4 = login4.setCookies[env.CSRF_COOKIE_NAME].value;

      const pwRes = await apiRequest('/api/users/change-password', {
        method: 'PUT',
        token: login4.data.token,
        body: {
          currentPassword: 'Password123',
          newPassword: 'Password456!',
          confirmPassword: 'Password456!',
        },
      });
      assert.equal(pwRes.status, 200);
      assert.equal(
        (await apiRequest('/api/auth/me', { token: login4.data.token })).status,
        401
      );
      assert.equal(
        (
          await apiRequest('/api/auth/refresh', {
            method: 'POST',
            ...withSessionCsrf(rt4, csrf4),
          })
        ).status,
        401
      );

      // Password reset invalidates sessions + prevents concurrent replay
      const login5 = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: 'm0-lifecycle@fitzone.in', password: 'Password456!' },
      });
      const rt5 = login5.setCookies[env.REFRESH_COOKIE_NAME].value;
      const csrf5 = login5.setCookies[env.CSRF_COOKIE_NAME].value;

      const rawReset = crypto.randomBytes(32).toString('hex');
      const resetHash = crypto
        .createHash('sha256')
        .update(rawReset)
        .digest('hex');
      await User.findByIdAndUpdate(userId, {
        $set: {
          resetPasswordToken: resetHash,
          resetPasswordExpires: new Date(Date.now() + 60_000),
        },
      });

      const [resetA, resetB] = await Promise.all([
        apiRequest(`/api/auth/reset-password/${rawReset}`, {
          method: 'POST',
          body: { password: 'Password789!' },
        }),
        apiRequest(`/api/auth/reset-password/${rawReset}`, {
          method: 'POST',
          body: { password: 'Password789!' },
        }),
      ]);
      assert.deepEqual([resetA.status, resetB.status].sort((a, b) => a - b), [
        200, 400,
      ]);
      assert.equal(
        (await apiRequest('/api/auth/me', { token: login5.data.token })).status,
        401
      );
      assert.equal(
        (
          await apiRequest('/api/auth/refresh', {
            method: 'POST',
            ...withSessionCsrf(rt5, csrf5),
          })
        ).status,
        401
      );

      // Admin deactivation invalidates active access and refresh tokens
      const login6 = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: 'm0-lifecycle@fitzone.in', password: 'Password789!' },
      });
      const rt6 = login6.setCookies[env.REFRESH_COOKIE_NAME].value;
      const csrf6 = login6.setCookies[env.CSRF_COOKIE_NAME].value;

      const deactivateRes = await apiRequest(`/api/admin/users/${userId}`, {
        method: 'PATCH',
        token: adminLogin.data.token,
        body: { isActive: false },
      });
      assert.equal(deactivateRes.status, 200);
      assert.equal(
        (await apiRequest('/api/auth/me', { token: login6.data.token })).status,
        403
      );
      assert.ok(
        [401, 403].includes(
          (
            await apiRequest('/api/auth/refresh', {
              method: 'POST',
              ...withSessionCsrf(rt6, csrf6),
            })
          ).status
        )
      );

      // Admin cannot deactivate last active admin
      const lastAdminRes = await apiRequest(
        `/api/admin/users/${primaryAdmin.id}`,
        {
          method: 'DELETE',
          token: adminLogin.data.token,
        }
      );
      assert.equal(lastAdminRes.status, 403);

      // Admin hard deletion deletes unreferenced user and invalidates any remaining access
      const reactivateRes = await apiRequest(`/api/admin/users/${userId}`, {
        method: 'PATCH',
        token: adminLogin.data.token,
        body: { isActive: true },
      });
      assert.equal(reactivateRes.status, 200);
      const login7 = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: 'm0-lifecycle@fitzone.in', password: 'Password789!' },
      });
      const rt7 = login7.setCookies[env.REFRESH_COOKIE_NAME].value;
      const csrf7 = login7.setCookies[env.CSRF_COOKIE_NAME].value;

      const deleteRes = await apiRequest(`/api/admin/users/${userId}`, {
        method: 'DELETE',
        token: adminLogin.data.token,
      });
      assert.equal(deleteRes.status, 200);
      assert.equal(deleteRes.data.action, 'deleted');
      assert.equal(
        (await apiRequest('/api/auth/me', { token: login7.data.token })).status,
        401
      );
      assert.equal(
        (
          await apiRequest('/api/auth/refresh', {
            method: 'POST',
            ...withSessionCsrf(rt7, csrf7),
          })
        ).status,
        401
      );
    });

    it('converges concurrent login attempts to at most MAX_ACTIVE_SESSIONS_PER_USER (5)', async () => {
      const regRes = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: {
          name: 'M0 Concurrent Cap',
          email: 'm0-cap@fitzone.in',
          password: 'Password123',
        },
      });
      assert.equal(regRes.status, 201);
      const userId = regRes.data.user.id;

      // Fire 8 concurrent logins against real MongoDB Atlas
      const logins = await Promise.all(
        Array.from({ length: 8 }, () =>
          apiRequest('/api/auth/login', {
            method: 'POST',
            body: { email: 'm0-cap@fitzone.in', password: 'Password123' },
          })
        )
      );

      for (const res of logins) {
        assert.equal(res.status, 200);
      }

      const activeSessions = await RefreshSession.find({
        userId,
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      }).lean();

      assert.ok(
        activeSessions.length <= env.MAX_ACTIVE_SESSIONS_PER_USER,
        `Expected <= ${env.MAX_ACTIVE_SESSIONS_PER_USER} active sessions, got ${activeSessions.length}`
      );
      assert.ok(activeSessions.length >= 1);
    });

    it('keeps authentication secure when failures occur between non-transactional operations', async () => {
      // 1. Failure during register session creation -> newly created user is compensated/deleted
      const failRegAuth = createAuthService({
        refreshRepo: {
          ...refreshSessionRepository,
          async createSessionAndInitialToken() {
            throw new Error('Simulated register session failure');
          },
        },
      });
      await assert.rejects(
        () =>
          failRegAuth.register({
            name: 'Fail Register',
            email: 'm0-fail-reg@fitzone.in',
            password: 'Password123',
          }),
        /Simulated register session failure/
      );
      assert.equal(
        await userRepository.findByEmail('m0-fail-reg@fitzone.in'),
        null
      );

      // Register cleanly now
      const regRes = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: {
          name: 'M0 Failure Safety',
          email: 'm0-failsafe@fitzone.in',
          password: 'Password123',
        },
      });
      assert.equal(regRes.status, 201);
      const userId = regRes.data.user.id;
      const access1 = regRes.data.token;
      const rt1 = regRes.setCookies[env.REFRESH_COOKIE_NAME].value;
      const csrf1 = regRes.setCookies[env.CSRF_COOKIE_NAME].value;

      // 2. Failure during login enforceMaxActiveSessions -> created login session is revoked
      const failCapAuth = createAuthService({
        refreshRepo: {
          ...refreshSessionRepository,
          async enforceMaxActiveSessions() {
            throw new Error('Simulated login cap failure');
          },
        },
      });
      await assert.rejects(
        () =>
          failCapAuth.login({
            email: 'm0-failsafe@fitzone.in',
            password: 'Password123',
          }),
        /Simulated login cap failure/
      );
      // Only original register session remains active
      assert.equal(
        await RefreshSession.countDocuments({ userId, revokedAt: null }),
        1
      );

      // 3. Failure during refresh audit creation -> RefreshSession rolls back to rt1 safely
      const failRefreshAuth = createAuthService({
        refreshRepo: {
          ...refreshSessionRepository,
          async createRotatedTokenRecord() {
            throw new Error('Simulated audit persistence failure');
          },
        },
      });
      await assert.rejects(
        () => failRefreshAuth.refreshSession({ rawRefreshToken: rt1 }),
        /Simulated audit persistence failure/
      );
      const retryRefresh = await apiRequest('/api/auth/refresh', {
        method: 'POST',
        ...withSessionCsrf(rt1, csrf1),
      });
      assert.equal(retryRefresh.status, 200);
      const access2 = retryRefresh.data.token;
      const rt2 = retryRefresh.setCookies[env.REFRESH_COOKIE_NAME].value;
      const csrf2 = retryRefresh.setCookies[env.CSRF_COOKIE_NAME].value;

      // 4. Failure in logoutAll session cleanup -> tokenVersion bump still blocks access & refresh
      const failLogoutAllAuth = createAuthService({
        refreshRepo: {
          ...refreshSessionRepository,
          async revokeAllSessionsForUser() {
            throw new Error('Simulated logoutAll cleanup failure');
          },
        },
      });
      await assert.rejects(
        () => failLogoutAllAuth.logoutAll(userId),
        /Simulated logoutAll cleanup failure/
      );
      assert.equal(
        (await apiRequest('/api/auth/me', { token: access2 })).status,
        401
      );
      assert.equal(
        (
          await apiRequest('/api/auth/refresh', {
            method: 'POST',
            ...withSessionCsrf(rt2, csrf2),
          })
        ).status,
        401
      );

      // 5. Failure in resetPassword session cleanup -> password changed + tokenVersion bumped, old sessions blocked
      const loginA = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: 'm0-failsafe@fitzone.in', password: 'Password123' },
      });
      const rtA = loginA.setCookies[env.REFRESH_COOKIE_NAME].value;
      const csrfA = loginA.setCookies[env.CSRF_COOKIE_NAME].value;
      const rawReset = crypto.randomBytes(32).toString('hex');
      await User.findByIdAndUpdate(userId, {
        $set: {
          resetPasswordToken: crypto
            .createHash('sha256')
            .update(rawReset)
            .digest('hex'),
          resetPasswordExpires: new Date(Date.now() + 60_000),
        },
      });
      const failResetAuth = createAuthService({
        refreshRepo: {
          ...refreshSessionRepository,
          async revokeAllSessionsForUser() {
            throw new Error('Simulated reset cleanup failure');
          },
        },
      });
      await assert.rejects(
        () =>
          failResetAuth.resetPassword({
            token: rawReset,
            password: 'NewPassword999!',
          }),
        /Simulated reset cleanup failure/
      );
      assert.equal(
        (await apiRequest('/api/auth/me', { token: loginA.data.token })).status,
        401
      );
      assert.equal(
        (
          await apiRequest('/api/auth/refresh', {
            method: 'POST',
            ...withSessionCsrf(rtA, csrfA),
          })
        ).status,
        401
      );
      assert.equal(
        (
          await apiRequest('/api/auth/login', {
            method: 'POST',
            body: { email: 'm0-failsafe@fitzone.in', password: 'Password123' },
          })
        ).status,
        401
      );
      assert.equal(
        (
          await apiRequest('/api/auth/login', {
            method: 'POST',
            body: {
              email: 'm0-failsafe@fitzone.in',
              password: 'NewPassword999!',
            },
          })
        ).status,
        200
      );

      // 6. Failure in admin deactivation session cleanup -> user deactivated + old sessions blocked
      const adminUser = await User.create({
        name: 'M0 Fail Admin',
        email: 'm0-fail-admin@fitzone.in',
        passwordHash: await bcrypt.hash('AdminPass123!', 10),
        role: 'admin',
        isActive: true,
      });
      const loginB = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: 'm0-failsafe@fitzone.in', password: 'NewPassword999!' },
      });
      const rtB = loginB.setCookies[env.REFRESH_COOKIE_NAME].value;
      const csrfB = loginB.setCookies[env.CSRF_COOKIE_NAME].value;

      const failAdminDeactivate = createAdminService({
        refreshSessionRepo: {
          revokeAllSessionsForUser: async () => {
            throw new Error('Simulated admin session cleanup failure');
          },
        },
      });
      await assert.rejects(
        () =>
          failAdminDeactivate.updateUser(
            userId,
            { isActive: false },
            { id: adminUser.id }
          ),
        /Simulated admin session cleanup failure/
      );
      assert.equal(
        (await apiRequest('/api/auth/me', { token: loginB.data.token })).status,
        403
      );
      assert.equal(
        (
          await apiRequest('/api/auth/refresh', {
            method: 'POST',
            ...withSessionCsrf(rtB, csrfB),
          })
        ).status,
        403
      );
    });

    it('changes password atomically on user document without transactions and blocks old sessions', async () => {
      const regRes = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: {
          name: 'M0 ChangePw',
          email: 'm0-changepw@fitzone.in',
          password: 'Password123',
        },
      });
      assert.equal(regRes.status, 201);
      const userId = regRes.data.user.id;
      const rt1 = regRes.setCookies[env.REFRESH_COOKIE_NAME].value;
      const csrf1 = regRes.setCookies[env.CSRF_COOKIE_NAME].value;

      const result = await userService.changePassword(userId, {
        currentPassword: 'Password123',
        newPassword: 'UpdatedPassword123!',
      });
      assert.match(result.message, /updated successfully/i);

      assert.equal(
        (await apiRequest('/api/auth/me', { token: regRes.data.token })).status,
        401
      );
      assert.equal(
        (
          await apiRequest('/api/auth/refresh', {
            method: 'POST',
            ...withSessionCsrf(rt1, csrf1),
          })
        ).status,
        401
      );
    });

    it('migrates legacy RefreshSession documents missing currentTokenHash seamlessly on refresh', async () => {
      const user = await User.create({
        name: 'Legacy Migrator',
        email: 'm0-legacy@fitzone.in',
        passwordHash: await bcrypt.hash('Password123', 10),
        role: 'user',
        isActive: true,
        tokenVersion: 0,
      });

      const sessionId = crypto.randomUUID();
      const tokenFamily = crypto.randomUUID();
      const legacyRawToken = crypto.randomBytes(48).toString('base64url');
      const legacyHash = hashRefreshToken(legacyRawToken);
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);
      const purgeAt = new Date(expiresAt.getTime() + 24 * 60 * 60 * 1000);

      // Insert legacy session WITHOUT currentTokenHash (simulating pre-migration document)
      await RefreshSession.create({
        sessionId,
        userId: user._id,
        tokenFamily,
        tokenVersionSnapshot: 0,
        createdAt: now,
        lastUsedAt: now,
        expiresAt,
        purgeAt,
      });
      await RefreshTokenRecord.create({
        tokenHash: legacyHash,
        sessionId,
        tokenFamily,
        userId: user._id,
        rotatedFromHash: null,
        createdAt: now,
        expiresAt,
        purgeAt,
      });

      const { createSignedCsrfToken } = await import('../src/utils/authCookies.js');
      const csrf = createSignedCsrfToken({ sessionId });

      const res = await apiRequest('/api/auth/refresh', {
        method: 'POST',
        ...withSessionCsrf(legacyRawToken, csrf),
      });
      assert.equal(res.status, 200);
      const nextRt = res.setCookies[env.REFRESH_COOKIE_NAME].value;
      const nextCsrf = res.setCookies[env.CSRF_COOKIE_NAME].value;
      assert.notEqual(nextRt, legacyRawToken);

      const upgraded = await RefreshSession.findOne({ sessionId })
        .select('+currentTokenHash +previousTokenHashes')
        .lean();
      assert.equal(upgraded.currentTokenHash, hashRefreshToken(nextRt));
      assert.ok(upgraded.previousTokenHashes.includes(legacyHash));
      assert.equal(upgraded.rotationCount, 1);

      // Replay of legacy token now revokes the upgraded session
      const replay = await apiRequest('/api/auth/refresh', {
        method: 'POST',
        ...withSessionCsrf(legacyRawToken, csrf),
      });
      assert.equal(replay.status, 401);

      assert.equal(
        (
          await apiRequest('/api/auth/refresh', {
            method: 'POST',
            ...withSessionCsrf(nextRt, nextCsrf),
          })
        ).status,
        401
      );
    });
  }
);
