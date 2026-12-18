import { Response } from 'express';
import mongoose from 'mongoose';
import { AuthRequest } from '../middlewares/auth.middleware';
import Invoice from '../models/Invoice.model';
import PurchaseBill from '../models/PurchaseBill.model';
import SalesReturn from '../models/SalesReturn.model';
import PurchaseReturn from '../models/PurchaseReturn.model';
import InventoryAdjustment from '../models/InventoryAdjustment.model';
import Product from '../models/Product.model';
import Batch from '../models/Batch.model';
import Customer from '../models/Customer.model';
import Supplier from '../models/Supplier.model';
import AccountLedger from '../models/AccountLedger.model';
import { formatLedgerPaymentDetails } from '../utils/ledgerHelpers';

const round2 = (n: number) => Math.round((n || 0) * 100) / 100;

function parseDateBounds(fromDate?: string, toDate?: string) {
  const from = fromDate ? new Date(`${fromDate}T00:00:00.000Z`) : null;
  const to = toDate ? new Date(`${toDate}T23:59:59.999Z`) : null;
  return {
    from: from && !isNaN(from.getTime()) ? from : null,
    to: to && !isNaN(to.getTime()) ? to : null,
  };
}

function inRange(dateVal: Date | string | undefined, from: Date | null, to: Date | null): boolean {
  if (!dateVal) return false;
  const d = new Date(dateVal);
  if (isNaN(d.getTime())) return false;
  if (from && d < from) return false;
  if (to && d > to) return false;
  return true;
}

// ─── 1. ITEM REPORT BY CUSTOMER ──────────────────────────────────────────────
// Shows which customers have purchased a particular item (line-level + filterable)
export const getItemReportByCustomer = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    const {
      productId,
      fromDate,
      toDate,
      search,
      batchNo: filterBatchNo,
      shadeNo: filterShadeNo,
      designNo: filterDesignNo,
      shadeCode: filterShadeCode,
      rack: filterRack,
      location: filterLocation,
    } = req.query as Record<string, string>;
    const { from, to } = parseDateBounds(fromDate, toDate);

    const invMatch: any = { businessId, status: { $nin: ['cancelled', 'draft'] } };
    if (from || to) {
      invMatch.invoiceDate = {};
      if (from) invMatch.invoiceDate.$gte = from;
      if (to) invMatch.invoiceDate.$lte = to;
    }

    const [invoices, products] = await Promise.all([
      Invoice.find(invMatch).sort({ invoiceDate: -1 }).lean(),
      Product.find({ businessId, isActive: true }).select('name sku category unit').sort({ name: 1 }).lean(),
    ]);

    const q = (search || '').trim().toLowerCase();
    const rows: any[] = [];
    const uniqueCustomers = new Set<string>();
    const uniqueInvoices = new Set<string>();
    let totalQuantity = 0;
    let totalAmount = 0;

    for (const inv of invoices) {
      const cid = inv.customerId?.toString() || 'cash';
      const cname = inv.customerSnapshot?.name || 'Cash Customer';

      for (const item of inv.lineItems || []) {
        const pid = item.productId?.toString() || '';
        if (productId && pid !== productId) continue;

        const row = {
          invoiceId: inv._id,
          invoiceNumber: inv.invoiceNumber,
          purchaseDate: inv.invoiceDate,
          lastPurchaseDate: inv.invoiceDate,
          customerId: cid !== 'cash' ? cid : undefined,
          customerName: cname,
          productId: pid || undefined,
          itemCode: (item as any).hsnCode || '-',
          itemName: item.productName || 'Unknown Item',
          quantity: item.quantity || 0,
          quantitySold: item.quantity || 0,
          unit: item.unit || 'Nos',
          rate: item.rate || 0,
          averageSellingPrice: item.rate || 0,
          totalAmount: round2(item.totalAmount || 0),
          salesValue: round2(item.totalAmount || 0),
          batchNo: item.batchNo || (item.batches?.[0]?.batchNo || ''),
        };

        if (
          q &&
          !`${row.customerName} ${row.itemName} ${row.invoiceNumber} ${row.batchNo}`
            .toLowerCase()
            .includes(q)
        ) {
          continue;
        }

        rows.push(row);
        uniqueCustomers.add(cname);
        uniqueInvoices.add(String(inv._id));
        totalQuantity = round2(totalQuantity + row.quantity);
        totalAmount = round2(totalAmount + row.totalAmount);
      }
    }

    res.json({
      success: true,
      data: {
        summary: {
          totalItemsSold: totalQuantity,
          totalCustomers: uniqueCustomers.size,
          totalInvoices: uniqueInvoices.size,
          totalRevenue: totalAmount,
          averageRevenuePerCustomer:
            uniqueCustomers.size > 0 ? round2(totalAmount / uniqueCustomers.size) : 0,
        },
        products: products.map((p: any) => ({ _id: p._id, name: p.name, unit: p.unit })),
        data: rows,
      },
    });
  } catch (e: any) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ─── 2. STOCK DETAIL & ITEM DETAIL (ITEM BATCH / STOCK REPORT) ───────────────
// Opening qty, purchased in qty, sold out qty, closing qty, batch/shade/rack/value + movement history
export const getStockItemDetailReport = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    const {
      productId,
      fromDate,
      toDate,
      search,
      batchNo: filterBatchNo,
      shadeNo: filterShadeNo,
      designNo: filterDesignNo,
      shadeCode: filterShadeCode,
      rack: filterRack,
      location: filterLocation,
    } = req.query as Record<string, string>;
    const { from, to } = parseDateBounds(fromDate, toDate);

    const productQuery: any = { businessId, type: 'product', isActive: true };
    if (productId) productQuery._id = new mongoose.Types.ObjectId(productId);

    const [products, allProductsList, batches, invoices, purchases, salesReturns, purchaseReturns, adjustments] =
      await Promise.all([
        Product.find(productQuery).sort({ name: 1 }).lean(),
        Product.find({ businessId, type: 'product', isActive: true })
          .select('name unit currentStock')
          .sort({ name: 1 })
          .lean(),
        Batch.find(
          productId
            ? { businessId, productId: new mongoose.Types.ObjectId(productId), isActive: true }
            : { businessId, isActive: true }
        )
          .sort({ batchNo: 1 })
          .lean(),
        Invoice.find({ businessId, status: { $nin: ['cancelled', 'draft'] } }).lean(),
        PurchaseBill.find({ businessId, status: { $nin: ['cancelled', 'draft'] } }).lean(),
        SalesReturn.find({ businessId, status: { $nin: ['cancelled', 'draft'] } }).lean(),
        PurchaseReturn.find({ businessId, status: { $nin: ['cancelled', 'draft'] } }).lean(),
        InventoryAdjustment.find(
          productId
            ? { businessId, productId: new mongoose.Types.ObjectId(productId) }
            : { businessId }
        ).lean(),
      ]);

    const productMap = new Map<string, any>();
    products.forEach((p: any) => productMap.set(String(p._id), p));

    const batchMetaMap = new Map<string, any>(); // key: pid__batchNo
    batches.forEach((b: any) => {
      batchMetaMap.set(`${String(b.productId)}__${String(b.batchNo || '').trim()}`, b);
    });

    // Aggregate per (productId, batchNo) for period [from, to] and after `to`
    interface StockBucket {
      productId: string;
      itemName: string;
      designNo: string;
      shadeCode: string;
      materialType: string;
      fabricWidth: string;
      supplierMillName: string;
      unit: string;
      batchNo: string;
      shadeNo: string;
      shade: string;
      rack: string;
      location: string;
      currentStock: number;
      costRate: number;
      inPeriod: number;
      outPeriod: number;
      inAfterTo: number;
      outAfterTo: number;
    }

    const buckets = new Map<string, StockBucket>();

    const ensureBucket = (pid: string, batchNoRaw?: string): StockBucket | null => {
      const prod = productMap.get(pid);
      if (!prod) return null;
      const bNo = String(batchNoRaw || '').trim();
      const key = `${pid}__${bNo}`;
      if (!buckets.has(key)) {
        const bMeta = batchMetaMap.get(key);
        const isUnbatchedPhantom = productsWithBatches.has(pid) && !bMeta && bNo === '';
        const shadeNoVal = bMeta?.shadeNo || '-';
        const designNoVal = bMeta?.designNo || prod.designNo || '-';
        const shadeCodeVal = bMeta?.shadeCode || prod.shadeCode || '-';
        const rackVal = bMeta?.rack || '-';
        const locationVal = bMeta?.location || prod.location || '-';
        buckets.set(key, {
          productId: pid,
          itemName: prod.name,
          designNo: designNoVal,
          shadeCode: shadeCodeVal,
          materialType: prod.materialType || '-',
          fabricWidth: prod.fabricWidth || '-',
          supplierMillName: prod.supplierMillName || '-',
          unit: prod.unit || 'Nos',
          batchNo: bMeta ? bMeta.batchNo : (bNo || (productsWithBatches.has(pid) ? 'UNALLOCATED' : (prod.batchNo || '-'))),
          shadeNo: shadeNoVal,
          shade: bMeta?.shadeNo || prod.shadeCode || '-',
          rack: rackVal,
          location: locationVal,
          // Never duplicate full product.currentStock into a blank-batch bucket when the product already has batch records
          currentStock: bMeta
            ? Number(bMeta.currentStock || 0)
            : (isUnbatchedPhantom ? 0 : Number(prod.currentStock || 0)),
          costRate:
            bMeta && Number(bMeta.purchaseRate || 0) > 0
              ? Number(bMeta.purchaseRate)
              : Number(prod.purchasePrice || 0),
          inPeriod: 0,
          outPeriod: 0,
          inAfterTo: 0,
          outAfterTo: 0,
        });
      }
      return buckets.get(key)!;
    };

    // Pre-seed buckets from existing batches & unbatched products
    const productsWithBatches = new Set<string>();
    batches.forEach((b: any) => {
      const pid = String(b.productId);
      if (!productMap.has(pid)) return;
      productsWithBatches.add(pid);
      ensureBucket(pid, b.batchNo);
    });
    products.forEach((p: any) => {
      const pid = String(p._id);
      if (!productsWithBatches.has(pid)) {
        ensureBucket(pid, p.batchNo || '');
      }
    });

    const movements: any[] = [];

    const recordDelta = (
      pid: string,
      batchNo: string | undefined,
      txDate: Date | string,
      direction: 'in' | 'out',
      qty: number
    ) => {
      if (!qty || !productMap.has(pid)) return;
      const hasBatches = productsWithBatches.has(pid);
      const targetBatch = hasBatches ? (batchNo || '') : '';
      const bucket = ensureBucket(pid, targetBatch);
      if (!bucket) return;

      const d = new Date(txDate);
      if (isNaN(d.getTime())) return;
      if (to && d > to) {
        if (direction === 'in') bucket.inAfterTo += qty;
        else bucket.outAfterTo += qty;
      } else if ((!from || d >= from) && (!to || d <= to)) {
        if (direction === 'in') bucket.inPeriod += qty;
        else bucket.outPeriod += qty;
      }
    };

    // 1. Purchase Bills (Stock IN, Supplier) — prefer batch-level entries when bill.batches contains entries for that product
    for (const bill of purchases as any[]) {
      const supplierName = bill.supplierSnapshot?.name || 'Supplier';
      const billBatches = Array.isArray(bill.batches) ? bill.batches : [];
      const productsCoveredByBillBatches = new Set<string>();

      for (const bEntry of billBatches) {
        const pid = bEntry?.productId ? String(bEntry.productId) : '';
        if (!pid || !productMap.has(pid)) continue;
        const bQty = Number(bEntry.quantity ?? bEntry.originalQty ?? 0);
        if (bQty <= 0) continue;
        productsCoveredByBillBatches.add(pid);

        const prod = productMap.get(pid);
        const bNo = String(bEntry.batchNo || '').trim();
        const bMeta = batchMetaMap.get(`${pid}__${bNo}`);
        const bRate = Number(bEntry.purchaseRate || bMeta?.purchaseRate || prod.purchasePrice || 0);

        recordDelta(pid, bNo, bill.billDate, 'in', bQty);

        if (inRange(bill.billDate, from, to)) {
          movements.push({
            date: bill.billDate,
            type: 'Purchase',
            voucherNo: bill.billNumber,
            voucherId: bill._id,
            partyType: 'Supplier',
            partyId: bill.supplierId,
            partyName: supplierName,
            productId: pid,
            itemName: bEntry.productName || prod.name,
            batchNo: bNo || bMeta?.batchNo || '-',
            shadeNo: bEntry.shadeNo || bMeta?.shadeNo || '-',
            designNo: bEntry.designNo || bMeta?.designNo || prod.designNo || '-',
            shadeCode: bEntry.shadeCode || bMeta?.shadeCode || prod.shadeCode || '-',
            shade: bEntry.shadeNo || bMeta?.shadeNo || prod.shadeCode || '-',
            rack: bEntry.rack || bMeta?.rack || '-',
            location: bEntry.location || bMeta?.location || prod.location || '-',
            inQty: round2(bQty),
            outQty: 0,
            unit: bEntry.unit || prod.unit || 'Nos',
            rate: bRate,
            amount: round2(bQty * bRate),
          });
        }
      }

      for (const item of bill.lineItems || []) {
        const pid = item.productId ? String(item.productId) : '';
        if (!pid || !productMap.has(pid)) continue;
        if (productsCoveredByBillBatches.has(pid)) continue;
        const prod = productMap.get(pid);
        const qty = Number(item.convertedQty || (item.actualQty && Number(item.actualQty) > 0 ? item.actualQty : item.quantity) || 0);
        const bNo = item.batchNo || '';
        const bMeta = batchMetaMap.get(`${pid}__${String(bNo).trim()}`);

        recordDelta(pid, bNo, bill.billDate, 'in', qty);

        if (inRange(bill.billDate, from, to)) {
          movements.push({
            date: bill.billDate,
            type: 'Purchase',
            voucherNo: bill.billNumber,
            voucherId: bill._id,
            partyType: 'Supplier',
            partyId: bill.supplierId,
            partyName: supplierName,
            productId: pid,
            itemName: item.productName || prod.name,
            batchNo: bNo || bMeta?.batchNo || '-',
            shadeNo: bMeta?.shadeNo || '-',
            designNo: bMeta?.designNo || prod.designNo || '-',
            shadeCode: bMeta?.shadeCode || prod.shadeCode || '-',
            shade: bMeta?.shadeNo || prod.shadeCode || '-',
            rack: bMeta?.rack || '-',
            location: bMeta?.location || prod.location || '-',
            inQty: round2(qty),
            outQty: 0,
            unit: item.unit || prod.unit || 'Nos',
            rate: item.rate || 0,
            amount: round2(item.totalAmount || 0),
          });
        }
      }
    }

    // 2. Sales Invoices (Stock OUT, Customer)
    for (const inv of invoices as any[]) {
      const customerName = inv.customerSnapshot?.name || 'Cash Customer';
      for (const item of inv.lineItems || []) {
        const pid = item.productId ? String(item.productId) : '';
        if (!pid || !productMap.has(pid)) continue;
        const prod = productMap.get(pid);

        if (Array.isArray(item.batches) && item.batches.length > 0) {
          for (const bEntry of item.batches) {
            const bQty = Number(bEntry.quantity || 0);
            if (bQty <= 0) continue;
            const bMeta = batchMetaMap.get(`${pid}__${String(bEntry.batchNo || '').trim()}`);
            recordDelta(pid, bEntry.batchNo, inv.invoiceDate, 'out', bQty);

            if (inRange(inv.invoiceDate, from, to)) {
              movements.push({
                date: inv.invoiceDate,
                type: 'Sale',
                voucherNo: inv.invoiceNumber,
                voucherId: inv._id,
                partyType: 'Customer',
                partyId: inv.customerId,
                partyName: customerName,
                productId: pid,
                itemName: item.productName || prod.name,
                batchNo: bEntry.batchNo || '-',
                shadeNo: bMeta?.shadeNo || '-',
                designNo: bMeta?.designNo || prod.designNo || '-',
                shadeCode: bMeta?.shadeCode || prod.shadeCode || '-',
                shade: bMeta?.shadeNo || prod.shadeCode || '-',
                rack: bMeta?.rack || '-',
                location: bMeta?.location || prod.location || '-',
                inQty: 0,
                outQty: round2(bQty),
                unit: item.unit || prod.unit || 'Nos',
                rate: item.rate || 0,
                amount: round2((item.rate || 0) * bQty),
              });
            }
          }
        } else {
          const qty = Number(
            item.convertedQty ||
            (item.actualQty !== undefined && item.actualQty !== null && Number(item.actualQty) > 0
              ? item.actualQty
              : item.quantity) ||
            0
          );
          const bNo = item.batchNo || '';
          const bMeta = batchMetaMap.get(`${pid}__${String(bNo).trim()}`);
          recordDelta(pid, bNo, inv.invoiceDate, 'out', qty);

          if (inRange(inv.invoiceDate, from, to)) {
            movements.push({
              date: inv.invoiceDate,
              type: 'Sale',
              voucherNo: inv.invoiceNumber,
              voucherId: inv._id,
              partyType: 'Customer',
              partyId: inv.customerId,
              partyName: customerName,
              productId: pid,
              itemName: item.productName || prod.name,
              batchNo: bNo || '-',
              shadeNo: bMeta?.shadeNo || '-',
              designNo: bMeta?.designNo || prod.designNo || '-',
              shadeCode: bMeta?.shadeCode || prod.shadeCode || '-',
              shade: bMeta?.shadeNo || prod.shadeCode || '-',
              rack: bMeta?.rack || '-',
              location: bMeta?.location || prod.location || '-',
              inQty: 0,
              outQty: round2(qty),
              unit: item.unit || prod.unit || 'Nos',
              rate: item.rate || 0,
              amount: round2(item.totalAmount || 0),
            });
          }
        }
      }
    }

    // 3. Sales Returns (Stock IN, Customer)
    for (const sr of salesReturns as any[]) {
      const customerName = sr.customerSnapshot?.name || 'Customer';
      for (const item of sr.lineItems || []) {
        const pid = item.productId ? String(item.productId) : '';
        if (!pid || !productMap.has(pid)) continue;
        const prod = productMap.get(pid);
        const qty = Number(item.quantity || 0);
        const bNo = item.batchNo || '';
        const bMeta = batchMetaMap.get(`${pid}__${String(bNo).trim()}`);
        recordDelta(pid, bNo, sr.returnDate, 'in', qty);

        if (inRange(sr.returnDate, from, to)) {
          movements.push({
            date: sr.returnDate,
            type: 'Sales Return',
            voucherNo: sr.returnNumber,
            voucherId: sr._id,
            partyType: 'Customer',
            partyId: sr.customerId,
            partyName: customerName,
            productId: pid,
            itemName: item.productName || prod.name,
            batchNo: bNo || '-',
            shadeNo: bMeta?.shadeNo || '-',
            designNo: bMeta?.designNo || prod.designNo || '-',
            shadeCode: bMeta?.shadeCode || prod.shadeCode || '-',
            shade: bMeta?.shadeNo || prod.shadeCode || '-',
            rack: bMeta?.rack || '-',
            location: bMeta?.location || prod.location || '-',
            inQty: round2(qty),
            outQty: 0,
            unit: item.unit || prod.unit || 'Nos',
            rate: item.rate || 0,
            amount: round2(item.totalAmount || 0),
          });
        }
      }
    }

    // 4. Purchase Returns (Stock OUT, Supplier)
    for (const pr of purchaseReturns as any[]) {
      const supplierName = pr.supplierSnapshot?.name || 'Supplier';
      for (const item of pr.lineItems || []) {
        const pid = item.productId ? String(item.productId) : '';
        if (!pid || !productMap.has(pid)) continue;
        const prod = productMap.get(pid);
        const qty = Number(item.quantity || 0);
        const bNo = item.batchNo || '';
        const bMeta = batchMetaMap.get(`${pid}__${String(bNo).trim()}`);
        recordDelta(pid, bNo, pr.returnDate, 'out', qty);

        if (inRange(pr.returnDate, from, to)) {
          movements.push({
            date: pr.returnDate,
            type: 'Purchase Return',
            voucherNo: pr.returnNumber,
            voucherId: pr._id,
            partyType: 'Supplier',
            partyId: pr.supplierId,
            partyName: supplierName,
            productId: pid,
            itemName: item.productName || prod.name,
            batchNo: bNo || '-',
            shadeNo: bMeta?.shadeNo || '-',
            designNo: bMeta?.designNo || prod.designNo || '-',
            shadeCode: bMeta?.shadeCode || prod.shadeCode || '-',
            shade: bMeta?.shadeNo || prod.shadeCode || '-',
            rack: bMeta?.rack || '-',
            location: bMeta?.location || prod.location || '-',
            inQty: 0,
            outQty: round2(qty),
            unit: item.unit || prod.unit || 'Nos',
            rate: item.rate || 0,
            amount: round2(item.totalAmount || 0),
          });
        }
      }
    }

    // 5. Manual Inventory Adjustments
    for (const adj of adjustments as any[]) {
      const pid = String(adj.productId);
      if (!productMap.has(pid)) continue;
      const prod = productMap.get(pid);
      const qty = Number(adj.quantity || 0);
      const dir = adj.type === 'add' ? 'in' : 'out';
      const bMeta = batchMetaMap.get(`${pid}__${String(adj.batchNo || '').trim()}`);
      recordDelta(pid, adj.batchNo, adj.createdAt, dir, qty);

      if (inRange(adj.createdAt, from, to)) {
        movements.push({
          date: adj.createdAt,
          type: dir === 'in' ? 'Stock Adjustment (+)' : 'Stock Adjustment (-)',
          voucherNo: 'ADJ',
          partyType: 'Internal',
          partyName: adj.reason || 'Manual Adjustment',
          productId: pid,
          itemName: prod.name,
          batchNo: adj.batchNo || '-',
          shadeNo: bMeta?.shadeNo || '-',
          designNo: bMeta?.designNo || prod.designNo || '-',
          shadeCode: bMeta?.shadeCode || prod.shadeCode || '-',
          shade: bMeta?.shadeNo || prod.shadeCode || '-',
          rack: bMeta?.rack || '-',
          location: bMeta?.location || prod.location || '-',
          inQty: dir === 'in' ? round2(qty) : 0,
          outQty: dir === 'out' ? round2(qty) : 0,
          unit: prod.unit || 'Nos',
          rate: prod.purchasePrice || 0,
          amount: round2(qty * (prod.purchasePrice || 0)),
        });
      }
    }

    const q = (search || '').trim().toLowerCase();
    const matchField = (val: any, filterVal?: string) =>
      !filterVal?.trim() || String(val || '').toLowerCase().includes(filterVal.trim().toLowerCase());

    const matchesBatchMeta = (row: any) =>
      matchField(row.batchNo, filterBatchNo) &&
      matchField(row.shadeNo, filterShadeNo) &&
      matchField(row.designNo, filterDesignNo) &&
      matchField(row.shadeCode, filterShadeCode) &&
      matchField(row.rack, filterRack) &&
      matchField(row.location, filterLocation);

    const batchStockRows = Array.from(buckets.values())
      .map((b) => {
        const closingQty = round2(b.currentStock - b.inAfterTo + b.outAfterTo);
        const inQty = round2(b.inPeriod);
        const outQty = round2(b.outPeriod);
        const openingQty = round2(closingQty - inQty + outQty);
        const stockValue = round2(closingQty * b.costRate);
        return {
          productId: b.productId,
          itemName: b.itemName,
          designNo: b.designNo,
          shadeCode: b.shadeCode,
          materialType: b.materialType,
          fabricWidth: b.fabricWidth,
          supplierMillName: b.supplierMillName,
          unit: b.unit,
          batchNo: b.batchNo,
          shadeNo: b.shadeNo,
          shade: b.shade,
          rack: b.rack,
          location: b.location,
          openingQty,
          inQty,
          outQty,
          closingQty,
          costRate: round2(b.costRate),
          stockValue,
        };
      })
      .filter(
        (r) =>
          !(r.batchNo === 'UNALLOCATED' && r.openingQty === 0 && r.inQty === 0 && r.outQty === 0 && r.closingQty === 0) &&
          matchesBatchMeta(r) &&
          (!q ||
            `${r.itemName} ${r.designNo} ${r.shadeCode} ${r.materialType} ${r.supplierMillName} ${r.batchNo} ${r.shadeNo} ${r.shade} ${r.rack} ${r.location}`
              .toLowerCase()
              .includes(q))
      );

    const filteredMovements = movements
      .filter(
        (m) =>
          matchesBatchMeta(m) &&
          (!q ||
            `${m.itemName} ${m.batchNo} ${m.shadeNo} ${m.designNo} ${m.shadeCode} ${m.rack} ${m.location} ${m.partyName} ${m.voucherNo} ${m.type}`
              .toLowerCase()
              .includes(q))
      )
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    const totalOpeningQty = round2(batchStockRows.reduce((s, r) => s + r.openingQty, 0));
    const totalInQty = round2(batchStockRows.reduce((s, r) => s + r.inQty, 0));
    const totalOutQty = round2(batchStockRows.reduce((s, r) => s + r.outQty, 0));
    const totalClosingQty = round2(batchStockRows.reduce((s, r) => s + r.closingQty, 0));
    const totalClosingStockValue = round2(batchStockRows.reduce((s, r) => s + r.stockValue, 0));

    res.json({
      success: true,
      data: {
        summary: {
          totalOpeningQty,
          totalInQty,
          totalOutQty,
          totalClosingQty,
          totalClosingStockValue,
          totalBatches: batchStockRows.length,
          transactionCount: filteredMovements.length,
        },
        products: allProductsList.map((p: any) => ({
          _id: p._id,
          name: p.name,
          unit: p.unit,
          currentStock: p.currentStock,
        })),
        batchStockRows,
        movements: filteredMovements,
      },
    });
  } catch (e: any) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ─── 3A. CUSTOMER LEDGER REPORT ──────────────────────────────────────────────
export const getCustomerLedgerDetailed = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    const { customerId, fromDate, toDate, search } = req.query as Record<string, string>;
    const { from, to } = parseDateBounds(fromDate, toDate);

    const ledgerQuery: any = { businessId, customerId: { $exists: true, $ne: null } };
    if (customerId) ledgerQuery.customerId = new mongoose.Types.ObjectId(customerId);

    const [customers, allLedgers, invoices] = await Promise.all([
      Customer.find({ businessId }).select('name mobile openingBalance currentBalance').sort({ name: 1 }).lean(),
      AccountLedger.find(ledgerQuery).sort({ date: 1, createdAt: 1 }).lean(),
      Invoice.find(
        customerId ? { businessId, customerId: new mongoose.Types.ObjectId(customerId) } : { businessId }
      )
        .select('invoiceNumber paymentMode txnId grandTotal amountReceived balance')
        .lean(),
    ]);

    const custMap = new Map<string, any>();
    customers.forEach((c: any) => custMap.set(String(c._id), c));

    const invMap = new Map<string, any>();
    invoices.forEach((inv: any) => invMap.set(String(inv._id), inv));

    // Base opening balance from selected customer (or all customers)
    let openingBalance = 0;
    if (customerId) {
      openingBalance = Number(custMap.get(customerId)?.openingBalance || 0);
    } else {
      customers.forEach((c: any) => {
        openingBalance += Number(c.openingBalance || 0);
      });
    }

    // Add pre-fromDate ledger delta to openingBalance (unless an explicit 'Opening' row already covers it)
    const periodLedgers: any[] = [];
    for (const l of allLedgers as any[]) {
      const d = new Date(l.date);
      if (from && d < from) {
        openingBalance += Number(l.debit || 0) - Number(l.credit || 0);
      } else if (!to || d <= to) {
        periodLedgers.push(l);
      }
    }

    openingBalance = round2(openingBalance);
    let runningBalance = openingBalance;
    let totalDebit = 0;
    let totalCredit = 0;
    const q = (search || '').trim().toLowerCase();

    const rows = periodLedgers
      .map((l: any) => {
        const debit = round2(Number(l.debit || 0));
        const credit = round2(Number(l.credit || 0));
        totalDebit = round2(totalDebit + debit);
        totalCredit = round2(totalCredit + credit);
        runningBalance = round2(runningBalance + debit - credit);

        const linkedInv = l.referenceId ? invMap.get(String(l.referenceId)) : undefined;
        const cust = l.customerId ? custMap.get(String(l.customerId)) : undefined;
        const partyName = l.partyName || cust?.name || '-';
        const voucherNumber = l.voucherNo || linkedInv?.invoiceNumber || l.referenceId || '-';
        const paymentDetail = formatLedgerPaymentDetails({
          debit,
          credit,
          referenceType: l.referenceType,
          voucherType: l.voucherType,
          description: l.description,
          linkedDoc: linkedInv,
          partyKind: 'customer',
        });

        return {
          _id: l._id,
          date: l.date,
          customerId: l.customerId,
          partyName,
          voucherNumber,
          voucherType: l.voucherType || l.referenceType || '-',
          paymentDetails: paymentDetail,
          particulars: l.description || 'Ledger Entry',
          referenceType: l.referenceType,
          referenceId: l.referenceId,
          debit,
          credit,
          balance: runningBalance,
        };
      })
      .filter(
        (r) =>
          !q ||
          `${r.partyName} ${r.voucherNumber} ${r.particulars} ${r.paymentDetails}`
            .toLowerCase()
            .includes(q)
      );

    res.json({
      success: true,
      data: {
        summary: {
          openingBalance,
          totalDebit,
          totalCredit,
          closingBalance: runningBalance,
          outstandingBalance: runningBalance,
        },
        parties: customers.map((c: any) => ({
          _id: c._id,
          name: c.name,
          mobile: c.mobile,
          currentBalance: c.currentBalance ?? c.openingBalance ?? 0,
        })),
        data: rows,
      },
    });
  } catch (e: any) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ─── 3B. SUPPLIER LEDGER REPORT ──────────────────────────────────────────────
export const getSupplierLedgerDetailed = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    const { supplierId, fromDate, toDate, search } = req.query as Record<string, string>;
    const { from, to } = parseDateBounds(fromDate, toDate);

    const ledgerQuery: any = { businessId, supplierId: { $exists: true, $ne: null } };
    if (supplierId) ledgerQuery.supplierId = new mongoose.Types.ObjectId(supplierId);

    const [suppliers, allLedgers, bills] = await Promise.all([
      Supplier.find({ businessId }).select('name mobile openingBalance currentBalance').sort({ name: 1 }).lean(),
      AccountLedger.find(ledgerQuery).sort({ date: 1, createdAt: 1 }).lean(),
      PurchaseBill.find(
        supplierId ? { businessId, supplierId: new mongoose.Types.ObjectId(supplierId) } : { businessId }
      )
        .select('billNumber paymentMode txnId grandTotal amountPaid balance')
        .lean(),
    ]);

    const supMap = new Map<string, any>();
    suppliers.forEach((s: any) => supMap.set(String(s._id), s));

    const billMap = new Map<string, any>();
    bills.forEach((b: any) => billMap.set(String(b._id), b));

    let openingBalance = 0;
    if (supplierId) {
      openingBalance = Number(supMap.get(supplierId)?.openingBalance || 0);
    } else {
      suppliers.forEach((s: any) => {
        openingBalance += Number(s.openingBalance || 0);
      });
    }

    const periodLedgers: any[] = [];
    for (const l of allLedgers as any[]) {
      const d = new Date(l.date);
      if (from && d < from) {
        openingBalance += Number(l.credit || 0) - Number(l.debit || 0);
      } else if (!to || d <= to) {
        periodLedgers.push(l);
      }
    }

    openingBalance = round2(openingBalance);
    let runningBalance = openingBalance;
    let totalDebit = 0;
    let totalCredit = 0;
    const q = (search || '').trim().toLowerCase();

    const rows = periodLedgers
      .map((l: any) => {
        const debit = round2(Number(l.debit || 0));
        const credit = round2(Number(l.credit || 0));
        totalDebit = round2(totalDebit + debit);
        totalCredit = round2(totalCredit + credit);
        runningBalance = round2(runningBalance + credit - debit);

        const linkedBill = l.referenceId ? billMap.get(String(l.referenceId)) : undefined;
        const sup = l.supplierId ? supMap.get(String(l.supplierId)) : undefined;
        const partyName = l.partyName || sup?.name || '-';
        const voucherNumber = l.voucherNo || linkedBill?.billNumber || l.referenceId || '-';
        const paymentDetail = formatLedgerPaymentDetails({
          debit,
          credit,
          referenceType: l.referenceType,
          voucherType: l.voucherType,
          description: l.description,
          linkedDoc: linkedBill,
          partyKind: 'supplier',
        });

        return {
          _id: l._id,
          date: l.date,
          supplierId: l.supplierId,
          partyName,
          voucherNumber,
          voucherType: l.voucherType || l.referenceType || '-',
          paymentDetails: paymentDetail,
          particulars: l.description || 'Ledger Entry',
          referenceType: l.referenceType,
          referenceId: l.referenceId,
          debit,
          credit,
          balance: runningBalance,
        };
      })
      .filter(
        (r) =>
          !q ||
          `${r.partyName} ${r.voucherNumber} ${r.particulars} ${r.paymentDetails}`
            .toLowerCase()
            .includes(q)
      );

    res.json({
      success: true,
      data: {
        summary: {
          openingBalance,
          purchases: totalCredit,
          payments: totalDebit,
          totalDebit,
          totalCredit,
          closingBalance: runningBalance,
          outstandingBalance: runningBalance,
        },
        parties: suppliers.map((s: any) => ({
          _id: s._id,
          name: s.name,
          mobile: s.mobile,
          currentBalance: s.currentBalance ?? s.openingBalance ?? 0,
        })),
        data: rows,
      },
    });
  } catch (e: any) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ─── 4. CUSTOMER REPORT BY ITEM ──────────────────────────────────────────────
// Select a customer to view all purchased items with batch/shade/qty/rate/discount/total
export const getCustomerReportByItem = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    const { customerId, fromDate, toDate, search, category } = req.query as Record<string, string>;
    const { from, to } = parseDateBounds(fromDate, toDate);

    const invMatch: any = { businessId, status: { $nin: ['cancelled', 'draft'] } };
    if (customerId) {
      if (customerId === 'cash') invMatch.customerId = { $exists: false };
      else invMatch.customerId = new mongoose.Types.ObjectId(customerId);
    }
    if (from || to) {
      invMatch.invoiceDate = {};
      if (from) invMatch.invoiceDate.$gte = from;
      if (to) invMatch.invoiceDate.$lte = to;
    }

    const [invoices, customers, products, batches] = await Promise.all([
      Invoice.find(invMatch).sort({ invoiceDate: -1 }).lean(),
      Customer.find({ businessId }).select('name mobile').sort({ name: 1 }).lean(),
      Product.find({ businessId }).select('name category group').lean(),
      Batch.find({ businessId }).select('productId batchNo shadeNo location').lean(),
    ]);

    const prodMap = new Map<string, any>();
    products.forEach((p: any) => prodMap.set(String(p._id), p));

    const batchMeta = new Map<string, any>();
    batches.forEach((b: any) => batchMeta.set(`${String(b.productId)}__${String(b.batchNo || '').trim()}`, b));

    const categoriesSet = new Set<string>();
    const q = (search || '').trim().toLowerCase();
    const catFilter = (category || '').trim().toLowerCase();

    const rows: any[] = [];
    const seenCustomers = new Set<string>();
    let totalQty = 0;
    let totalRevenue = 0;
    let totalDiscount = 0;

    for (const inv of invoices as any[]) {
      const cname = inv.customerSnapshot?.name || 'Cash Customer';
      const cid = inv.customerId ? String(inv.customerId) : 'cash';

      for (const item of inv.lineItems || []) {
        const pid = item.productId ? String(item.productId) : '';
        const prod = pid ? prodMap.get(pid) : undefined;
        const itemCategory = prod?.category || prod?.group || 'General';
        categoriesSet.add(itemCategory);

        if (catFilter && itemCategory.toLowerCase() !== catFilter) continue;

        const batchNo =
          item.batchNo ||
          (Array.isArray(item.batches) && item.batches.length > 0
            ? item.batches.map((b: any) => b.batchNo).join(', ')
            : '');
        const bKey = pid && item.batchNo ? `${pid}__${String(item.batchNo).trim()}` : '';
        const bMeta = bKey ? batchMeta.get(bKey) : undefined;
        const shade = bMeta?.shadeNo || '-';

        const gross = Number(item.quantity || 0) * Number(item.rate || 0);
        const discAmt =
          item.discountAmount && item.discountAmount > 0
            ? round2(item.discountAmount)
            : round2((gross * Number(item.discount || 0)) / 100);

        const row = {
          invoiceId: inv._id,
          invoiceNumber: inv.invoiceNumber,
          purchaseDate: inv.invoiceDate,
          lastPurchaseDate: inv.invoiceDate,
          customerId: cid !== 'cash' ? cid : undefined,
          customer: cname,
          customerName: cname,
          item: item.productName || prod?.name || 'Unknown',
          itemName: item.productName || prod?.name || 'Unknown',
          category: itemCategory,
          batchNo: batchNo || '-',
          shade,
          quantity: item.quantity || 0,
          quantitySold: item.quantity || 0,
          unit: item.unit || 'Nos',
          rate: item.rate || 0,
          averageSellingPrice: item.rate || 0,
          discountPercent: item.discount || 0,
          discountAmount: discAmt,
          totalAmount: round2(item.totalAmount || 0),
          revenue: round2(item.totalAmount || 0),
        };

        if (
          q &&
          !`${row.customerName} ${row.itemName} ${row.category} ${row.batchNo} ${row.shade} ${row.invoiceNumber}`
            .toLowerCase()
            .includes(q)
        ) {
          continue;
        }

        rows.push(row);
        seenCustomers.add(cname);
        totalQty = round2(totalQty + row.quantity);
        totalRevenue = round2(totalRevenue + row.totalAmount);
        totalDiscount = round2(totalDiscount + row.discountAmount);
      }
    }

    res.json({
      success: true,
      data: {
        summary: {
          totalCustomers: seenCustomers.size,
          totalProductsSold: totalQty,
          revenueGenerated: totalRevenue,
          totalDiscount,
          averageItemsPerCustomer:
            seenCustomers.size > 0 ? round2(totalQty / seenCustomers.size) : 0,
        },
        customers: customers.map((c: any) => ({ _id: c._id, name: c.name, mobile: c.mobile })),
        categories: Array.from(categoriesSet).sort(),
        data: rows,
      },
    });
  } catch (e: any) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ─── 5. DISCOUNT REPORT (CUSTOMERS + SUPPLIERS) ──────────────────────────────
export const getDiscountReport = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    const { fromDate, toDate, type = 'all', search } = req.query as Record<string, string>;
    const { from, to } = parseDateBounds(fromDate, toDate);

    const invMatch: any = { businessId, status: { $nin: ['cancelled', 'draft'] } };
    const billMatch: any = { businessId, status: { $nin: ['cancelled', 'draft'] } };

    if (from || to) {
      invMatch.invoiceDate = {};
      billMatch.billDate = {};
      if (from) {
        invMatch.invoiceDate.$gte = from;
        billMatch.billDate.$gte = from;
      }
      if (to) {
        invMatch.invoiceDate.$lte = to;
        billMatch.billDate.$lte = to;
      }
    }

    const [invoices, bills] = await Promise.all([
      Invoice.find(invMatch).sort({ invoiceDate: -1 }).lean(),
      PurchaseBill.find(billMatch).sort({ billDate: -1 }).lean(),
    ]);

    const q = (search || '').trim().toLowerCase();

    const customerDiscounts: any[] = [];
    let totalCustomerDiscounts = 0;
    let customerOriginalTotal = 0;
    let customerFinalTotal = 0;

    for (const inv of invoices as any[]) {
      const lineDisc = (inv.lineItems || []).reduce((s: number, it: any) => {
        if (it.discountAmount && it.discountAmount > 0) return s + Number(it.discountAmount);
        const g = Number(it.quantity || 0) * Number(it.rate || 0);
        return s + (g * Number(it.discount || 0)) / 100;
      }, 0);
      const discAmt = round2(
        Math.max(Number(inv.totalDiscount || 0), Number(inv.discountAmount || 0) + lineDisc)
      );
      if (discAmt <= 0) continue;

      const finalAmount = round2(Number(inv.grandTotal || 0));
      const originalAmount = round2(finalAmount + discAmt);
      const partyName = inv.customerSnapshot?.name || 'Cash Customer';

      const row = {
        type: 'Customer',
        partyId: inv.customerId,
        partyName,
        voucherId: inv._id,
        voucherNumber: inv.invoiceNumber,
        transactionDate: inv.invoiceDate,
        originalAmount,
        discountAmount: discAmt,
        finalAmount,
      };

      if (q && !`${row.partyName} ${row.voucherNumber} customer`.toLowerCase().includes(q)) continue;

      customerDiscounts.push(row);
      totalCustomerDiscounts = round2(totalCustomerDiscounts + discAmt);
      customerOriginalTotal = round2(customerOriginalTotal + originalAmount);
      customerFinalTotal = round2(customerFinalTotal + finalAmount);
    }

    const supplierDiscounts: any[] = [];
    let totalSupplierDiscounts = 0;
    let supplierOriginalTotal = 0;
    let supplierFinalTotal = 0;

    for (const bill of bills as any[]) {
      const lineDisc = (bill.lineItems || []).reduce((s: number, it: any) => {
        if (it.discountAmount && it.discountAmount > 0) return s + Number(it.discountAmount);
        const g = Number(it.quantity || 0) * Number(it.rate || 0);
        return s + (g * Number(it.discount || 0)) / 100;
      }, 0);
      const discAmt = round2(
        Math.max(Number(bill.totalDiscount || 0), Number(bill.additionalDiscount || 0) + lineDisc)
      );
      if (discAmt <= 0) continue;

      const finalAmount = round2(Number(bill.grandTotal || 0));
      const originalAmount = round2(finalAmount + discAmt);
      const partyName = bill.supplierSnapshot?.name || 'Supplier';

      const row = {
        type: 'Supplier',
        partyId: bill.supplierId,
        partyName,
        voucherId: bill._id,
        voucherNumber: bill.billNumber,
        transactionDate: bill.billDate,
        originalAmount,
        discountAmount: discAmt,
        finalAmount,
      };

      if (q && !`${row.partyName} ${row.voucherNumber} supplier`.toLowerCase().includes(q)) continue;

      supplierDiscounts.push(row);
      totalSupplierDiscounts = round2(totalSupplierDiscounts + discAmt);
      supplierOriginalTotal = round2(supplierOriginalTotal + originalAmount);
      supplierFinalTotal = round2(supplierFinalTotal + finalAmount);
    }

    const combined =
      type === 'customer'
        ? customerDiscounts
        : type === 'supplier'
          ? supplierDiscounts
          : [...customerDiscounts, ...supplierDiscounts].sort(
              (a, b) => new Date(b.transactionDate).getTime() - new Date(a.transactionDate).getTime()
            );

    res.json({
      success: true,
      data: {
        summary: {
          totalCustomerDiscounts,
          totalSupplierDiscounts,
          customerOriginalTotal,
          customerFinalTotal,
          supplierOriginalTotal,
          supplierFinalTotal,
          customerCount: customerDiscounts.length,
          supplierCount: supplierDiscounts.length,
        },
        customerDiscounts,
        supplierDiscounts,
        data: combined,
      },
    });
  } catch (e: any) {
    res.status(500).json({ success: false, message: e.message });
  }
};
