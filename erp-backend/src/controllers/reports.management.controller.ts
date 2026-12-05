import { Response } from 'express';
import mongoose from 'mongoose';
import { AuthRequest } from '../middlewares/auth.middleware';
import Invoice from '../models/Invoice.model';
import PurchaseBill from '../models/PurchaseBill.model';
import Product from '../models/Product.model';
import Batch from '../models/Batch.model';
import Reminder from '../models/Reminder.model';
import BOM from '../models/BOM.model';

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
