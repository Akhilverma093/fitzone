import http from 'node:http';
import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';

dotenv.config({ path: new URL('../.env', import.meta.url) });

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'fitzone-test-jwt-secret-32-chars-min';
process.env.CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';

const hasMongoUri = Boolean(process.env.MONGODB_URI);

const { default: app, createCorsOptions } = await import('../src/app.js');
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { env } = await import('../src/config/env.js');
const { User } = await import('../src/models/User.js');
const { RefreshSession } = await import('../src/models/RefreshSession.js');
const { RefreshTokenRecord } = await import(
  '../src/models/RefreshTokenRecord.js'
);
const { refreshSessionRepository, hashRefreshToken } = await import(
  '../src/repositories/refreshSessionRepository.js'
);
const {
  generateCsrfToken,
  createSignedCsrfToken,
  verifySignedCsrfToken,
} = await import('../src/utils/authCookies.js');
const {
  normalizeOrigin,
  parseStrictOriginHeader,
  parseAllowedOrigins,
  timingSafeTokenEqual,
  createCsrfMiddleware,
} = await import('../src/middlewares/csrfMiddleware.js');
const {
  createRefreshRateLimiter,
  createLogoutRateLimiter,
  createLogoutAllRateLimiter,
} = await import('../src/middlewares/rateLimitMiddleware.js');
const { errorHandler } = await import('../src/middlewares/errorMiddleware.js');

const TEST_EMAIL = 'test-csrf-user@fitzone.in';
const ALLOWED_ORIGIN = parseAllowedOrigins(env.CLIENT_URL)[0] || 'http://localhost:5173';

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

async function rawRequest(
  path,
  { method = 'GET', body, token, cookies = {}, headers: extraHeaders = {} } = {}
) {
  const headers = { ...extraHeaders };
  if (body !== undefined && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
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

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  const { rawList, parsed } = extractSetCookies(response);
  return {
    status: response.status,
    headers: response.headers,
    data,
    setCookies: parsed,
    rawSetCookies: rawList,
  };
}

async function cleanupTestRecords() {
  const users = await User.find({ email: TEST_EMAIL }).select('_id');
  const userIds = users.map((u) => u._id);
  if (userIds.length > 0) {
    await refreshSessionRepository.deleteByUserIds(userIds);
    await User.deleteMany({ _id: { $in: userIds } });
  }
}

describe('Phase 11C Stage 3.3 CSRF Helpers, Origin Normalization & CORS Rules', () => {
  it('generates cryptographically strong unique CSRF tokens', () => {
    const t1 = generateCsrfToken();
    const t2 = generateCsrfToken();
    assert.equal(typeof t1, 'string');
    assert.equal(t1.length, 64);
    assert.match(t1, /^[a-f0-9]{64}$/);
    assert.notEqual(t1, t2);
  });

  it('normalizes origins strictly and rejects wildcards, null origins, credentials, paths, queries, fragments, and non-HTTP schemes', () => {
    assert.equal(
      normalizeOrigin('http://localhost:5173/dashboard?plan=yearly'),
      'http://localhost:5173'
    );
    assert.equal(
      normalizeOrigin('https://fitzone.in/'),
      'https://fitzone.in'
    );
    assert.equal(normalizeOrigin('http://user:pass@localhost:5173'), null);
    assert.equal(normalizeOrigin('null'), null);
    assert.equal(normalizeOrigin('*'), null);
    assert.equal(normalizeOrigin('javascript:alert(1)'), null);
    assert.equal(normalizeOrigin('file:///etc/passwd'), null);
    assert.equal(normalizeOrigin('not-a-url'), null);

    // HTTP Origin header parsing rejects trailing slashes, paths, queries, fragments, userinfo, and empty string
    assert.equal(parseStrictOriginHeader('http://localhost:5173'), 'http://localhost:5173');
    assert.equal(parseStrictOriginHeader('https://app.fitzone.in:8443'), 'https://app.fitzone.in:8443');
    assert.equal(parseStrictOriginHeader(''), null);
    assert.equal(parseStrictOriginHeader('   '), null);
    assert.equal(parseStrictOriginHeader('http://localhost:5173/'), null);
    assert.equal(parseStrictOriginHeader('http://localhost:5173/dashboard'), null);
    assert.equal(parseStrictOriginHeader('http://localhost:5173?foo=bar'), null);
    assert.equal(parseStrictOriginHeader('http://localhost:5173#hash'), null);
    assert.equal(parseStrictOriginHeader('http://user:pass@localhost:5173'), null);
    assert.equal(parseStrictOriginHeader('http://user@localhost:5173'), null);

    assert.deepEqual(
      parseAllowedOrigins('http://localhost:5173/, https://fitzone.in/app'),
      ['http://localhost:5173', 'https://fitzone.in']
    );
    assert.throws(
      () => parseAllowedOrigins('*'),
      /cannot use wildcard "\*" with credentialed requests/i
    );
    assert.throws(
      () => parseAllowedOrigins('http://localhost:5173, *'),
      /cannot use wildcard "\*" with credentialed requests/i
    );
  });

  it('creates and verifies HMAC-signed session-bound CSRF tokens and isolates rate-limit budgets', async () => {
    const signed = createSignedCsrfToken({
      sessionId: 'sess-1234-5678',
      secret: 'unit-test-secret-32-chars-minimum',
    });
    assert.deepEqual(
      verifySignedCsrfToken(signed, {
        secret: 'unit-test-secret-32-chars-minimum',
      }),
      { valid: true, sessionId: 'sess-1234-5678' }
    );
    assert.equal(
      verifySignedCsrfToken(signed, {
        secret: 'different-secret-32-chars-minimum',
      }).valid,
      false
    );
    assert.equal(
      verifySignedCsrfToken('a'.repeat(64), {
        secret: 'unit-test-secret-32-chars-minimum',
      }).valid,
      false
    );

    // Independent refresh/logout/logout-all rate limiters do not share budgets
    const miniApp = express();
    miniApp.post('/refresh', createRefreshRateLimiter(2), (_req, res) =>
      res.status(200).json({ ok: true })
    );
    miniApp.post('/logout', createLogoutRateLimiter(2), (_req, res) =>
      res.status(200).json({ ok: true })
    );
    miniApp.post('/logout-all', createLogoutAllRateLimiter(1), (_req, res) =>
      res.status(200).json({ ok: true })
    );

    const miniServer = await new Promise((resolve) => {
      const s = miniApp.listen(0, () => resolve(s));
    });
    try {
      const miniBase = `http://127.0.0.1:${miniServer.address().port}`;
      assert.equal((await fetch(`${miniBase}/refresh`, { method: 'POST' })).status, 200);
      assert.equal((await fetch(`${miniBase}/refresh`, { method: 'POST' })).status, 200);
      assert.equal((await fetch(`${miniBase}/refresh`, { method: 'POST' })).status, 429);

      // Logout & logout-all budgets remain completely unblocked during refresh burst
      assert.equal((await fetch(`${miniBase}/logout`, { method: 'POST' })).status, 200);
      assert.equal((await fetch(`${miniBase}/logout-all`, { method: 'POST' })).status, 200);
      assert.equal((await fetch(`${miniBase}/logout-all`, { method: 'POST' })).status, 429);
      assert.equal((await fetch(`${miniBase}/logout`, { method: 'POST' })).status, 200);
    } finally {
      await new Promise((resolve) => miniServer.close(resolve));
    }
  });

  it('compares CSRF tokens in constant time and handles mismatched lengths safely', () => {
    const token = generateCsrfToken();
    assert.equal(timingSafeTokenEqual(token, token), true);
    assert.equal(timingSafeTokenEqual(token, `${token}a`), false);
    assert.equal(timingSafeTokenEqual(token, '0'.repeat(64)), false);
    assert.equal(timingSafeTokenEqual('', ''), false);
    assert.equal(timingSafeTokenEqual(null, token), false);
  });

  it('allows safe HTTP methods without Origin or X-CSRF-Token in middleware', () => {
    const middleware = createCsrfMiddleware({
      alwaysEnforce: true,
      allowedOriginsResolver: () => ['http://localhost:5173'],
    });

    for (const method of ['GET', 'HEAD', 'OPTIONS']) {
      let calledWith;
      middleware({ method, headers: {} }, {}, (err) => {
        calledWith = err;
      });
      assert.equal(calledWith, undefined);
    }
  });
});

describe(
  'Phase 11C Stage 3.3 CSRF Protection & CORS Hardening Integration',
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

    async function registerSessionUser() {
      const res = await rawRequest('/api/auth/register', {
        method: 'POST',
        body: {
          name: 'CSRF Tester',
          email: TEST_EMAIL,
          phone: '9876543210',
          password: 'Password123',
        },
      });
      assert.equal(res.status, 201);
      return {
        accessToken: res.data.token,
        csrfToken: res.setCookies[env.CSRF_COOKIE_NAME].value,
        refreshToken: res.setCookies[env.REFRESH_COOKIE_NAME].value,
        sid: jwt.verify(res.data.token, process.env.JWT_SECRET, {
          algorithms: ['HS256'],
        }).sid,
      };
    }

    it('rejects missing or mismatched CSRF tokens on /api/auth/refresh without consuming the refresh token', async () => {
      const { refreshToken, csrfToken } = await registerSessionUser();
      const rtHash = hashRefreshToken(refreshToken);

      // 1. Missing X-CSRF-Token header
      const missingHeaderRes = await rawRequest('/api/auth/refresh', {
        method: 'POST',
        headers: { Origin: ALLOWED_ORIGIN },
        cookies: {
          [env.REFRESH_COOKIE_NAME]: refreshToken,
          [env.CSRF_COOKIE_NAME]: csrfToken,
        },
      });
      assert.equal(missingHeaderRes.status, 403);

      // 2. Missing CSRF cookie
      const missingCookieRes = await rawRequest('/api/auth/refresh', {
        method: 'POST',
        headers: {
          Origin: ALLOWED_ORIGIN,
          'X-CSRF-Token': csrfToken,
        },
        cookies: {
          [env.REFRESH_COOKIE_NAME]: refreshToken,
        },
      });
      assert.equal(missingCookieRes.status, 403);

      // 3. Mismatched X-CSRF-Token header
      const invalidHeaderRes = await rawRequest('/api/auth/refresh', {
        method: 'POST',
        headers: {
          Origin: ALLOWED_ORIGIN,
          'X-CSRF-Token': 'f'.repeat(64),
        },
        cookies: {
          [env.REFRESH_COOKIE_NAME]: refreshToken,
          [env.CSRF_COOKIE_NAME]: csrfToken,
        },
      });
      assert.equal(invalidHeaderRes.status, 403);

      // 3b. Forged/unsigned 64-hex random CSRF token matching header & cookie -> 403 before DB
      const unsignedToken = 'e'.repeat(64);
      const unsignedRes = await rawRequest('/api/auth/refresh', {
        method: 'POST',
        headers: {
          Origin: ALLOWED_ORIGIN,
          'X-CSRF-Token': unsignedToken,
        },
        cookies: {
          [env.REFRESH_COOKIE_NAME]: refreshToken,
          [env.CSRF_COOKIE_NAME]: unsignedToken,
        },
      });
      assert.equal(unsignedRes.status, 403);

      // 3c. Duplicate fitzone_csrf or fitzone_rt cookie headers rejected with 403
      const dupCsrfRes = await rawRequest('/api/auth/refresh', {
        method: 'POST',
        headers: {
          Origin: ALLOWED_ORIGIN,
          'X-CSRF-Token': csrfToken,
          Cookie: `${env.REFRESH_COOKIE_NAME}=${encodeURIComponent(refreshToken)}; ${env.CSRF_COOKIE_NAME}=${encodeURIComponent('attacker_csrf_value_1234')}; ${env.CSRF_COOKIE_NAME}=${encodeURIComponent(csrfToken)}`,
        },
      });
      assert.equal(dupCsrfRes.status, 403);

      const dupRtRes = await rawRequest('/api/auth/refresh', {
        method: 'POST',
        headers: {
          Origin: ALLOWED_ORIGIN,
          'X-CSRF-Token': csrfToken,
          Cookie: `${env.REFRESH_COOKIE_NAME}=${encodeURIComponent(refreshToken)}; ${env.REFRESH_COOKIE_NAME}=${encodeURIComponent('forged_rt')}; ${env.CSRF_COOKIE_NAME}=${encodeURIComponent(csrfToken)}`,
        },
      });
      assert.equal(dupRtRes.status, 403);

      // 3d. Cross-session signed CSRF cookie injection (Session A CSRF paired with Session B refresh cookie) -> 403 + rollback!
      const secondLogin = await rawRequest('/api/auth/login', {
        method: 'POST',
        body: { email: TEST_EMAIL, password: 'Password123' },
      });
      assert.equal(secondLogin.status, 200);
      const secondSessionCsrf = secondLogin.setCookies[env.CSRF_COOKIE_NAME].value;

      const crossSessionRes = await rawRequest('/api/auth/refresh', {
        method: 'POST',
        headers: {
          Origin: ALLOWED_ORIGIN,
          'X-CSRF-Token': secondSessionCsrf,
        },
        cookies: {
          [env.REFRESH_COOKIE_NAME]: refreshToken,
          [env.CSRF_COOKIE_NAME]: secondSessionCsrf,
        },
      });
      assert.equal(crossSessionRes.status, 403);
      assert.equal(
        crossSessionRes.setCookies[env.REFRESH_COOKIE_NAME],
        undefined
      );

      // Refresh token must still be unconsumed in MongoDB
      const untouched = await RefreshTokenRecord.findOne({ tokenHash: rtHash }).lean();
      assert.equal(untouched.usedAt, null);

      // 4. Valid Origin + double-submit CSRF token with JSON {} body (matching Axios) succeeds and rotates session cleanly
      const validRes = await rawRequest('/api/auth/refresh', {
        method: 'POST',
        body: {},
        headers: {
          Origin: ALLOWED_ORIGIN,
          'X-CSRF-Token': csrfToken,
        },
        cookies: {
          [env.REFRESH_COOKIE_NAME]: refreshToken,
          [env.CSRF_COOKIE_NAME]: csrfToken,
        },
      });
      assert.equal(validRes.status, 200);
      assert.ok(validRes.data.token);
      assert.ok(validRes.setCookies[env.REFRESH_COOKIE_NAME]?.value);
      assert.equal(
        validRes.headers.get('access-control-allow-origin'),
        ALLOWED_ORIGIN
      );
      assert.equal(
        validRes.headers.get('access-control-allow-credentials'),
        'true'
      );
    });

    it('enforces Origin check, Referer fallback, and rejects missing/null/spoofed Origins', async () => {
      const { refreshToken, csrfToken } = await registerSessionUser();

      // 1. Disallowed Origin rejected with 403 (CORS + CSRF)
      const evilOriginRes = await rawRequest('/api/auth/refresh', {
        method: 'POST',
        headers: {
          Origin: 'https://evil.example',
          'X-CSRF-Token': csrfToken,
        },
        cookies: {
          [env.REFRESH_COOKIE_NAME]: refreshToken,
          [env.CSRF_COOKIE_NAME]: csrfToken,
        },
      });
      assert.equal(evilOriginRes.status, 403);
      assert.equal(evilOriginRes.headers.get('access-control-allow-origin'), null);

      // 2. Spoofed subdomain suffix & null Origin rejected with 403
      const suffixSpoofRes = await rawRequest('/api/auth/refresh', {
        method: 'POST',
        headers: {
          Origin: `${ALLOWED_ORIGIN}.attacker.com`,
          'X-CSRF-Token': csrfToken,
        },
        cookies: {
          [env.REFRESH_COOKIE_NAME]: refreshToken,
          [env.CSRF_COOKIE_NAME]: csrfToken,
        },
      });
      assert.equal(suffixSpoofRes.status, 403);

      const nullOriginRes = await rawRequest('/api/auth/refresh', {
        method: 'POST',
        headers: {
          Origin: 'null',
          'X-CSRF-Token': csrfToken,
        },
        cookies: {
          [env.REFRESH_COOKIE_NAME]: refreshToken,
          [env.CSRF_COOKIE_NAME]: csrfToken,
        },
      });
      assert.equal(nullOriginRes.status, 403);

      // 2b. Origin containing path, query, fragment, trailing slash, or credentials -> 403
      for (const badOrigin of [
        `${ALLOWED_ORIGIN}/`,
        `${ALLOWED_ORIGIN}/dashboard`,
        `${ALLOWED_ORIGIN}?x=1`,
        `${ALLOWED_ORIGIN}#section`,
        `http://user:pass@${new URL(ALLOWED_ORIGIN).host}`,
      ]) {
        const strictRes = await rawRequest('/api/auth/refresh', {
          method: 'POST',
          headers: {
            Origin: badOrigin,
            'X-CSRF-Token': csrfToken,
          },
          cookies: {
            [env.REFRESH_COOKIE_NAME]: refreshToken,
            [env.CSRF_COOKIE_NAME]: csrfToken,
          },
        });
        assert.equal(strictRes.status, 403, `Expected 403 for Origin=${badOrigin}`);
      }

      // 2c. Empty-string Origin rejected with 403 via raw HTTP request (CORS & CSRF)
      const emptyOriginStatus = await new Promise((resolve, reject) => {
        const req = http.request(
          `${baseUrl}/api/auth/refresh`,
          {
            method: 'POST',
            headers: {
              Origin: '',
              'X-CSRF-Token': csrfToken,
              Cookie: `${env.REFRESH_COOKIE_NAME}=${encodeURIComponent(refreshToken)}; ${env.CSRF_COOKIE_NAME}=${encodeURIComponent(csrfToken)}`,
            },
          },
          (res) => {
            res.resume();
            res.on('end', () => resolve(res.statusCode));
          }
        );
        req.on('error', reject);
        req.end();
      });
      assert.equal(emptyOriginStatus, 403);

      // 3. Invalid Origin cannot be bypassed by valid Referer
      const badOriginGoodRefererRes = await rawRequest('/api/auth/refresh', {
        method: 'POST',
        headers: {
          Origin: 'https://evil.example',
          Referer: `${ALLOWED_ORIGIN}/dashboard`,
          'X-CSRF-Token': csrfToken,
        },
        cookies: {
          [env.REFRESH_COOKIE_NAME]: refreshToken,
          [env.CSRF_COOKIE_NAME]: csrfToken,
        },
      });
      assert.equal(badOriginGoodRefererRes.status, 403);

      // 4. Missing both Origin and Referer rejected with 403
      const missingBothRes = await rawRequest('/api/auth/refresh', {
        method: 'POST',
        headers: {
          'X-CSRF-Token': csrfToken,
        },
        cookies: {
          [env.REFRESH_COOKIE_NAME]: refreshToken,
          [env.CSRF_COOKIE_NAME]: csrfToken,
        },
      });
      assert.equal(missingBothRes.status, 403);

      // 5. Untrusted Referer fallback rejected with 403
      const badRefererRes = await rawRequest('/api/auth/refresh', {
        method: 'POST',
        headers: {
          Referer: 'https://evil.example/form.html',
          'X-CSRF-Token': csrfToken,
        },
        cookies: {
          [env.REFRESH_COOKIE_NAME]: refreshToken,
          [env.CSRF_COOKIE_NAME]: csrfToken,
        },
      });
      assert.equal(badRefererRes.status, 403);

      // 6. Trusted Referer fallback succeeds when Origin is absent and CSRF matches
      const goodRefererRes = await rawRequest('/api/auth/refresh', {
        method: 'POST',
        headers: {
          Referer: `${ALLOWED_ORIGIN}/dashboard/membership?plan=yearly`,
          'X-CSRF-Token': csrfToken,
        },
        cookies: {
          [env.REFRESH_COOKIE_NAME]: refreshToken,
          [env.CSRF_COOKIE_NAME]: csrfToken,
        },
      });
      assert.equal(goodRefererRes.status, 200);
      assert.ok(goodRefererRes.data.token);
    });

    it('protects cookie-authenticated /logout and /logout-all against CSRF while keeping session intact on rejection', async () => {
      const { accessToken, refreshToken, csrfToken, sid } =
        await registerSessionUser();

      // Cookie-authenticated /logout without X-CSRF-Token -> 403
      const logoutNoCsrf = await rawRequest('/api/auth/logout', {
        method: 'POST',
        headers: { Origin: ALLOWED_ORIGIN },
        cookies: {
          [env.REFRESH_COOKIE_NAME]: refreshToken,
          [env.CSRF_COOKIE_NAME]: csrfToken,
        },
      });
      assert.equal(logoutNoCsrf.status, 403);

      // Cookie-authenticated /logout with mismatched X-CSRF-Token -> 403 & session remains active
      const logoutWrongCsrf = await rawRequest('/api/auth/logout', {
        method: 'POST',
        headers: {
          Origin: ALLOWED_ORIGIN,
          'X-CSRF-Token': '0'.repeat(64),
        },
        cookies: {
          [env.REFRESH_COOKIE_NAME]: refreshToken,
          [env.CSRF_COOKIE_NAME]: csrfToken,
        },
      });
      assert.equal(logoutWrongCsrf.status, 403);

      // Cookie-authenticated /logout with untrusted Origin -> 403 & session remains active
      const logoutEvilOrigin = await rawRequest('/api/auth/logout', {
        method: 'POST',
        headers: {
          Origin: 'https://evil.example',
          'X-CSRF-Token': csrfToken,
        },
        cookies: {
          [env.REFRESH_COOKIE_NAME]: refreshToken,
          [env.CSRF_COOKIE_NAME]: csrfToken,
        },
      });
      assert.equal(logoutEvilOrigin.status, 403);

      // Bearer + cookie /logout-all with wrong X-CSRF-Token -> 403
      const logoutAllWrongCsrf = await rawRequest('/api/auth/logout-all', {
        method: 'POST',
        token: accessToken,
        headers: {
          Origin: ALLOWED_ORIGIN,
          'X-CSRF-Token': '0'.repeat(64),
        },
        cookies: {
          [env.REFRESH_COOKIE_NAME]: refreshToken,
          [env.CSRF_COOKIE_NAME]: csrfToken,
        },
      });
      assert.equal(logoutAllWrongCsrf.status, 403);

      // Session must still be active
      const activeSession = await RefreshSession.findOne({ sessionId: sid }).lean();
      assert.equal(activeSession.revokedAt, null);
      assert.equal(
        (await rawRequest('/api/auth/me', { token: accessToken })).status,
        200
      );

      // Cookie + Bearer /logout-all with valid CSRF + Referer fallback -> 200 & revokes session
      const validLogoutAll = await rawRequest('/api/auth/logout-all', {
        method: 'POST',
        token: accessToken,
        headers: {
          Referer: `${ALLOWED_ORIGIN}/dashboard/profile`,
          'X-CSRF-Token': csrfToken,
        },
        cookies: {
          [env.REFRESH_COOKIE_NAME]: refreshToken,
          [env.CSRF_COOKIE_NAME]: csrfToken,
        },
      });
      assert.equal(validLogoutAll.status, 200);
      assert.match(
        validLogoutAll.setCookies[env.REFRESH_COOKIE_NAME]?.raw || '',
        /Expires=Thu, 01 Jan 1970/i
      );

      const revokedSession = await RefreshSession.findOne({ sessionId: sid }).lean();
      assert.ok(revokedSession.revokedAt);
      assert.equal(revokedSession.revokedReason, 'logout_all');

      // Log in again and confirm cookie-only /logout with valid CSRF succeeds and clears both cookies
      const login2 = await rawRequest('/api/auth/login', {
        method: 'POST',
        body: { email: TEST_EMAIL, password: 'Password123' },
      });
      assert.equal(login2.status, 200);
      const rt2 = login2.setCookies[env.REFRESH_COOKIE_NAME].value;
      const csrf2 = login2.setCookies[env.CSRF_COOKIE_NAME].value;

      const validLogout = await rawRequest('/api/auth/logout', {
        method: 'POST',
        headers: {
          Origin: ALLOWED_ORIGIN,
          'X-CSRF-Token': csrf2,
        },
        cookies: {
          [env.REFRESH_COOKIE_NAME]: rt2,
          [env.CSRF_COOKIE_NAME]: csrf2,
        },
      });
      assert.equal(validLogout.status, 200);
      assert.match(
        validLogout.setCookies[env.REFRESH_COOKIE_NAME]?.raw || '',
        /Expires=Thu, 01 Jan 1970/i
      );
      assert.match(
        validLogout.setCookies[env.CSRF_COOKIE_NAME]?.raw || '',
        /Expires=Thu, 01 Jan 1970/i
      );

      // Log in again and confirm logout works even if 15m Bearer access token expired when valid fitzone_rt + CSRF are sent
      const login3 = await rawRequest('/api/auth/login', {
        method: 'POST',
        body: { email: TEST_EMAIL, password: 'Password123' },
      });
      assert.equal(login3.status, 200);
      const rt3 = login3.setCookies[env.REFRESH_COOKIE_NAME].value;
      const csrf3 = login3.setCookies[env.CSRF_COOKIE_NAME].value;
      const decoded3 = jwt.verify(login3.data.token, process.env.JWT_SECRET, {
        algorithms: ['HS256'],
      });
      const expiredBearer = jwt.sign(
        {
          sub: decoded3.sub,
          role: decoded3.role,
          tv: decoded3.tv,
          sid: decoded3.sid,
          type: 'access',
          exp: Math.floor(Date.now() / 1000) - 60,
        },
        process.env.JWT_SECRET,
        { algorithm: 'HS256' }
      );

      // Tampered/forged Bearer alongside cookies must still fail 401
      const forgedBearerLogout = await rawRequest('/api/auth/logout', {
        method: 'POST',
        token: `${expiredBearer}tamper`,
        headers: {
          Origin: ALLOWED_ORIGIN,
          'X-CSRF-Token': csrf3,
        },
        cookies: {
          [env.REFRESH_COOKIE_NAME]: rt3,
          [env.CSRF_COOKIE_NAME]: csrf3,
        },
      });
      assert.equal(forgedBearerLogout.status, 401);

      // Expired valid-signature Bearer WITHOUT refresh cookie must fail 401
      const expiredBearerOnlyLogout = await rawRequest('/api/auth/logout', {
        method: 'POST',
        token: expiredBearer,
      });
      assert.equal(expiredBearerOnlyLogout.status, 401);

      // Expired valid-signature Bearer WITH valid fitzone_rt + CSRF succeeds 200 and revokes session!
      const expiredBearerWithCookieLogout = await rawRequest('/api/auth/logout', {
        method: 'POST',
        token: expiredBearer,
        headers: {
          Origin: ALLOWED_ORIGIN,
          'X-CSRF-Token': csrf3,
        },
        cookies: {
          [env.REFRESH_COOKIE_NAME]: rt3,
          [env.CSRF_COOKIE_NAME]: csrf3,
        },
      });
      assert.equal(expiredBearerWithCookieLogout.status, 200);
      assert.match(
        expiredBearerWithCookieLogout.setCookies[env.REFRESH_COOKIE_NAME]?.raw || '',
        /Expires=Thu, 01 Jan 1970/i
      );
      const expiredLogoutSession = await RefreshSession.findOne({
        sessionId: decoded3.sid,
      }).lean();
      assert.ok(expiredLogoutSession.revokedAt);
      assert.equal(expiredLogoutSession.revokedReason, 'logout');
    });

    it('handles CORS preflight with credentials and X-CSRF-Token without wildcard, and rejects unknown origins', async () => {
      const allowedPreflight = await rawRequest('/api/auth/refresh', {
        method: 'OPTIONS',
        headers: {
          Origin: ALLOWED_ORIGIN,
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'Content-Type, Authorization, X-CSRF-Token',
        },
      });
      assert.equal(allowedPreflight.status, 204);
      assert.equal(
        allowedPreflight.headers.get('access-control-allow-origin'),
        ALLOWED_ORIGIN
      );
      assert.notEqual(
        allowedPreflight.headers.get('access-control-allow-origin'),
        '*'
      );
      assert.equal(
        allowedPreflight.headers.get('access-control-allow-credentials'),
        'true'
      );
      assert.match(
        allowedPreflight.headers.get('access-control-allow-headers') || '',
        /X-CSRF-Token/i
      );

      const blockedPreflight = await rawRequest('/api/auth/refresh', {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://rogue-site.example',
          'Access-Control-Request-Method': 'POST',
        },
      });
      assert.equal(blockedPreflight.status, 403);
      assert.equal(
        blockedPreflight.headers.get('access-control-allow-origin'),
        null
      );

      // Multi-origin CORS allowlist echoes ONLY the matched request origin and blocks others
      const multiOrigins = parseAllowedOrigins(
        'http://localhost:5173, https://app.fitzone.in/'
      );
      const multiApp = express();
      multiApp.use(cors(createCorsOptions(multiOrigins)));
      multiApp.get('/ping', (_req, res) => res.status(200).json({ ok: true }));
      multiApp.use(errorHandler);

      const multiServer = await new Promise((resolve) => {
        const s = multiApp.listen(0, () => resolve(s));
      });
      try {
        const multiBase = `http://127.0.0.1:${multiServer.address().port}`;
        const hitSecond = await fetch(`${multiBase}/ping`, {
          headers: { Origin: 'https://app.fitzone.in' },
        });
        assert.equal(hitSecond.status, 200);
        assert.equal(
          hitSecond.headers.get('access-control-allow-origin'),
          'https://app.fitzone.in'
        );
        assert.equal(
          hitSecond.headers.get('access-control-allow-credentials'),
          'true'
        );

        const hitUnlisted = await fetch(`${multiBase}/ping`, {
          headers: { Origin: 'https://other.fitzone.in' },
        });
        assert.equal(hitUnlisted.status, 403);
        assert.equal(hitUnlisted.headers.get('access-control-allow-origin'), null);
      } finally {
        await new Promise((resolve) => multiServer.close(resolve));
      }
    });

    it('preserves compatibility for safe methods (GET/HEAD) and exclusively Bearer-authenticated API endpoints without CSRF headers', async () => {
      const { accessToken } = await registerSessionUser();

      // Safe GET and HEAD requests with cookies attached do not require X-CSRF-Token
      const meRes = await rawRequest('/api/auth/me', {
        method: 'GET',
        token: accessToken,
        cookies: {
          [env.REFRESH_COOKIE_NAME]: 'dummy_rt',
          [env.CSRF_COOKIE_NAME]: 'dummy_csrf',
        },
      });
      assert.equal(meRes.status, 200);

      const headHealth = await fetch(`${baseUrl}/api/health`, { method: 'HEAD' });
      assert.equal(headHealth.status, 200);

      // Razorpay server-to-server webhook remains exempt from Origin/CSRF cookies
      const webhookRes = await rawRequest('/api/payments/webhook', {
        method: 'POST',
        body: { event: 'payment.captured' },
      });
      assert.notEqual(webhookRes.status, 403);

      // State-changing Bearer API route without cookies or X-CSRF-Token succeeds
      const profileUpdate = await rawRequest('/api/users/profile', {
        method: 'PUT',
        token: accessToken,
        body: { name: 'Bearer Compatible User' },
      });
      assert.equal(profileUpdate.status, 200);
      assert.equal(profileUpdate.data.user.name, 'Bearer Compatible User');

      // Bearer-only request with explicit untrusted Origin is still rejected with 403
      const bearerEvilOrigin = await rawRequest('/api/auth/logout-all', {
        method: 'POST',
        token: accessToken,
        headers: { Origin: 'https://evil.example' },
      });
      assert.equal(bearerEvilOrigin.status, 403);

      // Exclusively Bearer-authenticated /logout-all works without X-CSRF-Token or cookies
      const bearerOnlyLogoutAll = await rawRequest('/api/auth/logout-all', {
        method: 'POST',
        token: accessToken,
      });
      assert.equal(bearerOnlyLogoutAll.status, 200);

      // Log in again and verify exclusively Bearer-authenticated /logout works without X-CSRF-Token
      const secondLogin = await rawRequest('/api/auth/login', {
        method: 'POST',
        body: { email: TEST_EMAIL, password: 'Password123' },
      });
      assert.equal(secondLogin.status, 200);
      const bearerOnlyLogout = await rawRequest('/api/auth/logout', {
        method: 'POST',
        token: secondLogin.data.token,
      });
      assert.equal(bearerOnlyLogout.status, 200);
    });
  }
);
