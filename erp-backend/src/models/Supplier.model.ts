import mongoose, { Document, Schema } from 'mongoose';

export interface ISupplier extends Document {
  businessId: mongoose.Types.ObjectId;
  name: string;
  partyCode?: string;
  category?: string;
  mobile?: string;
  mobileCode?: string;
  sameWhatsapp?: boolean;
  email?: string;
  gstin?: string;
  pan?: string;
  stateCode?: string;
  address?: { street?: string; city?: string; state?: string; pinCode?: string; country?: string };
  shippingAddress?: { street?: string; city?: string; state?: string; pinCode?: string; country?: string; sameAsBilling?: boolean };
  openingBalance: number;
  currentBalance: number;
  balanceType?: 'Debit' | 'Credit';
  contactPerson?: string;
  contactPersonNumber?: string;
  contactPersonCode?: string;
  note?: string;
  bankDetails?: {
    accountHolderName?: string;
    bankName?: string;
    accountNumber?: string;
    ifsc?: string;
    branchName?: string;
    upiId?: string;
  };
  creditLimit?: number;
  creditDays?: number;
  creditAllowed?: boolean;
  priceCategory?: string;
  gstType?: string;
  tradeName?: string;
  phoneNo?: string;
  tdsApplicable?: boolean;
  tdsSection?: string;
  msmeRegistered?: boolean;
  udyamNo?: string;
  msmeCategory?: string;
  documentType?: string;
  documentNo?: string;
  kycDocument?: { fileName?: string; mimeType?: string; dataUrl?: string };
  dob?: Date;
  anniversary?: Date;
  photo?: string;
  tags?: string[];
  accountStatus?: 'ACTIVE' | 'DISABLED';
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const SupplierSchema = new Schema<ISupplier>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    name: { type: String, required: true, trim: true },
    partyCode: { type: String, trim: true },
    category: { type: String, trim: true, default: 'Fabric & Upholstery' },
    mobile: { type: String, trim: true },
    mobileCode: { type: String, default: '+91' },
    sameWhatsapp: { type: Boolean, default: true },
    email: { type: String, lowercase: true, trim: true },
    gstin: { type: String, trim: true },
    pan: { type: String, trim: true },
    stateCode: { type: String, trim: true },
    address: {
      street: String, city: String, state: String, pinCode: String, country: { type: String, default: 'India' }
    },
    shippingAddress: {
      street: String,
      city: String,
      state: String,
      pinCode: String,
      country: { type: String, default: 'India' },
      sameAsBilling: { type: Boolean, default: true },
    },
    openingBalance: { type: Number, default: 0 },
    currentBalance: { type: Number, default: 0 },
    balanceType: { type: String, enum: ['Debit', 'Credit'], default: 'Credit' },
    contactPerson: { type: String, trim: true },
    contactPersonNumber: { type: String, trim: true },
    contactPersonCode: { type: String, default: '+91' },
    note: { type: String },
    bankDetails: {
      accountHolderName: String,
      bankName: String,
      accountNumber: String,
      ifsc: String,
      branchName: String,
      upiId: String,
    },
    tags: [String],
    creditLimit: { type: Number, default: 0 },
    creditDays: { type: Number, default: 30 },
    creditAllowed: { type: Boolean, default: true },
    priceCategory: { type: String, default: 'Retail' },
    gstType: String,
    tradeName: String,
    phoneNo: String,
    tdsApplicable: { type: Boolean, default: false },
    tdsSection: { type: String, default: '194Q' },
    msmeRegistered: { type: Boolean, default: false },
    udyamNo: { type: String, trim: true },
    msmeCategory: { type: String, default: 'Micro' },
    documentType: String,
    documentNo: String,
    kycDocument: {
      fileName: String,
      mimeType: String,
      dataUrl: String,
    },
    dob: Date,
    anniversary: Date,
    photo: String,
    accountStatus: { type: String, enum: ['ACTIVE', 'DISABLED'], default: 'ACTIVE' },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export default mongoose.model<ISupplier>('Supplier', SupplierSchema);

