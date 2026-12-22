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
  productId: mongoose.Types.ObjectId;
  fabricName: string;
  originalBatchId?: mongoose.Types.ObjectId;
  originalBatchNo: string;
  initialLength: number;
  remainingLength: number;
  unit: string;
  purchaseRate: number;
  storageLocation: string;
  wastageEntryId?: mongoose.Types.ObjectId;
  cuttingJobId?: mongoose.Types.ObjectId;
  sourceType?: 'wastage' | 'cutting_optimizer';
  initialLengthMm?: number;
  remainingLengthMm?: number;
  materialCategory?: string;
  status: 'Available' | 'Partial' | 'Consumed';
  usageLogs: ICutPieceUsageLog[];
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const CutPieceInventorySchema = new Schema<ICutPieceInventory>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    cutPieceCode: { type: String, required: true, trim: true },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    fabricName: { type: String, required: true, trim: true },
    originalBatchId: { type: Schema.Types.ObjectId, ref: 'Batch' },
    originalBatchNo: { type: String, required: true, trim: true },
    initialLength: { type: Number, required: true, min: 0 },
    remainingLength: { type: Number, required: true, min: 0 },
    unit: { type: String, default: 'Mtr' },
    purchaseRate: { type: Number, default: 0, min: 0 },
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
      enum: ['Available', 'Partial', 'Consumed'],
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
