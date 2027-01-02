import mongoose, { Document, Schema } from 'mongoose';

export interface IBusiness extends Document {
  businessGroupId?: string;
  financialYearLabel?: string;
  businessName: string;
  ownerName: string;
  gstin?: string;
  pan?: string;
  mobile: string;
  email: string;
  address: {
    street?: string;
    city?: string;
    state?: string;
    pinCode?: string;
  };
  businessType: 'Retail' | 'Wholesale' | 'Service' | 'Medical' | 'Manufacturing' | 'Other';
  logo?: string;
  financialYearStart: number;
  invoicePrefix: string;
  invoiceCounter: number;
  quotationCounter: number;
  nonGstQuotationCounter: number;
  quotationPrefix?: string;
  nonGstQuotationPrefix?: string;
  nonGstInvoicePrefix: string;
  nonGstInvoiceCounter: number;
  purchaseOrderPrefix?: string;
  purchaseOrderCounter: number;
  salesReturnPrefix?: string;
  salesReturnCounter: number;
  purchaseReturnPrefix?: string;
  purchaseReturnCounter: number;
  bankDetails?: {
    bankName?: string;
    accountNumber?: string;
    ifsc?: string;
    upiId?: string;
    branch?: string;
  };
  termsAndConditions?: string;
  invoiceTemplate: 'A4' | 'POS';
  printColorTheme?: string;
  stampStyle?: 'none' | 'round-all' | 'round-logo' | 'round-business' | 'rect-owner';
  stampColor?: string;
  whatsappMessages?: {
    mode?: 'append' | 'replace';
    commonMessage?: string;
    invoice?: string;
    quotation?: string;
    estimation?: string;
    ledger?: string;
    salesReturn?: string;
  };
  isCompositionScheme: boolean;
  productGroups: string[];
  productBrands: string[];
  productCategories: {
    name: string;
    brands: {
      name: string;
      groups: {
        name: string;
        subGroups: string[];
      }[];
    }[];
  }[];
  units: string[];
  expenseCategories: string[];
  holidays: {
    date: Date;
    name: string;
  }[];
  discountSchemes: {
    _id?: mongoose.Types.ObjectId;
    name: string;
    type: 'PERCENTAGE' | 'FLAT';
    value: number;
    isActive: boolean;
  }[];
  inventorySequencing: 'FIFO' | 'FEFO' | 'LIFO';
  documentSequences: Map<string, {
    nextNumber: number;
    format: string;
    resetMonthly: boolean;
  }>;
  enableManufacturing: boolean;
  enableActualQty: boolean;
  allowNegativeStock?: boolean;
  cuttingOptimizerSettings?: {
    defaultUnit: 'mm' | 'cm' | 'm' | 'in' | 'ft';
    defaultPrecision: number;
    defaultKerfMm: number;
    reusableThresholdMm: number;
    quickStockPresets?: string[];
    categoryDefaults: Array<{
      category: string;
      defaultUnit: 'mm' | 'cm' | 'm' | 'in' | 'ft';
      precision: number;
      defaultKerfMm: number;
      reusableThresholdMm: number;
    }>;
  };
  cutPieceSettings?: {
    unitSettings: {
      cloth: { in: boolean; ft: boolean; mtr: boolean; sqft: boolean; cm?: boolean };
      area: { ft: boolean; sqft: boolean; sqmtr: boolean };
      track: { in: boolean; mtr: boolean };
      cushion: { ft: boolean; cm: boolean };
    };
    customShades: Array<{
      code: string;
      name: string;
      hex: string;
      group: 'neutral' | 'warm' | 'cool';
    }>;
  };
  cashInHand: number;
  defaultInvoiceTaxType?: 'GST' | 'NON-GST' | 'ASK';
  defaultQuotationTaxType?: 'GST' | 'NON-GST' | 'ASK';
  defaultPurchaseTaxType?: 'GST' | 'Non-GST' | 'ASK';
  defaultPrintInvoiceDescription?: boolean;
  defaultPrintQuotationDescription?: boolean;
  defaultPlaceOfSupply?: string;
  emailSettings?: {
    enabled?: boolean;
    provider?: 'gmail' | 'outlook' | 'zoho' | 'custom';
    host?: string;
    port?: number;
    secure?: boolean;
    user?: string;
    encryptedPassword?: string;
    fromName?: string;
    replyTo?: string;
  };
  emailMessages?: {
    mode?: 'append' | 'replace';
    commonSubject?: string;
    commonMessage?: string;
    invoice?: string;
    quotation?: string;
    estimation?: string;
    ledger?: string;
    salesReturn?: string;
  };
  isLocked: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const BusinessSchema = new Schema<IBusiness>(
  {
    businessGroupId: { type: String, trim: true },
    financialYearLabel: { type: String, trim: true },
    businessName: { type: String, required: true, trim: true },
    ownerName: { type: String, required: true, trim: true },
    gstin: { type: String, trim: true, sparse: true },
    pan: { type: String, trim: true },
    mobile: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    address: {
      street: String,
      city: String,
      state: String,
      pinCode: String,
    },
    businessType: {
      type: String,
      enum: ['Retail', 'Wholesale', 'Service', 'Medical', 'Manufacturing', 'Other'],
      default: 'Retail',
    },
    logo: String,
    financialYearStart: { type: Number, default: 4 }, // April
    invoicePrefix: { type: String, default: 'INV' },
    invoiceCounter: { type: Number, default: 0 },
    quotationCounter: { type: Number, default: 0 },
    nonGstQuotationCounter: { type: Number, default: 0 },
    quotationPrefix: { type: String, default: 'QTN' },
    nonGstQuotationPrefix: { type: String, default: 'NON-GST-QTN' },
    nonGstInvoicePrefix: { type: String, default: 'NON-GST' },
    nonGstInvoiceCounter: { type: Number, default: 0 },
    purchaseOrderPrefix: { type: String, default: 'PO' },
    purchaseOrderCounter: { type: Number, default: 0 },
    salesReturnPrefix: { type: String, default: 'CRN' },
    salesReturnCounter: { type: Number, default: 0 },
    purchaseReturnPrefix: { type: String, default: 'DBN' },
    purchaseReturnCounter: { type: Number, default: 0 },
    bankDetails: {
      bankName: String,
      accountNumber: String,
      ifsc: String,
      upiId: String,
      branch: String,
    },
    termsAndConditions: { type: String, default: '' },
    invoiceTemplate: { type: String, enum: ['A4', 'POS'], default: 'A4' },
    printColorTheme: { type: String, default: 'classic-navy' },
    stampStyle: {
      type: String,
      enum: ['none', 'round-all', 'round-logo', 'round-business', 'rect-owner'],
      default: 'none',
    },
    stampColor: { type: String, default: 'navy' },
    whatsappMessages: {
      mode: { type: String, enum: ['append', 'replace'], default: 'append' },
      commonMessage: { type: String, default: '' },
      invoice: { type: String, default: '' },
      quotation: { type: String, default: '' },
      estimation: { type: String, default: '' },
      ledger: { type: String, default: '' },
      salesReturn: { type: String, default: '' },
    },
    isCompositionScheme: { type: Boolean, default: false },
    productGroups: {
      type: [String],
      default: ['Electronics', 'Clothing', 'Food', 'Beverages', 'Medicine', 'Cosmetics', 'Furniture', 'Tools', 'Stationery', 'Other']
    },
    productBrands: {
      type: [String],
      default: ['Generic', 'Local', 'Imported', 'Premium']
    },
    productCategories: {
      type: [{
        name: { type: String, required: true },
        brands: [{
          name: { type: String, required: true },
          groups: [{
            name: { type: String, required: true },
            subGroups: [String]
          }]
        }]
      }],
      default: []
    },
    units: {
      type: [String],
      default: ['Nos', 'Kg', 'Ltr', 'Box', 'Pcs', 'Mtr']
    },
    expenseCategories: {
      type: [String],
      default: ['Rent', 'Salary', 'Electricity', 'Water', 'Office Supplies', 'Travel', 'Marketing']
    },
    holidays: {
      type: [{
        date: { type: Date, required: true },
        name: { type: String, required: true }
      }],
      default: []
    },
    discountSchemes: {
      type: [{
        name: { type: String, required: true },
        type: { type: String, enum: ['PERCENTAGE', 'FLAT'], required: true },
        value: { type: Number, required: true },
        isActive: { type: Boolean, default: true }
      }],
      default: []
    },
    inventorySequencing: {
      type: String,
      enum: ['FIFO', 'FEFO', 'LIFO'],
      default: 'FIFO'
    },
    defaultInvoiceTaxType: {
      type: String,
      enum: ['GST', 'NON-GST', 'ASK'],
      default: 'ASK'
    },
    defaultQuotationTaxType: {
      type: String,
      enum: ['GST', 'NON-GST', 'ASK'],
      default: 'GST'
    },
    defaultPurchaseTaxType: {
      type: String,
      enum: ['GST', 'Non-GST', 'ASK'],
      default: 'GST'
    },
    defaultPrintInvoiceDescription: { type: Boolean, default: false },
    defaultPrintQuotationDescription: { type: Boolean, default: false },
    defaultPlaceOfSupply: { type: String, default: 'Gujarat' },
    documentSequences: {
      type: Map,
      of: new Schema({
        nextNumber: { type: Number, default: 1 },
        format: { type: String, default: 'SEQ' },
        resetMonthly: { type: Boolean, default: false }
      }, { _id: false }),
      default: {}
    },
    enableManufacturing: { type: Boolean, default: false },
    enableActualQty: { type: Boolean, default: false },
    allowNegativeStock: { type: Boolean, default: false },
    cuttingOptimizerSettings: {
      type: {
        defaultUnit: { type: String, enum: ['mm', 'cm', 'm', 'in', 'ft'], default: 'ft' },
        defaultPrecision: { type: Number, default: 2, min: 0, max: 4 },
        defaultKerfMm: { type: Number, default: 3, min: 0 },
        reusableThresholdMm: { type: Number, default: 914.4, min: 0 },
        quickStockPresets: { type: [String], default: ['12 ft', '15 ft', '16 ft'] },
        categoryDefaults: {
          type: [{
            category: { type: String, required: true, trim: true },
            defaultUnit: { type: String, enum: ['mm', 'cm', 'm', 'in', 'ft'], default: 'ft' },
            precision: { type: Number, default: 2, min: 0, max: 4 },
            defaultKerfMm: { type: Number, default: 3, min: 0 },
            reusableThresholdMm: { type: Number, default: 914.4, min: 0 },
          }],
          default: [],
        },
      },
      default: {
        defaultUnit: 'ft',
        defaultPrecision: 2,
        defaultKerfMm: 3,
        reusableThresholdMm: 914.4,
        quickStockPresets: ['12 ft', '15 ft', '16 ft'],
        categoryDefaults: [],
      },
    },
    cutPieceSettings: {
      type: {
        unitSettings: {
          cloth: {
            in: { type: Boolean, default: true },
            ft: { type: Boolean, default: true },
            mtr: { type: Boolean, default: true },
            sqft: { type: Boolean, default: true },
            cm: { type: Boolean, default: false },
          },
          area: {
            ft: { type: Boolean, default: true },
            sqft: { type: Boolean, default: true },
            sqmtr: { type: Boolean, default: false },
          },
          track: {
            in: { type: Boolean, default: true },
            mtr: { type: Boolean, default: true },
          },
          cushion: {
            ft: { type: Boolean, default: true },
            cm: { type: Boolean, default: true },
          },
        },
        customShades: {
          type: [{
            code: { type: String, required: true, trim: true },
            name: { type: String, required: true, trim: true },
            hex: { type: String, required: true, trim: true },
            group: { type: String, enum: ['neutral', 'warm', 'cool'], default: 'neutral' },
          }],
          default: [],
        },
      },
      default: {
        unitSettings: {
          cloth: { ft: true, in: true, cm: false },
          area: { ft: true, sqft: true, sqmtr: false },
          track: { in: true, mtr: true },
          cushion: { ft: true, cm: true },
        },
        customShades: [],
      },
    },
    cashInHand: { type: Number, default: 0 },
    emailSettings: {
      enabled: { type: Boolean, default: false },
      provider: { type: String, enum: ['gmail', 'outlook', 'zoho', 'custom'], default: 'gmail' },
      host: { type: String, default: 'smtp.gmail.com', trim: true },
      port: { type: Number, default: 465 },
      secure: { type: Boolean, default: true },
      user: { type: String, default: '', trim: true },
      encryptedPassword: { type: String, default: '' },
      fromName: { type: String, default: '', trim: true },
      replyTo: { type: String, default: '', trim: true },
    },
    emailMessages: {
      mode: { type: String, enum: ['append', 'replace'], default: 'append' },
      commonSubject: { type: String, default: '' },
      commonMessage: { type: String, default: '' },
      invoice: { type: String, default: '' },
      quotation: { type: String, default: '' },
      estimation: { type: String, default: '' },
      ledger: { type: String, default: '' },
      salesReturn: { type: String, default: '' },
    },
    isLocked: { type: Boolean, default: false }
  },
  { timestamps: true }
);

export default mongoose.model<IBusiness>('Business', BusinessSchema);

