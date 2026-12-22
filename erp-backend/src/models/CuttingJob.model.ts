import mongoose, { Document, Schema } from 'mongoose';

export type CuttingUnitType = 'mm' | 'cm' | 'm' | 'in' | 'ft';

export interface ICuttingStockInput {
  id?: string;
  sourceType: 'Remnant' | 'NewStock';
  productId?: mongoose.Types.ObjectId;
  productName?: string;
  batchId?: mongoose.Types.ObjectId;
  batchNo?: string;
  cutPieceId?: mongoose.Types.ObjectId;
  cuttingStockId?: mongoose.Types.ObjectId;
  stockCode?: string;
  lengthMm: number;
  rawInput?: string;
  quantity: number;
  unitCost?: number;
  storageLocation?: string;
}

export interface ICuttingRequirementInput {
  id?: string;
  label?: string;
  rawInput?: string;
  lengthMm: number;
  quantity: number;
}

export interface ICuttingAssignedCut {
  cutId: string;
  label: string;
  cutLengthMm: number;
  rawInput?: string;
}

export interface ICuttingPlanPiece {
  pieceIndex: number;
  sourceType: 'Remnant' | 'NewStock';
  productId?: mongoose.Types.ObjectId;
  productName: string;
  batchId?: mongoose.Types.ObjectId;
  batchNo?: string;
  cutPieceId?: mongoose.Types.ObjectId;
  cuttingStockId?: mongoose.Types.ObjectId;
  stockCode: string;
  stockLengthMm: number;
  unitCost?: number;
  assignedCuts: ICuttingAssignedCut[];
  cutsCount: number;
  totalCutLengthMm: number;
  kerfLossMm: number;
  remainingLengthMm: number;
  leftoverType: 'Reusable Remnant' | 'Scrap' | 'Exact Fit';
  manualOverrideStatus?: 'reusable' | 'non-usable';
  autoStatus?: 'none' | 'reusable' | 'non-usable';
  createdBatchId?: mongoose.Types.ObjectId;
  createdBatchNo?: string;
  createdCutPieceId?: mongoose.Types.ObjectId;
  createdCutPieceCode?: string;
}

export interface ICuttingPlanSummary {
  totalStockConsumedMm: number;
  totalStockPiecesUsed: number;
  totalNewStockPieces: number;
  totalRemnantsReused: number;
  totalRequiredCutLengthMm: number;
  totalAssignedCutLengthMm: number;
  totalCutsCompleted: number;
  totalKerfLossMm: number;
  totalCuttingOperations?: number;
  totalReusableRemnantMm: number;
  reusablePiecesCount?: number;
  totalScrapMm: number;
  nonUsablePiecesCount?: number;
  totalWastageMm: number;
  utilizationPct: number;
  effectiveUtilizationPct: number;
  wastagePct: number;
  estimatedStockCost: number;
  unusedStockMm?: number;
  unusedStockPiecesCount?: number;
  totalSelectedStockMm?: number;
}

export interface ICuttingJob extends Document {
  businessId: mongoose.Types.ObjectId;
  jobNumber: string;
  jobDate: Date;
  customerId?: mongoose.Types.ObjectId;
  customerName?: string;
  referenceNo?: string;
  isManualMode?: boolean;
  quotationId?: mongoose.Types.ObjectId;
  invoiceId?: mongoose.Types.ObjectId;
  productId?: mongoose.Types.ObjectId;
  materialName: string;
  materialCategory?: string;
  inputUnit?: CuttingUnitType;
  displayUnit: CuttingUnitType;
  precision: number;
  kerfMm: number;
  reusableThresholdMm: number;
  prioritizeRemnants: boolean;
  isManuallyAdjusted: boolean;
  stocks: ICuttingStockInput[];
  requirements: ICuttingRequirementInput[];
  stockPlan: ICuttingPlanPiece[];
  unfulfilledCuts: Array<{
    cutId: string;
    label: string;
    lengthMm: number;
    quantity: number;
    reason: string;
  }>;
  summary: ICuttingPlanSummary;
  isComplete: boolean;
  status: 'Draft' | 'Confirmed' | 'Cancelled';
  isInventoryDeducted: boolean;
  confirmedAt?: Date;
  confirmedBy?: mongoose.Types.ObjectId;
  cancelledAt?: Date;
  cancelledBy?: mongoose.Types.ObjectId;
  notes?: string;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const CuttingAssignedCutSchema = new Schema<ICuttingAssignedCut>(
  {
    cutId: { type: String, required: true },
    label: { type: String, trim: true, default: '' },
    cutLengthMm: { type: Number, required: true, min: 0 },
    rawInput: { type: String, trim: true },
  },
  { _id: false }
);

const CuttingPlanPieceSchema = new Schema<ICuttingPlanPiece>(
  {
    pieceIndex: { type: Number, required: true },
    sourceType: { type: String, enum: ['Remnant', 'NewStock'], required: true },
    productId: { type: Schema.Types.ObjectId, ref: 'Product' },
    productName: { type: String, required: true, trim: true },
    batchId: { type: Schema.Types.ObjectId, ref: 'Batch' },
    batchNo: { type: String, trim: true },
    cutPieceId: { type: Schema.Types.ObjectId, ref: 'CuttingStock' },
    cuttingStockId: { type: Schema.Types.ObjectId, ref: 'CuttingStock' },
    stockCode: { type: String, required: true, trim: true },
    stockLengthMm: { type: Number, required: true, min: 0 },
    unitCost: { type: Number, default: 0, min: 0 },
    assignedCuts: { type: [CuttingAssignedCutSchema], default: [] },
    cutsCount: { type: Number, default: 0 },
    totalCutLengthMm: { type: Number, default: 0 },
    kerfLossMm: { type: Number, default: 0 },
    remainingLengthMm: { type: Number, default: 0 },
    leftoverType: {
      type: String,
      enum: ['Reusable Remnant', 'Scrap', 'Exact Fit'],
      default: 'Exact Fit',
    },
    manualOverrideStatus: { type: String, enum: ['reusable', 'non-usable'] },
    autoStatus: { type: String, enum: ['none', 'reusable', 'non-usable'] },
    createdBatchId: { type: Schema.Types.ObjectId, ref: 'Batch' },
    createdBatchNo: { type: String, trim: true },
    createdCutPieceId: { type: Schema.Types.ObjectId, ref: 'CuttingStock' },
    createdCutPieceCode: { type: String, trim: true },
  },
  { _id: false }
);

const CuttingJobSchema = new Schema<ICuttingJob>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    jobNumber: { type: String, required: true, trim: true },
    jobDate: { type: Date, default: Date.now, index: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', index: true },
    customerName: { type: String, trim: true },
    referenceNo: { type: String, trim: true },
    isManualMode: { type: Boolean, default: false },
    quotationId: { type: Schema.Types.ObjectId, ref: 'Quotation' },
    invoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice' },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', index: true },
    materialName: { type: String, required: true, trim: true },
    materialCategory: { type: String, trim: true },
    inputUnit: { type: String, enum: ['mm', 'cm', 'm', 'in', 'ft'], default: 'ft' },
    displayUnit: { type: String, enum: ['mm', 'cm', 'm', 'in', 'ft'], default: 'ft' },
    precision: { type: Number, default: 2, min: 0, max: 4 },
    kerfMm: { type: Number, default: 3, min: 0 },
    reusableThresholdMm: { type: Number, default: 914.4, min: 0 },
    prioritizeRemnants: { type: Boolean, default: true },
    isManuallyAdjusted: { type: Boolean, default: false },
    stocks: {
      type: [
        {
          id: { type: String },
          sourceType: { type: String, enum: ['Remnant', 'NewStock'], required: true },
          productId: { type: Schema.Types.ObjectId, ref: 'Product' },
          productName: { type: String, trim: true },
          batchId: { type: Schema.Types.ObjectId, ref: 'Batch' },
          batchNo: { type: String, trim: true },
          cutPieceId: { type: Schema.Types.ObjectId, ref: 'CuttingStock' },
          cuttingStockId: { type: Schema.Types.ObjectId, ref: 'CuttingStock' },
          stockCode: { type: String, trim: true },
          lengthMm: { type: Number, required: true, min: 0 },
          rawInput: { type: String, trim: true },
          quantity: { type: Number, required: true, min: 1 },
          unitCost: { type: Number, default: 0, min: 0 },
          storageLocation: { type: String, trim: true },
        },
      ],
      default: [],
    },
    requirements: {
      type: [
        {
          id: { type: String },
          label: { type: String, trim: true },
          rawInput: { type: String, trim: true },
          lengthMm: { type: Number, required: true, min: 0 },
          quantity: { type: Number, required: true, min: 1 },
        },
      ],
      default: [],
    },
    stockPlan: { type: [CuttingPlanPieceSchema], default: [] },
    unfulfilledCuts: {
      type: [
        {
          cutId: { type: String, required: true },
          label: { type: String, trim: true, default: '' },
          lengthMm: { type: Number, required: true },
          quantity: { type: Number, required: true },
          reason: { type: String, trim: true, default: '' },
        },
      ],
      default: [],
    },
    summary: {
      type: {
        totalStockConsumedMm: { type: Number, default: 0 },
        totalStockPiecesUsed: { type: Number, default: 0 },
        totalNewStockPieces: { type: Number, default: 0 },
        totalRemnantsReused: { type: Number, default: 0 },
        totalRequiredCutLengthMm: { type: Number, default: 0 },
        totalAssignedCutLengthMm: { type: Number, default: 0 },
        totalCutsCompleted: { type: Number, default: 0 },
        totalKerfLossMm: { type: Number, default: 0 },
        totalCuttingOperations: { type: Number, default: 0 },
        totalReusableRemnantMm: { type: Number, default: 0 },
        reusablePiecesCount: { type: Number, default: 0 },
        totalScrapMm: { type: Number, default: 0 },
        nonUsablePiecesCount: { type: Number, default: 0 },
        totalWastageMm: { type: Number, default: 0 },
        utilizationPct: { type: Number, default: 0 },
        effectiveUtilizationPct: { type: Number, default: 0 },
        wastagePct: { type: Number, default: 0 },
        estimatedStockCost: { type: Number, default: 0 },
        unusedStockMm: { type: Number, default: 0 },
        unusedStockPiecesCount: { type: Number, default: 0 },
        totalSelectedStockMm: { type: Number, default: 0 },
      },
      required: true,
    },
    isComplete: { type: Boolean, default: true },
    status: {
      type: String,
      enum: ['Draft', 'Confirmed', 'Cancelled'],
      default: 'Draft',
      index: true,
    },
    isInventoryDeducted: { type: Boolean, default: false },
    confirmedAt: { type: Date },
    confirmedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    cancelledAt: { type: Date },
    cancelledBy: { type: Schema.Types.ObjectId, ref: 'User' },
    notes: { type: String, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

CuttingJobSchema.index({ businessId: 1, jobNumber: 1 }, { unique: true });

export default mongoose.models.CuttingJob ||
  mongoose.model<ICuttingJob>('CuttingJob', CuttingJobSchema);
