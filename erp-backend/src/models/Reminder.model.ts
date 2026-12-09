import mongoose, { Document, Schema } from 'mongoose';

export interface IReminder extends Document {
  businessId: mongoose.Types.ObjectId;
  createdBy: mongoose.Types.ObjectId;
  title: string;
  reminderDate: string; // YYYY-MM-DD local calendar date
  reminderTime: string; // HH:mm 24-hour format
  partyType: 'Customer' | 'Supplier' | 'Bill' | 'General';
  partyName?: string;
  category: string;
  amount?: number;
  consumerNo?: string;
  quotationId?: mongoose.Types.ObjectId;
  quotationNumber?: string;
  salesperson?: string;
  recurrence: 'none' | 'monthly' | 'quarterly' | 'yearly';
  notes?: string;
  ringtone: 'chime' | 'bell' | 'alert';
  status: 'pending' | 'done';
  completedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const ReminderSchema = new Schema<IReminder>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true },
    reminderDate: { type: String, required: true, trim: true, index: true },
    reminderTime: { type: String, default: '09:00', trim: true },
    partyType: { type: String, enum: ['Customer', 'Supplier', 'Bill', 'General'], default: 'General' },
    partyName: { type: String, trim: true },
    category: { type: String, default: 'General', trim: true },
    amount: { type: Number, min: 0 },
    consumerNo: { type: String, trim: true },
    quotationId: { type: Schema.Types.ObjectId, ref: 'Quotation' },
    quotationNumber: { type: String, trim: true },
    salesperson: { type: String, trim: true },
    recurrence: { type: String, enum: ['none', 'monthly', 'quarterly', 'yearly'], default: 'none' },
    notes: { type: String, trim: true },
    ringtone: { type: String, enum: ['chime', 'bell', 'alert'], default: 'chime' },
    status: { type: String, enum: ['pending', 'done'], default: 'pending', index: true },
    completedAt: { type: Date },
  },
  { timestamps: true }
);

ReminderSchema.index({ businessId: 1, status: 1, reminderDate: 1, reminderTime: 1 });
ReminderSchema.index(
  { businessId: 1, quotationId: 1 },
  { unique: true, partialFilterExpression: { quotationId: { $exists: true, $type: 'objectId' } } }
);

export default mongoose.model<IReminder>('Reminder', ReminderSchema);
