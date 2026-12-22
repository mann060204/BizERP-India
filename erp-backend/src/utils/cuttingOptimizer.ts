import {
  DEFAULT_KERF_MM,
  DEFAULT_REUSABLE_THRESHOLD_MM,
  roundMm,
  toScaledMm,
  fromScaledMm,
} from './cuttingMeasurement';

export interface StockSourceInput {
  id?: string;
  sourceType: 'Remnant' | 'NewStock';
  productId?: string;
  productName?: string;
  batchId?: string;
  batchNo?: string;
  cutPieceId?: string;
  stockCode?: string;
  lengthMm: number;
  quantity: number;
  unitCost?: number;
}

export interface CutRequirementInput {
  id?: string;
  label?: string;
  lengthMm: number;
  quantity: number;
  rawInput?: string;
}

export interface AssignedCutPiece {
  cutId: string;
  label: string;
  cutLengthMm: number;
  rawInput?: string;
}

export type LeftoverClassification = 'Reusable Remnant' | 'Scrap' | 'Exact Fit';

export interface AllocatedStockPiecePlan {
  pieceIndex: number;
  sourceType: 'Remnant' | 'NewStock';
  productId?: string;
  productName: string;
  batchId?: string;
  batchNo?: string;
  cutPieceId?: string;
  stockCode: string;
  stockLengthMm: number;
  unitCost?: number;
  assignedCuts: AssignedCutPiece[];
  cutsCount: number;
  totalCutLengthMm: number;
  kerfLossMm: number;
  remainingLengthMm: number;
  leftoverType: LeftoverClassification;
}

export interface CuttingOptimizationSummary {
  totalStockConsumedMm: number;
  totalStockPiecesUsed: number;
  totalNewStockPieces: number;
  totalRemnantsReused: number;
  totalRequiredCutLengthMm: number;
  totalAssignedCutLengthMm: number;
  totalCutsCompleted: number;
  totalKerfLossMm: number;
  totalReusableRemnantMm: number;
  totalScrapMm: number;
  totalWastageMm: number;
  utilizationPct: number;
  effectiveUtilizationPct: number;
  wastagePct: number;
  estimatedStockCost: number;
}

export interface UnfulfilledCutItem {
  cutId: string;
  label: string;
  lengthMm: number;
  quantity: number;
  reason: string;
}

export interface CuttingOptimizationResult {
  stockPlan: AllocatedStockPiecePlan[];
  unfulfilledCuts: UnfulfilledCutItem[];
  summary: CuttingOptimizationSummary;
  kerfMm: number;
  reusableThresholdMm: number;
  isComplete: boolean;
}

interface InternalCut {
  cutId: string;
  label: string;
  scaledLen: number;
  lengthMm: number;
  rawInput?: string;
}

interface InternalStockUnit {
  sourceType: 'Remnant' | 'NewStock';
  productId?: string;
  productName: string;
  batchId?: string;
  batchNo?: string;
  cutPieceId?: string;
  stockCode: string;
  scaledLen: number;
  lengthMm: number;
  unitCost?: number;
}

/**
 * Exact saw-kerf rule in scaled 0.01 mm integers:
 * - Each cut consumes kerf, EXCEPT a flush final cut reaching exact stock end requires 0 extra kerf after it.
 * - That means a sequence of k cuts sums to S and fits in L iff:
 *   S + (k - 1) * kerf <= L.
 * - Resulting kerfLoss = min(k * kerf, L - S), remaining = L - S - kerfLoss.
 */
export function computeBinKerfAndRemainingScaled(
  sumCutsScaled: number,
  cutsCount: number,
  stockLenScaled: number,
  kerfScaled: number
): { fits: boolean; kerfLossScaled: number; remainingScaled: number } {
  if (cutsCount <= 0) {
    return { fits: true, kerfLossScaled: 0, remainingScaled: stockLenScaled };
  }
  const minRequired = sumCutsScaled + Math.max(0, cutsCount - 1) * kerfScaled;
  if (minRequired > stockLenScaled) {
    return { fits: false, kerfLossScaled: 0, remainingScaled: stockLenScaled - minRequired };
  }
  const fullKerf = cutsCount * kerfScaled;
  const maxAvailableForKerf = stockLenScaled - sumCutsScaled;
  const kerfLossScaled = Math.min(fullKerf, maxAvailableForKerf);
  const remainingScaled = Math.max(0, stockLenScaled - sumCutsScaled - kerfLossScaled);
  return { fits: true, kerfLossScaled, remainingScaled };
}

export function classifyLeftover(
  remainingMm: number,
  reusableThresholdMm: number
): LeftoverClassification {
  if (remainingMm <= 0.01) return 'Exact Fit';
  if (remainingMm + 0.01 >= reusableThresholdMm) return 'Reusable Remnant';
  return 'Scrap';
}

/**
 * Bounded branch-and-bound optimal subset selector for a single stock bin of length `stockLenScaled`.
 * Maximizes sum of cut lengths packed into the bin (accounting for kerf).
 */
function findBestSubsetForBin(
  candidates: InternalCut[],
  stockLenScaled: number,
  kerfScaled: number,
  reusableThresholdScaled: number
): InternalCut[] {
  // Fast greedy fallback if many unique/total candidates, or exact branch & bound capped cleanly
  const items = [...candidates]
    .filter((c) => c.scaledLen <= stockLenScaled)
    .sort((a, b) => b.scaledLen - a.scaledLen);

  if (items.length === 0) return [];

  // Deduplicate identical lengths into bounded groups for fast B&B even with 100+ cuts!
  const groups: Array<{ len: number; list: InternalCut[] }> = [];
  for (const item of items) {
    const last = groups[groups.length - 1];
    if (last && last.len === item.scaledLen) {
      last.list.push(item);
    } else {
      groups.push({ len: item.scaledLen, list: [item] });
    }
  }

  let bestScore = -1;
  let bestSum = 0;
  let bestCounts: number[] = new Array(groups.length).fill(0);
  const currentCounts: number[] = new Array(groups.length).fill(0);
  let iterations = 0;
  const MAX_ITERATIONS = 15000;

  // Suffix optimistic sum bound
  const suffixMaxSum: number[] = new Array(groups.length + 1).fill(0);
  for (let i = groups.length - 1; i >= 0; i--) {
    suffixMaxSum[i] = suffixMaxSum[i + 1] + groups[i].len * groups[i].list.length;
  }

  const dfs = (idx: number, sumSoFar: number, countSoFar: number) => {
    if (iterations++ > MAX_ITERATIONS) return;

    if (countSoFar > 0) {
      const check = computeBinKerfAndRemainingScaled(sumSoFar, countSoFar, stockLenScaled, kerfScaled);
      if (!check.fits) return;

      // Score rewards utilized cut length primarily, with slight preference for Exact Fit or Reusable Remnant over Scrap
      const isReusable = check.remainingScaled >= reusableThresholdScaled;
      const isExact = check.remainingScaled === 0;
      const bonus = isExact ? 500 : isReusable ? 100 : 0;
      const score = sumSoFar * 1000 + bonus + countSoFar;

      if (score > bestScore) {
        bestScore = score;
        bestSum = sumSoFar;
        bestCounts = [...currentCounts];
      }
    }

    if (idx >= groups.length) return;
    // Upper bound prune
    if ((sumSoFar + suffixMaxSum[idx]) * 1000 + 600 + items.length <= bestScore) {
      return;
    }

    const g = groups[idx];
    const maxTake = Math.min(
      g.list.length,
      g.len > 0 ? Math.floor((stockLenScaled - sumSoFar + kerfScaled) / (g.len + kerfScaled)) : 0
    );

    // Try taking largest feasible count first for fast tight lower bound
    for (let take = maxTake; take >= 0; take--) {
      const nextSum = sumSoFar + take * g.len;
      const nextCount = countSoFar + take;
      if (nextCount > 0) {
        const minReq = nextSum + Math.max(0, nextCount - 1) * kerfScaled;
        if (minReq > stockLenScaled) continue;
      }
      currentCounts[idx] = take;
      dfs(idx + 1, nextSum, nextCount);
      if (iterations > MAX_ITERATIONS) break;
    }
    currentCounts[idx] = 0;
  };

  dfs(0, 0, 0);

  if (bestSum <= 0) {
    // Fallback greedy FFD if B&B pruned early
    const chosen: InternalCut[] = [];
    let s = 0;
    for (const c of items) {
      const chk = computeBinKerfAndRemainingScaled(s + c.scaledLen, chosen.length + 1, stockLenScaled, kerfScaled);
      if (chk.fits) {
        chosen.push(c);
        s += c.scaledLen;
      }
    }
    return chosen;
  }

  const result: InternalCut[] = [];
  for (let i = 0; i < groups.length; i++) {
    for (let k = 0; k < bestCounts[i]; k++) {
      result.push(groups[i].list[k]);
    }
  }
  return result;
}

/**
 * Packs remaining cuts into bins using Best Fit Decreasing (BFD) for a given candidate stock pool.
 */
function runBestFitDecreasing(
  cuts: InternalCut[],
  stockPool: InternalStockUnit[],
  kerfScaled: number
): { bins: Array<{ unit: InternalStockUnit; cuts: InternalCut[]; sumScaled: number }>; remaining: InternalCut[] } {
  const sortedCuts = [...cuts].sort((a, b) => b.scaledLen - a.scaledLen);
  const availableUnits = [...stockPool];
  const openBins: Array<{ unit: InternalStockUnit; cuts: InternalCut[]; sumScaled: number }> = [];
  const remaining: InternalCut[] = [];

  for (const cut of sortedCuts) {
    // 1. Try existing open bins choosing the one with tightest remaining space (Best Fit)
    let bestBinIdx = -1;
    let bestRemAfter = Number.MAX_SAFE_INTEGER;

    for (let i = 0; i < openBins.length; i++) {
      const b = openBins[i];
      const chk = computeBinKerfAndRemainingScaled(
        b.sumScaled + cut.scaledLen,
        b.cuts.length + 1,
        b.unit.scaledLen,
        kerfScaled
      );
      if (chk.fits && chk.remainingScaled < bestRemAfter) {
        bestRemAfter = chk.remainingScaled;
        bestBinIdx = i;
      }
    }

    if (bestBinIdx >= 0) {
      openBins[bestBinIdx].cuts.push(cut);
      openBins[bestBinIdx].sumScaled += cut.scaledLen;
      continue;
    }

    // 2. Open a new stock unit choosing tightest fitting length available
    let bestStockIdx = -1;
    let smallestFitLen = Number.MAX_SAFE_INTEGER;
    for (let i = 0; i < availableUnits.length; i++) {
      const u = availableUnits[i];
      if (u.scaledLen >= cut.scaledLen && u.scaledLen < smallestFitLen) {
        smallestFitLen = u.scaledLen;
        bestStockIdx = i;
      }
    }

    if (bestStockIdx >= 0) {
      const [chosenUnit] = availableUnits.splice(bestStockIdx, 1);
      openBins.push({ unit: chosenUnit, cuts: [cut], sumScaled: cut.scaledLen });
    } else {
      remaining.push(cut);
    }
  }

  return { bins: openBins, remaining };
}

/**
 * Pattern-first optimizer for mixed stock lengths:
 * Iteratively evaluates each distinct available new stock length using BFD/Branch-and-Bound
 * and opens whichever stock length maximizes utilization ratio (minimizes unrecoverable waste).
 */
function runPatternOptimizedNewStock(
  cuts: InternalCut[],
  newStockPool: InternalStockUnit[],
  kerfScaled: number,
  reusableThresholdScaled: number
): { bins: Array<{ unit: InternalStockUnit; cuts: InternalCut[]; sumScaled: number }>; remaining: InternalCut[] } {
  const remaining = [...cuts].sort((a, b) => b.scaledLen - a.scaledLen);
  const pool = [...newStockPool];
  const bins: Array<{ unit: InternalStockUnit; cuts: InternalCut[]; sumScaled: number }> = [];

  while (remaining.length > 0 && pool.length > 0) {
    // Distinct available stock lengths
    const distinctLengths = Array.from(new Set(pool.map((u) => u.scaledLen))).sort((a, b) => a - b);

    let bestCandidate: {
      unitIdx: number;
      chosenCuts: InternalCut[];
      sumScaled: number;
      utilRatio: number;
      deadWasteScaled: number;
    } | null = null;

    for (const len of distinctLengths) {
      const unitIdx = pool.findIndex((u) => u.scaledLen === len);
      if (unitIdx < 0) continue;

      const subset = findBestSubsetForBin(remaining, len, kerfScaled, reusableThresholdScaled);
      if (subset.length === 0) continue;

      const sumScaled = subset.reduce((s, c) => s + c.scaledLen, 0);
      const chk = computeBinKerfAndRemainingScaled(sumScaled, subset.length, len, kerfScaled);
      const deadWasteScaled =
        chk.kerfLossScaled + (chk.remainingScaled >= reusableThresholdScaled ? 0 : chk.remainingScaled);
      const utilRatio = sumScaled / len;

      const isBetter =
        !bestCandidate ||
        deadWasteScaled < bestCandidate.deadWasteScaled - 50 ||
        (Math.abs(deadWasteScaled - bestCandidate.deadWasteScaled) <= 50 &&
          utilRatio > bestCandidate.utilRatio + 1e-6);

      if (isBetter) {
        bestCandidate = { unitIdx, chosenCuts: subset, sumScaled, utilRatio, deadWasteScaled };
      }
    }

    if (!bestCandidate) break;

    const [unit] = pool.splice(bestCandidate.unitIdx, 1);
    bins.push({
      unit,
      cuts: bestCandidate.chosenCuts,
      sumScaled: bestCandidate.sumScaled,
    });

    const chosenIds = new Set(bestCandidate.chosenCuts.map((c) => c.cutId));
    for (let i = remaining.length - 1; i >= 0; i--) {
      if (chosenIds.has(remaining[i].cutId)) {
        remaining.splice(i, 1);
      }
    }
  }

  return { bins, remaining };
}

/**
 * Main 1D Cutting Stock Optimizer entry point.
 * Runs all calculations in scaled integer millimeters for exact kerf, remnant, and wastage precision.
 */
export function optimizeCuttingStock1D(params: {
  stocks: StockSourceInput[];
  cuts: CutRequirementInput[];
  kerfMm?: number;
  reusableThresholdMm?: number;
}): CuttingOptimizationResult {
  const kerfMm = Math.max(0, roundMm(params.kerfMm ?? DEFAULT_KERF_MM));
  const reusableThresholdMm = Math.max(0, roundMm(params.reusableThresholdMm ?? DEFAULT_REUSABLE_THRESHOLD_MM));
  const kerfScaled = toScaledMm(kerfMm);
  const reusableThresholdScaled = toScaledMm(reusableThresholdMm);

  // Expand cut requirements into individual cut instances
  const expandedCuts: InternalCut[] = [];
  let cutCounter = 1;
  for (const req of params.cuts || []) {
    const qty = Math.max(0, Math.floor(Number(req.quantity) || 0));
    const lenMm = roundMm(req.lengthMm);
    if (qty <= 0 || lenMm <= 0) continue;
    const scaledLen = toScaledMm(lenMm);
    for (let q = 0; q < qty; q++) {
      expandedCuts.push({
        cutId: req.id ? `${req.id}-${q + 1}` : `CUT-${cutCounter++}`,
        label: req.label?.trim() || `Cut #${expandedCuts.length + 1}`,
        scaledLen,
        lengthMm: lenMm,
        rawInput: req.rawInput,
      });
    }
  }

  // Separate Remnants and NewStock into individual stock units
  const remnantPool: InternalStockUnit[] = [];
  const newStockPool: InternalStockUnit[] = [];

  for (const st of params.stocks || []) {
    const qty = Math.max(0, Math.floor(Number(st.quantity) || 0));
    const lenMm = roundMm(st.lengthMm);
    if (qty <= 0 || lenMm <= 0) continue;
    const scaledLen = toScaledMm(lenMm);
    for (let q = 0; q < qty; q++) {
      const unit: InternalStockUnit = {
        sourceType: st.sourceType,
        productId: st.productId,
        productName: st.productName || 'Material Stock',
        batchId: st.batchId,
        batchNo: st.batchNo,
        cutPieceId: st.cutPieceId,
        stockCode: st.stockCode || (st.batchNo ? `${st.batchNo}` : `STK-${lenMm}mm`),
        scaledLen,
        lengthMm: lenMm,
        unitCost: Number(st.unitCost || 0),
      };
      if (st.sourceType === 'Remnant') {
        remnantPool.push(unit);
      } else {
        newStockPool.push(unit);
      }
    }
  }

  // Sort remnants ascending (tightest smallest reusable pieces first!)
  remnantPool.sort((a, b) => a.scaledLen - b.scaledLen);

  // PHASE 1: Prioritize Reusable Remnants first using exact subset fit per remnant
  const usedBins: Array<{ unit: InternalStockUnit; cuts: InternalCut[]; sumScaled: number }> = [];
  let unassignedCuts = [...expandedCuts].sort((a, b) => b.scaledLen - a.scaledLen);

  for (const rem of remnantPool) {
    if (unassignedCuts.length === 0) break;
    const subset = findBestSubsetForBin(unassignedCuts, rem.scaledLen, kerfScaled, reusableThresholdScaled);
    if (subset.length > 0) {
      const sumScaled = subset.reduce((s, c) => s + c.scaledLen, 0);
      usedBins.push({ unit: rem, cuts: subset, sumScaled });
      const chosenIds = new Set(subset.map((c) => c.cutId));
      unassignedCuts = unassignedCuts.filter((c) => !chosenIds.has(c.cutId));
    }
  }

  // PHASE 2: Pack remaining cuts into NewStock, comparing BFD vs Pattern-Optimized heuristic
  let finalNewBins: Array<{ unit: InternalStockUnit; cuts: InternalCut[]; sumScaled: number }> = [];
  let finalUnassigned: InternalCut[] = [];

  if (unassignedCuts.length > 0 && newStockPool.length > 0) {
    const bfdRes = runBestFitDecreasing(unassignedCuts, newStockPool, kerfScaled);
    const patRes = runPatternOptimizedNewStock(unassignedCuts, newStockPool, kerfScaled, reusableThresholdScaled);

    const scoreSolution = (res: typeof bfdRes) => {
      const unfulfilledCount = res.remaining.length;
      const pieceCount = res.bins.length;
      const deadWaste = res.bins.reduce((sum, b) => {
        const chk = computeBinKerfAndRemainingScaled(b.sumScaled, b.cuts.length, b.unit.scaledLen, kerfScaled);
        const scrap = chk.remainingScaled >= reusableThresholdScaled ? 0 : chk.remainingScaled;
        return sum + chk.kerfLossScaled + scrap;
      }, 0);
      return { unfulfilledCount, pieceCount, deadWaste };
    };

    const sBfd = scoreSolution(bfdRes);
    const sPat = scoreSolution(patRes);

    const patWins =
      sPat.unfulfilledCount < sBfd.unfulfilledCount ||
      (sPat.unfulfilledCount === sBfd.unfulfilledCount && sPat.pieceCount < sBfd.pieceCount) ||
      (sPat.unfulfilledCount === sBfd.unfulfilledCount &&
        sPat.pieceCount === sBfd.pieceCount &&
        sPat.deadWaste <= sBfd.deadWaste);

    const chosen = patWins ? patRes : bfdRes;
    finalNewBins = chosen.bins;
    finalUnassigned = chosen.remaining;
  } else {
    finalUnassigned = unassignedCuts;
  }

  const allBins = [...usedBins, ...finalNewBins];

  // Build detailed plan output + summary metrics
  const stockPlan: AllocatedStockPiecePlan[] = allBins.map((b, idx) => {
    const chk = computeBinKerfAndRemainingScaled(b.sumScaled, b.cuts.length, b.unit.scaledLen, kerfScaled);
    const totalCutLengthMm = roundMm(fromScaledMm(b.sumScaled));
    const kerfLossMm = roundMm(fromScaledMm(chk.kerfLossScaled));
    const remainingLengthMm = roundMm(fromScaledMm(chk.remainingScaled));
    const leftoverType = classifyLeftover(remainingLengthMm, reusableThresholdMm);

    return {
      pieceIndex: idx + 1,
      sourceType: b.unit.sourceType,
      productId: b.unit.productId,
      productName: b.unit.productName,
      batchId: b.unit.batchId,
      batchNo: b.unit.batchNo,
      cutPieceId: b.unit.cutPieceId,
      stockCode: b.unit.stockCode,
      stockLengthMm: b.unit.lengthMm,
      unitCost: b.unit.unitCost,
      assignedCuts: b.cuts.map((c) => ({
        cutId: c.cutId,
        label: c.label,
        cutLengthMm: c.lengthMm,
        rawInput: c.rawInput,
      })),
      cutsCount: b.cuts.length,
      totalCutLengthMm,
      kerfLossMm,
      remainingLengthMm,
      leftoverType,
    };
  });

  // Group unfulfilled cuts cleanly
  const maxAvailMm = Math.max(
    0,
    ...remnantPool.map((r) => r.lengthMm),
    ...newStockPool.map((s) => s.lengthMm)
  );
  const unfulfilledCuts: UnfulfilledCutItem[] = finalUnassigned.map((c) => ({
    cutId: c.cutId,
    label: c.label,
    lengthMm: c.lengthMm,
    quantity: 1,
    reason:
      c.lengthMm > maxAvailMm
        ? `Exceeds longest available stock length (${maxAvailMm} mm)`
        : 'Insufficient available stock quantity to fit this cut',
  }));

  const summary = computePlanSummary(stockPlan, expandedCuts);

  return {
    stockPlan,
    unfulfilledCuts,
    summary,
    kerfMm,
    reusableThresholdMm,
    isComplete: unfulfilledCuts.length === 0,
  };
}

export function computePlanSummary(
  stockPlan: AllocatedStockPiecePlan[],
  allRequiredCuts: Array<{ lengthMm: number }>
): CuttingOptimizationSummary {
  const totalRequiredCutLengthMm = roundMm(allRequiredCuts.reduce((s, c) => s + Number(c.lengthMm || 0), 0));
  let totalStockConsumedMm = 0;
  let totalNewStockPieces = 0;
  let totalRemnantsReused = 0;
  let totalAssignedCutLengthMm = 0;
  let totalCutsCompleted = 0;
  let totalKerfLossMm = 0;
  let totalReusableRemnantMm = 0;
  let totalScrapMm = 0;
  let estimatedStockCost = 0;

  for (const p of stockPlan) {
    totalStockConsumedMm += p.stockLengthMm;
    if (p.sourceType === 'Remnant') totalRemnantsReused++;
    else totalNewStockPieces++;
    totalAssignedCutLengthMm += p.totalCutLengthMm;
    totalCutsCompleted += p.cutsCount;
    totalKerfLossMm += p.kerfLossMm;
    if (p.leftoverType === 'Reusable Remnant') {
      totalReusableRemnantMm += p.remainingLengthMm;
    } else if (p.leftoverType === 'Scrap') {
      totalScrapMm += p.remainingLengthMm;
    }
    estimatedStockCost += Number(p.unitCost || 0);
  }

  totalStockConsumedMm = roundMm(totalStockConsumedMm);
  totalAssignedCutLengthMm = roundMm(totalAssignedCutLengthMm);
  totalKerfLossMm = roundMm(totalKerfLossMm);
  totalReusableRemnantMm = roundMm(totalReusableRemnantMm);
  totalScrapMm = roundMm(totalScrapMm);
  const totalWastageMm = roundMm(totalKerfLossMm + totalScrapMm);

  const utilizationPct =
    totalStockConsumedMm > 0 ? Math.round((totalAssignedCutLengthMm / totalStockConsumedMm) * 10000) / 100 : 0;
  const effectiveUtilizationPct =
    totalStockConsumedMm > 0
      ? Math.round(((totalAssignedCutLengthMm + totalReusableRemnantMm) / totalStockConsumedMm) * 10000) / 100
      : 0;
  const wastagePct =
    totalStockConsumedMm > 0 ? Math.round((totalWastageMm / totalStockConsumedMm) * 10000) / 100 : 0;

  return {
    totalStockConsumedMm,
    totalStockPiecesUsed: stockPlan.length,
    totalNewStockPieces,
    totalRemnantsReused,
    totalRequiredCutLengthMm,
    totalAssignedCutLengthMm,
    totalCutsCompleted,
    totalKerfLossMm,
    totalReusableRemnantMm,
    totalScrapMm,
    totalWastageMm,
    utilizationPct,
    effectiveUtilizationPct,
    wastagePct,
    estimatedStockCost: Math.round(estimatedStockCost * 100) / 100,
  };
}

/**
 * Validates and recalculates kerf, remaining lengths, leftover classification, and summary
 * after a user manually adjusts or moves cuts between stock pieces.
 */
export function recalculateCuttingPlan(params: {
  stockPlan: AllocatedStockPiecePlan[];
  kerfMm: number;
  reusableThresholdMm: number;
  allRequiredCuts?: Array<{ lengthMm: number }>;
}): { valid: boolean; error?: string; stockPlan: AllocatedStockPiecePlan[]; summary: CuttingOptimizationSummary } {
  const kerfMm = Math.max(0, roundMm(params.kerfMm));
  const reusableThresholdMm = Math.max(0, roundMm(params.reusableThresholdMm));
  const kerfScaled = toScaledMm(kerfMm);

  const recalculated: AllocatedStockPiecePlan[] = [];
  for (let i = 0; i < params.stockPlan.length; i++) {
    const piece = params.stockPlan[i];
    const cuts = piece.assignedCuts || [];
    if (cuts.length === 0) continue; // drop empty unused stock pieces automatically

    const stockLenScaled = toScaledMm(piece.stockLengthMm);
    const sumScaled = cuts.reduce((s, c) => s + toScaledMm(c.cutLengthMm), 0);
    const chk = computeBinKerfAndRemainingScaled(sumScaled, cuts.length, stockLenScaled, kerfScaled);
    if (!chk.fits) {
      return {
        valid: false,
        error: `Stock Piece #${piece.pieceIndex} (${piece.stockCode}) exceeded capacity after accounting for ${kerfMm} mm kerf.`,
        stockPlan: params.stockPlan,
        summary: computePlanSummary(params.stockPlan, params.allRequiredCuts || []),
      };
    }

    const totalCutLengthMm = roundMm(fromScaledMm(sumScaled));
    const kerfLossMm = roundMm(fromScaledMm(chk.kerfLossScaled));
    const remainingLengthMm = roundMm(fromScaledMm(chk.remainingScaled));

    recalculated.push({
      ...piece,
      pieceIndex: recalculated.length + 1,
      cutsCount: cuts.length,
      totalCutLengthMm,
      kerfLossMm,
      remainingLengthMm,
      leftoverType: classifyLeftover(remainingLengthMm, reusableThresholdMm),
    });
  }

  const reqCuts =
    params.allRequiredCuts ||
    recalculated.flatMap((p) => p.assignedCuts.map((c) => ({ lengthMm: c.cutLengthMm })));

  return {
    valid: true,
    stockPlan: recalculated,
    summary: computePlanSummary(recalculated, reqCuts),
  };
}
