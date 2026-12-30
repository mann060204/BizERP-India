import mongoose, { Document, Schema } from 'mongoose';
import { WASTAGE_REASONS, WastageReason, WastageType } from '../utils/wastageCalculator';

export interface IFabricWastage extends Document {
  businessId: mongoose.Types.ObjectId;
  date: Date;
  productId: mongoose.Types.ObjectId;
  fabricName: string;
  unit: string;
  batchId?: mongoose.Types.ObjectId;
  batchNo: string;
  entryMode: 'auto' | 'manual';
  issuedQty: number;
  billedQty: number;
  wastageQty: number;
  wastagePercent: number;
  purchaseRate: number;
  wastageLossValue: number;
  reason: WastageReason;
  remarks?: string;
  staffId?: mongoose.Types.ObjectId;
  staffName: string;
  wastageType: WastageType;
  cutPieceId?: mongoose.Types.ObjectId;
  cutPieceCode?: string;
  targetCutBatchId?: mongoose.Types.ObjectId;
  storageLocation?: string;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const FabricWastageSchema = new Schema<IFabricWastage>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    date: { type: Date, required: true, default: Date.now, index: true },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    fabricName: { type: String, required: true, trim: true },
    unit: { type: String, default: 'Mtr' },
    batchId: { type: Schema.Types.ObjectId, ref: 'Batch', index: true },
    batchNo: { type: String, required: true, trim: true, index: true },
    entryMode: { type: String, enum: ['auto', 'manual'], default: 'auto' },
    issuedQty: { type: Number, required: true, min: 0 },
    billedQty: { type: Number, required: true, min: 0, default: 0 },
    wastageQty: { type: Number, required: true, min: 0 },
    wastagePercent: { type: Number, required: true, min: 0, default: 0 },
    purchaseRate: { type: Number, required: true, min: 0, default: 0 },
    wastageLossValue: { type: Number, required: true, min: 0, default: 0 },
    reason: { type: String, enum: [...WASTAGE_REASONS], required: true, default: 'Cutting Margin' },
    remarks: { type: String, trim: true },
    staffId: { type: Schema.Types.ObjectId, ref: 'User' },
    staffName: { type: String, required: true, trim: true, default: 'Staff' },
    wastageType: {
      type: String,
      enum: ['Reusable Cut-Piece', 'Dead Wastage'],
      required: true,
      default: 'Dead Wastage',
      index: true,
    },
    cutPieceId: { type: Schema.Types.ObjectId, ref: 'CutPieceInventory', default: null },
    cutPieceCode: { type: String, trim: true },
    targetCutBatchId: { type: Schema.Types.ObjectId, ref: 'Batch', default: null },
    storageLocation: { type: String, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

FabricWastageSchema.index({ businessId: 1, date: -1 });

export default mongoose.models.FabricWastage ||
  mongoose.model<IFabricWastage>('FabricWastage', FabricWastageSchema);
