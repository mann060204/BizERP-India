/**
 * report-utils.ts
 * -----------------------------------------------------------------
 * Shared safe-access utilities for all report pages.
 * Never throws on null / undefined / NaN / "" / 0.
 * -----------------------------------------------------------------
 */

/** Returns a safe finite number (0 if null / undefined / NaN / Infinity). */
export function safeNum(v: unknown): number {
  const n = Number(v);
  return isFinite(n) ? n : 0;
}

/** Formats a number as Indian Rupee currency string safely. */
export const safeINR = (v: unknown): string =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(safeNum(v));

/** Returns a safe percentage number (0–100). */
export function safePct(v: unknown): number {
  const n = safeNum(v);
  return isFinite(n) ? n : 0;
}

/** Returns a formatted percentage string like "12.3%". */
export function safePctStr(v: unknown, decimals = 1): string {
  return `${safePct(v).toFixed(decimals)}%`;
}

/** Formats a date safely. Returns '—' for invalid dates. */
export function safeDate(v: unknown, locale = 'en-IN'): string {
  if (!v) return '—';
  try {
    const d = new Date(v as any);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleDateString(locale);
  } catch {
    return '—';
  }
}

/** Converts a Date to "YYYY-MM-DD" string for API params. */
export function formatDateForAPI(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Returns current financial year start (April 1). */
export function currentFYStart(): Date {
  const now = new Date();
  const year = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return new Date(year, 3, 1); // April 1
}

/** Returns current financial year end (March 31). */
export function currentFYEnd(): Date {
  const start = currentFYStart();
  return new Date(start.getFullYear() + 1, 2, 31); // March 31 next year
}

/** Returns previous financial year start. */
export function prevFYStart(): Date {
  const start = currentFYStart();
  return new Date(start.getFullYear() - 1, 3, 1);
}

/** Returns previous financial year end. */
export function prevFYEnd(): Date {
  const start = currentFYStart();
  return new Date(start.getFullYear(), 2, 31);
}

/** Preset date ranges for reports. */
export type DatePreset =
  | 'today'
  | 'yesterday'
  | 'this_month'
  | 'last_month'
  | 'this_fy'
  | 'prev_fy'
  | 'custom';

export interface DateRange {
  from: string; // YYYY-MM-DD
  to: string;   // YYYY-MM-DD
}

export function getPresetRange(preset: DatePreset): DateRange {
  const now = new Date();
  const today = formatDateForAPI(now);

  switch (preset) {
    case 'today':
      return { from: today, to: today };

    case 'yesterday': {
      const d = new Date(now);
      d.setDate(d.getDate() - 1);
      const s = formatDateForAPI(d);
      return { from: s, to: s };
    }

    case 'this_month': {
      const first = new Date(now.getFullYear(), now.getMonth(), 1);
      const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      return { from: formatDateForAPI(first), to: formatDateForAPI(last) };
    }

    case 'last_month': {
      const first = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const last = new Date(now.getFullYear(), now.getMonth(), 0);
      return { from: formatDateForAPI(first), to: formatDateForAPI(last) };
    }

    case 'this_fy':
      return {
        from: formatDateForAPI(currentFYStart()),
        to: formatDateForAPI(currentFYEnd()),
      };

    case 'prev_fy':
      return {
        from: formatDateForAPI(prevFYStart()),
        to: formatDateForAPI(prevFYEnd()),
      };

    default:
      return { from: formatDateForAPI(currentFYStart()), to: today };
  }
}

/** Compact number formatter (1.2K, 3.4L, 1.2Cr). */
export function compactINR(v: unknown): string {
  const n = safeNum(v);
  if (n >= 1_00_00_000) return `₹${(n / 1_00_00_000).toFixed(2)}Cr`;
  if (n >= 1_00_000) return `₹${(n / 1_00_000).toFixed(2)}L`;
  if (n >= 1_000) return `₹${(n / 1_000).toFixed(1)}K`;
  return `₹${n.toFixed(0)}`;
}

/** Safely extracts an array from various API response shapes (AxiosResponse, unwrapped, nested summaries, items, etc.). */
export function extractArray(res: any): any[] {
  if (!res) return [];
  if (Array.isArray(res)) return res;
  if (Array.isArray(res.data)) return res.data;
  if (res.data && Array.isArray(res.data.data)) return res.data.data;
  if (res.data?.data && Array.isArray(res.data.data.data)) return res.data.data.data;
  if (res.data && Array.isArray(res.data.items)) return res.data.items;
  if (res.data?.data && Array.isArray(res.data.data.items)) return res.data.data.items;
  if (Array.isArray(res.items)) return res.items;
  if (res.result && Array.isArray(res.result)) return res.result;
  if (res.data?.result && Array.isArray(res.data.result)) return res.data.result;
  if (res.data?.categories && Array.isArray(res.data.categories)) return res.data.categories;
  if (Array.isArray(res.categories)) return res.categories;
  if (res.data?.customers && Array.isArray(res.data.customers)) return res.data.customers;
  if (Array.isArray(res.customers)) return res.customers;
  if (res.data?.suppliers && Array.isArray(res.data.suppliers)) return res.data.suppliers;
  if (Array.isArray(res.suppliers)) return res.suppliers;
  if (res.data?.trend && Array.isArray(res.data.trend)) return res.data.trend;
  if (Array.isArray(res.trend)) return res.trend;
  return [];
}

const OBJECT_ID_RE = /^[0-9a-fA-F]{24}$/;
const asObjectId = (v: unknown): string | null => {
  if (!v) return null;
  const s = String(v).trim();
  return OBJECT_ID_RE.test(s) ? s : null;
};

const INVOICE_KEYS = new Set(['invoiceNumber', 'invoice', 'invoiceReference']);
const PURCHASE_KEYS = new Set(['billNumber', 'purchaseNumber', 'referenceNumber']);
const REF_KEYS = new Set(['voucherNo', 'voucherNumber', 'ref', 'particulars']);

/**
 * Resolves the edit/view URL for a Sales Invoice or Purchase Bill from a row object.
 * When `colKey` is provided, only returns a URL if that column displays a bill/voucher reference.
 */
export function getBillHref(row: any, colKey?: string): string | null {
  if (!row || typeof row !== 'object') return null;

  if (colKey) {
    if (INVOICE_KEYS.has(colKey)) {
      const id = asObjectId(row.invoiceId) || asObjectId(row._id);
      return id ? `/dashboard/sales/${id}/edit` : null;
    }
    if (PURCHASE_KEYS.has(colKey)) {
      const id = asObjectId(row.purchaseId) || asObjectId(row._id);
      return id ? `/dashboard/purchases/${id}/edit` : null;
    }
    if (!REF_KEYS.has(colKey)) return null;
  }

  const invId = asObjectId(row.invoiceId);
  if (invId) return `/dashboard/sales/${invId}/edit`;

  const purId = asObjectId(row.purchaseId);
  if (purId) return `/dashboard/purchases/${purId}/edit`;

  const refId = asObjectId(row.referenceId);
  if (refId) {
    if (row.referenceType === 'Invoice' || row.referenceType === 'Sale') {
      return `/dashboard/sales/${refId}/edit`;
    }
    if (['Purchase', 'Purchase Bill', 'PurchaseBill'].includes(row.referenceType)) {
      return `/dashboard/purchases/${refId}/edit`;
    }
  }

  if (!colKey) {
    const id = asObjectId(row._id);
    if (id && (row.invoiceNumber || row.invoice || row.type === 'Sale')) {
      return `/dashboard/sales/${id}/edit`;
    }
    if (id && (row.billNumber || row.purchaseNumber || row.type === 'Purchase')) {
      return `/dashboard/purchases/${id}/edit`;
    }
  }

  return null;
}

const CUSTOMER_PARTY_KEYS = new Set(['customer', 'customerName', 'customerCode', 'customerMobile']);
const SUPPLIER_PARTY_KEYS = new Set(['supplier', 'supplierName', 'supplierCode', 'vendorSupplier', 'supplierMobile']);
const GENERIC_NAME_OR_MOBILE_KEYS = new Set(['name', 'mobile', 'phone', 'contact']);
const GENERIC_PARTY_KEYS = new Set(['party', 'partyName']);
const INVALID_PARTY_NAMES = new Set([
  '', '-', '—', 'n/a', 'all', 'total', 'walk-in', 'walk-in customer',
  'cash', 'cash customer', 'cash / walk-in', 'unknown', 'unknown customer', 'unknown supplier',
]);

const isUsablePartyLabel = (val: unknown): string | null => {
  if (val === null || val === undefined) return null;
  const s = String(val).trim();
  if (!s || INVALID_PARTY_NAMES.has(s.toLowerCase())) return null;
  return s;
};

/**
 * Resolves a Customer 360° or Supplier 360° report URL from a table/report row.
 * Supports Customer/Supplier Name columns, Mobile columns, and shared Party columns.
 */
export function getPartyHref(row: any, colKey?: string, category?: string): string | null {
  if (!row || typeof row !== 'object' || !colKey) return null;

  const buildCustomerHref = (): string | null => {
    const custId =
      asObjectId(row.customerId?._id ?? row.customerId) ||
      (category === 'Customers' ? asObjectId(row._id) : null);
    if (custId) return `/dashboard/reports/customers/customer-360?customerId=${custId}`;
    const nameLabel = isUsablePartyLabel(row.customerName ?? row.customer ?? row.name ?? row.party ?? row.partyName);
    return nameLabel ? `/dashboard/reports/customers/customer-360?name=${encodeURIComponent(nameLabel)}` : null;
  };

  const buildSupplierHref = (): string | null => {
    const suppId =
      asObjectId(row.supplierId?._id ?? row.supplierId) ||
      (category === 'Suppliers' ? asObjectId(row._id) : null);
    if (suppId) return `/dashboard/reports/suppliers/supplier-360?supplierId=${suppId}`;
    const nameLabel = isUsablePartyLabel(row.supplierName ?? row.supplier ?? row.vendorSupplier ?? row.name ?? row.party ?? row.partyName);
    return nameLabel ? `/dashboard/reports/suppliers/supplier-360?name=${encodeURIComponent(nameLabel)}` : null;
  };

  if (CUSTOMER_PARTY_KEYS.has(colKey)) {
    return buildCustomerHref();
  }

  if (SUPPLIER_PARTY_KEYS.has(colKey)) {
    return buildSupplierHref();
  }

  if (GENERIC_NAME_OR_MOBILE_KEYS.has(colKey)) {
    if (category === 'Customers' || asObjectId(row.customerId?._id ?? row.customerId) || row.customerName !== undefined) {
      return buildCustomerHref();
    }
    if (category === 'Suppliers' || asObjectId(row.supplierId?._id ?? row.supplierId) || row.supplierName !== undefined) {
      return buildSupplierHref();
    }
    return null;
  }

  if (GENERIC_PARTY_KEYS.has(colKey)) {
    const typeStr = String(row.type || row.voucherType || row.referenceType || row.partyType || '');
    if (asObjectId(row.customerId?._id ?? row.customerId) || /^(customer|sale|sales|invoice|receipt)/i.test(typeStr)) {
      return buildCustomerHref();
    }
    if (asObjectId(row.supplierId?._id ?? row.supplierId) || /^(supplier|purchase|payment)/i.test(typeStr)) {
      return buildSupplierHref();
    }
    if (category === 'Customers' || category === 'Sales') return buildCustomerHref();
    if (category === 'Suppliers' || category === 'Purchases') return buildSupplierHref();
  }

  return null;
}
