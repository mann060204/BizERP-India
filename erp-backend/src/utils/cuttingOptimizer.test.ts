import {
  convertFromMm,
  convertToMm,
  DEFAULT_REUSABLE_THRESHOLD_MM,
  formatMmAsFeetInches,
  formatMmInUnit,
  parseMeasurementToMm,
} from './cuttingMeasurement';
import {
  optimizeCuttingStock1D,
  recalculateChannelPlan,
  recalculateCuttingPlan,
  solveChannelCuttingPlans,
} from './cuttingOptimizer';

describe('cuttingMeasurement (Universal Unit & Precision Engine)', () => {
  it('converts all supported units accurately to and from mm without float drift', () => {
    expect(convertToMm(12, 'ft')).toBeCloseTo(3657.6, 2);
    expect(convertToMm(3, 'ft')).toBeCloseTo(914.4, 2);
    expect(convertToMm(24, 'in')).toBeCloseTo(609.6, 2);
    expect(convertToMm(2.5, 'm')).toBe(2500);
    expect(convertToMm(150, 'cm')).toBe(1500);

    expect(convertFromMm(3657.6, 'ft', 2)).toBe(12);
    expect(convertFromMm(609.6, 'in', 2)).toBe(24);
    expect(convertFromMm(2500, 'm', 2)).toBe(2.5);
    expect(formatMmInUnit(1371.6, 'ft', 2)).toBe('4.5 ft');
    expect(formatMmAsFeetInches(1371.6, 2)).toBe('4 ft 6 in');
  });

  it('parses mixed-unit and compound measurements accurately into mm', () => {
    expect(parseMeasurementToMm('9 ft', 'in')).toEqual({ mm: 2743.2, valid: true, normalizedText: '9 ft' });
    expect(parseMeasurementToMm('24 inches', 'ft')).toEqual({ mm: 609.6, valid: true, normalizedText: '24 inches' });
    expect(parseMeasurementToMm('2.5 meters', 'ft')).toEqual({ mm: 2500, valid: true, normalizedText: '2.5 meters' });
    expect(parseMeasurementToMm('4 ft 6 in', 'mm').mm).toBeCloseTo(1371.6, 2);
    expect(parseMeasurementToMm('6\' 8"', 'mm').mm).toBeCloseTo(2032, 2);
    expect(parseMeasurementToMm('1 m 25 cm', 'ft').mm).toBe(1250);
    expect(parseMeasurementToMm('-5 ft', 'ft').valid).toBe(false);
  });
});

describe('optimizeCuttingStock1D & recalculateCuttingPlan', () => {
  it('accounts for kerf on every cut and classifies >= 3 ft leftovers as Reusable Remnant vs Scrap', () => {
    // Stock: 12 ft (3657.6 mm). Cuts: two 4 ft pieces (1219.2 * 2 = 2438.4 mm) with 3 mm kerf.
    // Remaining = 3657.6 - 2438.4 - 6 = 1213.2 mm (>= 914.4 mm -> Reusable Remnant)
    const res = optimizeCuttingStock1D({
      stocks: [{ sourceType: 'NewStock', productName: 'Track 12ft', lengthMm: convertToMm(12, 'ft'), quantity: 2 }],
      cuts: [{ label: 'Window A', lengthMm: convertToMm(4, 'ft'), quantity: 2 }],
      kerfMm: 3,
      reusableThresholdMm: DEFAULT_REUSABLE_THRESHOLD_MM,
    });

    expect(res.isComplete).toBe(true);
    expect(res.stockPlan).toHaveLength(1);
    expect(res.stockPlan[0].totalCutLengthMm).toBeCloseTo(2438.4, 2);
    expect(res.stockPlan[0].kerfLossMm).toBe(6);
    expect(res.stockPlan[0].remainingLengthMm).toBeCloseTo(1213.2, 2);
    expect(res.stockPlan[0].leftoverType).toBe('Reusable Remnant');
    // Reusable remnant is NOT counted as dead wastage
    expect(res.summary.totalWastageMm).toBe(6);
    expect(res.summary.totalReusableRemnantMm).toBeCloseTo(1213.2, 2);

    // Cut of 10 ft from 12 ft -> remaining < 3 ft -> Scrap
    const scrapRes = optimizeCuttingStock1D({
      stocks: [{ sourceType: 'NewStock', productName: 'Track 12ft', lengthMm: convertToMm(12, 'ft'), quantity: 1 }],
      cuts: [{ label: 'Hall', lengthMm: convertToMm(10, 'ft'), quantity: 1 }],
      kerfMm: 3,
      reusableThresholdMm: DEFAULT_REUSABLE_THRESHOLD_MM,
    });
    expect(scrapRes.stockPlan[0].leftoverType).toBe('Scrap');
    expect(scrapRes.summary.totalScrapMm).toBeCloseTo(606.6, 2);
  });

  it('prioritizes existing reusable remnants before consuming new full stock pieces', () => {
    const res = optimizeCuttingStock1D({
      stocks: [
        { sourceType: 'Remnant', cutPieceId: 'rem-1', stockCode: 'CP-2026-0001', productName: 'Curtain Track', lengthMm: 1500, quantity: 1 },
        { sourceType: 'NewStock', stockCode: 'TRK-12FT', productName: 'Curtain Track', lengthMm: 3657.6, quantity: 5 },
      ],
      cuts: [
        { label: 'Cut A', lengthMm: 1400, quantity: 1 },
        { label: 'Cut B', lengthMm: 1800, quantity: 1 },
      ],
      kerfMm: 3,
    });

    expect(res.isComplete).toBe(true);
    expect(res.summary.totalRemnantsReused).toBe(1);
    expect(res.summary.totalNewStockPieces).toBe(1);
    expect(res.stockPlan[0].sourceType).toBe('Remnant');
    expect(res.stockPlan[0].assignedCuts[0].cutLengthMm).toBe(1400);
  });

  it('supports mixed stock lengths and picks lower-waste stock combinations', () => {
    // 15 ft = 4572 mm fits 3 x 1500 mm cuts cleanly (with 2*3 + ... wait 4500 + 6 = 4506 <= 4572) in ONE 15ft bar instead of wasting two 12ft bars!
    const res = optimizeCuttingStock1D({
      stocks: [
        { sourceType: 'NewStock', stockCode: 'BAR-12FT', productName: 'Rod', lengthMm: convertToMm(12, 'ft'), quantity: 5 },
        { sourceType: 'NewStock', stockCode: 'BAR-15FT', productName: 'Rod', lengthMm: convertToMm(15, 'ft'), quantity: 5 },
      ],
      cuts: [{ label: 'Bedroom', lengthMm: 1500, quantity: 3 }],
      kerfMm: 3,
    });

    expect(res.isComplete).toBe(true);
    expect(res.stockPlan).toHaveLength(1);
    expect(res.stockPlan[0].stockCode).toBe('BAR-15FT');
  });

  it('reports unfulfilled cuts without overflowing available stock or kerf capacity', () => {
    const res = optimizeCuttingStock1D({
      stocks: [{ sourceType: 'NewStock', stockCode: 'BAR-1000', productName: 'Rod', lengthMm: 1000, quantity: 1 }],
      cuts: [{ label: 'Cut', lengthMm: 500, quantity: 3 }],
      kerfMm: 3,
    });

    expect(res.isComplete).toBe(false);
    expect(res.stockPlan[0].assignedCuts).toHaveLength(1);
    expect(res.unfulfilledCuts).toHaveLength(2);
  });

  it('rejects manual cut reassignment that exceeds stock length after kerf', () => {
    const initial = optimizeCuttingStock1D({
      stocks: [{ sourceType: 'NewStock', stockCode: 'BAR-2000', productName: 'Rod', lengthMm: 2000, quantity: 2 }],
      cuts: [
        { label: 'A', lengthMm: 1200, quantity: 1 },
        { label: 'B', lengthMm: 900, quantity: 1 },
      ],
      kerfMm: 3,
    });

    expect(initial.stockPlan).toHaveLength(2);
    // Try manually moving cut B onto Piece 1 (1200 + 900 > 2000)
    const invalidPlan = [
      { ...initial.stockPlan[0], assignedCuts: [...initial.stockPlan[0].assignedCuts, ...initial.stockPlan[1].assignedCuts] },
    ];
    const recalc = recalculateCuttingPlan({
      stockPlan: invalidPlan,
      kerfMm: 3,
      reusableThresholdMm: DEFAULT_REUSABLE_THRESHOLD_MM,
    });
    expect(recalc.valid).toBe(false);
    expect(recalc.error).toContain('exceeded capacity');
  });

  it('passes Section 16 JAMCO Acceptance Test (59 ft stock, 33 ft cuts, 0 kerf, > 3 ft rule)', () => {
    const res = solveChannelCuttingPlans({
      stocks: [
        { sourceType: 'NewStock', stockCode: 'CH-T01', productName: 'Track', lengthMm: convertToMm(15, 'ft'), quantity: 1 },
        { sourceType: 'NewStock', stockCode: 'CH-T02', productName: 'Track', lengthMm: convertToMm(12, 'ft'), quantity: 2 },
        { sourceType: 'NewStock', stockCode: 'CH-T03', productName: 'Track', lengthMm: convertToMm(10, 'ft'), quantity: 2 },
      ],
      cuts: [
        { label: 'Cut 1', lengthMm: convertToMm(8, 'ft'), quantity: 1 },
        { label: 'Cut 2', lengthMm: convertToMm(6, 'ft'), quantity: 1 },
        { label: 'Cut 3', lengthMm: convertToMm(5.5, 'ft'), quantity: 1 },
        { label: 'Cut 4', lengthMm: convertToMm(5, 'ft'), quantity: 1 },
        { label: 'Cut 5', lengthMm: convertToMm(4.5, 'ft'), quantity: 1 },
        { label: 'Cut 6', lengthMm: convertToMm(4, 'ft'), quantity: 1 },
      ],
      kerfMm: 0,
      reusableThresholdMm: DEFAULT_REUSABLE_THRESHOLD_MM,
    });

    expect(res.isComplete).toBe(true);
    expect(res.plans.length).toBeGreaterThanOrEqual(1);

    // Optimal plan finds the global minimum (34 ft: 12+12+10 with 1 ft non-usable scrap <= 3 ft!)
    const optimal = res.plans[0];
    expect(optimal.summary.totalAssignedCutLengthMm).toBeCloseTo(convertToMm(33, 'ft'), 1);
    expect(optimal.summary.totalStockConsumedMm).toBeCloseTo(convertToMm(34, 'ft'), 1);
    expect(optimal.summary.unusedStockMm).toBeCloseTo(convertToMm(25, 'ft'), 1);
    expect(optimal.summary.totalScrapMm).toBeCloseTo(convertToMm(1, 'ft'), 1);
    expect(optimal.summary.reusablePiecesCount).toBe(0);

    // Also verifies 35 ft exact-fit alternative when present or via manual override on leftover piece
    const overridden = optimal.stockPlan.map((b) =>
      b.remainingLengthMm > 1 ? { ...b, manualOverrideStatus: 'reusable' as const } : b
    );
    const recalc = recalculateChannelPlan({
      stockPlan: overridden,
      kerfMm: 0,
      reusableThresholdMm: DEFAULT_REUSABLE_THRESHOLD_MM,
      totalSelectedStockMm: optimal.summary.totalSelectedStockMm,
      totalSelectedPieces: 5,
    });
    expect(recalc.valid).toBe(true);
    expect(recalc.summary!.totalScrapMm).toBe(0);
    expect(recalc.summary!.reusablePiecesCount).toBe(1);
    expect(recalc.summary!.totalReusableRemnantMm).toBeCloseTo(convertToMm(1, 'ft'), 1);
  });
});
