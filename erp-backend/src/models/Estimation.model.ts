import mongoose, { Document, Schema } from 'mongoose';
import { EstimationUnit, BlindType } from '../utils/estimationCalculator';

export interface IEstimationCurtainItem {
  id?: string;
  areaName: string;
  clothInfo?: string;
  height: number;
  heightUnit: EstimationUnit;
  width: number;
  widthUnit: EstimationUnit;
  pannoWidth: number;
  readyWidthPerPana: number;
  isManualPana: boolean;
  manualPana?: number;
  panna?: number;
  autoPana: number;
  numberOfPana: number;
  heightMargin: number;
  cutHeightMeters: number;
  rawTotalMeters?: number;
  totalMeters: number;
  roundedTrackFt?: number;
  ratePerMeter: number;
  stitchingPerPart: number;
  fabricAmount: number;
  stitchingAmount: number;
  totalAmount: number;
}

export interface IEstimationRomanBlindsItem {
  id?: string;
  areaName: string;
  clothInfo?: string;
  height: number;
  heightUnit: EstimationUnit;
  width: number;
  widthUnit: EstimationUnit;
  manualPanna?: number;
  pannaCount: number;
  rawTotalMeters: number;
  totalMeters: number;
  actualSqFt: number;
  billableSqFt: number;
  minBillableSqFt: number;
  ratePerMeter: number;
  totalAmount: number;
}

export interface IEstimationBlindsItem {
  id?: string;
  areaName: string;
  blindType?: BlindType | 'roman';
  clothInfo?: string;
  height: number;
  heightUnit: EstimationUnit;
  width: number;
  widthUnit: EstimationUnit;
  actualSqFt: number;
  billableSqFt: number;
  minBillableSqFt: number;
  ratePerSqFt: number;
  totalAmount: number;
}

export interface IEstimationMattressItem {
  id?: string;
  bedSize: string;
  modelId?: string;
  modelName?: string;
  warranty?: string;
  height: number;
  heightUnit: EstimationUnit;
  width: number;
  widthUnit: EstimationUnit;
  dip: number;
  dipUnit: EstimationUnit;
  heightInches?: number;
  widthInches?: number;
  slabHeightInches?: number;
  slabWidthInches?: number;
  actualSqFt?: number;
  billableSqFt?: number;
  isSnapped?: boolean;
  totalSqFt: number;
  ratePerSqFt: number;
  totalAmount: number;
}

export interface IEstimationMosquitoItem {
  id?: string;
  windowName: string;
  catalogId?: string;
  brandColour?: string;
  height: number;
  heightUnit: EstimationUnit;
  width: number;
  widthUnit: EstimationUnit;
  heightInches?: number;
  widthInches?: number;
  effHeight?: number;
  effWidth?: number;
  calcHeight?: number;
  calcWidth?: number;
  matchedRollWidth?: number;
  rawSqFt?: number;
  billableSqFt: number;
  velcroMeters: number;
  ratePerSqFt: number;
  totalAmount: number;
}

export interface IEstimation extends Document {
  businessId: mongoose.Types.ObjectId;
  estimateNumber: string;
  estimateDate: Date;
  validUntil?: Date;
  customerId?: mongoose.Types.ObjectId;
  customerSnapshot: {
    name: string;
    mobile?: string;
    address?: string;
    gstin?: string;
  };
  curtainSettings: {
    editableMargin: boolean;
    pannaMode: 'auto' | 'manual';
    autoTrackFt: boolean;
    minTrackFt: number;
    autoInstallWindows: boolean;
    applyMarginInBackend: boolean;
    defaultUnit: EstimationUnit;
    defaultPannoWidth: number;
    defaultReadyWidthPerPana: number;
    defaultHeightMargin: number;
    defaultRatePerMeter: number;
    defaultStitchingPerPart: number;
    defaultTrackRatePerFt: number;
    defaultInstallationCharge: number;
  };
  curtainSummary?: {
    totalPanna: number;
    totalMeters: number;
    fabricCost: number;
    stitchingCost: number;
    autoTrackFt?: number;
    autoTrackParts?: number[];
    trackFeet: number;
    trackRatePerFt: number;
    trackCost: number;
    autoInstallWindowsCount?: number;
    installationWindows?: number;
    installationRatePerWindow?: number;
    installationCharge: number;
    extraWorkCharge: number;
    transportCharge: number;
    grandSectionTotal: number;
  };
  romanSettings?: {
    editableMargin: boolean;
    defaultUnit: EstimationUnit;
    romanAutoPanna: boolean;
    romanMarginInches: number;
    defaultMinBillableSqFt: number;
    romanMakingRate: number;
    defaultClothRatePerMeter: number;
    defaultInstallCharge: number;
  };
  romanSummary?: {
    totalPanna: number;
    totalMeters: number;
    clothAmount: number;
    totalBillableSqFt: number;
    romanMakingRate: number;
    makingAmount: number;
    installationCharge: number;
    extraWorkCharge: number;
    grandSectionTotal: number;
  };
  blindsSettings: {
    editableMargin: boolean;
    defaultUnit: EstimationUnit;
    defaultMinBillableSqFt: number;
    defaultRatePerSqFt: number;
    defaultBlindsInstallCharge?: number;
  };
  blindsSummary?: {
    totalBillableSqFt: number;
    blindsSubtotal: number;
    installationCharge: number;
    extraWorkCharge: number;
    grandSectionTotal: number;
  };
  mattressSettings: {
    editableMargin: boolean;
    defaultUnit: EstimationUnit;
    defaultDipUnit: EstimationUnit;
    defaultDip: number;
    defaultRatePerSqFt: number;
    defaultTransportCharge?: number;
    models?: {
      id: string;
      name: string;
      depth: number;
      rate: number;
      warranty: string;
    }[];
  };
  mattressSummary?: {
    totalBillableSqFt: number;
    mattressSubtotal: number;
    transportCharge: number;
    extraWorkCharge: number;
    grandSectionTotal: number;
  };
  mosquitoSettings?: {
    defaultUnit: EstimationUnit;
    sideMargin: number;
    defaultRatePerSqFt: number;
    velcroMarginInches: number;
    velcroRatePerMeter: number;
    stitchingRatePerSqFt: number;
    defaultLaborCharge: number;
    catalog?: any[];
  };
  mosquitoSummary?: {
    totalBillableSqFt: number;
    mosquitoSubtotal: number;
    totalVelcroMeters: number;
    velcroRatePerMeter: number;
    velcroAmount: number;
    stitchingRatePerSqFt: number;
    stitchingAmount: number;
    laborCharge: number;
    grandSectionTotal: number;
  };
  curtainItems: IEstimationCurtainItem[];
  romanItems?: IEstimationRomanBlindsItem[];
  blindsItems: IEstimationBlindsItem[];
  mattressItems: IEstimationMattressItem[];
  mosquitoItems?: IEstimationMosquitoItem[];
  curtainTotal: number;
  romanTotal?: number;
  blindsTotal: number;
  mattressTotal: number;
  mosquitoTotal?: number;
  grandTotal: number;
  notes?: string;
  status: 'Draft' | 'Saved' | 'Converted';
  convertedQuotationId?: mongoose.Types.ObjectId;
  convertedQuotationNumber?: string;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const CurtainItemSchema = new Schema<IEstimationCurtainItem>(
  {
    id: String,
    areaName: { type: String, default: '' },
    clothInfo: { type: String, default: '' },
    height: { type: Number, default: 0, min: 0 },
    heightUnit: { type: String, enum: ['inch', 'ft', 'cm', 'm'], default: 'inch' },
    width: { type: Number, default: 0, min: 0 },
    widthUnit: { type: String, enum: ['inch', 'ft', 'cm', 'm'], default: 'inch' },
    pannoWidth: { type: Number, default: 48, min: 1 },
    readyWidthPerPana: { type: Number, default: 20, min: 1 },
    isManualPana: { type: Boolean, default: false },
    manualPana: { type: Number, min: 0 },
    panna: { type: Number, default: 0, min: 0 },
    autoPana: { type: Number, default: 0, min: 0 },
    numberOfPana: { type: Number, default: 0, min: 0 },
    heightMargin: { type: Number, default: 18, min: 0 },
    cutHeightMeters: { type: Number, default: 0, min: 0 },
    rawTotalMeters: { type: Number, default: 0, min: 0 },
    totalMeters: { type: Number, default: 0, min: 0 },
    roundedTrackFt: { type: Number, default: 0, min: 0 },
    ratePerMeter: { type: Number, default: 0, min: 0 },
    stitchingPerPart: { type: Number, default: 0, min: 0 },
    fabricAmount: { type: Number, default: 0, min: 0 },
    stitchingAmount: { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const MosquitoItemSchema = new Schema<IEstimationMosquitoItem>(
  {
    id: String,
    windowName: { type: String, default: '' },
    catalogId: { type: String, default: '' },
    brandColour: { type: String, default: '' },
    height: { type: Number, default: 0, min: 0 },
    heightUnit: { type: String, enum: ['inch', 'ft', 'cm', 'm'], default: 'inch' },
    width: { type: Number, default: 0, min: 0 },
    widthUnit: { type: String, enum: ['inch', 'ft', 'cm', 'm'], default: 'inch' },
    heightInches: { type: Number, default: 0, min: 0 },
    widthInches: { type: Number, default: 0, min: 0 },
    effHeight: { type: Number, default: 0, min: 0 },
    effWidth: { type: Number, default: 0, min: 0 },
    calcHeight: { type: Number, default: 0, min: 0 },
    calcWidth: { type: Number, default: 0, min: 0 },
    matchedRollWidth: { type: Number, default: 36, min: 0 },
    rawSqFt: { type: Number, default: 0, min: 0 },
    billableSqFt: { type: Number, default: 0, min: 0 },
    velcroMeters: { type: Number, default: 0, min: 0 },
    ratePerSqFt: { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const RomanBlindsItemSchema = new Schema<IEstimationRomanBlindsItem>(
  {
    id: String,
    areaName: { type: String, default: '' },
    clothInfo: { type: String, default: '' },
    height: { type: Number, default: 0, min: 0 },
    heightUnit: { type: String, enum: ['inch', 'ft', 'cm', 'm'], default: 'inch' },
    width: { type: Number, default: 0, min: 0 },
    widthUnit: { type: String, enum: ['inch', 'ft', 'cm', 'm'], default: 'inch' },
    manualPanna: { type: Number, default: 0, min: 0 },
    pannaCount: { type: Number, default: 0, min: 0 },
    rawTotalMeters: { type: Number, default: 0, min: 0 },
    totalMeters: { type: Number, default: 0, min: 0 },
    actualSqFt: { type: Number, default: 0, min: 0 },
    billableSqFt: { type: Number, default: 0, min: 0 },
    minBillableSqFt: { type: Number, default: 12, min: 0 },
    ratePerMeter: { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const MosquitoItemSchema = new Schema<IEstimationMosquitoItem>(
  {
    id: String,
    windowName: { type: String, default: '' },
    catalogId: { type: String, default: '' },
    brandColour: { type: String, default: '' },
    height: { type: Number, default: 0, min: 0 },
    heightUnit: { type: String, enum: ['inch', 'ft', 'cm', 'm'], default: 'inch' },
    width: { type: Number, default: 0, min: 0 },
    widthUnit: { type: String, enum: ['inch', 'ft', 'cm', 'm'], default: 'inch' },
    heightInches: { type: Number, default: 0, min: 0 },
    widthInches: { type: Number, default: 0, min: 0 },
    effHeight: { type: Number, default: 0, min: 0 },
    effWidth: { type: Number, default: 0, min: 0 },
    calcHeight: { type: Number, default: 0, min: 0 },
    calcWidth: { type: Number, default: 0, min: 0 },
    matchedRollWidth: { type: Number, default: 36, min: 0 },
    rawSqFt: { type: Number, default: 0, min: 0 },
    billableSqFt: { type: Number, default: 0, min: 0 },
    velcroMeters: { type: Number, default: 0, min: 0 },
    ratePerSqFt: { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const BlindsItemSchema = new Schema<IEstimationBlindsItem>(
  {
    id: String,
    areaName: { type: String, default: '' },
    blindType: { type: String, enum: ['roman', 'roller', 'zebra', 'digital', 'chip'], default: 'roller' },
    clothInfo: { type: String, default: '' },
    height: { type: Number, default: 0, min: 0 },
    heightUnit: { type: String, enum: ['inch', 'ft', 'cm', 'm'], default: 'inch' },
    width: { type: Number, default: 0, min: 0 },
    widthUnit: { type: String, enum: ['inch', 'ft', 'cm', 'm'], default: 'inch' },
    actualSqFt: { type: Number, default: 0, min: 0 },
    billableSqFt: { type: Number, default: 0, min: 0 },
    minBillableSqFt: { type: Number, default: 12, min: 0 },
    ratePerSqFt: { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const MosquitoItemSchema = new Schema<IEstimationMosquitoItem>(
  {
    id: String,
    windowName: { type: String, default: '' },
    catalogId: { type: String, default: '' },
    brandColour: { type: String, default: '' },
    height: { type: Number, default: 0, min: 0 },
    heightUnit: { type: String, enum: ['inch', 'ft', 'cm', 'm'], default: 'inch' },
    width: { type: Number, default: 0, min: 0 },
    widthUnit: { type: String, enum: ['inch', 'ft', 'cm', 'm'], default: 'inch' },
    heightInches: { type: Number, default: 0, min: 0 },
    widthInches: { type: Number, default: 0, min: 0 },
    effHeight: { type: Number, default: 0, min: 0 },
    effWidth: { type: Number, default: 0, min: 0 },
    calcHeight: { type: Number, default: 0, min: 0 },
    calcWidth: { type: Number, default: 0, min: 0 },
    matchedRollWidth: { type: Number, default: 36, min: 0 },
    rawSqFt: { type: Number, default: 0, min: 0 },
    billableSqFt: { type: Number, default: 0, min: 0 },
    velcroMeters: { type: Number, default: 0, min: 0 },
    ratePerSqFt: { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const MattressItemSchema = new Schema<IEstimationMattressItem>(
  {
    id: String,
    bedSize: { type: String, default: 'King' },
    modelId: { type: String, default: '' },
    modelName: { type: String, default: '' },
    warranty: { type: String, default: '' },
    height: { type: Number, default: 0, min: 0 },
    heightUnit: { type: String, enum: ['inch', 'ft', 'cm', 'm'], default: 'inch' },
    width: { type: Number, default: 0, min: 0 },
    widthUnit: { type: String, enum: ['inch', 'ft', 'cm', 'm'], default: 'inch' },
    dip: { type: Number, default: 6, min: 0 },
    dipUnit: { type: String, enum: ['inch', 'ft', 'cm', 'm'], default: 'inch' },
    heightInches: { type: Number, default: 0, min: 0 },
    widthInches: { type: Number, default: 0, min: 0 },
    slabHeightInches: { type: Number, default: 0, min: 0 },
    slabWidthInches: { type: Number, default: 0, min: 0 },
    actualSqFt: { type: Number, default: 0, min: 0 },
    billableSqFt: { type: Number, default: 0, min: 0 },
    isSnapped: { type: Boolean, default: false },
    totalSqFt: { type: Number, default: 0, min: 0 },
    ratePerSqFt: { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const MosquitoItemSchema = new Schema<IEstimationMosquitoItem>(
  {
    id: String,
    windowName: { type: String, default: '' },
    catalogId: { type: String, default: '' },
    brandColour: { type: String, default: '' },
    height: { type: Number, default: 0, min: 0 },
    heightUnit: { type: String, enum: ['inch', 'ft', 'cm', 'm'], default: 'inch' },
    width: { type: Number, default: 0, min: 0 },
    widthUnit: { type: String, enum: ['inch', 'ft', 'cm', 'm'], default: 'inch' },
    heightInches: { type: Number, default: 0, min: 0 },
    widthInches: { type: Number, default: 0, min: 0 },
    effHeight: { type: Number, default: 0, min: 0 },
    effWidth: { type: Number, default: 0, min: 0 },
    calcHeight: { type: Number, default: 0, min: 0 },
    calcWidth: { type: Number, default: 0, min: 0 },
    matchedRollWidth: { type: Number, default: 36, min: 0 },
    rawSqFt: { type: Number, default: 0, min: 0 },
    billableSqFt: { type: Number, default: 0, min: 0 },
    velcroMeters: { type: Number, default: 0, min: 0 },
    ratePerSqFt: { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const EstimationSchema = new Schema<IEstimation>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    estimateNumber: { type: String, required: true, index: true },
    estimateDate: { type: Date, required: true, default: Date.now },
    validUntil: { type: Date },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', index: true },
    customerSnapshot: {
      name: { type: String, default: 'Walk-in Customer' },
      mobile: String,
      address: String,
      gstin: String,
    },
    curtainSettings: {
      editableMargin: { type: Boolean, default: true },
      pannaMode: { type: String, enum: ['auto', 'manual'], default: 'auto' },
      autoTrackFt: { type: Boolean, default: true },
      minTrackFt: { type: Number, default: 4 },
      autoInstallWindows: { type: Boolean, default: true },
      applyMarginInBackend: { type: Boolean, default: true },
      defaultUnit: { type: String, enum: ['inch', 'ft', 'cm', 'm'], default: 'inch' },
      defaultPannoWidth: { type: Number, default: 48 },
      defaultReadyWidthPerPana: { type: Number, default: 20 },
      defaultHeightMargin: { type: Number, default: 18 },
      defaultRatePerMeter: { type: Number, default: 380 },
      defaultStitchingPerPart: { type: Number, default: 250 },
      defaultTrackRatePerFt: { type: Number, default: 160 },
      defaultInstallationCharge: { type: Number, default: 250 },
    },
    curtainSummary: {
      totalPanna: { type: Number, default: 0 },
      totalMeters: { type: Number, default: 0 },
      fabricCost: { type: Number, default: 0 },
      stitchingCost: { type: Number, default: 0 },
      autoTrackFt: { type: Number, default: 0 },
      autoTrackParts: [{ type: Number }],
      trackFeet: { type: Number, default: 12 },
      trackRatePerFt: { type: Number, default: 160 },
      trackCost: { type: Number, default: 0 },
      autoInstallWindowsCount: { type: Number, default: 0 },
      installationWindows: { type: Number, default: 0 },
      installationRatePerWindow: { type: Number, default: 250 },
      installationCharge: { type: Number, default: 0 },
      extraWorkCharge: { type: Number, default: 0 },
      transportCharge: { type: Number, default: 0 },
      grandSectionTotal: { type: Number, default: 0 },
    },
    romanSettings: {
      editableMargin: { type: Boolean, default: true },
      defaultUnit: { type: String, enum: ['inch', 'ft', 'cm', 'm'], default: 'inch' },
      romanAutoPanna: { type: Boolean, default: true },
      romanMarginInches: { type: Number, default: 12 },
      defaultMinBillableSqFt: { type: Number, default: 12 },
      romanMakingRate: { type: Number, default: 120 },
      defaultClothRatePerMeter: { type: Number, default: 420 },
      defaultInstallCharge: { type: Number, default: 300 },
    },
    romanSummary: {
      totalPanna: { type: Number, default: 0 },
      totalMeters: { type: Number, default: 0 },
      clothAmount: { type: Number, default: 0 },
      totalBillableSqFt: { type: Number, default: 0 },
      romanMakingRate: { type: Number, default: 120 },
      makingAmount: { type: Number, default: 0 },
      installationCharge: { type: Number, default: 300 },
      extraWorkCharge: { type: Number, default: 0 },
      grandSectionTotal: { type: Number, default: 0 },
    },
    blindsSettings: {
      editableMargin: { type: Boolean, default: true },
      defaultUnit: { type: String, enum: ['inch', 'ft', 'cm', 'm'], default: 'inch' },
      defaultMinBillableSqFt: { type: Number, default: 12 },
      defaultRatePerSqFt: { type: Number, default: 140 },
      defaultBlindsInstallCharge: { type: Number, default: 300 },
    },
    blindsSummary: {
      totalBillableSqFt: { type: Number, default: 0 },
      blindsSubtotal: { type: Number, default: 0 },
      installationCharge: { type: Number, default: 300 },
      extraWorkCharge: { type: Number, default: 0 },
      grandSectionTotal: { type: Number, default: 0 },
    },
    mattressSettings: {
      editableMargin: { type: Boolean, default: true },
      defaultUnit: { type: String, enum: ['inch', 'ft', 'cm', 'm'], default: 'inch' },
      defaultDipUnit: { type: String, enum: ['inch', 'ft', 'cm', 'm'], default: 'inch' },
      defaultDip: { type: Number, default: 6 },
      defaultRatePerSqFt: { type: Number, default: 310 },
      defaultTransportCharge: { type: Number, default: 400 },
      models: { type: [Schema.Types.Mixed], default: [] },
    },
    mattressSummary: {
      totalBillableSqFt: { type: Number, default: 0 },
      mattressSubtotal: { type: Number, default: 0 },
      transportCharge: { type: Number, default: 400 },
      extraWorkCharge: { type: Number, default: 0 },
      grandSectionTotal: { type: Number, default: 0 },
    },
    mosquitoSettings: {
      defaultUnit: { type: String, enum: ['inch', 'ft', 'cm', 'm'], default: 'inch' },
      sideMargin: { type: Number, default: 1 },
      defaultRatePerSqFt: { type: Number, default: 50 },
      velcroMarginInches: { type: Number, default: 6 },
      velcroRatePerMeter: { type: Number, default: 25 },
      stitchingRatePerSqFt: { type: Number, default: 10 },
      defaultLaborCharge: { type: Number, default: 200 },
      catalog: { type: [Schema.Types.Mixed], default: [] },
    },
    mosquitoSummary: {
      totalBillableSqFt: { type: Number, default: 0 },
      mosquitoSubtotal: { type: Number, default: 0 },
      totalVelcroMeters: { type: Number, default: 0 },
      velcroRatePerMeter: { type: Number, default: 25 },
      velcroAmount: { type: Number, default: 0 },
      stitchingRatePerSqFt: { type: Number, default: 10 },
      stitchingAmount: { type: Number, default: 0 },
      laborCharge: { type: Number, default: 200 },
      grandSectionTotal: { type: Number, default: 0 },
    },
    curtainItems: [CurtainItemSchema],
    romanItems: [RomanBlindsItemSchema],
    blindsItems: [BlindsItemSchema],
    mattressItems: [MattressItemSchema],
    mosquitoItems: [MosquitoItemSchema],
    curtainTotal: { type: Number, default: 0 },
    romanTotal: { type: Number, default: 0 },
    blindsTotal: { type: Number, default: 0 },
    mattressTotal: { type: Number, default: 0 },
    mosquitoTotal: { type: Number, default: 0 },
    grandTotal: { type: Number, default: 0 },
    notes: String,
    status: { type: String, enum: ['Draft', 'Saved', 'Converted'], default: 'Saved' },
    convertedQuotationId: { type: Schema.Types.ObjectId, ref: 'Quotation', default: null },
    convertedQuotationNumber: { type: String, default: '' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

EstimationSchema.index({ businessId: 1, estimateNumber: 1 }, { unique: true });

export default mongoose.model<IEstimation>('Estimation', EstimationSchema);
