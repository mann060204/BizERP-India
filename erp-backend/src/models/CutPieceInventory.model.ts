import mongoose, { Document, Schema } from 'mongoose';

export interface ICutPieceUsageLog {
  usedLength: number;
  date: Date;
  referenceNo?: string;
  notes?: string;
  usedBy?: mongoose.Types.ObjectId;
}

export interface ICutPieceInventory extends Document {
  businessId: mongoose.Types.ObjectId;
  cutPieceCode: string;
  date?: Date;
  productId?: mongoose.Types.ObjectId;
  fabricName: string;
  category?: string;
  supplierName?: string;
  designNo?: string;
  originalBatchId?: mongoose.Types.ObjectId;
  originalBatchNo: string;
  shadeCode?: string;
  shadeName?: string;
  shadeHex?: string;
  clothType?: string;
  sizeDisplay?: string;
  panno?: string;
  karigar?: string;
  description?: string;
  convertUnits?: Record<string, boolean>;
  dims?: {
    mtr?: number;
    wIn?: number;
    hIn?: number;
    ft?: number;
    origW?: number;
    origWUnit?: string;
    remW?: number;
    remWUnit?: string;
    remLen?: number;
    lengthUnit?: string;
    rateUnit?: string;
    sqft?: number;
  };
  badges?: string[];
  entryMode?: 'batch' | 'manual';
  deductMainStock?: boolean;
  reason?: string;
  billNo?: string;
  initialLength: number;
  remainingLength: number;
  unit: string;
  purchaseRate: number;
  stockValue?: number;
  storageLocation: string;
  wastageEntryId?: mongoose.Types.ObjectId;
  cuttingJobId?: mongoose.Types.ObjectId;
  sourceType?: 'wastage' | 'cutting_optimizer';
  initialLengthMm?: number;
  remainingLengthMm?: number;
  materialCategory?: string;
  status: 'Available' | 'Partial' | 'Consumed' | 'Dead Wastage';
  usageLogs: ICutPieceUsageLog[];
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const CutPieceInventorySchema = new Schema<ICutPieceInventory>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    cutPieceCode: { type: String, required: true, trim: true },
    date: { type: Date, default: Date.now, index: true },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: false, index: true },
    fabricName: { type: String, required: true, trim: true },
    category: { type: String, trim: true, default: 'Sofa / Curtain Cloth', index: true },
    supplierName: { type: String, trim: true, default: '' },
    designNo: { type: String, trim: true, default: '' },
    originalBatchId: { type: Schema.Types.ObjectId, ref: 'Batch' },
    originalBatchNo: { type: String, required: false, trim: true, default: '-' },
    shadeCode: { type: String, trim: true, default: 'SH-01' },
    shadeName: { type: String, trim: true, default: '' },
    shadeHex: { type: String, trim: true, default: '' },
    clothType: { type: String, trim: true, default: '' },
    sizeDisplay: { type: String, trim: true, default: '' },
    panno: { type: String, trim: true, default: '' },
    karigar: { type: String, trim: true, default: '' },
    description: { type: String, trim: true, default: '' },
    convertUnits: { type: Schema.Types.Mixed, default: undefined },
    dims: {
      mtr: { type: Number },
      wIn: { type: Number },
      hIn: { type: Number },
      ft: { type: Number },
      origW: { type: Number },
      origWUnit: { type: String },
      remW: { type: Number },
      remWUnit: { type: String },
      remLen: { type: Number },
      lengthUnit: { type: String },
      rateUnit: { type: String },
      sqft: { type: Number },
    },
    badges: { type: [String], default: [] },
    entryMode: { type: String, enum: ['batch', 'manual'], default: 'batch' },
    deductMainStock: { type: Boolean, default: true },
    reason: { type: String, trim: true, default: 'Side Cutting' },
    billNo: { type: String, trim: true, default: '' },
    initialLength: { type: Number, required: true, min: 0 },
    remainingLength: { type: Number, required: true, min: 0 },
    unit: { type: String, default: 'Mtr' },
    purchaseRate: { type: Number, default: 0, min: 0 },
    stockValue: { type: Number, default: 0, min: 0 },
    storageLocation: { type: String, trim: true, default: 'Cut-Piece Rack' },
    wastageEntryId: { type: Schema.Types.ObjectId, ref: 'FabricWastage', required: false, index: true },
    cuttingJobId: { type: Schema.Types.ObjectId, ref: 'CuttingJob', required: false, index: true },
    sourceType: {
      type: String,
      enum: ['wastage', 'cutting_optimizer'],
      default: 'wastage',
      index: true,
    },
    initialLengthMm: { type: Number, min: 0 },
    remainingLengthMm: { type: Number, min: 0 },
    materialCategory: { type: String, trim: true },
    status: {
      type: String,
      enum: ['Available', 'Partial', 'Consumed', 'Dead Wastage'],
      default: 'Available',
      index: true,
    },
    usageLogs: [
      {
        usedLength: { type: Number, required: true, min: 0 },
        date: { type: Date, default: Date.now },
        referenceNo: { type: String, trim: true },
        notes: { type: String, trim: true },
        usedBy: { type: Schema.Types.ObjectId, ref: 'User' },
      },
    ],
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

CutPieceInventorySchema.index({ businessId: 1, cutPieceCode: 1 }, { unique: true });

export default mongoose.models.CutPieceInventory ||
  mongoose.model<ICutPieceInventory>('CutPieceInventory', CutPieceInventorySchema);
