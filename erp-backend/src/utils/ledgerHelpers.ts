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

export interface PartyLedgerDocSummary {
  _id: string;
  docNumber: string;
  settledAmount: number;
}

export interface PartyLedgerEntryLike {
  _id: string;
  description?: string;
  referenceType?: string;
  referenceId?: string;
  voucherNo?: string;
  debit?: number;
  credit?: number;
}

export function escapeLedgerRegex(str: string): string {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Detects duplicate payment ledger entries caused when a quick status payment
 * ("Payment against Invoice #<no>" / "Payment against Bill #<no>") was stored under
 * a non-document referenceId (e.g. UTR or bill/invoice number) and later an
 * invoice/bill update ran reverse + re-record ("Payment Received (Inv #<no>)" /
 * "Payment Made (Bill #<no>)") from paymentHistory/amountPaid without removing
 * the legacy status payment rows.
 */
export function findDuplicatePartyPaymentLedgerIds(
  partyKind: 'customer' | 'supplier',
  ledgers: PartyLedgerEntryLike[],
  docs: PartyLedgerDocSummary[]
): string[] {
  const dupIds: string[] = [];
  const prefix = partyKind === 'customer' ? 'Payment against Invoice #' : 'Payment against Bill #';
  const canonicalPrefix = partyKind === 'customer' ? 'Payment Received (Inv #' : 'Payment Made (Bill #';

  for (const doc of docs) {
    const docId = String(doc._id || '');
    const docNo = String(doc.docNumber || '').trim();
    const settled = Number(doc.settledAmount || 0);
    if (!docId || !docNo || settled <= 0) continue;

    const getAmt = (entry: PartyLedgerEntryLike) =>
      partyKind === 'customer' ? Number(entry.credit || 0) : Number(entry.debit || 0);

    const legacyTag = `${prefix}${docNo}`.toLowerCase();
    const canonicalTag = `${canonicalPrefix}${docNo}`.toLowerCase();

    const canonicalEntries = ledgers.filter((l) => {
      if (l.referenceType !== 'Payment') return false;
      const amt = getAmt(l);
      if (amt <= 0) return false;
      const descLower = String(l.description || '').toLowerCase();
      return String(l.referenceId || '') === docId && descLower.includes(canonicalTag);
    });

    if (canonicalEntries.length === 0) continue;

    const canonicalSum = canonicalEntries.reduce((s, l) => s + getAmt(l), 0);
    if (canonicalSum + 0.05 < settled) continue;

    const orphanedStatusEntries = ledgers.filter((l) => {
      if (l.referenceType !== 'Payment') return false;
      const amt = getAmt(l);
      if (amt <= 0) return false;
      if (String(l.referenceId || '') === docId) return false;
      const descLower = String(l.description || '').trim().toLowerCase();
      return descLower === legacyTag;
    });

    let remainingBudget = canonicalSum + 0.05;
    for (const orphan of orphanedStatusEntries) {
      const amt = getAmt(orphan);
      if (amt <= remainingBudget) {
        dupIds.push(String(orphan._id));
        remainingBudget -= amt;
      }
    }
  }

  return Array.from(new Set(dupIds));
}
