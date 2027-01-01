import {
  generateCustomerInvoiceToken,
  sanitizePublicBusiness,
  sanitizePublicInvoice,
  verifyCustomerInvoiceToken,
} from './shareToken';

describe('customer invoice shareToken security', () => {
  const prevSecret = process.env.JWT_SECRET;

  beforeAll(() => {
    process.env.JWT_SECRET = 'test-bizerp-secret-key-for-hmac-12345';
  });

  afterAll(() => {
    if (prevSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevSecret;
  });

  it('generates and verifies token for exact invoiceId + businessId', () => {
    const token = generateCustomerInvoiceToken('6b375ef3f85b37ff880ed8ba', '6b375ef3f85b37ff880e0001');
    expect(token).toHaveLength(32);
    expect(
      verifyCustomerInvoiceToken(token, '6b375ef3f85b37ff880ed8ba', '6b375ef3f85b37ff880e0001')
    ).toBe(true);
  });

  it('rejects missing, tampered, or cross-invoice/cross-business tokens', () => {
    const token = generateCustomerInvoiceToken('6b375ef3f85b37ff880ed8ba', '6b375ef3f85b37ff880e0001');

    expect(verifyCustomerInvoiceToken('', '6b375ef3f85b37ff880ed8ba', '6b375ef3f85b37ff880e0001')).toBe(false);
    expect(verifyCustomerInvoiceToken(undefined, '6b375ef3f85b37ff880ed8ba', '6b375ef3f85b37ff880e0001')).toBe(false);
    // Changing 1 char in invoice ID (enumeration attempt)
    expect(verifyCustomerInvoiceToken(token, '6b375ef3f85b37ff880ed8bb', '6b375ef3f85b37ff880e0001')).toBe(false);
    // Changing business ID
    expect(verifyCustomerInvoiceToken(token, '6b375ef3f85b37ff880ed8ba', '6b375ef3f85b37ff880e0002')).toBe(false);
    // Tampering with token char
    const flipped = (token[0] === 'A' ? 'B' : 'A') + token.slice(1);
    expect(verifyCustomerInvoiceToken(flipped, '6b375ef3f85b37ff880ed8ba', '6b375ef3f85b37ff880e0001')).toBe(false);
  });

  it('sanitizes public business and invoice payloads', () => {
    const biz = sanitizePublicBusiness({
      _id: 'b1',
      businessName: 'JAMCO',
      cashInHand: 95000,
      expenseCategories: ['Rent'],
      bankDetails: { upiId: 'test@upi' },
    });
    expect(biz?.businessName).toBe('JAMCO');
    expect(biz?.bankDetails).toEqual({ upiId: 'test@upi' });
    expect(biz?.cashInHand).toBeUndefined();
    expect(biz?.expenseCategories).toBeUndefined();

    const inv = sanitizePublicInvoice({
      _id: 'i1',
      invoiceNumber: 'INV/0001',
      remarks: 'Internal margin note',
      shareToken: 'secret-token',
    });
    expect(inv?.invoiceNumber).toBe('INV/0001');
    expect(inv?.remarks).toBeUndefined();
    expect(inv?.shareToken).toBeUndefined();
  });
});
