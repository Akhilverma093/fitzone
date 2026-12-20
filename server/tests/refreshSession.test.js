import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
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
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { env } = await import('../src/config/env.js');
const { createAuthService } = await import('../src/services/authService.js');
const { User } = await import('../src/models/User.js');
const { RefreshSession } = await import('../src/models/RefreshSession.js');
const { RefreshTokenRecord } = await import(
  '../src/models/RefreshTokenRecord.js'
);
const { refreshSessionRepository, hashRefreshToken } = await import(
  '../src/repositories/refreshSessionRepository.js'
);

const TEST_EMAILS = [
  'test-rt-user@fitzone.in',
  'test-rt-admin@fitzone.in',
  'test-rt-cap@fitzone.in',
  'test-rt-rollback@fitzone.in',
];

let server;
let baseUrl;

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
  return { status: response.status, data, setCookies: parsed, rawSetCookies: rawList };
}

function withSessionCsrf(rtValue, csrfValue) {
  const csrf = csrfValue || 'test_csrf_token_0123456789abcdef0123456789abcdef';
  return {
    cookies: {
      [env.REFRESH_COOKIE_NAME]: rtValue,
      [env.CSRF_COOKIE_NAME]: csrf,
    },
    headers: {
      Origin: env.CLIENT_URL,
      'X-CSRF-Token': csrf,
    },
  };
}

async function cleanupTestRecords() {
  const users = await User.find({ email: { $in: TEST_EMAILS } }).select('_id');
  const userIds = users.map((u) => u._id);
  if (userIds.length > 0) {
    await refreshSessionRepository.deleteByUserIds(userIds);
    await User.deleteMany({ _id: { $in: userIds } });
  }
}

describe(
  'Phase 11C Stage 3.2 Refresh Token Lifecycle & Multi-Device Sessions',
  { skip: !hasMongoUri },
  () => {
    before(async () => {
      await connectDB();
      await Promise.all([
        User.init(),
        RefreshSession.init(),
        RefreshTokenRecord.init(),
      ]);
      await cleanupTestRecords();

      await new Promise((resolve) => {
        server = app.listen(0, () => {
          const address = server.address();
          baseUrl = `http://127.0.0.1:${address.port}`;
          resolve();
        });
      });
    });

    beforeEach(async () => {
      await cleanupTestRecords();
    });

    after(async () => {
      await cleanupTestRecords();
      if (server) {
        await new Promise((resolve) => server.close(resolve));
      }
      await disconnectDB();
    });

    it('issues opaque HttpOnly refresh cookie, stores only SHA-256 hash, and omits refresh token from JSON', async () => {
      const regRes = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: {
          name: 'Refresh Tester',
          email: 'test-rt-user@fitzone.in',
          phone: '9876543210',
          password: 'Password123',
        },
      });

      assert.equal(regRes.status, 201);
      assert.equal(regRes.data.success, true);
      assert.ok(regRes.data.token);
      assert.ok(regRes.data.csrfToken);
      assert.equal(regRes.data.refreshToken, undefined);
      assert.equal(regRes.data.cookieMaxAgeMs, undefined);

      const rtCookie = regRes.setCookies[env.REFRESH_COOKIE_NAME];
      const csrfCookie = regRes.setCookies[env.CSRF_COOKIE_NAME];
      assert.ok(rtCookie?.value);
      assert.ok(csrfCookie?.value);
      assert.equal(csrfCookie.value, regRes.data.csrfToken);
      assert.match(rtCookie.raw, /HttpOnly/i);
      assert.match(rtCookie.raw, /Path=\/api\/auth/i);
      assert.doesNotMatch(csrfCookie.raw, /HttpOnly/i);

      // Access token includes sid, access type, and short-lived JWT_ACCESS_EXPIRES_IN (15m)
      const decoded = jwt.verify(regRes.data.token, process.env.JWT_SECRET, {
        algorithms: ['HS256'],
      });
      assert.ok(decoded.sid);
      assert.equal(decoded.type, 'access');
      assert.equal(decoded.tv, 0);
      assert.equal(decoded.exp - decoded.iat, 900);

      // Database stores hashed token only
      const expectedHash = hashRefreshToken(rtCookie.value);
      const tokenDoc = await RefreshTokenRecord.findOne({
        tokenHash: expectedHash,
      })
        .select('+tokenHash +rotatedFromHash')
        .lean();
      assert.ok(tokenDoc);
      assert.equal(tokenDoc.tokenHash, expectedHash);
      assert.notEqual(tokenDoc.tokenHash, rtCookie.value);
      assert.equal(tokenDoc.usedAt, null);

      const sessionDoc = await RefreshSession.findOne({
        sessionId: decoded.sid,
      }).lean();
      assert.ok(sessionDoc);
      assert.equal(sessionDoc.revokedAt, null);
      assert.equal(sessionDoc.revokedReason, '');
      assert.equal(sessionDoc.tokenVersionSnapshot, 0);
      assert.equal(sessionDoc.tokenFamily, tokenDoc.tokenFamily);
    });

    it('rotates refresh token atomically, returns 15m access JWT, and rejects replay with family revocation', async () => {
      const regRes = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: {
          name: 'Rotate Tester',
          email: 'test-rt-user@fitzone.in',
          password: 'Password123',
        },
      });
      assert.equal(regRes.status, 201);

      const rt1 = regRes.setCookies[env.REFRESH_COOKIE_NAME].value;
      const csrf1 = regRes.setCookies[env.CSRF_COOKIE_NAME].value;
      const accessToken1 = regRes.data.token;
      const decoded1 = jwt.verify(accessToken1, process.env.JWT_SECRET, {
        algorithms: ['HS256'],
      });

      // Step 1: Rotate rt1 -> rt2
      const refreshRes = await apiRequest('/api/auth/refresh', {
        method: 'POST',
        ...withSessionCsrf(rt1, csrf1),
      });
      assert.equal(refreshRes.status, 200);
      assert.ok(refreshRes.data.token);
      assert.ok(refreshRes.data.csrfToken);
      assert.equal(refreshRes.data.refreshToken, undefined);
      assert.equal(refreshRes.data.cookieMaxAgeMs, undefined);

      const rt2 = refreshRes.setCookies[env.REFRESH_COOKIE_NAME]?.value;
      const csrf2 = refreshRes.setCookies[env.CSRF_COOKIE_NAME]?.value;
      assert.ok(rt2);
      assert.notEqual(rt2, rt1);

      const decoded2 = jwt.verify(refreshRes.data.token, process.env.JWT_SECRET, {
        algorithms: ['HS256'],
      });
      assert.equal(decoded2.sid, decoded1.sid);
      assert.equal(decoded2.type, 'access');
      // 15m access token lifetime
      assert.equal(decoded2.exp - decoded2.iat, 900);

      // rt1 marked used, rt2 points to rt1
      const hash1 = hashRefreshToken(rt1);
      const hash2 = hashRefreshToken(rt2);
      const rec1 = await RefreshTokenRecord.findOne({ tokenHash: hash1 })
        .select('+tokenHash +rotatedFromHash')
        .lean();
      const rec2 = await RefreshTokenRecord.findOne({ tokenHash: hash2 })
        .select('+tokenHash +rotatedFromHash')
        .lean();
      assert.ok(rec1.usedAt);
      assert.equal(rec2.usedAt, null);
      assert.equal(rec2.rotatedFromHash, hash1);

      // Step 2: Reuse attack with consumed rt1 revokes entire family + clears cookies
      const reuseRes = await apiRequest('/api/auth/refresh', {
        method: 'POST',
        ...withSessionCsrf(rt1, csrf1),
      });
      assert.equal(reuseRes.status, 401);
      assert.match(
        reuseRes.setCookies[env.REFRESH_COOKIE_NAME]?.raw || '',
        /Max-Age=0|Expires=Thu, 01 Jan 1970/i
      );

      const revokedSession = await RefreshSession.findOne({
        sessionId: decoded1.sid,
      }).lean();
      assert.ok(revokedSession.revokedAt);
      assert.equal(revokedSession.revokedReason, 'reuse_detected');
      assert.ok(revokedSession.reuseDetectedAt);

      // Legitimate rt2 AND current access JWT must now also fail
      const replayChildRes = await apiRequest('/api/auth/refresh', {
        method: 'POST',
        ...withSessionCsrf(rt2, csrf2),
      });
      assert.equal(replayChildRes.status, 401);

      const meRes = await apiRequest('/api/auth/me', {
        token: refreshRes.data.token,
      });
      assert.equal(meRes.status, 401);
    });

    it('handles concurrent refresh requests atomically without creating two valid token branches', async () => {
      const regRes = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: {
          name: 'Concurrency Tester',
          email: 'test-rt-user@fitzone.in',
          password: 'Password123',
        },
      });
      assert.equal(regRes.status, 201);
      const rt1 = regRes.setCookies[env.REFRESH_COOKIE_NAME].value;
      const csrf1 = regRes.setCookies[env.CSRF_COOKIE_NAME].value;
      const hash1 = hashRefreshToken(rt1);

      const [resA, resB] = await Promise.all([
        apiRequest('/api/auth/refresh', {
          method: 'POST',
          ...withSessionCsrf(rt1, csrf1),
        }),
        apiRequest('/api/auth/refresh', {
          method: 'POST',
          ...withSessionCsrf(rt1, csrf1),
        }),
      ]);

      const statuses = [resA.status, resB.status].sort((a, b) => a - b);
      assert.deepEqual(statuses, [200, 401]);

      // Only one rotated child token created from rt1
      const children = await RefreshTokenRecord.find({
        rotatedFromHash: hash1,
      }).lean();
      assert.equal(children.length, 1);

      // Replay/concurrent conflict triggered reuse detection on the family
      const winner = resA.status === 200 ? resA : resB;
      const rt2 = winner.setCookies[env.REFRESH_COOKIE_NAME].value;
      const csrf2 = winner.setCookies[env.CSRF_COOKIE_NAME].value;
      const followUp = await apiRequest('/api/auth/refresh', {
        method: 'POST',
        ...withSessionCsrf(rt2, csrf2),
      });
      assert.equal(followUp.status, 401);
    });

    it('rolls back token consumption atomically if replacement persistence fails mid-transaction', async () => {
      const regRes = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: {
          name: 'Rollback Tester',
          email: 'test-rt-rollback@fitzone.in',
          password: 'Password123',
        },
      });
      assert.equal(regRes.status, 201);
      const rt1 = regRes.setCookies[env.REFRESH_COOKIE_NAME].value;
      const csrf1 = regRes.setCookies[env.CSRF_COOKIE_NAME].value;
      const hash1 = hashRefreshToken(rt1);

      const failingRefreshRepo = {
        ...refreshSessionRepository,
        async createRotatedTokenRecord() {
          throw new Error('Simulated replacement write failure');
        },
      };
      const failingAuthService = createAuthService({
        refreshRepo: failingRefreshRepo,
      });

      await assert.rejects(
        () => failingAuthService.refreshSession({ rawRefreshToken: rt1 }),
        /Simulated replacement write failure/
      );

      // Because MongoDB rolled back the transaction, usedAt must STILL be null
      const untouchedRecord = await RefreshTokenRecord.findOne({
        tokenHash: hash1,
      }).lean();
      assert.equal(untouchedRecord.usedAt, null);

      // Normal refresh still succeeds with rt1!
      const recoverRes = await apiRequest('/api/auth/refresh', {
        method: 'POST',
        ...withSessionCsrf(rt1, csrf1),
      });
      assert.equal(recoverRes.status, 200);
    });

    it('caps admin refresh lifetime at ADMIN_REFRESH_TTL_HOURS even when rememberMe=true', async () => {
      const passwordHash = await bcrypt.hash('AdminPass123!', 10);
      await User.create({
        name: 'Admin Session Tester',
        email: 'test-rt-admin@fitzone.in',
        passwordHash,
        role: 'admin',
        isActive: true,
      });

      const loginRes = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: {
          email: 'test-rt-admin@fitzone.in',
          password: 'AdminPass123!',
          rememberMe: true,
        },
      });
      assert.equal(loginRes.status, 200);

      const decoded = jwt.verify(loginRes.data.token, process.env.JWT_SECRET, {
        algorithms: ['HS256'],
      });
      assert.equal(decoded.exp - decoded.iat, 900);
      const sessionDoc = await RefreshSession.findOne({
        sessionId: decoded.sid,
      }).lean();

      const lifetimeMs =
        new Date(sessionDoc.expiresAt).getTime() -
        new Date(sessionDoc.createdAt).getTime();
      const expectedAdminCapMs = env.ADMIN_REFRESH_TTL_HOURS * 60 * 60 * 1000;
      assert.ok(lifetimeMs <= expectedAdminCapMs + 5000);
      assert.ok(lifetimeMs >= expectedAdminCapMs - 5000);
    });

    it('issues short-lived 15m access JWTs on login regardless of rememberMe while preserving rememberMe refresh TTL', async () => {
      const regRes = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: {
          name: 'RememberMe Tester',
          email: 'test-rt-user@fitzone.in',
          password: 'Password123',
        },
      });
      assert.equal(regRes.status, 201);

      const standardLogin = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: {
          email: 'test-rt-user@fitzone.in',
          password: 'Password123',
          rememberMe: false,
        },
      });
      assert.equal(standardLogin.status, 200);
      const decodedStd = jwt.verify(
        standardLogin.data.token,
        process.env.JWT_SECRET,
        { algorithms: ['HS256'] }
      );
      assert.equal(decodedStd.exp - decodedStd.iat, 900);

      const stdSession = await RefreshSession.findOne({
        sessionId: decodedStd.sid,
      }).lean();
      const stdTtlMs =
        new Date(stdSession.expiresAt).getTime() -
        new Date(stdSession.createdAt).getTime();
      const expectedStdTtlMs = env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000;
      assert.ok(Math.abs(stdTtlMs - expectedStdTtlMs) <= 5000);

      const rememberLogin = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: {
          email: 'test-rt-user@fitzone.in',
          password: 'Password123',
          rememberMe: true,
        },
      });
      assert.equal(rememberLogin.status, 200);
      const decodedRemember = jwt.verify(
        rememberLogin.data.token,
        process.env.JWT_SECRET,
        { algorithms: ['HS256'] }
      );
      assert.equal(decodedRemember.exp - decodedRemember.iat, 900);

      const rememberSession = await RefreshSession.findOne({
        sessionId: decodedRemember.sid,
      }).lean();
      const rememberTtlMs =
        new Date(rememberSession.expiresAt).getTime() -
        new Date(rememberSession.createdAt).getTime();
      const expectedRememberTtlMs =
        env.REFRESH_REMEMBER_TTL_DAYS * 24 * 60 * 60 * 1000;
      assert.ok(Math.abs(rememberTtlMs - expectedRememberTtlMs) <= 5000);
    });

    it('isolates multi-device sessions on single-device logout, enforces session cap, and supports logout-all', async () => {
      const regRes = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: {
          name: 'Multi Device User',
          email: 'test-rt-cap@fitzone.in',
          password: 'Password123',
        },
      });
      assert.equal(regRes.status, 201);

      const sessions = [
        {
          token: regRes.data.token,
          rt: regRes.setCookies[env.REFRESH_COOKIE_NAME].value,
          csrf: regRes.setCookies[env.CSRF_COOKIE_NAME].value,
          sid: jwt.verify(regRes.data.token, process.env.JWT_SECRET, {
            algorithms: ['HS256'],
          }).sid,
        },
      ];

      // Log in 5 more times (total 6 -> cap is 5, oldest session[0] must be revoked)
      for (let i = 0; i < 5; i++) {
        const loginRes = await apiRequest('/api/auth/login', {
          method: 'POST',
          body: {
            email: 'test-rt-cap@fitzone.in',
            password: 'Password123',
          },
        });
        assert.equal(loginRes.status, 200);
        sessions.push({
          token: loginRes.data.token,
          rt: loginRes.setCookies[env.REFRESH_COOKIE_NAME].value,
          csrf: loginRes.setCookies[env.CSRF_COOKIE_NAME].value,
          sid: jwt.verify(loginRes.data.token, process.env.JWT_SECRET, {
            algorithms: ['HS256'],
          }).sid,
        });
      }

      const oldestSessionDoc = await RefreshSession.findOne({
        sessionId: sessions[0].sid,
      }).lean();
      assert.ok(oldestSessionDoc.revokedAt);
      assert.equal(oldestSessionDoc.revokedReason, 'session_cap');
      assert.equal(
        (await apiRequest('/api/auth/me', { token: sessions[0].token })).status,
        401
      );
      assert.equal(
        (
          await apiRequest('/api/auth/refresh', {
            method: 'POST',
            ...withSessionCsrf(sessions[0].rt, sessions[0].csrf),
          })
        ).status,
        401
      );

      // Single-device logout on sessions[1] via Bearer leaves sessions[2..5] intact
      const logoutDevice1 = await apiRequest('/api/auth/logout', {
        method: 'POST',
        token: sessions[1].token,
      });
      assert.equal(logoutDevice1.status, 200);
      assert.match(
        logoutDevice1.setCookies[env.REFRESH_COOKIE_NAME]?.raw || '',
        /Expires=Thu, 01 Jan 1970/i
      );
      assert.equal(
        (await apiRequest('/api/auth/me', { token: sessions[1].token })).status,
        401
      );
      assert.equal(
        (await apiRequest('/api/auth/me', { token: sessions[2].token })).status,
        200
      );

      // Single-device logout on sessions[2] via cookie ONLY (e.g. expired access token) works & keeps sessions[3] alive
      const logoutDevice2 = await apiRequest('/api/auth/logout', {
        method: 'POST',
        ...withSessionCsrf(sessions[2].rt, sessions[2].csrf),
      });
      assert.equal(logoutDevice2.status, 200);
      assert.equal(
        (await apiRequest('/api/auth/me', { token: sessions[2].token })).status,
        401
      );
      assert.equal(
        (await apiRequest('/api/auth/me', { token: sessions[3].token })).status,
        200
      );

      // Refresh on Device 3 works before logout-all
      const refreshDevice3 = await apiRequest('/api/auth/refresh', {
        method: 'POST',
        ...withSessionCsrf(sessions[3].rt, sessions[3].csrf),
      });
      assert.equal(refreshDevice3.status, 200);
      const rtDevice3Next =
        refreshDevice3.setCookies[env.REFRESH_COOKIE_NAME].value;
      const csrfDevice3Next =
        refreshDevice3.setCookies[env.CSRF_COOKIE_NAME].value;

      // Logout-all revokes all remaining sessions and bumps tokenVersion
      const logoutAllRes = await apiRequest('/api/auth/logout-all', {
        method: 'POST',
        token: sessions[4].token,
      });
      assert.equal(logoutAllRes.status, 200);

      assert.equal(
        (await apiRequest('/api/auth/me', { token: sessions[4].token })).status,
        401
      );
      assert.equal(
        (await apiRequest('/api/auth/me', { token: sessions[5].token })).status,
        401
      );
      assert.equal(
        (
          await apiRequest('/api/auth/refresh', {
            method: 'POST',
            ...withSessionCsrf(rtDevice3Next, csrfDevice3Next),
          })
        ).status,
        401
      );
    });

    it('rejects expired sessions, password changes, password resets, and admin deactivation across both access and refresh tokens', async () => {
      const regRes = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: {
          name: 'Lifecycle Guard User',
          email: 'test-rt-user@fitzone.in',
          password: 'Password123',
        },
      });
      assert.equal(regRes.status, 201);
      const userId = regRes.data.user.id;
      const access1 = regRes.data.token;
      const rt1 = regRes.setCookies[env.REFRESH_COOKIE_NAME].value;
      const csrf1 = regRes.setCookies[env.CSRF_COOKIE_NAME].value;

      // 1. Password change revokes refresh sessions
      const pwRes = await apiRequest('/api/users/change-password', {
        method: 'PUT',
        token: access1,
        body: {
          currentPassword: 'Password123',
          newPassword: 'Password456!',
          confirmPassword: 'Password456!',
        },
      });
      assert.equal(pwRes.status, 200);
      assert.equal(
        (
          await apiRequest('/api/auth/refresh', {
            method: 'POST',
            ...withSessionCsrf(rt1, csrf1),
          })
        ).status,
        401
      );

      // 2. Login again, then reset password -> revokes refresh sessions
      const login2 = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: 'test-rt-user@fitzone.in', password: 'Password456!' },
      });
      assert.equal(login2.status, 200);
      const rt2 = login2.setCookies[env.REFRESH_COOKIE_NAME].value;
      const csrf2 = login2.setCookies[env.CSRF_COOKIE_NAME].value;

      const rawResetToken = crypto.randomBytes(32).toString('hex');
      const resetHash = crypto
        .createHash('sha256')
        .update(rawResetToken)
        .digest('hex');
      await User.findByIdAndUpdate(userId, {
        $set: {
          resetPasswordToken: resetHash,
          resetPasswordExpires: new Date(Date.now() + 60_000),
        },
      });

      const resetRes = await apiRequest(`/api/auth/reset-password/${rawResetToken}`, {
        method: 'POST',
        body: { password: 'Password789!' },
      });
      assert.equal(resetRes.status, 200);
      assert.equal(
        (
          await apiRequest('/api/auth/refresh', {
            method: 'POST',
            ...withSessionCsrf(rt2, csrf2),
          })
        ).status,
        401
      );

      // 3. Login again, then expire session directly in DB -> /refresh rejects 401
      const login3 = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: 'test-rt-user@fitzone.in', password: 'Password789!' },
      });
      const decoded3 = jwt.verify(login3.data.token, process.env.JWT_SECRET, {
        algorithms: ['HS256'],
      });
      const rt3 = login3.setCookies[env.REFRESH_COOKIE_NAME].value;
      const csrf3 = login3.setCookies[env.CSRF_COOKIE_NAME].value;

      await RefreshSession.updateOne(
        { sessionId: decoded3.sid },
        { $set: { expiresAt: new Date(Date.now() - 10_000) } }
      );
      const expiredRefreshRes = await apiRequest('/api/auth/refresh', {
        method: 'POST',
        ...withSessionCsrf(rt3, csrf3),
      });
      assert.equal(expiredRefreshRes.status, 401);
      const expiredDoc = await RefreshSession.findOne({
        sessionId: decoded3.sid,
      }).lean();
      assert.ok(expiredDoc.revokedAt);
      assert.equal(expiredDoc.revokedReason, 'expired');

      // 4. Admin deactivation rejects refresh and revokes all user sessions
      const adminHash = await bcrypt.hash('AdminPass123!', 10);
      const adminUser = await User.create({
        name: 'Admin Enforcer',
        email: 'test-rt-admin@fitzone.in',
        passwordHash: adminHash,
        role: 'admin',
        isActive: true,
      });
      const adminLogin = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: {
          email: 'test-rt-admin@fitzone.in',
          password: 'AdminPass123!',
        },
      });
      const login4 = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: 'test-rt-user@fitzone.in', password: 'Password789!' },
      });
      const rt4 = login4.setCookies[env.REFRESH_COOKIE_NAME].value;
      const csrf4 = login4.setCookies[env.CSRF_COOKIE_NAME].value;

      const deactivateRes = await apiRequest(`/api/admin/users/${userId}`, {
        method: 'PATCH',
        token: adminLogin.data.token,
        body: { isActive: false },
      });
      assert.equal(deactivateRes.status, 200);

      const deactivatedRefresh = await apiRequest('/api/auth/refresh', {
        method: 'POST',
        ...withSessionCsrf(rt4, csrf4),
      });
      assert.ok([401, 403].includes(deactivatedRefresh.status));
      assert.equal(
        await RefreshSession.countDocuments({
          userId: adminUser._id,
          revokedAt: null,
        }),
        1
      );
      assert.equal(
        await RefreshSession.countDocuments({
          userId,
          revokedAt: null,
        }),
        0
      );
    });

    it('rejects non-access JWT types while preserving legacy Bearer JWTs without sid', async () => {
      const passwordHash = await bcrypt.hash('Password123', 10);
      const user = await User.create({
        name: 'Legacy Bearer User',
        email: 'test-rt-user@fitzone.in',
        passwordHash,
        role: 'user',
        isActive: true,
      });

      const legacyBearer = jwt.sign(
        { sub: user.id, role: user.role, tv: 0 },
        process.env.JWT_SECRET,
        { expiresIn: '1h', algorithm: 'HS256' }
      );
      assert.equal(
        (await apiRequest('/api/auth/me', { token: legacyBearer })).status,
        200
      );

      const badTypeToken = jwt.sign(
        { sub: user.id, role: user.role, tv: 0, type: 'refresh' },
        process.env.JWT_SECRET,
        { expiresIn: '1h', algorithm: 'HS256' }
      );
      assert.equal(
        (await apiRequest('/api/auth/me', { token: badTypeToken })).status,
        401
      );
    });
  }
);
