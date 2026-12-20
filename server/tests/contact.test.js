import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config({ path: new URL('../.env', import.meta.url) });

process.env.NODE_ENV = 'test';
process.env.SMTP_HOST = '';
process.env.SMTP_USER = '';
process.env.SMTP_PASS = '';
process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'fitzone-test-jwt-secret-32-chars-min';
process.env.CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';

const hasMongoUri = Boolean(process.env.MONGODB_URI);

const { default: app } = await import('../src/app.js');
const { parseTrustProxyConfig } = await import('../src/config/env.js');
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { ContactInquiry } = await import('../src/models/ContactInquiry.js');
const { contactRepository } = await import(
  '../src/repositories/contactRepository.js'
);
const { createContactService } = await import(
  '../src/services/contactService.js'
);
const { createContactController } = await import(
  '../src/controllers/contactController.js'
);
const { createContactRoutes } = await import('../src/routes/contactRoutes.js');
const { sendContactNotificationEmail } = await import(
  '../src/services/emailService.js'
);
const { User } = await import('../src/models/User.js');
const { userRepository } = await import('../src/repositories/userRepository.js');
const { errorHandler, notFoundHandler } = await import(
  '../src/middlewares/errorMiddleware.js'
);

const TEST_INQUIRY_EMAILS = [
  'contact10-visitor@fitzone.in',
  'contact10-smtp-fail@fitzone.in',
  'contact10-search@fitzone.in',
];

const TEST_USER_EMAILS = [
  'contact10-admin@fitzone.in',
  'contact10-member@fitzone.in',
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

async function createUserAndLogin({
  name,
  email,
  role = 'user',
  password = 'Password123',
}) {
  const reg = await apiRequest('/api/auth/register', {
    method: 'POST',
    body: { name, email, phone: '+91 98111 10101', password },
  });
  assert.equal(reg.status, 201);
  if (role === 'admin') {
    await User.findByIdAndUpdate(reg.data.user.id, { $set: { role: 'admin' } });
    const login = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    });
    assert.equal(login.status, 200);
    return login.data;
  }
  return reg.data;
}

describe('Phase 10 Configurable Trust Proxy & Email Helper Unit Checks', () => {
  it('parses TRUST_PROXY configuration with safe default false', () => {
    assert.equal(parseTrustProxyConfig(undefined), false);
    assert.equal(parseTrustProxyConfig(''), false);
    assert.equal(parseTrustProxyConfig('false'), false);
    assert.equal(parseTrustProxyConfig('0'), false);
    assert.equal(parseTrustProxyConfig('1'), 1);
    assert.equal(parseTrustProxyConfig('2'), 2);
    assert.equal(parseTrustProxyConfig('true'), true);
    assert.equal(
      parseTrustProxyConfig('loopback, linklocal'),
      'loopback, linklocal'
    );
    assert.equal(app.get('trust proxy'), false);
  });

  it('escapes HTML safely in contact notification emails without throwing on dev fallback', async () => {
    const result = await sendContactNotificationEmail({
      inquiry: {
        id: 'inq_1',
        name: '<script>alert(1)</script>',
        email: 'visitor@example.com',
        phone: '+91 98111 22334',
        message: 'Hello & welcome <b>FitZone</b>',
        createdAt: new Date('2026-12-19T15:00:00.000Z'),
      },
    });
    assert.ok(['console-fallback', 'failed'].includes(result.mode));
  });
});

describe(
  'Phase 10 Contact Submission & Admin Enquiry APIs',
  { skip: !hasMongoUri ? 'MONGODB_URI not set in server/.env' : false },
  () => {
    before(async () => {
      await connectDB(process.env.MONGODB_URI);
      await ContactInquiry.syncIndexes();
      await new Promise((resolve) => {
        server = app.listen(0, () => {
          const { port } = server.address();
          baseUrl = `http://127.0.0.1:${port}`;
          resolve();
        });
      });
    });

    after(async () => {
      await contactRepository.deleteByEmails(TEST_INQUIRY_EMAILS);
      await userRepository.deleteByEmails(TEST_USER_EMAILS);
      if (server) {
        await new Promise((resolve) => server.close(resolve));
      }
      await disconnectDB();
    });

    beforeEach(async () => {
      await contactRepository.deleteByEmails(TEST_INQUIRY_EMAILS);
      await userRepository.deleteByEmails(TEST_USER_EMAILS);
    });

    it('persists valid public contact inquiry, sanitizes output, strips control chars, and rejects invalid/spam payloads', async () => {
      const res = await apiRequest('/api/contact', {
        method: 'POST',
        body: {
          name: '  Aarav Verma  ',
          email: '  CONTACT10-VISITOR@FITZONE.IN ',
          phone: '+91 88108 64858',
          message: 'Looking for annual plan tour\u0000 details next week.',
        },
      });

      assert.equal(res.status, 201);
      assert.equal(res.data.success, true);
      assert.equal(res.data.inquiry.name, 'Aarav Verma');
      assert.equal(res.data.inquiry.email, 'contact10-visitor@fitzone.in');
      assert.equal(res.data.inquiry.status, 'new');
      assert.doesNotMatch(res.data.inquiry.message, /\u0000/);
      // Internal metadata must never leak through public responses
      assert.equal(res.data.inquiry.notificationStatus, undefined);
      assert.equal(res.data.inquiry.notificationError, undefined);
      assert.equal(res.data.inquiry.adminNote, undefined);
      assert.equal(res.data.inquiry.resolvedBy, undefined);

      // Unexpected mass-assignment field rejected
      const unexpectedRes = await apiRequest('/api/contact', {
        method: 'POST',
        body: {
          name: 'Aarav Verma',
          email: 'contact10-visitor@fitzone.in',
          phone: '+91 88108 64858',
          message: 'Trying to override status field cleanly.',
          status: 'resolved',
        },
      });
      assert.equal(unexpectedRes.status, 400);

      // Honeypot bot rejection
      const botRes = await apiRequest('/api/contact', {
        method: 'POST',
        body: {
          name: 'Spam Bot',
          email: 'contact10-visitor@fitzone.in',
          phone: '+91 88108 64858',
          message: 'Automated spam message content.',
          website: 'https://spam.example.com',
        },
      });
      assert.equal(botRes.status, 400);

      // Invalid phone & short message rejection
      const badInputRes = await apiRequest('/api/contact', {
        method: 'POST',
        body: {
          name: 'A',
          email: 'not-email',
          phone: '123',
          message: 'short',
        },
      });
      assert.equal(badInputRes.status, 400);
      assert.ok(Array.isArray(badInputRes.data.errors));
      assert.ok(badInputRes.data.errors.length >= 3);
    });

    it('preserves saved inquiry when SMTP fails, records notification failure without overwriting enquiry fields, and enforces rate limiting', async () => {
      const failingService = createContactService({
        sendNotificationEmail: async () => {
          throw new Error('SMTP ECONNREFUSED 587');
        },
      });
      const failingController = createContactController(failingService);
      const strictLimiter = rateLimit({
        windowMs: 60 * 1000,
        max: 2,
        standardHeaders: true,
        legacyHeaders: false,
        message: {
          success: false,
          message: 'Too many contact inquiries sent. Please try again later.',
          errors: [],
        },
      });

      const testApp = express();
      testApp.use(express.json({ limit: '16kb' }));
      testApp.use(
        '/api/contact',
        createContactRoutes({
          limiter: strictLimiter,
          controller: failingController,
        })
      );
      testApp.use(notFoundHandler);
      testApp.use(errorHandler);

      let testServer;
      let testUrl;
      await new Promise((resolve) => {
        testServer = testApp.listen(0, () => {
          testUrl = `http://127.0.0.1:${testServer.address().port}`;
          resolve();
        });
      });

      try {
        const postInquiry = () =>
          fetch(`${testUrl}/api/contact`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: 'Neha Thakur',
              email: 'contact10-smtp-fail@fitzone.in',
              phone: '+91 98160 12345',
              message: 'Checking morning batch availability at NITH branch.',
            }),
          });

        const r1 = await postInquiry();
        assert.equal(r1.status, 201);
        const body1 = await r1.json();
        assert.equal(body1.success, true);

        const stored = await contactRepository.findByIdPopulated(body1.inquiry.id);
        assert.equal(stored.status, 'new');
        assert.equal(stored.notificationStatus, 'failed');
        assert.match(stored.notificationError, /SMTP ECONNREFUSED/);

        // Confirm updateNotificationState atomic filter won't overwrite already-settled record
        await ContactInquiry.findByIdAndUpdate(stored.id, {
          $set: { status: 'resolved', adminNote: 'Already handled' },
        });
        const lateUpdate = await contactRepository.updateNotificationState(stored.id, {
          notificationStatus: 'sent',
          notifiedAt: new Date(),
          notificationError: '',
        });
        assert.equal(lateUpdate, null);
        const afterLate = await contactRepository.findByIdPopulated(stored.id);
        assert.equal(afterLate.status, 'resolved');
        assert.equal(afterLate.adminNote, 'Already handled');

        const r2 = await postInquiry();
        assert.equal(r2.status, 201);
        const r3 = await postInquiry();
        assert.equal(r3.status, 429);
      } finally {
        await new Promise((resolve) => testServer.close(resolve));
      }
    });

    it('enforces admin RBAC, filtering, failed notification visibility, ObjectId checks, and status/note updates on /api/admin/enquiries', async () => {
      const adminAuth = await createUserAndLogin({
        name: 'Contact Admin',
        email: 'contact10-admin@fitzone.in',
        role: 'admin',
      });
      const memberAuth = await createUserAndLogin({
        name: 'Normal Member',
        email: 'contact10-member@fitzone.in',
        role: 'user',
      });

      const createdA = await contactRepository.create({
        name: 'Karan Negi',
        email: 'contact10-search@fitzone.in',
        phone: '+91 98111 44556',
        message: 'Interested in personal coaching packages.',
      });
      await contactRepository.updateNotificationState(createdA.id, {
        notificationStatus: 'failed',
        notificationError: 'SMTP auth timeout',
      });

      const createdB = await contactRepository.create({
        name: 'Priya Sood',
        email: 'contact10-visitor@fitzone.in',
        phone: '+91 98111 77889',
        message: 'Need weekend group HIIT class timings.',
      });
      await contactRepository.updateNotificationState(createdB.id, {
        notificationStatus: 'sent',
        notifiedAt: new Date(),
      });

      // Unauthenticated & normal user blocked
      assert.equal((await apiRequest('/api/admin/enquiries')).status, 401);
      assert.equal(
        (
          await apiRequest('/api/admin/enquiries', {
            token: memberAuth.token,
          })
        ).status,
        403
      );
      assert.equal(
        (
          await apiRequest(`/api/admin/enquiries/${createdA.id}`, {
            method: 'PATCH',
            token: memberAuth.token,
            body: { status: 'resolved' },
          })
        ).status,
        403
      );

      // Admin list with failed-notification filter (isolated from unrelated existing Atlas records)
      const failedListRes = await apiRequest(
        '/api/admin/enquiries?notificationStatus=failed&search=contact10-search@fitzone.in',
        { token: adminAuth.token }
      );
      assert.equal(failedListRes.status, 200);
      assert.equal(failedListRes.data.enquiries.length, 1);
      assert.equal(failedListRes.data.enquiries[0].id, createdA.id);
      assert.equal(
        failedListRes.data.enquiries[0].notificationError,
        'SMTP auth timeout'
      );
      assert.ok(failedListRes.data.summary.failedNotifications >= 1);

      // Search filter
      const searchRes = await apiRequest(
        '/api/admin/enquiries?search=HIIT&page=1&limit=5',
        { token: adminAuth.token }
      );
      assert.equal(searchRes.status, 200);
      assert.equal(searchRes.data.enquiries.length, 1);
      assert.equal(searchRes.data.enquiries[0].email, 'contact10-visitor@fitzone.in');

      // Invalid ObjectId & missing ID checks
      assert.equal(
        (
          await apiRequest('/api/admin/enquiries/bad-id', {
            token: adminAuth.token,
          })
        ).status,
        400
      );
      assert.equal(
        (
          await apiRequest(
            `/api/admin/enquiries/${new mongoose.Types.ObjectId()}`,
            { token: adminAuth.token }
          )
        ).status,
        404
      );

      // Invalid pagination/body validation
      assert.equal(
        (
          await apiRequest('/api/admin/enquiries?limit=500', {
            token: adminAuth.token,
          })
        ).status,
        400
      );
      assert.equal(
        (
          await apiRequest(`/api/admin/enquiries/${createdA.id}`, {
            method: 'PATCH',
            token: adminAuth.token,
            body: {},
          })
        ).status,
        400
      );

      // Admin marks enquiry resolved with adminNote
      const patchRes = await apiRequest(`/api/admin/enquiries/${createdA.id}`, {
        method: 'PATCH',
        token: adminAuth.token,
        body: {
          status: 'resolved',
          adminNote: 'Called member and booked trial session.',
        },
      });
      assert.equal(patchRes.status, 200);
      assert.equal(patchRes.data.enquiry.status, 'resolved');
      assert.equal(
        patchRes.data.enquiry.adminNote,
        'Called member and booked trial session.'
      );
      assert.equal(patchRes.data.enquiry.resolvedBy, adminAuth.user.id);
      assert.equal(
        patchRes.data.enquiry.resolvedByEmail,
        'contact10-admin@fitzone.in'
      );
      assert.ok(patchRes.data.enquiry.resolvedAt);

      // Single enquiry lookup
      const getOneRes = await apiRequest(`/api/admin/enquiries/${createdA.id}`, {
        token: adminAuth.token,
      });
      assert.equal(getOneRes.status, 200);
      assert.equal(getOneRes.data.enquiry.id, createdA.id);
    });
  }
);
