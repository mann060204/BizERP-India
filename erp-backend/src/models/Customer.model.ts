import mongoose, { Document, Schema } from 'mongoose';

export interface ICustomer extends Document {
  businessId: mongoose.Types.ObjectId;
  name: string;
  partyCode?: string;
  category?: string;
  customerType?: string;
  mobile?: string;
  mobileCode?: string;
  sameWhatsapp?: boolean;
  whatsappNumber?: string;
  salesperson?: string;
  customerSince?: Date;
  email?: string;
  gstin?: string;
  stateCode?: string;
  billingAddress?: { street?: string; city?: string; state?: string; pinCode?: string; country?: string };
  shippingAddress?: { street?: string; city?: string; state?: string; pinCode?: string; country?: string; sameAsBilling?: boolean };
  panNo?: string;
  gstType?: string;
  tradeName?: string;
  phoneNo?: string;
  contactPerson?: string;
  contactPersonNumber?: string;
  contactPersonCode?: string;
  balanceType?: 'Debit' | 'Credit';
  tdsApplicable?: boolean;
  tdsSection?: string;
  msmeRegistered?: boolean;
  udyamNo?: string;
  msmeCategory?: string;
  bankDetails?: {
    accountHolderName?: string;
    bankName?: string;
    accountNumber?: string;
    ifsc?: string;
    branchName?: string;
    upiId?: string;
  };
  documentType?: string;
  documentNo?: string;
  kycDocument?: { fileName?: string; mimeType?: string; dataUrl?: string };
  dob?: Date;
  anniversary?: Date;
  creditAllowed: boolean;
  creditDays?: number;
  priceCategory?: string;
  remark?: string;
  creditLimit: number;
  openingBalance: number;
  currentBalance: number;
  tags?: string[];
  photo?: string;
  measurements?: Array<{
    id?: string;
    title: string;
    location?: string;
    date?: string;
    status?: string;
    theme?: string;
    windows?: string;
    fabric?: string;
    notes?: string;
  }>;
  activities?: Array<{
    title: string;
    meta?: string;
    color?: string;
    createdAt?: Date;
  }>;
  accountStatus?: 'ACTIVE' | 'DISABLED';
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const CustomerSchema = new Schema<ICustomer>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    name: { type: String, required: true, trim: true },
    partyCode: { type: String, trim: true },
    category: { type: String, trim: true, default: 'Regular' },
    customerType: { type: String, trim: true, default: 'Individual' },
    mobile: { type: String, trim: true },
    mobileCode: { type: String, default: '+91' },
    sameWhatsapp: { type: Boolean, default: true },
    whatsappNumber: { type: String, trim: true },
    salesperson: { type: String, trim: true },
    customerSince: { type: Date },
    email: { type: String, lowercase: true, trim: true },
    gstin: { type: String, trim: true },
    stateCode: { type: String, trim: true },
    billingAddress: {
      street: String, city: String, state: String, pinCode: String, country: { type: String, default: 'India' },
    },
    shippingAddress: {
      street: String,
      city: String,
      state: String,
      pinCode: String,
      country: { type: String, default: 'India' },
      sameAsBilling: { type: Boolean, default: true },
    },
    panNo: String,
    gstType: { type: String, default: 'Unregistered' },
    tradeName: String,
    phoneNo: String,
    contactPerson: { type: String, trim: true },
    contactPersonNumber: { type: String, trim: true },
    contactPersonCode: { type: String, default: '+91' },
    balanceType: { type: String, enum: ['Debit', 'Credit'], default: 'Debit' },
    tdsApplicable: { type: Boolean, default: false },
    tdsSection: { type: String, default: '194Q' },
    msmeRegistered: { type: Boolean, default: false },
    udyamNo: { type: String, trim: true },
    msmeCategory: { type: String, default: 'Micro' },
    bankDetails: {
      accountHolderName: String,
      bankName: String,
      accountNumber: String,
      ifsc: String,
      branchName: String,
      upiId: String,
    },
    documentType: String,
    documentNo: String,
    kycDocument: {
      fileName: String,
      mimeType: String,
      dataUrl: String,
    },
    dob: Date,
    anniversary: Date,
    creditAllowed: { type: Boolean, default: false },
    creditDays: { type: Number, default: 30 },
    priceCategory: { type: String, default: 'Retail' },
    remark: String,
    creditLimit: { type: Number, default: 0 },
    openingBalance: { type: Number, default: 0 },
    currentBalance: { type: Number, default: 0 },
    tags: [String],
    photo: String,
    measurements: [
      {
        id: String,
        title: { type: String, trim: true },
        location: { type: String, trim: true },
        date: { type: String, trim: true },
        status: { type: String, trim: true, default: 'Installed' },
        theme: { type: String, trim: true, default: 'living' },
        windows: { type: String, trim: true },
        fabric: { type: String, trim: true },
        notes: { type: String, trim: true },
      },
    ],
    activities: [
      {
        title: { type: String, trim: true },
        meta: { type: String, trim: true },
        color: { type: String, trim: true, default: 'blue' },
        createdAt: { type: Date, default: Date.now },
      },
    ],
    accountStatus: { type: String, enum: ['ACTIVE', 'DISABLED'], default: 'ACTIVE' },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export default mongoose.model<ICustomer>('Customer', CustomerSchema);
