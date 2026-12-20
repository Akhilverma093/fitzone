import nodemailer from 'nodemailer';
import {
  env,
  isValidEmailAddress,
  parseSmtpConfig,
  validateSmtpState,
} from '../config/env.js';

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeEmailHeaderValue(value) {
  return String(value ?? '')
    .replace(/[\r\n\u0000-\u001F\u007F]+/g, ' ')
    .trim();
}

export function sanitizeSmtpErrorMessage(err, smtpConfig = {}) {
  const code = String(err?.code || '').toUpperCase();
  const responseCode = Number(err?.responseCode || 0);
  const rawMessage = String(err?.message || '');
  const rawResponse = String(err?.response || '');
  const combined = `${rawMessage} ${rawResponse}`;

  if (responseCode === 525 || /unauthorized ip/i.test(combined)) {
    return 'SMTP server rejected this host IP (525 Unauthorized IP). Whitelist the server IP in your SMTP provider.';
  }

  if (
    code === 'EAUTH' ||
    responseCode === 535 ||
    /invalid login|authentication failed|535\b/i.test(combined)
  ) {
    return 'SMTP authentication failed. Verify SMTP credentials.';
  }

  if (
    ['ETIMEDOUT', 'ESOCKET', 'ECONNECTION', 'ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EHOSTUNREACH'].includes(
      code
    ) ||
    /timeout|timed out|connect|ECONNREFUSED|ENOTFOUND/i.test(rawMessage)
  ) {
    return 'SMTP connection failed or timed out.';
  }

  let cleaned = rawMessage;
  if (smtpConfig.pass) {
    cleaned = cleaned.split(smtpConfig.pass).join('[REDACTED]');
  }
  if (smtpConfig.user) {
    cleaned = cleaned.split(smtpConfig.user).join('[REDACTED]');
  }
  cleaned = cleaned
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, 240);

  return cleaned || 'SMTP email delivery failed.';
}

function formatSubmissionDate(createdAt) {
  const dateObj = createdAt ? new Date(createdAt) : new Date();
  const safeDate = Number.isNaN(dateObj.getTime()) ? new Date() : dateObj;
  const formatted = new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(safeDate);
  return {
    formatted: `${formatted} IST`,
    iso: safeDate.toISOString(),
  };
}

function sanitizeDashboardUrl(clientUrl) {
  const base = String(clientUrl || 'http://localhost:5173')
    .trim()
    .replace(/\/+$/, '');
  return `${base}/admin/enquiries`;
}

export function buildContactNotificationEmail({
  inquiry,
  recipient,
  from,
  clientUrl,
}) {
  const submitted = formatSubmissionDate(inquiry?.createdAt);
  const adminEnquiriesUrl = sanitizeDashboardUrl(clientUrl);

  const safeNameHeader = sanitizeEmailHeaderValue(inquiry?.name || 'Visitor');
  const safeEmailHeader = sanitizeEmailHeaderValue(inquiry?.email || '');
  const safeInquiryId = String(inquiry?.id || '');
  const safeStatus = String(inquiry?.status || 'new');

  const text = [
    'FITZONE — NEW CUSTOMER ENQUIRY',
    '================================',
    '',
    `Submitted At: ${submitted.formatted} (${submitted.iso})`,
    `Inquiry ID: ${safeInquiryId}`,
    `Status: ${safeStatus}`,
    '',
    'Visitor Details:',
    `- Name: ${inquiry?.name || ''}`,
    `- Email: ${inquiry?.email || ''}`,
    `- Phone: ${inquiry?.phone || ''}`,
    '',
    'Enquiry Message:',
    inquiry?.message || '',
    '',
    `Review & respond in the Admin Dashboard: ${adminEnquiriesUrl}`,
  ].join('\n');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>New FitZone Customer Enquiry</title>
</head>
<body style="margin:0;padding:0;background-color:#0b0b0f;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#f4f4f5;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#0b0b0f;width:100%;">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px;background-color:#141418;border:1px solid #27272a;border-radius:10px;overflow:hidden;">
          <tr>
            <td style="padding:22px 24px;background-color:#111115;border-bottom:1px solid #27272a;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td>
                    <span style="display:inline-block;background-color:#b6ff00;color:#0b0b0f;font-weight:800;font-size:13px;letter-spacing:1.4px;padding:5px 10px;border-radius:4px;">FITZONE</span>
                  </td>
                  <td align="right" style="color:#a1a1aa;font-size:12px;letter-spacing:0.6px;text-transform:uppercase;">
                    Admin Alert
                  </td>
                </tr>
              </table>
              <h1 style="margin:16px 0 6px 0;font-size:22px;line-height:1.25;color:#ffffff;font-weight:700;">
                New Customer Enquiry
              </h1>
              <p style="margin:0;font-size:14px;line-height:1.5;color:#a1a1aa;">
                A visitor submitted a message through the FitZone Contact page on <strong style="color:#e4e4e7;">${escapeHtml(submitted.formatted)}</strong>.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:22px 24px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;background-color:#0e0e12;border:1px solid #27272a;border-radius:8px;">
                <tr>
                  <td style="padding:11px 14px;border-bottom:1px solid #27272a;color:#a1a1aa;font-size:12px;text-transform:uppercase;letter-spacing:0.5px;width:32%;">Visitor Name</td>
                  <td style="padding:11px 14px;border-bottom:1px solid #27272a;color:#ffffff;font-size:14px;font-weight:600;word-break:break-word;">${escapeHtml(inquiry?.name)}</td>
                </tr>
                <tr>
                  <td style="padding:11px 14px;border-bottom:1px solid #27272a;color:#a1a1aa;font-size:12px;text-transform:uppercase;letter-spacing:0.5px;">Email Address</td>
                  <td style="padding:11px 14px;border-bottom:1px solid #27272a;color:#b6ff00;font-size:14px;word-break:break-word;">${escapeHtml(inquiry?.email)}</td>
                </tr>
                <tr>
                  <td style="padding:11px 14px;border-bottom:1px solid #27272a;color:#a1a1aa;font-size:12px;text-transform:uppercase;letter-spacing:0.5px;">Phone Number</td>
                  <td style="padding:11px 14px;border-bottom:1px solid #27272a;color:#ffffff;font-size:14px;word-break:break-word;">${escapeHtml(inquiry?.phone)}</td>
                </tr>
                <tr>
                  <td style="padding:11px 14px;border-bottom:1px solid #27272a;color:#a1a1aa;font-size:12px;text-transform:uppercase;letter-spacing:0.5px;">Submission Date</td>
                  <td style="padding:11px 14px;border-bottom:1px solid #27272a;color:#e4e4e7;font-size:14px;">${escapeHtml(submitted.formatted)}</td>
                </tr>
                <tr>
                  <td style="padding:11px 14px;color:#a1a1aa;font-size:12px;text-transform:uppercase;letter-spacing:0.5px;">Reference ID</td>
                  <td style="padding:11px 14px;color:#d4d4d8;font-size:13px;font-family:monospace;word-break:break-all;">${escapeHtml(safeInquiryId)}</td>
                </tr>
              </table>

              <div style="margin-top:20px;">
                <p style="margin:0 0 8px 0;font-size:12px;font-weight:700;color:#a1a1aa;text-transform:uppercase;letter-spacing:0.6px;">
                  Enquiry Message
                </p>
                <div style="padding:14px 16px;background-color:#0e0e12;border:1px solid #27272a;border-left:3px solid #b6ff00;border-radius:6px;color:#f4f4f5;font-size:14px;line-height:1.6;white-space:pre-wrap;word-break:break-word;">${escapeHtml(inquiry?.message)}</div>
              </div>

              <div style="margin-top:24px;">
                <a href="${escapeHtml(adminEnquiriesUrl)}" style="display:inline-block;background-color:#b6ff00;color:#0b0b0f;text-decoration:none;font-weight:700;font-size:14px;padding:12px 20px;border-radius:6px;">
                  Open Admin Enquiries Dashboard
                </a>
                <p style="margin:10px 0 0 0;font-size:12px;line-height:1.5;color:#71717a;word-break:break-all;">
                  Dashboard link: ${escapeHtml(adminEnquiriesUrl)}
                </p>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:14px 24px;background-color:#111115;border-top:1px solid #27272a;font-size:12px;color:#71717a;">
              FitZone Gym &amp; Performance Club • Hamirpur, Himachal Pradesh • Automated Admin Notification
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return {
    from,
    to: recipient,
    ...(safeEmailHeader ? { replyTo: safeEmailHeader } : {}),
    subject: `New FitZone Contact Inquiry from ${safeNameHeader}`,
    text,
    html,
  };
}

export function createEmailService({
  config = env,
  createTransport = nodemailer.createTransport,
} = {}) {
  let cachedTransporter = null;
  let cachedSignature = '';
  const inFlightInquiryIds = new Set();

  function resolveConfig() {
    const smtp = parseSmtpConfig({
      SMTP_HOST: config.SMTP_HOST,
      SMTP_PORT: config.SMTP_PORT,
      SMTP_USER: config.SMTP_USER,
      SMTP_PASS: config.SMTP_PASS,
      SMTP_FROM: config.SMTP_FROM,
      ADMIN_NOTIFICATION_EMAIL: config.ADMIN_NOTIFICATION_EMAIL,
      CONTACT_NOTIFICATION_EMAIL: config.CONTACT_NOTIFICATION_EMAIL,
      ADMIN_EMAIL: config.ADMIN_EMAIL,
      SMTP_CONNECTION_TIMEOUT_MS: config.SMTP_CONNECTION_TIMEOUT_MS,
      SMTP_GREETING_TIMEOUT_MS: config.SMTP_GREETING_TIMEOUT_MS,
      SMTP_SOCKET_TIMEOUT_MS: config.SMTP_SOCKET_TIMEOUT_MS,
    });
    const nodeEnv = config.NODE_ENV || 'development';
    const state = validateSmtpState(smtp, nodeEnv);
    return { smtp, nodeEnv, state };
  }

  function getActiveTransporter(smtp, state) {
    if (!state.canSend) {
      return null;
    }

    const signature = [
      smtp.host,
      smtp.port,
      smtp.user,
      smtp.connectionTimeoutMs,
      smtp.greetingTimeoutMs,
      smtp.socketTimeoutMs,
    ].join('|');

    if (cachedTransporter && cachedSignature === signature) {
      return cachedTransporter;
    }

    cachedTransporter = createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.port === 465,
      auth: {
        user: smtp.user,
        pass: smtp.pass,
      },
      connectionTimeout: smtp.connectionTimeoutMs,
      greetingTimeout: smtp.greetingTimeoutMs,
      socketTimeout: smtp.socketTimeoutMs,
    });
    cachedSignature = signature;
    return cachedTransporter;
  }

  return {
    async sendPasswordResetEmail({ to, name, resetUrl }) {
      const { smtp, nodeEnv, state } = resolveConfig();
      const activeTransporter = getActiveTransporter(smtp, state);

      if (!activeTransporter) {
        if (state.fallbackAllowed) {
          if (nodeEnv !== 'test') {
            console.info(
              `[FitZone Email Dev Fallback] Password reset link generated for ${to}`
            );
          }
          return { delivered: false, mode: 'console-fallback' };
        }
        throw new Error(state.error || 'SMTP transport unavailable.');
      }

      try {
        await activeTransporter.sendMail({
          from: smtp.from,
          to: sanitizeEmailHeaderValue(to),
          subject: 'Reset your FitZone account password',
          text: `Hi ${name},\n\nUse the link below to reset your FitZone password (valid for 15 minutes):\n${resetUrl}\n\nIf you did not request this, you can safely ignore this email.`,
          html: `<p>Hi ${escapeHtml(name)},</p><p>Click the link below to reset your FitZone password (valid for 15 minutes):</p><p><a href="${escapeHtml(resetUrl)}">${escapeHtml(resetUrl)}</a></p><p>If you did not request this, you can safely ignore this email.</p>`,
        });
      } catch (err) {
        throw new Error(sanitizeSmtpErrorMessage(err, smtp));
      }

      return { delivered: true, mode: 'smtp' };
    },

    async sendContactNotificationEmail({ inquiry }) {
      if (inquiry?.notificationStatus === 'sent' || inquiry?.notifiedAt) {
        return { delivered: true, mode: 'already-sent' };
      }

      const inquiryKey = inquiry?.id ? String(inquiry.id) : '';
      if (inquiryKey && inFlightInquiryIds.has(inquiryKey)) {
        return {
          delivered: false,
          mode: 'duplicate-skipped',
          error: 'Notification delivery already in progress for this inquiry.',
        };
      }

      if (inquiryKey) {
        inFlightInquiryIds.add(inquiryKey);
      }

      try {
        const { smtp, nodeEnv, state } = resolveConfig();
        const recipient = smtp.adminNotificationEmail;

        if (!recipient || !isValidEmailAddress(recipient)) {
          return {
            delivered: false,
            mode: 'failed',
            error: 'No valid admin notification email configured.',
          };
        }

        const activeTransporter = getActiveTransporter(smtp, state);
        if (!activeTransporter) {
          if (state.fallbackAllowed) {
            if (nodeEnv !== 'test') {
              console.info(
                `[FitZone Email Dev Fallback] Contact inquiry ${inquiryKey || 'new'} queued for ${recipient}`
              );
            }
            return { delivered: false, mode: 'console-fallback' };
          }
          return {
            delivered: false,
            mode: 'failed',
            error: state.error || 'SMTP configuration is incomplete or invalid.',
          };
        }

        const mailPayload = buildContactNotificationEmail({
          inquiry,
          recipient,
          from: smtp.from,
          clientUrl: config.CLIENT_URL,
        });

        try {
          await activeTransporter.sendMail(mailPayload);
          return { delivered: true, mode: 'smtp' };
        } catch (err) {
          const safeError = sanitizeSmtpErrorMessage(err, smtp);
          if (nodeEnv !== 'test') {
            console.error(
              `[FitZone Email Error] Inquiry ${inquiryKey || 'unknown'}: ${safeError}`
            );
          }
          return {
            delivered: false,
            mode: 'failed',
            error: safeError,
          };
        }
      } finally {
        if (inquiryKey) {
          inFlightInquiryIds.delete(inquiryKey);
        }
      }
    },
  };
}

const defaultEmailService = createEmailService();

export const sendPasswordResetEmail = (args) =>
  defaultEmailService.sendPasswordResetEmail(args);

export const sendContactNotificationEmail = (args) =>
  defaultEmailService.sendContactNotificationEmail(args);
