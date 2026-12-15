'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import DetailedReportShell, {
  ShellSummaryCard,
} from '../../../../../components/reports/DetailedReportShell';
import SearchableMultiSelect from '../../../../../components/reports/SearchableMultiSelect';
import { reportsApi, productsApi } from '../../../../../lib/erp-api';
import {
  exportReportExcel,
  exportReportPDF,
  fmtINR,
  fmtDate,
  ExportColumn,
} from '../../../../../lib/report-export';
import { useAppSelector } from '../../../../../hooks/useRedux';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import {
  Filter,
  RotateCcw,
  Star,
  SlidersHorizontal,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  Layers,
  ShoppingBag,
  X,
  Loader2,
  Bookmark,
  Trash2,
  Lock,
} from 'lucide-react';
import toast from 'react-hot-toast';

interface AnalyticsFilters {
  priceType: string;
  fromPrice: string;
  toPrice: string;
  productName: string[];
  sku: string[];
  category: string[];
  group: string[];
  subGroup: string[];
  brand: string[];
  shadeCode: string[];
  materialType: string[];
  designNo: string[];
  catalogueName: string[];
  fabricWidth: string[];
  supplierMillName: string[];
  productType: string[];
  sizeDimension: string[];
  batchNo: string[];
  location: string[];
  stockStatus: string;
  fromDate: string;
  toDate: string;
}

const DEFAULT_FILTERS: AnalyticsFilters = {
  priceType: 'sellingPrice',
  fromPrice: '',
  toPrice: '',
  productName: [],
  sku: [],
  category: [],
  group: [],
  subGroup: [],
  brand: [],
  shadeCode: [],
  materialType: [],
  designNo: [],
  catalogueName: [],
  fabricWidth: [],
  supplierMillName: [],
  productType: [],
  sizeDimension: [],
  batchNo: [],
  location: [],
  stockStatus: '',
  fromDate: '',
  toDate: '',
};

interface FavouritePreset {
  id: string;
  name: string;
  filters: AnalyticsFilters;
}

interface TableColumnDef {
  key: string;
  label: string;
  align?: 'left' | 'right';
  financial?: boolean;
}

const ALL_COLUMNS: TableColumnDef[] = [
  { key: 'name', label: 'Product Name' },
  { key: 'sku', label: 'SKU' },
  { key: 'category', label: 'Category' },
  { key: 'brand', label: 'Brand' },
  { key: 'designNo', label: 'Design No.' },
  { key: 'shadeCode', label: 'Colour' },
  { key: 'materialType', label: 'Fabric Type' },
  { key: 'fabricWidth', label: 'Fabric Width' },
  { key: 'supplierMillName', label: 'Supplier' },
  { key: 'purchasePrice', label: 'Purchase Price', align: 'right', financial: true },
  { key: 'mrp', label: 'MRP', align: 'right' },
  { key: 'sellingPrice', label: 'Retail Price', align: 'right' },
  { key: 'sellingPrice2', label: 'Wholesale Price', align: 'right' },
  { key: 'minSalePrice', label: 'Min Sale Price', align: 'right' },
  { key: 'currentStock', label: 'Available Stock', align: 'right' },
  { key: 'unit', label: 'Unit' },
  { key: 'stockValue', label: 'Stock Value', align: 'right', financial: true },
];

const CHART_COLORS = [
  '#4f46e5',
  '#0ea5e9',
  '#10b981',
  '#f59e0b',
  '#ec4899',
  '#8b5cf6',
  '#14b8a6',
  '#f43f5e',
];

function serializeFiltersToParams(
  f: AnalyticsFilters,
  extras?: Record<string, any>
): Record<string, any> {
  const params: Record<string, any> = {
    priceType: f.priceType,
    ...extras,
  };
  if (f.fromPrice !== '') params.fromPrice = f.fromPrice;
  if (f.toPrice !== '') params.toPrice = f.toPrice;
  if (f.stockStatus) params.stockStatus = f.stockStatus;
  if (f.fromDate) params.fromDate = f.fromDate;
  if (f.toDate) params.toDate = f.toDate;

  const multiKeys: (keyof AnalyticsFilters)[] = [
    'productName',
    'sku',
    'category',
    'group',
    'subGroup',
    'brand',
    'shadeCode',
    'materialType',
    'designNo',
    'catalogueName',
    'fabricWidth',
    'supplierMillName',
    'productType',
    'sizeDimension',
    'batchNo',
    'location',
  ];
  for (const k of multiKeys) {
    const arr = f[k] as string[];
    if (arr && arr.length > 0) params[k] = arr.join(',');
  }
  return params;
}

export default function ProductPriceWiseAnalyticsPage() {
  const user = useAppSelector((s: any) => s.auth?.user);
  const favStorageKey = `bizerp_ppa_favourites_${user?.businessId || 'default'}`;

  const [draftFilters, setDraftFilters] = useState<AnalyticsFilters>(DEFAULT_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<AnalyticsFilters>(DEFAULT_FILTERS);
  const [showMoreFilters, setShowMoreFilters] = useState(true);
  const [showCharts, setShowCharts] = useState(true);

  const [sortBy, setSortBy] = useState('name');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);

  const [hiddenCols, setHiddenCols] = useState<Set<string>>(new Set());
  const [showColMenu, setShowColMenu] = useState(false);

  const [favourites, setFavourites] = useState<FavouritePreset[]>([]);
  const [favName, setFavName] = useState('');
  const [showSaveFav, setShowSaveFav] = useState(false);

  // Drill-down Modal
  const [drillProduct, setDrillProduct] = useState<any>(null);
  const [drillTab, setDrillTab] = useState<'details' | 'ledger' | 'purchases'>('details');
  const [drillLoading, setDrillLoading] = useState(false);
  const [drillDetails, setDrillDetails] = useState<any>(null);
  const [drillLedger, setDrillLedger] = useState<any[]>([]);
  const [drillPurchases, setDrillPurchases] = useState<any[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(favStorageKey);
      if (raw) setFavourites(JSON.parse(raw));
    } catch {
      // ignore storage errors
    }
  }, [favStorageKey]);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const params = serializeFiltersToParams(appliedFilters, {
        sortBy,
        sortOrder,
        page,
        limit,
      });
      const res = await reportsApi.getProductPriceAnalytics(params);
      setData(res.data?.data || null);
    } catch (e: any) {
      toast.error(e?.response?.data?.message || 'Failed to load Product & Price Analytics');
    } finally {
      setLoading(false);
    }
  }, [appliedFilters, sortBy, sortOrder, page, limit]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const restricted = Boolean(data?.restricted || user?.role === 'staff');
  const facets = data?.facets || {};
  const summary = data?.summary || {};
  const charts = data?.charts || {};
  const rows: any[] = data?.rows || [];
  const pagination = data?.pagination || { page: 1, limit: 25, totalItems: 0, totalPages: 1 };

  const visibleColumns = useMemo(() => {
    return ALL_COLUMNS.filter((c) => {
      if (restricted && c.financial) return false;
      return !hiddenCols.has(c.key);
    });
  }, [restricted, hiddenCols]);

  const handleApplyFilters = () => {
    setPage(1);
    setAppliedFilters({ ...draftFilters });
  };

  const handleClearFilters = () => {
    setDraftFilters(DEFAULT_FILTERS);
    setAppliedFilters(DEFAULT_FILTERS);
    setPage(1);
  };

  const handleSaveFavourite = (e: React.FormEvent) => {
    e.preventDefault();
    if (!favName.trim()) {
      toast.error('Enter a preset name');
      return;
    }
    const next: FavouritePreset[] = [
      { id: String(Date.now()), name: favName.trim(), filters: draftFilters },
      ...favourites,
    ].slice(0, 12);
    setFavourites(next);
    try {
      localStorage.setItem(favStorageKey, JSON.stringify(next));
    } catch {
      // ignore
    }
    setFavName('');
    setShowSaveFav(false);
    toast.success('Filter preset saved');
  };

  const handleApplyFavourite = (preset: FavouritePreset) => {
    const merged = { ...DEFAULT_FILTERS, ...preset.filters };
    setDraftFilters(merged);
    setAppliedFilters(merged);
    setPage(1);
    toast.success(`Applied "${preset.name}"`);
  };

  const handleDeleteFavourite = (id: string) => {
    const next = favourites.filter((f) => f.id !== id);
    setFavourites(next);
    try {
      localStorage.setItem(favStorageKey, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const handleSort = (key: string) => {
    if (sortBy === key) {
      setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(key);
      setSortOrder('asc');
    }
    setPage(1);
  };

  const openDrillDown = async (
    row: any,
    initialTab: 'details' | 'ledger' | 'purchases'
  ) => {
    setDrillProduct(row);
    setDrillTab(initialTab);
    setDrillLoading(true);
    setDrillDetails(null);
    setDrillLedger([]);
    setDrillPurchases([]);
    try {
      const [prodRes, stockRes, purchRes] = await Promise.all([
        productsApi.get(row._id).catch(() => ({ data: { product: row } })),
        reportsApi.getStockItemDetail({ productId: row._id }).catch(() => ({ data: { data: {} } })),
        reportsApi.getPurchasesItemwise({ item: row.name }).catch(() => ({ data: { data: [] } })),
      ]);
      setDrillDetails(prodRes.data?.product || row);
      setDrillLedger(stockRes.data?.data?.movements || []);
      const rawPurch = purchRes.data?.data?.data || purchRes.data?.data || [];
      setDrillPurchases(
        Array.isArray(rawPurch)
          ? rawPurch.filter(
              (p: any) =>
                String(p.productId || '') === String(row._id) ||
                String(p.itemName || p.name || '').toLowerCase() ===
                  String(row.name || '').toLowerCase()
            )
          : []
      );
    } finally {
      setDrillLoading(false);
    }
  };

  const buildExportCols = (): ExportColumn[] =>
    visibleColumns.map((col) => ({
      label: col.label,
      getValue: (r: any) => {
        const val = r[col.key];
        if (val === null || val === undefined) return '-';
        if (
          ['purchasePrice', 'mrp', 'sellingPrice', 'sellingPrice2', 'minSalePrice', 'stockValue'].includes(
            col.key
          )
        ) {
          return Number(val || 0).toFixed(2);
        }
        return val || '-';
      },
    }));

  const handleExcel = async () => {
    const tid = toast.loading('Preparing Excel export...');
    try {
      const params = serializeFiltersToParams(appliedFilters, {
        sortBy,
        sortOrder,
        exportAll: true,
      });
      const res = await reportsApi.getProductPriceAnalytics(params);
      const exportRows: any[] = res.data?.data?.rows || [];
      if (!exportRows.length) {
        toast.error('No products match the applied filters', { id: tid });
        return;
      }
      exportReportExcel(
        'Product_Price_Wise_Analytics',
        'Product Analytics',
        buildExportCols(),
        exportRows
      );
      toast.success(`Exported ${exportRows.length} products`, { id: tid });
    } catch {
      toast.error('Export failed', { id: tid });
    }
  };

  const handlePDF = async () => {
    const tid = toast.loading('Preparing PDF export...');
    try {
      const params = serializeFiltersToParams(appliedFilters, {
        sortBy,
        sortOrder,
        exportAll: true,
      });
      const res = await reportsApi.getProductPriceAnalytics(params);
      const exportRows: any[] = res.data?.data?.rows || [];
      if (!exportRows.length) {
        toast.error('No products match the applied filters', { id: tid });
        return;
      }
      const rangeInfo =
        appliedFilters.fromPrice || appliedFilters.toPrice
          ? `Price (${appliedFilters.priceType}): ${appliedFilters.fromPrice || '0'} to ${appliedFilters.toPrice || 'Max'}`
          : 'All Prices';
      exportReportPDF(
        'Product_Price_Wise_Analytics',
        'Product & Price Wise Analytics',
        `${rangeInfo} | Total Products: ${exportRows.length} | Total Stock: ${summary.totalStockQty || 0}`,
        buildExportCols(),
        exportRows
      );
      toast.success('PDF generated', { id: tid });
    } catch {
      toast.error('PDF export failed', { id: tid });
    }
  };

  const summaryCards: ShellSummaryCard[] = useMemo(() => {
    const cards: ShellSummaryCard[] = [
      {
        label: 'Total Products',
        value: summary.totalProducts ?? 0,
        sub: 'Matching active filters',
        tone: 'indigo',
      },
      {
        label: 'Total Stock Qty',
        value: Number(summary.totalStockQty || 0).toLocaleString('en-IN'),
        sub: 'Combined closing units',
        tone: 'slate',
      },
      {
        label: 'Total Stock Valuation',
        value: restricted ? 'Restricted' : fmtINR(summary.totalStockValuation || 0),
        sub: restricted ? 'Cost access required' : 'Stock Qty × Purchase Rate',
        tone: restricted ? 'slate' : 'emerald',
      },
      {
        label: 'Avg Selling Price',
        value: fmtINR(summary.avgSellingPrice || 0),
        sub: 'Across filtered products',
        tone: 'indigo',
      },
      {
        label: 'In Price Range',
        value: summary.productsInPriceRange ?? 0,
        sub:
          appliedFilters.fromPrice || appliedFilters.toPrice
            ? `₹${appliedFilters.fromPrice || 0} – ₹${appliedFilters.toPrice || '∞'}`
            : 'No range limit set',
        tone: 'amber',
      },
      {
        label: 'Top Category Value',
        value: restricted
          ? `${summary.topCategory?.category || '-'} (${summary.topCategory?.count || 0})`
          : fmtINR(summary.topCategory?.stockValue || 0),
        sub: summary.topCategory
          ? `${summary.topCategory.category} • ${summary.topCategory.stockQty} units`
          : 'No category data',
        tone: 'emerald',
      },
      {
        label: 'Low Stock Count',
        value: summary.lowStockCount ?? 0,
        sub: 'At or below reorder level',
        tone: (summary.lowStockCount || 0) > 0 ? 'rose' : 'emerald',
      },
    ];
    return cards;
  }, [summary, restricted, appliedFilters]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (draftFilters.fromPrice || draftFilters.toPrice) count++;
    if (draftFilters.stockStatus) count++;
    if (draftFilters.fromDate || draftFilters.toDate) count++;
    (
      [
        'productName',
        'sku',
        'category',
        'group',
        'subGroup',
        'brand',
        'shadeCode',
        'materialType',
        'designNo',
        'catalogueName',
        'fabricWidth',
        'supplierMillName',
        'productType',
        'sizeDimension',
        'batchNo',
        'location',
      ] as (keyof AnalyticsFilters)[]
    ).forEach((k) => {
      if ((draftFilters[k] as string[]).length > 0) count++;
    });
    return count;
  }, [draftFilters]);

  return (
    <DetailedReportShell
      title="Product & Price Wise Analytics"
      subtitle="Search products by price slabs, inspect multi-attribute fabric & colour stock, and analyze live performance charts."
      badge="Management Analytics"
      onExportExcel={handleExcel}
      onExportPDF={handlePDF}
      onRefresh={fetchReport}
      loading={loading}
      summaryCards={
        <div className="space-y-3">
          <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
            {summaryCards.map((c, idx) => {
              const toneMap: Record<string, string> = {
                emerald: 'border-emerald-200 bg-emerald-50/50 text-emerald-700',
                indigo: 'border-indigo-200 bg-indigo-50/50 text-indigo-700',
                rose: 'border-rose-200 bg-rose-50/50 text-rose-700',
                amber: 'border-amber-200 bg-amber-50/50 text-amber-700',
                slate: 'border-slate-200 bg-white text-slate-900',
              };
              const cls = toneMap[c.tone || 'slate'] || toneMap.slate;
              return (
                <div key={idx} className={`rounded-xl border px-3.5 py-3 shadow-sm ${cls.split(' ').slice(0, 2).join(' ')}`}>
                  <p className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 flex items-center justify-between gap-1">
                    <span className="truncate">{c.label}</span>
                    {restricted && (c.label.includes('Valuation') || c.label.includes('Value')) && (
                      <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                    )}
                  </p>
                  <p className={`text-lg font-bold mt-1 truncate ${cls.split(' ')[2]}`}>{c.value}</p>
                  {c.sub && <p className="text-[10.5px] text-slate-500 mt-0.5 truncate">{c.sub}</p>}
                </div>
              );
            })}
          </div>

          {/* Category-wise Stock Value Strip */}
          {Array.isArray(summary.categoryStockValue) && summary.categoryStockValue.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 shadow-sm flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mr-1">
                Category Stock Breakdown:
              </span>
              {summary.categoryStockValue.map((cs: any) => (
                <span
                  key={cs.category}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700"
                >
                  <strong className="text-slate-900">{cs.category}</strong>
                  <span className="text-slate-400">•</span>
                  <span>{cs.stockQty} qty</span>
                  {!restricted && (
                    <>
                      <span className="text-slate-400">•</span>
                      <span className="font-semibold text-emerald-700">{fmtINR(cs.stockValue || 0)}</span>
                    </>
                  )}
                </span>
              ))}
            </div>
          )}
        </div>
      }
      filters={
        <div className="space-y-3">
          {/* Row 1: Price Range Search + Primary Action Controls */}
          <div className="flex flex-wrap items-end gap-3 pb-3 border-b border-slate-100">
            <div className="w-48">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Price Type
              </label>
              <select
                value={draftFilters.priceType}
                onChange={(e) =>
                  setDraftFilters((p) => ({ ...p, priceType: e.target.value }))
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:border-indigo-400"
              >
                <option value="sellingPrice">Sale Price 1 (Retail)</option>
                <option value="sellingPrice2">Sale Price 2 (Wholesale)</option>
                <option value="sellingPrice3">Sale Price 3</option>
                <option value="mrp">MRP</option>
                <option value="minSalePrice">Minimum Sale Price</option>
                {!restricted && <option value="purchasePrice">Purchase Price</option>}
              </select>
            </div>

            <div className="w-32">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                From Price (₹)
              </label>
              <input
                type="number"
                min={0}
                value={draftFilters.fromPrice}
                onChange={(e) =>
                  setDraftFilters((p) => ({ ...p, fromPrice: e.target.value }))
                }
                placeholder="e.g. 100"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-indigo-400"
              />
            </div>

            <div className="w-32">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                To Price (₹)
              </label>
              <input
                type="number"
                min={0}
                value={draftFilters.toPrice}
                onChange={(e) =>
                  setDraftFilters((p) => ({ ...p, toPrice: e.target.value }))
                }
                placeholder="e.g. 300"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-indigo-400"
              />
            </div>

            <div className="w-40">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Stock Status
              </label>
              <select
                value={draftFilters.stockStatus}
                onChange={(e) =>
                  setDraftFilters((p) => ({ ...p, stockStatus: e.target.value }))
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 focus:outline-none focus:border-indigo-400"
              >
                <option value="">All Statuses</option>
                <option value="in_stock">In Stock</option>
                <option value="low_stock">Low Stock</option>
                <option value="out_of_stock">Out of Stock</option>
                <option value="overstock">Overstock (3x Reorder)</option>
              </select>
            </div>

            <div className="w-36">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                From Date
              </label>
              <input
                type="date"
                value={draftFilters.fromDate}
                onChange={(e) =>
                  setDraftFilters((p) => ({ ...p, fromDate: e.target.value }))
                }
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800"
              />
            </div>

            <div className="w-36">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                To Date
              </label>
              <input
                type="date"
                value={draftFilters.toDate}
                onChange={(e) =>
                  setDraftFilters((p) => ({ ...p, toDate: e.target.value }))
                }
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={() => setShowMoreFilters((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 transition"
              >
                <Filter className="w-3.5 h-3.5" />
                {showMoreFilters ? 'Hide Filters' : `All Filters (${activeFilterCount})`}
              </button>

              <button
                type="button"
                onClick={() => setShowSaveFav((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-xs font-semibold text-amber-800 transition"
              >
                <Star className="w-3.5 h-3.5" />
                Save Favourite
              </button>

              <button
                type="button"
                onClick={handleClearFilters}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Clear All
              </button>

              <button
                type="button"
                onClick={handleApplyFilters}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition"
              >
                Apply Filter
              </button>
            </div>
          </div>

          {/* Save Favourite Input Row + Existing Presets */}
          {(showSaveFav || favourites.length > 0) && (
            <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-slate-100">
              {showSaveFav && (
                <form onSubmit={handleSaveFavourite} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={favName}
                    onChange={(e) => setFavName(e.target.value)}
                    placeholder="Preset name (e.g. Velvet ₹200-500)"
                    className="px-2.5 py-1 rounded-lg border border-amber-300 text-xs text-slate-900 bg-white w-56 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1 rounded-lg bg-amber-600 text-white text-xs font-bold hover:bg-amber-700"
                  >
                    Save
                  </button>
                </form>
              )}

              {favourites.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10.5px] font-bold uppercase text-slate-400 flex items-center gap-1">
                    <Bookmark className="w-3 h-3" /> Saved Presets:
                  </span>
                  {favourites.map((fav) => (
                    <span
                      key={fav.id}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-50 border border-indigo-200 text-xs font-semibold text-indigo-800"
                    >
                      <button
                        type="button"
                        onClick={() => handleApplyFavourite(fav)}
                        className="hover:underline"
                      >
                        {fav.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteFavourite(fav.id)}
                        className="text-indigo-400 hover:text-rose-600"
                        title="Delete saved filter"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Multi-Select & Searchable Filters Grid (All 16 attribute filters) */}
          {showMoreFilters && (
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 pt-1">
              <SearchableMultiSelect
                label="Product Name"
                options={facets.productNames || []}
                selected={draftFilters.productName}
                onChange={(v) => setDraftFilters((p) => ({ ...p, productName: v }))}
              />
              <SearchableMultiSelect
                label="SKU / Item Code"
                options={facets.skus || []}
                selected={draftFilters.sku}
                onChange={(v) => setDraftFilters((p) => ({ ...p, sku: v }))}
              />
              <SearchableMultiSelect
                label="Category"
                options={facets.categories || []}
                selected={draftFilters.category}
                onChange={(v) => setDraftFilters((p) => ({ ...p, category: v }))}
              />
              <SearchableMultiSelect
                label="Group"
                options={facets.groups || []}
                selected={draftFilters.group}
                onChange={(v) => setDraftFilters((p) => ({ ...p, group: v }))}
              />
              <SearchableMultiSelect
                label="Subgroup"
                options={facets.subGroups || []}
                selected={draftFilters.subGroup}
                onChange={(v) => setDraftFilters((p) => ({ ...p, subGroup: v }))}
              />
              <SearchableMultiSelect
                label="Brand"
                options={facets.brands || []}
                selected={draftFilters.brand}
                onChange={(v) => setDraftFilters((p) => ({ ...p, brand: v }))}
              />
              <SearchableMultiSelect
                label="Colour / Shade"
                options={facets.shadeCodes || []}
                selected={draftFilters.shadeCode}
                onChange={(v) => setDraftFilters((p) => ({ ...p, shadeCode: v }))}
              />
              <SearchableMultiSelect
                label="Fabric / Material"
                options={facets.materialTypes || []}
                selected={draftFilters.materialType}
                onChange={(v) => setDraftFilters((p) => ({ ...p, materialType: v }))}
              />
              <SearchableMultiSelect
                label="Design Number"
                options={facets.designNos || []}
                selected={draftFilters.designNo}
                onChange={(v) => setDraftFilters((p) => ({ ...p, designNo: v }))}
              />
              <SearchableMultiSelect
                label="Catalogue / Book"
                options={facets.catalogueNames || []}
                selected={draftFilters.catalogueName}
                onChange={(v) => setDraftFilters((p) => ({ ...p, catalogueName: v }))}
              />
              <SearchableMultiSelect
                label="Width / Panna"
                options={facets.fabricWidths || []}
                selected={draftFilters.fabricWidth}
                onChange={(v) => setDraftFilters((p) => ({ ...p, fabricWidth: v }))}
              />
              <SearchableMultiSelect
                label="Supplier / Mill"
                options={facets.supplierMillNames || []}
                selected={draftFilters.supplierMillName}
                onChange={(v) => setDraftFilters((p) => ({ ...p, supplierMillName: v }))}
              />
              <SearchableMultiSelect
                label="Product Type"
                options={facets.productTypes || []}
                selected={draftFilters.productType}
                onChange={(v) => setDraftFilters((p) => ({ ...p, productType: v }))}
              />
              <SearchableMultiSelect
                label="Product Size"
                options={facets.sizeDimensions || []}
                selected={draftFilters.sizeDimension}
                onChange={(v) => setDraftFilters((p) => ({ ...p, sizeDimension: v }))}
              />
              <SearchableMultiSelect
                label="Batch / Roll No."
                options={facets.batchNos || []}
                selected={draftFilters.batchNo}
                onChange={(v) => setDraftFilters((p) => ({ ...p, batchNo: v }))}
              />
              <SearchableMultiSelect
                label="Location / Rack"
                options={facets.locations || []}
                selected={draftFilters.location}
                onChange={(v) => setDraftFilters((p) => ({ ...p, location: v }))}
              />
            </div>
          )}
        </div>
      }
    >
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl py-16 flex justify-center">
          <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
        </div>
      ) : (
        <div className="space-y-4">
          {/* Toggle Charts Bar */}
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Graphical Analytics Dashboard (Updates with Applied Filters)
            </h2>
            <button
              type="button"
              onClick={() => setShowCharts((s) => !s)}
              className="print:hidden text-xs font-semibold text-indigo-600 hover:underline"
            >
              {showCharts ? 'Hide Charts' : 'Show Charts'}
            </button>
          </div>

          {/* 8 Charts Grid */}
          {showCharts && (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              {/* 1. Price Range Distribution */}
              <ChartCard title="Price Range Distribution" subtitle="Products across price slabs">
                <ResponsiveContainer width="100%" height={210}>
                  <BarChart data={charts.priceRangeDistribution || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="range" tick={{ fontSize: 10, fill: '#475569' }} />
                    <YAxis tick={{ fontSize: 10, fill: '#475569' }} />
                    <Tooltip formatter={(v: any) => [v, 'Products']} />
                    <Bar dataKey="count" name="Products" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>

              {/* 2. Category-wise Products (Donut) */}
              <ChartCard title="Category-wise Products" subtitle="Product share by category">
                <ResponsiveContainer width="100%" height={210}>
                  <PieChart>
                    <Pie
                      data={charts.categoryWiseProducts || []}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={42}
                      outerRadius={72}
                      paddingAngle={2}
                    >
                      {(charts.categoryWiseProducts || []).map((_: any, idx: number) => (
                        <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v: any, n: any) => [`${v} items`, n]} />
                    <Legend wrapperStyle={{ fontSize: '10px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </ChartCard>

              {/* 3. Colour-wise Stock */}
              <ChartCard title="Colour / Shade-wise Stock" subtitle="Available units by shade">
                <ResponsiveContainer width="100%" height={210}>
                  <BarChart data={charts.colourWiseStock || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#475569' }} />
                    <YAxis tick={{ fontSize: 10, fill: '#475569' }} />
                    <Tooltip formatter={(v: any) => [`${v} qty`, 'Stock']} />
                    <Bar dataKey="stockQty" name="Stock Qty" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>

              {/* 4. Fabric-wise Products */}
              <ChartCard title="Fabric-wise Products" subtitle="Item count by material type">
                <ResponsiveContainer width="100%" height={210}>
                  <BarChart data={charts.fabricWiseProducts || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#475569' }} />
                    <YAxis tick={{ fontSize: 10, fill: '#475569' }} />
                    <Tooltip formatter={(v: any) => [`${v} products`, 'Count']} />
                    <Bar dataKey="count" name="Products" fill="#10b981" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>

              {/* 5. Purchase Price vs Selling Price */}
              <ChartCard
                title={restricted ? 'Selling Price vs MRP' : 'Purchase Price vs Selling Price'}
                subtitle="Top filtered products price comparison"
              >
                <ResponsiveContainer width="100%" height={210}>
                  <BarChart data={charts.purchaseVsSellingPrice || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 9, fill: '#475569' }} />
                    <YAxis tick={{ fontSize: 10, fill: '#475569' }} />
                    <Tooltip formatter={(v: any) => fmtINR(Number(v || 0))} />
                    <Legend wrapperStyle={{ fontSize: '10px' }} />
                    {!restricted && (
                      <Bar dataKey="purchasePrice" name="Purchase" fill="#f59e0b" radius={[3, 3, 0, 0]} />
                    )}
                    <Bar dataKey="sellingPrice" name="Retail Price" fill="#4f46e5" radius={[3, 3, 0, 0]} />
                    {restricted && (
                      <Bar dataKey="mrp" name="MRP" fill="#94a3b8" radius={[3, 3, 0, 0]} />
                    )}
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>

              {/* 6. Brand-wise Stock */}
              <ChartCard title="Brand-wise Stock" subtitle="Available stock across brands">
                <ResponsiveContainer width="100%" height={210}>
                  <BarChart data={charts.brandWiseStock || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#475569' }} />
                    <YAxis tick={{ fontSize: 10, fill: '#475569' }} />
                    <Tooltip formatter={(v: any) => [`${v} qty`, 'Stock']} />
                    <Bar dataKey="stockQty" name="Stock Qty" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>

              {/* 7. Low Stock Products Alert */}
              <ChartCard title="Low Stock Alerts" subtitle="Current stock vs reorder threshold">
                {(charts.lowStockProducts || []).length === 0 ? (
                  <div className="h-[210px] flex items-center justify-center text-xs text-emerald-700 font-semibold">
                    No low stock products in selection
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height={210}>
                    <BarChart data={charts.lowStockProducts || []}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="name" tick={{ fontSize: 9, fill: '#475569' }} />
                      <YAxis tick={{ fontSize: 10, fill: '#475569' }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: '10px' }} />
                      <Bar dataKey="currentStock" name="Stock" fill="#f43f5e" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="reorderLevel" name="Min Level" fill="#cbd5e1" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </ChartCard>

              {/* 8. Fast Moving vs Slow Moving */}
              <ChartCard title="Fast vs Slow Moving (90d)" subtitle="Product movement velocity tiers">
                <ResponsiveContainer width="100%" height={210}>
                  <BarChart data={charts.fastVsSlowMoving || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="group" tick={{ fontSize: 9.5, fill: '#475569' }} />
                    <YAxis tick={{ fontSize: 10, fill: '#475569' }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: '10px' }} />
                    <Bar dataKey="products" name="Products" fill="#14b8a6" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="soldQty" name="90d Sold Qty" fill="#6366f1" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
            </div>
          )}

          {/* Result Table Card */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                <span>
                  Product Analytics Result ({pagination.totalItems} matching products)
                </span>
                {restricted && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-semibold">
                    <Lock className="w-3 h-3" /> Cost & Valuation Hidden
                  </span>
                )}
              </div>

              <div className="print:hidden flex items-center gap-2 relative">
                <select
                  value={limit}
                  onChange={(e) => {
                    setLimit(Number(e.target.value));
                    setPage(1);
                  }}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs text-slate-700 font-semibold"
                >
                  <option value={25}>25 rows</option>
                  <option value={50}>50 rows</option>
                  <option value={100}>100 rows</option>
                </select>

                <button
                  type="button"
                  onClick={() => setShowColMenu((s) => !s)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  Columns
                </button>

                {showColMenu && (
                  <div className="absolute right-0 top-9 z-50 w-56 bg-white border border-slate-200 rounded-xl shadow-xl p-2.5 space-y-1 max-h-72 overflow-y-auto">
                    <div className="text-[10px] font-bold uppercase text-slate-400 px-1 pb-1 border-b border-slate-100">
                      Visible Columns
                    </div>
                    {ALL_COLUMNS.filter((c) => !(restricted && c.financial)).map((col) => {
                      const isVis = !hiddenCols.has(col.key);
                      return (
                        <label
                          key={col.key}
                          className="flex items-center gap-2 px-1.5 py-1 rounded hover:bg-slate-50 text-xs text-slate-700 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={isVis}
                            onChange={() => {
                              setHiddenCols((prev) => {
                                const next = new Set(prev);
                                if (next.has(col.key)) next.delete(col.key);
                                else next.add(col.key);
                                return next;
                              });
                            }}
                            className="w-3.5 h-3.5 accent-indigo-600 rounded"
                          />
                          <span>{col.label}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {rows.length === 0 ? (
              <div className="p-12 text-center text-xs text-slate-500">
                No products match your selected price range and filters.
              </div>
            ) : (
              <div className="overflow-auto max-h-[70vh] relative">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#f8fafc] border-b border-slate-200 text-slate-700 font-bold">
                      {(() => {
                        const hasName = visibleColumns.some((c) => c.key === 'name');
                        const hasSku = visibleColumns.some((c) => c.key === 'sku');
                        return visibleColumns.map((col) => {
                          const isName = col.key === 'name';
                          const isSku = col.key === 'sku';
                          const isFrozen = isName || isSku;
                          const isLastFrozen =
                            (isSku && hasSku) || (isName && !hasSku);
                          const stickyStyle = isName
                            ? 'md:sticky md:left-0 w-[250px] min-w-[250px] max-w-[250px] z-30 bg-[#f8fafc]'
                            : isSku
                              ? `md:sticky ${hasName ? 'md:left-[250px]' : 'md:left-0'} w-[130px] min-w-[130px] max-w-[130px] z-30 bg-[#f8fafc]`
                              : 'sticky top-0 z-10 bg-[#f8fafc]';
                          return (
                            <th
                              key={col.key}
                              onClick={() => handleSort(col.key)}
                              className={`sticky top-0 px-3 py-2.5 border-r border-slate-200 whitespace-nowrap cursor-pointer hover:bg-slate-100 select-none ${
                                col.align === 'right' ? 'text-right' : ''
                              } ${stickyStyle} ${
                                isFrozen && isLastFrozen
                                  ? 'md:shadow-[3px_0_6px_-2px_rgba(15,23,42,0.08)]'
                                  : ''
                              }`}
                            >
                              <span className="inline-flex items-center gap-1">
                                {col.label}
                                <ArrowUpDown
                                  className={`w-3 h-3 ${
                                    sortBy === col.key ? 'text-indigo-600' : 'text-slate-300'
                                  }`}
                                />
                              </span>
                            </th>
                          );
                        });
                      })()}
                      <th className="print:hidden sticky top-0 md:right-0 z-30 bg-[#f8fafc] px-3 py-2.5 text-center whitespace-nowrap border-l border-slate-200 md:shadow-[-3px_0_6px_-2px_rgba(15,23,42,0.06)]">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {rows.map((r) => {
                      const hasName = visibleColumns.some((c) => c.key === 'name');
                      const hasSku = visibleColumns.some((c) => c.key === 'sku');
                      return (
                      <tr key={r._id} className="group hover:bg-slate-50 transition-colors">
                        {visibleColumns.map((col) => {
                          const val = r[col.key];
                          const isMoney = [
                            'purchasePrice',
                            'mrp',
                            'sellingPrice',
                            'sellingPrice2',
                            'minSalePrice',
                            'stockValue',
                          ].includes(col.key);
                          const isName = col.key === 'name';
                          const isSku = col.key === 'sku';
                          const isFrozen = isName || isSku;
                          const isLastFrozen =
                            (isSku && hasSku) || (isName && !hasSku);
                          const stickyCellCls = isName
                            ? 'md:sticky md:left-0 w-[250px] min-w-[250px] max-w-[250px] truncate z-20 bg-white group-hover:bg-slate-50'
                            : isSku
                              ? `md:sticky ${hasName ? 'md:left-[250px]' : 'md:left-0'} w-[130px] min-w-[130px] max-w-[130px] truncate z-20 bg-white group-hover:bg-slate-50 font-mono text-[11px]`
                              : '';
                          return (
                            <td
                              key={col.key}
                              title={isFrozen && val ? String(val) : undefined}
                              className={`px-3 py-2 border-r border-slate-200 whitespace-nowrap ${
                                col.align === 'right' ? 'text-right' : ''
                              } ${stickyCellCls} ${
                                isFrozen && isLastFrozen
                                  ? 'md:shadow-[3px_0_6px_-2px_rgba(15,23,42,0.08)]'
                                  : ''
                              } ${
                                col.key === 'name'
                                  ? 'font-semibold text-slate-900'
                                  : col.key === 'sellingPrice'
                                    ? 'font-bold text-indigo-700'
                                    : col.key === 'stockValue'
                                      ? 'font-bold text-emerald-700'
                                      : col.key === 'currentStock' &&
                                          (r.stockStatus === 'low_stock' ||
                                            r.stockStatus === 'out_of_stock')
                                        ? 'font-bold text-rose-600'
                                        : 'text-slate-700'
                              }`}
                            >
                              {isMoney
                                ? fmtINR(Number(val || 0))
                                : col.key === 'currentStock'
                                  ? Number(val || 0)
                                  : val || '-'}
                            </td>
                          );
                        })}
                        <td className="print:hidden md:sticky md:right-0 z-20 bg-white group-hover:bg-slate-50 border-l border-slate-200 md:shadow-[-3px_0_6px_-2px_rgba(15,23,42,0.06)] px-3 py-2 text-center whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openDrillDown(r, 'details')}
                              className="p-1.5 rounded bg-indigo-50 text-indigo-700 hover:bg-indigo-100 transition"
                              title="View Product Details"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openDrillDown(r, 'ledger')}
                              className="p-1.5 rounded bg-purple-50 text-purple-700 hover:bg-purple-100 transition"
                              title="View Stock Ledger"
                            >
                              <Layers className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openDrillDown(r, 'purchases')}
                              className="p-1.5 rounded bg-amber-50 text-amber-700 hover:bg-amber-100 transition"
                              title="View Purchase History"
                            >
                              <ShoppingBag className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Pagination Footer */}
            <div className="print:hidden px-4 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span>
                Page <strong>{pagination.page}</strong> of{' '}
                <strong>{pagination.totalPages}</strong> ({pagination.totalItems} total items)
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={pagination.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> Prev
                </button>
                <button
                  type="button"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40"
                >
                  Next <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Row Action Drill-down Modal */}
      {drillProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-4xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">{drillProduct.name}</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  SKU: {drillProduct.sku || '-'} • {drillProduct.category} • Stock:{' '}
                  {drillProduct.currentStock} {drillProduct.unit}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrillProduct(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1.5">
                {(
                  [
                    { k: 'details', label: 'Product Details' },
                    { k: 'ledger', label: `Stock Ledger (${drillLedger.length})` },
                    { k: 'purchases', label: `Purchase History (${drillPurchases.length})` },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.k}
                    type="button"
                    onClick={() => setDrillTab(t.k)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                      drillTab === t.k
                        ? 'bg-indigo-600 text-white'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 text-xs">
                <Link
                  href="/dashboard/masters/items"
                  className="text-indigo-600 font-semibold hover:underline"
                >
                  Open Items Master →
                </Link>
                <Link
                  href="/dashboard/reports/inventory/stock-item-detail"
                  className="text-purple-600 font-semibold hover:underline"
                >
                  Full Stock Report →
                </Link>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {drillLoading ? (
                <div className="flex justify-center py-12">
                  <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
                </div>
              ) : drillTab === 'details' ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                  {[
                    ['Category', drillDetails?.category],
                    ['Brand', drillDetails?.brand],
                    ['Group / Subgroup', [drillDetails?.group, drillDetails?.subGroup].filter(Boolean).join(' / ')],
                    ['Design No.', drillDetails?.designNo],
                    ['Colour / Shade', drillDetails?.shadeCode],
                    ['Catalogue', drillDetails?.catalogueName],
                    ['Material / Fabric', drillDetails?.materialType],
                    ['Width (Panna)', drillDetails?.fabricWidth],
                    ['Size / Dimension', drillDetails?.sizeDimension],
                    ['Roll / Thaan Length', drillDetails?.rollLength],
                    ['Supplier / Mill', drillDetails?.supplierMillName],
                    ['Location / Rack', drillDetails?.location],
                    ['Retail Price', fmtINR(drillDetails?.sellingPrice || 0)],
                    ['Wholesale Price', fmtINR(drillDetails?.sellingPrice2 || 0)],
                    ['MRP', fmtINR(drillDetails?.mrp || 0)],
                    ...(restricted
                      ? []
                      : [
                          ['Purchase Price', fmtINR(drillDetails?.purchasePrice || 0)],
                          ['Stock Valuation', fmtINR(drillProduct?.stockValue || 0)],
                        ]),
                  ].map(([k, v], i) => (
                    <div key={i} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-[10px] font-bold uppercase text-slate-400">{k}</div>
                      <div className="font-semibold text-slate-900 mt-0.5">{v || '-'}</div>
                    </div>
                  ))}
                  {drillDetails?.swatchImage && (
                    <div className="col-span-full flex items-center gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
                      <img
                        src={drillDetails.swatchImage}
                        alt={drillDetails.name}
                        className="w-16 h-16 rounded-lg object-cover border border-slate-200"
                      />
                      <span className="text-xs text-slate-600 font-medium">Product Swatch Image</span>
                    </div>
                  )}
                </div>
              ) : drillTab === 'ledger' ? (
                drillLedger.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-8">No stock movements recorded.</p>
                ) : (
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                        <th className="p-2 text-left">Date</th>
                        <th className="p-2 text-left">Type</th>
                        <th className="p-2 text-left">Voucher #</th>
                        <th className="p-2 text-left">Party</th>
                        <th className="p-2 text-left">Batch</th>
                        <th className="p-2 text-right">In</th>
                        <th className="p-2 text-right">Out</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {drillLedger.slice(0, 50).map((m: any, idx: number) => (
                        <tr key={idx}>
                          <td className="p-2">{fmtDate(m.date)}</td>
                          <td className="p-2 font-semibold">{m.type}</td>
                          <td className="p-2">{m.voucherNo}</td>
                          <td className="p-2">{m.partyName}</td>
                          <td className="p-2 font-mono">{m.batchNo}</td>
                          <td className="p-2 text-right text-emerald-700 font-semibold">{m.inQty || '-'}</td>
                          <td className="p-2 text-right text-rose-700 font-semibold">{m.outQty || '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )
              ) : drillPurchases.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-8">No purchase bill history found.</p>
              ) : (
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                      <th className="p-2 text-left">Bill / Item</th>
                      <th className="p-2 text-right">Qty Purchased</th>
                      {!restricted && <th className="p-2 text-right">Amount</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {drillPurchases.map((p: any, idx: number) => (
                      <tr key={idx}>
                        <td className="p-2 font-semibold">{p.itemName || p.name || drillProduct.name}</td>
                        <td className="p-2 text-right">{p.quantityPurchased ?? p.totalQty ?? p.quantity ?? '-'}</td>
                        {!restricted && (
                          <td className="p-2 text-right font-semibold">
                            {fmtINR(p.totalCost ?? p.totalSpend ?? p.amount ?? 0)}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </DetailedReportShell>
  );
}

function ChartCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
      <div className="mb-2">
        <h3 className="text-xs font-bold text-slate-900">{title}</h3>
        {subtitle && <p className="text-[10.5px] text-slate-500">{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}
