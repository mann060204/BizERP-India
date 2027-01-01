import {
  buildDocumentShareTokens,
  generateCustomerInvoiceToken,
  generateDocumentShareToken,
  sanitizePublicBusiness,
  sanitizePublicDocument,
  sanitizePublicInvoice,
  verifyCustomerInvoiceToken,
  verifyDocumentShareToken,
} from './shareToken';

describe('customer document shareToken security', () => {
  const prevSecret = process.env.JWT_SECRET;

  beforeAll(() => {
    process.env.JWT_SECRET = 'test-bizerp-secret-key-for-hmac-12345';
  });

  afterAll(() => {
    if (prevSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevSecret;
  });

  it('generates and verifies legacy and copy-bound invoice tokens', () => {
    const legacy = generateCustomerInvoiceToken('6b375ef3f85b37ff880ed8ba', '6b375ef3f85b37ff880e0001');
    expect(legacy).toHaveLength(32);
    expect(
      verifyCustomerInvoiceToken(legacy, '6b375ef3f85b37ff880ed8ba', '6b375ef3f85b37ff880e0001')
    ).toBe(true);

    const dupToken = generateDocumentShareToken(
      'invoice',
      '6b375ef3f85b37ff880ed8ba',
      '6b375ef3f85b37ff880e0001',
      'Duplicate Copy'
    );
    expect(
      verifyDocumentShareToken(dupToken, 'invoice', '6b375ef3f85b37ff880ed8ba', '6b375ef3f85b37ff880e0001', 'Duplicate Copy')
    ).toBe(true);
    // Reject changing copy type in URL
    expect(
      verifyDocumentShareToken(dupToken, 'invoice', '6b375ef3f85b37ff880ed8ba', '6b375ef3f85b37ff880e0001', 'Original Copy')
    ).toBe(false);
  });

  it('generates and scopes tokens for quotation and estimation by docType and copyType', () => {
    const qTokens = buildDocumentShareTokens('quotation', 'q123', 'b1');
    const eTokens = buildDocumentShareTokens('estimation', 'e123', 'b1');

    expect(verifyDocumentShareToken(qTokens['2nd Copy'], 'quotation', 'q123', 'b1', '2nd Copy')).toBe(true);
    expect(verifyDocumentShareToken(qTokens['2nd Copy'], 'invoice', 'q123', 'b1', '2nd Copy')).toBe(false);
    expect(verifyDocumentShareToken(qTokens['2nd Copy'], 'quotation', 'q123', 'b1', 'Original Copy')).toBe(false);

    expect(verifyDocumentShareToken(eTokens['Duplicate Copy'], 'estimation', 'e123', 'b1', 'Duplicate Copy')).toBe(true);
    expect(verifyDocumentShareToken(eTokens['Duplicate Copy'], 'estimation', 'e124', 'b1', 'Duplicate Copy')).toBe(false);
  });

  it('rejects missing, tampered, or cross-invoice/cross-business tokens', () => {
    const token = generateCustomerInvoiceToken('6b375ef3f85b37ff880ed8ba', '6b375ef3f85b37ff880e0001');

    expect(verifyCustomerInvoiceToken('', '6b375ef3f85b37ff880ed8ba', '6b375ef3f85b37ff880e0001')).toBe(false);
    expect(verifyCustomerInvoiceToken(undefined, '6b375ef3f85b37ff880ed8ba', '6b375ef3f85b37ff880e0001')).toBe(false);
    expect(verifyCustomerInvoiceToken(token, '6b375ef3f85b37ff880ed8bb', '6b375ef3f85b37ff880e0001')).toBe(false);
    expect(verifyCustomerInvoiceToken(token, '6b375ef3f85b37ff880ed8ba', '6b375ef3f85b37ff880e0002')).toBe(false);
    const flipped = (token[0] === 'A' ? 'B' : 'A') + token.slice(1);
    expect(verifyCustomerInvoiceToken(flipped, '6b375ef3f85b37ff880ed8ba', '6b375ef3f85b37ff880e0001')).toBe(false);
  });

  it('sanitizes public business and document payloads', () => {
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
      shareTokens: { 'Original Copy': 'x' },
    });
    expect(inv?.invoiceNumber).toBe('INV/0001');
    expect(inv?.remarks).toBeUndefined();
    expect(inv?.shareToken).toBeUndefined();
    expect(inv?.shareTokens).toBeUndefined();

    const doc = sanitizePublicDocument({ _id: 'q1', quotationNumber: 'QTN/1', remarks: 'Private' });
    expect(doc?.remarks).toBeUndefined();
  });
});
