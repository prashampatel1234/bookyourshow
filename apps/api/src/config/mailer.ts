import nodemailer from 'nodemailer';
import { env } from './env.js';

// One SMTP transport for every email the API sends itself (OTP codes, and the
// outbox fallback when Kafka is unavailable). Dev defaults: MailHog on :1025.
// Production: Brevo (smtp-relay.brevo.com:587, STARTTLS) with SMTP_USER/SMTP_PASS.
export const mailer = nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  secure: env.SMTP_PORT === 465, // implicit TLS only on 465; 587 upgrades via STARTTLS
  ...(env.SMTP_USER && env.SMTP_PASS ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } } : {}),
});

// Must be a sender verified with the SMTP provider (Brevo rejects others)
export const MAIL_FROM = { name: env.SMTP_FROM_NAME, address: env.SMTP_FROM_EMAIL };

// Names and titles come from users and TMDB: escape everything placed in HTML
export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
