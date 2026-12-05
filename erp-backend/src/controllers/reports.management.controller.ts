import { Response } from 'express';
import mongoose from 'mongoose';
import { AuthRequest } from '../middlewares/auth.middleware';
import Invoice from '../models/Invoice.model';
import PurchaseBill from '../models/PurchaseBill.model';
import Product from '../models/Product.model';
import Batch from '../models/Batch.model';
import Reminder from '../models/Reminder.model';
import BOM from '../models/BOM.model';
import Expense from '../models/Expense.model';
import Customer from '../models/Customer.model';

const round2 = (n: number) => Math.round((n || 0) * 100) / 100;

function parseDateBounds(fromDate?: string, toDate?: string) {
  const from = fromDate ? new Date(`${fromDate}T00:00:00.000Z`) : null;
  const to = toDate ? new Date(`${toDate}T23:59:59.999Z`) : null;
  return {
    from: from && !isNaN(from.getTime()) ? from : null,
    to: to && !isNaN(to.getTime()) ? to : null,
  };
}

// Helper: resolve unit cost for an invoice line item considering batch, BOM, product purchasePrice, and dual-unit
function resolveItemLineCost(
  item: any,
  prod: any,
  batchRateMap: Map<string, number>,
  bomCostMap: Map<string, number>
): number {
  const pid = item.productId ? String(item.productId) : '';
  const qty = Number(item.quantity || 0);
  if (qty <= 0) return 0;

  let basePrimaryCost = Number(prod?.purchasePrice || 0);
  if (pid && bomCostMap.has(pid) && (bomCostMap.get(pid) || 0) > 0) {
    basePrimaryCost = bomCostMap.get(pid)!;
  }

  const batchNo = item.batchNo || (Array.isArray(item.batches) && item.batches[0]?.batchNo) || '';
  if (pid && batchNo) {
    const bRate = batchRateMap.get(`${pid}__${String(batchNo).trim()}`);
    if (bRate && bRate > 0) basePrimaryCost = bRate;
  }

  // Handle secondary unit conversion (e.g. Box -> Piece)
  const usedQty = item.convertedQty && item.convertedQty > 0 ? Number(item.convertedQty) : null;
  if (usedQty !== null && prod?.secondaryUnit && item.unit === prod.secondaryUnit) {
    return round2(basePrimaryCost * usedQty);
  }
  const convRate = Number(prod?.conversionRate || 0);
  if (prod?.secondaryUnit && item.unit === prod.secondaryUnit && convRate > 0) {
    return round2((basePrimaryCost / convRate) * qty);
  }
  return round2(basePrimaryCost * qty);
}

async function loadCostMaps(businessId: mongoose.Types.ObjectId) {
  const [products, batches, boms] = await Promise.all([
    Product.find({ businessId }).lean(),
    Batch.find({ businessId }).select('productId batchNo purchaseRate').lean(),
    BOM.find({ businessId, isActive: true }).lean(),
  ]);

  const prodMap = new Map<string, any>();
  products.forEach((p: any) => prodMap.set(String(p._id), p));

  const batchRateMap = new Map<string, number>();
  batches.forEach((b: any) => {
    if (b.purchaseRate > 0) {
      batchRateMap.set(`${String(b.productId)}__${String(b.batchNo || '').trim()}`, Number(b.purchaseRate));
    }
  });

  const bomCostMap = new Map<string, number>();
  boms.forEach((bom: any) => {
    const matCost = (bom.components || []).reduce(
      (s: number, c: any) => s + Number(c.quantity || 0) * Number(c.costPerUnit || 0),
      0
    );
    const total = matCost + Number(bom.directLaborCost || 0) + Number(bom.manufacturingOverhead || 0);
    const outQty = bom.outputQuantity && bom.outputQuantity > 0 ? bom.outputQuantity : 1;
    bomCostMap.set(String(bom.productId), total / outQty);
  });

  return { prodMap, batchRateMap, bomCostMap };
}

// ─── 1. MARGIN ANALYSIS (BY PRODUCT, CUSTOMER, CATEGORY, BRAND, INVOICE) ──────
export const getMarginAnalysisReport = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    const { dimension = 'item', fromDate, toDate, search } = req.query as Record<string, string>;
    const { from, to } = parseDateBounds(fromDate, toDate);

    const invMatch: any = { businessId, status: { $nin: ['cancelled', 'draft'] } };
    if (from || to) {
      invMatch.invoiceDate = {};
      if (from) invMatch.invoiceDate.$gte = from;
      if (to) invMatch.invoiceDate.$lte = to;
    }

    const [invoices, { prodMap, batchRateMap, bomCostMap }] = await Promise.all([
      Invoice.find(invMatch).sort({ invoiceDate: -1 }).lean(),
      loadCostMaps(businessId),
    ]);

    const map = new Map<string, any>();

    if (dimension === 'invoice') {
      for (const inv of invoices as any[]) {
        let cost = 0;
        let qty = 0;
        for (const item of inv.lineItems || []) {
          const prod = item.productId ? prodMap.get(String(item.productId)) : null;
          cost += resolveItemLineCost(item, prod, batchRateMap, bomCostMap);
          qty += Number(item.quantity || 0);
        }
        const revenue = round2(Number(inv.totalTaxableAmount || inv.grandTotal || 0));
        const totalCost = round2(cost);
        const profit = round2(revenue - totalCost);
        const marginPct = revenue > 0 ? round2((profit / revenue) * 100) : 0;

        map.set(String(inv._id), {
          id: String(inv._id),
          invoiceId: inv._id,
          name: inv.invoiceNumber,
          secondaryLabel: inv.customerSnapshot?.name || 'Cash Customer',
          date: inv.invoiceDate,
          qtySold: round2(qty),
          txnCount: 1,
          revenue,
          cost: totalCost,
          profit,
          marginPct,
        });
      }
    } else if (dimension === 'customer') {
      for (const inv of invoices as any[]) {
        const cid = inv.customerId ? String(inv.customerId) : 'cash';
        const cname = inv.customerSnapshot?.name || 'Cash Customer';
        if (!map.has(cid)) {
          map.set(cid, {
            id: cid !== 'cash' ? cid : undefined,
            customerId: cid !== 'cash' ? cid : undefined,
            name: cname,
            secondaryLabel: '',
            qtySold: 0,
            txnCount: 0,
            revenue: 0,
            cost: 0,
          });
        }
        const entry = map.get(cid);
        entry.txnCount += 1;
        entry.revenue = round2(entry.revenue + Number(inv.totalTaxableAmount || inv.grandTotal || 0));
        for (const item of inv.lineItems || []) {
          const prod = item.productId ? prodMap.get(String(item.productId)) : null;
          entry.cost = round2(entry.cost + resolveItemLineCost(item, prod, batchRateMap, bomCostMap));
          entry.qtySold = round2(entry.qtySold + Number(item.quantity || 0));
        }
      }
    } else {
      // 'item' | 'brand' | 'category'
      for (const inv of invoices as any[]) {
        for (const item of inv.lineItems || []) {
          const pid = item.productId ? String(item.productId) : '';
          const prod = pid ? prodMap.get(pid) : null;
          let key = pid || item.productName || 'Misc';
          let label = item.productName || prod?.name || 'Unknown Item';
          let sub = prod?.category || prod?.brand || '';

          if (dimension === 'brand') {
            key = prod?.brand || 'Unbranded';
            label = key;
            sub = '';
          } else if (dimension === 'category') {
            key = prod?.category || prod?.group || 'Uncategorized';
            label = key;
            sub = '';
          }

          if (!map.has(key)) {
            map.set(key, {
              id: dimension === 'item' ? pid : key,
              name: label,
              secondaryLabel: sub,
              qtySold: 0,
              txnCount: 0,
              revenue: 0,
              cost: 0,
            });
          }
          const entry = map.get(key);
          const lineRev = Number(item.taxableAmount || item.totalAmount || 0);
          const lineCost = resolveItemLineCost(item, prod, batchRateMap, bomCostMap);
          entry.revenue = round2(entry.revenue + lineRev);
          entry.cost = round2(entry.cost + lineCost);
          entry.qtySold = round2(entry.qtySold + Number(item.quantity || 0));
          entry.txnCount += 1;
        }
      }
    }

    const q = (search || '').trim().toLowerCase();
    const rows = Array.from(map.values())
      .map((r) => {
        const profit = round2((r.revenue || 0) - (r.cost || 0));
        const marginPct = r.revenue > 0 ? round2((profit / r.revenue) * 100) : 0;
        return { ...r, profit, marginPct };
      })
      .filter((r) => !q || `${r.name} ${r.secondaryLabel || ''}`.toLowerCase().includes(q))
      .sort((a, b) => b.profit - a.profit);

    const totalRevenue = round2(rows.reduce((s, r) => s + r.revenue, 0));
    const totalCost = round2(rows.reduce((s, r) => s + r.cost, 0));
    const totalProfit = round2(totalRevenue - totalCost);
    const overallMarginPct = totalRevenue > 0 ? round2((totalProfit / totalRevenue) * 100) : 0;

    res.json({
      success: true,
      data: {
        summary: {
          totalRevenue,
          totalCost,
          totalProfit,
          overallMarginPct,
          recordCount: rows.length,
        },
        data: rows,
      },
    });
  } catch (e: any) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ─── 2. PRODUCT PERFORMANCE (TOP, BOTTOM, ABC) ───────────────────────────────
export const getProductPerformanceReport = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    const { fromDate, toDate, search } = req.query as Record<string, string>;
    const { from, to } = parseDateBounds(fromDate, toDate);

    const invMatch: any = { businessId, status: { $nin: ['cancelled', 'draft'] } };
    if (from || to) {
      invMatch.invoiceDate = {};
      if (from) invMatch.invoiceDate.$gte = from;
      if (to) invMatch.invoiceDate.$lte = to;
    }

    const [invoices, { prodMap, batchRateMap, bomCostMap }] = await Promise.all([
      Invoice.find(invMatch).lean(),
      loadCostMaps(businessId),
    ]);

    const agg = new Map<string, any>();

    // Seed with active products so bottom-movers also capture zero-sale stocked items
    prodMap.forEach((p: any, pid: string) => {
      if (p.type === 'product' && p.isActive !== false) {
        agg.set(pid, {
          productId: pid,
          itemCode: p.sku || p.hsnCode || '-',
          itemName: p.name,
          category: p.category || p.group || 'General',
          unit: p.unit || 'Nos',
          currentStock: round2(Number(p.currentStock || 0)),
          quantitySold: 0,
          revenue: 0,
          cost: 0,
          lastSoldDate: null as Date | null,
        });
      }
    });

    for (const inv of invoices as any[]) {
      for (const item of inv.lineItems || []) {
        const pid = item.productId ? String(item.productId) : item.productName;
        if (!pid) continue;
        const prod = item.productId ? prodMap.get(pid) : null;

        if (!agg.has(pid)) {
          agg.set(pid, {
            productId: item.productId ? pid : undefined,
            itemCode: prod?.sku || item.hsnCode || '-',
            itemName: item.productName || prod?.name || 'Unknown',
            category: prod?.category || prod?.group || 'General',
            unit: item.unit || prod?.unit || 'Nos',
            currentStock: round2(Number(prod?.currentStock || 0)),
            quantitySold: 0,
            revenue: 0,
            cost: 0,
            lastSoldDate: null as Date | null,
          });
        }

        const entry = agg.get(pid);
        entry.quantitySold = round2(entry.quantitySold + Number(item.quantity || 0));
        entry.revenue = round2(entry.revenue + Number(item.totalAmount || 0));
        entry.cost = round2(entry.cost + resolveItemLineCost(item, prod, batchRateMap, bomCostMap));
        const d = new Date(inv.invoiceDate);
        if (!entry.lastSoldDate || d > entry.lastSoldDate) entry.lastSoldDate = d;
      }
    }

    const q = (search || '').trim().toLowerCase();
    const allItems = Array.from(agg.values())
      .map((r) => {
        const profit = round2(r.revenue - r.cost);
        const marginPct = r.revenue > 0 ? round2((profit / r.revenue) * 100) : 0;
        return { ...r, profit, marginPct };
      })
      .filter(
        (r) =>
          !q ||
          `${r.itemName} ${r.itemCode} ${r.category}`.toLowerCase().includes(q)
      );

    const soldItems = allItems.filter((r) => r.quantitySold > 0 || r.revenue > 0);
    const topProducts = [...soldItems].sort((a, b) => b.revenue - a.revenue).slice(0, 100);
    const bottomProducts = [...allItems].sort((a, b) => a.revenue - b.revenue || a.quantitySold - b.quantitySold).slice(0, 100);

    // ABC classification on sold items descending by revenue
    const totalRevenue = round2(soldItems.reduce((s, r) => s + r.revenue, 0));
    let cumulative = 0;
    const abcProducts = [...soldItems]
      .sort((a, b) => b.revenue - a.revenue)
      .map((r) => {
        cumulative += r.revenue;
        const cumulativePct = totalRevenue > 0 ? round2((cumulative / totalRevenue) * 100) : 0;
        const contributionPct = totalRevenue > 0 ? round2((r.revenue / totalRevenue) * 100) : 0;
        let abcClass: 'A' | 'B' | 'C' = 'C';
        if (cumulativePct <= 70) abcClass = 'A';
        else if (cumulativePct <= 90) abcClass = 'B';
        return { ...r, contributionPct, cumulativePct, abcClass };
      });

    res.json({
      success: true,
      data: {
        summary: {
          totalActiveProducts: allItems.length,
          soldProductsCount: soldItems.length,
          totalRevenue,
          totalQtySold: round2(soldItems.reduce((s, r) => s + r.quantitySold, 0)),
          avgMarginPct:
            soldItems.length > 0
              ? round2(soldItems.reduce((s, r) => s + r.marginPct, 0) / soldItems.length)
              : 0,
          aCount: abcProducts.filter((x) => x.abcClass === 'A').length,
          bCount: abcProducts.filter((x) => x.abcClass === 'B').length,
          cCount: abcProducts.filter((x) => x.abcClass === 'C').length,
        },
        topProducts,
        bottomProducts,
        abcProducts,
      },
    });
  } catch (e: any) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ─── 3. RECEIVABLE & PAYABLE AGING (BUCKETED 0-30, 31-60, 61-90, 91-180, 180+) ──
export const getAgingSummaryReport = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    const { fromDate, toDate, search } = req.query as Record<string, string>;
    const { from, to } = parseDateBounds(fromDate, toDate);

    const invQuery: any = { businessId, balance: { $gt: 0 }, status: { $nin: ['cancelled', 'draft'] } };
    const billQuery: any = { businessId, balance: { $gt: 0 }, status: { $nin: ['cancelled', 'draft'] } };
    if (from || to) {
      invQuery.invoiceDate = {};
      billQuery.billDate = {};
      if (from) {
        invQuery.invoiceDate.$gte = from;
        billQuery.billDate.$gte = from;
      }
      if (to) {
        invQuery.invoiceDate.$lte = to;
        billQuery.billDate.$lte = to;
      }
    }

    const [invoices, bills] = await Promise.all([
      Invoice.find(invQuery).populate('customerId', 'name mobile').lean(),
      PurchaseBill.find(billQuery).populate('supplierId', 'name mobile').lean(),
    ]);

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const q = (search || '').trim().toLowerCase();

    const getBucketKey = (days: number): 'b0_30' | 'b31_60' | 'b61_90' | 'b91_180' | 'b180plus' => {
      if (days <= 30) return 'b0_30';
      if (days <= 60) return 'b31_60';
      if (days <= 90) return 'b61_90';
      if (days <= 180) return 'b91_180';
      return 'b180plus';
    };

    const recMap = new Map<string, any>();
    for (const inv of invoices as any[]) {
      const partyId = inv.customerId?._id ? String(inv.customerId._id) : inv.customerId ? String(inv.customerId) : '';
      const partyName = inv.customerId?.name || inv.customerSnapshot?.name || 'Cash Customer';
      const mobile = inv.customerId?.mobile || inv.customerSnapshot?.mobile || '';
      const key = partyId || partyName;

      const refDate = new Date(inv.dueDate || inv.invoiceDate);
      refDate.setHours(0, 0, 0, 0);
      const ageDays = Math.max(0, Math.round((today.getTime() - refDate.getTime()) / (1000 * 60 * 60 * 24)));
      const bucket = getBucketKey(ageDays);
      const amt = round2(Number(inv.balance || 0));

      if (!recMap.has(key)) {
        recMap.set(key, {
          partyId: partyId || undefined,
          partyName,
          mobile,
          billCount: 0,
          b0_30: 0,
          b31_60: 0,
          b61_90: 0,
          b91_180: 0,
          b180plus: 0,
          totalOutstanding: 0,
        });
      }
      const entry = recMap.get(key);
      entry.billCount += 1;
      entry[bucket] = round2(entry[bucket] + amt);
      entry.totalOutstanding = round2(entry.totalOutstanding + amt);
    }

    const payMap = new Map<string, any>();
    for (const bill of bills as any[]) {
      const partyId = bill.supplierId?._id ? String(bill.supplierId._id) : bill.supplierId ? String(bill.supplierId) : '';
      const partyName = bill.supplierId?.name || bill.supplierSnapshot?.name || 'Supplier';
      const mobile = bill.supplierId?.mobile || bill.supplierSnapshot?.mobile || '';
      const key = partyId || partyName;

      const refDate = new Date(bill.dueDate || bill.billDate);
      refDate.setHours(0, 0, 0, 0);
      const ageDays = Math.max(0, Math.round((today.getTime() - refDate.getTime()) / (1000 * 60 * 60 * 24)));
      const bucket = getBucketKey(ageDays);
      const amt = round2(Number(bill.balance || 0));

      if (!payMap.has(key)) {
        payMap.set(key, {
          partyId: partyId || undefined,
          partyName,
          mobile,
          billCount: 0,
          b0_30: 0,
          b31_60: 0,
          b61_90: 0,
          b91_180: 0,
          b180plus: 0,
          totalOutstanding: 0,
        });
      }
      const entry = payMap.get(key);
      entry.billCount += 1;
      entry[bucket] = round2(entry[bucket] + amt);
      entry.totalOutstanding = round2(entry.totalOutstanding + amt);
    }

    const receivables = Array.from(recMap.values())
      .filter((r) => !q || `${r.partyName} ${r.mobile}`.toLowerCase().includes(q))
      .sort((a, b) => b.totalOutstanding - a.totalOutstanding);

    const payables = Array.from(payMap.values())
      .filter((r) => !q || `${r.partyName} ${r.mobile}`.toLowerCase().includes(q))
      .sort((a, b) => b.totalOutstanding - a.totalOutstanding);

    res.json({
      success: true,
      data: {
        receivables,
        payables,
      },
    });
  } catch (e: any) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ─── 4. ACTIVE RECURRING / UNPAID REPEAT INVOICES ─────────────────────────────
export const getActiveRecurringInvoicesReport = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    const { fromDate, toDate, search, status } = req.query as Record<string, string>;
    const { from, to } = parseDateBounds(fromDate, toDate);

    // Fetch all non-cancelled sales invoices to determine customer billing frequency + unpaid invoices
    const [allInvoices, recurringReminders] = await Promise.all([
      Invoice.find({ businessId, status: { $nin: ['cancelled', 'draft'] } })
        .populate('customerId', 'name mobile')
        .sort({ invoiceDate: -1 })
        .lean(),
      Reminder.find({ businessId, recurrence: { $ne: 'none' }, status: 'pending' })
        .sort({ reminderDate: 1 })
        .lean(),
    ]);

    // Count invoice count per customer to infer billing frequency
    const custInvoiceCount = new Map<string, number>();
    allInvoices.forEach((inv: any) => {
      const key = inv.customerId?._id ? String(inv.customerId._id) : (inv.customerSnapshot?.name || 'Cash');
      custInvoiceCount.set(key, (custInvoiceCount.get(key) || 0) + 1);
    });

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const inNext30 = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);
    const q = (search || '').trim().toLowerCase();

    const rows: any[] = [];

    for (const inv of allInvoices as any[]) {
      const balance = round2(Number(inv.balance || 0));
      if (balance <= 0) continue;

      const invDate = new Date(inv.invoiceDate);
      if (from && invDate < from) continue;
      if (to && invDate > to) continue;

      const custId = inv.customerId?._id ? String(inv.customerId._id) : inv.customerId ? String(inv.customerId) : '';
      const customerName = inv.customerId?.name || inv.customerSnapshot?.name || 'Cash Customer';
      const invCount = custInvoiceCount.get(custId || customerName) || 1;
      const dueDate = inv.dueDate ? new Date(inv.dueDate) : new Date(invDate.getTime() + 30 * 24 * 60 * 60 * 1000);
      const isOverdue = dueDate < today;
      const derivedStatus = isOverdue ? 'Overdue' : inv.amountReceived > 0 ? 'Partial' : 'Unpaid';

      if (status && status !== 'all' && derivedStatus.toLowerCase() !== status.toLowerCase()) continue;

      const row = {
        sourceType: 'Invoice',
        recordId: String(inv._id),
        customerId: custId || undefined,
        recurringInvoiceNumber: inv.invoiceNumber,
        customer: customerName,
        frequency: invCount >= 3 ? 'Repeat Customer' : invCount === 2 ? 'Returning' : 'One-Time / Credit',
        startDate: inv.invoiceDate,
        nextBillingDate: dueDate,
        amount: round2(Number(inv.grandTotal || 0)),
        balanceDue: balance,
        status: derivedStatus,
      };

      if (q && !`${row.recurringInvoiceNumber} ${row.customer} ${row.frequency} ${row.status}`.toLowerCase().includes(q)) {
        continue;
      }
      rows.push(row);
    }

    // Also include scheduled recurring payment/bill reminders
    for (const rem of recurringReminders as any[]) {
      const remDate = new Date(`${rem.reminderDate}T00:00:00`);
      if (from && remDate < from) continue;
      if (to && remDate > to) continue;

      const freqLabel = rem.recurrence
        ? rem.recurrence.charAt(0).toUpperCase() + rem.recurrence.slice(1)
        : 'Monthly';
      const derivedStatus = remDate < today ? 'Overdue' : 'Scheduled';

      if (status && status !== 'all' && derivedStatus.toLowerCase() !== status.toLowerCase()) continue;

      const row = {
        sourceType: 'Reminder',
        recordId: String(rem._id),
        recurringInvoiceNumber: rem.consumerNo ? `REM-${rem.consumerNo}` : `REM-${String(rem._id).slice(-5).toUpperCase()}`,
        customer: rem.partyName ? `${rem.partyName} (${rem.title})` : rem.title,
        frequency: freqLabel,
        startDate: rem.createdAt || remDate,
        nextBillingDate: remDate,
        amount: round2(Number(rem.amount || 0)),
        balanceDue: round2(Number(rem.amount || 0)),
        status: derivedStatus,
      };

      if (q && !`${row.recurringInvoiceNumber} ${row.customer} ${row.frequency} ${row.status}`.toLowerCase().includes(q)) {
        continue;
      }
      rows.push(row);
    }

    rows.sort((a, b) => new Date(a.nextBillingDate).getTime() - new Date(b.nextBillingDate).getTime());

    const activeRecurringInvoices = rows.length;
    const totalPendingValue = round2(rows.reduce((s, r) => s + r.balanceDue, 0));
    const nextBillingAmount = round2(
      rows
        .filter((r) => new Date(r.nextBillingDate) <= inNext30)
        .reduce((s, r) => s + r.balanceDue, 0)
    );
    const overdueCount = rows.filter((r) => r.status === 'Overdue').length;

    res.json({
      success: true,
      data: {
        summary: {
          activeRecurringInvoices,
          monthlyRecurringRevenue: totalPendingValue,
          nextBillingAmount,
          upcomingRenewals: overdueCount,
        },
        data: rows,
      },
    });
  } catch (e: any) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ─── 5. MONTHLY EXPENSE-WISE REPORT (WITH CATEGORY SPECTRUM) ─────────────────
export const getMonthlyExpenseReport = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    const { fromDate, toDate, category, paymentMode, search } = req.query as Record<string, string>;
    const { from, to } = parseDateBounds(fromDate, toDate);

    const match: any = { businessId };
    if (from || to) {
      match.date = {};
      if (from) match.date.$gte = from;
      if (to) match.date.$lte = to;
    }

    const allExpenses = await Expense.find(match).sort({ date: -1 }).lean();

    const categorySet = new Set<string>();
    const paymentModeSet = new Set<string>();
    allExpenses.forEach((e: any) => {
      categorySet.add((e.category || 'Uncategorized').trim());
      paymentModeSet.add((e.paymentMode || 'Cash').trim());
    });

    const q = (search || '').trim().toLowerCase();
    const filteredExpenses = allExpenses.filter((e: any) => {
      const cat = (e.category || 'Uncategorized').trim();
      const mode = (e.paymentMode || 'Cash').trim();
      if (category && category !== 'ALL' && cat.toLowerCase() !== category.toLowerCase()) return false;
      if (paymentMode && paymentMode !== 'ALL' && mode.toLowerCase() !== paymentMode.toLowerCase()) return false;
      if (q) {
        const hit =
          cat.toLowerCase().includes(q) ||
          (e.vendorName || '').toLowerCase().includes(q) ||
          (e.notes || '').toLowerCase().includes(q) ||
          mode.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });

    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    interface MonthBucket {
      monthKey: string;
      monthLabel: string;
      monthShort: string;
      totalAmount: number;
      baseAmount: number;
      taxAmount: number;
      count: number;
      byCategory: Record<string, number>;
    }

    const monthMap = new Map<string, MonthBucket>();
    const catTotalMap = new Map<string, { category: string; totalAmount: number; baseAmount: number; taxAmount: number; count: number }>();
    const monthCatMap = new Map<string, {
      monthKey: string;
      monthLabel: string;
      category: string;
      count: number;
      baseAmount: number;
      taxAmount: number;
      totalAmount: number;
      modes: Set<string>;
    }>();

    let totalSpend = 0;
    let totalBase = 0;
    let totalTax = 0;

    const entries: any[] = [];

    for (const e of filteredExpenses as any[]) {
      const d = new Date(e.date);
      if (isNaN(d.getTime())) continue;
      const yyyy = d.getFullYear();
      const mm = d.getMonth();
      const monthKey = `${yyyy}-${String(mm + 1).padStart(2, '0')}`;
      const monthLabel = `${monthNames[mm]} ${yyyy}`;
      const monthShort = `${monthNames[mm]} '${String(yyyy).slice(-2)}`;

      const cat = (e.category || 'Uncategorized').trim();
      const mode = (e.paymentMode || 'Cash').trim();
      const base = Number(e.amount || 0);
      const tax = Number(e.cgst || 0) + Number(e.sgst || 0) + Number(e.igst || 0);
      const total = Number(e.totalWithTax ?? (base + tax));

      totalSpend += total;
      totalBase += base;
      totalTax += tax;

      if (!monthMap.has(monthKey)) {
        monthMap.set(monthKey, {
          monthKey,
          monthLabel,
          monthShort,
          totalAmount: 0,
          baseAmount: 0,
          taxAmount: 0,
          count: 0,
          byCategory: {},
        });
      }
      const mb = monthMap.get(monthKey)!;
      mb.totalAmount = round2(mb.totalAmount + total);
      mb.baseAmount = round2(mb.baseAmount + base);
      mb.taxAmount = round2(mb.taxAmount + tax);
      mb.count += 1;
      mb.byCategory[cat] = round2((mb.byCategory[cat] || 0) + total);

      if (!catTotalMap.has(cat)) {
        catTotalMap.set(cat, { category: cat, totalAmount: 0, baseAmount: 0, taxAmount: 0, count: 0 });
      }
      const ct = catTotalMap.get(cat)!;
      ct.totalAmount = round2(ct.totalAmount + total);
      ct.baseAmount = round2(ct.baseAmount + base);
      ct.taxAmount = round2(ct.taxAmount + tax);
      ct.count += 1;

      const mcKey = `${monthKey}__${cat}`;
      if (!monthCatMap.has(mcKey)) {
        monthCatMap.set(mcKey, {
          monthKey,
          monthLabel,
          category: cat,
          count: 0,
          baseAmount: 0,
          taxAmount: 0,
          totalAmount: 0,
          modes: new Set<string>(),
        });
      }
      const mc = monthCatMap.get(mcKey)!;
      mc.count += 1;
      mc.baseAmount = round2(mc.baseAmount + base);
      mc.taxAmount = round2(mc.taxAmount + tax);
      mc.totalAmount = round2(mc.totalAmount + total);
      mc.modes.add(mode);

      if (entries.length < 500) {
        entries.push({
          _id: String(e._id),
          voucherNumber: `EXP-${String(e._id).slice(-6).toUpperCase()}`,
          date: e.date,
          monthKey,
          monthLabel,
          category: cat,
          vendorName: e.vendorName || '-',
          paymentMode: mode,
          baseAmount: round2(base),
          taxAmount: round2(tax),
          totalAmount: round2(total),
          notes: e.notes || '-',
        });
      }
    }

    const months = Array.from(monthMap.values())
      .sort((a, b) => a.monthKey.localeCompare(b.monthKey))
      .map((m, idx, arr) => {
        const sortedCats = Object.entries(m.byCategory).sort((a, b) => b[1] - a[1]);
        const prev = idx > 0 ? arr[idx - 1].totalAmount : 0;
        const growthPct = idx > 0 && prev > 0 ? round2(((m.totalAmount - prev) / prev) * 100) : 0;
        return {
          ...m,
          topCategory: sortedCats[0]?.[0] || '-',
          topCategoryAmount: round2(sortedCats[0]?.[1] || 0),
          growthPct,
        };
      });

    const categoryTotals = Array.from(catTotalMap.values())
      .sort((a, b) => b.totalAmount - a.totalAmount)
      .map((c) => ({
        ...c,
        sharePct: totalSpend > 0 ? round2((c.totalAmount / totalSpend) * 100) : 0,
      }));

    const rows = Array.from(monthCatMap.values())
      .sort((a, b) => b.monthKey.localeCompare(a.monthKey) || b.totalAmount - a.totalAmount)
      .map((r) => {
        const mTotal = monthMap.get(r.monthKey)?.totalAmount || 0;
        return {
          monthKey: r.monthKey,
          monthLabel: r.monthLabel,
          category: r.category,
          count: r.count,
          baseAmount: r.baseAmount,
          taxAmount: r.taxAmount,
          totalAmount: r.totalAmount,
          shareOfMonthPct: mTotal > 0 ? round2((r.totalAmount / mTotal) * 100) : 0,
          shareOfTotalPct: totalSpend > 0 ? round2((r.totalAmount / totalSpend) * 100) : 0,
          paymentModes: Array.from(r.modes).join(', '),
        };
      });

    const peakMonth = months.reduce(
      (best, m) => (m.totalAmount > best.totalAmount ? m : best),
      { monthLabel: '-', totalAmount: 0 } as any
    );

    res.json({
      success: true,
      data: {
        summary: {
          totalSpend: round2(totalSpend),
          totalBase: round2(totalBase),
          totalTax: round2(totalTax),
          totalEntries: filteredExpenses.length,
          activeMonths: months.length,
          monthlyAverage: months.length > 0 ? round2(totalSpend / months.length) : 0,
          peakMonthLabel: peakMonth.monthLabel,
          peakMonthAmount: round2(peakMonth.totalAmount || 0),
          topCategory: categoryTotals[0]?.category || '-',
          topCategoryAmount: round2(categoryTotals[0]?.totalAmount || 0),
        },
        categories: categoryTotals.map((c) => c.category),
        allCategories: Array.from(categorySet).sort(),
        allPaymentModes: Array.from(paymentModeSet).sort(),
        categoryTotals,
        months,
        rows,
        entries,
      },
    });
  } catch (e: any) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ─── 6. AREA-WISE SALES REPORT (GEO / WORLD MAP DATA) ────────────────────────
export const getAreaWiseSalesReport = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    const { fromDate, toDate, country, state, search } = req.query as Record<string, string>;
    const { from, to } = parseDateBounds(fromDate, toDate);

    const invMatch: any = { businessId, status: { $nin: ['cancelled', 'draft'] } };
    if (from || to) {
      invMatch.invoiceDate = {};
      if (from) invMatch.invoiceDate.$gte = from;
      if (to) invMatch.invoiceDate.$lte = to;
    }

    const [invoices, customers] = await Promise.all([
      Invoice.find(invMatch).sort({ invoiceDate: -1 }).lean(),
      Customer.find({ businessId }).select('name billingAddress mobile gstin').lean(),
    ]);

    const customerMap = new Map<string, any>();
    (customers as any[]).forEach((c) => customerMap.set(String(c._id), c));

    const countrySet = new Set<string>();
    const stateSet = new Set<string>();

    const cleanPart = (val?: string) => (val || '').replace(/\s+/g, ' ').trim();

    const extractCityFromAddress = (addr?: string, fallbackState?: string): string => {
      const s = cleanPart(addr);
      if (!s) return '';
      const parts = s
        .split(',')
        .map((p) => p.replace(/\b\d{5,6}\b/g, '').trim())
        .filter((p) => p.length > 1 && !/^(india|gujarat|maharashtra|delhi|rajasthan|karnataka|tamil nadu|telangana|uttar pradesh)$/i.test(p));
      if (parts.length === 0) return '';
      // Prefer last meaningful segment that isn't identical to state
      for (let i = parts.length - 1; i >= 0; i--) {
        if (!fallbackState || parts[i].toLowerCase() !== fallbackState.toLowerCase()) {
          return parts[i];
        }
      }
      return parts[parts.length - 1];
    };

    interface AreaBucket {
      areaKey: string;
      city: string;
      state: string;
      country: string;
      areaLabel: string;
      invoiceCount: number;
      customerIds: Set<string>;
      customerSales: Map<string, { id: string; name: string; sales: number; invoices: number }>;
      productQty: Map<string, number>;
      totalQty: number;
      taxableAmount: number;
      gstAmount: number;
      discountAmount: number;
      totalSales: number;
      totalReceived: number;
      outstanding: number;
      lastSaleDate: Date | null;
      recentInvoices: any[];
    }

    const areaMap = new Map<string, AreaBucket>();
    const q = (search || '').trim().toLowerCase();

    for (const inv of invoices as any[]) {
      const cust = inv.customerId ? customerMap.get(String(inv.customerId)) : null;
      const ctry = cleanPart(cust?.billingAddress?.country) || 'India';
      const st = cleanPart(cust?.billingAddress?.state) || cleanPart(inv.placeOfSupply) || 'Unspecified';
      const parsedCity =
        cleanPart(cust?.billingAddress?.city) ||
        extractCityFromAddress(inv.shippingAddress, st) ||
        extractCityFromAddress(inv.customerSnapshot?.address, st) ||
        (st !== 'Unspecified' ? st : 'Local / Walk-in');

      countrySet.add(ctry);
      stateSet.add(st);

      if (country && country !== 'ALL' && ctry.toLowerCase() !== country.toLowerCase()) continue;
      if (state && state !== 'ALL' && st.toLowerCase() !== state.toLowerCase()) continue;

      const areaLabel = parsedCity.toLowerCase() === st.toLowerCase() ? `${st}, ${ctry}` : `${parsedCity}, ${st}`;
      if (q) {
        const hit =
          areaLabel.toLowerCase().includes(q) ||
          ctry.toLowerCase().includes(q) ||
          st.toLowerCase().includes(q) ||
          parsedCity.toLowerCase().includes(q) ||
          (inv.customerSnapshot?.name || '').toLowerCase().includes(q) ||
          (inv.invoiceNumber || '').toLowerCase().includes(q);
        if (!hit) continue;
      }

      const areaKey = `${ctry.toLowerCase()}|${st.toLowerCase()}|${parsedCity.toLowerCase()}`;
      if (!areaMap.has(areaKey)) {
        areaMap.set(areaKey, {
          areaKey,
          city: parsedCity,
          state: st,
          country: ctry,
          areaLabel,
          invoiceCount: 0,
          customerIds: new Set<string>(),
          customerSales: new Map(),
          productQty: new Map(),
          totalQty: 0,
          taxableAmount: 0,
          gstAmount: 0,
          discountAmount: 0,
          totalSales: 0,
          totalReceived: 0,
          outstanding: 0,
          lastSaleDate: null,
          recentInvoices: [],
        });
      }

      const b = areaMap.get(areaKey)!;
      const grandTotal = Number(inv.grandTotal || 0);
      const received = Number(inv.amountReceived || 0);
      const balance = Math.max(0, Number(inv.balance ?? grandTotal - received));
      const invQty = (inv.lineItems || []).reduce((s: number, li: any) => s + Number(li.quantity || 0), 0);

      b.invoiceCount += 1;
      b.totalQty = round2(b.totalQty + invQty);
      b.taxableAmount = round2(b.taxableAmount + Number(inv.totalTaxableAmount || inv.subtotal || 0));
      b.gstAmount = round2(b.gstAmount + Number(inv.totalGST || 0));
      b.discountAmount = round2(b.discountAmount + Number(inv.totalDiscount || inv.discountAmount || 0));
      b.totalSales = round2(b.totalSales + grandTotal);
      b.totalReceived = round2(b.totalReceived + received);
      b.outstanding = round2(b.outstanding + balance);

      const invDate = inv.invoiceDate ? new Date(inv.invoiceDate) : null;
      if (invDate && (!b.lastSaleDate || invDate > b.lastSaleDate)) {
        b.lastSaleDate = invDate;
      }

      const custId = inv.customerId ? String(inv.customerId) : `cash:${inv.customerSnapshot?.name || 'Walk-in'}`;
      const custName = inv.customerSnapshot?.name || cust?.name || 'Cash Customer';
      b.customerIds.add(custId);

      const cs = b.customerSales.get(custId) || { id: inv.customerId ? String(inv.customerId) : '', name: custName, sales: 0, invoices: 0 };
      cs.sales = round2(cs.sales + grandTotal);
      cs.invoices += 1;
      b.customerSales.set(custId, cs);

      for (const li of inv.lineItems || []) {
        const pName = li.productName || 'Item';
        b.productQty.set(pName, round2((b.productQty.get(pName) || 0) + Number(li.quantity || 0)));
      }

      if (b.recentInvoices.length < 15) {
        b.recentInvoices.push({
          _id: String(inv._id),
          invoiceNumber: inv.invoiceNumber,
          invoiceDate: inv.invoiceDate,
          customerId: inv.customerId ? String(inv.customerId) : undefined,
          customerName: custName,
          grandTotal: round2(grandTotal),
          balance: round2(balance),
          status: inv.status,
        });
      }
    }

    const totalSalesAll = Array.from(areaMap.values()).reduce((s, a) => s + a.totalSales, 0);
    const totalReceivedAll = Array.from(areaMap.values()).reduce((s, a) => s + a.totalReceived, 0);
    const totalOutstandingAll = Array.from(areaMap.values()).reduce((s, a) => s + a.outstanding, 0);
    const totalInvoicesAll = Array.from(areaMap.values()).reduce((s, a) => s + a.invoiceCount, 0);
    const uniqueCountries = new Set<string>();
    const uniqueStates = new Set<string>();
    const uniqueCustAll = new Set<string>();

    const areas = Array.from(areaMap.values())
      .map((a) => {
        uniqueCountries.add(a.country);
        uniqueStates.add(a.state);
        a.customerIds.forEach((id) => uniqueCustAll.add(id));
        const topProdEntry = Array.from(a.productQty.entries()).sort((x, y) => y[1] - x[1])[0];
        const topCustomers = Array.from(a.customerSales.values()).sort((x, y) => y.sales - x.sales).slice(0, 8);
        return {
          areaKey: a.areaKey,
          areaLabel: a.areaLabel,
          city: a.city,
          state: a.state,
          country: a.country,
          invoiceCount: a.invoiceCount,
          customerCount: a.customerIds.size,
          totalQty: a.totalQty,
          taxableAmount: a.taxableAmount,
          gstAmount: a.gstAmount,
          discountAmount: a.discountAmount,
          totalSales: a.totalSales,
          totalReceived: a.totalReceived,
          outstanding: a.outstanding,
          avgOrderValue: a.invoiceCount > 0 ? round2(a.totalSales / a.invoiceCount) : 0,
          sharePct: totalSalesAll > 0 ? round2((a.totalSales / totalSalesAll) * 100) : 0,
          topProduct: topProdEntry?.[0] || '-',
          lastSaleDate: a.lastSaleDate,
          topCustomers,
          recentInvoices: a.recentInvoices,
        };
      })
      .sort((a, b) => b.totalSales - a.totalSales);

    const countryRollupMap = new Map<string, { country: string; sales: number; invoices: number; areas: number }>();
    areas.forEach((a) => {
      const cur = countryRollupMap.get(a.country) || { country: a.country, sales: 0, invoices: 0, areas: 0 };
      cur.sales = round2(cur.sales + a.totalSales);
      cur.invoices += a.invoiceCount;
      cur.areas += 1;
      countryRollupMap.set(a.country, cur);
    });

    res.json({
      success: true,
      data: {
        summary: {
          totalAreas: areas.length,
          totalStates: uniqueStates.size,
          totalCountries: uniqueCountries.size,
          totalSales: round2(totalSalesAll),
          totalReceived: round2(totalReceivedAll),
          totalOutstanding: round2(totalOutstandingAll),
          totalInvoices: totalInvoicesAll,
          totalCustomers: uniqueCustAll.size,
          avgOrderValue: totalInvoicesAll > 0 ? round2(totalSalesAll / totalInvoicesAll) : 0,
          topArea: areas[0]?.areaLabel || '-',
          topAreaSales: round2(areas[0]?.totalSales || 0),
        },
        allCountries: Array.from(countrySet).sort(),
        allStates: Array.from(stateSet).sort(),
        countryBreakdown: Array.from(countryRollupMap.values()).sort((a, b) => b.sales - a.sales),
        data: areas,
      },
    });
  } catch (e: any) {
    res.status(500).json({ success: false, message: e.message });
  }
};
