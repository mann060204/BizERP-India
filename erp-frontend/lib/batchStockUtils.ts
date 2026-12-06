import toast from 'react-hot-toast';
import { convertQuantity } from './unitConversion';

export interface SelectedBatchQty {
  batchNo: string;
  quantity: number;
  mrp?: number;
  salePrice?: number;
  salePrice2?: number;
  salePrice3?: number;
}

export const round3 = (n: number): number => Math.round((Number(n || 0) + Number.EPSILON) * 1000) / 1000;

/**
 * Returns a batch's available stock converted into `targetUnit`.
 */
export function getBatchMaxStockInUnit(
  batch: any,
  item: { unit?: string; secondaryUnit?: string; conversionRate?: number } | null | undefined,
  targetUnit: string,
  extraAllowedInUnit = 0
): number {
  const rawStock = Number(batch?.currentStock || 0);
  if (!item || !item.unit) return Math.max(0, round3(rawStock + extraAllowedInUnit));
  const batchItem = batch?.conversionRate ? { ...item, conversionRate: batch.conversionRate } : item;
  const converted = convertQuantity(rawStock, item.unit, targetUnit || item.unit, batchItem);
  return Math.max(0, round3(converted + extraAllowedInUnit));
}

/**
 * Computes how much quantity is already consumed from a specific batch
 * by other rows currently in the invoice/quotation grid.
 */
export function getUsedBatchQtyInGrid(
  lineItems: any[],
  productId: string | undefined,
  batchNo: string
): number {
  if (!productId || !batchNo) return 0;
  let used = 0;
  for (const li of lineItems || []) {
    if (String(li.productId || '') !== String(productId)) continue;
    if (Array.isArray(li.batches) && li.batches.length > 0) {
      const hit = li.batches.find((b: any) => String(b.batchNo) === String(batchNo));
      if (hit) used += Number(hit.quantity || 0);
    } else if (String(li.batchNo || '') === String(batchNo)) {
      used += Number(li.actualQty && li.actualQty > 0 ? li.actualQty : li.quantity || 0);
    }
  }
  return round3(used);
}

/**
 * Returns the maximum allowed quantity in `targetUnit` across currently selected batch(es),
 * or `null` when no batch is selected (meaning unbatched/unrestricted).
 */
export function getSelectedBatchesMaxStock(params: {
  availableBatches: any[];
  selectedBatchNo?: string;
  selectedBatches?: { batchNo: string; quantity: number }[];
  item?: { _id?: string; unit?: string; secondaryUnit?: string; conversionRate?: number } | null;
  targetUnit: string;
  lineItems?: any[];
  extraAllowedMap?: Record<string, number>;
}): number | null {
  const {
    availableBatches,
    selectedBatchNo,
    selectedBatches,
    item,
    targetUnit,
    lineItems = [],
    extraAllowedMap = {},
  } = params;

  const activeBatchNos = new Set<string>();
  if (Array.isArray(selectedBatches) && selectedBatches.length > 0) {
    selectedBatches.forEach((b) => {
      if (b.batchNo) activeBatchNos.add(String(b.batchNo));
    });
  } else if (selectedBatchNo) {
    activeBatchNos.add(String(selectedBatchNo));
  }

  if (activeBatchNos.size === 0) return null;

  let totalMax = 0;
  let matchedAnyBatchRecord = false;
  for (const bNo of Array.from(activeBatchNos)) {
    const found = (availableBatches || []).find((b) => String(b.batchNo) === bNo);
    if (!found) continue;
    matchedAnyBatchRecord = true;
    const extra = extraAllowedMap[bNo] || 0;
    const batchMax = getBatchMaxStockInUnit(found, item, targetUnit, extra);
    const used = getUsedBatchQtyInGrid(lineItems, item?._id, bNo);
    totalMax += Math.max(0, round3(batchMax - used));
  }

  return matchedAnyBatchRecord ? round3(totalMax) : null;
}

/**
 * Clamps an entered numeric quantity so it cannot be negative and cannot exceed `maxAllowed`.
 */
export function clampQtyToBatchLimit(
  entered: number,
  maxAllowed: number | null,
  unit: string,
  fieldLabel = 'Quantity'
): number {
  const safeVal = !Number.isFinite(entered) || entered < 0 ? 0 : entered;
  if (maxAllowed !== null && safeVal > maxAllowed) {
    toast.error(`${fieldLabel} cannot exceed available batch stock (${maxAllowed} ${unit || ''})`.trim());
    return maxAllowed;
  }
  return safeVal;
}
