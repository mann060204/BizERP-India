import crypto from 'crypto';
import PaymentTransaction, { UpiMatchConfidence } from '../models/PaymentTransaction.model';
import User from '../models/User.model';
import Account from '../models/Account.model';
import Invoice from '../models/Invoice.model';
import AccountLedger from '../models/AccountLedger.model';
import AuditLog from '../models/AuditLog.model';

export function normalizeUtr(utr?: string | null): string {
  return String(utr || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function extractUtrFromText(text?: string | null): string {
  const s = String(text || '').trim();
  if (!s) return '';
  // Look for typical 12-digit UPI UTR or explicit Ref/UTR token
  const explicit = s.match(/(?:UTR|REF|TXN|UPI)[:\s#/-]*([A-Z0-9]{4,24})/i);
  if (explicit) return explicit[1].toUpperCase();
  const twelveDigit = s.match(/\b\d{12}\b/);
  if (twelveDigit) return twelveDigit[0];
  return '';
}

export function computeStatementHash(params: {
  businessId: string;
  transactionDate: Date;
  amount: number;
  utrNumber?: string;
  description?: string;
  upiAccount?: string;
}): string {
  const ymd = params.transactionDate.toISOString().slice(0, 10);
  const amt = Math.round(Number(params.amount || 0) * 100) / 100;
  const utr = normalizeUtr(params.utrNumber);
  const desc = String(params.description || '').trim().toLowerCase().slice(0, 80);
  const acct = String(params.upiAccount || '').trim().toLowerCase();
  const raw = `${params.businessId}|${ymd}|${amt}|${utr}|${desc}|${acct}`;
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export interface StatementCandidateInput {
  utrNumber?: string;
  amount: number;
  transactionDate: Date | string;
  upiAccount?: string;
}

export interface PaymentCandidateInput {
  _id: string;
  utrNumber?: string;
  amount: number;
  paymentDate: Date | string;
  upiApp?: string;
  upiAccountName?: string;
}

/**
 * Pure matching scorer for Bank Reconciliation.
 * NEVER auto-marks Matched based solely on amount; returns suggestion metadata for review.
 */
export function scoreStatementToPayment(
  stmt: StatementCandidateInput,
  pmt: PaymentCandidateInput
): { score: number; confidence: UpiMatchConfidence; reason: string } | null {
  const stmtAmt = Number(stmt.amount || 0);
  const pmtAmt = Number(pmt.amount || 0);
  if (stmtAmt <= 0 || Math.abs(stmtAmt - pmtAmt) > 0.5) {
    return null;
  }

  const stmtUtr = normalizeUtr(stmt.utrNumber);
  const pmtUtr = normalizeUtr(pmt.utrNumber);

  const stmtDate = new Date(stmt.transactionDate).getTime();
  const pmtDate = new Date(pmt.paymentDate).getTime();
  const daysDiff = isNaN(stmtDate) || isNaN(pmtDate) ? 999 : Math.abs(stmtDate - pmtDate) / 86_400_000;

  // 1. Exact full UTR + amount match
  if (stmtUtr && pmtUtr && stmtUtr === pmtUtr) {
    return {
      score: 100,
      confidence: 'exact_utr',
      reason: 'Exact UTR & amount match',
    };
  }

  // 2. Last 4-6 digit suffix UTR match + amount match
  if (
    stmtUtr.length >= 4 &&
    pmtUtr.length >= 4 &&
    (stmtUtr.endsWith(pmtUtr) || pmtUtr.endsWith(stmtUtr))
  ) {
    return {
      score: daysDiff <= 3 ? 90 : 82,
      confidence: 'partial_utr',
      reason: `UTR suffix (${pmtUtr.slice(-6)}) & amount match`,
    };
  }

  // 3. Amount + date proximity (+/- 2 days) + optional account boost — NEVER auto-match, only suggest!
  if (daysDiff <= 2.5) {
    const stmtAcct = String(stmt.upiAccount || '').toLowerCase();
    const pmtAcct = `${pmt.upiApp || ''} ${pmt.upiAccountName || ''}`.toLowerCase();
    const acctBoost = stmtAcct && pmtAcct && (pmtAcct.includes(stmtAcct) || stmtAcct.includes(pmtAcct)) ? 10 : 0;
    return {
      score: 55 + acctBoost,
      confidence: 'amount_date',
      reason: 'Amount & date proximity match (verify UTR manually)',
    };
  }

  return null;
}

/**
 * Records or updates a UPI payment transaction with logged-in staff name and UPI account details.
 */
export async function recordUpiPaymentTransaction(params: {
  businessId: string;
  customerId?: string;
  customerName?: string;
  invoiceId?: string;
  invoiceNumber?: string;
  receiptNumber?: string;
  paymentDate?: Date;
  amount: number;
  paymentMode?: string;
  upiApp?: string;
  bankId?: string;
  utrNumber?: string;
  receivedByUserId?: string;
  notes?: string;
  source: 'Invoice' | 'QuickPayment' | 'CustomerLedger';
  sourceKey?: string;
}) {
  const modeLower = String(params.paymentMode || '').toLowerCase();
  if (!modeLower.includes('upi') || !params.amount || params.amount <= 0) {
    return null;
  }

  let staffName = 'Staff';
  if (params.receivedByUserId) {
    const user = await User.findById(params.receivedByUserId).select('name').lean();
    if (user?.name) staffName = user.name;
  }

  let accountName = params.upiApp?.trim() || 'Shop QR';
  if (params.bankId) {
    const acct = await Account.findOne({ _id: params.bankId, businessId: params.businessId })
      .select('name bankName')
      .lean() as any;
    if (acct) {
      const label = acct.name || acct.bankName || 'Bank UPI';
      accountName = params.upiApp ? `${params.upiApp} (${label})` : label;
    }
  }

  const cleanUtr = normalizeUtr(params.utrNumber) || extractUtrFromText(params.notes);

  const doc = {
    businessId: params.businessId,
    customerId: params.customerId || undefined,
    customerName: params.customerName || 'Walk-in Customer',
    invoiceId: params.invoiceId || undefined,
    invoiceNumber: params.invoiceNumber || undefined,
    receiptNumber: params.receiptNumber || params.invoiceNumber || undefined,
    paymentDate: params.paymentDate || new Date(),
    amount: Math.round(Number(params.amount) * 100) / 100,
    paymentMode: params.paymentMode || 'UPI',
    upiApp: params.upiApp?.trim() || 'Shop QR',
    bankId: params.bankId || undefined,
    upiAccountName: accountName,
    utrNumber: cleanUtr || undefined,
    receivedByUserId: params.receivedByUserId || undefined,
    receivedByName: staffName,
    notes: params.notes || undefined,
    source: params.source,
  };

  if (params.sourceKey) {
    const existing = await PaymentTransaction.findOne({
      businessId: params.businessId,
      sourceKey: params.sourceKey,
    });
    if (existing) {
      existing.amount = doc.amount;
      existing.paymentDate = doc.paymentDate;
      existing.customerName = doc.customerName;
      existing.upiApp = doc.upiApp;
      existing.upiAccountName = doc.upiAccountName;
      existing.bankId = doc.bankId as any;
      if (doc.utrNumber) existing.utrNumber = doc.utrNumber;
      await existing.save();
      return existing;
    }
  }

  const created = await PaymentTransaction.create({
    ...doc,
    reconciliationStatus: 'Pending Verification',
    sourceKey: params.sourceKey,
  });

  if (params.receivedByUserId) {
    await AuditLog.create({
      businessId: params.businessId,
      userId: params.receivedByUserId,
      module: 'PaymentReconciliation',
      action: 'CreateUpiPayment',
      documentId: String(created._id),
      newValue: JSON.stringify({
        amount: created.amount,
        upiAccountName: created.upiAccountName,
        utrNumber: created.utrNumber || '',
        invoiceNumber: created.invoiceNumber || '',
      }),
    }).catch(() => {});
  }

  return created;
}

/**
 * Idempotently backfills older UPI invoices & customer receipt ledger rows into PaymentTransaction
 * so historical data appears cleanly in the UPI Payment Report even before explicit tracking was added.
 */
export async function syncLegacyUpiTransactions(businessId: string) {
  const invoices = await Invoice.find({
    businessId,
    status: { $ne: 'cancelled' },
    amountReceived: { $gt: 0 },
    $or: [
      { paymentMode: { $regex: /upi/i } },
      { 'paymentHistory.mode': { $regex: /upi/i } },
    ],
  })
    .populate('createdBy', 'name')
    .lean();

  for (const inv of invoices as any[]) {
    const history = Array.isArray(inv.paymentHistory) ? inv.paymentHistory : [];
    const upiEntries = history.filter((h: any) => String(h.mode || '').toLowerCase().includes('upi'));

    if (upiEntries.length > 0) {
      for (let i = 0; i < upiEntries.length; i++) {
        const h = upiEntries[i];
        const sourceKey = `inv:${inv._id}:hist:${i}`;
        const utr = normalizeUtr(h.utrNumber || h.txnId) || extractUtrFromText(inv.txnId);
        await PaymentTransaction.updateOne(
          { businessId, sourceKey },
          {
            $setOnInsert: {
              businessId,
              customerId: inv.customerId || undefined,
              customerName: inv.customerSnapshot?.name || 'Walk-in Customer',
              invoiceId: inv._id,
              invoiceNumber: inv.invoiceNumber,
              receiptNumber: inv.invoiceNumber,
              paymentDate: h.date || inv.invoiceDate || inv.createdAt,
              amount: Number(h.amount || 0),
              paymentMode: h.mode || 'UPI',
              upiApp: h.upiApp || 'Shop QR',
              bankId: h.bankId || undefined,
              upiAccountName: h.upiApp || 'Shop QR',
              utrNumber: utr || undefined,
              receivedByUserId: inv.createdBy?._id || inv.createdBy || undefined,
              receivedByName: inv.createdBy?.name || inv.soldBy || 'Staff',
              reconciliationStatus: 'Pending Verification',
              source: 'LegacyBackfill',
              sourceKey,
            },
          },
          { upsert: true }
        );
      }
    } else if (String(inv.paymentMode || '').toLowerCase().includes('upi')) {
      const sourceKey = `inv:${inv._id}:main`;
      const utr = normalizeUtr(inv.txnId) || extractUtrFromText(inv.txnId);
      await PaymentTransaction.updateOne(
        { businessId, sourceKey },
        {
          $setOnInsert: {
            businessId,
            customerId: inv.customerId || undefined,
            customerName: inv.customerSnapshot?.name || 'Walk-in Customer',
            invoiceId: inv._id,
            invoiceNumber: inv.invoiceNumber,
            receiptNumber: inv.invoiceNumber,
            paymentDate: inv.invoiceDate || inv.createdAt,
            amount: Number(inv.amountReceived || 0),
            paymentMode: inv.paymentMode || 'UPI',
            upiApp: 'Shop QR',
            upiAccountName: 'Shop QR',
            utrNumber: utr || undefined,
            receivedByUserId: inv.createdBy?._id || inv.createdBy || undefined,
            receivedByName: inv.createdBy?.name || inv.soldBy || 'Staff',
            reconciliationStatus: 'Pending Verification',
            source: 'LegacyBackfill',
            sourceKey,
          },
        },
        { upsert: true }
      );
    }
  }

  // Also backfill standalone Customer Receipt ledger rows mentioning UPI
  const ledgers = await AccountLedger.find({
    businessId,
    customerId: { $exists: true, $ne: null },
    voucherType: 'Receipt',
    credit: { $gt: 0 },
    description: { $regex: /upi/i },
  }).lean();

  for (const l of ledgers as any[]) {
    // Skip if description references an invoice already processed above
    if (l.referenceId && /INV|NON-GST/i.test(String(l.referenceId))) continue;
    const sourceKey = `ledger:${l._id}`;
    const utr = normalizeUtr(l.voucherNo || l.referenceId) || extractUtrFromText(l.description);
    await PaymentTransaction.updateOne(
      { businessId, sourceKey },
      {
        $setOnInsert: {
          businessId,
          customerId: l.customerId,
          customerName: l.partyName || 'Customer',
          receiptNumber: l.voucherNo || l.referenceId || String(l._id).slice(-6),
          paymentDate: l.date || l.createdAt,
          amount: Number(l.credit || 0),
          paymentMode: 'UPI',
          upiApp: 'Shop QR',
          upiAccountName: 'Shop QR',
          utrNumber: utr || undefined,
          receivedByName: 'Staff',
          reconciliationStatus: 'Pending Verification',
          notes: l.description,
          source: 'LegacyBackfill',
          sourceKey,
        },
      },
      { upsert: true }
    );
  }
}
