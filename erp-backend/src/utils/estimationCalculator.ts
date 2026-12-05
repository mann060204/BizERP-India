export type EstimationUnit = 'inch' | 'ft' | 'cm' | 'm';

export interface CurtainRowInput {
  id?: string;
  areaName: string;
  height: number;
  heightUnit: EstimationUnit;
  width: number;
  widthUnit: EstimationUnit;
  pannoWidth: number;
  readyWidthPerPana: number;
  isManualPana?: boolean;
  manualPana?: number;
  heightMargin: number;
  ratePerMeter: number;
  stitchingPerPart: number;
}

export interface CurtainRowComputed extends CurtainRowInput {
  heightInches: number;
  widthInches: number;
  autoPana: number;
  numberOfPana: number;
  cutHeightMeters: number;
  totalMeters: number;
  fabricAmount: number;
  stitchingAmount: number;
  totalAmount: number;
}

export interface BlindsRowInput {
  id?: string;
  areaName: string;
  height: number;
  heightUnit: EstimationUnit;
  width: number;
  widthUnit: EstimationUnit;
  minBillableSqFt: number;
  ratePerSqFt: number;
}

export interface BlindsRowComputed extends BlindsRowInput {
  heightFeet: number;
  widthFeet: number;
  actualSqFt: number;
  billableSqFt: number;
  totalAmount: number;
}

export interface MattressRowInput {
  id?: string;
  bedSize: string;
  height: number;
  heightUnit: EstimationUnit;
  width: number;
  widthUnit: EstimationUnit;
  dip: number;
  dipUnit: EstimationUnit;
  ratePerSqFt: number;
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

export function toInches(value: number, unit: EstimationUnit): number {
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

export function toFeet(value: number, unit: EstimationUnit): number {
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

export function toMeters(value: number, unit: EstimationUnit): number {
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

export function calculateCurtainRow(row: CurtainRowInput): CurtainRowComputed {
  const height = nonNeg(row.height);
  const width = nonNeg(row.width);
  const pannoWidth = nonNeg(row.pannoWidth) || 48;
  const readyWidthPerPana = nonNeg(row.readyWidthPerPana) || 20;
  const heightMargin = nonNeg(row.heightMargin);
  const ratePerMeter = nonNeg(row.ratePerMeter);
  const stitchingPerPart = nonNeg(row.stitchingPerPart);

  const heightInches = toInches(height, row.heightUnit || 'inch');
  const widthInches = toInches(width, row.widthUnit || 'inch');

  const autoPana =
    widthInches > 0 && readyWidthPerPana > 0
      ? Math.ceil(widthInches / readyWidthPerPana - 1e-9)
      : 0;

  const numberOfPana =
    row.isManualPana && row.manualPana !== undefined && row.manualPana !== null
      ? Math.max(0, Math.round(nonNeg(row.manualPana)))
      : autoPana;

  const cutHeightMeters =
    heightInches > 0 ? (heightInches + heightMargin) * 0.0254 : 0;

  const totalMeters = cutHeightMeters * numberOfPana;
  const rawFabricAmount = totalMeters * ratePerMeter;
  const rawStitchingAmount = numberOfPana * stitchingPerPart;

  return {
    ...row,
    height,
    width,
    pannoWidth,
    readyWidthPerPana,
    heightMargin,
    ratePerMeter,
    stitchingPerPart,
    heightInches,
    widthInches,
    autoPana,
    numberOfPana,
    cutHeightMeters,
    totalMeters,
    fabricAmount: roundCurrency(rawFabricAmount),
    stitchingAmount: roundCurrency(rawStitchingAmount),
    totalAmount: roundCurrency(rawFabricAmount + rawStitchingAmount),
  };
}

export function calculateBlindsRow(row: BlindsRowInput): BlindsRowComputed {
  const height = nonNeg(row.height);
  const width = nonNeg(row.width);
  const minBillableSqFt = nonNeg(row.minBillableSqFt);
  const ratePerSqFt = nonNeg(row.ratePerSqFt);

  const heightFeet = toFeet(height, row.heightUnit || 'ft');
  const widthFeet = toFeet(width, row.widthUnit || 'ft');

  const actualSqFt = heightFeet * widthFeet;
  const billableSqFt = actualSqFt > 0 ? Math.max(actualSqFt, minBillableSqFt) : 0;
  const totalAmount = roundCurrency(billableSqFt * ratePerSqFt);

  return {
    ...row,
    height,
    width,
    minBillableSqFt,
    ratePerSqFt,
    heightFeet,
    widthFeet,
    actualSqFt,
    billableSqFt,
    totalAmount,
  };
}

export function calculateMattressRow(row: MattressRowInput): MattressRowComputed {
  const height = nonNeg(row.height);
  const width = nonNeg(row.width);
  const dip = nonNeg(row.dip);
  const ratePerSqFt = nonNeg(row.ratePerSqFt);

  const heightFeet = toFeet(height, row.heightUnit || 'ft');
  const widthFeet = toFeet(width, row.widthUnit || 'ft');
  const dipInches = toInches(dip, row.dipUnit || 'inch');

  const totalSqFt = heightFeet * widthFeet;
  const totalAmount = roundCurrency(totalSqFt * ratePerSqFt);

  return {
    ...row,
    height,
    width,
    dip,
    ratePerSqFt,
    heightFeet,
    widthFeet,
    dipInches,
    totalSqFt,
    totalAmount,
  };
}
