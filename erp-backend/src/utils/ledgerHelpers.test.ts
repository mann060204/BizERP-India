import { findDuplicatePartyPaymentLedgerIds, formatLedgerPaymentDetails } from './ledgerHelpers';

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

describe('findDuplicatePartyPaymentLedgerIds', () => {
  it('detects legacy customer "Payment against Invoice" rows duplicated alongside canonical UPI receipts', () => {
    const ids = findDuplicatePartyPaymentLedgerIds(
      'customer',
      [
        { _id: 'l1', referenceType: 'Invoice', referenceId: 'inv1', description: 'Sales Invoice #INV/0250-26-27', debit: 12551, credit: 0 },
        { _id: 'l2', referenceType: 'Payment', referenceId: 'inv1', description: 'Payment Received (Inv #INV/0250-26-27) - UPI', debit: 0, credit: 2000 },
        { _id: 'l3', referenceType: 'Payment', referenceId: 'inv1', description: 'Payment Received (Inv #INV/0250-26-27) - UPI', debit: 0, credit: 3000 },
        { _id: 'l4', referenceType: 'Payment', referenceId: 'UTR999', description: 'Payment against Invoice #INV/0250-26-27', debit: 0, credit: 3000 },
        { _id: 'l5', referenceType: 'Payment', referenceId: 'INV/0250-26-27', description: 'Payment against Invoice #INV/0250-26-27', debit: 0, credit: 2000 },
        { _id: 'l6', referenceType: 'Payment', referenceId: 'ADV1', description: 'Advance Cash Receipt', debit: 0, credit: 1000 },
      ],
      [{ _id: 'inv1', docNumber: 'INV/0250-26-27', settledAmount: 5000 }]
    );

    expect(ids).toEqual(['l4', 'l5']);
  });

  it('keeps "Payment against Invoice" rows when no canonical Payment Received rows exist', () => {
    const ids = findDuplicatePartyPaymentLedgerIds(
      'customer',
      [
        { _id: 'l1', referenceType: 'Invoice', referenceId: 'inv2', description: 'Sales Invoice #INV/0021-26-27', debit: 8992, credit: 0 },
        { _id: 'l2', referenceType: 'Payment', referenceId: 'INV/0021-26-27', description: 'Payment against Invoice #INV/0021-26-27', debit: 0, credit: 8992 },
      ],
      [{ _id: 'inv2', docNumber: 'INV/0021-26-27', settledAmount: 8992 }]
    );

    expect(ids).toEqual([]);
  });

  it('detects legacy supplier "Payment against Bill" rows duplicated alongside lumped Payment Made rows', () => {
    const ids = findDuplicatePartyPaymentLedgerIds(
      'supplier',
      [
        { _id: 's1', referenceType: 'Purchase', referenceId: 'bill1', description: 'Purchase Bill #CUT/1094/26-27', debit: 0, credit: 5000 },
        { _id: 's2', referenceType: 'Payment', referenceId: 'bill1', description: 'Payment Made (Bill #CUT/1094/26-27) - UPI', debit: 5000, credit: 0 },
        { _id: 's3', referenceType: 'Payment', referenceId: 'CUT/1094/26-27', description: 'Payment against Bill #CUT/1094/26-27', debit: 2000, credit: 0 },
        { _id: 's4', referenceType: 'Payment', referenceId: 'CUT/1094/26-27', description: 'Payment against Bill #CUT/1094/26-27', debit: 3000, credit: 0 },
      ],
      [{ _id: 'bill1', docNumber: 'CUT/1094/26-27', settledAmount: 5000 }]
    );

    expect(ids).toEqual(['s3', 's4']);
  });
});
