import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

const { parseSmtpConfig, validateSmtpState, isValidEmailAddress } = await import(
  '../src/config/env.js'
);
const {
  createEmailService,
  buildContactNotificationEmail,
  escapeHtml,
  sanitizeEmailHeaderValue,
  sanitizeSmtpErrorMessage,
} = await import('../src/services/emailService.js');
const { createContactService } = await import(
  '../src/services/contactService.js'
);

function createInMemoryContactRepo(seed = []) {
  const store = new Map(seed.map((item) => [item.id, { ...item }]));
  let seq = 1;

  return {
    async create({ name, email, phone, message }) {
      const id = `inq_test_${seq++}`;
      const doc = {
        id,
        name,
        email,
        phone,
        message,
        status: 'new',
        adminNote: '',
        notificationStatus: 'pending',
        notificationError: '',
        notifiedAt: null,
        createdAt: new Date('2026-12-19T16:15:00.000Z'),
      };
      store.set(id, doc);
      return { ...doc };
    },
    async updateNotificationState(
      id,
      { notificationStatus, notifiedAt = null, notificationError = '' }
    ) {
      const existing = store.get(id);
      if (!existing || existing.notificationStatus !== 'pending') {
        return null;
      }
      const updated = {
        ...existing,
        notificationStatus,
        notifiedAt,
        notificationError: String(notificationError || '').slice(0, 300),
      };
      store.set(id, updated);
      return { ...updated };
    },
    getSnapshot(id) {
      return store.get(id) ? { ...store.get(id) } : null;
    },
  };
}

describe('Phase 10E Brevo SMTP Config, Templates & Reliability', () => {
  it('validates SMTP configuration safely for Brevo, partial credentials, ports, and recipient priority', () => {
    const brevo = parseSmtpConfig({
      SMTP_HOST: 'smtp-relay.brevo.com',
      SMTP_PORT: '587',
      SMTP_USER: 'brevo-login@smtp-brevo.com',
      SMTP_PASS: 'xkeysib-test-secret',
      SMTP_FROM: 'FitZone <no-reply@fitzone.in>',
      ADMIN_NOTIFICATION_EMAIL: 'adminfitzone234@gmail.com',
      ADMIN_EMAIL: 'fallback@fitzone.in',
    });

    assert.equal(brevo.host, 'smtp-relay.brevo.com');
    assert.equal(brevo.port, 587);
    assert.equal(brevo.adminNotificationEmail, 'adminfitzone234@gmail.com');
    assert.equal(brevo.connectionTimeoutMs, 10000);
    assert.equal(validateSmtpState(brevo, 'production').status, 'ready');
    assert.equal(isValidEmailAddress(brevo.adminNotificationEmail), true);

    const partial = parseSmtpConfig({
      SMTP_HOST: 'smtp-relay.brevo.com',
      SMTP_PORT: '587',
      SMTP_USER: 'user@brevo.com',
      SMTP_PASS: '',
    });
    const partialState = validateSmtpState(partial, 'development');
    assert.equal(partialState.status, 'invalid');
    assert.equal(partialState.canSend, false);
    assert.equal(partialState.fallbackAllowed, false);

    const badPort = parseSmtpConfig({
      SMTP_HOST: 'smtp-relay.brevo.com',
      SMTP_PORT: 'not-a-port',
      SMTP_USER: 'user@brevo.com',
      SMTP_PASS: 'secret',
    });
    assert.equal(validateSmtpState(badPort, 'development').status, 'invalid');

    const empty = parseSmtpConfig({});
    assert.equal(validateSmtpState(empty, 'development').fallbackAllowed, true);
    assert.equal(validateSmtpState(empty, 'production').fallbackAllowed, false);
  });

  it('delivers contact notification email over SMTP and updates notificationStatus to sent', async () => {
    const transportConfigs = [];
    const sentPayloads = [];

    const emailSvc = createEmailService({
      config: {
        NODE_ENV: 'production',
        CLIENT_URL: 'https://fitzone.example.com',
        SMTP_HOST: 'smtp-relay.brevo.com',
        SMTP_PORT: 587,
        SMTP_USER: 'brevo-user',
        SMTP_PASS: 'brevo-super-secret',
        SMTP_FROM: 'FitZone <alerts@fitzone.in>',
        ADMIN_NOTIFICATION_EMAIL: 'adminfitzone234@gmail.com',
      },
      createTransport: (opts) => {
        transportConfigs.push(opts);
        return {
          async sendMail(mail) {
            sentPayloads.push(mail);
            return { messageId: '<msg_1@brevo>' };
          },
        };
      },
    });

    const repo = createInMemoryContactRepo();
    const contactSvc = createContactService({
      contactRepo: repo,
      sendNotificationEmail: emailSvc.sendContactNotificationEmail,
    });

    const res = await contactSvc.submitInquiry({
      name: 'Rohan Sharma',
      email: 'rohan@example.com',
      phone: '+91 98111 22334',
      message: 'Interested in yearly strength training membership.',
    });

    assert.equal(res.inquiry.email, 'rohan@example.com');
    const saved = repo.getSnapshot(res.inquiry.id);
    assert.equal(saved.notificationStatus, 'sent');
    assert.ok(saved.notifiedAt instanceof Date);
    assert.equal(saved.notificationError, '');

    assert.equal(transportConfigs.length, 1);
    assert.equal(transportConfigs[0].host, 'smtp-relay.brevo.com');
    assert.equal(transportConfigs[0].port, 587);
    assert.equal(transportConfigs[0].secure, false);
    assert.equal(transportConfigs[0].connectionTimeout, 10000);
    assert.equal(transportConfigs[0].greetingTimeout, 10000);
    assert.equal(transportConfigs[0].socketTimeout, 15000);

    assert.equal(sentPayloads.length, 1);
    assert.equal(sentPayloads[0].to, 'adminfitzone234@gmail.com');
    assert.equal(sentPayloads[0].from, 'FitZone <alerts@fitzone.in>');
    assert.equal(sentPayloads[0].replyTo, 'rohan@example.com');
    assert.match(sentPayloads[0].html, /New Customer Enquiry/);
    assert.match(sentPayloads[0].html, /FITZONE/);
    assert.match(sentPayloads[0].html, /max-width:600px/);
    assert.match(
      sentPayloads[0].html,
      /https:\/\/fitzone\.example\.com\/admin\/enquiries/
    );
    assert.doesNotMatch(sentPayloads[0].html, /brevo-super-secret/);
  });

  it('persists inquiry and marks failed without leaking credentials on SMTP authentication error', async () => {
    const emailSvc = createEmailService({
      config: {
        NODE_ENV: 'production',
        CLIENT_URL: 'http://localhost:5173',
        SMTP_HOST: 'smtp-relay.brevo.com',
        SMTP_PORT: 465,
        SMTP_USER: 'brevo-user',
        SMTP_PASS: 'TOP_SECRET_KEY_VALUE',
        SMTP_FROM: 'FitZone <no-reply@fitzone.in>',
        ADMIN_NOTIFICATION_EMAIL: 'adminfitzone234@gmail.com',
      },
      createTransport: (opts) => {
        assert.equal(opts.secure, true);
        return {
          async sendMail() {
            const err = new Error(
              '535 5.7.8 Authentication failed using TOP_SECRET_KEY_VALUE'
            );
            err.code = 'EAUTH';
            err.responseCode = 535;
            throw err;
          },
        };
      },
    });

    const repo = createInMemoryContactRepo();
    const contactSvc = createContactService({
      contactRepo: repo,
      sendNotificationEmail: emailSvc.sendContactNotificationEmail,
    });

    const res = await contactSvc.submitInquiry({
      name: 'Auth Failure Test',
      email: 'visitor@example.com',
      phone: '+91 98111 55555',
      message: 'Inquiry should remain saved even if SMTP authentication fails.',
    });

    const saved = repo.getSnapshot(res.inquiry.id);
    assert.equal(saved.status, 'new');
    assert.equal(saved.notificationStatus, 'failed');
    assert.equal(
      saved.notificationError,
      'SMTP authentication failed. Verify SMTP credentials.'
    );
    assert.doesNotMatch(saved.notificationError, /TOP_SECRET_KEY_VALUE/);
  });

  it('persists inquiry and records safe failure on SMTP connection timeout', async () => {
    const emailSvc = createEmailService({
      config: {
        NODE_ENV: 'production',
        CLIENT_URL: 'http://localhost:5173',
        SMTP_HOST: 'smtp-relay.brevo.com',
        SMTP_PORT: 587,
        SMTP_USER: 'brevo-user',
        SMTP_PASS: 'SECRET_TOKEN',
        SMTP_FROM: 'FitZone <no-reply@fitzone.in>',
        ADMIN_NOTIFICATION_EMAIL: 'adminfitzone234@gmail.com',
      },
      createTransport: () => ({
        async sendMail() {
          const err = new Error('Connection timeout connecting to smtp-relay.brevo.com');
          err.code = 'ETIMEDOUT';
          throw err;
        },
      }),
    });

    const repo = createInMemoryContactRepo();
    const contactSvc = createContactService({
      contactRepo: repo,
      sendNotificationEmail: emailSvc.sendContactNotificationEmail,
    });

    const res = await contactSvc.submitInquiry({
      name: 'Timeout Test',
      email: 'timeout@example.com',
      phone: '+91 98111 66666',
      message: 'Testing connection timeout handling on inquiry submission.',
    });

    const saved = repo.getSnapshot(res.inquiry.id);
    assert.equal(saved.notificationStatus, 'failed');
    assert.equal(saved.notificationError, 'SMTP connection failed or timed out.');
    assert.equal(
      sanitizeSmtpErrorMessage({
        code: 'EAUTH',
        responseCode: 525,
        response: '525 5.7.1 Unauthorized IP address',
      }),
      'SMTP server rejected this host IP (525 Unauthorized IP). Whitelist the server IP in your SMTP provider.'
    );
    assert.equal(
      sanitizeSmtpErrorMessage(
        { message: 'Unexpected error with SECRET_TOKEN and brevo-user' },
        { pass: 'SECRET_TOKEN', user: 'brevo-user' }
      ),
      'Unexpected error with [REDACTED] and [REDACTED]'
    );
  });

  it('handles missing SMTP credentials using dev_fallback in non-production and failed in production', async () => {
    const devSvc = createEmailService({
      config: {
        NODE_ENV: 'development',
        ADMIN_NOTIFICATION_EMAIL: 'adminfitzone234@gmail.com',
      },
    });
    const devRepo = createInMemoryContactRepo();
    const devContactSvc = createContactService({
      contactRepo: devRepo,
      sendNotificationEmail: devSvc.sendContactNotificationEmail,
    });

    const devRes = await devContactSvc.submitInquiry({
      name: 'Dev Fallback',
      email: 'dev@example.com',
      phone: '+91 98111 77777',
      message: 'Dev fallback test when SMTP is unconfigured.',
    });
    assert.equal(
      devRepo.getSnapshot(devRes.inquiry.id).notificationStatus,
      'dev_fallback'
    );

    const prodSvc = createEmailService({
      config: {
        NODE_ENV: 'production',
        ADMIN_NOTIFICATION_EMAIL: 'adminfitzone234@gmail.com',
      },
    });
    const prodRepo = createInMemoryContactRepo();
    const prodContactSvc = createContactService({
      contactRepo: prodRepo,
      sendNotificationEmail: prodSvc.sendContactNotificationEmail,
    });

    const prodRes = await prodContactSvc.submitInquiry({
      name: 'Prod Missing SMTP',
      email: 'prod@example.com',
      phone: '+91 98111 88888',
      message: 'Production should fail safely when SMTP credentials are absent.',
    });
    const prodSaved = prodRepo.getSnapshot(prodRes.inquiry.id);
    assert.equal(prodSaved.notificationStatus, 'failed');
    assert.equal(prodSaved.notificationError, 'SMTP credentials are not configured.');
  });

  it('prevents duplicate notification attempts for already-sent and concurrent requests', async () => {
    let sendCount = 0;
    let releaseSend;
    const sendGate = new Promise((resolve) => {
      releaseSend = resolve;
    });

    const emailSvc = createEmailService({
      config: {
        NODE_ENV: 'production',
        SMTP_HOST: 'smtp-relay.brevo.com',
        SMTP_PORT: 587,
        SMTP_USER: 'brevo-user',
        SMTP_PASS: 'brevo-pass',
        SMTP_FROM: 'FitZone <no-reply@fitzone.in>',
        ADMIN_NOTIFICATION_EMAIL: 'adminfitzone234@gmail.com',
      },
      createTransport: () => ({
        async sendMail() {
          sendCount += 1;
          await sendGate;
          return { messageId: '<msg_once>' };
        },
      }),
    });

    const inquiry = {
      id: 'inq_concurrent_1',
      name: 'Concurrent Visitor',
      email: 'concurrent@example.com',
      phone: '+91 98111 99999',
      message: 'Testing duplicate notification prevention.',
      notificationStatus: 'pending',
      createdAt: new Date(),
    };

    const p1 = emailSvc.sendContactNotificationEmail({ inquiry });
    const p2 = emailSvc.sendContactNotificationEmail({ inquiry });
    releaseSend();
    const [r1, r2] = await Promise.all([p1, p2]);

    assert.equal(sendCount, 1);
    assert.equal(r1.delivered, true);
    assert.equal(r1.mode, 'smtp');
    assert.equal(r2.delivered, false);
    assert.equal(r2.mode, 'duplicate-skipped');

    const alreadySentRes = await emailSvc.sendContactNotificationEmail({
      inquiry: { ...inquiry, notificationStatus: 'sent', notifiedAt: new Date() },
    });
    assert.equal(alreadySentRes.delivered, true);
    assert.equal(alreadySentRes.mode, 'already-sent');
    assert.equal(sendCount, 1);
  });

  it('escapes HTML and prevents header injection in email content without exposing admin notes', () => {
    assert.equal(
      escapeHtml(`<script>alert("xss")</script> & 'test'`),
      '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;test&#39;'
    );
    assert.equal(
      sanitizeEmailHeaderValue("user@example.com\r\nBcc: evil@attacker.com"),
      'user@example.com Bcc: evil@attacker.com'
    );

    const built = buildContactNotificationEmail({
      inquiry: {
        id: 'inq_xss_1',
        name: '<img src=x onerror=alert(1)>\r\nBcc: evil@example.com',
        email: 'visitor@example.com\r\nCc: steal@example.com',
        phone: '+91 98111 00000',
        message: '<b>Injected</b> & "quoted" \'message\'',
        adminNote: 'CONFIDENTIAL_INTERNAL_ADMIN_NOTE',
        createdAt: new Date('2026-12-19T16:00:00.000Z'),
      },
      recipient: 'adminfitzone234@gmail.com',
      from: 'FitZone <no-reply@fitzone.in>',
      clientUrl: 'https://fitzone.in',
    });

    assert.equal(built.subject.includes('\n'), false);
    assert.equal(built.subject.includes('\r'), false);
    assert.equal(built.replyTo.includes('\n'), false);
    assert.doesNotMatch(built.html, /<img src=x/);
    assert.doesNotMatch(built.html, /<b>Injected<\/b>/);
    assert.match(built.html, /&lt;img src=x onerror=alert\(1\)&gt;/);
    assert.match(built.html, /&lt;b&gt;Injected&lt;\/b&gt; &amp; &quot;quoted&quot; &#39;message&#39;/);
    assert.doesNotMatch(built.html, /CONFIDENTIAL_INTERNAL_ADMIN_NOTE/);
    assert.doesNotMatch(built.text, /CONFIDENTIAL_INTERNAL_ADMIN_NOTE/);
  });
});
