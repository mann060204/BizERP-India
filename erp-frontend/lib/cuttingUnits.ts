export type CuttingUnit = 'mm' | 'cm' | 'm' | 'in' | 'ft';

export const CUTTING_UNIT_OPTIONS: Array<{ value: CuttingUnit; label: string; shortLabel: string }> = [
  { value: 'ft', label: 'Feet (ft)', shortLabel: 'ft' },
  { value: 'in', label: 'Inches (in)', shortLabel: 'in' },
  { value: 'mm', label: 'Millimeters (mm)', shortLabel: 'mm' },
  { value: 'cm', label: 'Centimeters (cm)', shortLabel: 'cm' },
  { value: 'm', label: 'Meters (m)', shortLabel: 'm' },
];

export const UNIT_TO_MM: Record<CuttingUnit, number> = {
  mm: 1,
  cm: 10,
  m: 1000,
  in: 25.4,
  ft: 304.8,
};

export const DEFAULT_KERF_MM = 3;
export const DEFAULT_REUSABLE_THRESHOLD_MM = 914.4; // 3 ft

export function roundMm(mm: number): number {
  if (!isFinite(mm)) return 0;
  return Math.round(mm * 10000) / 10000;
}

export function normalizeCuttingUnit(unit?: string | null): CuttingUnit {
  const raw = String(unit || '').trim().toLowerCase();
  if (raw === 'mm' || raw === 'millimeter' || raw === 'millimeters') return 'mm';
  if (raw === 'cm' || raw === 'centimeter' || raw === 'centimeters') return 'cm';
  if (raw === 'm' || raw === 'mtr' || raw === 'mtrs' || raw === 'meter' || raw === 'meters') return 'm';
  if (raw === 'in' || raw === 'inch' || raw === 'inches' || raw === '"') return 'in';
  if (raw === 'ft' || raw === 'foot' || raw === 'feet' || raw === "'") return 'ft';
  return 'ft';
}

export function convertToMm(value: number, unit: CuttingUnit | string): number {
  if (!isFinite(value)) return 0;
  const u = normalizeCuttingUnit(unit);
  return roundMm(value * UNIT_TO_MM[u]);
}

export function convertFromMm(mm: number, unit: CuttingUnit | string, precision = 2): number {
  if (!isFinite(mm)) return 0;
  const u = normalizeCuttingUnit(unit);
  const val = mm / UNIT_TO_MM[u];
  const factor = Math.pow(10, Math.min(6, Math.max(0, precision)));
  return Math.round(val * factor) / factor;
}

export function formatMmInUnit(mm: number, unit: CuttingUnit | string, precision = 2): string {
  const u = normalizeCuttingUnit(unit);
  const val = convertFromMm(mm, u, precision);
  const formatted = Number(val.toFixed(precision));
  return `${formatted} ${u}`;
}

export function formatMmAsFeetInches(mm: number): string {
  if (!isFinite(mm) || mm <= 0) return '0 ft';
  const totalInches = Math.round((mm / 25.4) * 100) / 100;
  const feet = Math.floor(totalInches / 12);
  const inches = Math.round((totalInches - feet * 12) * 100) / 100;
  if (feet === 0) return `${inches} in`;
  if (inches === 0) return `${feet} ft`;
  return `${feet} ft ${inches} in`;
}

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

  if (/^\d+(?:\.\d+)?$/.test(raw)) {
    const num = parseFloat(raw);
    if (!isFinite(num) || num <= 0) return { mm: 0, valid: false, normalizedText: raw };
    return { mm: convertToMm(num, defUnit), valid: true, normalizedText: `${num} ${defUnit}` };
  }

  const quoteMatch = raw.match(/^(\d+(?:\.\d+)?)\s*'\s*(\d+(?:\.\d+)?)?\s*"?$/);
  if (quoteMatch) {
    const ft = parseFloat(quoteMatch[1] || '0');
    const inches = parseFloat(quoteMatch[2] || '0');
    const mm = roundMm(ft * UNIT_TO_MM.ft + inches * UNIT_TO_MM.in);
    return { mm, valid: mm > 0, normalizedText: raw };
  }

  const tokenRegex =
    /(\d+(?:\.\d+)?)\s*(millimeters?|mms?|centimeters?|cms?|meters?|mtrs?|m|inches?|inch|in|"|feet|foot|ft|')/gi;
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

  const leftover = raw.replace(tokenRegex, '').replace(/[\s,+&-]+/g, '');
  if (matchedChars === 0 || leftover.length > 0 || totalMm <= 0) {
    return { mm: 0, valid: false, normalizedText: raw };
  }

  return { mm: roundMm(totalMm), valid: true, normalizedText: raw };
}
