import mongoose, { Document, Schema } from 'mongoose';

export type StatementMatchStatus = 'Unmatched' | 'Suggested' | 'Matched' | 'Rejected';

export interface IBankStatementEntry extends Document {
  businessId: mongoose.Types.ObjectId;
  importBatchId: string;
  transactionDate: Date;
  utrNumber?: string;
  description: string;
  amount: number;
  upiAccount: string;
  statementHash: string;
  status: StatementMatchStatus;
  matchedPaymentId?: mongoose.Types.ObjectId | null;
  suggestedPaymentId?: mongoose.Types.ObjectId | null;
  suggestionScore?: number;
  suggestionReason?: string;
  importedBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const BankStatementEntrySchema = new Schema<IBankStatementEntry>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    importBatchId: { type: String, required: true, index: true },
    transactionDate: { type: Date, required: true, index: true },
    utrNumber: { type: String, trim: true, index: true },
    description: { type: String, default: '' },
    amount: { type: Number, required: true, min: 0 },
    upiAccount: { type: String, default: 'Bank Statement' },
    statementHash: { type: String, required: true },
    status: {
      type: String,
      enum: ['Unmatched', 'Suggested', 'Matched', 'Rejected'],
      default: 'Unmatched',
      index: true,
    },
    matchedPaymentId: { type: Schema.Types.ObjectId, ref: 'PaymentTransaction', default: null },
    suggestedPaymentId: { type: Schema.Types.ObjectId, ref: 'PaymentTransaction', default: null },
    suggestionScore: { type: Number, default: 0 },
    suggestionReason: { type: String },
    importedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

BankStatementEntrySchema.index({ businessId: 1, statementHash: 1 }, { unique: true });

export default mongoose.models.BankStatementEntry ||
  mongoose.model<IBankStatementEntry>('BankStatementEntry', BankStatementEntrySchema);
