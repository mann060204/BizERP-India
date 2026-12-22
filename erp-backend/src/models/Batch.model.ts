import mongoose, { Document, Schema } from 'mongoose';

export interface IBatch extends Document {
  businessId: mongoose.Types.ObjectId;
  productId: mongoose.Types.ObjectId;
  purchaseBillId?: mongoose.Types.ObjectId;
  batchNo: string;
  mrp: number;
  salePrice: number;
  salePrice2?: number;
  salePrice3?: number;
  minSalePrice?: number;
  box?: string;
  rack?: string;
  location?: string;
  shadeNo?: string;
  designNo?: string;
  shadeCode?: string;
  purchaseRate?: number;
  parentBatchId?: mongoose.Types.ObjectId;
  parentBatchNo?: string;
  originalQty?: number;
  supplierName?: string;
  expiryDate?: Date;
  manufacturingDate?: Date;
  supplierId?: mongoose.Types.ObjectId;
  qualityStatus: 'Pending' | 'Passed' | 'Failed';
  currentStock: number;
  isActive: boolean;
  // ── Dual-Unit fields (for batch-tracked items) ──────────────────────────────
  // e.g. for a roll: actualWeight = total Kg, actualLength = total Meters
  actualWeight?: number;     // quantity in Main Unit (e.g. Kg)
  actualLength?: number;     // quantity in Second Unit (e.g. Meter)
  conversionRate?: number;   // auto-computed: actualWeight / actualLength (1 Meter = X Kg)
  // ── 1D Channel Cutting Optimizer Traceability ─────────────────────────────
  lengthMm?: number;
  isReusableCuttingPiece?: boolean;
  cuttingPieceId?: string;
  sourceCuttingJobNo?: string;
  // ───────────────────────────────────────────────────────────────────────────
  createdAt: Date;
  updatedAt: Date;
}

const BatchSchema = new Schema<IBatch>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    purchaseBillId: { type: Schema.Types.ObjectId, ref: 'PurchaseBill', index: true },
    batchNo: { type: String, required: [true, 'Batch number is required'], trim: true, minlength: [1, 'Batch number cannot be blank'], index: true },
    mrp: { type: Number, required: true },
    salePrice: { type: Number, required: true },
    salePrice2: { type: Number },
    salePrice3: { type: Number },
    minSalePrice: { type: Number },
    box: { type: String, trim: true },
    rack: { type: String, trim: true },
    location: { type: String, trim: true },
    shadeNo: { type: String, trim: true, default: '' },
    designNo: { type: String, trim: true },
    shadeCode: { type: String, trim: true },
    purchaseRate: { type: Number, default: 0, min: [0, 'Unit cost rate cannot be negative'] },
    parentBatchId: { type: Schema.Types.ObjectId, ref: 'Batch' },
    parentBatchNo: { type: String, trim: true },
    originalQty: { type: Number },
    supplierName: { type: String, trim: true },
    expiryDate: { type: Date },
    manufacturingDate: { type: Date },
    supplierId: { type: Schema.Types.ObjectId, ref: 'Supplier' },
    qualityStatus: { type: String, enum: ['Pending', 'Passed', 'Failed'], default: 'Passed' },
    currentStock: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
    // Dual-Unit: batch-level conversion (overrides item-level conversionRate)
    actualWeight: { type: Number },      // main unit qty for this batch
    actualLength: { type: Number },      // second unit qty for this batch
    conversionRate: { type: Number },    // = actualWeight / actualLength (overridable)
    lengthMm: { type: Number, min: 0 },
    isReusableCuttingPiece: { type: Boolean, default: false },
    cuttingPieceId: { type: String, trim: true },
    sourceCuttingJobNo: { type: String, trim: true },
  },
  { timestamps: true }
);

// Normalize shadeNo & validate non-blank batchNo so unique constraint on (businessId, productId, batchNo, shadeNo) is deterministic
BatchSchema.pre('validate', function () {
  if (typeof this.batchNo === 'string') {
    this.batchNo = this.batchNo.trim();
  }
  if (!this.batchNo || this.batchNo === '-') {
    throw new Error('Batch number is mandatory and cannot be blank or "-"');
  }
  this.shadeNo = typeof this.shadeNo === 'string' ? this.shadeNo.trim() : '';
  if (this.purchaseRate !== undefined && this.purchaseRate !== null && Number(this.purchaseRate) < 0) {
    throw new Error('Unit cost rate cannot be negative');
  }
});

// Ensure no duplicate (productId, batchNo, shade) exists in the same business
BatchSchema.index({ businessId: 1, productId: 1, batchNo: 1, shadeNo: 1 }, { unique: true });

export default mongoose.model<IBatch>('Batch', BatchSchema);
