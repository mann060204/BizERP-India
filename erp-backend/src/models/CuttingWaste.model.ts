import mongoose, { Document, Schema } from 'mongoose';

export interface ICuttingWaste extends Document {
  businessId: mongoose.Types.ObjectId;
  date: Date;
  cuttingJobId: mongoose.Types.ObjectId;
  jobNumber: string;
  productId?: mongoose.Types.ObjectId;
  productName: string;
  sourceBatchId?: mongoose.Types.ObjectId;
  sourceBatchNo?: string;
  lengthMm: number;
  displayUnit: 'mm' | 'cm' | 'm' | 'in' | 'ft';
  reason: string;
  isManualMode: boolean;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const CuttingWasteSchema = new Schema<ICuttingWaste>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    date: { type: Date, required: true, default: Date.now, index: true },
    cuttingJobId: { type: Schema.Types.ObjectId, ref: 'CuttingJob', required: true, index: true },
    jobNumber: { type: String, required: true, trim: true, index: true },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', index: true },
    productName: { type: String, required: true, trim: true },
    sourceBatchId: { type: Schema.Types.ObjectId, ref: 'Batch' },
    sourceBatchNo: { type: String, trim: true },
    lengthMm: { type: Number, required: true, min: 0 },
    displayUnit: { type: String, enum: ['mm', 'cm', 'm', 'in', 'ft'], default: 'ft' },
    reason: { type: String, required: true, trim: true, default: 'Non-Usable Scrap' },
    isManualMode: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

CuttingWasteSchema.index({ businessId: 1, date: -1 });

export default mongoose.models.CuttingWaste ||
  mongoose.model<ICuttingWaste>('CuttingWaste', CuttingWasteSchema);
