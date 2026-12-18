'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import DetailedReportShell from '../../../../../components/reports/DetailedReportShell';
import { reportsApi } from '../../../../../lib/erp-api';
import {
  exportReportExcel,
  exportReportPDF,
  fmtDate,
  getMonthDateRange,
  ExportColumn,
} from '../../../../../lib/report-export';
import { Search, Loader2, Layers, ArrowDownLeft, ArrowUpRight, AlertTriangle, SlidersHorizontal } from 'lucide-react';
import toast from 'react-hot-toast';

type StockStatusFilter = 'all' | 'in_stock' | 'negative' | 'zero';

const formatUnitSuffix = (unit?: string) => {
  const u = (unit || '').trim();
  if (!u) return '';
  if (u.toLowerCase() === 'meter' || u.toLowerCase() === 'meters' || u.toLowerCase() === 'mtr') return 'm';
  return u;
};

const fmtQty2 = (qty: number, unit?: string) => {
  const num = Number(qty || 0);
  const formatted = num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const suffix = formatUnitSuffix(unit);
  return suffix ? `${formatted} ${suffix}` : formatted;
};

const fmtCurrency2 = (val: number) => {
  const num = Number(val || 0);
  const abs = Math.abs(num).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return num < 0 ? `-₹${abs}` : `₹${abs}`;
};

const cleanStr = (v: any) => {
  const s = String(v ?? '').trim();
  return !s || s === '-' ? '' : s;
};

export default function StockDetailAndBatchReportPage() {
  const defaultRange = getMonthDateRange();
  const [fromDate, setFromDate] = useState(defaultRange.fromDate);
  const [toDate, setToDate] = useState(defaultRange.toDate);
  const [productId, setProductId] = useState('');
  const [search, setSearch] = useState('');
  const [batchNoFilter, setBatchNoFilter] = useState('');
  const [shadeNoFilter, setShadeNoFilter] = useState('');
  const [designNoFilter, setDesignNoFilter] = useState('');
  const [shadeCodeFilter, setShadeCodeFilter] = useState('');
  const [rackFilter, setRackFilter] = useState('');
  const [locationFilter, setLocationFilter] = useState('');
  const [viewMode, setViewMode] = useState<'both' | 'batch' | 'history'>('both');
  const [hideZeroStock, setHideZeroStock] = useState(true);
  const [stockFilter, setStockFilter] = useState<StockStatusFilter>('all');
  const [showColMenu, setShowColMenu] = useState(false);
  const [visibleCols, setVisibleCols] = useState({
    shadeNo: true,
    designNo: true,
    shadeCode: true,
    rackLocation: true,
  });

  const [batchRows, setBatchRows] = useState<any[]>([]);
  const [movements, setMovements] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await reportsApi.getStockItemDetail({
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        productId: productId || undefined,
        search: search.trim() || undefined,
        batchNo: batchNoFilter.trim() || undefined,
        shadeNo: shadeNoFilter.trim() || undefined,
        designNo: designNoFilter.trim() || undefined,
        shadeCode: shadeCodeFilter.trim() || undefined,
        rack: rackFilter.trim() || undefined,
        location: locationFilter.trim() || undefined,
      });
      const payload = res.data?.data || {};
      setBatchRows(payload.batchStockRows || []);
      setMovements(payload.movements || []);
      setSummary(payload.summary || null);
      if (Array.isArray(payload.products)) setProducts(payload.products);
    } catch {
      toast.error('Failed to load Item Batch / Stock Report');
      setBatchRows([]);
      setMovements([]);
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, productId, search, batchNoFilter, shadeNoFilter, designNoFilter, shadeCodeFilter, rackFilter, locationFilter]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const visibleBatchRows = useMemo(() => {
    return batchRows.filter((row) => {
      const closing = Number(row.closingQty || 0);
      const isZero = Math.abs(closing) <= 0.0001;
      const isNeg = closing < -0.0001 || Number(row.stockValue || 0) < -0.001;
      if (hideZeroStock && isZero && stockFilter !== 'zero') return false;
      if (stockFilter === 'in_stock' && closing <= 0.0001) return false;
      if (stockFilter === 'negative' && !isNeg) return false;
      if (stockFilter === 'zero' && !isZero) return false;
      return true;
    });
  }, [batchRows, hideZeroStock, stockFilter]);

  const footerTotals = useMemo(() => {
    const r2 = (n: number) => Math.round(n * 100) / 100;
    const totalOpeningQty = visibleBatchRows.reduce((s, r) => s + Number(r.openingQty || 0), 0);
    const totalInQty = visibleBatchRows.reduce((s, r) => s + Number(r.inQty || 0), 0);
    const totalOutQty = visibleBatchRows.reduce((s, r) => s + Number(r.outQty || 0), 0);
    const totalClosingQty = visibleBatchRows.reduce((s, r) => s + Number(r.closingQty || 0), 0);
    const totalStockValue = visibleBatchRows.reduce((s, r) => s + Number(r.stockValue || 0), 0);
    return {
      totalOpeningQty: r2(totalOpeningQty),
      totalInQty: r2(totalInQty),
      totalOutQty: r2(totalOutQty),
      totalClosingQty: r2(totalClosingQty),
      totalStockValue: r2(totalStockValue),
    };
  }, [visibleBatchRows]);

  const batchExportCols: ExportColumn[] = useMemo(() => {
    const cols: ExportColumn[] = [
      { label: 'Item Name', getValue: (r) => r.itemName || '-' },
      { label: 'Batch/Lot No', getValue: (r) => r.batchNo || '-' },
    ];
    if (visibleCols.shadeNo) cols.push({ label: 'Shade / Dye Lot No.', getValue: (r) => cleanStr(r.shadeNo) || '-' });
    if (visibleCols.designNo) cols.push({ label: 'Design No. (D.No.)', getValue: (r) => cleanStr(r.designNo) || '-' });
    if (visibleCols.shadeCode) cols.push({ label: 'Colour / Shade Code', getValue: (r) => cleanStr(r.shadeCode) || '-' });
    if (visibleCols.rackLocation) {
      cols.push({
        label: 'Rack / Location',
        getValue: (r) => [cleanStr(r.rack), cleanStr(r.location)].filter(Boolean).join(' / ') || '-',
      });
    }
    cols.push(
      { label: 'Material', getValue: (r) => cleanStr(r.materialType) || '-' },
      { label: 'Width', getValue: (r) => cleanStr(r.fabricWidth) || '-' },
      { label: 'Supplier / Mill', getValue: (r) => cleanStr(r.supplierMillName) || '-' },
      { label: 'Opening Qty', getValue: (r) => fmtQty2(r.openingQty, r.unit) },
      { label: 'In Qty', getValue: (r) => fmtQty2(r.inQty, r.unit) },
      { label: 'Out Qty', getValue: (r) => fmtQty2(r.outQty, r.unit) },
      { label: 'Closing Qty', getValue: (r) => fmtQty2(r.closingQty, r.unit) },
      { label: 'Stock Value (Rs)', getValue: (r) => fmtCurrency2(r.stockValue) }
    );
    return cols;
  }, [visibleCols]);

  const movementExportCols: ExportColumn[] = [
    { label: 'Date', getValue: (m) => fmtDate(m.date) },
    { label: 'Voucher No', getValue: (m) => m.voucherNo || '-' },
    { label: 'Type', getValue: (m) => m.type || '-' },
    { label: 'Customer / Supplier', getValue: (m) => `${m.partyType ? `${m.partyType}: ` : ''}${m.partyName || '-'}` },
    { label: 'Item Name', getValue: (m) => m.itemName || '-' },
    { label: 'Batch/Lot No', getValue: (m) => m.batchNo || '-' },
    { label: 'Shade / Dye Lot No.', getValue: (m) => m.shadeNo || '-' },
    { label: 'Design No. (D.No.)', getValue: (m) => m.designNo || '-' },
    { label: 'Colour / Shade Code', getValue: (m) => m.shadeCode || '-' },
    {
      label: 'Rack / Location',
      getValue: (m) => [cleanStr(m.rack), cleanStr(m.location)].filter(Boolean).join(' / ') || '-',
    },
    { label: 'In Qty', getValue: (m) => fmtQty2(m.inQty || 0, m.unit) },
    { label: 'Out Qty', getValue: (m) => fmtQty2(m.outQty || 0, m.unit) },
    { label: 'Rate', getValue: (m) => fmtCurrency2(m.rate || 0) },
    { label: 'Amount (Rs)', getValue: (m) => fmtCurrency2(m.amount || 0) },
  ];

  const buildFooterExportRow = () => {
    const emptyMiddleCount = Math.max(0, batchExportCols.length - 6);
    return [
      `Totals (${visibleBatchRows.length} rows)`,
      ...Array(emptyMiddleCount).fill(''),
      fmtQty2(footerTotals.totalOpeningQty, 'Meter'),
      fmtQty2(footerTotals.totalInQty, 'Meter'),
      fmtQty2(footerTotals.totalOutQty, 'Meter'),
      fmtQty2(footerTotals.totalClosingQty, 'Meter'),
      fmtCurrency2(footerTotals.totalStockValue),
    ];
  };

  const handleExcel = () => {
    if (viewMode === 'history') {
      if (!movements.length) {
        toast.error('No movement rows to export');
        return;
      }
      exportReportExcel('Stock_Transaction_History', 'Movements', movementExportCols, movements);
      return;
    }
    if (!visibleBatchRows.length) {
      toast.error('No stock rows to export');
      return;
    }
    exportReportExcel('Item_Batch_Stock_Report', 'Batch Stock', batchExportCols, visibleBatchRows, buildFooterExportRow());
  };

  const handlePDF = () => {
    const subtitle = `Period: ${fromDate || 'All'} to ${toDate || 'Today'} | Filter: ${stockFilter.replace('_', ' ').toUpperCase()}${hideZeroStock ? ' (Zero Stock Hidden)' : ''}`;
    if (viewMode === 'history') {
      if (!movements.length) {
        toast.error('No movement rows to export');
        return;
      }
      exportReportPDF(
        'Stock_Transaction_History',
        'Stock Movement & Transaction History',
        subtitle,
        movementExportCols,
        movements
      );
      return;
    }
    if (!visibleBatchRows.length) {
      toast.error('No stock rows to export');
      return;
    }
    exportReportPDF(
      'Item_Batch_Stock_Report',
      'Item Batch / Stock Report',
      subtitle,
      batchExportCols,
      visibleBatchRows,
      buildFooterExportRow()
    );
  };

  const formatQty = (qty: number, unit: string, zeroAsZero = false) => {
    const clean = parseFloat(Number(qty || 0).toFixed(3));
    if (zeroAsZero && clean === 0) return '0';
    return `${clean} ${unit || ''}`.trim();
  };

  return (
    <DetailedReportShell
      title="Item Batch / Stock Report"
      subtitle="Opening, purchased (In), sold (Out), closing stock, batch/shade/rack valuation, and full date-wise transaction history."
      badge="Inventory"
      onExportExcel={handleExcel}
      onExportPDF={handlePDF}
      onRefresh={fetchReport}
      loading={loading}
      filters={
        <div className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">From Date</label>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-purple-500"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">To Date</label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-purple-500"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Select Item</label>
              <select
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-900 bg-white focus:outline-none focus:border-purple-500"
              >
                <option value="">All Items ({products.length})</option>
                {products.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Search</label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search item, batch, shade, design, colour, rack..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-purple-500"
                />
              </div>
            </div>

            <div className="md:col-span-2 flex gap-1">
              {(
                [
                  { k: 'both', label: 'All' },
                  { k: 'batch', label: 'Stock' },
                  { k: 'history', label: 'History' },
                ] as const
              ).map((t) => (
                <button
                  key={t.k}
                  type="button"
                  onClick={() => setViewMode(t.k)}
                  className={`flex-1 py-2 rounded-lg text-xs font-bold border transition ${
                    viewMode === t.k
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2 pt-2 border-t border-slate-100 items-end">
            <div>
              <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1">Batch No.</label>
              <input
                type="text"
                value={batchNoFilter}
                onChange={(e) => setBatchNoFilter(e.target.value)}
                placeholder="Filter batch..."
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-purple-500"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1">Shade / Dye Lot</label>
              <input
                type="text"
                value={shadeNoFilter}
                onChange={(e) => setShadeNoFilter(e.target.value)}
                placeholder="Filter shade lot..."
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-purple-500"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1">Design No.</label>
              <input
                type="text"
                value={designNoFilter}
                onChange={(e) => setDesignNoFilter(e.target.value)}
                placeholder="Filter D.No..."
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-purple-500"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1">Colour / Shade Code</label>
              <input
                type="text"
                value={shadeCodeFilter}
                onChange={(e) => setShadeCodeFilter(e.target.value)}
                placeholder="Filter colour..."
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-purple-500"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1">Rack</label>
              <input
                type="text"
                value={rackFilter}
                onChange={(e) => setRackFilter(e.target.value)}
                placeholder="Filter rack..."
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-purple-500"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1">Location</label>
              <input
                type="text"
                value={locationFilter}
                onChange={(e) => setLocationFilter(e.target.value)}
                placeholder="Filter location..."
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-purple-500"
              />
            </div>
            {(batchNoFilter || shadeNoFilter || designNoFilter || shadeCodeFilter || rackFilter || locationFilter) && (
              <div>
                <button
                  type="button"
                  onClick={() => {
                    setBatchNoFilter('');
                    setShadeNoFilter('');
                    setDesignNoFilter('');
                    setShadeCodeFilter('');
                    setRackFilter('');
                    setLocationFilter('');
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700"
                >
                  Clear Filters
                </button>
              </div>
            )}
          </div>
        </div>
      }
      summaryCards={
        summary && (
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Opening Qty</p>
              <p className="text-lg font-bold text-slate-900 mt-0.5">{fmtQty2(footerTotals.totalOpeningQty, 'Meter')}</p>
            </div>
            <div className="bg-white border border-emerald-200 rounded-xl p-3 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-emerald-700">Purchased (In Qty)</p>
              <p className="text-lg font-bold text-emerald-700 mt-0.5">+{fmtQty2(footerTotals.totalInQty, 'Meter')}</p>
            </div>
            <div className="bg-white border border-rose-200 rounded-xl p-3 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-rose-700">Sold (Out Qty)</p>
              <p className="text-lg font-bold text-rose-700 mt-0.5">-{fmtQty2(footerTotals.totalOutQty, 'Meter')}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Closing Qty</p>
              <p className={`text-lg font-bold mt-0.5 ${footerTotals.totalClosingQty < 0 ? 'text-[#DC2626]' : 'text-slate-900'}`}>
                {fmtQty2(footerTotals.totalClosingQty, 'Meter')}
              </p>
            </div>
            <div className="bg-white border border-purple-200 rounded-xl p-3 shadow-sm bg-purple-50/30">
              <p className="text-[11px] font-semibold uppercase text-purple-700">
                Total Closing Stock Value
              </p>
              <p className={`text-lg font-bold mt-0.5 ${footerTotals.totalStockValue < 0 ? 'text-[#DC2626]' : 'text-purple-800'}`}>
                {fmtCurrency2(footerTotals.totalStockValue)}
              </p>
            </div>
          </div>
        )
      }
    >
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl py-16 flex justify-center">
          <Loader2 className="w-7 h-7 animate-spin text-purple-600" />
        </div>
      ) : (
        <div className="space-y-5">
          {/* Table 1: Item Batch / Stock Report */}
          {(viewMode === 'both' || viewMode === 'batch') && (
            <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                  <Layers className="w-4 h-4 text-purple-600" />
                  <span>Item Batch / Stock Summary</span>
                  <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 text-[11px] font-bold">
                    {visibleBatchRows.length} / {batchRows.length} shown
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 print:hidden">
                  {/* Stock Status Filter Pills */}
                  <div className="flex rounded-lg overflow-hidden border border-slate-200 bg-white">
                    {([
                      { id: 'all', label: 'All' },
                      { id: 'in_stock', label: 'In Stock' },
                      { id: 'negative', label: 'Negative Stock' },
                      { id: 'zero', label: 'Zero Stock' },
                    ] as const).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setStockFilter(opt.id);
                          if (opt.id === 'zero') setHideZeroStock(false);
                        }}
                        className={`px-2.5 py-1 text-[11px] font-semibold transition ${
                          stockFilter === opt.id
                            ? opt.id === 'negative'
                              ? 'bg-[#DC2626] text-white'
                              : 'bg-slate-900 text-white'
                            : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {/* Hide Zero Stock Toggle (Default ON) */}
                  <label className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg border border-slate-200 bg-white cursor-pointer text-[11px] font-semibold text-slate-700 select-none">
                    <input
                      type="checkbox"
                      checked={hideZeroStock}
                      onChange={(e) => {
                        setHideZeroStock(e.target.checked);
                        if (e.target.checked && stockFilter === 'zero') setStockFilter('all');
                      }}
                      className="w-3.5 h-3.5 accent-purple-600 rounded"
                    />
                    <span>Hide Zero Stock</span>
                  </label>

                  {/* Column Visibility Dropdown */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setShowColMenu((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" /> Columns
                    </button>
                    {showColMenu && (
                      <div className="absolute right-0 top-full mt-1 w-48 bg-white border border-slate-200 rounded-xl shadow-xl p-2 z-40 space-y-1">
                        {[
                          { key: 'shadeNo', label: 'Shade / Dye Lot' },
                          { key: 'designNo', label: 'Design No.' },
                          { key: 'shadeCode', label: 'Colour / Shade Code' },
                          { key: 'rackLocation', label: 'Rack / Location' },
                        ].map((col) => (
                          <label key={col.key} className="flex items-center gap-2 px-2 py-1 rounded hover:bg-slate-50 text-xs text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={visibleCols[col.key as keyof typeof visibleCols]}
                              onChange={(e) => setVisibleCols((prev) => ({ ...prev, [col.key]: e.target.checked }))}
                              className="w-3.5 h-3.5 accent-purple-600"
                            />
                            <span>{col.label}</span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>

                  {productId && (
                    <button
                      type="button"
                      onClick={() => setProductId('')}
                      className="text-[11px] font-semibold text-purple-700 hover:underline px-1"
                    >
                      Show All Items
                    </button>
                  )}
                </div>
              </div>

              {visibleBatchRows.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500">
                  No stock batches match the selected filters.
                </div>
              ) : (
                <div className="erp-table-scroll overflow-auto max-h-[65vh] relative">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#f8fafc] border-b border-slate-200 text-slate-800 font-bold">
                        <th className="w-[210px] min-w-[210px] px-3 py-2.5 border-r border-slate-200 whitespace-nowrap sticky top-0 md:left-0 z-30 bg-[#f8fafc]">Item Name</th>
                        <th className="w-[155px] min-w-[155px] px-3 py-2.5 border-r border-slate-200 whitespace-nowrap sticky top-0 md:left-[210px] z-30 bg-[#f8fafc] md:shadow-[3px_0_6px_-2px_rgba(15,23,42,0.08)]">Batch/Lot No</th>
                        {visibleCols.shadeNo && <th className="px-3 py-2.5 border-r border-slate-200 whitespace-nowrap sticky top-0 z-20 bg-[#f8fafc]">Shade / Dye Lot</th>}
                        {visibleCols.designNo && <th className="px-3 py-2.5 border-r border-slate-200 whitespace-nowrap sticky top-0 z-20 bg-[#f8fafc] w-[100px]">Design No.</th>}
                        {visibleCols.shadeCode && <th className="px-3 py-2.5 border-r border-slate-200 whitespace-nowrap sticky top-0 z-20 bg-[#f8fafc] w-[110px]">Colour / Shade Code</th>}
                        {visibleCols.rackLocation && <th className="px-3 py-2.5 border-r border-slate-200 whitespace-nowrap sticky top-0 z-20 bg-[#f8fafc]">Rack / Location</th>}
                        <th className="px-3 py-2.5 border-r border-slate-200 text-right whitespace-nowrap sticky top-0 z-20 bg-[#f8fafc]">Opening Qty</th>
                        <th className="px-3 py-2.5 border-r border-slate-200 text-right whitespace-nowrap sticky top-0 z-20 bg-[#f8fafc]">In Qty</th>
                        <th className="px-3 py-2.5 border-r border-slate-200 text-right whitespace-nowrap sticky top-0 z-20 bg-[#f8fafc]">Out Qty</th>
                        <th className="px-3 py-2.5 border-r border-slate-200 text-right whitespace-nowrap sticky top-0 z-20 bg-[#f8fafc]">Closing Qty</th>
                        <th className="px-3 py-2.5 text-right whitespace-nowrap sticky top-0 z-20 bg-[#f8fafc]">Stock Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {visibleBatchRows.map((row, idx) => {
                        const isNegative = Number(row.closingQty || 0) < -0.0001 || Number(row.stockValue || 0) < -0.001;
                        const rackClean = cleanStr(row.rack);
                        const locClean = cleanStr(row.location);
                        const isCut = rackClean.toUpperCase() === 'CUT' || locClean.toUpperCase() === 'CUT';
                        const nonCutLoc = locClean.toUpperCase() === 'CUT' ? '' : locClean;
                        const nonCutRack = rackClean.toUpperCase() === 'CUT' ? '' : rackClean;

                        return (
                          <tr
                            key={`${row.productId}-${row.batchNo}-${idx}`}
                            onClick={() => setProductId(row.productId)}
                            className={`group cursor-pointer transition-colors ${
                              isNegative
                                ? 'bg-red-50/75 hover:bg-red-100/80'
                                : 'hover:bg-purple-50'
                            }`}
                            title="Click to filter movement history for this item"
                          >
                            <td className={`w-[210px] min-w-[210px] px-3 py-2.5 border-r border-slate-200 font-medium md:sticky md:left-0 z-10 ${
                              isNegative ? 'bg-red-50 group-hover:bg-red-100 text-[#DC2626]' : 'bg-white group-hover:bg-purple-50 text-slate-900'
                            }`}>
                              <div className="flex items-center gap-1">
                                {isNegative && <AlertTriangle className="w-3.5 h-3.5 text-[#DC2626] shrink-0" />}
                                <span>{row.itemName}</span>
                              </div>
                              {(cleanStr(row.materialType) || cleanStr(row.fabricWidth)) && (
                                <div className="text-[10px] text-slate-500 mt-0.5">
                                  {[cleanStr(row.materialType), cleanStr(row.fabricWidth)].filter(Boolean).join(' • ')}
                                </div>
                              )}
                            </td>
                            <td className={`w-[155px] min-w-[155px] px-3 py-2.5 border-r border-slate-200 font-mono text-[11px] whitespace-nowrap md:sticky md:left-[210px] z-10 md:shadow-[3px_0_6px_-2px_rgba(15,23,42,0.08)] ${
                              isNegative ? 'bg-red-50 group-hover:bg-red-100 text-[#DC2626] font-bold' : 'bg-white group-hover:bg-purple-50 text-slate-700'
                            }`}>
                              {row.batchNo || '-'}
                            </td>
                            {visibleCols.shadeNo && (
                              <td className="px-3 py-2.5 border-r border-slate-200 text-slate-700 whitespace-nowrap">
                                {cleanStr(row.shadeNo) || '-'}
                              </td>
                            )}
                            {visibleCols.designNo && (
                              <td className="px-3 py-2.5 border-r border-slate-200 text-slate-700 whitespace-nowrap">
                                {cleanStr(row.designNo) || '-'}
                              </td>
                            )}
                            {visibleCols.shadeCode && (
                              <td className="px-3 py-2.5 border-r border-slate-200 text-slate-700 whitespace-nowrap">
                                {cleanStr(row.shadeCode) || '-'}
                              </td>
                            )}
                            {visibleCols.rackLocation && (
                              <td className="px-3 py-2.5 border-r border-slate-200 text-slate-700 whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  {isCut && (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-800 border border-sky-200">
                                      CUT
                                    </span>
                                  )}
                                  {(nonCutRack || nonCutLoc) ? (
                                    <span className="text-slate-700">{[nonCutRack, nonCutLoc].filter(Boolean).join(' / ')}</span>
                                  ) : !isCut ? (
                                    <span className="text-slate-400">-</span>
                                  ) : null}
                                </div>
                              </td>
                            )}
                            <td className="px-3 py-2.5 border-r border-slate-200 text-right text-slate-800 whitespace-nowrap tabular-nums">
                              {fmtQty2(row.openingQty, row.unit)}
                            </td>
                            <td className="px-3 py-2.5 border-r border-slate-200 text-right text-emerald-700 font-medium whitespace-nowrap tabular-nums">
                              {fmtQty2(row.inQty, row.unit)}
                            </td>
                            <td className="px-3 py-2.5 border-r border-slate-200 text-right text-rose-700 font-medium whitespace-nowrap tabular-nums">
                              {fmtQty2(row.outQty, row.unit)}
                            </td>
                            <td className={`px-3 py-2.5 border-r border-slate-200 text-right font-bold whitespace-nowrap tabular-nums ${
                              isNegative ? 'text-[#DC2626]' : 'text-slate-900'
                            }`}>
                              <span className="inline-flex items-center justify-end gap-1">
                                {isNegative && <AlertTriangle className="w-3.5 h-3.5 text-[#DC2626]" />}
                                {fmtQty2(row.closingQty, row.unit)}
                              </span>
                            </td>
                            <td className={`px-3 py-2.5 text-right font-bold whitespace-nowrap tabular-nums ${
                              isNegative ? 'text-[#DC2626]' : 'text-slate-900'
                            }`}>
                              <span className="inline-flex items-center justify-end gap-1">
                                {isNegative && <AlertTriangle className="w-3.5 h-3.5 text-[#DC2626]" />}
                                {fmtCurrency2(row.stockValue)}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
                        <td className="px-3 py-2.5 text-left border-r border-slate-200 md:sticky md:left-0 z-10 bg-slate-100">
                          Totals ({visibleBatchRows.length})
                        </td>
                        <td
                          colSpan={
                            1 +
                            (visibleCols.shadeNo ? 1 : 0) +
                            (visibleCols.designNo ? 1 : 0) +
                            (visibleCols.shadeCode ? 1 : 0) +
                            (visibleCols.rackLocation ? 1 : 0)
                          }
                          className="px-3 py-2.5 border-r border-slate-200 text-[11px] font-medium text-slate-500"
                        >
                          Opening + In - Out = Closing
                        </td>
                        <td className="px-3 py-2.5 text-right border-r border-slate-200 whitespace-nowrap tabular-nums">
                          {fmtQty2(footerTotals.totalOpeningQty, 'Meter')}
                        </td>
                        <td className="px-3 py-2.5 text-right border-r border-slate-200 text-emerald-700 whitespace-nowrap tabular-nums">
                          {fmtQty2(footerTotals.totalInQty, 'Meter')}
                        </td>
                        <td className="px-3 py-2.5 text-right border-r border-slate-200 text-rose-700 whitespace-nowrap tabular-nums">
                          {fmtQty2(footerTotals.totalOutQty, 'Meter')}
                        </td>
                        <td className={`px-3 py-2.5 text-right border-r border-slate-200 whitespace-nowrap tabular-nums ${footerTotals.totalClosingQty < 0 ? 'text-[#DC2626]' : 'text-slate-900'}`}>
                          {fmtQty2(footerTotals.totalClosingQty, 'Meter')}
                        </td>
                        <td className={`px-3 py-2.5 text-right text-sm font-extrabold whitespace-nowrap tabular-nums ${footerTotals.totalStockValue < 0 ? 'text-[#DC2626]' : 'text-slate-900'}`}>
                          {fmtCurrency2(footerTotals.totalStockValue)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Table 2: Complete Date-wise Purchase & Sales Movement History */}
          {(viewMode === 'both' || viewMode === 'history') && (
            <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <div className="text-xs font-bold text-slate-800">
                  Date-wise Purchase &amp; Sales History ({movements.length} transactions)
                </div>
              </div>

              {movements.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500">
                  No purchase, sale, return, or adjustment transactions in this date range.
                </div>
              ) : (
                <div className="erp-table-scroll overflow-auto max-h-[65vh] relative">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#f8fafc] border-b border-slate-200 text-slate-700 font-bold">
                        <th className="w-[100px] min-w-[100px] px-3 py-2 border-r border-slate-200 whitespace-nowrap sticky top-0 md:left-0 z-30 bg-[#f8fafc]">Date</th>
                        <th className="w-[105px] min-w-[105px] px-3 py-2 border-r border-slate-200 whitespace-nowrap sticky top-0 md:left-[100px] z-30 bg-[#f8fafc] md:shadow-[3px_0_6px_-2px_rgba(15,23,42,0.08)]">Type</th>
                        <th className="px-3 py-2 border-r border-slate-200 whitespace-nowrap sticky top-0 z-20 bg-[#f8fafc]">Voucher / Bill No</th>
                        <th className="px-3 py-2 border-r border-slate-200 whitespace-nowrap sticky top-0 z-20 bg-[#f8fafc]">Customer / Supplier</th>
                        <th className="px-3 py-2 border-r border-slate-200 whitespace-nowrap sticky top-0 z-20 bg-[#f8fafc]">Item Name</th>
                        <th className="px-3 py-2 border-r border-slate-200 whitespace-nowrap sticky top-0 z-20 bg-[#f8fafc]">Batch/Lot No</th>
                        <th className="px-3 py-2 border-r border-slate-200 whitespace-nowrap sticky top-0 z-20 bg-[#f8fafc]">Shade / Dye Lot</th>
                        <th className="px-3 py-2 border-r border-slate-200 whitespace-nowrap sticky top-0 z-20 bg-[#f8fafc]">Design No.</th>
                        <th className="px-3 py-2 border-r border-slate-200 whitespace-nowrap sticky top-0 z-20 bg-[#f8fafc]">Colour / Shade</th>
                        <th className="px-3 py-2 border-r border-slate-200 whitespace-nowrap sticky top-0 z-20 bg-[#f8fafc]">Rack / Location</th>
                        <th className="px-3 py-2 border-r border-slate-200 text-right whitespace-nowrap sticky top-0 z-20 bg-[#f8fafc]">In Qty</th>
                        <th className="px-3 py-2 border-r border-slate-200 text-right whitespace-nowrap sticky top-0 z-20 bg-[#f8fafc]">Out Qty</th>
                        <th className="px-3 py-2 border-r border-slate-200 text-right whitespace-nowrap sticky top-0 z-20 bg-[#f8fafc]">Rate</th>
                        <th className="px-3 py-2 text-right whitespace-nowrap sticky top-0 z-20 bg-[#f8fafc]">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {movements.map((m, idx) => (
                        <tr key={`${m.voucherNo}-${m.productId}-${idx}`} className="group hover:bg-slate-50">
                          <td className="w-[100px] min-w-[100px] px-3 py-2 border-r border-slate-200 whitespace-nowrap text-slate-600 md:sticky md:left-0 z-10 bg-white group-hover:bg-slate-50">
                            {fmtDate(m.date)}
                          </td>
                          <td className="w-[105px] min-w-[105px] px-3 py-2 border-r border-slate-200 whitespace-nowrap md:sticky md:left-[100px] z-10 bg-white group-hover:bg-slate-50 md:shadow-[3px_0_6px_-2px_rgba(15,23,42,0.08)]">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                m.inQty > 0
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-rose-50 text-rose-700 border border-rose-200'
                              }`}
                            >
                              {m.inQty > 0 ? (
                                <ArrowDownLeft className="w-3 h-3" />
                              ) : (
                                <ArrowUpRight className="w-3 h-3" />
                              )}
                              {m.type}
                            </span>
                          </td>
                          <td className="px-3 py-2 border-r border-slate-200 font-medium text-slate-800 whitespace-nowrap">
                            {m.type === 'Sale' && m.voucherId ? (
                              <Link
                                href={`/dashboard/sales/${m.voucherId}/edit`}
                                className="text-indigo-700 hover:underline"
                              >
                                {m.voucherNo}
                              </Link>
                            ) : m.type === 'Purchase' && m.voucherId ? (
                              <Link
                                href={`/dashboard/purchases/${m.voucherId}/edit`}
                                className="text-indigo-700 hover:underline"
                              >
                                {m.voucherNo}
                              </Link>
                            ) : (
                              m.voucherNo
                            )}
                          </td>
                          <td className="px-3 py-2 border-r border-slate-200">
                            <span className="text-[10px] font-bold uppercase text-slate-400 mr-1">
                              {m.partyType}:
                            </span>
                            {m.partyType === 'Customer' && m.partyId ? (
                              <Link
                                href={`/dashboard/reports/customers/customer-360?customerId=${m.partyId}`}
                                className="font-semibold text-blue-700 hover:underline"
                              >
                                {m.partyName}
                              </Link>
                            ) : m.partyType === 'Supplier' && m.partyId ? (
                              <Link
                                href={`/dashboard/reports/suppliers/supplier-360?supplierId=${m.partyId}`}
                                className="font-semibold text-amber-700 hover:underline"
                              >
                                {m.partyName}
                              </Link>
                            ) : (
                              <span className="font-medium text-slate-700">{m.partyName}</span>
                            )}
                          </td>
                          <td className="px-3 py-2 border-r border-slate-200 font-medium text-slate-900">
                            {m.itemName}
                          </td>
                          <td className="px-3 py-2 border-r border-slate-200 text-[11px] font-mono text-slate-700 whitespace-nowrap">
                            {m.batchNo || '-'}
                          </td>
                          <td className="px-3 py-2 border-r border-slate-200 text-[11px] text-slate-700 whitespace-nowrap">
                            {m.shadeNo || '-'}
                          </td>
                          <td className="px-3 py-2 border-r border-slate-200 text-[11px] text-slate-700 whitespace-nowrap">
                            {m.designNo || '-'}
                          </td>
                          <td className="px-3 py-2 border-r border-slate-200 text-[11px] text-slate-700 whitespace-nowrap">
                            {m.shadeCode || '-'}
                          </td>
                          <td className="px-3 py-2 border-r border-slate-200 text-[11px] text-slate-700 whitespace-nowrap">
                            {(() => {
                              const r = cleanStr(m.rack);
                              const l = cleanStr(m.location);
                              const isCut = r.toUpperCase() === 'CUT' || l.toUpperCase() === 'CUT';
                              const nonCutL = l.toUpperCase() === 'CUT' ? '' : l;
                              const nonCutR = r.toUpperCase() === 'CUT' ? '' : r;
                              if (!isCut && !nonCutR && !nonCutL) return <span className="text-slate-400">-</span>;
                              return (
                                <span className="inline-flex items-center gap-1">
                                  {isCut && <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-800 border border-sky-200">CUT</span>}
                                  {(nonCutR || nonCutL) && <span>{[nonCutR, nonCutL].filter(Boolean).join(' / ')}</span>}
                                </span>
                              );
                            })()}
                          </td>
                          <td className="px-3 py-2 border-r border-slate-200 text-right font-bold text-emerald-700 tabular-nums">
                            {m.inQty > 0 ? `+${fmtQty2(m.inQty, m.unit)}` : '-'}
                          </td>
                          <td className="px-3 py-2 border-r border-slate-200 text-right font-bold text-rose-700 tabular-nums">
                            {m.outQty > 0 ? `-${fmtQty2(m.outQty, m.unit)}` : '-'}
                          </td>
                          <td className="px-3 py-2 border-r border-slate-200 text-right text-slate-700 tabular-nums">
                            {fmtCurrency2(m.rate)}
                          </td>
                          <td className="px-3 py-2 text-right font-semibold text-slate-900 tabular-nums">
                            {fmtCurrency2(m.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </DetailedReportShell>
  );
}
