import { Response } from 'express';
import nodemailer from 'nodemailer';
import { AuthRequest } from '../middlewares/auth.middleware';
import Business from '../models/Business.model';
import { decryptSecret } from '../utils/secretCrypto';

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB

function isValidEmailList(raw: string): boolean {
  const parts = String(raw || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) return false;
  const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return parts.every((addr) => emailRe.test(addr));
}

function textToHtml(text: string): string {
  const escaped = String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6;color:#1e293b;white-space:pre-line;">${escaped}</div>`;
}

function buildSmtpErrorMessage(err: any): string {
  const raw = String(err?.message || 'Failed to send email');
  if (
    err?.code === 'EAUTH' ||
    raw.includes('Username and Password not accepted') ||
    raw.includes('535')
  ) {
    return 'SMTP Authentication failed. For Gmail, enable 2-Step Verification and enter a 16-character Google App Password (not your regular Gmail password).';
  }
  if (err?.code === 'ETIMEDOUT' || err?.code === 'ECONNECTION' || err?.code === 'ESOCKET') {
    return `Could not connect to SMTP server (${raw}). Check host, port (465 SSL or 587 TLS), and firewall settings.`;
  }
  return raw;
}

// POST /api/v1/business/send-email
export const sendDirectEmail = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { to, cc, subject, text, html, attachmentName, attachmentBase64 } = req.body || {};

    if (!isValidEmailList(to)) {
      res.status(400).json({ message: 'Please provide a valid recipient email address.' });
      return;
    }
    if (cc && String(cc).trim() && !isValidEmailList(cc)) {
      res.status(400).json({ message: 'Please provide valid CC email address(es).' });
      return;
    }
    if (!subject || !String(subject).trim()) {
      res.status(400).json({ message: 'Email subject is required.' });
      return;
    }

    const business = await Business.findById(req.user!.businessId);
    if (!business) {
      res.status(404).json({ message: 'Business not found.' });
      return;
    }

    const cfg = business.emailSettings;
    const pass = decryptSecret(cfg?.encryptedPassword);
    if (!cfg?.enabled || !cfg?.host || !cfg?.user || !pass) {
      res.status(400).json({
        code: 'SMTP_NOT_CONFIGURED',
        message:
          'Direct Email (SMTP) is not configured yet. Please enable Email SMTP with your Gmail App Password / SMTP credentials in Settings.',
      });
      return;
    }

    const attachments: Array<{ filename: string; content: Buffer; contentType: string }> = [];
    if (attachmentBase64 && typeof attachmentBase64 === 'string') {
      const cleanB64 = attachmentBase64.replace(/^data:application\/pdf;base64,/, '').trim();
      const buf = Buffer.from(cleanB64, 'base64');
      if (buf.length > MAX_ATTACHMENT_BYTES) {
        res.status(400).json({ message: 'PDF attachment exceeds 10 MB size limit.' });
        return;
      }
      attachments.push({
        filename: String(attachmentName || 'Document.pdf').replace(/[^a-zA-Z0-9._-]+/g, '_'),
        content: buf,
        contentType: 'application/pdf',
      });
    }

    const portNum = Number(cfg.port) || 465;
    const isSecure = cfg.secure !== undefined ? Boolean(cfg.secure) : portNum === 465;

    const transporter = nodemailer.createTransport({
      host: cfg.host,
      port: portNum,
      secure: isSecure,
      auth: {
        user: cfg.user,
        pass,
      },
      connectionTimeout: 12000,
      greetingTimeout: 10000,
      socketTimeout: 20000,
    });

    const senderName = (cfg.fromName || business.businessName || 'BizERP').replace(/["<>]/g, '').trim();
    const info = await transporter.sendMail({
      from: `"${senderName}" <${cfg.user}>`,
      to: String(to).trim(),
      ...(cc && String(cc).trim() ? { cc: String(cc).trim() } : {}),
      ...(cfg.replyTo && String(cfg.replyTo).trim() ? { replyTo: String(cfg.replyTo).trim() } : {}),
      subject: String(subject).trim(),
      text: String(text || ''),
      html: html ? String(html) : textToHtml(String(text || '')),
      attachments,
    });

    res.json({
      message: 'Email sent directly to customer inbox!',
      messageId: info.messageId,
    });
  } catch (err: any) {
    console.error('SEND DIRECT EMAIL ERR:', err?.message || err);
    res.status(500).json({ message: buildSmtpErrorMessage(err) });
  }
};

// POST /api/v1/business/email/test
export const testEmailConnection = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { to, emailSettings } = req.body || {};
    const business = await Business.findById(req.user!.businessId);
    if (!business) {
      res.status(404).json({ message: 'Business not found.' });
      return;
    }

    const saved = business.emailSettings;
    const host = String(emailSettings?.host || saved?.host || '').trim();
    const port = Number(emailSettings?.port || saved?.port || 465);
    const secure =
      emailSettings?.secure !== undefined
        ? Boolean(emailSettings.secure)
        : saved?.secure !== undefined
        ? Boolean(saved.secure)
        : port === 465;
    const user = String(emailSettings?.user || saved?.user || '').trim();
    const rawPass =
      typeof emailSettings?.password === 'string' && emailSettings.password.trim()
        ? emailSettings.password.trim()
        : decryptSecret(saved?.encryptedPassword);

    const targetEmail = String(to || user).trim();
    if (!host || !user || !rawPass) {
      res.status(400).json({
        message: 'Please fill in SMTP Host, Sender Email, and Password / App Password to run a test.',
      });
      return;
    }
    if (!isValidEmailList(targetEmail)) {
      res.status(400).json({ message: 'Please enter a valid Test Recipient email address.' });
      return;
    }

    const transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass: rawPass },
      connectionTimeout: 12000,
      greetingTimeout: 10000,
      socketTimeout: 20000,
    });

    await transporter.verify();

    const senderName = (emailSettings?.fromName || saved?.fromName || business.businessName || 'BizERP')
      .replace(/["<>]/g, '')
      .trim();

    const info = await transporter.sendMail({
      from: `"${senderName}" <${user}>`,
      to: targetEmail,
      subject: `${senderName} — Direct Email (SMTP) Connection Verified`,
      text: `Hello,\n\nYour Direct Email (SMTP) configuration for ${senderName} is working properly!\nYou can now send Invoices, Quotations, Estimates, and Ledgers with PDFs directly from BizERP without opening Gmail.\n\nHost: ${host}:${port} (${secure ? 'SSL' : 'STARTTLS'})`,
    });

    res.json({
      message: `Test email sent to ${targetEmail}!`,
      messageId: info.messageId,
    });
  } catch (err: any) {
    console.error('TEST EMAIL ERR:', err?.message || err);
    res.status(400).json({ message: buildSmtpErrorMessage(err) });
  }
};
