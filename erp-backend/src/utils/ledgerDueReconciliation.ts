import mongoose from 'mongoose';
import AccountLedger from '../models/AccountLedger.model';
import Customer from '../models/Customer.model';
import Supplier from '../models/Supplier.model';
import Invoice from '../models/Invoice.model';
import PurchaseBill from '../models/PurchaseBill.model';
import { findDuplicatePartyPaymentLedgerIds, PartyLedgerEntryLike } from './ledgerHelpers';

const round2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;
// Treat sub-rupee round-off paisa residuals (< ₹1.00) as settled so bills like ₹0.37 never display as "₹0 Overdue"
const DUST_THRESHOLD = 0.99;

const istDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * Converts a stored Date/string into an IST (Asia/Kolkata) calendar YYYY-MM-DD string.
 * Pure UTC-midnight ISO dates (e.g. from <input type="date"> `2026-12-24T00:00:00.000Z`)
 * keep their exact calendar date instead of shifting back on UTC/local servers.
 */
export function toIstCalendarYmd(input?: Date | string | null): string | null {
  if (!input) return null;
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    if (/^\d{4}-\d{2}-\d{2}T00:00:00(?:\.000)?Z$/i.test(trimmed)) {
      return trimmed.slice(0, 10);
    }
  }
  const d = new Date(input);
  if (isNaN(d.getTime())) return null;
  if (
    d.getUTCHours() === 0 &&
    d.getUTCMinutes() === 0 &&
    d.getUTCSeconds() === 0 &&
    d.getUTCMilliseconds() === 0
  ) {
    return d.toISOString().slice(0, 10);
  }
  return istDateFormatter.format(d);
}

/**
 * Parses YYYY-MM-DD into a UTC midnight timestamp (ms) for exact calendar-day subtraction.
 */
function ymdToUtcMs(ymd: string): number {
  const [y, m, day] = ymd.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, day || 1);
}

export interface DueMetrics {
  dueDate: Date;
  dueYmd: string;
  todayYmd: string;
  daysLeft: number;
  agingDays: number;
  dueStatus: 'overdue' | 'due_today' | 'upcoming';
  dueLabel: string;
}

export function computeDueMetrics(
  rawDueDate?: Date | string | null,
  fallbackDocDate?: Date | string | null,
  referenceNow: Date = new Date()
): DueMetrics {
  const todayYmd = istDateFormatter.format(referenceNow);
  const dueYmd = toIstCalendarYmd(rawDueDate) || toIstCalendarYmd(fallbackDocDate) || todayYmd;

  const daysLeft = Math.round((ymdToUtcMs(dueYmd) - ymdToUtcMs(todayYmd)) / 86400000);
  const agingDays = Math.max(0, -daysLeft);
  const dueStatus: DueMetrics['dueStatus'] =
    daysLeft < 0 ? 'overdue' : daysLeft === 0 ? 'due_today' : 'upcoming';
  const dueLabel =
    daysLeft < 0
      ? `Overdue by ${Math.abs(daysLeft)} day${Math.abs(daysLeft) === 1 ? '' : 's'}`
      : daysLeft === 0
        ? 'Due Today'
        : `${daysLeft} day${daysLeft === 1 ? '' : 's'} left`;

  return {
    dueDate: new Date(`${dueYmd}T00:00:00.000Z`),
    dueYmd,
    todayYmd,
    daysLeft,
    agingDays,
    dueStatus,
    dueLabel,
  };
}

export interface PartyLedgerComputed {
  partyId: string;
  ledgerBalance: number; // +Dr / -Cr for customers & suppliers
  netDue: number;        // Customer: max(0, ledgerBalance); Supplier: max(0, -ledgerBalance)
  duplicateIds: string[];
}

export function computePartyLedgerBalances(
  parties: any[],
  allLedgers: any[],
  docsByParty: Map<string, Array<{ _id: string; docNumber: string; settledAmount: number }>>,
  partyKind: 'customer' | 'supplier'
): {
  partyMap: Map<string, PartyLedgerComputed>;
  duplicateIds: string[];
  staleBalanceUpdates: Array<{ _id: any; newBalance: number }>;
} {
  const idField = partyKind === 'customer' ? 'customerId' : 'supplierId';
  const ledgersByParty = new Map<string, any[]>();

  for (const entry of allLedgers) {
    const pid = entry[idField] ? String(entry[idField]) : '';
    if (!pid) continue;
    if (!ledgersByParty.has(pid)) ledgersByParty.set(pid, []);
    ledgersByParty.get(pid)!.push(entry);
  }

  const partyMap = new Map<string, PartyLedgerComputed>();
  const duplicateIds: string[] = [];
  const staleBalanceUpdates: Array<{ _id: any; newBalance: number }> = [];

  for (const party of parties) {
    const pid = String(party._id);
    const partyLedgers = ledgersByParty.get(pid) || [];
    const docSummaries = docsByParty.get(pid) || [];

    const paymentLedgers: PartyLedgerEntryLike[] = partyLedgers
      .filter((l: any) => l.referenceType === 'Payment')
      .map((l: any) => ({
        _id: String(l._id),
        description: l.description,
        referenceType: l.referenceType,
        referenceId: l.referenceId,
        voucherNo: l.voucherNo,
        debit: l.debit,
        credit: l.credit,
      }));

    const dupSet = new Set<string>(
      paymentLedgers.length > 1
        ? findDuplicatePartyPaymentLedgerIds(partyKind, paymentLedgers, docSummaries)
        : []
    );
    dupSet.forEach((id) => duplicateIds.push(id));

    const opening = Number(party.openingBalance || 0);
    let balance =
      partyKind === 'customer'
        ? party.balanceType === 'Credit'
          ? -opening
          : opening
        : party.balanceType === 'Debit'
          ? opening
          : -opening;

    for (const entry of partyLedgers) {
      if (dupSet.has(String(entry._id))) continue;
      balance += Number(entry.debit || 0);
      balance -= Number(entry.credit || 0);
    }

    balance = round2(balance);
    if (Math.abs(balance) < 0.005) balance = 0;

    const storedBal = Number(party.currentBalance || 0);
    if (Math.abs(storedBal - balance) > 0.005) {
      staleBalanceUpdates.push({ _id: party._id, newBalance: balance });
    }

    const netDue =
      partyKind === 'customer'
        ? balance > DUST_THRESHOLD
          ? balance
          : 0
        : balance < -DUST_THRESHOLD
          ? round2(-balance)
          : 0;

    partyMap.set(pid, {
      partyId: pid,
      ledgerBalance: balance,
      netDue,
      duplicateIds: Array.from(dupSet),
    });
  }

  return { partyMap, duplicateIds, staleBalanceUpdates };
}

export interface ReconcilableDoc {
  _id: any;
  partyId: string | null;
  docNumber: string;
  docDate: Date;
  dueDate?: Date | null;
  grandTotal: number;
  settledAmount: number;
  rawBalance: number;
  status: string;
  raw: any;
}

export interface ReconciledDocResult<T = any> {
  doc: T;
  partyId: string | null;
  balance: number;
  dueMetrics: DueMetrics;
}

/**
 * Reconciles unpaid invoices/purchase bills FIFO against the party's authoritative
 * ledger due balance so:
 * 1) Customers/suppliers settled in Ledger (via generic payments, ledger entries,
 *    sales/purchase returns, or adjustments) NEVER show stale bill dues.
 * 2) Partial unlinked ledger credits reduce oldest pending bills first (FIFO)
 *    so displayed pending balances accurately reflect remaining ledger due.
 */
export function reconcileDocsAgainstLedger<T = any>(params: {
  docs: ReconcilableDoc[];
  partyLedgerMap: Map<string, PartyLedgerComputed>;
  referenceNow?: Date;
}): ReconciledDocResult<T>[] {
  const { docs, partyLedgerMap, referenceNow = new Date() } = params;
  const walkInResults: ReconciledDocResult<T>[] = [];
  const docsByParty = new Map<string, ReconcilableDoc[]>();

  for (const doc of docs) {
    if (doc.rawBalance <= DUST_THRESHOLD) continue;
    if (!doc.partyId || !partyLedgerMap.has(doc.partyId)) {
      walkInResults.push({
        doc: doc.raw,
        partyId: doc.partyId,
        balance: round2(doc.rawBalance),
        dueMetrics: computeDueMetrics(doc.dueDate, doc.docDate, referenceNow),
      });
      continue;
    }
    if (!docsByParty.has(doc.partyId)) docsByParty.set(doc.partyId, []);
    docsByParty.get(doc.partyId)!.push(doc);
  }

  const partyResults: ReconciledDocResult<T>[] = [];

  for (const [pid, partyDocs] of docsByParty.entries()) {
    const ledgerInfo = partyLedgerMap.get(pid);
    const ledgerDue = ledgerInfo ? ledgerInfo.netDue : 0;
    if (ledgerDue <= DUST_THRESHOLD) {
      // Party is settled or in advance per Ledger — no bills due
      continue;
    }

    // Oldest invoice/bill first so unlinked ledger credits clear oldest dues FIFO
    const chronological = [...partyDocs].sort((a, b) => {
      const da = new Date(a.docDate || a.dueDate || 0).getTime();
      const db = new Date(b.docDate || b.dueDate || 0).getTime();
      if (da !== db) return da - db;
      const dueA = new Date(a.dueDate || a.docDate || 0).getTime();
      const dueB = new Date(b.dueDate || b.docDate || 0).getTime();
      return dueA - dueB;
    });

    const rawSum = round2(chronological.reduce((s, d) => s + d.rawBalance, 0));
    let remainingCredit = rawSum > ledgerDue ? round2(rawSum - ledgerDue) : 0;

    for (const d of chronological) {
      let effectiveBalance = d.rawBalance;
      if (remainingCredit > 0) {
        const applied = Math.min(effectiveBalance, remainingCredit);
        effectiveBalance = round2(effectiveBalance - applied);
        remainingCredit = round2(remainingCredit - applied);
      }

      if (effectiveBalance > DUST_THRESHOLD) {
        partyResults.push({
          doc: d.raw,
          partyId: pid,
          balance: effectiveBalance,
          dueMetrics: computeDueMetrics(d.dueDate, d.docDate, referenceNow),
        });
      }
    }
  }

  return [...partyResults, ...walkInResults].sort(
    (a, b) => a.dueMetrics.daysLeft - b.dueMetrics.daysLeft || b.balance - a.balance
  );
}

async function syncStaleLedgers(
  model: any,
  businessId: string,
  duplicateIds: string[],
  staleUpdates: Array<{ _id: any; newBalance: number }>
) {
  if (duplicateIds.length > 0) {
    await AccountLedger.deleteMany({
      businessId,
      _id: { $in: duplicateIds },
    }).catch(() => {});
  }
  if (staleUpdates.length > 0) {
    await model
      .bulkWrite(
        staleUpdates.map((u) => ({
          updateOne: {
            filter: { _id: u._id, businessId },
            update: { $set: { currentBalance: u.newBalance } },
          },
        })),
        { ordered: false }
      )
      .catch(() => {});
  }
}

export async function fetchReconciledCustomerDues(
  businessId: string,
  referenceNow: Date = new Date()
) {
  const bizObjId = new mongoose.Types.ObjectId(businessId);
  const [customers, allLedgers, allInvoices] = await Promise.all([
    Customer.find({ businessId: bizObjId })
      .select('name mobile openingBalance balanceType currentBalance creditDays isActive')
      .lean(),
    AccountLedger.find({ businessId: bizObjId, customerId: { $exists: true, $ne: null } })
      .sort({ date: 1, createdAt: 1 })
      .select('_id customerId debit credit description referenceType referenceId voucherNo')
      .lean(),
    Invoice.find({ businessId: bizObjId, status: { $ne: 'cancelled' } })
      .select(
        '_id invoiceNumber invoiceDate dueDate customerId customerSnapshot contactNo grandTotal amountReceived balance status'
      )
      .lean(),
  ]);

  const customerMap = new Map<string, any>();
  const docsByParty = new Map<string, Array<{ _id: string; docNumber: string; settledAmount: number }>>();
  const openDocs: ReconcilableDoc[] = [];

  for (const c of customers as any[]) {
    customerMap.set(String(c._id), c);
  }

  for (const inv of allInvoices as any[]) {
    const pid = inv.customerId ? String(inv.customerId) : null;
    const grandTotal = Number(inv.grandTotal || 0);
    const amountReceived = Number(inv.amountReceived || 0);
    if (pid) {
      if (!docsByParty.has(pid)) docsByParty.set(pid, []);
      docsByParty.get(pid)!.push({
        _id: String(inv._id),
        docNumber: String(inv.invoiceNumber || ''),
        settledAmount: amountReceived,
      });
    }

    if (inv.status === 'paid') continue;
    const rawBalance = Math.max(
      0,
      round2(
        inv.balance !== undefined && inv.balance !== null
          ? Number(inv.balance)
          : grandTotal - amountReceived
      )
    );
    if (rawBalance <= DUST_THRESHOLD) continue;

    openDocs.push({
      _id: inv._id,
      partyId: pid,
      docNumber: inv.invoiceNumber,
      docDate: inv.invoiceDate,
      dueDate: inv.dueDate || inv.invoiceDate,
      grandTotal,
      settledAmount: amountReceived,
      rawBalance,
      status: inv.status,
      raw: inv,
    });
  }

  const { partyMap, duplicateIds, staleBalanceUpdates } = computePartyLedgerBalances(
    customers as any[],
    allLedgers as any[],
    docsByParty,
    'customer'
  );

  // Sync any stale DB duplicates / currentBalance in background
  void syncStaleLedgers(Customer, businessId, duplicateIds, staleBalanceUpdates);

  const reconciledDocs = reconcileDocsAgainstLedger({
    docs: openDocs,
    partyLedgerMap: partyMap,
    referenceNow,
  });

  // Group earliest due date & billed total per customer
  const partyBillStats = new Map<
    string,
    {
      earliestDueDate: Date;
      daysLeft: number;
      dueLabel: string;
      dueStatus: 'overdue' | 'due_today' | 'upcoming';
      openCount: number;
      billedPending: number;
    }
  >();

  const allPendingBills = reconciledDocs.map(({ doc: inv, partyId, balance, dueMetrics }) => {
    const cust = partyId ? customerMap.get(partyId) : null;
    if (partyId) {
      const prev = partyBillStats.get(partyId);
      if (!prev) {
        partyBillStats.set(partyId, {
          earliestDueDate: dueMetrics.dueDate,
          daysLeft: dueMetrics.daysLeft,
          dueLabel: dueMetrics.dueLabel,
          dueStatus: dueMetrics.dueStatus,
          openCount: 1,
          billedPending: balance,
        });
      } else {
        prev.openCount += 1;
        prev.billedPending = round2(prev.billedPending + balance);
      }
    }

    return {
      _id: inv._id,
      invoiceNumber: inv.invoiceNumber,
      invoiceDate: inv.invoiceDate,
      dueDate: dueMetrics.dueDate,
      customerId: partyId,
      customer: cust
        ? {
            _id: cust._id,
            name: cust.name,
            mobile: cust.mobile,
            currentBalance: partyMap.get(partyId!)?.ledgerBalance ?? cust.currentBalance ?? 0,
          }
        : null,
      customerName: cust?.name || inv.customerSnapshot?.name || 'Walk-in Customer',
      customerMobile: cust?.mobile || inv.customerSnapshot?.mobile || inv.contactNo || '',
      grandTotal: Number(inv.grandTotal || 0),
      amountReceived: Number(inv.amountReceived || 0),
      balance,
      ledgerBalance: partyId ? partyMap.get(partyId)?.netDue ?? balance : balance,
      status: inv.status,
      daysLeft: dueMetrics.daysLeft,
      agingDays: dueMetrics.agingDays,
      dueStatus: dueMetrics.dueStatus,
      dueLabel: dueMetrics.dueLabel,
    };
  });

  const pendingCustomers = (customers as any[])
    .filter((c) => c.isActive !== false)
    .map((c) => {
      const pid = String(c._id);
      const info = partyMap.get(pid);
      const bal = info ? info.ledgerBalance : round2(Number(c.currentBalance || 0));
      const billStat = partyBillStats.get(pid);
      return {
        _id: c._id,
        name: c.name,
        mobile: c.mobile,
        currentBalance: bal,
        earliestDueDate: billStat?.earliestDueDate || null,
        daysLeft: billStat ? billStat.daysLeft : null,
        dueStatus: billStat?.dueStatus || null,
        dueLabel: billStat?.dueLabel || 'Ledger Balance',
        openInvoiceCount: billStat?.openCount || 0,
        billedPending: billStat?.billedPending || 0,
      };
    })
    .filter((c) => c.currentBalance > DUST_THRESHOLD)
    .sort((a, b) => b.currentBalance - a.currentBalance);

  const dueAlerts = allPendingBills.filter((b) => b.daysLeft <= 0);
  const dueTodayBills = dueAlerts.filter((b) => b.daysLeft === 0);
  const overdueBills = dueAlerts.filter((b) => b.daysLeft < 0);
  const totalLedgerPending = round2(
    pendingCustomers.reduce((s, c) => s + Number(c.currentBalance || 0), 0)
  );

  return {
    pendingCustomers,
    allPendingBills,
    dueAlerts,
    dueTodayAlerts: dueTodayBills,
    overdueAlerts: overdueBills,
    summary: {
      dueTodayCount: dueTodayBills.length,
      overdueCount: overdueBills.length,
      dueTodayAmount: round2(dueTodayBills.reduce((s, b) => s + b.balance, 0)),
      overdueAmount: round2(overdueBills.reduce((s, b) => s + b.balance, 0)),
      totalAlertCount: dueAlerts.length,
      totalAlertAmount: round2(dueAlerts.reduce((s, b) => s + b.balance, 0)),
      totalPendingCount: allPendingBills.length,
      totalPendingAmount: round2(allPendingBills.reduce((s, b) => s + b.balance, 0)),
      totalLedgerPending,
      pendingCustomerCount: pendingCustomers.length,
    },
  };
}

export async function fetchReconciledSupplierDues(
  businessId: string,
  referenceNow: Date = new Date()
) {
  const bizObjId = new mongoose.Types.ObjectId(businessId);
  const [suppliers, allLedgers, allBills] = await Promise.all([
    Supplier.find({ businessId: bizObjId })
      .select('name mobile openingBalance balanceType currentBalance creditDays isActive')
      .lean(),
    AccountLedger.find({ businessId: bizObjId, supplierId: { $exists: true, $ne: null } })
      .sort({ date: 1, createdAt: 1 })
      .select('_id supplierId debit credit description referenceType referenceId voucherNo')
      .lean(),
    PurchaseBill.find({ businessId: bizObjId, status: { $ne: 'cancelled' } })
      .select(
        '_id billNumber billDate dueDate supplierId supplierSnapshot grandTotal amountPaid balance status'
      )
      .lean(),
  ]);

  const supplierMap = new Map<string, any>();
  const docsByParty = new Map<string, Array<{ _id: string; docNumber: string; settledAmount: number }>>();
  const openDocs: ReconcilableDoc[] = [];

  for (const s of suppliers as any[]) {
    supplierMap.set(String(s._id), s);
  }

  for (const b of allBills as any[]) {
    const pid = b.supplierId ? String(b.supplierId) : null;
    const grandTotal = Number(b.grandTotal || 0);
    const amountPaid = Number(b.amountPaid || 0);
    if (pid) {
      if (!docsByParty.has(pid)) docsByParty.set(pid, []);
      docsByParty.get(pid)!.push({
        _id: String(b._id),
        docNumber: String(b.billNumber || ''),
        settledAmount: amountPaid,
      });
    }

    if (b.status === 'paid') continue;
    const rawBalance = Math.max(
      0,
      round2(
        b.balance !== undefined && b.balance !== null
          ? Number(b.balance)
          : grandTotal - amountPaid
      )
    );
    if (rawBalance <= DUST_THRESHOLD) continue;

    openDocs.push({
      _id: b._id,
      partyId: pid,
      docNumber: b.billNumber,
      docDate: b.billDate,
      dueDate: b.dueDate || b.billDate,
      grandTotal,
      settledAmount: amountPaid,
      rawBalance,
      status: b.status,
      raw: b,
    });
  }

  const { partyMap, duplicateIds, staleBalanceUpdates } = computePartyLedgerBalances(
    suppliers as any[],
    allLedgers as any[],
    docsByParty,
    'supplier'
  );

  void syncStaleLedgers(Supplier, businessId, duplicateIds, staleBalanceUpdates);

  const reconciledDocs = reconcileDocsAgainstLedger({
    docs: openDocs,
    partyLedgerMap: partyMap,
    referenceNow,
  });

  const partyBillStats = new Map<
    string,
    {
      earliestDueDate: Date;
      daysLeft: number;
      dueLabel: string;
      dueStatus: 'overdue' | 'due_today' | 'upcoming';
      openCount: number;
      billedPending: number;
    }
  >();

  const allPendingBills = reconciledDocs.map(({ doc: b, partyId, balance, dueMetrics }) => {
    const sup = partyId ? supplierMap.get(partyId) : null;
    if (partyId) {
      const prev = partyBillStats.get(partyId);
      if (!prev) {
        partyBillStats.set(partyId, {
          earliestDueDate: dueMetrics.dueDate,
          daysLeft: dueMetrics.daysLeft,
          dueLabel: dueMetrics.dueLabel,
          dueStatus: dueMetrics.dueStatus,
          openCount: 1,
          billedPending: balance,
        });
      } else {
        prev.openCount += 1;
        prev.billedPending = round2(prev.billedPending + balance);
      }
    }

    return {
      _id: b._id,
      billNumber: b.billNumber,
      billDate: b.billDate,
      dueDate: dueMetrics.dueDate,
      supplierId: partyId,
      supplier: sup
        ? {
            _id: sup._id,
            name: sup.name,
            mobile: sup.mobile,
            currentBalance: partyMap.get(partyId!)?.ledgerBalance ?? sup.currentBalance ?? 0,
          }
        : null,
      supplierName: sup?.name || b.supplierSnapshot?.name || 'Unknown Supplier',
      grandTotal: Number(b.grandTotal || 0),
      amountPaid: Number(b.amountPaid || 0),
      balance,
      ledgerBalance: partyId ? partyMap.get(partyId)?.netDue ?? balance : balance,
      status: b.status,
      daysLeft: dueMetrics.daysLeft,
      agingDays: dueMetrics.agingDays,
      dueStatus: dueMetrics.dueStatus,
      dueLabel: dueMetrics.dueLabel,
    };
  });

  const pendingSuppliers = (suppliers as any[])
    .filter((s) => s.isActive !== false)
    .map((s) => {
      const pid = String(s._id);
      const info = partyMap.get(pid);
      const bal = info ? info.ledgerBalance : round2(Number(s.currentBalance || 0));
      const billStat = partyBillStats.get(pid);
      return {
        _id: s._id,
        name: s.name,
        mobile: s.mobile,
        currentBalance: bal,
        payableAmount: bal < -DUST_THRESHOLD ? round2(-bal) : 0,
        earliestDueDate: billStat?.earliestDueDate || null,
        daysLeft: billStat ? billStat.daysLeft : null,
        dueStatus: billStat?.dueStatus || null,
        dueLabel: billStat?.dueLabel || 'Ledger Balance',
        openBillCount: billStat?.openCount || 0,
        billedPending: billStat?.billedPending || 0,
      };
    })
    .filter((s) => s.currentBalance < -DUST_THRESHOLD)
    .sort((a, b) => a.currentBalance - b.currentBalance); // Largest payable (-Cr) first

  const dueAlerts = allPendingBills.filter((b) => b.daysLeft <= 0);
  const dueTodayBills = dueAlerts.filter((b) => b.daysLeft === 0);
  const overdueBills = dueAlerts.filter((b) => b.daysLeft < 0);
  const totalLedgerPending = round2(
    pendingSuppliers.reduce((s, sup) => s + Math.abs(Number(sup.currentBalance || 0)), 0)
  );

  return {
    pendingSuppliers,
    allPendingBills,
    dueAlerts,
    dueTodayAlerts: dueTodayBills,
    overdueAlerts: overdueBills,
    summary: {
      dueTodayCount: dueTodayBills.length,
      overdueCount: overdueBills.length,
      dueTodayAmount: round2(dueTodayBills.reduce((s, b) => s + b.balance, 0)),
      overdueAmount: round2(overdueBills.reduce((s, b) => s + b.balance, 0)),
      totalAlertCount: dueAlerts.length,
      totalAlertAmount: round2(dueAlerts.reduce((s, b) => s + b.balance, 0)),
      totalPendingCount: allPendingBills.length,
      totalPendingAmount: round2(allPendingBills.reduce((s, b) => s + b.balance, 0)),
      totalLedgerPending,
      pendingSupplierCount: pendingSuppliers.length,
    },
  };
}
