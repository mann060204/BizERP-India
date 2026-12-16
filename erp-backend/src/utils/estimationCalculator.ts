export type EstimationUnit = 'inch' | 'ft' | 'cm' | 'm';

export type CurtainPannaMode = 'auto' | 'manual';

export interface CurtainSettingsInput {
  editableMargin?: boolean;
  pannaMode?: CurtainPannaMode;
  autoTrackFt?: boolean;
  minTrackFt?: number;
  autoInstallWindows?: boolean;
  applyMarginInBackend?: boolean;
  defaultUnit?: EstimationUnit;
  defaultPannoWidth?: number;
  defaultReadyWidthPerPana?: number;
  defaultHeightMargin?: number;
  defaultRatePerMeter?: number;
  defaultStitchingPerPart?: number;
  defaultTrackRatePerFt?: number;
  defaultInstallationCharge?: number;
}

export interface CurtainSectionExtras {
  trackFeet?: number;
  trackRatePerFt?: number;
  installationWindows?: number;
  installationRatePerWindow?: number;
  installationCharge?: number;
  extraWorkCharge?: number;
  transportCharge?: number;
}

export interface CurtainSectionSummary {
  totalPanna: number;
  totalMeters: number;
  fabricCost: number;
  stitchingCost: number;
  autoTrackFt: number;
  autoTrackParts: number[];
  trackFeet: number;
  trackRatePerFt: number;
  trackCost: number;
  autoInstallWindowsCount: number;
  installationWindows: number;
  installationRatePerWindow: number;
  installationCharge: number;
  extraWorkCharge: number;
  transportCharge: number;
  grandSectionTotal: number;
}

export interface CurtainRowInput {
  id?: string;
  areaName: string;
  clothInfo?: string;
  height: number;
  heightUnit: EstimationUnit;
  width: number;
  widthUnit: EstimationUnit;
  panna?: number;
  pannoWidth?: number;
  readyWidthPerPana?: number;
  isManualPana?: boolean;
  manualPana?: number;
  heightMargin?: number;
  ratePerMeter?: number;
  stitchingPerPart?: number;
}

export interface CurtainRowComputed extends CurtainRowInput {
  clothInfo: string;
  panna: number;
  pannoWidth: number;
  readyWidthPerPana: number;
  heightMargin: number;
  ratePerMeter: number;
  stitchingPerPart: number;
  heightInches: number;
  effectiveHeightInches: number;
  widthInches: number;
  autoPana: number;
  numberOfPana: number;
  metersPerPanna: number;
  cutHeightMeters: number;
  rawTotalMeters: number;
  totalMeters: number;
  rawTrackFt: number;
  roundedTrackFt: number;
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

export function roundUpQuarterMtr(val: number): number {
  if (!Number.isFinite(val) || val <= 0) return 0;
  return Math.ceil((val - 1e-9) * 4) / 4;
}

export function calculateAutoPanna(widthInches: number): number {
  if (!Number.isFinite(widthInches) || widthInches <= 0) return 0;
  if (widthInches <= 24) return 1;
  if (widthInches <= 42) return 2;
  if (widthInches <= 60) return 3;
  if (widthInches <= 80) return 4;
  if (widthInches <= 100) return 5;
  if (widthInches <= 120) return 6;
  return Math.ceil(widthInches / 20 - 1e-9);
}

export function calculateCurtainRow(
  row: CurtainRowInput,
  settings?: CurtainSettingsInput
): CurtainRowComputed {
  const height = nonNeg(row.height);
  const width = nonNeg(row.width);
  const pannoWidth = nonNeg(row.pannoWidth) || 48;
  const readyWidthPerPana = nonNeg(row.readyWidthPerPana) || 20;
  const applyMargin = settings?.applyMarginInBackend ?? true;
  const heightMargin = applyMargin
    ? nonNeg(settings?.defaultHeightMargin ?? row.heightMargin ?? 18)
    : 0;
  const ratePerMeter =
    row.ratePerMeter !== undefined && row.ratePerMeter !== null
      ? nonNeg(row.ratePerMeter)
      : nonNeg(settings?.defaultRatePerMeter);
  const stitchingPerPart = nonNeg(settings?.defaultStitchingPerPart ?? row.stitchingPerPart);

  const heightInches = toInches(height, row.heightUnit || 'inch');
  const widthInches = toInches(width, row.widthUnit || 'inch');

  const autoPana = calculateAutoPanna(widthInches);
  const pannaMode: CurtainPannaMode =
    settings?.pannaMode ?? (row.isManualPana ? 'manual' : 'auto');

  let numberOfPana = 0;
  if (pannaMode === 'auto') {
    numberOfPana = autoPana;
  } else if (row.panna !== undefined && row.panna !== null) {
    numberOfPana = nonNeg(row.panna);
  } else if (row.manualPana !== undefined && row.manualPana !== null) {
    numberOfPana = nonNeg(row.manualPana);
  } else if ((row as any).numberOfPana !== undefined && (row as any).numberOfPana !== null) {
    numberOfPana = nonNeg((row as any).numberOfPana);
  }

  const effectiveHeightInches = heightInches > 0 ? heightInches + heightMargin : 0;
  const cutHeightMeters = effectiveHeightInches * 0.0254;
  const rawTotalMeters = cutHeightMeters * numberOfPana;
  const totalMeters = roundUpQuarterMtr(rawTotalMeters);

  const minTrackFt = Math.max(1, nonNeg(settings?.minTrackFt ?? 4) || 4);
  const rawTrackFt = widthInches > 0 ? widthInches / 12 : 0;
  const roundedTrackFt =
    rawTrackFt > 0 ? Math.max(minTrackFt, Math.ceil(rawTrackFt - 1e-9)) : 0;

  const rawFabricAmount = totalMeters * ratePerMeter;
  const rawStitchingAmount = numberOfPana * stitchingPerPart;

  return {
    ...row,
    clothInfo: row.clothInfo ?? '',
    height,
    width,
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
    rawTrackFt,
    roundedTrackFt,
    fabricAmount: roundCurrency(rawFabricAmount),
    stitchingAmount: roundCurrency(rawStitchingAmount),
    totalAmount: roundCurrency(rawFabricAmount + rawStitchingAmount),
  };
}

export function calculateCurtainSummary(
  rows: CurtainRowComputed[],
  settings?: CurtainSettingsInput,
  extras?: CurtainSectionExtras
): CurtainSectionSummary {
  const totalPanna = roundCurrency(rows.reduce((s, r) => s + (r.numberOfPana || 0), 0));
  const totalMeters = roundCurrency(rows.reduce((s, r) => s + (r.totalMeters || 0), 0));
  const fabricCost = roundCurrency(rows.reduce((s, r) => s + (r.fabricAmount || 0), 0));

  const stitchingRate = nonNeg(settings?.defaultStitchingPerPart);
  const stitchingCost = roundCurrency(totalPanna * stitchingRate);

  const autoTrackParts = rows
    .filter((r) => (r.roundedTrackFt || 0) > 0)
    .map((r) => r.roundedTrackFt);
  const autoTrackFt = roundCurrency(
    rows.reduce((s, r) => s + (r.roundedTrackFt || 0), 0)
  );
  const useAutoTrack = settings?.autoTrackFt ?? true;
  const trackFeet = useAutoTrack ? autoTrackFt : nonNeg(extras?.trackFeet);

  const trackRatePerFt = nonNeg(extras?.trackRatePerFt ?? settings?.defaultTrackRatePerFt);
  const trackCost = roundCurrency(trackFeet * trackRatePerFt);

  const autoInstallWindowsCount = rows.filter(
    (r) => nonNeg(r.height) > 0 || nonNeg(r.width) > 0
  ).length;
  const isLegacyFlatInstall =
    extras?.installationWindows === undefined &&
    extras?.installationRatePerWindow === undefined &&
    extras?.installationCharge !== undefined;

  const useAutoInstall = settings?.autoInstallWindows ?? true;
  const installationWindows = isLegacyFlatInstall
    ? 1
    : useAutoInstall
      ? autoInstallWindowsCount
      : nonNeg(extras?.installationWindows);
  const installationRatePerWindow = isLegacyFlatInstall
    ? nonNeg(extras?.installationCharge)
    : nonNeg(extras?.installationRatePerWindow ?? settings?.defaultInstallationCharge);
  const installationCharge = roundCurrency(
    installationWindows * installationRatePerWindow
  );

  const extraWorkCharge = roundCurrency(nonNeg(extras?.extraWorkCharge));
  const transportCharge = roundCurrency(nonNeg(extras?.transportCharge));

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
    autoTrackFt,
    autoTrackParts,
    trackFeet,
    trackRatePerFt,
    trackCost,
    autoInstallWindowsCount,
    installationWindows,
    installationRatePerWindow,
    installationCharge,
    extraWorkCharge,
    transportCharge,
    grandSectionTotal,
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
