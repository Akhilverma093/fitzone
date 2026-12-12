import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import bcrypt from 'bcrypt';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'fitzone-test-jwt-secret-32-chars-min';
process.env.CLIENT_URL = 'http://localhost:5173';

const { default: app } = await import('../src/app.js');
const { userRepository } = await import('../src/repositories/userRepository.js');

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

before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(async () => {
  await userRepository.clearAll();
});

describe('Phase 4 Authentication & RBAC API', () => {
  it('returns healthy status on /api/health', async () => {
    const { status, data } = await apiRequest('/api/health');
    assert.equal(status, 200);
    assert.equal(data.success, true);
    assert.equal(data.status, 'ok');
  });

  it('registers a user, hashes password with bcrypt, prevents role escalation, and rejects duplicates', async () => {
    const res = await apiRequest('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Arjun Mehta',
        email: 'Arjun@FitZone.in',
        phone: '+91 98450 12345',
        password: 'Password123',
        role: 'admin',
      },
    });

    assert.equal(res.status, 201);
    assert.equal(res.data.success, true);
    assert.ok(res.data.token);
    assert.equal(res.data.user.email, 'arjun@fitzone.in');
    assert.equal(res.data.user.role, 'user');
    assert.equal(res.data.user.passwordHash, undefined);
    assert.equal(res.data.user.password, undefined);

    const stored = await userRepository.findByEmail('arjun@fitzone.in');
    assert.ok(stored.passwordHash.startsWith('$2'));
    assert.notEqual(stored.passwordHash, 'Password123');
    assert.equal(await bcrypt.compare('Password123', stored.passwordHash), true);

    const dupRes = await apiRequest('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Arjun Duplicate',
        email: 'arjun@fitzone.in',
        password: 'Password123',
      },
    });
    assert.equal(dupRes.status, 409);
    assert.equal(dupRes.data.success, false);
  });

  it('returns 400 validation errors for invalid registration payloads', async () => {
    const res = await apiRequest('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'A',
        email: 'not-an-email',
        password: 'short',
      },
    });

    assert.equal(res.status, 400);
    assert.equal(res.data.success, false);
    assert.ok(Array.isArray(res.data.errors) && res.data.errors.length >= 2);
  });

  it('authenticates valid user, rejects invalid credentials and inactive users', async () => {
    await apiRequest('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Priya Nair',
        email: 'priya@fitzone.in',
        password: 'StrongPass1',
      },
    });

    const badPass = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { email: 'priya@fitzone.in', password: 'WrongPassword1' },
    });
    assert.equal(badPass.status, 401);

    const unknownUser = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { email: 'nobody@fitzone.in', password: 'StrongPass1' },
    });
    assert.equal(unknownUser.status, 401);

    const goodLogin = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { email: 'priya@fitzone.in', password: 'StrongPass1' },
    });
    assert.equal(goodLogin.status, 200);
    assert.ok(goodLogin.data.token);
    assert.equal(goodLogin.data.user.email, 'priya@fitzone.in');

    const stored = await userRepository.findByEmail('priya@fitzone.in');
    await userRepository.updateById(stored.id, { isActive: false });

    const inactiveLogin = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { email: 'priya@fitzone.in', password: 'StrongPass1' },
    });
    assert.equal(inactiveLogin.status, 403);
  });

  it('enforces JWT authentication on protected routes and logout', async () => {
    const noToken = await apiRequest('/api/auth/me');
    assert.equal(noToken.status, 401);

    const badToken = await apiRequest('/api/protected-check', {
      token: 'invalid.jwt.token',
    });
    assert.equal(badToken.status, 401);

    const reg = await apiRequest('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Rohan Kulkarni',
        email: 'rohan@fitzone.in',
        password: 'Password99',
      },
    });

    const meRes = await apiRequest('/api/auth/me', { token: reg.data.token });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.data.user.email, 'rohan@fitzone.in');

    const logoutRes = await apiRequest('/api/auth/logout', {
      method: 'POST',
      token: reg.data.token,
    });
    assert.equal(logoutRes.status, 200);
    assert.equal(logoutRes.data.success, true);
  });

  it('enforces role-based authorization between user and admin', async () => {
    const userReg = await apiRequest('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Regular Member',
        email: 'member@fitzone.in',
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
      email: 'admin@fitzone.in',
      passwordHash: adminHash,
      role: 'admin',
    });

    const adminLogin = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@fitzone.in', password: 'AdminPass123' },
    });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.data.user.role, 'admin');

    const allowed = await apiRequest('/api/admin/access-check', {
      token: adminLogin.data.token,
    });
    assert.equal(allowed.status, 200);
    assert.equal(allowed.data.user.role, 'admin');
  });

  it('handles forgot password and single-use reset password tokens securely', async () => {
    await apiRequest('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Kavya Menon',
        email: 'kavya@fitzone.in',
        password: 'OldPassword1',
      },
    });

    // Non-existent email still returns generic 200 (no enumeration)
    const unknownForgot = await apiRequest('/api/auth/forgot-password', {
      method: 'POST',
      body: { email: 'unknown@fitzone.in' },
    });
    assert.equal(unknownForgot.status, 200);

    const forgotRes = await apiRequest('/api/auth/forgot-password', {
      method: 'POST',
      body: { email: 'kavya@fitzone.in' },
    });
    assert.equal(forgotRes.status, 200);

    const rawResetToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto
      .createHash('sha256')
      .update(rawResetToken)
      .digest('hex');

    const stored = await userRepository.findByEmail('kavya@fitzone.in');
    assert.ok(stored.resetPasswordToken);
    await userRepository.updateById(stored.id, {
      resetPasswordToken: tokenHash,
      resetPasswordExpires: Date.now() + 60_000,
    });

    const badReset = await apiRequest('/api/auth/reset-password/invalidtoken12345678', {
      method: 'POST',
      body: { password: 'NewPassword1' },
    });
    assert.equal(badReset.status, 400);

    const resetRes = await apiRequest(`/api/auth/reset-password/${rawResetToken}`, {
      method: 'POST',
      body: { password: 'NewPassword1' },
    });
    assert.equal(resetRes.status, 200);

    // Token cannot be reused
    const reuseRes = await apiRequest(`/api/auth/reset-password/${rawResetToken}`, {
      method: 'POST',
      body: { password: 'AnotherPassword1' },
    });
    assert.equal(reuseRes.status, 400);

    // Old password fails, new password succeeds
    const oldLogin = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { email: 'kavya@fitzone.in', password: 'OldPassword1' },
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { email: 'kavya@fitzone.in', password: 'NewPassword1' },
    });
    assert.equal(newLogin.status, 200);
  });
});
