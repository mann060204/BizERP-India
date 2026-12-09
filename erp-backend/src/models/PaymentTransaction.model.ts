import mongoose, { Document, Schema } from 'mongoose';

export type UpiReconciliationStatus = 'Matched' | 'Unmatched' | 'Pending Verification';
export type UpiMatchConfidence = 'exact_utr' | 'partial_utr' | 'amount_date' | 'manual' | null;

export interface IPaymentTransaction extends Document {
  businessId: mongoose.Types.ObjectId;
  customerId?: mongoose.Types.ObjectId;
  customerName: string;
  invoiceId?: mongoose.Types.ObjectId;
  invoiceNumber?: string;
  receiptNumber?: string;
  paymentDate: Date;
  amount: number;
  paymentMode: string;
  upiApp?: string;
  bankId?: mongoose.Types.ObjectId;
  upiAccountName?: string;
  utrNumber?: string;
  receivedByUserId?: mongoose.Types.ObjectId;
  receivedByName: string;
  reconciliationStatus: UpiReconciliationStatus;
  matchedStatementId?: mongoose.Types.ObjectId;
  matchConfidence?: UpiMatchConfidence;
  matchReason?: string;
  reconciledBy?: mongoose.Types.ObjectId;
  reconciledByName?: string;
  reconciledAt?: Date;
  notes?: string;
  source: 'Invoice' | 'QuickPayment' | 'CustomerLedger' | 'LegacyBackfill';
  sourceKey?: string;
  createdAt: Date;
  updatedAt: Date;
}

const PaymentTransactionSchema = new Schema<IPaymentTransaction>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', index: true },
    customerName: { type: String, required: true, default: 'Cash Customer' },
    invoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice', index: true },
    invoiceNumber: { type: String, trim: true, index: true },
    receiptNumber: { type: String, trim: true },
    paymentDate: { type: Date, required: true, default: Date.now, index: true },
    amount: { type: Number, required: true, min: 0 },
    paymentMode: { type: String, required: true, default: 'UPI' },
    upiApp: { type: String, trim: true, default: 'Shop QR' },
    bankId: { type: Schema.Types.ObjectId, ref: 'Account' },
    upiAccountName: { type: String, trim: true, default: 'Shop QR' },
    utrNumber: { type: String, trim: true, index: true },
    receivedByUserId: { type: Schema.Types.ObjectId, ref: 'User' },
    receivedByName: { type: String, default: 'Staff' },
    reconciliationStatus: {
      type: String,
      enum: ['Matched', 'Unmatched', 'Pending Verification'],
      default: 'Pending Verification',
      index: true,
    },
    matchedStatementId: { type: Schema.Types.ObjectId, ref: 'BankStatementEntry', default: null },
    matchConfidence: {
      type: String,
      enum: ['exact_utr', 'partial_utr', 'amount_date', 'manual'],
      default: null,
    },
    matchReason: { type: String, trim: true },
    reconciledBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reconciledByName: { type: String },
    reconciledAt: { type: Date },
    notes: { type: String, trim: true },
    source: {
      type: String,
      enum: ['Invoice', 'QuickPayment', 'CustomerLedger', 'LegacyBackfill'],
      default: 'Invoice',
    },
    sourceKey: { type: String, trim: true },
  },
  { timestamps: true }
);

PaymentTransactionSchema.index({ businessId: 1, paymentDate: -1 });
PaymentTransactionSchema.index({ businessId: 1, sourceKey: 1 }, { unique: true, sparse: true });

export default mongoose.models.PaymentTransaction ||
  mongoose.model<IPaymentTransaction>('PaymentTransaction', PaymentTransactionSchema);
