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

export type CurtainPannaMode = 'auto' | 'manual';

export interface AsterCatalogItem {
  id: string;
  name: string;
  rate: number;
}

export const DEFAULT_ASTER_CATALOG: AsterCatalogItem[] = [
  { id: 'ac_cotton', name: 'Aster - Pure Cotton Lining', rate: 110 },
  { id: 'ac_satin', name: 'Aster - Heavy Satin Lining', rate: 135 },
  { id: 'ac_blackout', name: 'Aster - 3-Pass Blackout Lining', rate: 180 },
  { id: 'ac_poly', name: 'Aster - Standard Poly Lining', rate: 85 },
];

export interface CurtainSettings {
  editableMargin: boolean;
  pannaMode: CurtainPannaMode;
  autoTrackFt: boolean;
  minTrackFt: number;
  autoInstallWindows: boolean;
  applyMarginInBackend: boolean;
  defaultUnit: EstimationUnit;
  defaultPannoWidth: number;
  defaultReadyWidthPerPana: number;
  defaultHeightMargin: number;
  defaultRatePerMeter: number;
  defaultAsterRatePerMeter?: number;
  asterCatalog?: AsterCatalogItem[];
  defaultStitchingPerPart: number;
  defaultTrackRatePerFt: number;
  defaultInstallationCharge: number;
}

export interface CurtainSectionExtras {
  trackFeet: number | string;
  trackRatePerFt: number | string;
  installationWindows: number | string;
  installationRatePerWindow: number | string;
  installationCharge: number | string;
  extraWorkCharge: number | string;
  transportCharge: number | string;
}

export interface CurtainSectionSummary {
  totalPanna: number;
  totalMeters: number;
  totalAsterMeters: number;
  fabricCost: number;
  asterCost: number;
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
  id: string;
  areaName: string;
  clothInfo?: string;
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
  asterEnabled?: boolean;
  asterProduct?: string;
  asterSrNo?: string;
  asterRatePerMeter?: number | string;
  isLocked?: boolean;
}

export interface CurtainRowComputed extends CurtainRowInput {
  clothInfo: string;
  panna: number | string;
  pannoWidth: number;
  readyWidthPerPana: number;
  heightMargin: number;
  ratePerMeter: number | string;
  stitchingPerPart: number;
  asterEnabled: boolean;
  asterProduct: string;
  asterSrNo: string;
  asterRatePerMeter: number | string;
  asterMeters: number;
  asterAmount: number;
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

export type BlindType = 'roller' | 'zebra' | 'digital' | 'chip';

export const BLIND_TYPE_OPTIONS: { value: BlindType; label: string; short: string }[] = [
  { value: 'roller', label: 'Roller Blinds (Sq.Ft)', short: 'Roller' },
  { value: 'zebra', label: 'Zebra Blind (Sq.Ft)', short: 'Zebra' },
  { value: 'digital', label: 'Digital Blind (Sq.Ft)', short: 'Digital' },
  { value: 'chip', label: 'Chip / Chick Blind (Sq.Ft)', short: 'Chip / Chick' },
];

export interface RomanBlindsSettings {
  editableMargin: boolean;
  defaultUnit: EstimationUnit;
  romanAutoPanna: boolean;
  romanMarginInches: number;
  defaultMinBillableSqFt: number;
  romanMakingRate: number;
  defaultClothRatePerMeter: number;
  defaultInstallCharge: number;
}

export interface RomanBlindsSectionExtras {
  installationCharge: number | string;
  extraWorkCharge: number | string;
}

export interface RomanBlindsSectionSummary {
  totalPanna: number;
  totalMeters: number;
  clothAmount: number;
  totalBillableSqFt: number;
  romanMakingRate: number;
  makingAmount: number;
  installationCharge: number;
  extraWorkCharge: number;
  grandSectionTotal: number;
}

export interface RomanBlindsRowInput {
  id: string;
  areaName: string;
  clothInfo?: string;
  height: number | string;
  heightUnit: EstimationUnit;
  width: number | string;
  widthUnit: EstimationUnit;
  manualPanna?: number | string;
  minBillableSqFt?: number;
  ratePerMeter: number | string;
  isLocked?: boolean;
}

export interface RomanBlindsRowComputed extends RomanBlindsRowInput {
  clothInfo: string;
  heightInches: number;
  widthInches: number;
  heightFeet: number;
  widthFeet: number;
  actualSqFt: number;
  minBillableSqFt: number;
  billableSqFt: number;
  pannaCount: number;
  rawTotalMeters: number;
  totalMeters: number;
  totalAmount: number;
}

export interface BlindsSettings {
  editableMargin: boolean;
  defaultUnit: EstimationUnit;
  defaultMinBillableSqFt: number;
  defaultRatePerSqFt: number;
  defaultBlindsInstallCharge: number;
}

export interface BlindsSectionExtras {
  installationCharge: number | string;
  extraWorkCharge: number | string;
}

export interface BlindsSectionSummary {
  totalBillableSqFt: number;
  blindsSubtotal: number;
  installationCharge: number;
  extraWorkCharge: number;
  grandSectionTotal: number;
}

export interface BlindsRowInput {
  id: string;
  areaName: string;
  blindType?: BlindType | 'roman';
  clothInfo?: string;
  height: number | string;
  heightUnit: EstimationUnit;
  width: number | string;
  widthUnit: EstimationUnit;
  minBillableSqFt?: number;
  ratePerSqFt: number | string;
  isLocked?: boolean;
}

export interface BlindsRowComputed extends BlindsRowInput {
  blindType: BlindType;
  clothInfo: string;
  heightInches: number;
  widthInches: number;
  heightFeet: number;
  widthFeet: number;
  actualSqFt: number;
  minBillableSqFt: number;
  billableSqFt: number;
  totalAmount: number;
}

export interface MattressModelConfig {
  id: string;
  name: string;
  depth: number;
  rate: number;
  warranty: string;
}

export const MATTRESS_SHEET_SLABS = [36, 48, 60, 72, 78, 84, 90, 96];

export const DEFAULT_MATTRESS_MODELS: MattressModelConfig[] = [
  { id: 'm4_32d', name: '4" — 95mm 32D Foam', depth: 4, rate: 165, warranty: '5 Years' },
  { id: 'm4_40d', name: '4" — 95mm 40D Foam', depth: 4, rate: 195, warranty: '7 Years' },
  { id: 'm6_32d_soft', name: '6" — 95mm 32D Foam + 42mm Soft Foam', depth: 6, rate: 245, warranty: '7 Years' },
  { id: 'm6_40d_mem', name: '6" — 95mm 40D Foam + 42mm Memory Foam', depth: 6, rate: 310, warranty: '10 Years' },
  { id: 'm8_ortho_mem', name: '8" — 40D Ortho + 50mm Memory Foam', depth: 8, rate: 385, warranty: '12 Years' },
];

export interface MattressSettings {
  editableMargin: boolean;
  defaultUnit: EstimationUnit;
  defaultDipUnit: EstimationUnit;
  defaultDip: number;
  defaultRatePerSqFt: number;
  defaultTransportCharge: number;
  models: MattressModelConfig[];
}

export interface MattressSectionExtras {
  transportCharge: number | string;
  extraWorkCharge: number | string;
}

export interface MattressSectionSummary {
  totalBillableSqFt: number;
  mattressSubtotal: number;
  transportCharge: number;
  extraWorkCharge: number;
  grandSectionTotal: number;
}

export interface MattressRowInput {
  id: string;
  bedSize: string;
  modelId?: string;
  modelName?: string;
  warranty?: string;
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
  heightInches: number;
  widthInches: number;
  slabHeightInches: number;
  slabWidthInches: number;
  heightFeet: number;
  widthFeet: number;
  dipInches: number;
  actualSqFt: number;
  billableSqFt: number;
  isSnapped: boolean;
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

export function formatPannaSplit(pannaCount: number): string {
  if (pannaCount <= 0) return '0';
  if (pannaCount === 1) return '1 Panna';
  const half = pannaCount / 2;
  return `${half} + ${half}`;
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
  const ratePerMeter =
    row.ratePerMeter !== undefined
      ? nonNeg(row.ratePerMeter)
      : nonNeg(settings?.defaultRatePerMeter);
  const stitchingPerPart = nonNeg(settings?.defaultStitchingPerPart ?? row.stitchingPerPart);

  const heightInches = toInches(row.height, row.heightUnit || 'inch');
  const widthInches = toInches(row.width, row.widthUnit || 'inch');

  const autoPana = calculateAutoPanna(widthInches);
  const pannaMode: CurtainPannaMode =
    settings?.pannaMode ?? (row.isManualPana ? 'manual' : 'auto');

  let numberOfPana = 0;
  if (pannaMode === 'auto') {
    numberOfPana = autoPana;
  } else if (row.panna !== undefined && row.panna !== '') {
    numberOfPana = nonNeg(row.panna);
  } else if (row.manualPana !== undefined && row.manualPana !== '') {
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

  const asterEnabled = Boolean(row.asterEnabled);
  const asterRate =
    row.asterRatePerMeter !== undefined && row.asterRatePerMeter !== ''
      ? nonNeg(row.asterRatePerMeter)
      : nonNeg(settings?.defaultAsterRatePerMeter ?? 110);
  const asterMeters = asterEnabled ? totalMeters : 0;
  const asterAmount = asterEnabled ? roundCurrency(asterMeters * asterRate) : 0;

  return {
    ...row,
    clothInfo: row.clothInfo ?? '',
    panna: pannaMode === 'manual' && row.panna === '' ? '' : numberOfPana,
    pannoWidth,
    readyWidthPerPana,
    heightMargin,
    ratePerMeter: row.ratePerMeter === '' ? '' : ratePerMeter,
    stitchingPerPart,
    asterEnabled,
    asterProduct: row.asterProduct ?? 'Aster - Pure Cotton Lining',
    asterSrNo: row.asterSrNo ?? '',
    asterRatePerMeter: row.asterRatePerMeter === '' ? '' : asterRate,
    asterMeters,
    asterAmount,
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
    totalAmount: roundCurrency(rawFabricAmount + rawStitchingAmount + asterAmount),
  };
}

export function calculateCurtainSummary(
  rows: CurtainRowComputed[],
  settings?: Partial<CurtainSettings>,
  extras?: Partial<CurtainSectionExtras>
): CurtainSectionSummary {
  const totalPanna = roundCurrency(rows.reduce((s, r) => s + (r.numberOfPana || 0), 0));
  const totalMeters = roundCurrency(rows.reduce((s, r) => s + (r.totalMeters || 0), 0));
  const totalAsterMeters = roundCurrency(rows.reduce((s, r) => s + (r.asterMeters || 0), 0));
  const fabricCost = roundCurrency(rows.reduce((s, r) => s + (r.fabricAmount || 0), 0));
  const asterCost = roundCurrency(rows.reduce((s, r) => s + (r.asterAmount || 0), 0));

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
            asterCost +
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
    totalAsterMeters,
    fabricCost,
    asterCost,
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

export function calculateRomanPanna(widthInches: number): number {
  if (!Number.isFinite(widthInches) || widthInches <= 0) return 0;
  if (widthInches <= 42) return 1;
  if (widthInches <= 85) return 2;
  if (widthInches <= 127) return 3;
  return Math.ceil(widthInches / 42.5 - 1e-9);
}

export function calculateRomanBlindsRow(
  row: RomanBlindsRowInput,
  settings?: Partial<RomanBlindsSettings>
): RomanBlindsRowComputed {
  const minBillableSqFt = nonNeg(
    settings?.defaultMinBillableSqFt ?? row.minBillableSqFt ?? 12
  );
  const rate = nonNeg(row.ratePerMeter);

  const heightInches = toInches(row.height, row.heightUnit || 'inch');
  const widthInches = toInches(row.width, row.widthUnit || 'inch');
  const heightFeet = heightInches / 12;
  const widthFeet = widthInches / 12;

  const actualSqFt =
    heightInches > 0 && widthInches > 0 ? (heightInches * widthInches) / 144 : 0;
  const billableSqFt = actualSqFt > 0 ? Math.max(actualSqFt, minBillableSqFt) : 0;

  const romanAutoPanna = settings?.romanAutoPanna ?? true;
  const pannaCount = romanAutoPanna
    ? calculateRomanPanna(widthInches)
    : nonNeg(row.manualPanna);

  const romanMargin = nonNeg(settings?.romanMarginInches ?? 12);
  const effectiveHeightInches = heightInches > 0 ? heightInches + romanMargin : 0;
  const singlePannaMeters = effectiveHeightInches * 0.0254;
  const rawTotalMeters = singlePannaMeters * pannaCount;
  const totalMeters = roundUpQuarterMtr(rawTotalMeters);
  const totalAmount = roundCurrency(totalMeters * rate);

  return {
    ...row,
    clothInfo: row.clothInfo ?? '',
    heightInches,
    widthInches,
    heightFeet,
    widthFeet,
    actualSqFt,
    minBillableSqFt,
    billableSqFt,
    pannaCount,
    rawTotalMeters,
    totalMeters,
    totalAmount,
  };
}

export function calculateRomanBlindsSummary(
  rows: RomanBlindsRowComputed[],
  settings?: Partial<RomanBlindsSettings>,
  extras?: Partial<RomanBlindsSectionExtras>
): RomanBlindsSectionSummary {
  const totalPanna = roundCurrency(rows.reduce((s, r) => s + (r.pannaCount || 0), 0));
  const totalMeters = roundCurrency(rows.reduce((s, r) => s + (r.totalMeters || 0), 0));
  const clothAmount = roundCurrency(rows.reduce((s, r) => s + (r.totalAmount || 0), 0));
  const totalBillableSqFt = roundCurrency(rows.reduce((s, r) => s + (r.billableSqFt || 0), 0));

  const romanMakingRate = nonNeg(settings?.romanMakingRate ?? 120);
  const makingAmount = roundCurrency(totalBillableSqFt * romanMakingRate);
  const installationCharge = roundCurrency(nonNeg(extras?.installationCharge));
  const extraWorkCharge = roundCurrency(nonNeg(extras?.extraWorkCharge));
  const grandSectionTotal =
    rows.length > 0
      ? roundCurrency(clothAmount + makingAmount + installationCharge + extraWorkCharge)
      : 0;

  return {
    totalPanna,
    totalMeters,
    clothAmount,
    totalBillableSqFt,
    romanMakingRate,
    makingAmount,
    installationCharge,
    extraWorkCharge,
    grandSectionTotal,
  };
}

export function calculateBlindsRow(
  row: BlindsRowInput,
  settings?: Partial<BlindsSettings>
): BlindsRowComputed {
  const rawType = row.blindType;
  const blindType: BlindType =
    rawType && rawType !== 'roman' ? rawType : 'roller';
  const minBillableSqFt = nonNeg(
    settings?.defaultMinBillableSqFt ?? row.minBillableSqFt ?? 12
  );
  const rate = nonNeg(row.ratePerSqFt);

  const heightInches = toInches(row.height, row.heightUnit || 'inch');
  const widthInches = toInches(row.width, row.widthUnit || 'inch');
  const heightFeet = heightInches / 12;
  const widthFeet = widthInches / 12;

  const actualSqFt =
    heightInches > 0 && widthInches > 0 ? (heightInches * widthInches) / 144 : 0;
  const billableSqFt = actualSqFt > 0 ? Math.max(actualSqFt, minBillableSqFt) : 0;
  const totalAmount = roundCurrency(billableSqFt * rate);

  return {
    ...row,
    blindType,
    clothInfo: row.clothInfo ?? '',
    heightInches,
    widthInches,
    heightFeet,
    widthFeet,
    actualSqFt,
    minBillableSqFt,
    billableSqFt,
    totalAmount,
  };
}

export function calculateBlindsSummary(
  rows: BlindsRowComputed[],
  extras?: Partial<BlindsSectionExtras>
): BlindsSectionSummary {
  const totalBillableSqFt = roundCurrency(rows.reduce((s, r) => s + (r.billableSqFt || 0), 0));
  const blindsSubtotal = roundCurrency(rows.reduce((s, r) => s + (r.totalAmount || 0), 0));

  const installationCharge = roundCurrency(nonNeg(extras?.installationCharge));
  const extraWorkCharge = roundCurrency(nonNeg(extras?.extraWorkCharge));
  const grandSectionTotal =
    rows.length > 0
      ? roundCurrency(blindsSubtotal + installationCharge + extraWorkCharge)
      : 0;

  return {
    totalBillableSqFt,
    blindsSubtotal,
    installationCharge,
    extraWorkCharge,
    grandSectionTotal,
  };
}

export function snapToMattressSheetSlab(inches: number): number {
  if (inches <= 0) return 0;
  const slab = MATTRESS_SHEET_SLABS.find((s) => inches <= s);
  return slab || Math.ceil(inches / 6) * 6;
}

export function calculateMattressRow(row: MattressRowInput): MattressRowComputed {
  const ratePerSqFt = nonNeg(row.ratePerSqFt);

  const heightInches = toInches(row.height, row.heightUnit || 'inch');
  const widthInches = toInches(row.width, row.widthUnit || 'inch');
  const slabHeightInches = snapToMattressSheetSlab(heightInches);
  const slabWidthInches = snapToMattressSheetSlab(widthInches);

  const heightFeet = heightInches / 12;
  const widthFeet = widthInches / 12;
  const dipInches = toInches(row.dip, row.dipUnit || 'inch');

  const actualSqFt =
    heightInches > 0 && widthInches > 0 ? (heightInches * widthInches) / 144 : 0;
  const billableSqFt =
    slabHeightInches > 0 && slabWidthInches > 0 ? (slabHeightInches * slabWidthInches) / 144 : 0;
  const isSnapped =
    Math.abs(slabHeightInches - heightInches) > 0.01 ||
    Math.abs(slabWidthInches - widthInches) > 0.01;

  const totalSqFt = billableSqFt;
  const totalAmount = roundCurrency(billableSqFt * ratePerSqFt);

  return {
    ...row,
    heightInches,
    widthInches,
    slabHeightInches,
    slabWidthInches,
    heightFeet,
    widthFeet,
    dipInches,
    actualSqFt,
    billableSqFt,
    isSnapped,
    totalSqFt,
    totalAmount,
  };
}

export function calculateMattressSummary(
  rows: MattressRowComputed[],
  extras?: Partial<MattressSectionExtras>
): MattressSectionSummary {
  const totalBillableSqFt = roundCurrency(
    rows.reduce((s, r) => s + (r.billableSqFt || r.totalSqFt || 0), 0)
  );
  const mattressSubtotal = roundCurrency(rows.reduce((s, r) => s + (r.totalAmount || 0), 0));

  const transportCharge = roundCurrency(nonNeg(extras?.transportCharge));
  const extraWorkCharge = roundCurrency(nonNeg(extras?.extraWorkCharge));
  const grandSectionTotal =
    rows.length > 0
      ? roundCurrency(mattressSubtotal + transportCharge + extraWorkCharge)
      : 0;

  return {
    totalBillableSqFt,
    mattressSubtotal,
    transportCharge,
    extraWorkCharge,
    grandSectionTotal,
  };
}

// ── Mosquito Net Calculator ────────────────────────────────────────────────

export interface MosquitoRollOption {
  width: number;
  enabled: boolean;
}

export interface MosquitoCatalogEntry {
  id: string;
  brand: string;
  colour: string;
  rate: number;
  rolls: MosquitoRollOption[];
}

export const DEFAULT_MOSQUITO_CATALOG: MosquitoCatalogEntry[] = [
  {
    id: 'sg_black',
    brand: 'Saint-Gobain (Sengobin)',
    colour: 'Black',
    rate: 55,
    rolls: [
      { width: 36, enabled: true },
      { width: 48, enabled: true },
      { width: 60, enabled: true },
      { width: 75, enabled: true },
    ],
  },
  {
    id: 'sg_cream',
    brand: 'Saint-Gobain (Sengobin)',
    colour: 'Cream',
    rate: 55,
    rolls: [
      { width: 36, enabled: true },
      { width: 48, enabled: true },
      { width: 60, enabled: true },
      { width: 75, enabled: false },
    ],
  },
  {
    id: 'tf_grey',
    brand: 'Tuflex',
    colour: 'Grey',
    rate: 50,
    rolls: [
      { width: 36, enabled: true },
      { width: 48, enabled: true },
      { width: 60, enabled: true },
      { width: 75, enabled: true },
    ],
  },
  {
    id: 'tf_white',
    brand: 'Tuflex',
    colour: 'White',
    rate: 50,
    rolls: [
      { width: 36, enabled: true },
      { width: 48, enabled: true },
      { width: 60, enabled: true },
      { width: 75, enabled: false },
    ],
  },
  {
    id: 'tf_black',
    brand: 'Tuflex',
    colour: 'Black',
    rate: 50,
    rolls: [
      { width: 36, enabled: true },
      { width: 48, enabled: true },
      { width: 60, enabled: true },
      { width: 75, enabled: true },
    ],
  },
  {
    id: 'tf_cream',
    brand: 'Tuflex',
    colour: 'Cream',
    rate: 50,
    rolls: [
      { width: 36, enabled: true },
      { width: 48, enabled: true },
      { width: 60, enabled: true },
      { width: 75, enabled: false },
    ],
  },
];

export interface MosquitoSettings {
  defaultUnit: EstimationUnit;
  sideMargin: number;
  defaultRatePerSqFt: number;
  velcroMarginInches: number;
  velcroRatePerMeter: number;
  stitchingRatePerSqFt: number;
  defaultLaborCharge: number;
  catalog: MosquitoCatalogEntry[];
}

export interface MosquitoSectionExtras {
  velcroRatePerMeter?: number | string;
  stitchingRatePerSqFt?: number | string;
  laborCharge: number | string;
}

export interface MosquitoSectionSummary {
  totalBillableSqFt: number;
  mosquitoSubtotal: number;
  totalVelcroMeters: number;
  velcroRatePerMeter: number;
  velcroAmount: number;
  stitchingRatePerSqFt: number;
  stitchingAmount: number;
  laborCharge: number;
  grandSectionTotal: number;
}

export interface MosquitoRowInput {
  id: string;
  windowName: string;
  catalogId?: string;
  brandColour?: string;
  height: number | string;
  heightUnit: EstimationUnit;
  width: number | string;
  widthUnit: EstimationUnit;
  ratePerSqFt: number | string;
  isLocked?: boolean;
}

export interface MosquitoRowComputed extends MosquitoRowInput {
  brandColour: string;
  heightInches: number;
  widthInches: number;
  effHeight: number;
  effWidth: number;
  calcHeight: number;
  calcWidth: number;
  matchedRollWidth: number;
  tickedRollsList: number[];
  rawSqFt: number;
  billableSqFt: number;
  velcroMeters: number;
  totalAmount: number;
}

export function calculateMosquitoRow(
  row: MosquitoRowInput,
  settings?: Partial<MosquitoSettings>
): MosquitoRowComputed {
  const heightInches = toInches(row.height, row.heightUnit || 'inch');
  const widthInches = toInches(row.width, row.widthUnit || 'inch');
  const ratePerSqFt = nonNeg(row.ratePerSqFt);

  const sideMargin = nonNeg(settings?.sideMargin ?? 1);
  const axisMargin = sideMargin * 2;

  const effHeight = heightInches > 0 ? heightInches + axisMargin : 0;
  const effWidth = widthInches > 0 ? widthInches + axisMargin : 0;

  const catalog =
    settings?.catalog && settings.catalog.length > 0
      ? settings.catalog
      : DEFAULT_MOSQUITO_CATALOG;
  const cat = catalog.find((c) => c.id === row.catalogId) || catalog[0];

  let tickedRollsList = cat
    ? cat.rolls
        .filter((r) => r.enabled)
        .map((r) => Number(r.width))
        .filter((w) => Number.isFinite(w) && w > 0)
        .sort((a, b) => a - b)
    : [];
  if (tickedRollsList.length === 0) {
    tickedRollsList = [36, 48, 60];
  }

  let calcHeight = effHeight;
  let calcWidth = effWidth;
  let matchedRollWidth = tickedRollsList[0];

  if (effHeight > 0 && effWidth > 0) {
    const fitH = tickedRollsList.find((w) => effHeight <= w);
    const fitW = tickedRollsList.find((w) => effWidth <= w);

    if (fitH !== undefined && fitW !== undefined) {
      const wasteH = fitH - effHeight;
      const wasteW = fitW - effWidth;
      if (wasteH <= wasteW) {
        calcHeight = fitH;
        calcWidth = Math.ceil(effWidth - 1e-9);
        matchedRollWidth = fitH;
      } else {
        calcHeight = Math.ceil(effHeight - 1e-9);
        calcWidth = fitW;
        matchedRollWidth = fitW;
      }
    } else if (fitH !== undefined) {
      calcHeight = fitH;
      calcWidth = Math.ceil(effWidth - 1e-9);
      matchedRollWidth = fitH;
    } else if (fitW !== undefined) {
      calcHeight = Math.ceil(effHeight - 1e-9);
      calcWidth = fitW;
      matchedRollWidth = fitW;
    } else {
      const maxRoll = tickedRollsList[tickedRollsList.length - 1];
      matchedRollWidth = maxRoll;
      if (effHeight >= effWidth) {
        calcHeight = Math.ceil(effHeight - 1e-9);
        calcWidth = Math.max(maxRoll, Math.ceil(effWidth - 1e-9));
      } else {
        calcHeight = Math.max(maxRoll, Math.ceil(effHeight - 1e-9));
        calcWidth = Math.ceil(effWidth - 1e-9);
      }
    }
  }

  const rawSqFt = calcHeight > 0 && calcWidth > 0 ? (calcHeight * calcWidth) / 144 : 0;
  const billableSqFt = rawSqFt > 0 ? Math.ceil(rawSqFt - 1e-9) : 0;
  const totalAmount = roundCurrency(billableSqFt * ratePerSqFt);

  const velcroSafeMargin = nonNeg(settings?.velcroMarginInches ?? 6);
  const perimeterInches =
    heightInches > 0 && widthInches > 0
      ? 2 * (heightInches + widthInches) + velcroSafeMargin
      : 0;
  const velcroMeters = roundUpQuarterMtr(perimeterInches * 0.0254);

  const brandColour =
    row.brandColour || (cat ? `${cat.brand} — ${cat.colour}` : 'Custom Net');

  return {
    ...row,
    brandColour,
    heightInches,
    widthInches,
    effHeight,
    effWidth,
    calcHeight,
    calcWidth,
    matchedRollWidth,
    tickedRollsList,
    rawSqFt,
    billableSqFt,
    velcroMeters,
    totalAmount,
  };
}

export function calculateMosquitoSummary(
  rows: MosquitoRowComputed[],
  settings?: Partial<MosquitoSettings>,
  extras?: Partial<MosquitoSectionExtras>
): MosquitoSectionSummary {
  const totalBillableSqFt = roundCurrency(rows.reduce((s, r) => s + (r.billableSqFt || 0), 0));
  const mosquitoSubtotal = roundCurrency(rows.reduce((s, r) => s + (r.totalAmount || 0), 0));
  const totalVelcroMeters = roundCurrency(rows.reduce((s, r) => s + (r.velcroMeters || 0), 0));

  const velcroRatePerMeter = nonNeg(
    extras?.velcroRatePerMeter ?? settings?.velcroRatePerMeter ?? 25
  );
  const stitchingRatePerSqFt = nonNeg(
    extras?.stitchingRatePerSqFt ?? settings?.stitchingRatePerSqFt ?? 10
  );

  const velcroAmount = roundCurrency(totalVelcroMeters * velcroRatePerMeter);
  const stitchingAmount = roundCurrency(totalBillableSqFt * stitchingRatePerSqFt);
  const laborCharge = roundCurrency(nonNeg(extras?.laborCharge));

  const grandSectionTotal =
    rows.length > 0
      ? roundCurrency(mosquitoSubtotal + velcroAmount + stitchingAmount + laborCharge)
      : 0;

  return {
    totalBillableSqFt,
    mosquitoSubtotal,
    totalVelcroMeters,
    velcroRatePerMeter,
    velcroAmount,
    stitchingRatePerSqFt,
    stitchingAmount,
    laborCharge,
    grandSectionTotal,
  };
}
