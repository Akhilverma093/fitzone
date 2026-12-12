import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

let transporter = null;

function getTransporter() {
  if (transporter) return transporter;
  if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS) {
    return null;
  }
  transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    auth: {
      user: env.SMTP_USER,
      pass: env.SMTP_PASS,
    },
  });
  return transporter;
}

export async function sendPasswordResetEmail({ to, name, resetUrl }) {
  const activeTransporter = getTransporter();

  if (!activeTransporter) {
    if (env.NODE_ENV !== 'test') {
      console.info(
        `[FitZone Email Dev Fallback] Password reset link for ${to}: ${resetUrl}`
      );
    }
    return { delivered: false, mode: 'console-fallback' };
  }

  await activeTransporter.sendMail({
    from: env.SMTP_FROM,
    to,
    subject: 'Reset your FitZone account password',
    text: `Hi ${name},\n\nUse the link below to reset your FitZone password (valid for 15 minutes):\n${resetUrl}\n\nIf you did not request this, you can safely ignore this email.`,
    html: `<p>Hi ${name},</p><p>Click the link below to reset your FitZone password (valid for 15 minutes):</p><p><a href="${resetUrl}">${resetUrl}</a></p><p>If you did not request this, you can safely ignore this email.</p>`,
  });

  return { delivered: true, mode: 'smtp' };
}
