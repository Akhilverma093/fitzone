import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import mongoose from 'mongoose';

const { parseAuthCookieAndSessionConfig } = await import('../src/config/env.js');
const { RefreshSession } = await import('../src/models/RefreshSession.js');
const { RefreshTokenRecord } = await import(
  '../src/models/RefreshTokenRecord.js'
);
const {
  parseCookieHeader,
  getRefreshCookieOptions,
  getCsrfCookieOptions,
  setAuthCookies,
  clearAuthCookies,
  extractRefreshTokenFromRequest,
  extractCsrfCookieFromRequest,
} = await import('../src/utils/authCookies.js');

describe('Phase 11C Stage 3.1 Session Env Config & Auth Cookies', () => {
  it('parses auth session and cookie defaults cleanly and validates bounds', () => {
    const devCfg = parseAuthCookieAndSessionConfig({}, 'development');
    assert.equal(devCfg.jwtAccessExpiresIn, '15m');
    assert.equal(devCfg.refreshTokenTtlDays, 7);
    assert.equal(devCfg.refreshRememberTtlDays, 30);
    assert.equal(devCfg.adminRefreshTtlHours, 12);
    assert.equal(devCfg.maxActiveSessionsPerUser, 5);
    assert.equal(devCfg.refreshRetentionGraceDays, 7);
    assert.equal(devCfg.cookieSameSite, 'lax');
    assert.equal(devCfg.cookieSecure, false);
    assert.equal(devCfg.cookieDomain, '');
    assert.equal(devCfg.refreshCookieName, 'fitzone_rt');
    assert.equal(devCfg.csrfCookieName, 'fitzone_csrf');
    assert.equal(devCfg.refreshCookiePath, '/api/auth');

    const prodCfg = parseAuthCookieAndSessionConfig(
      {
        COOKIE_SAME_SITE: 'none',
        COOKIE_DOMAIN: '.fitzone.in',
        ADMIN_REFRESH_TTL_HOURS: '8',
      },
      'production'
    );
    assert.equal(prodCfg.cookieSameSite, 'none');
    assert.equal(prodCfg.cookieSecure, true);
    assert.equal(prodCfg.cookieDomain, '.fitzone.in');
    assert.equal(prodCfg.adminRefreshTtlHours, 8);

    assert.throws(
      () => parseAuthCookieAndSessionConfig({ COOKIE_SAME_SITE: 'invalid' }, 'development'),
      /Invalid COOKIE_SAME_SITE/
    );
    assert.throws(
      () =>
        parseAuthCookieAndSessionConfig(
          { COOKIE_SAME_SITE: 'none', COOKIE_SECURE: 'false' },
          'production'
        ),
      /FATAL: COOKIE_SAME_SITE=none requires COOKIE_SECURE=true in production/
    );
    assert.throws(
      () =>
        parseAuthCookieAndSessionConfig(
          { COOKIE_SAME_SITE: 'lax', COOKIE_SECURE: 'false' },
          'production'
        ),
      /FATAL: COOKIE_SECURE=true is required in production/
    );
    assert.throws(
      () =>
        getRefreshCookieOptions({
          config: { NODE_ENV: 'production', COOKIE_SECURE: false },
        }),
      /Secure cookies are required in production/
    );
    assert.throws(
      () =>
        parseAuthCookieAndSessionConfig(
          { REFRESH_TOKEN_TTL_DAYS: '0' },
          'development'
        ),
      /Invalid REFRESH_TOKEN_TTL_DAYS/
    );
    assert.throws(
      () =>
        parseAuthCookieAndSessionConfig(
          { COOKIE_DOMAIN: 'fitzone.in; path=/' },
          'development'
        ),
      /Invalid COOKIE_DOMAIN/
    );
  });

  it('sets, parses, extracts, and clears refresh/CSRF cookies with matching security attributes', () => {
    const prodConfig = {
      NODE_ENV: 'production',
      COOKIE_SAME_SITE: 'none',
      COOKIE_SECURE: true,
      COOKIE_DOMAIN: 'api.fitzone.in',
      REFRESH_COOKIE_NAME: 'fitzone_rt',
      CSRF_COOKIE_NAME: 'fitzone_csrf',
      REFRESH_COOKIE_PATH: '/api/auth',
    };

    const refreshOpts = getRefreshCookieOptions({
      maxAgeMs: 7 * 24 * 60 * 60 * 1000,
      config: prodConfig,
    });
    assert.equal(refreshOpts.httpOnly, true);
    assert.equal(refreshOpts.secure, true);
    assert.equal(refreshOpts.sameSite, 'none');
    assert.equal(refreshOpts.path, '/api/auth');
    assert.equal(refreshOpts.domain, 'api.fitzone.in');
    assert.equal(refreshOpts.maxAge, 7 * 24 * 60 * 60 * 1000);

    const csrfOpts = getCsrfCookieOptions({
      maxAgeMs: 7 * 24 * 60 * 60 * 1000,
      config: prodConfig,
    });
    assert.equal(csrfOpts.httpOnly, false);
    assert.equal(csrfOpts.secure, true);
    assert.equal(csrfOpts.sameSite, 'none');
    assert.equal(csrfOpts.path, '/');
    assert.equal(csrfOpts.domain, 'api.fitzone.in');

    const recordedSet = [];
    const recordedClear = [];
    const fakeRes = {
      cookie(name, value, options) {
        recordedSet.push({ name, value, options });
      },
      clearCookie(name, options) {
        recordedClear.push({ name, options });
      },
    };

    setAuthCookies(fakeRes, {
      refreshToken: 'rt_sample_secret',
      csrfToken: 'csrf_sample_secret',
      maxAgeMs: 3600_000,
      config: prodConfig,
    });
    assert.equal(recordedSet.length, 2);
    assert.equal(recordedSet[0].name, 'fitzone_rt');
    assert.equal(recordedSet[0].options.httpOnly, true);
    assert.equal(recordedSet[1].name, 'fitzone_csrf');
    assert.equal(recordedSet[1].options.httpOnly, false);

    clearAuthCookies(fakeRes, { config: prodConfig });
    assert.equal(recordedClear.length, 2);
    assert.deepEqual(recordedClear[0], {
      name: 'fitzone_rt',
      options: {
        httpOnly: true,
        secure: true,
        sameSite: 'none',
        path: '/api/auth',
        domain: 'api.fitzone.in',
      },
    });
    assert.deepEqual(recordedClear[1], {
      name: 'fitzone_csrf',
      options: {
        httpOnly: false,
        secure: true,
        sameSite: 'none',
        path: '/',
        domain: 'api.fitzone.in',
      },
    });

    const parsedCookies = parseCookieHeader(
      'other=1; fitzone_rt=abc%2B123; fitzone_csrf=csrf_xyz; malformed'
    );
    assert.deepEqual(parsedCookies, {
      other: '1',
      fitzone_rt: 'abc+123',
      fitzone_csrf: 'csrf_xyz',
    });

    const req = {
      headers: {
        cookie: 'fitzone_rt=token_from_header; fitzone_csrf=csrf_from_header',
      },
    };
    assert.equal(
      extractRefreshTokenFromRequest(req, { config: prodConfig }),
      'token_from_header'
    );
    assert.equal(
      extractCsrfCookieFromRequest(req, { config: prodConfig }),
      'csrf_from_header'
    );
  });
});

describe('Phase 11C Stage 3.1 RefreshSession & RefreshTokenRecord Models', () => {
  it('validates RefreshSession constraints, defaults, and TTL/query indexes', async () => {
    const userId = new mongoose.Types.ObjectId();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const purgeAt = new Date(expiresAt.getTime() + 7 * 24 * 60 * 60 * 1000);

    const validSession = new RefreshSession({
      sessionId: crypto.randomUUID(),
      userId,
      tokenFamily: crypto.randomUUID(),
      tokenVersionSnapshot: 0,
      userAgent: 'Mozilla/5.0',
      ipAddress: '127.0.0.1',
      createdAt: now,
      lastUsedAt: now,
      expiresAt,
      purgeAt,
    });
    await validSession.validate();
    assert.equal(validSession.revokedAt, null);
    assert.equal(validSession.revokedReason, '');
    assert.equal(validSession.currentTokenHash, null);
    assert.equal(validSession.rotationCount, 0);
    assert.equal(RefreshSession.schema.path('currentTokenHash').options.select, false);
    assert.equal(
      RefreshSession.schema.path('previousTokenHashes').options.select,
      false
    );

    const invalidSession = new RefreshSession({
      sessionId: crypto.randomUUID(),
      userId,
      tokenFamily: crypto.randomUUID(),
      tokenVersionSnapshot: -1,
      revokedReason: 'not_a_real_reason',
      createdAt: now,
      expiresAt: new Date(now.getTime() - 1000),
      purgeAt,
    });
    await assert.rejects(
      () => invalidSession.validate(),
      (err) => {
        assert.ok(err.errors.tokenVersionSnapshot);
        assert.ok(err.errors.revokedReason);
        assert.ok(err.errors.expiresAt);
        return true;
      }
    );

    const indexes = RefreshSession.schema.indexes();
    assert.ok(
      indexes.some(([keys]) => keys.userId === 1 && keys.revokedAt === 1 && keys.expiresAt === -1)
    );
    assert.ok(
      indexes.some(
        ([keys]) =>
          keys.userId === 1 &&
          keys.tokenVersionSnapshot === 1 &&
          keys.revokedAt === 1 &&
          keys.expiresAt === -1
      )
    );
    assert.ok(
      indexes.some(([keys]) => keys.tokenFamily === 1 && keys.revokedAt === 1)
    );
    assert.ok(
      indexes.some(
        ([keys, opts]) =>
          keys.currentTokenHash === 1 &&
          opts?.unique === true &&
          opts?.partialFilterExpression?.currentTokenHash?.$type === 'string'
      )
    );
    assert.ok(indexes.some(([keys]) => keys.previousTokenHashes === 1));
    assert.ok(
      indexes.some(
        ([keys, opts]) => keys.purgeAt === 1 && opts?.expireAfterSeconds === 0
      )
    );
  });

  it('validates RefreshTokenRecord constraints, hidden tokenHash, and TTL/family indexes', async () => {
    const userId = new mongoose.Types.ObjectId();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const purgeAt = new Date(expiresAt.getTime() + 7 * 24 * 60 * 60 * 1000);
    const hash = crypto.createHash('sha256').update('raw-secret').digest('hex');

    const validRecord = new RefreshTokenRecord({
      tokenHash: hash,
      sessionId: crypto.randomUUID(),
      tokenFamily: crypto.randomUUID(),
      userId,
      createdAt: now,
      expiresAt,
      purgeAt,
    });
    await validRecord.validate();
    assert.equal(validRecord.usedAt, null);
    assert.equal(validRecord.revokedAt, null);
    assert.equal(RefreshTokenRecord.schema.path('tokenHash').options.select, false);
    assert.equal(
      RefreshTokenRecord.schema.path('rotatedFromHash').options.select,
      false
    );

    const invalidRecord = new RefreshTokenRecord({
      userId,
      createdAt: now,
      expiresAt: new Date(now.getTime() - 1000),
    });
    await assert.rejects(
      () => invalidRecord.validate(),
      (err) => {
        assert.ok(err.errors.tokenHash);
        assert.ok(err.errors.sessionId);
        assert.ok(err.errors.tokenFamily);
        assert.ok(err.errors.expiresAt);
        assert.ok(err.errors.purgeAt);
        return true;
      }
    );

    const indexes = RefreshTokenRecord.schema.indexes();
    assert.ok(
      indexes.some(
        ([keys]) => keys.sessionId === 1 && keys.usedAt === 1 && keys.revokedAt === 1
      )
    );
    assert.ok(
      indexes.some(([keys]) => keys.tokenFamily === 1 && keys.revokedAt === 1)
    );
    assert.ok(indexes.some(([keys]) => keys.userId === 1 && keys.revokedAt === 1));
    assert.ok(
      indexes.some(
        ([keys, opts]) => keys.rotatedFromHash === 1 && opts?.sparse === true
      )
    );
    assert.ok(
      indexes.some(
        ([keys, opts]) => keys.purgeAt === 1 && opts?.expireAfterSeconds === 0
      )
    );
  });
});
