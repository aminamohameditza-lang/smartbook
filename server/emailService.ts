/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import nodemailer from 'nodemailer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const IS_TEST_ENV = process.env.VITEST === 'true' || process.env.NODE_ENV === 'test';
const DATA_DIR = IS_TEST_ENV
  ? path.resolve(os.tmpdir(), `milemarket-vitest-data-${process.env.VITEST_POOL_ID || process.pid}`)
  : path.resolve(PROJECT_ROOT, 'data');
const OUTBOUND_EMAILS_PATH = path.resolve(DATA_DIR, 'outbound_emails.json');

export interface EmailAttachment {
  filename: string;
  content: Buffer | Uint8Array | string;
  contentType?: string;
}

export interface OutboundEmailRecord {
  id: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  sentAt: string;
  provider: 'smtp' | 'resend' | 'simulated-dev';
  status: 'sent' | 'failed' | 'simulated';
  error?: string;
  attachments?: Array<{ filename: string; sizeBytes: number; contentType?: string }>;
}

// In-memory queue of recent outbound emails for rapid testing & auditing
const recentEmails: OutboundEmailRecord[] = [];

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    } catch {}
  }
}

function persistOutboundEmail(record: OutboundEmailRecord): void {
  ensureDataDir();
  recentEmails.unshift(record);
  if (recentEmails.length > 100) {
    recentEmails.length = 100;
  }
  try {
    fs.writeFileSync(OUTBOUND_EMAILS_PATH, JSON.stringify(recentEmails.slice(0, 50), null, 2), 'utf-8');
  } catch (err) {
    console.warn('[EmailService] Note writing outbound emails log:', err);
  }
}

export function getRecentOutboundEmails(): OutboundEmailRecord[] {
  return [...recentEmails];
}

export function getLastEmailFor(email: string): OutboundEmailRecord | null {
  const clean = (email || '').trim().toLowerCase();
  return recentEmails.find(e => e.to.toLowerCase() === clean) || null;
}

export function clearOutboundEmailHistory(): void {
  recentEmails.length = 0;
  try {
    if (fs.existsSync(OUTBOUND_EMAILS_PATH)) {
      fs.unlinkSync(OUTBOUND_EMAILS_PATH);
    }
  } catch {}
}

export interface EmailDeliveryConfig {
  configured: boolean;
  provider: 'smtp' | 'resend' | 'simulated-dev';
  fromEmail: string;
  fromName: string;
  host?: string;
  port?: number;
}

export function getEmailConfigStatus(): EmailDeliveryConfig {
  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail = process.env.SMTP_FROM?.trim() || process.env.EMAIL_FROM?.trim() || 'security@milemarket.co.tz';
  const fromName = process.env.SMTP_FROM_NAME?.trim() || process.env.EMAIL_FROM_NAME?.trim() || 'milemarket Security';

  if (resendKey) {
    return {
      configured: true,
      provider: 'resend',
      fromEmail,
      fromName
    };
  }

  if (smtpHost && smtpUser && smtpPass) {
    return {
      configured: true,
      provider: 'smtp',
      fromEmail,
      fromName,
      host: smtpHost,
      port: Number(process.env.SMTP_PORT) || 587
    };
  }

  return {
    configured: false,
    provider: 'simulated-dev',
    fromEmail,
    fromName
  };
}

/**
 * Core email dispatcher supporting SMTP, Resend API, and simulated dev logging
 */
export async function sendEmail(options: {
  to: string;
  subject: string;
  html: string;
  text: string;
  attachments?: EmailAttachment[];
}): Promise<{ success: boolean; provider: string; messageId?: string; error?: string }> {
  const cleanTo = (options.to || '').trim().toLowerCase();
  const config = getEmailConfigStatus();
  const recordId = `eml_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const attachmentSummary = options.attachments?.map(att => ({
    filename: att.filename,
    sizeBytes: Buffer.isBuffer(att.content) ? att.content.length : (att.content ? Buffer.from(att.content as any).length : 0),
    contentType: att.contentType
  }));

  // 1. SMTP Delivery
  if (config.provider === 'smtp') {
    try {
      const port = Number(process.env.SMTP_PORT) || 587;
      const secure = process.env.SMTP_SECURE === 'true' || port === 465;
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port,
        secure,
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS
        },
        tls: {
          rejectUnauthorized: process.env.NODE_ENV === 'production'
        }
      });

      const info = (await transporter.sendMail({
        from: `"${config.fromName}" <${config.fromEmail}>`,
        to: cleanTo,
        subject: options.subject,
        text: options.text,
        html: options.html,
        attachments: options.attachments?.map(att => ({
          filename: att.filename,
          content: Buffer.isBuffer(att.content) ? att.content : Buffer.from(att.content as any),
          contentType: att.contentType
        }))
      })) as any;

      const record: OutboundEmailRecord = {
        id: recordId,
        to: cleanTo,
        subject: options.subject,
        html: options.html,
        text: options.text,
        sentAt: new Date().toISOString(),
        provider: 'smtp',
        status: 'sent',
        attachments: attachmentSummary
      };
      persistOutboundEmail(record);
      console.log(`[EmailService] SMTP email sent to ${cleanTo} (ID: ${info?.messageId})`);
      return { success: true, provider: 'smtp', messageId: info?.messageId };
    } catch (err: any) {
      console.error(`[EmailService] SMTP delivery failed for ${cleanTo}:`, err?.message || err);
      const record: OutboundEmailRecord = {
        id: recordId,
        to: cleanTo,
        subject: options.subject,
        html: options.html,
        text: options.text,
        sentAt: new Date().toISOString(),
        provider: 'smtp',
        status: 'failed',
        error: err?.message,
        attachments: attachmentSummary
      };
      persistOutboundEmail(record);
      // Fallback to simulated delivery in dev so workflow is uninterrupted
      if (process.env.NODE_ENV !== 'production') {
        return { success: true, provider: 'simulated-dev (fallback)', messageId: recordId };
      }
      return { success: false, provider: 'smtp', error: err?.message || 'SMTP delivery failed' };
    }
  }

  // 2. Resend Delivery
  if (config.provider === 'resend' && process.env.RESEND_API_KEY) {
    try {
      const resendAttachments = options.attachments?.map(att => ({
        filename: att.filename,
        content: Buffer.isBuffer(att.content)
          ? att.content.toString('base64')
          : Buffer.from(att.content as any).toString('base64')
      }));

      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${process.env.RESEND_API_KEY.trim()}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: `${config.fromName} <${config.fromEmail}>`,
          to: [cleanTo],
          subject: options.subject,
          html: options.html,
          text: options.text,
          ...(resendAttachments && resendAttachments.length > 0 ? { attachments: resendAttachments } : {})
        })
      });

      const data = await res.json();
      if (res.ok) {
        const record: OutboundEmailRecord = {
          id: recordId,
          to: cleanTo,
          subject: options.subject,
          html: options.html,
          text: options.text,
          sentAt: new Date().toISOString(),
          provider: 'resend',
          status: 'sent',
          attachments: attachmentSummary
        };
        persistOutboundEmail(record);
        return { success: true, provider: 'resend', messageId: data.id };
      } else {
        throw new Error(data.message || 'Resend API returned an error');
      }
    } catch (err: any) {
      console.error(`[EmailService] Resend delivery failed for ${cleanTo}:`, err?.message || err);
      const record: OutboundEmailRecord = {
        id: recordId,
        to: cleanTo,
        subject: options.subject,
        html: options.html,
        text: options.text,
        sentAt: new Date().toISOString(),
        provider: 'resend',
        status: 'failed',
        error: err?.message,
        attachments: attachmentSummary
      };
      persistOutboundEmail(record);
      if (process.env.NODE_ENV !== 'production') {
        return { success: true, provider: 'simulated-dev (fallback)', messageId: recordId };
      }
      return { success: false, provider: 'resend', error: err?.message };
    }
  }

  // 3. Simulated Development Delivery (Standard Fallback)
  const record: OutboundEmailRecord = {
    id: recordId,
    to: cleanTo,
    subject: options.subject,
    html: options.html,
    text: options.text,
    sentAt: new Date().toISOString(),
    provider: 'simulated-dev',
    status: 'simulated',
    attachments: attachmentSummary
  };
  persistOutboundEmail(record);
  console.log(`[EmailService:Simulated] Delivered to "${cleanTo}" - "${options.subject}" (with ${options.attachments?.length || 0} attachments)`);
  return { success: true, provider: 'simulated-dev', messageId: recordId };
}

/**
 * Super Admin Verification Email Template
 */
export function buildVerificationEmail(params: {
  name: string;
  verificationUrl: string;
  expiresInHours: number;
}): { subject: string; html: string; text: string } {
  const subject = 'Verify Your Super Administrator Account - milemarket Smart Business';

  const text = `Hello ${params.name},

Thank you for registering as a Super Administrator on the milemarket Smart Business Management System.

Please verify your email address by opening the following link in your browser:
${params.verificationUrl}

This verification link will expire in ${params.expiresInHours} hours and can only be used once.

If you did not create this account, please disregard this email or contact security@milemarket.co.tz immediately.

Best regards,
milemarket Security Team
Dar es Salaam, Tanzania`;

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>${subject}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f6f5f3; margin: 0; padding: 24px; color: #1e293b; }
    .container { max-width: 580px; margin: 0 auto; background: #ffffff; border-radius: 16px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
    .header { background: #0f172a; padding: 32px 28px; text-align: left; }
    .header h1 { margin: 0; font-size: 20px; font-weight: 700; color: #ffffff; letter-spacing: -0.02em; }
    .header p { margin: 4px 0 0 0; color: #94a3b8; font-size: 13px; }
    .content { padding: 32px 28px; line-height: 1.6; }
    .btn { display: inline-block; background-color: #0f172a; color: #ffffff !important; padding: 14px 28px; font-size: 14px; font-weight: 600; text-decoration: none; border-radius: 10px; margin: 20px 0; }
    .callout { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 16px; font-size: 12px; color: #64748b; margin-top: 24px; }
    .footer { padding: 20px 28px; border-top: 1px solid #f1f5f9; font-size: 12px; color: #94a3b8; text-align: center; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div style="font-size: 11px; text-transform: uppercase; color: #f59e0b; font-weight: 700; margin-bottom: 6px;">milemarket · Smart Business</div>
      <h1>Super Administrator Verification</h1>
      <p>Confirm your email address to activate your business workspace</p>
    </div>
    <div class="content">
      <p>Hello <strong>${escapeHtml(params.name)}</strong>,</p>
      <p>Thank you for registering on milemarket Smart Business Management System. To complete your Super Administrator onboarding and protect your workspace, please verify your email address below.</p>
      
      <div style="text-align: center; margin: 28px 0;">
        <a href="${params.verificationUrl}" class="btn" target="_blank" rel="noopener noreferrer">Verify Email Address</a>
      </div>

      <p style="font-size: 13px; color: #64748b;">Or copy and paste this link into your browser:</p>
      <p style="font-size: 12px; word-break: break-all; color: #0284c7; background: #f0f9ff; padding: 10px 12px; border-radius: 8px;">${params.verificationUrl}</p>

      <div class="callout">
        <strong>Security Notice:</strong> This single-use link expires in <strong>${params.expiresInHours} hours</strong>. If you did not create a milemarket account, no action is required and you can safely ignore this message.
      </div>
    </div>
    <div class="footer">
      &copy; ${new Date().getFullYear()} milemarket · Smart Business Tanzania. All rights reserved.
    </div>
  </div>
</body>
</html>`;

  return { subject, html, text };
}

/**
 * Password Reset Email Template
 */
export function buildPasswordResetEmail(params: {
  name: string;
  resetUrl: string;
  expiresInMinutes: number;
}): { subject: string; html: string; text: string } {
  const subject = 'Password Reset Request - milemarket Smart Business';

  const text = `Hello ${params.name},

A password reset request was submitted for your milemarket Smart Business Management System account.

To choose a new password, open this secure link in your browser:
${params.resetUrl}

This link will expire in ${params.expiresInMinutes} minutes and can only be used once.

If you did not request a password reset, your account is still secure; please ignore this email or contact your administrator.

Best regards,
milemarket Security Team
Dar es Salaam, Tanzania`;

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>${subject}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f6f5f3; margin: 0; padding: 24px; color: #1e293b; }
    .container { max-width: 580px; margin: 0 auto; background: #ffffff; border-radius: 16px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
    .header { background: #0f172a; padding: 32px 28px; text-align: left; }
    .header h1 { margin: 0; font-size: 20px; font-weight: 700; color: #ffffff; letter-spacing: -0.02em; }
    .header p { margin: 4px 0 0 0; color: #94a3b8; font-size: 13px; }
    .content { padding: 32px 28px; line-height: 1.6; }
    .btn { display: inline-block; background-color: #d97706; color: #ffffff !important; padding: 14px 28px; font-size: 14px; font-weight: 600; text-decoration: none; border-radius: 10px; margin: 20px 0; }
    .callout { background: #fffbeb; border: 1px solid #fef3c7; border-radius: 10px; padding: 16px; font-size: 12px; color: #92400e; margin-top: 24px; }
    .footer { padding: 20px 28px; border-top: 1px solid #f1f5f9; font-size: 12px; color: #94a3b8; text-align: center; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div style="font-size: 11px; text-transform: uppercase; color: #f59e0b; font-weight: 700; margin-bottom: 6px;">milemarket · Smart Business</div>
      <h1>Password Reset Request</h1>
      <p>Secure password recovery for your account</p>
    </div>
    <div class="content">
      <p>Hello <strong>${escapeHtml(params.name)}</strong>,</p>
      <p>We received a request to reset your password for your milemarket account. Click the button below to set a new password.</p>
      
      <div style="text-align: center; margin: 28px 0;">
        <a href="${params.resetUrl}" class="btn" target="_blank" rel="noopener noreferrer">Reset Your Password</a>
      </div>

      <p style="font-size: 13px; color: #64748b;">Or paste this address into your browser:</p>
      <p style="font-size: 12px; word-break: break-all; color: #0284c7; background: #f0f9ff; padding: 10px 12px; border-radius: 8px;">${params.resetUrl}</p>

      <div class="callout">
        <strong>Security Warning:</strong> This link is single-use and will expire in <strong>${params.expiresInMinutes} minutes</strong>. If you did not make this request, you can safely ignore this email.
      </div>
    </div>
    <div class="footer">
      &copy; ${new Date().getFullYear()} milemarket · Smart Business Tanzania. All rights reserved.
    </div>
  </div>
</body>
</html>`;

  return { subject, html, text };
}

/**
 * Password Changed Confirmation Email Template
 */
export function buildPasswordChangedEmail(params: {
  name: string;
  changedAt: string;
}): { subject: string; html: string; text: string } {
  const subject = 'Your Password Was Successfully Changed - milemarket Smart Business';

  const text = `Hello ${params.name},

Your password for milemarket Smart Business Management System was successfully changed on ${params.changedAt}.

If you performed this change, no further action is required.
If you DID NOT change your password, please contact your Super Administrator or security support immediately at security@milemarket.co.tz.

Best regards,
milemarket Security Team`;

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>${subject}</title>
</head>
<body style="font-family: sans-serif; background-color: #f6f5f3; padding: 24px; color: #1e293b;">
  <div style="max-width: 580px; margin: 0 auto; background: #fff; border-radius: 16px; border: 1px solid #e2e8f0; padding: 32px;">
    <h2 style="margin-top: 0; color: #0f172a;">Password Changed Successfully</h2>
    <p>Hello <strong>${escapeHtml(params.name)}</strong>,</p>
    <p>This is confirmation that the password for your milemarket account was successfully updated on <strong>${escapeHtml(params.changedAt)}</strong>.</p>
    <p style="color: #64748b; font-size: 13px;">If you made this change, no action is needed.</p>
    <div style="background: #fef2f2; border: 1px solid #fee2e2; padding: 14px; border-radius: 8px; color: #991b1b; font-size: 12px; margin-top: 20px;">
      <strong>Did not request this change?</strong> Please contact support immediately at <a href="mailto:security@milemarket.co.tz" style="color: #dc2626;">security@milemarket.co.tz</a>.
    </div>
  </div>
</body>
</html>`;

  return { subject, html, text };
}

function escapeHtml(str: string): string {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
