export type CuttingUnit = 'mm' | 'cm' | 'm' | 'in' | 'ft';

export const SUPPORTED_CUTTING_UNITS: readonly CuttingUnit[] = ['ft', 'in', 'mm', 'cm', 'm'] as const;

/** Exact millimeter factor for each supported unit */
export const UNIT_TO_MM: Record<CuttingUnit, number> = {
  mm: 1,
  cm: 10,
  m: 1000,
  in: 25.4,
  ft: 304.8,
};

/** Default 3 ft reusable remnant threshold in exact mm */
export const DEFAULT_REUSABLE_THRESHOLD_MM = 914.4; // 3 * 304.8
export const DEFAULT_KERF_MM = 3;

/** Round to clean 0.001 mm to neutralize floating point drift */
export function roundMm(mm: number): number {
  return Math.round((Number(mm) || 0) * 1000) / 1000;
}

/** Integer 0.01 mm representation for exact knapsack/packing math */
export function toScaledMm(mm: number): number {
  return Math.max(0, Math.round((Number(mm) || 0) * 100));
}

export function fromScaledMm(scaled: number): number {
  return Math.round(scaled) / 100;
}

export function normalizeCuttingUnit(raw?: string | null): CuttingUnit {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'mm' || s === 'millimeter' || s === 'millimeters') return 'mm';
  if (s === 'cm' || s === 'centimeter' || s === 'centimeters') return 'cm';
  if (s === 'm' || s === 'mtr' || s === 'mtrs' || s === 'meter' || s === 'meters') return 'm';
  if (s === 'in' || s === 'inch' || s === 'inches' || s === '"') return 'in';
  if (s === 'ft' || s === 'foot' || s === 'feet' || s === "'") return 'ft';
  return 'ft';
}

export function convertToMm(value: number, unit: CuttingUnit | string): number {
  const u = normalizeCuttingUnit(unit);
  return roundMm((Number(value) || 0) * UNIT_TO_MM[u]);
}

export function convertFromMm(mm: number, targetUnit: CuttingUnit | string, precision: number = 2): number {
  const u = normalizeCuttingUnit(targetUnit);
  const p = Math.max(0, Math.min(4, Math.floor(precision)));
  const factor = Math.pow(10, p);
  return Math.round(((Number(mm) || 0) / UNIT_TO_MM[u]) * factor) / factor;
}

export function formatMmInUnit(mm: number, targetUnit: CuttingUnit | string, precision: number = 2): string {
  const u = normalizeCuttingUnit(targetUnit);
  const val = convertFromMm(mm, u, precision);
  const p = Math.max(0, Math.min(4, Math.floor(precision)));
  // Trim unnecessary trailing zeroes on decimals while keeping clean formatting
  const fixed = val.toFixed(p).replace(/\.?0+$/, '');
  return `${fixed || '0'} ${u}`;
}

export function formatMmAsFeetInches(mm: number, precision: number = 2): string {
  const totalInches = (Number(mm) || 0) / UNIT_TO_MM.in;
  const feet = Math.floor((totalInches + 1e-6) / 12);
  let inches = totalInches - feet * 12;
  const factor = Math.pow(10, Math.max(0, Math.min(3, precision)));
  inches = Math.round(inches * factor) / factor;
  if (inches >= 12) {
    return `${feet + 1} ft 0 in`;
  }
  if (feet <= 0) return `${inches} in`;
  if (inches <= 0) return `${feet} ft`;
  return `${feet} ft ${inches} in`;
}

/**
 * Parses numeric, unit-suffixed, or compound measurements into exact millimeters.
 * Examples supported:
 *  - 9 / "9" (using defaultUnit)
 *  - "9 ft", "24 inches", "2.5 meters", "1500 mm", "120 cm"
 *  - "4 ft 6 in", "4ft 6in", "6' 8\"", "6'8", "1 m 25 cm"
 */
export function parseMeasurementToMm(
  input: string | number,
  defaultUnit: CuttingUnit | string = 'ft'
): { mm: number; valid: boolean; normalizedText: string } {
  const defUnit = normalizeCuttingUnit(defaultUnit);
  if (typeof input === 'number') {
    if (!isFinite(input) || input <= 0) return { mm: 0, valid: false, normalizedText: '' };
    const mm = convertToMm(input, defUnit);
    return { mm, valid: mm > 0, normalizedText: `${input} ${defUnit}` };
  }

  const raw = String(input || '').trim();
  if (!raw || raw.startsWith('-') || /(?:^|[\s,+])-\s*\d/.test(raw)) {
    return { mm: 0, valid: false, normalizedText: raw };
  }

  // Plain numeric value -> use defaultUnit
  if (/^\d+(?:\.\d+)?$/.test(raw)) {
    const num = parseFloat(raw);
    if (!isFinite(num) || num <= 0) return { mm: 0, valid: false, normalizedText: raw };
    return { mm: convertToMm(num, defUnit), valid: true, normalizedText: `${num} ${defUnit}` };
  }

  // Compound quotes syntax like 4' 6" or 4'6 or 4' 6.5"
  const quoteMatch = raw.match(/^(\d+(?:\.\d+)?)\s*'\s*(\d+(?:\.\d+)?)?\s*"?$/);
  if (quoteMatch) {
    const ft = parseFloat(quoteMatch[1] || '0');
    const inches = parseFloat(quoteMatch[2] || '0');
    const mm = roundMm(ft * UNIT_TO_MM.ft + inches * UNIT_TO_MM.in);
    return { mm, valid: mm > 0, normalizedText: raw };
  }

  // General multi-token compound matcher (e.g., "4 ft 6 in", "1m 25cm", "2.5 meters")
  const tokenRegex = /(\d+(?:\.\d+)?)\s*(millimeters?|mms?|centimeters?|cms?|meters?|mtrs?|m|inches?|inch|in|"|feet|foot|ft|')/gi;
  let totalMm = 0;
  let matchedChars = 0;
  let m: RegExpExecArray | null;

  while ((m = tokenRegex.exec(raw)) !== null) {
    const val = parseFloat(m[1]);
    const unitToken = m[2];
    const u = normalizeCuttingUnit(unitToken);
    totalMm += val * UNIT_TO_MM[u];
    matchedChars += m[0].length;
  }

  // Ensure the input didn't contain arbitrary garbage outside whitespace/punctuation
  const leftover = raw.replace(tokenRegex, '').replace(/[\s,+&-]+/g, '');
  if (matchedChars === 0 || leftover.length > 0 || totalMm <= 0) {
    return { mm: 0, valid: false, normalizedText: raw };
  }

  return { mm: roundMm(totalMm), valid: true, normalizedText: raw };
}
