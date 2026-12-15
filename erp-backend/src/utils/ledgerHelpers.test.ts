import { formatLedgerPaymentDetails } from './ledgerHelpers';

describe('formatLedgerPaymentDetails for Customer & Supplier Ledgers', () => {
  it('returns "-" for zero-rupee bill/invoice rows even if paymentMode defaults to Cash', () => {
    expect(
      formatLedgerPaymentDetails({
        debit: 0,
        credit: 0,
        referenceType: 'Purchase',
        voucherType: 'Purchase',
        linkedDoc: { paymentMode: 'Cash', amountPaid: 0 },
        partyKind: 'supplier',
      })
    ).toBe('-');

    expect(
      formatLedgerPaymentDetails({
        debit: 0,
        credit: 0,
        referenceType: 'Invoice',
        voucherType: 'Sale',
        linkedDoc: { paymentMode: 'Cash', amountReceived: 0 },
        partyKind: 'customer',
      })
    ).toBe('-');
  });

  it('returns "-" for unpaid credit bills/invoices when 0 rupees were paid or received', () => {
    expect(
      formatLedgerPaymentDetails({
        debit: 0,
        credit: 1938,
        referenceType: 'Purchase',
        voucherType: 'Purchase',
        linkedDoc: { paymentMode: 'Cash', amountPaid: 0 },
        partyKind: 'supplier',
      })
    ).toBe('-');

    expect(
      formatLedgerPaymentDetails({
        debit: 2500,
        credit: 0,
        referenceType: 'Invoice',
        voucherType: 'Sale',
        linkedDoc: { paymentMode: 'Cash', amountReceived: 0 },
        partyKind: 'customer',
      })
    ).toBe('-');
  });

  it('returns paymentMode (with optional txnId) when payment/receipt amount is greater than 0', () => {
    expect(
      formatLedgerPaymentDetails({
        debit: 0,
        credit: 784,
        referenceType: 'Purchase',
        voucherType: 'Purchase',
        linkedDoc: { paymentMode: 'Cash', amountPaid: 784 },
        partyKind: 'supplier',
      })
    ).toBe('Cash');

    expect(
      formatLedgerPaymentDetails({
        debit: 0,
        credit: 1500,
        referenceType: 'Payment',
        voucherType: 'Receipt',
        linkedDoc: { paymentMode: 'UPI', txnId: '434018294512', amountReceived: 1500 },
        partyKind: 'customer',
      })
    ).toBe('UPI (434018294512)');
  });

  it('extracts mode from Payment/Receipt description when no linked bill exists and preserves Return voucherType', () => {
    expect(
      formatLedgerPaymentDetails({
        debit: 0,
        credit: 500,
        referenceType: 'Payment',
        voucherType: 'Receipt',
        description: 'Payment Received - Cash (Ref: R101)',
        partyKind: 'customer',
      })
    ).toBe('Cash');

    expect(
      formatLedgerPaymentDetails({
        debit: 1938,
        credit: 0,
        referenceType: 'PurchaseReturn',
        voucherType: 'PurchaseReturn',
        description: 'Purchase Return (Debit Note) #DBN-2026-0002',
        partyKind: 'supplier',
      })
    ).toBe('PurchaseReturn');
  });
});
