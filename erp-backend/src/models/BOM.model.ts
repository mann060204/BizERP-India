import mongoose, { Document, Schema } from 'mongoose';

export interface IBOMComponent {
  productId: mongoose.Types.ObjectId;
  productName: string;
  quantity: number;
  unit: string;
  costPerUnit: number;
  totalCost: number;
  /** Which unit was qty entered in: 'MAIN' = item.unit, 'SECOND' = item.secondaryUnit */
  qtyUnitType: 'MAIN' | 'SECOND';
}

export interface IBOMScrap {
  productId: mongoose.Types.ObjectId;
  productName: string;
  quantity: number;
  unit: string;
  recoveryCostPerUnit: number;
  totalRecoveryValue: number;
}

export interface IBOM extends Document {
  businessId: mongoose.Types.ObjectId;
  productId: mongoose.Types.ObjectId;
  productName: string;
  bomNumber: string;
  bomType: 'Standard' | 'Batch';
  outputQuantity: number;
  outputUnit?: string;
  referenceUnitCost?: number;
  isReferenceCostEdited?: boolean;
  components: IBOMComponent[];
  scrapItems?: IBOMScrap[];
  directLaborCost: number;
  manufacturingOverhead: number;
  totalEstimatedCost: number;
  isActive: boolean;
  notes?: string;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const BOMComponentSchema = new Schema<IBOMComponent>({
  productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
  productName: { type: String, required: true },
  quantity: { type: Number, required: true },
  unit: { type: String, default: 'Nos' },
  costPerUnit: { type: Number, default: 0 },
  totalCost: { type: Number, default: 0 },
  qtyUnitType: { type: String, enum: ['MAIN', 'SECOND'], default: 'MAIN' },
}, { _id: false });

const BOMScrapSchema = new Schema<IBOMScrap>({
  productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
  productName: { type: String, required: true },
  quantity: { type: Number, required: true },
  unit: { type: String, default: 'Nos' },
  recoveryCostPerUnit: { type: Number, default: 0 },
  totalRecoveryValue: { type: Number, default: 0 },
}, { _id: false });

const BOMSchema = new Schema<IBOM>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    productName: { type: String, required: true },
    bomNumber: { type: String, required: true, index: true },
    bomType: { type: String, enum: ['Standard', 'Batch'], default: 'Standard' },
    outputQuantity: { type: Number, default: 1, min: 0.0001 },
    outputUnit: { type: String, trim: true },
    referenceUnitCost: { type: Number },
    isReferenceCostEdited: { type: Boolean, default: false },
    components: [BOMComponentSchema],
    scrapItems: [BOMScrapSchema],
    directLaborCost: { type: Number, default: 0 },
    manufacturingOverhead: { type: Number, default: 0 },
    totalEstimatedCost: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
    notes: String,
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

// Optional: ensure unique BOM number per business
BOMSchema.index({ businessId: 1, bomNumber: 1 }, { unique: true });

export default mongoose.model<IBOM>('BOM', BOMSchema);
