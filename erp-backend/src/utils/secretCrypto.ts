import crypto from 'crypto';

function deriveKey(): Buffer {
  const secret = process.env.EMAIL_SECRET_KEY || process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET or EMAIL_SECRET_KEY must be configured');
  }
  return crypto.createHash('sha256').update(`bizerp-secret-v1:${secret}`).digest();
}

/**
 * Encrypts a sensitive credential (such as an SMTP App Password) using AES-256-GCM.
 */
export function encryptSecret(plaintext: string): string {
  const clean = String(plaintext || '');
  if (!clean) return '';
  const key = deriveKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(clean, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

/**
 * Decrypts a credential stored by encryptSecret. Returns empty string on empty/invalid input.
 */
export function decryptSecret(payload: unknown): string {
  if (typeof payload !== 'string' || !payload.trim()) return '';
  const parts = payload.trim().split('.');
  if (parts.length !== 3) return '';
  try {
    const [ivB64, tagB64, dataB64] = parts;
    const key = deriveKey();
    const iv = Buffer.from(ivB64, 'base64url');
    const tag = Buffer.from(tagB64, 'base64url');
    const encrypted = Buffer.from(dataB64, 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}
