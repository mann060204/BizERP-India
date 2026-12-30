import { convertToMainUnit } from './conversionUtils';
import { MIN_POSITIVE_STOCK, isServiceProduct } from './inventorySafety';

const round3 = (n: number): number => Math.round((Number(n) || 0) * 1000) / 1000;
const round2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;
const cleanZero = (n: number): number => (Math.abs(n) < MIN_POSITIVE_STOCK ? 0 : round3(n));

export interface ItemRegisterFilters {
  fromDate?: string;
  toDate?: string;
  search?: string;
  category?: string;
  group?: string;
  subGroup?: string;
  brand?: string;
  batchNo?: string;
  shadeNo?: string;
  designNo?: string;
  shadeCode?: string;
  materialType?: string;
  fabricWidth?: string;
  supplierMillName?: string;
  rack?: string;
  location?: string;
  warehouse?: string;
  minPurchasePrice?: string | number;
  maxPurchasePrice?: string | number;
  minSalePrice?: string | number;
  maxSalePrice?: string | number;
  stockStatus?: string; // all | in_stock | low_stock | out_of_stock
  transactionType?: string; // all | has_in | has_out | purchase | sale | sales_return | purchase_return | direct_add | adjustment | manufacturing | cutting | wastage
}

export interface StockInDetailRow {
  date: string | Date;
  transactionType: string;
  categoryKey: string;
  referenceNo: string;
  voucherId?: string;
  itemName: string;
  batchNo: string;
  quantity: number;
  unit: string;
  source: string;
}

export interface StockOutDetailRow {
  date: string | Date;
  transactionType: string;
  categoryKey: string;
  invoiceNo: string;
  voucherId?: string;
  customerName: string;
  itemName: string;
  batchNo: string;
  quantity: number;
  unit: string;
  status: string;
}

export interface ItemRegisterInput {
  products: any[];
  batches: any[];
  purchases: any[];
  invoices: any[];
  salesReturns: any[];
  purchaseReturns: any[];
  adjustments: any[];
  manufacturingOrders?: any[];
  batchLogs?: any[];
  filters?: ItemRegisterFilters;
}

function parseDateBounds(fromDate?: string, toDate?: string): { from: Date | null; to: Date | null } {
  const from = fromDate ? new Date(`${fromDate}T00:00:00.000Z`) : null;
  const to = toDate ? new Date(`${toDate}T23:59:59.999Z`) : null;
  return {
    from: from && !isNaN(from.getTime()) ? from : null,
    to: to && !isNaN(to.getTime()) ? to : null,
  };
}

function resolveMainUnitQty(item: any, product: any, batchDoc?: any): number {
  if (!item) return 0;
  if (Number(item.convertedQty) > 0) return Number(item.convertedQty);
  const enteredUnit = item.enteredUnit || item.unit || product?.unit;
  const rawQty =
    item.actualQty !== undefined && item.actualQty !== null && Number(item.actualQty) > 0
      ? Number(item.actualQty)
      : Number(item.quantity || 0);
  if (rawQty <= 0) return 0;
  if (product && enteredUnit && product.unit && enteredUnit !== product.unit && product.secondaryUnit) {
    try {
      return convertToMainUnit(rawQty, enteredUnit, product, batchDoc);
    } catch {
      return rawQty;
    }
  }
  return rawQty;
}

function getIsoWeekKey(d: Date): string {
  const tmp = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((tmp.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${tmp.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function computeItemRegister(input: ItemRegisterInput) {
  const {
    products = [],
    batches = [],
    purchases = [],
    invoices = [],
    salesReturns = [],
    purchaseReturns = [],
    adjustments = [],
    manufacturingOrders = [],
    batchLogs = [],
    filters = {},
  } = input;

  const { from, to } = parseDateBounds(filters.fromDate, filters.toDate);
  const productMap = new Map<string, any>();
  for (const p of products) {
    if (!p?._id || isServiceProduct(p)) continue;
    productMap.set(String(p._id), p);
  }

  // Batch lookup helpers
  const batchById = new Map<string, any>();
  const batchByProdNo = new Map<string, any>();
  const productsWithBatches = new Set<string>();

  for (const b of batches) {
    if (!b?._id || !b.productId || b.isActive === false) continue;
    const pid = String(b.productId);
    if (!productMap.has(pid)) continue;
    productsWithBatches.add(pid);
    batchById.set(String(b._id), b);
    const bNo = String(b.batchNo || '').trim();
    const shadeNo = String(b.shadeNo || '').trim();
    batchByProdNo.set(`${pid}__${bNo}__${shadeNo}`, b);
    if (!batchByProdNo.has(`${pid}__${bNo}`)) {
      batchByProdNo.set(`${pid}__${bNo}`, b);
    }
  }

  interface RegisterBucket {
    bucketKey: string;
    productId: string;
    itemCode: string;
    name: string;
    category: string;
    group: string;
    subGroup: string;
    brand: string;
    batchId: string;
    batchNo: string;
    shadeNo: string;
    designNo: string;
    shadeCode: string;
    rack: string;
    location: string;
    materialType: string;
    fabricWidth: string;
    supplierMillName: string;
    catalogueName: string;
    unit: string;
    liveCurrentStock: number;
    purchasePrice: number;
    retailSalePrice: number;
    wholesaleSalePrice: number;
    reorderLevel: number;
    isActiveProduct: boolean;
    inPeriod: number;
    outPeriod: number;
    inAfterTo: number;
    outAfterTo: number;
    stockInDetails: StockInDetailRow[];
    stockOutDetails: StockOutDetailRow[];
    txTypesSeen: Set<string>;
  }

  const buckets = new Map<string, RegisterBucket>();

  const resolveBatchDoc = (pid: string, batchId?: any, batchNo?: string, shadeNo?: string) => {
    if (batchId && batchById.has(String(batchId))) return batchById.get(String(batchId));
    const bNo = String(batchNo || '').trim();
    const sNo = String(shadeNo || '').trim();
    if (bNo) {
      return batchByProdNo.get(`${pid}__${bNo}__${sNo}`) || batchByProdNo.get(`${pid}__${bNo}`) || null;
    }
    return null;
  };

  const ensureBucket = (pid: string, batchId?: any, batchNoRaw?: string, shadeNoRaw?: string): RegisterBucket | null => {
    const prod = productMap.get(pid);
    if (!prod) return null;
    const bDoc = resolveBatchDoc(pid, batchId, batchNoRaw, shadeNoRaw);
    const hasBatches = productsWithBatches.has(pid);
    const cleanNo = String(bDoc?.batchNo ?? batchNoRaw ?? '').trim();
    const bucketKey = bDoc
      ? `b:${String(bDoc._id)}`
      : cleanNo && hasBatches
      ? `p:${pid}__${cleanNo}`
      : `p:${pid}__unbatched`;

    if (!buckets.has(bucketKey)) {
      const purchaseRate =
        bDoc && Number(bDoc.purchaseRate || 0) > 0
          ? Number(bDoc.purchaseRate)
          : Number(prod.purchasePrice || 0);
      const retailRate =
        bDoc && Number(bDoc.salePrice || 0) > 0
          ? Number(bDoc.salePrice)
          : Number(prod.sellingPrice || 0);
      const wholesaleRate =
        bDoc && Number(bDoc.salePrice2 || 0) > 0
          ? Number(bDoc.salePrice2)
          : Number(prod.sellingPrice2 || 0);

      // Avoid duplicating Product.currentStock into unbatched phantom bucket if batch rows already hold this product's stock
      const liveStock = bDoc
        ? Number(bDoc.currentStock || 0)
        : hasBatches
        ? 0
        : Number(prod.currentStock || 0);

      buckets.set(bucketKey, {
        bucketKey,
        productId: pid,
        itemCode: prod.sku || prod.barcode || pid.slice(-6).toUpperCase(),
        name: prod.name || 'Unnamed Item',
        category: prod.category || prod.productType || 'General',
        group: prod.group || '-',
        subGroup: prod.subGroup || '-',
        brand: prod.brand || '-',
        batchId: bDoc ? String(bDoc._id) : '',
        batchNo: bDoc ? bDoc.batchNo : (cleanNo || (hasBatches ? 'UNALLOCATED' : (prod.batchNo || '-'))),
        shadeNo: String(bDoc?.shadeNo || '').trim() || '-',
        designNo: String(bDoc?.designNo || prod.designNo || '').trim() || '-',
        shadeCode: String(bDoc?.shadeCode || prod.shadeCode || '').trim() || '-',
        rack: String(bDoc?.rack || '').trim() || '-',
        location: String(bDoc?.location || prod.location || '').trim() || '-',
        materialType: String(prod.materialType || '').trim() || '-',
        fabricWidth: String(prod.fabricWidth || '').trim() || '-',
        supplierMillName: String(bDoc?.supplierName || prod.supplierMillName || '').trim() || '-',
        catalogueName: String(prod.catalogueName || '').trim() || '-',
        unit: prod.unit || 'Nos',
        liveCurrentStock: liveStock,
        purchasePrice: round2(purchaseRate),
        retailSalePrice: round2(retailRate),
        wholesaleSalePrice: round2(wholesaleRate),
        reorderLevel: Number(prod.reorderLevel || 0),
        isActiveProduct: prod.isActive !== false,
        inPeriod: 0,
        outPeriod: 0,
        inAfterTo: 0,
        outAfterTo: 0,
        stockInDetails: [],
        stockOutDetails: [],
        txTypesSeen: new Set<string>(),
      });
    }
    return buckets.get(bucketKey)!;
  };

  // Pre-seed all existing batches & unbatched products so Stock Levels and Item Register align 1:1
  for (const b of batches) {
    if (!b?._id || !b.productId || b.isActive === false) continue;
    const pid = String(b.productId);
    if (!productMap.has(pid)) continue;
    ensureBucket(pid, b._id, b.batchNo, b.shadeNo);
  }
  for (const [pid, prod] of productMap.entries()) {
    if (!productsWithBatches.has(pid)) {
      ensureBucket(pid, undefined, prod.batchNo || '', '');
    }
  }

  const recordInMovement = (params: {
    pid: string;
    batchId?: any;
    batchNo?: string;
    shadeNo?: string;
    txDate: Date | string;
    qty: number;
    categoryKey: string;
    transactionType: string;
    referenceNo: string;
    voucherId?: any;
    source: string;
    unit?: string;
  }) => {
    const qty = Number(params.qty || 0);
    if (qty <= MIN_POSITIVE_STOCK || !productMap.has(params.pid)) return;
    const bucket = ensureBucket(params.pid, params.batchId, params.batchNo, params.shadeNo);
    if (!bucket) return;

    const d = new Date(params.txDate);
    if (isNaN(d.getTime())) return;

    if (to && d > to) {
      bucket.inAfterTo += qty;
      return;
    }
    if (from && d < from) {
      return;
    }

    bucket.inPeriod += qty;
    bucket.txTypesSeen.add(params.categoryKey);
    bucket.stockInDetails.push({
      date: d.toISOString(),
      transactionType: params.transactionType,
      categoryKey: params.categoryKey,
      referenceNo: params.referenceNo || '-',
      voucherId: params.voucherId ? String(params.voucherId) : undefined,
      itemName: bucket.name,
      batchNo: bucket.batchNo,
      quantity: round3(qty),
      unit: params.unit || bucket.unit,
      source: params.source || '-',
    });
  };

  const recordOutMovement = (params: {
    pid: string;
    batchId?: any;
    batchNo?: string;
    shadeNo?: string;
    txDate: Date | string;
    qty: number;
    categoryKey: string;
    transactionType: string;
    invoiceNo: string;
    voucherId?: any;
    customerName: string;
    status: string;
    unit?: string;
  }) => {
    const qty = Number(params.qty || 0);
    if (qty <= MIN_POSITIVE_STOCK || !productMap.has(params.pid)) return;
    const bucket = ensureBucket(params.pid, params.batchId, params.batchNo, params.shadeNo);
    if (!bucket) return;

    const d = new Date(params.txDate);
    if (isNaN(d.getTime())) return;

    if (to && d > to) {
      bucket.outAfterTo += qty;
      return;
    }
    if (from && d < from) {
      return;
    }

    bucket.outPeriod += qty;
    bucket.txTypesSeen.add(params.categoryKey);
    bucket.stockOutDetails.push({
      date: d.toISOString(),
      transactionType: params.transactionType,
      categoryKey: params.categoryKey,
      invoiceNo: params.invoiceNo || '-',
      voucherId: params.voucherId ? String(params.voucherId) : undefined,
      customerName: params.customerName || '-',
      itemName: bucket.name,
      batchNo: bucket.batchNo,
      quantity: round3(qty),
      unit: params.unit || bucket.unit,
      status: params.status || 'posted',
    });
  };

  // 1. Purchase Bills (Stock In) — exclude cancelled
  for (const bill of purchases) {
    if (!bill || bill.status === 'cancelled') continue;
    const billDate = bill.billDate || bill.createdAt;
    const supplierName = bill.supplierSnapshot?.name || 'Supplier';
    const billBatches = Array.isArray(bill.batches) ? bill.batches : [];
    const coveredProducts = new Set<string>();

    for (const bEntry of billBatches) {
      const pid = bEntry?.productId ? String(bEntry.productId) : '';
      if (!pid || !productMap.has(pid)) continue;
      const bQty = Number(bEntry.quantity ?? bEntry.originalQty ?? 0);
      if (bQty <= 0) continue;
      coveredProducts.add(pid);

      recordInMovement({
        pid,
        batchId: bEntry.batchId,
        batchNo: bEntry.batchNo,
        shadeNo: bEntry.shadeNo,
        txDate: billDate,
        qty: bQty,
        categoryKey: 'purchase',
        transactionType: 'Purchase Bill',
        referenceNo: bill.billNumber || '-',
        voucherId: bill._id,
        source: supplierName,
      });
    }

    for (const item of bill.lineItems || []) {
      const pid = item?.productId ? String(item.productId) : '';
      if (!pid || !productMap.has(pid) || coveredProducts.has(pid)) continue;
      const prod = productMap.get(pid);
      const bDoc = resolveBatchDoc(pid, item.batchId, item.batchNo);
      const qty = resolveMainUnitQty(item, prod, bDoc);
      recordInMovement({
        pid,
        batchId: item.batchId,
        batchNo: item.batchNo,
        txDate: billDate,
        qty,
        categoryKey: 'purchase',
        transactionType: 'Purchase Bill',
        referenceNo: bill.billNumber || '-',
        voucherId: bill._id,
        source: supplierName,
      });
    }
  }

  // 2. Sales Invoices (Stock Out) — exclude cancelled
  for (const inv of invoices) {
    if (!inv || inv.status === 'cancelled') continue;
    const invDate = inv.invoiceDate || inv.createdAt;
    const customerName = inv.customerSnapshot?.name || 'Cash Customer';

    for (const item of inv.lineItems || []) {
      const pid = item?.productId ? String(item.productId) : '';
      if (!pid || !productMap.has(pid)) continue;
      const prod = productMap.get(pid);

      if (Array.isArray(item.batches) && item.batches.length > 0) {
        const enteredUnit = item.enteredUnit || item.unit || prod?.unit;
        for (const bEntry of item.batches) {
          const rawBatchQty = Number(bEntry?.quantity || 0);
          if (rawBatchQty <= 0) continue;
          const bDoc = resolveBatchDoc(pid, bEntry.batchId, bEntry.batchNo);
          let qtyMain = rawBatchQty;
          if (prod && enteredUnit && prod.unit && enteredUnit !== prod.unit && prod.secondaryUnit) {
            try {
              qtyMain = convertToMainUnit(rawBatchQty, enteredUnit, prod, bDoc);
            } catch {
              qtyMain = rawBatchQty;
            }
          }
          recordOutMovement({
            pid,
            batchId: bEntry.batchId,
            batchNo: bEntry.batchNo,
            txDate: invDate,
            qty: qtyMain,
            categoryKey: 'sale',
            transactionType: 'Sales Invoice',
            invoiceNo: inv.invoiceNumber || '-',
            voucherId: inv._id,
            customerName,
            status: inv.status || 'posted',
          });
        }
      } else {
        const bDoc = resolveBatchDoc(pid, item.batchId, item.batchNo);
        const qtyMain = resolveMainUnitQty(item, prod, bDoc);
        recordOutMovement({
          pid,
          batchId: item.batchId,
          batchNo: item.batchNo,
          txDate: invDate,
          qty: qtyMain,
          categoryKey: 'sale',
          transactionType: 'Sales Invoice',
          invoiceNo: inv.invoiceNumber || '-',
          voucherId: inv._id,
          customerName,
          status: inv.status || 'posted',
        });
      }
    }
  }

  // 3. Sales Returns (Stock In) — exclude cancelled
  for (const sr of salesReturns) {
    if (!sr || sr.status === 'cancelled') continue;
    const retDate = sr.returnDate || sr.createdAt;
    const customerName = sr.customerSnapshot?.name || 'Customer';
    for (const item of sr.lineItems || []) {
      const pid = item?.productId ? String(item.productId) : '';
      if (!pid || !productMap.has(pid)) continue;
      const prod = productMap.get(pid);
      const bDoc = resolveBatchDoc(pid, item.batchId, item.batchNo);
      const qtyMain = resolveMainUnitQty(item, prod, bDoc);
      recordInMovement({
        pid,
        batchId: item.batchId,
        batchNo: item.batchNo,
        txDate: retDate,
        qty: qtyMain,
        categoryKey: 'sales_return',
        transactionType: 'Sales Return',
        referenceNo: sr.returnNumber || '-',
        voucherId: sr._id,
        source: customerName,
      });
    }
  }

  // 4. Purchase Returns (Stock Out) — exclude cancelled
  for (const pr of purchaseReturns) {
    if (!pr || pr.status === 'cancelled') continue;
    const retDate = pr.returnDate || pr.createdAt;
    const supplierName = pr.supplierSnapshot?.name || 'Supplier';
    for (const item of pr.lineItems || []) {
      const pid = item?.productId ? String(item.productId) : '';
      if (!pid || !productMap.has(pid)) continue;
      const prod = productMap.get(pid);
      const bDoc = resolveBatchDoc(pid, item.batchId, item.batchNo);
      const qtyMain = resolveMainUnitQty(item, prod, bDoc);
      recordOutMovement({
        pid,
        batchId: item.batchId,
        batchNo: item.batchNo,
        txDate: retDate,
        qty: qtyMain,
        categoryKey: 'purchase_return',
        transactionType: 'Purchase Return',
        invoiceNo: pr.returnNumber || '-',
        voucherId: pr._id,
        customerName: supplierName,
        status: pr.status || 'posted',
      });
    }
  }

  // 5. Inventory Adjustments (Stock Increase / Decrease)
  for (const adj of adjustments) {
    if (!adj?.productId) continue;
    const pid = String(adj.productId);
    if (!productMap.has(pid)) continue;
    const qty = Number(adj.quantity || 0);
    const txDate = adj.createdAt || new Date();
    if (adj.type === 'add') {
      recordInMovement({
        pid,
        batchId: adj.batchId,
        batchNo: adj.batchNo,
        txDate,
        qty,
        categoryKey: 'adjustment',
        transactionType: 'Stock Increase Adjustment',
        referenceNo: `ADJ-${adj.reason || 'IN'}`,
        source: adj.reason || 'Inventory Adjustment',
      });
    } else if (adj.type === 'subtract') {
      recordOutMovement({
        pid,
        batchId: adj.batchId,
        batchNo: adj.batchNo,
        txDate,
        qty,
        categoryKey: 'adjustment',
        transactionType: 'Stock Decrease Adjustment',
        invoiceNo: `ADJ-${adj.reason || 'OUT'}`,
        customerName: adj.reason || 'Inventory Adjustment',
        status: 'posted',
      });
    }
  }

  // 6. Manufacturing Production Orders (Completed only)
  for (const mo of manufacturingOrders) {
    if (!mo || mo.status !== 'Completed') continue;
    const moDate = mo.endDate || mo.startDate || mo.createdAt;
    const fgPid = mo.productId ? String(mo.productId) : '';
    if (fgPid && productMap.has(fgPid)) {
      recordInMovement({
        pid: fgPid,
        batchNo: mo.batchNoGenerated,
        shadeNo: mo.batchShadeNo,
        txDate: moDate,
        qty: Number(mo.quantityToProduce || 0),
        categoryKey: 'manufacturing',
        transactionType: 'Manufacturing Production Receipt',
        referenceNo: mo.orderNumber || 'MO',
        voucherId: mo._id,
        source: 'Production Output',
      });
    }
    for (const rm of mo.rawMaterials || []) {
      const rmPid = rm?.productId ? String(rm.productId) : '';
      if (!rmPid || !productMap.has(rmPid)) continue;
      const qtyConsumed = Number(rm.convertedQty ?? rm.quantityConsumed ?? 0);
      recordOutMovement({
        pid: rmPid,
        batchId: rm.batchId,
        batchNo: rm.batchNo,
        txDate: moDate,
        qty: qtyConsumed,
        categoryKey: 'manufacturing',
        transactionType: 'Manufacturing Material Consumption',
        invoiceNo: mo.orderNumber || 'MO',
        voucherId: mo._id,
        customerName: `MO: ${mo.productName || 'Production'}`,
        status: 'Completed',
      });
    }
  }

  // 7. BatchLog additions (Direct Stock Add, Batch Cut/Transfer, Cutting Optimizer, Wastage)
  // Avoid double counting ADJ-*, PurchaseBill, Invoice, SalesReturn, PurchaseReturn
  for (const log of batchLogs) {
    if (!log?.productId) continue;
    const pid = String(log.productId);
    if (!productMap.has(pid)) continue;
    const docType = String(log.documentType || '');
    const docNum = String(log.documentNumber || '');
    const notesStr = String(log.notes || '');
    if (['PurchaseBill', 'Invoice', 'SalesReturn', 'PurchaseReturn'].includes(docType)) continue;
    if (docType === 'Adjustment' && docNum.startsWith('ADJ-')) continue;
    // Dead Wastage already creates an InventoryAdjustment entry; skip its duplicate BatchLog row
    if (notesStr.startsWith('Dead Wastage')) continue;

    const delta = Number(log.quantityChanged || 0);
    if (Math.abs(delta) <= MIN_POSITIVE_STOCK) continue;
    const txDate = log.createdAt || new Date();

    const isCuttingOptimizerReusable =
      log.action === 'CREATED' && notesStr.startsWith('Reusable Cutting Piece');

    if (delta > 0 && (log.action === 'STOCK_IN' || log.action === 'ADJUSTMENT' || isCuttingOptimizerReusable)) {
      const isCut = docNum.startsWith('CUT-') || isCuttingOptimizerReusable;
      recordInMovement({
        pid,
        batchId: log.batchId,
        txDate,
        qty: delta,
        categoryKey: isCut ? 'cutting' : 'direct_add',
        transactionType: isCut ? 'Approved Stock Transfer In' : 'Direct Stock Add',
        referenceNo: docNum || 'DIRECT-ADD',
        source: log.notes || (isCut ? 'Cut / Stock Transfer' : 'Batch Numbers / Direct Entry'),
      });
    } else if (delta < 0 && (log.action === 'STOCK_OUT' || log.action === 'ADJUSTMENT')) {
      const isCut = docNum.startsWith('CUT-') || notesStr.startsWith('Channel Cutting');
      recordOutMovement({
        pid,
        batchId: log.batchId,
        txDate,
        qty: Math.abs(delta),
        categoryKey: isCut ? 'cutting' : 'wastage',
        transactionType: isCut ? 'Approved Stock Transfer Out' : 'Cutting Wastage Out',
        invoiceNo: docNum || 'STOCK-OUT',
        customerName: log.notes || (isCut ? 'Cut / Stock Transfer' : 'Wastage'),
        status: 'posted',
      });
    }
  }

  // Finalize rows with Stock Calculation Formula:
  // Closing Stock = Opening Stock + Total Stock In - Total Stock Out
  const allRows = Array.from(buckets.values())
    .map((b) => {
      const closingStock = cleanZero(b.liveCurrentStock - b.inAfterTo + b.outAfterTo);
      const stockIn = cleanZero(b.inPeriod);
      const stockOut = cleanZero(b.outPeriod);
      const openingStock = cleanZero(closingStock - stockIn + stockOut);
      const stockValue = round2(closingStock * b.purchasePrice);
      const stockStatus =
        closingStock <= MIN_POSITIVE_STOCK
          ? 'Out of Stock'
          : closingStock <= b.reorderLevel
          ? 'Low Stock'
          : 'In Stock';

      return {
        bucketKey: b.bucketKey,
        productId: b.productId,
        itemCode: b.itemCode,
        name: b.name,
        category: b.category,
        group: b.group,
        subGroup: b.subGroup,
        brand: b.brand,
        batchId: b.batchId,
        batchNo: b.batchNo,
        shadeNo: b.shadeNo,
        designNo: b.designNo,
        shadeCode: b.shadeCode,
        rack: b.rack,
        location: b.location,
        materialType: b.materialType,
        fabricWidth: b.fabricWidth,
        supplierMillName: b.supplierMillName,
        catalogueName: b.catalogueName,
        unit: b.unit,
        openingStock,
        stockIn,
        stockOut,
        closingStock,
        purchasePrice: b.purchasePrice,
        retailSalePrice: b.retailSalePrice,
        wholesaleSalePrice: b.wholesaleSalePrice,
        stockValue,
        inventoryValue: stockValue, // backward compatible alias
        reorderLevel: b.reorderLevel,
        isActiveProduct: b.isActiveProduct,
        stockStatus,
        txTypesSeen: Array.from(b.txTypesSeen),
        stockInDetails: b.stockInDetails.sort((x, y) => new Date(y.date).getTime() - new Date(x.date).getTime()),
        stockOutDetails: b.stockOutDetails.sort((x, y) => new Date(y.date).getTime() - new Date(x.date).getTime()),
      };
    })
    .filter(
      (r) =>
        !(r.batchNo === 'UNALLOCATED' && r.openingStock === 0 && r.stockIn === 0 && r.stockOut === 0 && r.closingStock === 0)
    );

  // Build dropdown options from unfiltered register rows
  const collectUnique = (getter: (r: any) => string) =>
    Array.from(new Set(allRows.map(getter).filter((v) => v && v !== '-'))).sort((a, b) => a.localeCompare(b));

  const filterOptions = {
    categories: collectUnique((r) => r.category),
    groups: collectUnique((r) => r.group),
    subGroups: collectUnique((r) => r.subGroup),
    brands: collectUnique((r) => r.brand),
    materialTypes: collectUnique((r) => r.materialType),
    fabricWidths: collectUnique((r) => r.fabricWidth),
    suppliers: collectUnique((r) => r.supplierMillName),
    racks: collectUnique((r) => r.rack),
    locations: collectUnique((r) => r.location),
  };

  // Apply multi-criteria filters
  const contains = (val: any, q?: string) =>
    !q?.trim() || String(val || '').toLowerCase().includes(q.trim().toLowerCase());
  const minP = filters.minPurchasePrice !== undefined && filters.minPurchasePrice !== '' ? Number(filters.minPurchasePrice) : null;
  const maxP = filters.maxPurchasePrice !== undefined && filters.maxPurchasePrice !== '' ? Number(filters.maxPurchasePrice) : null;
  const minS = filters.minSalePrice !== undefined && filters.minSalePrice !== '' ? Number(filters.minSalePrice) : null;
  const maxS = filters.maxSalePrice !== undefined && filters.maxSalePrice !== '' ? Number(filters.maxSalePrice) : null;
  const searchQ = (filters.search || '').trim().toLowerCase();
  const statusFilter = (filters.stockStatus || 'all').toLowerCase();
  const txFilter = (filters.transactionType || 'all').toLowerCase();
  const locFilter = filters.location || filters.warehouse;

  const filteredRows = allRows.filter((r) => {
    if (filters.category && filters.category !== 'all' && r.category !== filters.category) return false;
    if (filters.group && filters.group !== 'all' && r.group !== filters.group) return false;
    if (filters.subGroup && filters.subGroup !== 'all' && r.subGroup !== filters.subGroup) return false;
    if (filters.brand && filters.brand !== 'all' && r.brand !== filters.brand) return false;
    if (filters.materialType && filters.materialType !== 'all' && r.materialType !== filters.materialType) return false;
    if (filters.fabricWidth && filters.fabricWidth !== 'all' && r.fabricWidth !== filters.fabricWidth) return false;
    if (filters.supplierMillName && filters.supplierMillName !== 'all' && !contains(r.supplierMillName, filters.supplierMillName)) return false;
    if (!contains(r.batchNo, filters.batchNo)) return false;
    if (!contains(r.shadeNo, filters.shadeNo)) return false;
    if (!contains(r.designNo, filters.designNo)) return false;
    if (!contains(r.shadeCode, filters.shadeCode)) return false;
    if (!contains(r.rack, filters.rack)) return false;
    if (locFilter && locFilter !== 'all' && !contains(r.location, locFilter)) return false;

    if (minP !== null && !isNaN(minP) && r.purchasePrice < minP) return false;
    if (maxP !== null && !isNaN(maxP) && r.purchasePrice > maxP) return false;
    if (minS !== null && !isNaN(minS) && r.retailSalePrice < minS) return false;
    if (maxS !== null && !isNaN(maxS) && r.retailSalePrice > maxS) return false;

    if (statusFilter === 'in_stock' && r.closingStock <= MIN_POSITIVE_STOCK) return false;
    if (statusFilter === 'low_stock' && !(r.closingStock > MIN_POSITIVE_STOCK && r.closingStock <= r.reorderLevel)) return false;
    if (statusFilter === 'out_of_stock' && r.closingStock > MIN_POSITIVE_STOCK) return false;

    if (txFilter && txFilter !== 'all') {
      if (txFilter === 'has_in' && r.stockIn <= 0) return false;
      else if (txFilter === 'has_out' && r.stockOut <= 0) return false;
      else if (txFilter !== 'has_in' && txFilter !== 'has_out' && !r.txTypesSeen.includes(txFilter)) return false;
    }

    if (searchQ) {
      const hay = `${r.itemCode} ${r.name} ${r.category} ${r.group} ${r.subGroup} ${r.brand} ${r.batchNo} ${r.shadeNo} ${r.designNo} ${r.shadeCode} ${r.materialType} ${r.fabricWidth} ${r.supplierMillName} ${r.rack} ${r.location} ${r.unit}`.toLowerCase();
      if (!hay.includes(searchQ)) return false;
    }

    return true;
  });

  // Dynamic KPIs — deduplicating distinct products across batch rows
  const uniqueProductIds = new Set<string>();
  const activeProductIds = new Set<string>();
  const unitMap = new Map<string, { unit: string; openingStock: number; stockIn: number; stockOut: number; closingStock: number; stockValue: number }>();

  let totalOpeningStock = 0;
  let totalStockIn = 0;
  let totalStockOut = 0;
  let totalClosingStock = 0;
  let totalInventoryValue = 0;

  for (const r of filteredRows) {
    uniqueProductIds.add(r.productId);
    if (r.isActiveProduct) activeProductIds.add(r.productId);
    totalOpeningStock += r.openingStock;
    totalStockIn += r.stockIn;
    totalStockOut += r.stockOut;
    totalClosingStock += r.closingStock;
    totalInventoryValue += r.stockValue;

    const u = unitMap.get(r.unit) || {
      unit: r.unit,
      openingStock: 0,
      stockIn: 0,
      stockOut: 0,
      closingStock: 0,
      stockValue: 0,
    };
    u.openingStock = round3(u.openingStock + r.openingStock);
    u.stockIn = round3(u.stockIn + r.stockIn);
    u.stockOut = round3(u.stockOut + r.stockOut);
    u.closingStock = round3(u.closingStock + r.closingStock);
    u.stockValue = round2(u.stockValue + r.stockValue);
    unitMap.set(r.unit, u);
  }

  // Build Chart Datasets strictly from filtered rows & movements
  const byItemMap = new Map<string, { name: string; unit: string; openingStock: number; stockIn: number; stockOut: number; closingStock: number; stockValue: number }>();
  const byCategoryMap = new Map<string, { category: string; closingStock: number; stockValue: number; productIds: Set<string> }>();
  const byColourMap = new Map<string, { colour: string; closingStock: number; stockValue: number }>();
  const byMaterialMap = new Map<string, { material: string; closingStock: number; stockValue: number }>();

  const dailyMap = new Map<string, { period: string; stockIn: number; stockOut: number; netChange: number }>();
  const weeklyMap = new Map<string, { period: string; stockIn: number; stockOut: number; netChange: number }>();
  const monthlyMap = new Map<string, { period: string; stockIn: number; stockOut: number; netChange: number }>();

  const pushTrend = (dateInput: string | Date, inQty: number, outQty: number) => {
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return;
    const dayKey = d.toISOString().slice(0, 10);
    const weekKey = getIsoWeekKey(d);
    const monthKey = dayKey.slice(0, 7);

    for (const [m, k] of [
      [dailyMap, dayKey],
      [weeklyMap, weekKey],
      [monthlyMap, monthKey],
    ] as const) {
      const cur = m.get(k) || { period: k, stockIn: 0, stockOut: 0, netChange: 0 };
      cur.stockIn = round3(cur.stockIn + inQty);
      cur.stockOut = round3(cur.stockOut + outQty);
      cur.netChange = round3(cur.stockIn - cur.stockOut);
      m.set(k, cur);
    }
  };

  for (const r of filteredRows) {
    const itemKey = `${r.productId}__${r.unit}`;
    const itemAgg = byItemMap.get(itemKey) || {
      name: r.name,
      unit: r.unit,
      openingStock: 0,
      stockIn: 0,
      stockOut: 0,
      closingStock: 0,
      stockValue: 0,
    };
    itemAgg.openingStock = round3(itemAgg.openingStock + r.openingStock);
    itemAgg.stockIn = round3(itemAgg.stockIn + r.stockIn);
    itemAgg.stockOut = round3(itemAgg.stockOut + r.stockOut);
    itemAgg.closingStock = round3(itemAgg.closingStock + r.closingStock);
    itemAgg.stockValue = round2(itemAgg.stockValue + r.stockValue);
    byItemMap.set(itemKey, itemAgg);

    const cat = r.category || 'General';
    const catAgg = byCategoryMap.get(cat) || { category: cat, closingStock: 0, stockValue: 0, productIds: new Set<string>() };
    catAgg.closingStock = round3(catAgg.closingStock + r.closingStock);
    catAgg.stockValue = round2(catAgg.stockValue + r.stockValue);
    catAgg.productIds.add(r.productId);
    byCategoryMap.set(cat, catAgg);

    const colourLabel = r.shadeCode !== '-' ? r.shadeCode : r.shadeNo !== '-' ? r.shadeNo : 'Unassigned';
    const colAgg = byColourMap.get(colourLabel) || { colour: colourLabel, closingStock: 0, stockValue: 0 };
    colAgg.closingStock = round3(colAgg.closingStock + r.closingStock);
    colAgg.stockValue = round2(colAgg.stockValue + r.stockValue);
    byColourMap.set(colourLabel, colAgg);

    const matLabel = r.materialType !== '-' ? r.materialType : 'Unassigned';
    const matAgg = byMaterialMap.get(matLabel) || { material: matLabel, closingStock: 0, stockValue: 0 };
    matAgg.closingStock = round3(matAgg.closingStock + r.closingStock);
    matAgg.stockValue = round2(matAgg.stockValue + r.stockValue);
    byMaterialMap.set(matLabel, matAgg);

    for (const sIn of r.stockInDetails) {
      pushTrend(sIn.date, sIn.quantity, 0);
    }
    for (const sOut of r.stockOutDetails) {
      pushTrend(sOut.date, 0, sOut.quantity);
    }
  }

  const allItemsAgg = Array.from(byItemMap.values());
  const stockInVsOut = [...allItemsAgg]
    .filter((i) => i.stockIn > 0 || i.stockOut > 0)
    .sort((a, b) => (b.stockIn + b.stockOut) - (a.stockIn + a.stockOut))
    .slice(0, 12);

  const openingVsClosing = [...allItemsAgg]
    .sort((a, b) => Math.max(b.openingStock, b.closingStock) - Math.max(a.openingStock, a.closingStock))
    .slice(0, 12);

  const categoryWise = Array.from(byCategoryMap.values())
    .map((c) => ({
      category: c.category,
      closingStock: c.closingStock,
      stockValue: c.stockValue,
      itemCount: c.productIds.size,
    }))
    .sort((a, b) => b.closingStock - a.closingStock)
    .slice(0, 12);

  const colourWise = Array.from(byColourMap.values())
    .filter((c) => c.closingStock !== 0 || c.colour !== 'Unassigned')
    .sort((a, b) => b.closingStock - a.closingStock)
    .slice(0, 12);

  const materialWise = Array.from(byMaterialMap.values())
    .filter((m) => m.closingStock !== 0 || m.material !== 'Unassigned')
    .sort((a, b) => b.closingStock - a.closingStock)
    .slice(0, 12);

  const batchWiseMovement = filteredRows
    .filter((r) => r.batchNo && r.batchNo !== '-')
    .sort((a, b) => (b.stockIn + b.stockOut + b.closingStock) - (a.stockIn + a.stockOut + a.closingStock))
    .slice(0, 12)
    .map((r) => ({
      batchLabel: r.batchNo,
      batchNo: r.batchNo,
      itemName: r.name,
      unit: r.unit,
      stockIn: r.stockIn,
      stockOut: r.stockOut,
      closingStock: r.closingStock,
    }));

  const sortPeriod = (m: Map<string, { period: string; stockIn: number; stockOut: number; netChange: number }>) =>
    Array.from(m.values()).sort((a, b) => a.period.localeCompare(b.period));

  const valueByCategory = [...categoryWise].sort((a, b) => b.stockValue - a.stockValue);

  return {
    summary: {
      totalItems: uniqueProductIds.size,
      activeItems: activeProductIds.size,
      totalBatches: filteredRows.length,
      totalOpeningStock: round3(totalOpeningStock),
      totalStockIn: round3(totalStockIn),
      totalStockOut: round3(totalStockOut),
      totalClosingStock: round3(totalClosingStock),
      totalStockQuantity: round3(totalClosingStock), // backward compatible alias
      totalInventoryValue: round2(totalInventoryValue),
      unitTotals: Array.from(unitMap.values()).sort((a, b) => b.closingStock - a.closingStock),
    },
    charts: {
      stockInVsOut,
      openingVsClosing,
      categoryWise,
      colourWise,
      materialWise,
      batchWiseMovement,
      movementTrend: {
        daily: sortPeriod(dailyMap),
        weekly: sortPeriod(weeklyMap),
        monthly: sortPeriod(monthlyMap),
      },
      valueByCategory,
    },
    filterOptions,
    data: filteredRows,
  };
}
