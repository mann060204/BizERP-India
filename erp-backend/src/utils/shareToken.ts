import crypto from 'crypto';

export const SHARE_COPY_TYPES = [
  'Original Copy',
  'Duplicate Copy',
  '1st Copy',
  '2nd Copy',
  'Extra Copy',
] as const;

export type ShareCopyType = (typeof SHARE_COPY_TYPES)[number];
export type ShareDocType = 'invoice' | 'quotation' | 'estimation';

function getShareSecret(): string {
  const secret = process.env.SHARE_TOKEN_SECRET || process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET or SHARE_TOKEN_SECRET must be configured');
  }
  return secret;
}

function timingSafeMatch(aStr: string, bStr: string): boolean {
  const a = Buffer.from(aStr, 'utf8');
  const b = Buffer.from(bStr, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Generates a deterministic, URL-safe 32-char HMAC-SHA256 signature bound
 * to a specific invoice ID and business ID for read-only customer sharing.
 */
export function generateCustomerInvoiceToken(invoiceId: string, businessId: string): string {
  const secret = getShareSecret();
  return crypto
    .createHmac('sha256', secret)
    .update(`customer-invoice-v1:${String(invoiceId)}:${String(businessId)}`)
    .digest('base64url')
    .slice(0, 32);
}

/**
 * Generates a deterministic, URL-safe 32-char HMAC-SHA256 signature bound to
 * docType ('invoice' | 'quotation' | 'estimation'), docId, businessId, and copyType.
 */
export function generateDocumentShareToken(
  docType: ShareDocType,
  docId: string,
  businessId: string,
  copyType: string = 'Original Copy'
): string {
  const secret = getShareSecret();
  return crypto
    .createHmac('sha256', secret)
    .update(`customer-doc-v1:${docType}:${String(docId)}:${String(businessId)}:${copyType}`)
    .digest('base64url')
    .slice(0, 32);
}

/**
 * Precomputes copy-bound share tokens for all allowed copy labels on a document.
 */
export function buildDocumentShareTokens(
  docType: ShareDocType,
  docId: string,
  businessId: string
): Record<string, string> {
  const tokens: Record<string, string> = {};
  for (const copy of SHARE_COPY_TYPES) {
    tokens[copy] = generateDocumentShareToken(docType, docId, businessId, copy);
  }
  return tokens;
}

/**
 * Timing-safe verification of a customer share token for a specific document & copy type.
 * Also accepts legacy v1 invoice tokens when copyType is 'Original Copy'.
 */
export function verifyDocumentShareToken(
  providedToken: unknown,
  docType: ShareDocType,
  docId: string,
  businessId: string,
  copyType: string = 'Original Copy'
): boolean {
  if (typeof providedToken !== 'string') return false;
  const clean = providedToken.trim();
  if (clean.length !== 32) return false;

  try {
    const expected = generateDocumentShareToken(docType, docId, businessId, copyType);
    if (timingSafeMatch(clean, expected)) return true;

    if (docType === 'invoice' && copyType === 'Original Copy') {
      const legacy = generateCustomerInvoiceToken(docId, businessId);
      return timingSafeMatch(clean, legacy);
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Timing-safe verification of a customer invoice share token.
 */
export function verifyCustomerInvoiceToken(
  providedToken: unknown,
  invoiceId: string,
  businessId: string,
  copyType: string = 'Original Copy'
): boolean {
  return verifyDocumentShareToken(providedToken, 'invoice', invoiceId, businessId, copyType);
}

/**
 * Returns only the public-safe business fields needed to render a customer document.
 */
export function sanitizePublicBusiness(business: any): Record<string, any> | null {
  if (!business) return null;
  return {
    _id: business._id,
    businessName: business.businessName,
    name: business.name,
    ownerName: business.ownerName,
    logo: business.logo,
    gstin: business.gstin,
    pan: business.pan,
    mobile: business.mobile,
    phone: business.phone,
    email: business.email,
    address: business.address,
    bankDetails: business.bankDetails,
    termsAndConditions: business.termsAndConditions,
    invoiceTemplate: business.invoiceTemplate,
    printColorTheme: business.printColorTheme,
    stampStyle: business.stampStyle,
    stampColor: business.stampColor,
    isCompositionScheme: business.isCompositionScheme,
  };
}

/**
 * Strips internal-only staff remarks/tokens before sending a document to a customer viewer.
 */
export function sanitizePublicInvoice(doc: any): Record<string, any> | null {
  if (!doc) return null;
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  delete plain.remarks;
  delete plain.shareToken;
  delete plain.shareTokens;
  return plain;
}

export const sanitizePublicDocument = sanitizePublicInvoice;
