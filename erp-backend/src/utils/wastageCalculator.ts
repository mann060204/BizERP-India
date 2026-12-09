export const WASTAGE_REASONS = [
  'Cutting Margin',
  'Mill Defect / Damage',
  'Wrong Cut',
  'Short End-Piece',
  'Other',
] as const;

export type WastageReason = (typeof WASTAGE_REASONS)[number];
export type WastageType = 'Reusable Cut-Piece' | 'Dead Wastage';

export interface WastageCalculationInput {
  entryMode?: 'auto' | 'manual';
  issuedQty?: number;
  billedQty?: number;
  manualWastageQty?: number;
  purchaseRate?: number;
}

export interface WastageCalculationResult {
  entryMode: 'auto' | 'manual';
  issuedQty: number;
  billedQty: number;
  wastageQty: number;
  wastagePercent: number;
  purchaseRate: number;
  wastageLossValue: number;
}

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const round3 = (n: number) => Math.round((Number(n) || 0) * 1000) / 1000;

/**
 * Pure fabric wastage formula helper shared across backend controllers & tests.
 * Auto formula:
 *   Wastage Qty = Issued Qty - Billed Qty
 *   Wastage % = (Wastage Qty / Issued Qty) * 100
 *   Wastage Loss = Wastage Qty * Purchase Rate
 */
export function computeWastageMetrics(input: WastageCalculationInput): WastageCalculationResult {
  const entryMode: 'auto' | 'manual' = input.entryMode === 'manual' ? 'manual' : 'auto';
  const purchaseRate = Math.max(0, round2(Number(input.purchaseRate || 0)));

  let issuedQty = round3(Number(input.issuedQty || 0));
  let billedQty = round3(Number(input.billedQty || 0));
  let wastageQty = 0;

  if (issuedQty < 0 || billedQty < 0) {
    throw new Error('Issued and billed quantities cannot be negative');
  }

  if (entryMode === 'auto') {
    if (issuedQty <= 0) {
      throw new Error('Issued quantity must be greater than 0 for automatic wastage calculation');
    }
    wastageQty = round3(issuedQty - billedQty);
    if (wastageQty < 0) {
      throw new Error('Wastage quantity cannot be negative (billed quantity exceeds issued quantity)');
    }
  } else {
    wastageQty = round3(Number(input.manualWastageQty || 0));
    if (wastageQty <= 0) {
      throw new Error('Wastage quantity must be greater than 0 for manual wastage entry');
    }
    if (issuedQty === 0) {
      issuedQty = wastageQty;
    }
    if (billedQty === 0 && issuedQty > wastageQty) {
      billedQty = round3(issuedQty - wastageQty);
    }
  }

  const wastagePercent = issuedQty > 0 ? round2((wastageQty / issuedQty) * 100) : 0;
  const wastageLossValue = round2(wastageQty * purchaseRate);

  return {
    entryMode,
    issuedQty,
    billedQty,
    wastageQty,
    wastagePercent,
    purchaseRate,
    wastageLossValue,
  };
}
