export interface LedgerPaymentDetailInput {
  debit?: number;
  credit?: number;
  referenceType?: string;
  voucherType?: string;
  description?: string;
  linkedDoc?: {
    paymentMode?: string;
    txnId?: string;
    amountPaid?: number;
    amountReceived?: number;
  } | null;
  partyKind: 'customer' | 'supplier';
}

/**
 * Formats the "Payment Details" column for Customer & Supplier Ledgers.
 * - If 0 rupees were billed, paid, and received (debit <= 0 && credit <= 0), returns "-".
 * - On Purchase/Invoice bill rows, shows paymentMode only when an actual payment/receipt > 0 occurred; otherwise "-".
 * - On Payment/Receipt rows with amount > 0, prefers linked payment mode or parses the mode from description before falling back to voucherType.
 */
export function formatLedgerPaymentDetails(input: LedgerPaymentDetailInput): string {
  const debit = Number(input.debit || 0);
  const credit = Number(input.credit || 0);

  if (debit <= 0 && credit <= 0) {
    return '-';
  }

  const refType = input.referenceType || '';
  const vType = input.voucherType || '';
  const isBillRow =
    refType === 'Invoice' ||
    refType === 'Purchase' ||
    vType === 'Sale' ||
    vType === 'Purchase';

  const doc = input.linkedDoc;
  if (doc) {
    const settledAmount =
      input.partyKind === 'customer'
        ? Number(doc.amountReceived || 0)
        : Number(doc.amountPaid || 0);

    if (isBillRow) {
      if (settledAmount <= 0) {
        return '-';
      }
      if (doc.paymentMode) {
        return `${doc.paymentMode}${doc.txnId ? ` (${doc.txnId})` : ''}`;
      }
      return '-';
    }

    if (
      (refType === 'Payment' || vType === 'Payment' || vType === 'Receipt') &&
      settledAmount > 0 &&
      doc.paymentMode
    ) {
      return `${doc.paymentMode}${doc.txnId ? ` (${doc.txnId})` : ''}`;
    }
  }

  if (isBillRow) {
    return '-';
  }

  if (refType === 'Payment' || vType === 'Payment' || vType === 'Receipt') {
    const desc = String(input.description || '');
    const modeMatch = desc.match(
      /(?:-\s*|Mode:\s*)(Cash|UPI|Bank Transfer|NEFT|RTGS|IMPS|Cheque|Card)\b/i
    );
    if (modeMatch) {
      return modeMatch[1];
    }
  }

  return input.voucherType || input.referenceType || '-';
}
