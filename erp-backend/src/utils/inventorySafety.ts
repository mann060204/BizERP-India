import mongoose from 'mongoose';
import Batch from '../models/Batch.model';
import Business from '../models/Business.model';
import Product from '../models/Product.model';

export const MIN_POSITIVE_STOCK = 0.0001;

export function isServiceProduct(prod: any): boolean {
  if (!prod) return false;
  const itemType = String(prod.type || '').trim().toLowerCase();
  if (itemType === 'service') return true;
  const prodType = String(prod.productType || '').trim().toLowerCase();
  if (prodType === 'service') return true;
  const cat = String(prod.category || '').trim().toLowerCase();
  if ((cat === 'service' || cat === 'services') && !prod.enableTracking) return true;
  return false;
}

export const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
export const round3 = (n: number) => Math.round((Number(n) || 0) * 1000) / 1000;

export const normalizeStockQty = (val: number): number => {
  const rounded = Math.round((Number(val) || 0) * 10000) / 10000;
  return Math.abs(rounded) < MIN_POSITIVE_STOCK ? 0 : rounded;
};

export class InventoryValidationError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'InventoryValidationError';
    this.statusCode = statusCode;
  }
}

export function formatInsufficientBatchError(available: number, unit = 'Meter'): string {
  const availClean = Math.max(0, round3(Number(available) || 0));
  const unitClean = String(unit || 'Meter').trim() || 'Meter';
  return `Insufficient stock in selected batch (Available: ${availClean} ${unitClean})`;
}

export async function runWithTransactionFallback<T>(
  work: (session: mongoose.ClientSession | null) => Promise<T>
): Promise<T> {
  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } catch (err: any) {
    const msg = String(err?.message || '');
    // Fallback cleanly if MongoDB is standalone rather than a replica set
    if (err?.code === 20 || msg.includes('Transaction numbers are only allowed on a replica set')) {
      return await work(null);
    }
    throw err;
  } finally {
    await session.endSession();
  }
}

export async function isNegativeStockAllowed(
  businessId: any,
  session: mongoose.ClientSession | null = null
): Promise<boolean> {
  const q = Business.findById(businessId).select('allowNegativeStock');
  if (session) q.session(session);
  const biz: any = await q.lean();
  return Boolean(biz?.allowNegativeStock);
}

/**
 * Returns true if the product has at least one active batch with positive stock.
 */
export async function hasPositiveBatches(
  businessId: any,
  productId: any,
  session: mongoose.ClientSession | null = null
): Promise<boolean> {
  if (!businessId || !productId) return false;
  const q = Batch.countDocuments({
    businessId,
    productId,
    isActive: true,
    currentStock: { $gt: MIN_POSITIVE_STOCK },
  });
  if (session) q.session(session);
  return (await q) > 0;
}

/**
 * Generates an automatic unique batch code: AUTO-YYYYMMDD-01
 */
export async function generateAutoBatchCode(
  businessId: any,
  productId: any,
  refDate?: Date | string,
  session: mongoose.ClientSession | null = null
): Promise<string> {
  const d = refDate ? new Date(refDate) : new Date();
  const safeDate = isNaN(d.getTime()) ? new Date() : d;
  const yyyy = safeDate.getFullYear();
  const mm = String(safeDate.getMonth() + 1).padStart(2, '0');
  const dd = String(safeDate.getDate()).padStart(2, '0');
  const prefix = `AUTO-${yyyy}${mm}${dd}-`;

  const query = Batch.find({
    businessId,
    productId,
    batchNo: { $regex: `^${prefix}` },
  })
    .select('batchNo')
    .sort({ batchNo: -1 });
  if (session) query.session(session);
  const existing = await query.lean();

  let maxSeq = 0;
  for (const row of existing as any[]) {
    const suffix = String(row.batchNo || '').slice(prefix.length);
    const num = parseInt(suffix, 10);
    if (!isNaN(num) && num > maxSeq) maxSeq = num;
  }
  return `${prefix}${String(maxSeq + 1).padStart(2, '0')}`;
}

/**
 * Resolves an existing batch strictly by batchId (preferred) or exact (businessId, productId, batchNo).
 * Throws InventoryValidationError if the batch does not exist or belongs to another product/business.
 */
export async function resolveStrictExistingBatch(params: {
  businessId: any;
  productId: any;
  batchId?: any;
  batchNo?: string;
  shadeNo?: string;
  session?: mongoose.ClientSession | null;
}) {
  const { businessId, productId, batchId, batchNo, shadeNo, session = null } = params;
  const cleanBatchNo = String(batchNo || '').trim();
  const cleanShadeNo = typeof shadeNo === 'string' ? shadeNo.trim() : undefined;

  let batchDoc: any = null;
  if (batchId && mongoose.Types.ObjectId.isValid(String(batchId))) {
    const q = Batch.findOne({ _id: batchId, businessId, productId, isActive: true });
    if (session) q.session(session);
    batchDoc = await q.lean();
  } else if (cleanBatchNo && cleanBatchNo !== '-') {
    const filter: any = { businessId, productId, batchNo: cleanBatchNo, isActive: true };
    if (cleanShadeNo !== undefined) {
      const exactQ = Batch.findOne({ ...filter, shadeNo: cleanShadeNo });
      if (session) exactQ.session(session);
      batchDoc = await exactQ.lean();
    }
    if (!batchDoc) {
      const q = Batch.findOne(filter);
      if (session) q.session(session);
      batchDoc = await q.lean();
    }
  }

  if (!batchDoc) {
    throw new InventoryValidationError(
      `Invalid or non-existent batch selected${cleanBatchNo ? ` ("${cleanBatchNo}")` : ''}. Please select an existing batch from the dropdown.`
    );
  }
  return batchDoc;
}

/**
 * Atomically adjusts batch stock and rejects negative stock if !allowNegative.
 */
export async function atomicAdjustBatchStock(params: {
  businessId: any;
  productId: any;
  batchId: any;
  delta: number;
  unit?: string;
  allowNegative?: boolean;
  session?: mongoose.ClientSession | null;
}) {
  const { businessId, productId, batchId, delta, unit = 'Meter', allowNegative = false, session = null } = params;
  const d = Number(delta) || 0;
  if (d === 0) {
    const q = Batch.findOne({ _id: batchId, businessId, productId });
    if (session) q.session(session);
    return await q;
  }

  const filter: any = { _id: batchId, businessId, productId, isActive: true };
  if (d < 0 && !allowNegative) {
    filter.currentStock = { $gte: Math.abs(d) - MIN_POSITIVE_STOCK };
  }

  const opts: any = { new: true };
  if (session) opts.session = session;

  const updated: any = await Batch.findOneAndUpdate(filter, { $inc: { currentStock: d } }, opts);
  if (!updated) {
    const q = Batch.findOne({ _id: batchId, businessId, productId }).select('currentStock').lean();
    if (session) q.session(session);
    const current: any = await q;
    if (!current) {
      throw new InventoryValidationError('Selected batch no longer exists');
    }
    throw new InventoryValidationError(formatInsufficientBatchError(current.currentStock || 0, unit));
  }

  const clean = normalizeStockQty(updated.currentStock);
  if (clean !== updated.currentStock) {
    const uOpts: any = session ? { session } : {};
    await Batch.updateOne({ _id: updated._id }, { $set: { currentStock: clean } }, uOpts);
    updated.currentStock = clean;
  }
  return updated;
}

/**
 * Atomically adjusts product stock and rejects negative stock if !allowNegative.
 */
export async function atomicAdjustProductStock(params: {
  businessId: any;
  productId: any;
  delta: number;
  allowNegative?: boolean;
  session?: mongoose.ClientSession | null;
}) {
  const { businessId, productId, delta, allowNegative = false, session = null } = params;
  const d = Number(delta) || 0;
  if (d === 0) {
    const q = Product.findOne({ _id: productId, businessId });
    if (session) q.session(session);
    return await q;
  }

  const filter: any = { _id: productId, businessId };
  if (d < 0 && !allowNegative) {
    filter.currentStock = { $gte: Math.abs(d) - MIN_POSITIVE_STOCK };
  }

  const opts: any = { new: true };
  if (session) opts.session = session;

  const updated: any = await Product.findOneAndUpdate(filter, { $inc: { currentStock: d } }, opts);
  if (!updated) {
    const q = Product.findOne({ _id: productId, businessId }).select('name unit currentStock').lean();
    if (session) q.session(session);
    const current: any = await q;
    if (!current) {
      throw new InventoryValidationError('Product not found');
    }
    throw new InventoryValidationError(
      formatInsufficientBatchError(current.currentStock || 0, current.unit || 'Meter')
    );
  }

  const clean = normalizeStockQty(updated.currentStock);
  if (clean !== updated.currentStock) {
    const uOpts: any = session ? { session } : {};
    await Product.updateOne({ _id: updated._id }, { $set: { currentStock: clean } }, uOpts);
    updated.currentStock = clean;
  }
  return updated;
}

/**
 * Produces a deterministic canonical signature of a line item's inventory/batch footprint.
 * Two line items with identical signatures require zero net stock adjustments when a bill is updated.
 */
export function getLineItemStockSignature(item: any): string {
  const pid = item?.productId ? String(item.productId) : '';
  const unit = String(item?.enteredUnit || item?.unit || '').trim().toLowerCase();
  const qty = normalizeStockQty(Number(item?.quantity || 0));
  const actualQty = normalizeStockQty(Number(item?.actualQty || 0));
  const batchKey = String(item?.batchNo || item?.batchId || '').trim();
  const batches = Array.isArray(item?.batches)
    ? item.batches
        .filter((b: any) => Number(b?.quantity || 0) > 0 && (b?.batchNo || b?.batchId))
        .map((b: any) => ({
          k: String(b?.batchNo || b?.batchId || '').trim(),
          q: normalizeStockQty(Number(b?.quantity || 0)),
        }))
        .sort((a: any, b: any) => a.k.localeCompare(b.k))
    : [];

  // Normalize single batch array vs top-level batchNo when actualQty matches
  const effectiveBatches =
    batches.length > 0
      ? batches
      : batchKey && (actualQty > 0 ? actualQty : qty) > 0
      ? [{ k: batchKey, q: actualQty > 0 ? actualQty : qty }]
      : [];

  return JSON.stringify({
    pid,
    unit,
    qty,
    actualQty,
    batches: effectiveBatches,
  });
}

/**
 * Splits old and new line items into changed-only subsets using 1-to-1 signature matching.
 * Copies existing stock audit metadata (batchId, convertedQty, enteredUnit) onto unchanged new items
 * so non-stock updates (e.g. changing date, notes, payment) never re-validate or mutate stock.
 */
export function diffUnchangedStockItems<T = any>(
  oldItems: any[] = [],
  newItems: T[] = []
): { changedOldItems: any[]; changedNewItems: T[]; hasStockChanges: boolean } {
  const oldBuckets = new Map<string, any[]>();
  for (const oldItem of oldItems || []) {
    const sig = getLineItemStockSignature(oldItem);
    const list = oldBuckets.get(sig) || [];
    list.push(oldItem);
    oldBuckets.set(sig, list);
  }

  const changedNewItems: T[] = [];
  for (const newItem of newItems || []) {
    const sig = getLineItemStockSignature(newItem);
    const bucket = oldBuckets.get(sig);
    if (bucket && bucket.length > 0) {
      const matchedOld = bucket.shift()!;
      const ni: any = newItem;
      if (matchedOld.enteredUnit && !ni.enteredUnit) ni.enteredUnit = matchedOld.enteredUnit;
      if (matchedOld.convertedQty !== undefined && ni.convertedQty === undefined) ni.convertedQty = matchedOld.convertedQty;
      if (matchedOld.conversionRateUsed !== undefined && ni.conversionRateUsed === undefined) ni.conversionRateUsed = matchedOld.conversionRateUsed;
      if (matchedOld.batchId && !ni.batchId) ni.batchId = matchedOld.batchId;
      if (matchedOld.batchNo && !ni.batchNo) ni.batchNo = matchedOld.batchNo;
      if (Array.isArray(matchedOld.batches) && Array.isArray(ni.batches)) {
        for (let i = 0; i < ni.batches.length; i++) {
          const nb = ni.batches[i];
          const matchedB = matchedOld.batches.find((ob: any) => String(ob.batchNo || '') === String(nb.batchNo || ''));
          if (matchedB?.batchId && !nb.batchId) nb.batchId = matchedB.batchId;
        }
      }
    } else {
      changedNewItems.push(newItem);
    }
  }

  const changedOldItems: any[] = [];
  for (const leftover of oldBuckets.values()) {
    for (const item of leftover) changedOldItems.push(item);
  }

  return {
    changedOldItems,
    changedNewItems,
    hasStockChanges: changedOldItems.length > 0 || changedNewItems.length > 0,
  };
}
