import crypto from 'crypto';

function getShareSecret(): string {
  const secret = process.env.SHARE_TOKEN_SECRET || process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET or SHARE_TOKEN_SECRET must be configured');
  }
  return secret;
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
 * Timing-safe verification of a customer invoice share token.
 */
export function verifyCustomerInvoiceToken(
  providedToken: unknown,
  invoiceId: string,
  businessId: string
): boolean {
  if (typeof providedToken !== 'string' || !providedToken.trim()) {
    return false;
  }
  const clean = providedToken.trim();
  if (clean.length !== 32) {
    return false;
  }
  try {
    const expected = generateCustomerInvoiceToken(invoiceId, businessId);
    const a = Buffer.from(clean, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

/**
 * Returns only the public-safe business fields needed to render a customer invoice.
 */
export function sanitizePublicBusiness(business: any): Record<string, any> | null {
  if (!business) return null;
  return {
    _id: business._id,
    businessName: business.businessName,
    name: business.name,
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
    isCompositionScheme: business.isCompositionScheme,
  };
}

/**
 * Strips internal-only staff remarks before sending an invoice to a customer viewer.
 */
export function sanitizePublicInvoice(invoice: any): Record<string, any> | null {
  if (!invoice) return null;
  const plain = typeof invoice.toObject === 'function' ? invoice.toObject() : { ...invoice };
  delete plain.remarks;
  delete plain.shareToken;
  return plain;
}
