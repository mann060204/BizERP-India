import mongoose, { Document, Schema } from 'mongoose';

export interface ILineItem {
  productId?: mongoose.Types.ObjectId;
  productName: string;
  printName?: string;
  hsnCode?: string;
  batchId?: mongoose.Types.ObjectId;
  batchNo?: string;
  batches?: { batchId?: mongoose.Types.ObjectId; batchNo: string; quantity: number }[];
  tag?: string;
  description?: string;
  quantity: number;
  actualQty?: number;
  unit: string;
  rate: number;
  mrp?: number;
  discount: number;
  discountAmount?: number;
  discountType?: 'percentage' | 'amount';
  enteredUnit?: string;
  convertedQty?: number;
  conversionRateUsed?: number;
  taxableAmount: number;
  gstRate: number;
  cess?: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalAmount: number;
}

export interface IQuotation extends Document {
  businessId: mongoose.Types.ObjectId;
  quotationNumber: string;
  quotationType: 'GST' | 'NON-GST';
  quotationDate: Date;
  dueDate?: Date;
  shippingAddress?: string;
  customerId?: mongoose.Types.ObjectId;
  customerSnapshot: { name: string; gstin?: string; address?: string; mobile?: string };
  placeOfSupply: string;
  isInterState: boolean;
  lineItems: ILineItem[];
  subtotal: number;
  totalDiscount: number;
  discountAmount?: number;
  totalTaxableAmount: number;
  totalCGST: number;
  totalSGST: number;
  totalIGST: number;
  totalGST: number;
  grandTotal: number;
  shippingCharge: number;
  shippingGstRate: number;
  status: 'Draft' | 'Sent' | 'Accepted' | 'Rejected' | 'Invoiced' | 'Converted' | 'Cancelled';
  convertedInvoiceId?: mongoose.Types.ObjectId;
  convertedInvoiceNumber?: string;
  convertedAt?: Date;
  convertedBy?: mongoose.Types.ObjectId;
  convertedByName?: string;
  lostReason?: 'Rate High' | 'Design Not Available' | 'Customer Postponed' | 'Bought Elsewhere' | 'Other';
  lostRemarks?: string;
  lostAt?: Date;
  followUpDate?: Date;
  followUpStatus?: 'Pending' | 'Scheduled' | 'Completed';
  followUpRemarks?: string;
  notes?: string;
  remarks?: string;
  deliveryTerms?: string;
  termsAndConditions?: string;
  billTo: 'Cash' | 'Customer';
  contactNo?: string;
  soldBy?: string;
  txnId?: string;
  isReverseCharge: boolean;
  printDescription?: boolean;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const LineItemSchema = new Schema<ILineItem>({
  productId: { type: Schema.Types.ObjectId, ref: 'Product' },
  productName: { type: String, required: true },
  printName: String,
  hsnCode: String,
  batchId: { type: Schema.Types.ObjectId, ref: 'Batch' },
  batchNo: String,
  batches: [{
    batchId: { type: Schema.Types.ObjectId, ref: 'Batch' },
    batchNo: { type: String, required: true },
    quantity: { type: Number, required: true }
  }],
  tag: String,
  description: String,
  quantity: { type: Number, required: true },
  actualQty: { type: Number, default: null },
  unit: { type: String, default: 'Nos' },
  rate: { type: Number, required: true },
  mrp: { type: Number, default: 0 },
  discount: { type: Number, default: 0 },
  discountAmount: { type: Number, default: 0 },
  discountType: { type: String, enum: ['percentage', 'amount'], default: 'percentage' },
  enteredUnit: String,
  convertedQty: Number,
  conversionRateUsed: Number,
  taxableAmount: { type: Number, required: true },
  gstRate: { type: Number, default: 18 },
  cess: { type: Number, default: 0 },
  cgst: { type: Number, default: 0 },
  sgst: { type: Number, default: 0 },
  igst: { type: Number, default: 0 },
  totalAmount: { type: Number, required: true },
}, { _id: false });

const InvoiceSchema = new Schema<IQuotation>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    quotationNumber: { type: String, required: true, index: true },
    quotationType: { type: String, enum: ['GST', 'NON-GST'], default: 'GST' },
    quotationDate: { type: Date, required: true, index: true, default: Date.now },
    dueDate: { type: Date },
    shippingAddress: { type: String },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', index: true },
    customerSnapshot: {
      name: { type: String, required: true },
      gstin: String,
      address: String,
      mobile: String,
    },
    placeOfSupply: { type: String, default: '' },
    isInterState: { type: Boolean, default: false },
    lineItems: [LineItemSchema],
    subtotal: { type: Number, default: 0 },
    totalDiscount: { type: Number, default: 0 },
    discountAmount: { type: Number, default: 0 },
    totalTaxableAmount: { type: Number, default: 0 },
    totalCGST: { type: Number, default: 0 },
    totalSGST: { type: Number, default: 0 },
    totalIGST: { type: Number, default: 0 },
    totalGST: { type: Number, default: 0 },
    grandTotal: { type: Number, default: 0 },
    shippingCharge: { type: Number, default: 0 },
    shippingGstRate: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['Draft', 'Sent', 'Accepted', 'Rejected', 'Invoiced', 'Converted', 'Cancelled'],
      default: 'Draft',
    },
    convertedInvoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice', default: null },
    convertedInvoiceNumber: { type: String, trim: true },
    convertedAt: { type: Date },
    convertedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    convertedByName: { type: String, trim: true },
    lostReason: {
      type: String,
      enum: ['Rate High', 'Design Not Available', 'Customer Postponed', 'Bought Elsewhere', 'Other'],
    },
    lostRemarks: { type: String, trim: true },
    lostAt: { type: Date },
    followUpDate: { type: Date },
    followUpStatus: { type: String, enum: ['Pending', 'Scheduled', 'Completed'], default: 'Pending' },
    followUpRemarks: { type: String, trim: true },
    notes: String,
    remarks: String,
    deliveryTerms: String,
    termsAndConditions: String,
    billTo: { type: String, enum: ['Cash', 'Customer'], default: 'Customer' },
    contactNo: String,
    soldBy: String,
    txnId: String,
    isReverseCharge: { type: Boolean, default: false },
    printDescription: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

export default mongoose.model<IQuotation>('Quotation', InvoiceSchema);

