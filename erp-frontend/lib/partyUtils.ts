export type PartyEntityType = 'supplier' | 'customer';

export interface IndianGstState {
  code: string;
  name: string;
}

export const INDIAN_GST_STATES: IndianGstState[] = [
  { code: '01', name: 'Jammu & Kashmir' },
  { code: '02', name: 'Himachal Pradesh' },
  { code: '03', name: 'Punjab' },
  { code: '04', name: 'Chandigarh' },
  { code: '05', name: 'Uttarakhand' },
  { code: '06', name: 'Haryana' },
  { code: '07', name: 'Delhi' },
  { code: '08', name: 'Rajasthan' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '10', name: 'Bihar' },
  { code: '11', name: 'Sikkim' },
  { code: '12', name: 'Arunachal Pradesh' },
  { code: '13', name: 'Nagaland' },
  { code: '14', name: 'Manipur' },
  { code: '15', name: 'Mizoram' },
  { code: '16', name: 'Tripura' },
  { code: '17', name: 'Meghalaya' },
  { code: '18', name: 'Assam' },
  { code: '19', name: 'West Bengal' },
  { code: '20', name: 'Jharkhand' },
  { code: '21', name: 'Odisha' },
  { code: '22', name: 'Chhattisgarh' },
  { code: '23', name: 'Madhya Pradesh' },
  { code: '24', name: 'Gujarat' },
  { code: '26', name: 'Dadra & Nagar Haveli and Daman & Diu' },
  { code: '27', name: 'Maharashtra' },
  { code: '29', name: 'Karnataka' },
  { code: '30', name: 'Goa' },
  { code: '31', name: 'Lakshadweep' },
  { code: '32', name: 'Kerala' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '34', name: 'Puducherry' },
  { code: '35', name: 'Andaman & Nicobar Islands' },
  { code: '36', name: 'Telangana' },
  { code: '37', name: 'Andhra Pradesh' },
  { code: '38', name: 'Ladakh' },
];

export const COUNTRY_CODES: Record<string, string> = {
  India: '+91',
  'United States': '+1',
  'United Kingdom': '+44',
  Canada: '+1',
  Australia: '+61',
  Singapore: '+65',
  'United Arab Emirates': '+971',
};

export const SUPPLIER_CATEGORIES = [
  'Fabric & Upholstery',
  'Blinds & Curtains',
  'Hardware & Tracks',
  'Mattress & Bedding',
  'Packaging',
  'Transport/Logistics',
  'Other',
];

export const CUSTOMER_CATEGORIES = [
  'Regular',
  'VIP',
  'Wholesale',
  'Walk-in',
  'Retail Buyer',
  'Interior Designer / Architect',
  'Contractor / Builder',
  'Corporate / Commercial',
  'Wholesale / Dealer',
  'Online / Marketplace',
  'Other',
];

export const CUSTOMER_TYPES = [
  'Individual',
  'Business',
  'Interior Designer',
  'Architect',
];

export const SALESPERSON_PRESETS = [
  'Rajesh Kumar',
  'Amit Patel',
  'Sneha Desai',
  'Vikram Mehta',
  'Walk-in / Direct',
];

export const PRICE_CATEGORIES = ['Retail', 'Wholesale', 'Distributor', 'Manufacturer', 'Custom'];

export const GST_TYPES = ['Unregistered', 'Regular', 'Composition', 'SEZ', 'Overseas'];

export const TDS_SECTIONS = [
  { value: '194Q', label: '194Q - Purchase of Goods (0.1%)' },
  { value: '194C', label: '194C - Contractors / Job Work (1% / 2%)' },
  { value: '194J', label: '194J - Professional Services (10%)' },
  { value: '194H', label: '194H - Commission / Brokerage (5%)' },
];

export const DOCUMENT_TYPES = [
  'Aadhaar Card',
  'PAN Card',
  'Shop Act / Gumasta',
  'Trade License',
  'Partnership Deed',
  'Passport',
  'Driving License',
];

export const CREDIT_DAYS_OPTIONS = [0, 7, 15, 30, 45, 60, 90];

export interface PartyFormState {
  name: string;
  tradeName: string;
  category: string;
  customerType?: string;
  partyCode: string;
  accountStatus: 'ACTIVE' | 'DISABLED';
  contactPersonName: string;
  mobile: string;
  mobileCode: string;
  sameWhatsapp: boolean;
  whatsappNumber?: string;
  salesperson?: string;
  customerSince?: string;
  contactPersonNumber: string;
  contactPersonCode: string;
  phoneNo: string;
  email: string;
  billingAddress: string;
  city: string;
  state: string;
  stateCode: string;
  pinCode: string;
  country: string;
  sameAsBilling: boolean;
  shippingAddress: string;
  shippingCity: string;
  shippingPin: string;
  gstType: string;
  gstin: string;
  panNo: string;
  tdsApplicable: boolean;
  tdsSection: string;
  msmeRegistered: boolean;
  udyamNo: string;
  msmeCategory: 'Micro' | 'Small' | 'Medium';
  balanceType: 'Debit' | 'Credit';
  openingBalance: number;
  priceCategory: string;
  creditAllowed: boolean;
  creditLimit: number;
  creditDays: number;
  accountHolderName: string;
  bankName: string;
  accountNumber: string;
  ifsc: string;
  branchName: string;
  upiId: string;
  documentType: string;
  documentNo: string;
  kycDocument?: { fileName?: string; mimeType?: string; dataUrl?: string };
  dobApplicable: boolean;
  dob: string;
  anniversaryApplicable: boolean;
  anniversary: string;
  remark: string;
}

export const getStateByCode = (code?: string): IndianGstState | undefined =>
  INDIAN_GST_STATES.find((s) => s.code === String(code || '').trim());

export const getStateByName = (name?: string): IndianGstState | undefined => {
  const clean = String(name || '').trim().toLowerCase();
  if (!clean) return undefined;
  return INDIAN_GST_STATES.find((s) => s.name.toLowerCase() === clean);
};

export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
export const UDYAM_REGEX = /^UDYAM-[A-Z]{2}-[0-9]{2}-[0-9]{7}$/;
export const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;

export function parseGstinDetails(raw: string): {
  cleaned: string;
  isValid: boolean;
  stateCode?: string;
  stateName?: string;
  pan?: string;
} {
  const cleaned = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15);
  if (!GSTIN_REGEX.test(cleaned)) {
    return { cleaned, isValid: false };
  }
  const stateCode = cleaned.substring(0, 2);
  const stateObj = getStateByCode(stateCode);
  const pan = cleaned.substring(2, 12);
  return {
    cleaned,
    isValid: true,
    stateCode: stateObj?.code,
    stateName: stateObj?.name,
    pan,
  };
}

export function formatUdyamNumber(raw: string): string {
  const str = String(raw || '').trim();
  if (!str) return '';
  let clean = str.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.startsWith('UDYAM')) clean = clean.substring(5);
  if (!clean) return '';
  let out = 'UDYAM';
  if (clean.length > 0) out += '-' + clean.substring(0, 2);
  if (clean.length > 2) out += '-' + clean.substring(2, 4);
  if (clean.length > 4) out += '-' + clean.substring(4, 11);
  return out;
}

export function generateDefaultPartyCode(entityType: PartyEntityType): string {
  const prefix = entityType === 'supplier' ? 'SUP' : 'CUST';
  const year = new Date().getFullYear();
  const rand = String(Math.floor(100 + Math.random() * 900));
  return `${prefix}-${year}-${rand}`;
}

export function createEmptyPartyForm(entityType: PartyEntityType): PartyFormState {
  return {
    name: '',
    tradeName: '',
    category: entityType === 'supplier' ? SUPPLIER_CATEGORIES[0] : CUSTOMER_CATEGORIES[0],
    customerType: 'Individual',
    partyCode: generateDefaultPartyCode(entityType),
    accountStatus: 'ACTIVE',
    contactPersonName: '',
    mobile: '',
    mobileCode: '+91',
    sameWhatsapp: true,
    whatsappNumber: '',
    salesperson: '',
    customerSince: new Date().toISOString().split('T')[0],
    contactPersonNumber: '',
    contactPersonCode: '+91',
    phoneNo: '',
    email: '',
    billingAddress: '',
    city: '',
    state: '',
    stateCode: '',
    pinCode: '',
    country: 'India',
    sameAsBilling: true,
    shippingAddress: '',
    shippingCity: '',
    shippingPin: '',
    gstType: 'Unregistered',
    gstin: '',
    panNo: '',
    tdsApplicable: false,
    tdsSection: '194Q',
    msmeRegistered: false,
    udyamNo: '',
    msmeCategory: 'Micro',
    balanceType: entityType === 'supplier' ? 'Credit' : 'Debit',
    openingBalance: 0,
    priceCategory: 'Retail',
    creditAllowed: entityType === 'supplier',
    creditLimit: 0,
    creditDays: 30,
    accountHolderName: '',
    bankName: '',
    accountNumber: '',
    ifsc: '',
    branchName: '',
    upiId: '',
    documentType: '',
    documentNo: '',
    kycDocument: undefined,
    dobApplicable: false,
    dob: '',
    anniversaryApplicable: false,
    anniversary: '',
    remark: '',
  };
}

export function mapPartyToForm(record: any, entityType: PartyEntityType): PartyFormState {
  const addr = entityType === 'supplier' ? (record?.address || {}) : (record?.billingAddress || {});
  const ship = record?.shippingAddress || {};
  const matchedState = getStateByName(addr.state) || getStateByCode(record?.stateCode);
  const bank = record?.bankDetails || {};
  const rawStatus = record?.accountStatus === 'DISABLED' ? 'DISABLED' : 'ACTIVE';

  return {
    name: record?.name || '',
    tradeName: record?.tradeName || '',
    category: record?.category || (entityType === 'supplier' ? SUPPLIER_CATEGORIES[0] : CUSTOMER_CATEGORIES[0]),
    customerType: record?.customerType || 'Individual',
    partyCode: record?.partyCode || String(record?._id || '').slice(-6).toUpperCase() || generateDefaultPartyCode(entityType),
    accountStatus: rawStatus,
    contactPersonName: record?.contactPerson || '',
    mobile: record?.mobile || '',
    mobileCode: record?.mobileCode || '+91',
    sameWhatsapp: record?.sameWhatsapp !== false,
    whatsappNumber: record?.whatsappNumber || (record?.sameWhatsapp !== false ? (record?.mobile || '') : ''),
    salesperson: record?.salesperson || '',
    customerSince: record?.customerSince
      ? new Date(record.customerSince).toISOString().split('T')[0]
      : record?.createdAt
      ? new Date(record.createdAt).toISOString().split('T')[0]
      : new Date().toISOString().split('T')[0],
    contactPersonNumber: record?.contactPersonNumber || '',
    contactPersonCode: record?.contactPersonCode || '+91',
    phoneNo: record?.phoneNo || '',
    email: record?.email || '',
    billingAddress: typeof addr === 'string' ? addr : (addr.street || ''),
    city: addr.city || '',
    state: matchedState?.name || addr.state || '',
    stateCode: record?.stateCode || matchedState?.code || '',
    pinCode: addr.pinCode || addr.pincode || '',
    country: addr.country || 'India',
    sameAsBilling: ship.sameAsBilling !== undefined ? Boolean(ship.sameAsBilling) : !ship.street,
    shippingAddress: ship.street || '',
    shippingCity: ship.city || '',
    shippingPin: ship.pinCode || '',
    gstType: record?.gstType || 'Unregistered',
    gstin: record?.gstin || '',
    panNo: (entityType === 'supplier' ? record?.pan : record?.panNo) || record?.pan || record?.panNo || '',
    tdsApplicable: Boolean(record?.tdsApplicable),
    tdsSection: record?.tdsSection || '194Q',
    msmeRegistered: Boolean(record?.msmeRegistered),
    udyamNo: record?.udyamNo || '',
    msmeCategory: (['Micro', 'Small', 'Medium'].includes(record?.msmeCategory) ? record.msmeCategory : 'Micro'),
    balanceType: record?.balanceType || (record?.openingBalance < 0 ? 'Credit' : 'Debit'),
    openingBalance: Math.abs(Number(record?.openingBalance) || 0),
    priceCategory: record?.priceCategory || 'Retail',
    creditAllowed: record?.creditAllowed !== undefined ? Boolean(record.creditAllowed) : false,
    creditLimit: Number(record?.creditLimit) || 0,
    creditDays: record?.creditDays !== undefined ? Number(record.creditDays) : 30,
    accountHolderName: bank.accountHolderName || '',
    bankName: bank.bankName || '',
    accountNumber: bank.accountNumber || '',
    ifsc: bank.ifsc || '',
    branchName: bank.branchName || '',
    upiId: bank.upiId || '',
    documentType: record?.documentType || '',
    documentNo: record?.documentNo || '',
    kycDocument: record?.kycDocument?.fileName ? record.kycDocument : undefined,
    dobApplicable: Boolean(record?.dob),
    dob: record?.dob ? new Date(record.dob).toISOString().split('T')[0] : '',
    anniversaryApplicable: Boolean(record?.anniversary),
    anniversary: record?.anniversary ? new Date(record.anniversary).toISOString().split('T')[0] : '',
    remark: (entityType === 'supplier' ? record?.note : record?.remark) || '',
  };
}

export function buildPartyPayload(
  form: PartyFormState,
  photo: string | null,
  entityType: PartyEntityType,
  isUpdate = false,
) {
  const addressBlock = {
    street: form.billingAddress.trim(),
    city: form.city.trim(),
    state: form.state.trim(),
    pinCode: form.pinCode.trim(),
    country: form.country.trim() || 'India',
  };

  const shippingBlock = form.sameAsBilling
    ? { ...addressBlock, sameAsBilling: true }
    : {
        street: form.shippingAddress.trim(),
        city: form.shippingCity.trim(),
        state: form.state.trim(),
        pinCode: form.shippingPin.trim(),
        country: form.country.trim() || 'India',
        sameAsBilling: false,
      };

  const common: any = {
    name: form.name.trim(),
    tradeName: form.tradeName.trim(),
    category: form.category,
    partyCode: form.partyCode.trim(),
    accountStatus: form.accountStatus,
    email: form.email.trim(),
    phoneNo: form.phoneNo.trim(),
    mobile: form.mobile.trim(),
    mobileCode: form.mobileCode.trim() || '+91',
    sameWhatsapp: form.sameWhatsapp,
    whatsappNumber: (form.whatsappNumber || (form.sameWhatsapp ? form.mobile : '')).trim(),
    customerType: form.customerType || 'Individual',
    salesperson: (form.salesperson || '').trim(),
    customerSince: form.customerSince ? form.customerSince : undefined,
    contactPerson: form.contactPersonName.trim(),
    contactPersonNumber: form.contactPersonNumber.trim(),
    contactPersonCode: form.contactPersonCode.trim() || '+91',
    stateCode: form.stateCode.trim(),
    shippingAddress: shippingBlock,
    gstin: form.gstin.trim().toUpperCase(),
    gstType: form.gstType,
    tdsApplicable: form.tdsApplicable,
    tdsSection: form.tdsApplicable ? form.tdsSection : '',
    msmeRegistered: form.msmeRegistered,
    udyamNo: form.msmeRegistered ? form.udyamNo.trim().toUpperCase() : '',
    msmeCategory: form.msmeRegistered ? form.msmeCategory : 'Micro',
    balanceType: form.balanceType,
    openingBalance:
      form.balanceType === 'Credit'
        ? -Math.abs(Number(form.openingBalance) || 0)
        : Math.abs(Number(form.openingBalance) || 0),
    priceCategory: form.priceCategory,
    creditAllowed: form.creditAllowed,
    creditLimit: form.creditAllowed ? Number(form.creditLimit) || 0 : 0,
    creditDays: form.creditAllowed ? Number(form.creditDays) || 0 : 0,
    bankDetails: {
      accountHolderName: form.accountHolderName.trim(),
      bankName: form.bankName.trim(),
      accountNumber: form.accountNumber.trim(),
      ifsc: form.ifsc.trim().toUpperCase(),
      branchName: form.branchName.trim(),
      upiId: form.upiId.trim(),
    },
    documentType: form.documentType,
    documentNo: form.documentNo.trim(),
    kycDocument: form.kycDocument?.fileName ? form.kycDocument : undefined,
    dob: form.dobApplicable && form.dob ? form.dob : undefined,
    anniversary: form.anniversaryApplicable && form.anniversary ? form.anniversary : undefined,
    photo: isUpdate ? (photo || null) : (photo || undefined),
  };

  if (entityType === 'supplier') {
    common.address = addressBlock;
    common.pan = form.panNo.trim().toUpperCase();
    common.note = form.remark;
  } else {
    common.billingAddress = addressBlock;
    common.panNo = form.panNo.trim().toUpperCase();
    common.remark = form.remark;
  }

  return common;
}

export function computePartyProgress(form: PartyFormState): number {
  const checks = [
    form.name,
    form.contactPersonName,
    form.mobile,
    form.email,
    form.billingAddress,
    form.city,
    form.state,
    form.pinCode,
    form.gstin,
    form.panNo,
    form.udyamNo,
    form.bankName,
    form.accountNumber,
    form.ifsc,
  ];
  const filled = checks.filter((v) => String(v || '').trim() !== '').length;
  return Math.max(10, Math.round((filled / checks.length) * 100));
}

export function getSamplePartyForm(entityType: PartyEntityType): PartyFormState {
  const isSupplier = entityType === 'supplier';
  return {
    ...createEmptyPartyForm(entityType),
    name: isSupplier
      ? 'Shree Laxmi Textile & Furnishings Pvt. Ltd.'
      : 'Anand Interior & Decor Studio LLP',
    tradeName: isSupplier ? 'Laxmi Home Fabrics' : 'Anand Decor Studio',
    category: isSupplier ? 'Fabric & Upholstery' : 'Interior Designer / Architect',
    contactPersonName: isSupplier ? 'Maheshbhai Desai' : 'Anand Sharma',
    mobile: isSupplier ? '9825144780' : '9879123450',
    phoneNo: '0261-2348900',
    email: isSupplier ? 'accounts@laxmihomefabrics.in' : 'accounts@ananddecor.in',
    billingAddress: isSupplier
      ? 'Plot No. 412, Millenium Textile Market, Ring Road'
      : '204, Luxuria Business Hub, Dumas Road',
    city: 'Surat',
    state: 'Gujarat',
    stateCode: '24',
    pinCode: isSupplier ? '395002' : '395007',
    gstType: 'Regular',
    gstin: '24AAFCJ1234K1Z5',
    panNo: 'AAFCJ1234K',
    tdsApplicable: true,
    tdsSection: '194Q',
    msmeRegistered: true,
    udyamNo: 'UDYAM-GJ-22-0012345',
    msmeCategory: 'Small',
    balanceType: isSupplier ? 'Credit' : 'Debit',
    openingBalance: isSupplier ? 125000 : 45000,
    priceCategory: 'Wholesale',
    creditAllowed: true,
    creditLimit: 500000,
    creditDays: 45,
    accountHolderName: isSupplier
      ? 'Shree Laxmi Textile & Furnishings Pvt. Ltd.'
      : 'Anand Interior & Decor Studio LLP',
    bankName: 'HDFC Bank',
    accountNumber: '50200045891234',
    ifsc: 'HDFC0000067',
    branchName: 'Ring Road, Surat',
    upiId: isSupplier ? 'laxmihomefabrics@hdfcbank' : 'ananddecor@hdfcbank',
    documentType: 'Trade License',
    documentNo: 'SMC-TL-2026-88412',
    remark: isSupplier
      ? 'Preferred supplier for blackout curtain fabrics and velvet upholstery.'
      : 'Regular interior designer client for bespoke curtains & sofa fabrics.',
  };
}
