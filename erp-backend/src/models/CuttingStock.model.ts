import mongoose, { Document, Schema } from 'mongoose';

export type CuttingStockType = 'FullStock' | 'Remnant';
export type CuttingStockStatus = 'Available' | 'Partial' | 'Consumed';

export interface ICuttingStock extends Document {
  businessId: mongoose.Types.ObjectId;
  stockCode: string; // e.g., STK-2026-0001 or REM-2026-0001
  stockType: CuttingStockType;
  materialName: string;
  materialCategory?: string;
  productId?: mongoose.Types.ObjectId;
  batchId?: mongoose.Types.ObjectId;
  batchNo?: string;
  lengthMm: number;
  remainingLengthMm: number;
  displayUnit: 'mm' | 'cm' | 'm' | 'in' | 'ft';
  rawLengthInput?: string;
  quantity: number;
  unitCost: number;
  storageLocation?: string;
  sourceJobId?: mongoose.Types.ObjectId;
  sourceJobNumber?: string;
  status: CuttingStockStatus;
  usageLogs: Array<{
    jobId?: mongoose.Types.ObjectId;
    jobNumber?: string;
    usedQuantity: number;
    usedLengthMm: number;
    date: Date;
    notes?: string;
    usedBy?: mongoose.Types.ObjectId;
  }>;
  notes?: string;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const CuttingStockSchema = new Schema<ICuttingStock>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    stockCode: { type: String, required: true, trim: true },
    stockType: {
      type: String,
      enum: ['FullStock', 'Remnant'],
      required: true,
      default: 'FullStock',
      index: true,
    },
    materialName: { type: String, required: true, trim: true },
    materialCategory: { type: String, trim: true },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', index: true },
    batchId: { type: Schema.Types.ObjectId, ref: 'Batch' },
    batchNo: { type: String, trim: true },
    lengthMm: { type: Number, required: true, min: 0.01 },
    remainingLengthMm: { type: Number, required: true, min: 0 },
    displayUnit: { type: String, enum: ['mm', 'cm', 'm', 'in', 'ft'], default: 'ft' },
    rawLengthInput: { type: String, trim: true },
    quantity: { type: Number, required: true, default: 1, min: 0 },
    unitCost: { type: Number, default: 0, min: 0 },
    storageLocation: { type: String, trim: true, default: 'Cutting Rack' },
    sourceJobId: { type: Schema.Types.ObjectId, ref: 'CuttingJob' },
    sourceJobNumber: { type: String, trim: true },
    status: {
      type: String,
      enum: ['Available', 'Partial', 'Consumed'],
      default: 'Available',
      index: true,
    },
    usageLogs: [
      {
        jobId: { type: Schema.Types.ObjectId, ref: 'CuttingJob' },
        jobNumber: { type: String, trim: true },
        usedQuantity: { type: Number, default: 1 },
        usedLengthMm: { type: Number, default: 0 },
        date: { type: Date, default: Date.now },
        notes: { type: String, trim: true },
        usedBy: { type: Schema.Types.ObjectId, ref: 'User' },
      },
    ],
    notes: { type: String, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

CuttingStockSchema.index({ businessId: 1, stockCode: 1 }, { unique: true });

export default mongoose.models.CuttingStock ||
  mongoose.model<ICuttingStock>('CuttingStock', CuttingStockSchema);
