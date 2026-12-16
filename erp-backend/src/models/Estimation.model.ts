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

export interface IEstimationBlindsItem {
  id?: string;
  areaName: string;
  blindType?: BlindType;
  clothInfo?: string;
  height: number;
  heightUnit: EstimationUnit;
  width: number;
  widthUnit: EstimationUnit;
  manualPanna?: number;
  pannaCount?: number;
  rawTotalMeters?: number;
  totalMeters?: number;
  actualSqFt: number;
  billableSqFt: number;
  minBillableSqFt: number;
  ratePerSqFt: number;
  totalAmount: number;
}

export interface IEstimationMattressItem {
  id?: string;
  bedSize: string;
  height: number;
  heightUnit: EstimationUnit;
  width: number;
  widthUnit: EstimationUnit;
  dip: number;
  dipUnit: EstimationUnit;
  totalSqFt: number;
  ratePerSqFt: number;
  totalAmount: number;
}

export interface IEstimation extends Document {
  businessId: mongoose.Types.ObjectId;
  estimateNumber: string;
  estimateDate: Date;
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
  blindsSettings: {
    editableMargin: boolean;
    defaultUnit: EstimationUnit;
    defaultMinBillableSqFt: number;
    defaultRatePerSqFt: number;
    romanAutoPanna?: boolean;
    romanMarginInches?: number;
    romanMakingRate?: number;
    defaultBlindsInstallCharge?: number;
  };
  blindsSummary?: {
    romanPanna: number;
    romanMeters: number;
    romanClothAmount: number;
    romanBillableSqFt: number;
    romanMakingRate: number;
    romanMakingAmount: number;
    otherBlindsSqFt: number;
    otherBlindsAmount: number;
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
  };
  curtainItems: IEstimationCurtainItem[];
  blindsItems: IEstimationBlindsItem[];
  mattressItems: IEstimationMattressItem[];
  curtainTotal: number;
  blindsTotal: number;
  mattressTotal: number;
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
    manualPanna: { type: Number, default: 0, min: 0 },
    pannaCount: { type: Number, default: 0, min: 0 },
    rawTotalMeters: { type: Number, default: 0, min: 0 },
    totalMeters: { type: Number, default: 0, min: 0 },
    actualSqFt: { type: Number, default: 0, min: 0 },
    billableSqFt: { type: Number, default: 0, min: 0 },
    minBillableSqFt: { type: Number, default: 12, min: 0 },
    ratePerSqFt: { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const MattressItemSchema = new Schema<IEstimationMattressItem>(
  {
    id: String,
    bedSize: { type: String, default: 'King' },
    height: { type: Number, default: 0, min: 0 },
    heightUnit: { type: String, enum: ['inch', 'ft', 'cm', 'm'], default: 'ft' },
    width: { type: Number, default: 0, min: 0 },
    widthUnit: { type: String, enum: ['inch', 'ft', 'cm', 'm'], default: 'ft' },
    dip: { type: Number, default: 6, min: 0 },
    dipUnit: { type: String, enum: ['inch', 'ft', 'cm', 'm'], default: 'inch' },
    totalSqFt: { type: Number, default: 0, min: 0 },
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
    blindsSettings: {
      editableMargin: { type: Boolean, default: true },
      defaultUnit: { type: String, enum: ['inch', 'ft', 'cm', 'm'], default: 'inch' },
      defaultMinBillableSqFt: { type: Number, default: 12 },
      defaultRatePerSqFt: { type: Number, default: 140 },
      romanAutoPanna: { type: Boolean, default: true },
      romanMarginInches: { type: Number, default: 12 },
      romanMakingRate: { type: Number, default: 120 },
      defaultBlindsInstallCharge: { type: Number, default: 300 },
    },
    blindsSummary: {
      romanPanna: { type: Number, default: 0 },
      romanMeters: { type: Number, default: 0 },
      romanClothAmount: { type: Number, default: 0 },
      romanBillableSqFt: { type: Number, default: 0 },
      romanMakingRate: { type: Number, default: 120 },
      romanMakingAmount: { type: Number, default: 0 },
      otherBlindsSqFt: { type: Number, default: 0 },
      otherBlindsAmount: { type: Number, default: 0 },
      totalBillableSqFt: { type: Number, default: 0 },
      blindsSubtotal: { type: Number, default: 0 },
      installationCharge: { type: Number, default: 300 },
      extraWorkCharge: { type: Number, default: 0 },
      grandSectionTotal: { type: Number, default: 0 },
    },
    mattressSettings: {
      editableMargin: { type: Boolean, default: true },
      defaultUnit: { type: String, enum: ['inch', 'ft', 'cm', 'm'], default: 'ft' },
      defaultDipUnit: { type: String, enum: ['inch', 'ft', 'cm', 'm'], default: 'inch' },
      defaultDip: { type: Number, default: 6 },
      defaultRatePerSqFt: { type: Number, default: 450 },
    },
    curtainItems: [CurtainItemSchema],
    blindsItems: [BlindsItemSchema],
    mattressItems: [MattressItemSchema],
    curtainTotal: { type: Number, default: 0 },
    blindsTotal: { type: Number, default: 0 },
    mattressTotal: { type: Number, default: 0 },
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
