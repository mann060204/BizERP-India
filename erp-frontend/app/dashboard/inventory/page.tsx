'use client';
import { useState, useEffect, useCallback, useMemo } from 'react';
import Topbar from '../../../components/layout/Topbar';
import { inventoryApi, productsApi } from '../../../lib/erp-api';
import { Search, Database, AlertCircle, AlertTriangle, TrendingDown, TrendingUp, Settings2, Loader2, X, FileDown, FileSpreadsheet, MapPin, Warehouse, ArrowRightLeft, Plus, SlidersHorizontal } from 'lucide-react';
import toast from 'react-hot-toast';
import QuickAddItemModal from '../../../components/modals/QuickAddItemModal';
import DecimalNumberInput from '../../../components/shared/DecimalNumberInput';
import { exportReportExcel, exportReportPDF, ExportColumn } from '../../../lib/report-export';
import { isRequestAborted, useAbortableRequest, useDebouncedValue } from '../../../hooks/useDebouncedSearch';
import { KpiCardsSkeleton, TableSkeleton } from '../../../components/ui/Skeleton';
import EmptyState from '../../../components/ui/EmptyState';

interface Product { _id: string; name: string; printName?: string; sku?: string; category?: string; group?: string; brand?: string; designNo?: string; shadeCode?: string; batchNo?: string; location?: string; unit: string; secondaryUnit?: string; conversionRate?: number; currentStock: number; reorderLevel: number; lowLevelLimit?: number; purchasePrice: number; sellingPrice?: number; mrp?: number; saleDiscount?: number; saleDiscountType?: string; gstRate?: number; hsnCode?: string; availableBatches?: BatchInfo[]; }
interface BatchInfo { _id?: string; batchNo: string; shadeNo?: string; designNo?: string; shadeCode?: string; rack?: string; location?: string; purchaseRate?: number; unitCostRate?: number; batchStockValue?: number; currentStock: number; mrp?: number; salePrice?: number; manufacturingDate?: string; expiryDate?: string; }

const fmtUnit = (u?: string) => {
  const s = (u || '').trim();
  if (!s) return '';
  if (s.toLowerCase() === 'meter' || s.toLowerCase() === 'meters' || s.toLowerCase() === 'mtr') return 'm';
  return s;
};
const fmtQty2 = (qty: number, unit?: string) => {
  const formatted = Number(qty || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const suffix = fmtUnit(unit);
  return suffix ? `${formatted} ${suffix}` : formatted;
};
const fmtCurr2 = (val: number) => {
  const n = Number(val || 0);
  const abs = Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return n < 0 ? `-₹${abs}` : `₹${abs}`;
};
const cleanVal = (v: any) => {
  const s = String(v ?? '').trim();
  return !s || s === '-' ? '' : s;
};

type StockViewFilter = 'all' | 'in_stock' | 'negative' | 'zero' | 'low';

export default function InventoryPage() {
  const [inventory, setInventory] = useState<Product[]>([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<StockViewFilter>('in_stock');
  const [hideZeroStock, setHideZeroStock] = useState(true);
  const [showColMenu, setShowColMenu] = useState(false);
  const [visibleCols, setVisibleCols] = useState({
    sku: true,
    category: true,
    shadeNo: true,
    designNo: true,
    shadeCode: true,
    rackLocation: true,
  });
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(false);
  const { debouncedValue: debouncedSearch, isDebouncing } = useDebouncedValue(search, 350);
  const { nextSignal, isLatest } = useAbortableRequest();
  const [summary, setSummary] = useState({ totalStockValue: 0, lowStockCount: 0 });

  const [showModal, setShowModal] = useState(false);
  const [adjusting, setAdjusting] = useState<Product | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ type: 'add', quantity: 0, reason: 'Physical Count', notes: '', batchId: '', batchNo: '', shadeNo: '', designNo: '', shadeCode: '', rack: '', location: '' });
  const [batches, setBatches] = useState<BatchInfo[]>([]);
  const [loadingBatches, setLoadingBatches] = useState(false);

  // Location Transfer
  const [showLocationModal, setShowLocationModal] = useState(false);
  const [locationItem, setLocationItem] = useState<Product | null>(null);
  const [newLocation, setNewLocation] = useState('');
  const [locationSaving, setLocationSaving] = useState(false);
  const [showAddItemModal, setShowAddItemModal] = useState(false);

  const fetchInventory = useCallback(async () => {
    const { signal, requestId } = nextSignal();
    setLoading(true);
    setFetchError(false);
    try {
      const { data } = await inventoryApi.list({
        search: debouncedSearch,
        lowStock: filter === 'low' ? 'true' : '',
        includeZero: !hideZeroStock || filter === 'all' || filter === 'negative' || filter === 'zero' ? 'true' : 'false',
        stockFilter: filter === 'low' ? 'all' : filter,
        limit: 500,
        signal,
      });
      if (!isLatest(requestId)) return;
      setInventory(data.inventory || []);
      setSummary({ totalStockValue: data.totalStockValue, lowStockCount: data.lowStockCount });
    } catch (err) {
      if (isRequestAborted(err) || !isLatest(requestId)) return;
      setFetchError(true);
      toast.error('Failed to load inventory');
    } finally {
      if (isLatest(requestId)) setLoading(false);
    }
  }, [debouncedSearch, filter, hideZeroStock, nextSignal, isLatest]);

  useEffect(() => { fetchInventory(); }, [fetchInventory]);

  const flattenedRows = useMemo(() => {
    const out: Array<{
      product: Product;
      batch: BatchInfo | null;
      isFirstForProduct: boolean;
      batchCount: number;
      qty: number;
      unitCost: number;
      stockValue: number;
      isNegative: boolean;
      isZero: boolean;
      isLow: boolean;
      rack: string;
      location: string;
    }> = [];

    for (const p of inventory) {
      const itemBatches = p.availableBatches && p.availableBatches.length > 0 ? p.availableBatches : [];
      const isLow = (p.currentStock || 0) <= (p.reorderLevel || 0);
      if (itemBatches.length > 0) {
        itemBatches.forEach((b, bIdx) => {
          const qty = Number(b.currentStock || 0);
          const unitCost = Number(b.unitCostRate ?? (Number(b.purchaseRate || 0) > 0 ? b.purchaseRate : p.purchasePrice) ?? 0);
          const stockValue = Math.round(qty * unitCost * 100) / 100;
          const isZero = Math.abs(qty) <= 0.0001;
          const isNeg = qty < -0.0001 || stockValue < -0.001;
          if (hideZeroStock && isZero && filter !== 'zero') return;
          if (filter === 'in_stock' && qty <= 0.0001) return;
          if (filter === 'negative' && !isNeg) return;
          if (filter === 'zero' && !isZero) return;
          out.push({
            product: p,
            batch: b,
            isFirstForProduct: bIdx === 0,
            batchCount: itemBatches.length,
            qty,
            unitCost,
            stockValue,
            isNegative: isNeg,
            isZero,
            isLow,
            rack: cleanVal(b.rack),
            location: cleanVal(b.location || p.location),
          });
        });
      } else {
        const qty = Number(p.currentStock || 0);
        const unitCost = Number(p.purchasePrice || 0);
        const stockValue = Math.round(qty * unitCost * 100) / 100;
        const isZero = Math.abs(qty) <= 0.0001;
        const isNeg = qty < -0.0001 || stockValue < -0.001;
        if (hideZeroStock && isZero && filter !== 'zero') continue;
        if (filter === 'in_stock' && qty <= 0.0001) continue;
        if (filter === 'negative' && !isNeg) continue;
        if (filter === 'zero' && !isZero) continue;
        out.push({
          product: p,
          batch: null,
          isFirstForProduct: true,
          batchCount: 0,
          qty,
          unitCost,
          stockValue,
          isNegative: isNeg,
          isZero,
          isLow,
          rack: '',
          location: cleanVal(p.location),
        });
      }
    }
    return out;
  }, [inventory, hideZeroStock, filter]);

  const footerTotals = useMemo(() => {
    const r2 = (n: number) => Math.round(n * 100) / 100;
    return {
      totalQty: r2(flattenedRows.reduce((s, r) => s + r.qty, 0)),
      totalValue: r2(flattenedRows.reduce((s, r) => s + r.stockValue, 0)),
    };
  }, [flattenedRows]);

  const openAdjust = async (p: Product) => {
    setAdjusting(p);
    setForm({
      type: 'add',
      quantity: 0,
      reason: 'Physical Count',
      notes: '',
      batchId: '',
      batchNo: '',
      shadeNo: '',
      designNo: p.designNo || '',
      shadeCode: p.shadeCode || '',
      rack: '',
      location: p.location || '',
    });
    setBatches([]);
    setShowModal(true);
    // Fetch batches for this product
    setLoadingBatches(true);
    try {
      const { data } = await productsApi.get(p._id);
      const productBatches = data?.product?.batches || data?.product?.availableBatches || [];
      setBatches(productBatches);
    } catch { setBatches([]); }
    finally { setLoadingBatches(false); }
  };

  const handleSave = async () => {
    if (!form.quantity || form.quantity <= 0) { toast.error('Enter valid quantity'); return; }
    if (!form.reason.trim()) { toast.error('Reason is required'); return; }
    if (form.type === 'subtract' && batches.length > 0 && !form.batchId && !form.batchNo) {
      toast.error('Please select an existing batch with available stock to reduce');
      return;
    }
    setSaving(true);
    try {
      await inventoryApi.adjust({ productId: adjusting!._id, ...form, batchId: form.batchId || undefined });
      const depleted = form.type === 'subtract' && ((adjusting!.currentStock || 0) - form.quantity) <= 0.0001;
      toast.success(depleted ? 'Stock reduced to 0 and removed from active view' : 'Stock adjusted');
      setShowModal(false); fetchInventory();
    } catch (e: any) { toast.error(e.response?.data?.message || 'Failed to adjust stock'); }
    finally { setSaving(false); }
  };

  const openLocationTransfer = (p: Product) => {
    setLocationItem(p);
    setNewLocation(p.location || '');
    setShowLocationModal(true);
  };

  const handleLocationTransfer = async () => {
    if (!locationItem) return;
    if (!newLocation.trim()) { toast.error('Please enter a location'); return; }
    if (newLocation.trim() === (locationItem.location || '').trim()) { toast.error('New location is same as current'); return; }
    setLocationSaving(true);
    try {
      await productsApi.update(locationItem._id, { location: newLocation.trim() });
      toast.success(`"${locationItem.name}" moved to "${newLocation.trim()}"`); 
      setShowLocationModal(false);
      fetchInventory();
    } catch (e: any) { toast.error(e.response?.data?.message || 'Failed to update location'); }
    finally { setLocationSaving(false); }
  };

  const [exportingFull, setExportingFull] = useState(false);
  const fullExportWithBatches = async () => {
    setExportingFull(true);
    const toastId = toast.loading('Preparing full inventory export...');
    try {
      const { data } = await productsApi.list({ limit: 1000, type: 'product' });
      const products: any[] = data.products || [];
      const rows: any[] = [];

      const escape = (val: any) => `"${String(val ?? '').replace(/"/g, '""')}"`;

      const headers = [
        'Category', 'Brand', 'Group', 'SubGroup',
        'Item Code / SKU', 'Product Name', 'Supplier / Mill Name', 'Print Name',
        'Design No. (D.No.)', 'Colour / Shade Code', 'Catalogue / Book Name',
        'Material / Fabric Type', 'Fabric Width (Panna)', 'Size / Dimension', 'Roll / Thaan Length',
        'Purchase Price (Rs)', 'MRP (Rs)',
        'Sale Price 1 (Retail) (Rs)', 'Sale Price 2 (Wholesale) (Rs)', 'Sale Price 3 (Rs)', 'Min. Sale Price (Rs)',
        'Sale Discount', 'Sale Discount Type',
        'Unit', 'Secondary Unit', 'Conversion Rate',
        'Opening Stock', 'Opening Stock Value (Rs)', 'Current Stock',
        'Reorder Level', 'Low Level Limit',
        'HSN / SAC Code', 'GST Rate (%)', 'Cess Rate (%)', 'IGST Rate (%)',
        'Product Type', 'Location/Rack', 'Batch No.',
        'Product Description',
        'Print Description', 'One Click Sale', 'Enable Tracking', 'Print Batch No', 'Print Expiry Date', 'Not For Sale',
        // Batch detail columns
        'Batch No (Detail)', 'Shade / Dye Lot No.', 'Batch Design No.', 'Batch Colour / Shade Code', 'Rack', 'Batch Location', 'Batch Stock', 'Batch Sale Price', 'Batch MRP', 'Mfg Date', 'Expiry Date',
      ];

      for (const p of products) {
        const batches: BatchInfo[] = p.availableBatches || [];
        const baseValues = [
          escape(p.category || ''),
          escape(p.brand || ''),
          escape(p.group || ''),
          escape(p.subGroup || ''),
          escape(p.sku || ''),
          escape(p.name || ''),
          escape(p.supplierMillName || ''),
          escape(p.printName || ''),
          escape(p.designNo || ''),
          escape(p.shadeCode || ''),
          escape(p.catalogueName || ''),
          escape(p.materialType || ''),
          escape(p.fabricWidth || ''),
          escape(p.sizeDimension || ''),
          escape(p.rollLength || ''),
          escape(p.purchasePrice || 0),
          escape(p.mrp || 0),
          escape(p.sellingPrice || 0),
          escape(p.sellingPrice2 || 0),
          escape(p.sellingPrice3 || 0),
          escape(p.minSalePrice || 0),
          escape(p.saleDiscount || 0),
          escape(p.saleDiscountType || 'percentage'),
          escape(p.unit || ''),
          escape(p.secondaryUnit || ''),
          escape(p.conversionRate || 1),
          escape(p.openingStock || 0),
          escape(p.openingStockValue || 0),
          escape(p.currentStock || 0),
          escape(p.reorderLevel || 0),
          escape(p.lowLevelLimit || 0),
          escape(p.hsnCode || ''),
          escape(p.gstRate ?? 0),
          escape(p.cessRate || 0),
          escape(p.igstRate || 0),
          escape(p.productType || 'General'),
          escape(p.location || ''),
          escape(p.batchNo || ''),
          escape(p.description || ''),
          escape(p.printDescription ? 'TRUE' : 'FALSE'),
          escape(p.oneClickSale ? 'TRUE' : 'FALSE'),
          escape(p.enableTracking ? 'TRUE' : 'FALSE'),
          escape(p.printBatchNo ? 'TRUE' : 'FALSE'),
          escape(p.printExpiryDate ? 'TRUE' : 'FALSE'),
          escape(p.notForSale ? 'TRUE' : 'FALSE'),
        ];

        if (batches.length > 0) {
          for (const b of batches) {
            rows.push([
              ...baseValues,
              escape(b.batchNo || ''),
              escape(b.shadeNo || ''),
              escape(b.designNo || p.designNo || ''),
              escape(b.shadeCode || p.shadeCode || ''),
              escape(b.rack || ''),
              escape(b.location || p.location || ''),
              escape(b.currentStock || 0),
              escape(b.salePrice || ''),
              escape(b.mrp || ''),
              escape(b.manufacturingDate ? new Date(b.manufacturingDate).toISOString().split('T')[0] : ''),
              escape(b.expiryDate ? new Date(b.expiryDate).toISOString().split('T')[0] : ''),
            ].join(','));
          }
        } else {
          rows.push([
            ...baseValues,
            escape(''), escape(''), escape(''), escape(''), escape(''), escape(''), escape(''), escape(''), escape(''), escape(''), escape(''),
          ].join(','));
        }
      }

      const BOM = '\uFEFF';
      const csvContent = [headers.map(h => `"${h}"`).join(','), ...rows].join('\n');
      const blob = new Blob([BOM + csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Full_Inventory_Export_${new Date().toISOString().split('T')[0]}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success(`Exported ${rows.length} rows (${products.length} products) — ${headers.length} columns`, { id: toastId });
    } catch (e: any) {
      toast.error('Export failed: ' + (e.message || 'Unknown error'), { id: toastId });
    } finally {
      setExportingFull(false);
    }
  };

  return (
    <div className="flex flex-col min-h-screen">
      <Topbar title="Inventory Management" />
      <main className="flex-1 p-3 sm:p-6 space-y-5 sm:space-y-6">
        {/* KPI Row */}
        {loading && inventory.length === 0 ? (
          <KpiCardsSkeleton count={3} />
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="glass rounded-2xl p-4">
            <p className="text-slate-600 text-xs font-medium uppercase tracking-wider mb-1">Total Stock Value</p>
            <p className="text-xl font-bold text-emerald-600 tabular-nums">{fmtCurr2(summary.totalStockValue || 0)}</p>
            <p className="text-slate-600 text-xs mt-0.5">Based on batch unit cost rate</p>
          </div>
          <div className="glass rounded-2xl p-4">
            <p className="text-slate-600 text-xs font-medium uppercase tracking-wider mb-1">Low Stock Alerts</p>
            <p className="text-xl font-bold text-red-400">{summary.lowStockCount || 0} items</p>
            <p className="text-slate-600 text-xs mt-0.5">Below reorder level</p>
          </div>
          <div className="glass rounded-2xl p-4">
            <p className="text-slate-600 text-xs font-medium uppercase tracking-wider mb-1">Total Items Tracked</p>
            <p className="text-xl font-bold text-blue-400">{inventory.length}</p>
            <p className="text-slate-600 text-xs mt-0.5">Active products</p>
          </div>
        </div>
        )}

        {/* Filters & Toolbar */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative min-w-[220px] w-full sm:w-auto flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-600" />
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search item, batch number, shade / colour, rack..."
                className="w-full pl-9 pr-12 py-2 rounded-xl bg-white border border-slate-200 text-slate-900 placeholder-[#475569] focus:outline-none focus:border-[#D4D4D4] transition text-sm" />
              {(isDebouncing || (loading && search)) && (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-primary absolute right-8 top-1/2 -translate-y-1/2" />
              )}
              {search && (
                <button type="button" onClick={() => setSearch('')} aria-label="Clear search" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700">
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-xl overflow-hidden border border-slate-200 bg-white">
                {([
                  { id: 'all', label: 'All' },
                  { id: 'in_stock', label: 'In Stock' },
                  { id: 'negative', label: 'Negative Stock' },
                  { id: 'zero', label: 'Zero Stock' },
                  { id: 'low', label: 'Low Stock' },
                ] as const).map(f => (
                  <button key={f.id} onClick={() => {
                    setFilter(f.id);
                    if (f.id === 'zero' || f.id === 'negative') setHideZeroStock(false);
                  }}
                    className={`px-3 py-2 text-xs font-semibold transition ${
                      filter === f.id
                        ? f.id === 'negative' ? 'bg-[#DC2626] text-white' : 'bg-primary text-white'
                        : 'bg-white text-slate-600 hover:bg-slate-50'
                    }`}>
                    {f.label}
                  </button>
                ))}
              </div>

              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-white cursor-pointer text-xs font-semibold text-slate-700 select-none">
                <input
                  type="checkbox"
                  checked={hideZeroStock}
                  onChange={(e) => {
                    setHideZeroStock(e.target.checked);
                    if (e.target.checked && filter === 'zero') setFilter('in_stock');
                  }}
                  className="w-4 h-4 accent-primary rounded"
                />
                <span>Hide Zero Stock</span>
                <span className="px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold">
                  {flattenedRows.length}
                </span>
              </label>

              {/* Column Visibility */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowColMenu(v => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" /> Columns
                </button>
                {showColMenu && (
                  <div className="absolute right-0 top-full mt-1 w-48 bg-white border border-slate-200 rounded-xl shadow-xl p-2 z-40 space-y-1">
                    {[
                      { key: 'sku', label: 'SKU' },
                      { key: 'category', label: 'Category' },
                      { key: 'shadeNo', label: 'Shade / Dye Lot' },
                      { key: 'designNo', label: 'Design No.' },
                      { key: 'shadeCode', label: 'Colour / Shade Code' },
                      { key: 'rackLocation', label: 'Rack / Location' },
                    ].map(c => (
                      <label key={c.key} className="flex items-center gap-2 px-2 py-1 rounded hover:bg-slate-50 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={visibleCols[c.key as keyof typeof visibleCols]}
                          onChange={(e) => setVisibleCols(prev => ({ ...prev, [c.key]: e.target.checked }))}
                          className="w-3.5 h-3.5 accent-primary"
                        />
                        <span>{c.label}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  const cols: ExportColumn[] = [
                    { label: 'Product', getValue: (r) => r.product.name },
                    ...(visibleCols.sku ? [{ label: 'SKU', getValue: (r: any) => r.product.sku || '-' }] : []),
                    ...(visibleCols.category ? [{ label: 'Category', getValue: (r: any) => r.product.category || '-' }] : []),
                    { label: 'Batch Number', getValue: (r) => r.batch?.batchNo || r.product.batchNo || '-' },
                    ...(visibleCols.shadeNo ? [{ label: 'Shade / Dye Lot', getValue: (r: any) => cleanVal(r.batch?.shadeNo) || '-' }] : []),
                    ...(visibleCols.designNo ? [{ label: 'Design No.', getValue: (r: any) => cleanVal(r.batch?.designNo || r.product.designNo) || '-' }] : []),
                    ...(visibleCols.shadeCode ? [{ label: 'Colour / Shade Code', getValue: (r: any) => cleanVal(r.batch?.shadeCode || r.product.shadeCode) || '-' }] : []),
                    ...(visibleCols.rackLocation ? [{ label: 'Rack / Location', getValue: (r: any) => [r.rack, r.location].filter(Boolean).join(' / ') || '-' }] : []),
                    { label: 'Unit Cost', getValue: (r) => fmtCurr2(r.unitCost) },
                    { label: 'Closing Qty', getValue: (r) => fmtQty2(r.qty, r.product.unit) },
                    { label: 'Stock Value', getValue: (r) => fmtCurr2(r.stockValue) },
                  ];
                  const fillerCount = Math.max(0, cols.length - 3);
                  exportReportExcel('Stock_Levels_Report', 'Stock Levels', cols, flattenedRows, [
                    `Totals (${flattenedRows.length} rows)`,
                    ...Array(fillerCount).fill(''),
                    fmtQty2(footerTotals.totalQty, 'Meter'),
                    fmtCurr2(footerTotals.totalValue),
                  ]);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-semibold transition"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
              </button>

              <button
                type="button"
                onClick={() => {
                  const cols: ExportColumn[] = [
                    { label: 'Product', getValue: (r) => r.product.name },
                    ...(visibleCols.sku ? [{ label: 'SKU', getValue: (r: any) => r.product.sku || '-' }] : []),
                    ...(visibleCols.category ? [{ label: 'Category', getValue: (r: any) => r.product.category || '-' }] : []),
                    { label: 'Batch Number', getValue: (r) => r.batch?.batchNo || r.product.batchNo || '-' },
                    ...(visibleCols.shadeNo ? [{ label: 'Shade / Dye Lot', getValue: (r: any) => cleanVal(r.batch?.shadeNo) || '-' }] : []),
                    ...(visibleCols.designNo ? [{ label: 'Design No.', getValue: (r: any) => cleanVal(r.batch?.designNo || r.product.designNo) || '-' }] : []),
                    ...(visibleCols.shadeCode ? [{ label: 'Colour / Shade Code', getValue: (r: any) => cleanVal(r.batch?.shadeCode || r.product.shadeCode) || '-' }] : []),
                    ...(visibleCols.rackLocation ? [{ label: 'Rack / Location', getValue: (r: any) => [r.rack, r.location].filter(Boolean).join(' / ') || '-' }] : []),
                    { label: 'Unit Cost', getValue: (r) => fmtCurr2(r.unitCost) },
                    { label: 'Closing Qty', getValue: (r) => fmtQty2(r.qty, r.product.unit) },
                    { label: 'Stock Value', getValue: (r) => fmtCurr2(r.stockValue) },
                  ];
                  const fillerCount = Math.max(0, cols.length - 3);
                  exportReportPDF(
                    'Stock_Levels_Report',
                    'Inventory Stock Levels Report',
                    `Filter: ${filter.toUpperCase()} | Zero Stock Hidden: ${hideZeroStock ? 'Yes' : 'No'}`,
                    cols,
                    flattenedRows,
                    [
                      `Totals (${flattenedRows.length} rows)`,
                      ...Array(fillerCount).fill(''),
                      fmtQty2(footerTotals.totalQty, 'Meter'),
                      fmtCurr2(footerTotals.totalValue),
                    ]
                  );
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-semibold transition"
              >
                <FileDown className="w-3.5 h-3.5" /> PDF
              </button>

              <button
                onClick={fullExportWithBatches}
                disabled={exportingFull}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 font-semibold text-xs transition shadow-sm disabled:opacity-60 whitespace-nowrap"
                title="Export ALL product data including batches for Bulk Import"
              >
                {exportingFull ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileDown className="w-3.5 h-3.5" />}
                Full Backup
              </button>

              <button
                type="button"
                onClick={() => setShowAddItemModal(true)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-primary text-white hover:bg-primary-hover font-semibold text-xs transition shadow-sm whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" /> Add Item
              </button>
            </div>
          </div>
        </div>

        {/* Table */}
        {loading ? (
          <TableSkeleton rows={8} cols={7} withAvatar={false} />
        ) : fetchError ? (
          <EmptyState
            variant="error"
            title="Could not load inventory"
            actionLabel="Retry"
            onAction={fetchInventory}
          />
        ) : flattenedRows.length === 0 ? (
          debouncedSearch.trim() ? (
            <EmptyState
              variant="no-search"
              title="No inventory batches match your search."
              description='Adjust search keywords, toggle "Hide Zero Stock", or reset filters.'
              actionLabel="Clear Search"
              onAction={() => setSearch('')}
            />
          ) : (
            <EmptyState
              variant="no-data"
              icon={Database}
              title="No inventory items match the selected filter"
              description='Toggle "Hide Zero Stock", switch filters, or add stock in Purchases.'
              actionLabel="Add Item"
              onAction={() => setShowAddItemModal(true)}
            />
          )
        ) : (
          <div className="glass rounded-2xl overflow-hidden">
            <div className="erp-table-scroll overflow-auto max-h-[68vh] relative">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50">
                    <th className="w-[200px] min-w-[200px] text-left px-4 py-3.5 text-slate-600 font-medium text-xs uppercase tracking-wider whitespace-nowrap sticky top-0 md:left-0 z-30 bg-slate-50 md:shadow-[3px_0_6px_-2px_rgba(15,23,42,0.08)]">Product</th>
                    {visibleCols.sku && <th className="text-left px-4 py-3.5 text-slate-600 font-medium text-xs uppercase tracking-wider whitespace-nowrap sticky top-0 z-20 bg-slate-50">SKU</th>}
                    {visibleCols.category && <th className="text-left px-4 py-3.5 text-slate-600 font-medium text-xs uppercase tracking-wider whitespace-nowrap sticky top-0 z-20 bg-slate-50">Category</th>}
                    <th className="text-left px-4 py-3.5 text-slate-600 font-medium text-xs uppercase tracking-wider whitespace-nowrap sticky top-0 z-20 bg-slate-50">Batch Number</th>
                    {visibleCols.shadeNo && <th className="text-left px-4 py-3.5 text-slate-600 font-medium text-xs uppercase tracking-wider whitespace-nowrap sticky top-0 z-20 bg-slate-50">Shade / Dye Lot</th>}
                    {visibleCols.designNo && <th className="text-left px-4 py-3.5 text-slate-600 font-medium text-xs uppercase tracking-wider whitespace-nowrap sticky top-0 z-20 bg-slate-50">Design No.</th>}
                    {visibleCols.shadeCode && <th className="text-left px-4 py-3.5 text-slate-600 font-medium text-xs uppercase tracking-wider whitespace-nowrap sticky top-0 z-20 bg-slate-50">Colour / Shade Code</th>}
                    {visibleCols.rackLocation && <th className="text-left px-4 py-3.5 text-slate-600 font-medium text-xs uppercase tracking-wider whitespace-nowrap sticky top-0 z-20 bg-slate-50">Rack / Location</th>}
                    <th className="text-right px-4 py-3.5 text-slate-600 font-medium text-xs uppercase tracking-wider whitespace-nowrap sticky top-0 z-20 bg-slate-50">Unit Cost</th>
                    <th className="text-right px-4 py-3.5 text-slate-600 font-medium text-xs uppercase tracking-wider whitespace-nowrap sticky top-0 z-20 bg-slate-50">Current Stock</th>
                    <th className="text-right px-4 py-3.5 text-slate-600 font-medium text-xs uppercase tracking-wider whitespace-nowrap sticky top-0 z-20 bg-slate-50">Stock Value</th>
                    <th className="text-left px-4 py-3.5 text-slate-600 font-medium text-xs uppercase tracking-wider whitespace-nowrap sticky top-0 z-20 bg-slate-50">Status</th>
                    <th className="text-left px-4 py-3.5 text-slate-600 font-medium text-xs uppercase tracking-wider whitespace-nowrap sticky top-0 md:right-0 z-30 bg-slate-50 border-l border-slate-200 md:shadow-[-3px_0_6px_-2px_rgba(15,23,42,0.06)]">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {flattenedRows.map((row, idx) => {
                    const p = row.product;
                    const b = row.batch;
                    const isCut = row.rack.toUpperCase() === 'CUT' || row.location.toUpperCase() === 'CUT';
                    const nonCutRack = row.rack.toUpperCase() === 'CUT' ? '' : row.rack;
                    const nonCutLoc = row.location.toUpperCase() === 'CUT' ? '' : row.location;
                    return (
                      <tr
                        key={`${p._id}-${b?.batchNo || 'nobatch'}-${idx}`}
                        className={`transition-colors group ${
                          row.isNegative ? 'bg-red-50/75 hover:bg-red-100/80' : 'hover:bg-[#F1F5F9]'
                        }`}
                      >
                        <td className={`w-[200px] min-w-[200px] px-4 py-3.5 font-medium whitespace-nowrap md:sticky md:left-0 z-10 md:shadow-[3px_0_6px_-2px_rgba(15,23,42,0.08)] ${
                          row.isNegative ? 'bg-red-50 group-hover:bg-red-100 text-[#DC2626]' : 'bg-white group-hover:bg-[#F1F5F9] text-slate-900'
                        }`}>
                          <div className="flex items-center gap-1 truncate max-w-[175px]" title={p.name}>
                            {row.isNegative && <AlertTriangle className="w-3.5 h-3.5 text-[#DC2626] shrink-0" />}
                            <span>{p.name}</span>
                          </div>
                          {row.batchCount > 1 && row.isFirstForProduct && (
                            <span className="text-[10px] text-slate-500 font-normal">
                              Total: {fmtQty2(p.currentStock || 0, p.unit)} ({row.batchCount} batches)
                            </span>
                          )}
                        </td>
                        {visibleCols.sku && <td className="px-4 py-3.5 text-slate-600 font-mono text-xs whitespace-nowrap">{p.sku || '-'}</td>}
                        {visibleCols.category && <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap">{p.category || '-'}</td>}
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          {b ? (
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold border font-mono ${
                              row.isNegative ? 'bg-red-100 text-[#DC2626] border-red-300' : 'bg-blue-50 text-blue-700 border-blue-200'
                            }`}>
                              {b.batchNo}
                            </span>
                          ) : (
                            <span className="text-slate-500 font-mono text-xs">{p.batchNo || '-'}</span>
                          )}
                        </td>
                        {visibleCols.shadeNo && <td className="px-4 py-3.5 text-slate-700 text-xs whitespace-nowrap">{cleanVal(b?.shadeNo) || '-'}</td>}
                        {visibleCols.designNo && <td className="px-4 py-3.5 text-slate-700 text-xs whitespace-nowrap">{cleanVal(b?.designNo || p.designNo) || '-'}</td>}
                        {visibleCols.shadeCode && <td className="px-4 py-3.5 text-slate-700 text-xs whitespace-nowrap">{cleanVal(b?.shadeCode || p.shadeCode) || '-'}</td>}
                        {visibleCols.rackLocation && (
                          <td className="px-4 py-3.5 text-slate-600 text-xs whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5">
                              {isCut && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-800 border border-sky-200">
                                  CUT
                                </span>
                              )}
                              {(nonCutRack || nonCutLoc) ? (
                                <span>{[nonCutRack, nonCutLoc].filter(Boolean).join(' / ')}</span>
                              ) : !isCut ? (
                                <span className="text-slate-400">-</span>
                              ) : null}
                            </span>
                          </td>
                        )}
                        <td className="px-4 py-3.5 text-right text-slate-700 whitespace-nowrap tabular-nums">
                          {fmtCurr2(row.unitCost)}
                        </td>
                        <td className={`px-4 py-3.5 text-right font-bold whitespace-nowrap tabular-nums ${
                          row.isNegative ? 'text-[#DC2626]' : 'text-slate-900'
                        }`}>
                          <span className="inline-flex items-center justify-end gap-1">
                            {row.isNegative && <AlertTriangle className="w-3.5 h-3.5 text-[#DC2626]" />}
                            {fmtQty2(row.qty, p.unit)}
                          </span>
                        </td>
                        <td className={`px-4 py-3.5 text-right font-semibold whitespace-nowrap tabular-nums ${
                          row.isNegative ? 'text-[#DC2626]' : row.isLow ? 'text-amber-700' : 'text-emerald-600'
                        }`}>
                          <span className="inline-flex items-center justify-end gap-1">
                            {row.isNegative && <AlertTriangle className="w-3.5 h-3.5 text-[#DC2626]" />}
                            {fmtCurr2(row.stockValue)}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          {row.isNegative ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold text-[#DC2626] bg-red-100 border border-red-300">
                              <AlertTriangle className="w-3 h-3" /> Negative Stock
                            </span>
                          ) : row.isZero ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium text-slate-600 bg-slate-100 border border-slate-200">
                              Zero Stock
                            </span>
                          ) : row.isLow ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium text-red-700 bg-red-50 border border-red-200">
                              <AlertCircle className="w-3 h-3" /> Low Stock
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200">
                              In Stock
                            </span>
                          )}
                        </td>
                        <td className={`px-4 py-3.5 whitespace-nowrap md:sticky md:right-0 z-10 border-l border-slate-200 md:shadow-[-3px_0_6px_-2px_rgba(15,23,42,0.06)] ${
                          row.isNegative ? 'bg-red-50 group-hover:bg-red-100' : 'bg-white group-hover:bg-[#F1F5F9]'
                        }`}>
                          <div className="flex items-center gap-2 opacity-80 group-hover:opacity-100 transition-opacity">
                            <button onClick={() => openAdjust(p)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:text-slate-900 hover:border-[#D4D4D4] transition text-xs font-medium bg-white">
                              <Settings2 className="w-3.5 h-3.5" /> Adjust
                            </button>
                            <button onClick={() => openLocationTransfer(p)} title="Transfer location / godown" className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-violet-200 text-violet-600 hover:bg-violet-50 hover:border-violet-400 transition text-xs font-medium bg-white">
                              <ArrowRightLeft className="w-3.5 h-3.5" /> Transfer
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
                    <td className="px-4 py-3 text-left md:sticky md:left-0 z-10 bg-slate-100">
                      Totals ({flattenedRows.length} rows)
                    </td>
                    <td
                      colSpan={
                        2 +
                        (visibleCols.sku ? 1 : 0) +
                        (visibleCols.category ? 1 : 0) +
                        (visibleCols.shadeNo ? 1 : 0) +
                        (visibleCols.designNo ? 1 : 0) +
                        (visibleCols.shadeCode ? 1 : 0) +
                        (visibleCols.rackLocation ? 1 : 0)
                      }
                      className="px-4 py-3 text-xs font-medium text-slate-500"
                    />
                    <td className={`px-4 py-3 text-right whitespace-nowrap tabular-nums ${footerTotals.totalQty < 0 ? 'text-[#DC2626]' : 'text-slate-900'}`}>
                      {fmtQty2(footerTotals.totalQty, 'Meter')}
                    </td>
                    <td className={`px-4 py-3 text-right whitespace-nowrap tabular-nums ${footerTotals.totalValue < 0 ? 'text-[#DC2626]' : 'text-emerald-700'}`}>
                      {fmtCurr2(footerTotals.totalValue)}
                    </td>
                    <td colSpan={2} className="px-4 py-3" />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* Adjust Modal */}
      {showModal && adjusting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-50 backdrop-blur-sm">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-2xl">
            <div className="flex items-center justify-between p-6 border-b border-slate-200">
              <h3 className="text-slate-900 font-bold text-lg">Adjust Stock</h3>
              <button onClick={() => setShowModal(false)} className="text-slate-600 hover:text-slate-900 transition"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <p className="text-xs text-slate-600">Product</p>
                <p className="text-slate-900 font-semibold">{adjusting.name}</p>
                <p className="text-xs text-slate-600 mt-0.5">Current Stock: {parseFloat((adjusting.currentStock || 0).toFixed(2))} {adjusting.unit}</p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Adjustment Type</label>
                <div className="flex rounded-xl overflow-hidden border border-slate-200">
                  {[{ id: 'add', label: 'Add Stock', icon: TrendingUp }, { id: 'subtract', label: 'Reduce Stock', icon: TrendingDown }].map(t => (
                    <button key={t.id} type="button" onClick={() => setForm({ ...form, type: t.id })}
                      className={`flex-1 py-2.5 text-sm font-medium flex items-center justify-center gap-2 transition ${form.type === t.id ? (t.id === 'add' ? 'bg-green-400/20 text-green-400' : 'bg-red-400/20 text-red-400') : 'bg-[#F1F5F9] text-slate-600 hover:text-slate-900'}`}>
                      <t.icon className="w-4 h-4" /> {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Quantity to {form.type === 'add' ? 'Add' : 'Remove'}</label>
                <DecimalNumberInput
                  min={0}
                  value={form.quantity}
                  onChangeValue={val => setForm({ ...form, quantity: val })}
                  placeholder="0"
                  className="w-full px-3 py-2.5 rounded-lg bg-[#F1F5F9] border border-slate-200 text-slate-900 focus:outline-none focus:border-[#D4D4D4] text-sm transition"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  Batch No. {form.type === 'subtract' && batches.length > 0 ? <span className="text-red-500">*</span> : <span className="text-slate-400">(Auto-generated on Inward if blank)</span>}
                </label>
                {loadingBatches ? (
                  <div className="flex items-center gap-2 text-xs text-slate-500 py-2"><Loader2 className="w-3 h-3 animate-spin" /> Loading batches...</div>
                ) : batches.length > 0 ? (
                  <select
                    value={form.batchNo}
                    onChange={e => {
                      const bObj = batches.find(b => b.batchNo === e.target.value);
                      setForm({
                        ...form,
                        batchId: bObj?._id || '',
                        batchNo: e.target.value,
                        shadeNo: bObj?.shadeNo || '',
                        designNo: bObj?.designNo || adjusting?.designNo || '',
                        shadeCode: bObj?.shadeCode || adjusting?.shadeCode || '',
                        rack: bObj?.rack || '',
                        location: bObj?.location || adjusting?.location || '',
                      });
                    }}
                    className="w-full px-3 py-2.5 rounded-lg bg-[#F1F5F9] border border-slate-200 text-slate-900 focus:outline-none focus:border-[#D4D4D4] text-sm transition"
                  >
                    <option value="">{form.type === 'subtract' ? '— Select Batch to Reduce —' : '— Auto / No Batch —'}</option>
                    {batches
                      .filter(b => form.type !== 'subtract' || (b.currentStock || 0) > 0.0001)
                      .map(b => (
                      <option key={b._id || b.batchNo} value={b.batchNo}>
                        {b.batchNo} (Stock: {fmtQty2(b.currentStock || 0, adjusting?.unit)}
                        {b.shadeNo ? ` • Shade: ${b.shadeNo}` : ''}
                        {b.rack ? ` • Rack: ${b.rack}` : ''}
                        {b.location ? ` • Loc: ${b.location}` : ''})
                      </option>
                    ))}
                  </select>
                ) : form.type === 'subtract' ? (
                  <div className="px-3 py-2.5 rounded-lg bg-slate-100 border border-slate-200 text-xs text-slate-500">
                    No active batches available to reduce for this item.
                  </div>
                ) : (
                  <input value={form.batchNo} onChange={e => setForm({ ...form, batchId: '', batchNo: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg bg-[#F1F5F9] border border-slate-200 text-slate-900 focus:outline-none focus:border-[#D4D4D4] text-sm transition"
                    placeholder="Leave blank for AUTO-YYYYMMDD-01 or enter batch no." />
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Rack <span className="text-slate-400">(Optional)</span></label>
                  <input value={form.rack} onChange={e => setForm({ ...form, rack: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg bg-[#F1F5F9] border border-slate-200 text-slate-900 focus:outline-none focus:border-[#D4D4D4] text-sm transition"
                    placeholder="e.g. Rack A1" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Location / Godown <span className="text-slate-400">(Optional)</span></label>
                  <input value={form.location} onChange={e => setForm({ ...form, location: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg bg-[#F1F5F9] border border-slate-200 text-slate-900 focus:outline-none focus:border-[#D4D4D4] text-sm transition"
                    placeholder="e.g. Godown 1" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Reason</label>
                <select value={form.reason} onChange={e => setForm({ ...form, reason: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-lg bg-[#F1F5F9] border border-slate-200 text-slate-900 focus:outline-none focus:border-[#D4D4D4] text-sm transition">
                  {['Physical Count', 'Damage / Spoilage', 'Return to Supplier', 'Internal Consumption', 'Data Entry Error'].map(r => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Notes (Optional)</label>
                <textarea value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} rows={2}
                  className="w-full px-3 py-2 rounded-lg bg-[#F1F5F9] border border-slate-200 text-slate-900 focus:outline-none focus:border-[#D4D4D4] text-sm transition resize-none" />
              </div>
            </div>
            <div className="flex gap-3 p-6 border-t border-slate-200">
              <button onClick={() => setShowModal(false)} className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:text-slate-900 hover:border-[#D4D4D4] font-medium text-sm transition">Cancel</button>
              <button onClick={handleSave} disabled={saving} className={`flex-1 py-2.5 rounded-xl text-slate-900 font-semibold text-sm hover:opacity-90 disabled:opacity-60 transition flex items-center justify-center gap-2 ${form.type === 'add' ? 'bg-green-500' : 'bg-red-500'}`}>
                {saving && <Loader2 className="w-4 h-4 animate-spin" />} Confirm Adjustment
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======= LOCATION / GODOWN TRANSFER MODAL ======= */}
      {showLocationModal && locationItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-2xl">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-violet-50 rounded-t-2xl">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-violet-100 flex items-center justify-center">
                  <Warehouse className="w-5 h-5 text-violet-600" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">Location / Godown Transfer</h3>
                  <p className="text-xs text-slate-500 mt-0.5">Change storage location (Renk / Godown)</p>
                </div>
              </div>
              <button onClick={() => setShowLocationModal(false)} className="p-2 rounded-xl hover:bg-violet-100 text-slate-500 hover:text-slate-900 transition">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {/* Item Info */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-xs text-slate-500 font-medium uppercase tracking-wider mb-1">Item</p>
                <p className="text-slate-900 font-semibold text-sm">{locationItem.name}</p>
                {locationItem.sku && <p className="text-xs text-slate-500 font-mono mt-0.5">SKU: {locationItem.sku}</p>}
                <p className="text-xs text-slate-500 mt-0.5">Stock: {parseFloat((locationItem.currentStock || 0).toFixed(2))} {locationItem.unit}</p>
              </div>

              {/* From → To */}
              <div className="flex items-center gap-3">
                <div className="flex-1">
                  <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1.5">Current Location</p>
                  <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-slate-100 border border-slate-200">
                    <MapPin className="w-3.5 h-3.5 text-slate-400" />
                    <span className="text-sm text-slate-700 font-medium">{locationItem.location || 'Not set'}</span>
                  </div>
                </div>
                <div className="mt-5">
                  <ArrowRightLeft className="w-5 h-5 text-violet-400" />
                </div>
                <div className="flex-1">
                  <p className="text-[11px] font-semibold text-violet-600 uppercase tracking-wider mb-1.5">New Location</p>
                  <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-violet-50 border border-violet-200 focus-within:border-violet-400 transition">
                    <MapPin className="w-3.5 h-3.5 text-violet-400" />
                    <input
                      autoFocus
                      value={newLocation}
                      onChange={e => setNewLocation(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && handleLocationTransfer()}
                      placeholder="Enter location..."
                      className="flex-1 bg-transparent text-sm text-slate-900 placeholder-violet-300 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Quick Presets */}
              <div>
                <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-2">Quick Presets</p>
                <div className="flex flex-wrap gap-2">
                  {['Godown 1', 'Godown 2', 'Godown 3', 'Shop Floor', 'Store Room', 'Main Rack', 'Cold Storage', 'Dispatch Area'].map(loc => (
                    <button
                      key={loc}
                      onClick={() => setNewLocation(loc)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition ${
                        newLocation === loc
                          ? 'bg-violet-600 border-violet-600 text-white'
                          : 'border-slate-200 text-slate-600 hover:border-violet-300 hover:text-violet-700 hover:bg-violet-50'
                      }`}>
                      {loc}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="flex gap-3 px-6 py-4 border-t border-slate-200 bg-slate-50 rounded-b-2xl">
              <button onClick={() => setShowLocationModal(false)} className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-white font-medium text-sm transition">
                Cancel
              </button>
              <button
                onClick={handleLocationTransfer}
                disabled={locationSaving || !newLocation.trim()}
                className="flex-1 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-semibold text-sm transition flex items-center justify-center gap-2 disabled:opacity-60 shadow-md shadow-violet-200">
                {locationSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRightLeft className="w-4 h-4" />}
                Confirm Transfer
              </button>
            </div>
          </div>
        </div>
      )}

      {showAddItemModal && (
        <QuickAddItemModal
          onClose={() => setShowAddItemModal(false)}
          onAdded={() => {
            setShowAddItemModal(false);
            fetchInventory();
          }}
        />
      )}
    </div>
  );
}
