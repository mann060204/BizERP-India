export type EstimationUnit = 'inch' | 'ft' | 'cm' | 'm';

export const ESTIMATION_UNITS: { value: EstimationUnit; label: string; short: string }[] = [
  { value: 'inch', label: 'Inches (in)', short: 'inch' },
  { value: 'ft', label: 'Feet (ft)', short: 'ft' },
  { value: 'cm', label: 'Centimeters (cm)', short: 'cm' },
  { value: 'm', label: 'Meters (m)', short: 'm' },
];

export const MATTRESS_BED_PRESETS: Record<string, { height: number; width: number; unit: EstimationUnit }> = {
  King: { height: 6.5, width: 6, unit: 'ft' },
  Queen: { height: 6.5, width: 5, unit: 'ft' },
  Single: { height: 6.5, width: 3, unit: 'ft' },
};

export interface CurtainSettings {
  editableMargin: boolean;
  applyMarginInBackend: boolean;
  defaultUnit: EstimationUnit;
  defaultPannoWidth: number;
  defaultReadyWidthPerPana: number;
  defaultHeightMargin: number;
  defaultRatePerMeter: number;
  defaultStitchingPerPart: number;
  defaultTrackRatePerFt: number;
  defaultInstallationCharge: number;
}

export interface CurtainSectionExtras {
  trackFeet: number | string;
  trackRatePerFt: number | string;
  installationCharge: number | string;
  extraWorkCharge: number | string;
  transportCharge: number | string;
}

export interface CurtainSectionSummary {
  totalPanna: number;
  totalMeters: number;
  fabricCost: number;
  stitchingCost: number;
  trackFeet: number;
  trackRatePerFt: number;
  trackCost: number;
  installationCharge: number;
  extraWorkCharge: number;
  transportCharge: number;
  grandSectionTotal: number;
}

export interface CurtainRowInput {
  id: string;
  areaName: string;
  height: number | string;
  heightUnit: EstimationUnit;
  width: number | string;
  widthUnit: EstimationUnit;
  panna?: number | string;
  pannoWidth?: number;
  readyWidthPerPana?: number;
  isManualPana?: boolean;
  manualPana?: number | string;
  heightMargin?: number;
  ratePerMeter?: number | string;
  stitchingPerPart?: number | string;
  isLocked?: boolean;
}

export interface CurtainRowComputed extends CurtainRowInput {
  panna: number;
  pannoWidth: number;
  readyWidthPerPana: number;
  heightMargin: number;
  heightInches: number;
  effectiveHeightInches: number;
  widthInches: number;
  autoPana: number;
  numberOfPana: number;
  metersPerPanna: number;
  cutHeightMeters: number;
  rawTotalMeters: number;
  totalMeters: number;
  fabricAmount: number;
  stitchingAmount: number;
  totalAmount: number;
}

export interface BlindsRowInput {
  id: string;
  areaName: string;
  height: number | string;
  heightUnit: EstimationUnit;
  width: number | string;
  widthUnit: EstimationUnit;
  minBillableSqFt: number;
  ratePerSqFt: number | string;
  isLocked?: boolean;
}

export interface BlindsRowComputed extends BlindsRowInput {
  heightFeet: number;
  widthFeet: number;
  actualSqFt: number;
  billableSqFt: number;
  totalAmount: number;
}

export interface MattressRowInput {
  id: string;
  bedSize: string;
  height: number | string;
  heightUnit: EstimationUnit;
  width: number | string;
  widthUnit: EstimationUnit;
  dip: number | string;
  dipUnit: EstimationUnit;
  ratePerSqFt: number | string;
  isLocked?: boolean;
}

export interface MattressRowComputed extends MattressRowInput {
  heightFeet: number;
  widthFeet: number;
  dipInches: number;
  totalSqFt: number;
  totalAmount: number;
}

export const nonNeg = (v: unknown): number => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return 0;
  return n;
};

export const roundCurrency = (v: number): number => {
  return Math.round((v + Number.EPSILON) * 100) / 100;
};

export function toInches(value: unknown, unit: EstimationUnit): number {
  const v = nonNeg(value);
  switch (unit) {
    case 'inch':
      return v;
    case 'ft':
      return v * 12;
    case 'cm':
      return v / 2.54;
    case 'm':
      return v * 39.37007874;
    default:
      return v;
  }
}

export function toFeet(value: unknown, unit: EstimationUnit): number {
  const v = nonNeg(value);
  switch (unit) {
    case 'inch':
      return v / 12;
    case 'ft':
      return v;
    case 'cm':
      return v / 30.48;
    case 'm':
      return v * 3.280839895;
    default:
      return v / 12;
  }
}

export function toMeters(value: unknown, unit: EstimationUnit): number {
  const v = nonNeg(value);
  switch (unit) {
    case 'inch':
      return v * 0.0254;
    case 'ft':
      return v * 0.3048;
    case 'cm':
      return v / 100;
    case 'm':
      return v;
    default:
      return v * 0.0254;
  }
}

export function convertLength(value: unknown, fromUnit: EstimationUnit, toUnit: EstimationUnit): number {
  if (fromUnit === toUnit) return nonNeg(value);
  const inches = toInches(value, fromUnit);
  switch (toUnit) {
    case 'inch':
      return inches;
    case 'ft':
      return inches / 12;
    case 'cm':
      return inches * 2.54;
    case 'm':
      return inches * 0.0254;
    default:
      return inches;
  }
}

export function formatConversionPreview(value: unknown, unit: EstimationUnit): string {
  const v = nonNeg(value);
  if (v <= 0) return '0';
  const inches = toInches(v, unit);
  const feet = toFeet(v, unit);
  const meters = toMeters(v, unit);
  return `${inches.toFixed(2)} in • ${feet.toFixed(2)} ft • ${meters.toFixed(3)} m`;
}

export function roundUpQuarterMtr(val: number): number {
  if (!Number.isFinite(val) || val <= 0) return 0;
  return Math.ceil((val - 1e-9) * 4) / 4;
}

export function calculateCurtainRow(
  row: CurtainRowInput,
  settings?: Partial<CurtainSettings>
): CurtainRowComputed {
  const pannoWidth = nonNeg(row.pannoWidth) || 48;
  const readyWidthPerPana = nonNeg(row.readyWidthPerPana) || 20;
  const applyMargin = settings?.applyMarginInBackend ?? true;
  const heightMargin = applyMargin
    ? nonNeg(settings?.defaultHeightMargin ?? row.heightMargin ?? 18)
    : 0;
  const ratePerMeter = nonNeg(settings?.defaultRatePerMeter ?? row.ratePerMeter);
  const stitchingPerPart = nonNeg(settings?.defaultStitchingPerPart ?? row.stitchingPerPart);

  const heightInches = toInches(row.height, row.heightUnit || 'inch');
  const widthInches = toInches(row.width, row.widthUnit || 'inch');

  const autoPana =
    widthInches > 0 && readyWidthPerPana > 0
      ? Math.ceil(widthInches / readyWidthPerPana - 1e-9)
      : 0;

  let numberOfPana = 0;
  if (row.panna !== undefined && row.panna !== '') {
    numberOfPana = Math.max(0, Math.round(nonNeg(row.panna)));
  } else if (row.isManualPana && row.manualPana !== undefined && row.manualPana !== '') {
    numberOfPana = Math.max(0, Math.round(nonNeg(row.manualPana)));
  } else if ((row as any).numberOfPana !== undefined && (row as any).numberOfPana !== null) {
    numberOfPana = Math.max(0, Math.round(nonNeg((row as any).numberOfPana)));
  } else {
    numberOfPana = autoPana;
  }

  const effectiveHeightInches = heightInches > 0 ? heightInches + heightMargin : 0;
  const cutHeightMeters = effectiveHeightInches * 0.0254;
  const rawTotalMeters = cutHeightMeters * numberOfPana;
  const totalMeters = roundUpQuarterMtr(rawTotalMeters);

  const rawFabricAmount = totalMeters * ratePerMeter;
  const rawStitchingAmount = numberOfPana * stitchingPerPart;

  return {
    ...row,
    panna: numberOfPana,
    pannoWidth,
    readyWidthPerPana,
    heightMargin,
    ratePerMeter,
    stitchingPerPart,
    heightInches,
    effectiveHeightInches,
    widthInches,
    autoPana,
    numberOfPana,
    metersPerPanna: cutHeightMeters,
    cutHeightMeters,
    rawTotalMeters,
    totalMeters,
    fabricAmount: roundCurrency(rawFabricAmount),
    stitchingAmount: roundCurrency(rawStitchingAmount),
    totalAmount: roundCurrency(rawFabricAmount + rawStitchingAmount),
  };
}

export function calculateCurtainSummary(
  rows: CurtainRowComputed[],
  settings?: Partial<CurtainSettings>,
  extras?: Partial<CurtainSectionExtras>
): CurtainSectionSummary {
  const totalPanna = rows.reduce((s, r) => s + (r.numberOfPana || 0), 0);
  const totalMeters = roundCurrency(rows.reduce((s, r) => s + (r.totalMeters || 0), 0));

  const fabricRate = nonNeg(settings?.defaultRatePerMeter);
  const stitchingRate = nonNeg(settings?.defaultStitchingPerPart);
  const trackFeet = nonNeg(extras?.trackFeet);
  const trackRatePerFt = nonNeg(extras?.trackRatePerFt ?? settings?.defaultTrackRatePerFt);
  const installationCharge = roundCurrency(nonNeg(extras?.installationCharge));
  const extraWorkCharge = roundCurrency(nonNeg(extras?.extraWorkCharge));
  const transportCharge = roundCurrency(nonNeg(extras?.transportCharge));

  const fabricCost = roundCurrency(totalMeters * fabricRate);
  const stitchingCost = roundCurrency(totalPanna * stitchingRate);
  const trackCost = roundCurrency(trackFeet * trackRatePerFt);

  const grandSectionTotal =
    rows.length > 0
      ? roundCurrency(
          fabricCost +
            stitchingCost +
            trackCost +
            installationCharge +
            extraWorkCharge +
            transportCharge
        )
      : 0;

  return {
    totalPanna,
    totalMeters,
    fabricCost,
    stitchingCost,
    trackFeet,
    trackRatePerFt,
    trackCost,
    installationCharge,
    extraWorkCharge,
    transportCharge,
    grandSectionTotal,
  };
}

export function calculateBlindsRow(row: BlindsRowInput): BlindsRowComputed {
  const minBillableSqFt = nonNeg(row.minBillableSqFt);
  const ratePerSqFt = nonNeg(row.ratePerSqFt);

  const heightFeet = toFeet(row.height, row.heightUnit || 'ft');
  const widthFeet = toFeet(row.width, row.widthUnit || 'ft');

  const actualSqFt = heightFeet * widthFeet;
  const billableSqFt = actualSqFt > 0 ? Math.max(actualSqFt, minBillableSqFt) : 0;
  const totalAmount = roundCurrency(billableSqFt * ratePerSqFt);

  return {
    ...row,
    minBillableSqFt,
    heightFeet,
    widthFeet,
    actualSqFt,
    billableSqFt,
    totalAmount,
  };
}

export function calculateMattressRow(row: MattressRowInput): MattressRowComputed {
  const ratePerSqFt = nonNeg(row.ratePerSqFt);

  const heightFeet = toFeet(row.height, row.heightUnit || 'ft');
  const widthFeet = toFeet(row.width, row.widthUnit || 'ft');
  const dipInches = toInches(row.dip, row.dipUnit || 'inch');

  const totalSqFt = heightFeet * widthFeet;
  const totalAmount = roundCurrency(totalSqFt * ratePerSqFt);

  return {
    ...row,
    heightFeet,
    widthFeet,
    dipInches,
    totalSqFt,
    totalAmount,
  };
}
