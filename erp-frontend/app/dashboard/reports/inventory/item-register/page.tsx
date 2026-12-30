'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  ArrowLeft,
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Download,
  EyeOff,
  FileSpreadsheet,
  Filter,
  Layers,
  Package,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import Topbar from '@/components/layout/Topbar';
import { reportsApi } from '@/lib/erp-api';
import {
  fmtDate,
  fmtINR,
  getCachedBusinessProfile,
} from '@/lib/report-export';
import {
  drawJsPdfWatermarkOnAllPages,
  getCachedThemeWatermark,
  prepareThemeWatermarkPng,
} from '@/lib/pdfWatermark';

interface StockInDetail {
  date: string;
  transactionType: string;
  categoryKey: string;
  referenceNo: string;
  voucherId?: string;
  itemName: string;
  batchNo: string;
  quantity: number;
  unit: string;
  source: string;
}

interface StockOutDetail {
  date: string;
  transactionType: string;
  categoryKey: string;
  invoiceNo: string;
  voucherId?: string;
  customerName: string;
  itemName: string;
  batchNo: string;
  quantity: number;
  unit: string;
  status: string;
}

interface ItemRegisterRow {
  productId: string;
  batchId?: string | null;
  itemCode: string;
  name: string;
  category: string;
  group: string;
  subGroup: string;
  brand: string;
  batchNo: string;
  shadeNo: string;
  designNo: string;
  shadeCode: string;
  rack: string;
  location: string;
  materialType: string;
  fabricWidth: string;
  supplierMillName: string;
  catalogueName: string;
  unit: string;
  openingStock: number;
  stockIn: number;
  stockOut: number;
  closingStock: number;
  purchasePrice: number;
  retailSalePrice: number;
  wholesaleSalePrice: number;
  stockValue: number;
  reorderLevel: number;
  isActiveProduct: boolean;
  stockStatus: 'in_stock' | 'low_stock' | 'out_of_stock';
  stockInDetails: StockInDetail[];
  stockOutDetails: StockOutDetail[];
}

interface UnitSummary {
  unit: string;
  openingStock: number;
  stockIn: number;
  stockOut: number;
  closingStock: number;
  stockValue: number;
}

interface RegisterSummary {
  totalItems: number;
  activeItems: number;
  totalBatches: number;
  totalOpeningStock: number;
  totalStockIn: number;
  totalStockOut: number;
  totalClosingStock: number;
  totalInventoryValue: number;
  unitTotals: UnitSummary[];
}

interface RegisterCharts {
  stockInVsOut: { itemName: string; unit: string; stockIn: number; stockOut: number }[];
  openingVsClosing: { itemName: string; unit: string; openingStock: number; closingStock: number }[];
  categoryWise: { category: string; closingStock: number; stockValue: number; itemCount: number }[];
  colourWise: { colour: string; closingStock: number; stockValue: number }[];
  materialWise: { material: string; closingStock: number; stockValue: number }[];
  batchWiseMovement: {
    batchLabel: string;
    batchNo: string;
    itemName: string;
    unit: string;
    stockIn: number;
    stockOut: number;
    closingStock: number;
  }[];
  movementTrend: {
    daily: { period: string; stockIn: number; stockOut: number; netChange: number }[];
    weekly: { period: string; stockIn: number; stockOut: number; netChange: number }[];
    monthly: { period: string; stockIn: number; stockOut: number; netChange: number }[];
  };
  valueByCategory: { category: string; closingStock: number; stockValue: number; itemCount: number }[];
}

interface FilterOptions {
  categories: string[];
  groups: string[];
  subGroups: string[];
  brands: string[];
  materialTypes: string[];
  fabricWidths: string[];
  suppliers: string[];
  racks: string[];
  locations: string[];
}

interface FilterState {
  fromDate: string;
  toDate: string;
  search: string;
  category: string;
  group: string;
  subGroup: string;
  brand: string;
  batchNo: string;
  shadeNo: string;
  designNo: string;
  shadeCode: string;
  materialType: string;
  fabricWidth: string;
  supplierMillName: string;
  rack: string;
  location: string;
  minPurchasePrice: string;
  maxPurchasePrice: string;
  minSalePrice: string;
  maxSalePrice: string;
  stockStatus: string;
  transactionType: string;
}

const DEFAULT_FILTERS: FilterState = {
  fromDate: '',
  toDate: '',
  search: '',
  category: 'all',
  group: 'all',
  subGroup: 'all',
  brand: 'all',
  batchNo: '',
  shadeNo: '',
  designNo: '',
  shadeCode: '',
  materialType: 'all',
  fabricWidth: 'all',
  supplierMillName: 'all',
  rack: '',
  location: 'all',
  minPurchasePrice: '',
  maxPurchasePrice: '',
  minSalePrice: '',
  maxSalePrice: '',
  stockStatus: 'all',
  transactionType: 'all',
};

const CHART_COLORS = [
  '#4f46e5',
  '#059669',
  '#d97706',
  '#e11d48',
  '#0284c7',
  '#7c3aed',
  '#0d9488',
  '#ea580c',
  '#2563eb',
  '#db2777',
];

const fmtQty = (n: number | undefined | null) => {
  const num = Number(n || 0);
  return num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 3 });
};

const truncateLabel = (s: string, max = 14) =>
  String(s || '').length > max ? `${String(s).slice(0, max - 1)}…` : String(s || '');

function buildActiveFilterTags(f: FilterState): string[] {
  const tags: string[] = [];
  if (f.fromDate) tags.push(`From: ${f.fromDate}`);
  if (f.toDate) tags.push(`To: ${f.toDate}`);
  if (f.search.trim()) tags.push(`Search: "${f.search.trim()}"`);
  if (f.category !== 'all') tags.push(`Category: ${f.category}`);
  if (f.group !== 'all') tags.push(`Group: ${f.group}`);
  if (f.subGroup !== 'all') tags.push(`Subgroup: ${f.subGroup}`);
  if (f.brand !== 'all') tags.push(`Brand: ${f.brand}`);
  if (f.batchNo.trim()) tags.push(`Batch: ${f.batchNo.trim()}`);
  if (f.shadeNo.trim()) tags.push(`Shade/Lot: ${f.shadeNo.trim()}`);
  if (f.designNo.trim()) tags.push(`Design: ${f.designNo.trim()}`);
  if (f.shadeCode.trim()) tags.push(`Colour: ${f.shadeCode.trim()}`);
  if (f.materialType !== 'all') tags.push(`Material: ${f.materialType}`);
  if (f.fabricWidth !== 'all') tags.push(`Width: ${f.fabricWidth}`);
  if (f.supplierMillName !== 'all') tags.push(`Supplier/Mill: ${f.supplierMillName}`);
  if (f.rack.trim()) tags.push(`Rack: ${f.rack.trim()}`);
  if (f.location !== 'all') tags.push(`Location: ${f.location}`);
  if (f.minPurchasePrice || f.maxPurchasePrice)
    tags.push(`Purchase ₹: ${f.minPurchasePrice || '0'}–${f.maxPurchasePrice || '∞'}`);
  if (f.minSalePrice || f.maxSalePrice)
    tags.push(`Retail ₹: ${f.minSalePrice || '0'}–${f.maxSalePrice || '∞'}`);
  if (f.stockStatus !== 'all') tags.push(`Status: ${f.stockStatus.replace('_', ' ')}`);
  if (f.transactionType !== 'all') tags.push(`Tx: ${f.transactionType.replace('_', ' ')}`);
  return tags;
}

const ChartTooltip = ({ active, payload, label, currency }: any) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-slate-200 bg-white/95 backdrop-blur px-3 py-2 shadow-xl text-xs z-50">
      <p className="font-bold text-slate-900 mb-1 max-w-[240px] break-words">{String(label || '')}</p>
      {payload.map((entry: any, i: number) => (
        <div key={i} className="flex items-center justify-between gap-4 py-0.5 text-slate-700">
          <span className="flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-full inline-block"
              style={{ backgroundColor: entry.color || CHART_COLORS[i % CHART_COLORS.length] }}
            />
            {entry.name}
          </span>
          <span className="font-bold text-slate-900 tabular-nums">
            {currency ? fmtINR(entry.value) : fmtQty(entry.value)}
          </span>
        </div>
      ))}
    </div>
  );
};

export default function ItemRegisterPage() {
  const [rows, setRows] = useState<ItemRegisterRow[]>([]);
  const [summary, setSummary] = useState<RegisterSummary>({
    totalItems: 0,
    activeItems: 0,
    totalBatches: 0,
    totalOpeningStock: 0,
    totalStockIn: 0,
    totalStockOut: 0,
    totalClosingStock: 0,
    totalInventoryValue: 0,
    unitTotals: [],
  });
  const [charts, setCharts] = useState<RegisterCharts>({
    stockInVsOut: [],
    openingVsClosing: [],
    categoryWise: [],
    colourWise: [],
    materialWise: [],
    batchWiseMovement: [],
    movementTrend: { daily: [], weekly: [], monthly: [] },
    valueByCategory: [],
  });
  const [filterOptions, setFilterOptions] = useState<FilterOptions>({
    categories: [],
    groups: [],
    subGroups: [],
    brands: [],
    materialTypes: [],
    fabricWidths: [],
    suppliers: [],
    racks: [],
    locations: [],
  });

  const [draftFilters, setDraftFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [showGraph, setShowGraph] = useState(false);
  const [categoryChartMode, setCategoryChartMode] = useState<'bar' | 'donut'>('bar');
  const [trendGranularity, setTrendGranularity] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Drill-down Modals
  const [stockInModalRow, setStockInModalRow] = useState<ItemRegisterRow | null>(null);
  const [stockOutModalRow, setStockOutModalRow] = useState<ItemRegisterRow | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);

  const loadRegister = useCallback(async (filtersToFetch: FilterState) => {
    setLoading(true);
    setError(null);
    try {
      const cleanParams: Record<string, string> = {};
      (Object.keys(filtersToFetch) as (keyof FilterState)[]).forEach((k) => {
        const val = filtersToFetch[k];
        if (val !== undefined && val !== null && String(val).trim() !== '' && val !== 'all') {
          cleanParams[k] = String(val).trim();
        }
      });
      const res = await reportsApi.getItemRegister(cleanParams);
      const payload = res?.data?.data;
      if (payload) {
        setRows(Array.isArray(payload.data) ? payload.data : []);
        if (payload.summary) setSummary(payload.summary);
        if (payload.charts) setCharts(payload.charts);
        if (payload.filterOptions) setFilterOptions(payload.filterOptions);
      } else {
        setRows([]);
      }
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load Item Register');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRegister(appliedFilters);
  }, [appliedFilters, loadRegister]);

  // Debounce live search input while keeping Search / Apply Filters buttons instant
  useEffect(() => {
    if (draftFilters.search === appliedFilters.search) return;
    const t = setTimeout(() => {
      setAppliedFilters((prev) => ({ ...prev, search: draftFilters.search }));
    }, 350);
    return () => clearTimeout(t);
  }, [draftFilters.search, appliedFilters.search]);

  const handleApplyFilters = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setAppliedFilters({ ...draftFilters });
  };

  const handleClearAll = () => {
    setDraftFilters(DEFAULT_FILTERS);
    setAppliedFilters(DEFAULT_FILTERS);
  };

  const activeFilterTags = useMemo(() => buildActiveFilterTags(appliedFilters), [appliedFilters]);

  const activeTrendData = useMemo(() => {
    return charts.movementTrend?.[trendGranularity] || [];
  }, [charts.movementTrend, trendGranularity]);

  // Export Multi-Sheet Excel including Applied Filters, KPIs, 20-col Table, Stock In & Out Details
  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();

    const headerMeta = [
      ['JAMCO HOME DECOR — ITEM REGISTER REPORT'],
      ['Generated', new Date().toLocaleString('en-IN')],
      ['Applied Filters', activeFilterTags.length > 0 ? activeFilterTags.join(' | ') : 'None (All Records)'],
      [
        'KPI Summary',
        `Total Items: ${summary.totalItems}`,
        `Active Items: ${summary.activeItems}`,
        `Total Batches: ${summary.totalBatches}`,
        `Opening: ${fmtQty(summary.totalOpeningStock)}`,
        `Stock In: ${fmtQty(summary.totalStockIn)}`,
        `Stock Out: ${fmtQty(summary.totalStockOut)}`,
        `Closing: ${fmtQty(summary.totalClosingStock)}`,
        `Value: ${fmtINR(summary.totalInventoryValue)}`,
      ],
      [],
    ];

    const tableHeaders = [
      'Item Code / SKU',
      'Item Name',
      'Category',
      'Batch No.',
      'Shade / Dye Lot',
      'Design No.',
      'Colour / Shade',
      'Rack / Location',
      'Material / Fabric',
      'Fabric Width',
      'Supplier / Mill',
      'Unit',
      'Opening Stock',
      'Stock In',
      'Stock Out',
      'Closing Stock',
      'Purchase Price (₹)',
      'Retail Sale Price (₹)',
      'Wholesale Sale Price (₹)',
      'Stock Value (₹)',
    ];

    const tableBody = rows.map((r) => [
      r.itemCode,
      r.name,
      r.category,
      r.batchNo,
      r.shadeNo,
      r.designNo,
      r.shadeCode,
      r.rack !== '-' && r.location !== '-' ? `${r.rack} / ${r.location}` : r.rack !== '-' ? r.rack : r.location,
      r.materialType,
      r.fabricWidth,
      r.supplierMillName,
      r.unit,
      r.openingStock,
      r.stockIn,
      r.stockOut,
      r.closingStock,
      r.purchasePrice,
      r.retailSalePrice,
      r.wholesaleSalePrice,
      r.stockValue,
    ]);

    const footer = [
      'TOTAL',
      `${summary.totalItems} Items / ${rows.length} Batches`,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      summary.totalOpeningStock,
      summary.totalStockIn,
      summary.totalStockOut,
      summary.totalClosingStock,
      '',
      '',
      '',
      summary.totalInventoryValue,
    ];

    const ws1 = XLSX.utils.aoa_to_sheet([...headerMeta, tableHeaders, ...tableBody, footer]);
    XLSX.utils.book_append_sheet(wb, ws1, 'Item Register');

    const inHeaders = ['Date', 'Transaction Type', 'Reference No', 'Item Name', 'Batch No.', 'Quantity', 'Unit', 'Source'];
    const inRows = rows.flatMap((r) =>
      r.stockInDetails.map((d) => [
        fmtDate(d.date),
        d.transactionType,
        d.referenceNo,
        d.itemName,
        d.batchNo,
        d.quantity,
        d.unit,
        d.source,
      ])
    );
    const ws2 = XLSX.utils.aoa_to_sheet([inHeaders, ...inRows]);
    XLSX.utils.book_append_sheet(wb, ws2, 'Stock In Details');

    const outHeaders = ['Date', 'Transaction Type', 'Invoice / Ref No', 'Customer / Party', 'Item Name', 'Batch No.', 'Quantity', 'Unit', 'Status'];
    const outRows = rows.flatMap((r) =>
      r.stockOutDetails.map((d) => [
        fmtDate(d.date),
        d.transactionType,
        d.invoiceNo,
        d.customerName,
        d.itemName,
        d.batchNo,
        d.quantity,
        d.unit,
        d.status,
      ])
    );
    const ws3 = XLSX.utils.aoa_to_sheet([outHeaders, ...outRows]);
    XLSX.utils.book_append_sheet(wb, ws3, 'Stock Out Details');

    const summaryRows: any[][] = [
      ['UNIT-WISE STOCK BREAKDOWN'],
      ['Unit', 'Opening Stock', 'Stock In', 'Stock Out', 'Closing Stock', 'Stock Value (₹)'],
      ...summary.unitTotals.map((u) => [u.unit, u.openingStock, u.stockIn, u.stockOut, u.closingStock, u.stockValue]),
      [],
      ['CATEGORY-WISE STOCK & VALUE'],
      ['Category', 'Unique Items', 'Closing Stock', 'Inventory Value (₹)'],
      ...charts.categoryWise.map((c) => [c.category, c.itemCount, c.closingStock, c.stockValue]),
    ];
    const ws4 = XLSX.utils.aoa_to_sheet(summaryRows);
    XLSX.utils.book_append_sheet(wb, ws4, 'Summary & Charts Data');

    XLSX.writeFile(wb, `Item_Register_Report_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  // Export Comprehensive PDF with Business Header, Filters, KPIs, Vector Graphs, Table, and Stock In/Out Ledger Details
  const handleExportPDF = async () => {
    const biz = getCachedBusinessProfile();
    const rawLogo = biz?.logoDataUrl || biz?.logo || '';
    if (rawLogo) {
      await prepareThemeWatermarkPng(rawLogo).catch(() => null);
    }

    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 10;
    const contentWidth = pageWidth - margin * 2;
    const NAVY: [number, number, number] = [30, 58, 138];

    doc.setFillColor(239, 246, 255);
    doc.setDrawColor(30, 58, 138);
    doc.rect(margin, 10, contentWidth, 18, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(...NAVY);
    doc.text(biz?.name || 'JAMCO HOME DECOR', margin + 4, 17);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text('ITEM REGISTER — STOCK MOVEMENT & VALUATION REPORT', margin + 4, 23);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...NAVY);
    doc.text(`Generated: ${new Date().toLocaleDateString('en-IN')}`, pageWidth - margin - 4, 17, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.text(
      `Filters: ${activeFilterTags.length ? activeFilterTags.join(' | ') : 'All Records'}`,
      pageWidth - margin - 4,
      23,
      { align: 'right', maxWidth: contentWidth * 0.55 }
    );

    const kpiY = 31;
    const kpis = [
      { l: 'Total Items', v: String(summary.totalItems) },
      { l: 'Active Items', v: String(summary.activeItems) },
      { l: 'Opening Stock', v: fmtQty(summary.totalOpeningStock) },
      { l: 'Total Stock In', v: `+${fmtQty(summary.totalStockIn)}` },
      { l: 'Total Stock Out', v: `-${fmtQty(summary.totalStockOut)}` },
      { l: 'Closing Stock', v: fmtQty(summary.totalClosingStock) },
      { l: 'Inventory Value', v: fmtINR(summary.totalInventoryValue) },
    ];
    const boxW = contentWidth / kpis.length;
    kpis.forEach((k, idx) => {
      const bx = margin + idx * boxW;
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.rect(bx, kpiY, boxW - 1.5, 12, 'FD');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(100, 116, 139);
      doc.text(k.l.toUpperCase(), bx + 2, kpiY + 4.2);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      doc.text(k.v, bx + 2, kpiY + 9.8);
    });

    let cursorY = 46;
    const topBars = charts.stockInVsOut.slice(0, 6);
    const topCats = charts.valueByCategory.slice(0, 5);
    if (topBars.length > 0 || topCats.length > 0) {
      doc.setDrawColor(203, 213, 225);
      doc.setFillColor(255, 255, 255);
      doc.rect(margin, cursorY, contentWidth, 34, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(...NAVY);
      doc.text('GRAPHICAL SUMMARY — STOCK IN vs OUT (TOP ITEMS)', margin + 3, cursorY + 5);
      doc.text('CATEGORY INVENTORY VALUE (TOP CATEGORIES)', margin + contentWidth * 0.52, cursorY + 5);

      const maxBarVal = Math.max(1, ...topBars.flatMap((b) => [b.stockIn, b.stockOut]));
      topBars.forEach((b, idx) => {
        const yRow = cursorY + 9 + idx * 4;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.5);
        doc.setTextColor(51, 65, 85);
        doc.text(truncateLabel(b.itemName, 22), margin + 3, yRow + 2.5);
        const barStart = margin + 42;
        const barMaxW = contentWidth * 0.36;
        const inW = (b.stockIn / maxBarVal) * barMaxW;
        const outW = (b.stockOut / maxBarVal) * barMaxW;
        doc.setFillColor(16, 185, 129);
        doc.rect(barStart, yRow, Math.max(0.5, inW), 1.6, 'F');
        doc.setFillColor(244, 63, 94);
        doc.rect(barStart, yRow + 1.8, Math.max(0.5, outW), 1.6, 'F');
        doc.setFontSize(6);
        doc.text(`+${fmtQty(b.stockIn)} / -${fmtQty(b.stockOut)}`, barStart + barMaxW + 2, yRow + 2.6);
      });

      const maxCatVal = Math.max(1, ...topCats.map((c) => c.stockValue));
      topCats.forEach((c, idx) => {
        const yRow = cursorY + 10 + idx * 4.5;
        const sx = margin + contentWidth * 0.52;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.5);
        doc.setTextColor(51, 65, 85);
        doc.text(truncateLabel(c.category, 18), sx, yRow + 2.5);
        const barStart = sx + 34;
        const barMaxW = contentWidth * 0.25;
        const w = (c.stockValue / maxCatVal) * barMaxW;
        doc.setFillColor(79, 70, 229);
        doc.rect(barStart, yRow + 0.5, Math.max(0.5, w), 2.5, 'F');
        doc.text(fmtINR(c.stockValue), barStart + barMaxW + 2, yRow + 2.5);
      });
      cursorY += 37;
    }

    autoTable(doc, {
      startY: cursorY,
      margin: { left: margin, right: margin },
      styles: { fontSize: 6.2, cellPadding: 1.5, lineColor: [203, 213, 225], lineWidth: 0.15 },
      headStyles: { fillColor: [239, 246, 255], textColor: NAVY, fontStyle: 'bold', fontSize: 6.4 },
      head: [
        [
          'SKU',
          'Item Name',
          'Category',
          'Batch',
          'Shade/Lot',
          'Design',
          'Colour',
          'Rack/Loc',
          'Material',
          'Width',
          'Supplier/Mill',
          'Unit',
          'Open',
          'In',
          'Out',
          'Close',
          'Pur ₹',
          'Ret ₹',
          'Whl ₹',
          'Value ₹',
        ],
      ],
      body: [
        ...rows.map((r) => [
          r.itemCode,
          r.name,
          r.category,
          r.batchNo,
          r.shadeNo,
          r.designNo,
          r.shadeCode,
          r.rack !== '-' ? `${r.rack}/${r.location}` : r.location,
          r.materialType,
          r.fabricWidth,
          r.supplierMillName,
          r.unit,
          fmtQty(r.openingStock),
          fmtQty(r.stockIn),
          fmtQty(r.stockOut),
          fmtQty(r.closingStock),
          r.purchasePrice.toFixed(2),
          r.retailSalePrice.toFixed(2),
          r.wholesaleSalePrice.toFixed(2),
          fmtINR(r.stockValue),
        ]),
        [
          'TOTAL',
          `${summary.totalItems} Unique Items (${rows.length} rows)`,
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          fmtQty(summary.totalOpeningStock),
          fmtQty(summary.totalStockIn),
          fmtQty(summary.totalStockOut),
          fmtQty(summary.totalClosingStock),
          '',
          '',
          '',
          fmtINR(summary.totalInventoryValue),
        ],
      ],
      didParseCell: (hookData) => {
        if (hookData.section === 'body' && hookData.row.index === rows.length) {
          hookData.cell.styles.fillColor = [239, 246, 255];
          hookData.cell.styles.fontStyle = 'bold';
          hookData.cell.styles.textColor = NAVY;
        }
        if (hookData.column.index >= 12) {
          hookData.cell.styles.halign = 'right';
        }
      },
    });

    const allInDetails = rows.flatMap((r) => r.stockInDetails);
    const allOutDetails = rows.flatMap((r) => r.stockOutDetails);

    if (allInDetails.length > 0) {
      doc.addPage();
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(...NAVY);
      doc.text('STOCK IN TRANSACTION DETAILS', margin, 14);
      autoTable(doc, {
        startY: 18,
        margin: { left: margin, right: margin },
        styles: { fontSize: 7, cellPadding: 1.8 },
        headStyles: { fillColor: [236, 253, 245], textColor: [6, 95, 70], fontStyle: 'bold' },
        head: [['Date', 'Transaction Type', 'Reference No', 'Item Name', 'Batch No.', 'Qty', 'Unit', 'Source']],
        body: allInDetails.map((d) => [
          fmtDate(d.date),
          d.transactionType,
          d.referenceNo,
          d.itemName,
          d.batchNo,
          fmtQty(d.quantity),
          d.unit,
          d.source,
        ]),
      });
    }

    if (allOutDetails.length > 0) {
      const startOutY = allInDetails.length > 0 ? (doc as any).lastAutoTable?.finalY + 10 || 18 : 18;
      if (allInDetails.length === 0 || startOutY > pageHeight - 40) {
        doc.addPage();
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.setTextColor(...NAVY);
        doc.text('STOCK OUT TRANSACTION DETAILS', margin, 14);
      } else {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.setTextColor(...NAVY);
        doc.text('STOCK OUT TRANSACTION DETAILS', margin, startOutY - 3);
      }
      autoTable(doc, {
        startY: allInDetails.length === 0 || startOutY > pageHeight - 40 ? 18 : startOutY,
        margin: { left: margin, right: margin },
        styles: { fontSize: 7, cellPadding: 1.8 },
        headStyles: { fillColor: [255, 241, 242], textColor: [159, 18, 57], fontStyle: 'bold' },
        head: [['Date', 'Transaction Type', 'Invoice / Ref No', 'Customer / Party', 'Item Name', 'Batch No.', 'Qty', 'Unit', 'Status']],
        body: allOutDetails.map((d) => [
          fmtDate(d.date),
          d.transactionType,
          d.invoiceNo,
          d.customerName,
          d.itemName,
          d.batchNo,
          fmtQty(d.quantity),
          d.unit,
          d.status,
        ]),
      });
    }

    const totalPages = doc.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text(`${biz?.name || 'JAMCO HOME DECOR'} — Item Register Report`, margin, pageHeight - 5);
      doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, pageHeight - 5, { align: 'right' });
    }
    const wmAsset =
      getCachedThemeWatermark(rawLogo) ||
      (biz?.watermarkDataUrl
        ? { dataUrl: biz.watermarkDataUrl, width: biz.watermarkWidth || 200, height: biz.watermarkHeight || 200 }
        : null);
    drawJsPdfWatermarkOnAllPages(doc, wmAsset);

    doc.save(`Item_Register_Report_${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  return (
    <div className="flex flex-col min-h-screen bg-[#f4f6f9]">
      <div className="print:hidden">
        <Topbar title="Item Register — Stock & Valuation Report" />
      </div>

      <main className="flex-1 max-w-[1540px] w-full mx-auto px-4 sm:px-6 py-5 space-y-4">
        {/* Top Action Bar */}
        <div className="bg-white border border-slate-200 rounded-2xl px-5 py-4 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Link
              href="/dashboard/reports"
              className="print:hidden mt-0.5 p-2 rounded-xl border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition"
              title="Back to Reports Center"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
                  Item Register Report
                </h1>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                  Real-Time Stock Ledger Sync
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Batch &amp; shade-wise Opening Stock, Stock In, Stock Out, Closing Stock (Opening + In - Out), Valuation &amp; Audit Drill-Down.
              </p>
              {activeFilterTags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {activeFilterTags.map((tag) => (
                    <span key={tag} className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200">
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="print:hidden flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowGraph((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl border transition shadow-sm ${
                showGraph
                  ? 'bg-indigo-600 text-white border-indigo-600 hover:bg-indigo-700'
                  : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
              }`}
            >
              {showGraph ? <EyeOff className="w-3.5 h-3.5" /> : <BarChart3 className="w-3.5 h-3.5" />}
              {showGraph ? 'Hide Graph' : 'Show Graph'}
            </button>

            <button
              type="button"
              onClick={() => loadRegister(appliedFilters)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>

            <button
              type="button"
              onClick={handleExportExcel}
              disabled={rows.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 disabled:opacity-50 transition"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Export Excel
            </button>

            <button
              type="button"
              onClick={handleExportPDF}
              disabled={rows.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 disabled:opacity-50 transition"
            >
              <Download className="w-3.5 h-3.5" />
              Export PDF
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-slate-900 text-white hover:bg-slate-800 transition"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Report
            </button>
          </div>
        </div>

        {/* 7 Dynamic KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3">
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Total Items</p>
            <p className="text-xl font-bold text-slate-900 mt-1 tabular-nums">{summary.totalItems}</p>
            <p className="text-[11px] text-slate-500 mt-0.5">{summary.totalBatches} batch rows</p>
          </div>

          <div className="bg-white border border-indigo-200 bg-indigo-50/40 rounded-xl p-3.5 shadow-sm">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-700">Active Items</p>
            <p className="text-xl font-bold text-indigo-800 mt-1 tabular-nums">{summary.activeItems}</p>
            <p className="text-[11px] text-indigo-600 mt-0.5">Enabled SKUs</p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Total Opening Stock</p>
            <p className="text-xl font-bold text-slate-900 mt-1 tabular-nums">{fmtQty(summary.totalOpeningStock)}</p>
            <p className="text-[11px] text-slate-500 mt-0.5">Period start qty</p>
          </div>

          <div className="bg-white border border-emerald-200 bg-emerald-50/50 rounded-xl p-3.5 shadow-sm">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">Total Stock In</p>
            <p className="text-xl font-bold text-emerald-700 mt-1 tabular-nums">+{fmtQty(summary.totalStockIn)}</p>
            <p className="text-[11px] text-emerald-600 mt-0.5">Purchases, Returns, Prod.</p>
          </div>

          <div className="bg-white border border-rose-200 bg-rose-50/50 rounded-xl p-3.5 shadow-sm">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-700">Total Stock Out</p>
            <p className="text-xl font-bold text-rose-700 mt-1 tabular-nums">-{fmtQty(summary.totalStockOut)}</p>
            <p className="text-[11px] text-rose-600 mt-0.5">Sales, Returns, Wastage</p>
          </div>

          <div className="bg-white border border-sky-200 bg-sky-50/40 rounded-xl p-3.5 shadow-sm">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-700">Total Closing Stock</p>
            <p className="text-xl font-bold text-sky-900 mt-1 tabular-nums">{fmtQty(summary.totalClosingStock)}</p>
            <p className="text-[11px] text-sky-600 mt-0.5">Matches Stock Levels</p>
          </div>

          <div className="bg-white border border-amber-200 bg-amber-50/50 rounded-xl p-3.5 shadow-sm col-span-2 sm:col-span-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-800">Total Inventory Value</p>
            <p className="text-xl font-bold text-amber-900 mt-1 tabular-nums">{fmtINR(summary.totalInventoryValue)}</p>
            <p className="text-[11px] text-amber-700 mt-0.5">Batch Cost Valuation</p>
          </div>
        </div>

        {/* Unit-wise Accurate Totals Strip (No Unit Mixing) */}
        {summary.unitTotals.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 shadow-sm flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
              <Layers className="w-3.5 h-3.5 text-indigo-600" />
              Unit-Wise Breakdown:
            </span>
            {summary.unitTotals.map((u) => (
              <div
                key={u.unit}
                className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs"
              >
                <span className="font-bold text-slate-900">{u.unit}:</span>
                <span className="text-slate-600">Open {fmtQty(u.openingStock)}</span>
                <span className="text-emerald-700 font-semibold">+{fmtQty(u.stockIn)}</span>
                <span className="text-rose-700 font-semibold">-{fmtQty(u.stockOut)}</span>
                <span className="font-bold text-indigo-700">Close {fmtQty(u.closingStock)}</span>
                <span className="text-slate-500">({fmtINR(u.stockValue)})</span>
              </div>
            ))}
          </div>
        )}

        {/* Advanced Search & Filters Bar */}
        <form
          onSubmit={handleApplyFilters}
          className="print:hidden bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
            <div className="lg:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">From Date</label>
              <input
                type="date"
                value={draftFilters.fromDate}
                onChange={(e) => setDraftFilters((p) => ({ ...p, fromDate: e.target.value }))}
                className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              />
            </div>

            <div className="lg:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">To Date</label>
              <input
                type="date"
                value={draftFilters.toDate}
                onChange={(e) => setDraftFilters((p) => ({ ...p, toDate: e.target.value }))}
                className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              />
            </div>

            <div className="lg:col-span-4">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Item Name / SKU / Batch / Shade
              </label>
              <div className="flex gap-1.5">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={draftFilters.search}
                    onChange={(e) => setDraftFilters((p) => ({ ...p, search: e.target.value }))}
                    placeholder="Type item name, SKU, batch no, shade, mill..."
                    className="w-full h-9 pl-8 pr-8 text-xs rounded-lg border border-slate-300 bg-white text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                  />
                  {draftFilters.search && (
                    <button
                      type="button"
                      onClick={() => setDraftFilters((p) => ({ ...p, search: '' }))}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  className="px-3 h-9 text-xs font-semibold rounded-lg bg-slate-800 text-white hover:bg-slate-900 transition shrink-0"
                >
                  Search
                </button>
              </div>
            </div>

            <div className="lg:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Stock Status</label>
              <select
                value={draftFilters.stockStatus}
                onChange={(e) => setDraftFilters((p) => ({ ...p, stockStatus: e.target.value }))}
                className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-900 focus:ring-2 focus:ring-indigo-500"
              >
                <option value="all">All Statuses</option>
                <option value="in_stock">In Stock</option>
                <option value="low_stock">Low Stock</option>
                <option value="out_of_stock">Out of Stock</option>
              </select>
            </div>

            <div className="lg:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Transaction Type</label>
              <select
                value={draftFilters.transactionType}
                onChange={(e) => setDraftFilters((p) => ({ ...p, transactionType: e.target.value }))}
                className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-900 focus:ring-2 focus:ring-indigo-500"
              >
                <option value="all">All Transactions</option>
                <option value="has_in">Any Stock In</option>
                <option value="has_out">Any Stock Out</option>
                <option value="purchase">Purchase Bills</option>
                <option value="direct_add">Direct Stock Add</option>
                <option value="sale">Sales Invoices</option>
                <option value="sales_return">Sales Returns</option>
                <option value="purchase_return">Purchase Returns</option>
                <option value="adjustment">Stock Adjustments</option>
                <option value="manufacturing">Manufacturing</option>
                <option value="cutting">Cut / Transfer</option>
                <option value="wastage">Cutting Wastage</option>
              </select>
            </div>
          </div>

          {/* Filter Action Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowAdvancedFilters((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 hover:text-indigo-900 px-2.5 py-1.5 rounded-lg hover:bg-indigo-50 transition"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              {showAdvancedFilters ? 'Hide Advanced Filters' : 'More Filters (Category, Brand, Batch, Shade, Width, Price...)'}
              {showAdvancedFilters ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleClearAll}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Clear All
              </button>
              <button
                type="button"
                onClick={() => loadRegister(appliedFilters)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 transition"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Refresh
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 transition shadow-sm"
              >
                <Filter className="w-3.5 h-3.5" />
                Apply Filters
              </button>
            </div>
          </div>

          {/* Expandable Full Filter Grid */}
          {showAdvancedFilters && (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3 pt-3 border-t border-slate-100">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Category</label>
                <select
                  value={draftFilters.category}
                  onChange={(e) => setDraftFilters((p) => ({ ...p, category: e.target.value }))}
                  className="w-full h-9 px-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-900"
                >
                  <option value="all">All Categories</option>
                  {filterOptions.categories.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Group</label>
                <select
                  value={draftFilters.group}
                  onChange={(e) => setDraftFilters((p) => ({ ...p, group: e.target.value }))}
                  className="w-full h-9 px-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-900"
                >
                  <option value="all">All Groups</option>
                  {filterOptions.groups.map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Subgroup</label>
                <select
                  value={draftFilters.subGroup}
                  onChange={(e) => setDraftFilters((p) => ({ ...p, subGroup: e.target.value }))}
                  className="w-full h-9 px-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-900"
                >
                  <option value="all">All Subgroups</option>
                  {filterOptions.subGroups.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Brand</label>
                <select
                  value={draftFilters.brand}
                  onChange={(e) => setDraftFilters((p) => ({ ...p, brand: e.target.value }))}
                  className="w-full h-9 px-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-900"
                >
                  <option value="all">All Brands</option>
                  {filterOptions.brands.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Fabric / Material Type</label>
                <select
                  value={draftFilters.materialType}
                  onChange={(e) => setDraftFilters((p) => ({ ...p, materialType: e.target.value }))}
                  className="w-full h-9 px-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-900"
                >
                  <option value="all">All Materials</option>
                  {filterOptions.materialTypes.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Fabric Width</label>
                <select
                  value={draftFilters.fabricWidth}
                  onChange={(e) => setDraftFilters((p) => ({ ...p, fabricWidth: e.target.value }))}
                  className="w-full h-9 px-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-900"
                >
                  <option value="all">All Widths</option>
                  {filterOptions.fabricWidths.map((w) => (
                    <option key={w} value={w}>{w}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Supplier / Mill</label>
                <input
                  type="text"
                  list="ir-suppliers-list"
                  value={draftFilters.supplierMillName === 'all' ? '' : draftFilters.supplierMillName}
                  onChange={(e) => setDraftFilters((p) => ({ ...p, supplierMillName: e.target.value || 'all' }))}
                  placeholder="Type or pick supplier..."
                  className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-900"
                />
                <datalist id="ir-suppliers-list">
                  {filterOptions.suppliers.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Location / Warehouse</label>
                <select
                  value={draftFilters.location}
                  onChange={(e) => setDraftFilters((p) => ({ ...p, location: e.target.value }))}
                  className="w-full h-9 px-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-900"
                >
                  <option value="all">All Locations</option>
                  {filterOptions.locations.map((l) => (
                    <option key={l} value={l}>{l}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Batch No.</label>
                <input
                  type="text"
                  value={draftFilters.batchNo}
                  onChange={(e) => setDraftFilters((p) => ({ ...p, batchNo: e.target.value }))}
                  placeholder="Filter batch no..."
                  className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-900"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Shade / Dye Lot</label>
                <input
                  type="text"
                  value={draftFilters.shadeNo}
                  onChange={(e) => setDraftFilters((p) => ({ ...p, shadeNo: e.target.value }))}
                  placeholder="Filter dye lot..."
                  className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-900"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Design No.</label>
                <input
                  type="text"
                  value={draftFilters.designNo}
                  onChange={(e) => setDraftFilters((p) => ({ ...p, designNo: e.target.value }))}
                  placeholder="Filter design no..."
                  className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-900"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Colour / Shade</label>
                <input
                  type="text"
                  value={draftFilters.shadeCode}
                  onChange={(e) => setDraftFilters((p) => ({ ...p, shadeCode: e.target.value }))}
                  placeholder="Filter colour..."
                  className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-900"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Rack</label>
                <input
                  type="text"
                  list="ir-racks-list"
                  value={draftFilters.rack}
                  onChange={(e) => setDraftFilters((p) => ({ ...p, rack: e.target.value }))}
                  placeholder="Filter rack..."
                  className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-900"
                />
                <datalist id="ir-racks-list">
                  {filterOptions.racks.map((rk) => (
                    <option key={rk} value={rk} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Purchase Price Min (₹)</label>
                <input
                  type="number"
                  value={draftFilters.minPurchasePrice}
                  onChange={(e) => setDraftFilters((p) => ({ ...p, minPurchasePrice: e.target.value }))}
                  placeholder="0"
                  className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-900"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Purchase Price Max (₹)</label>
                <input
                  type="number"
                  value={draftFilters.maxPurchasePrice}
                  onChange={(e) => setDraftFilters((p) => ({ ...p, maxPurchasePrice: e.target.value }))}
                  placeholder="Any"
                  className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-900"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Retail Sale Price Min (₹)</label>
                <input
                  type="number"
                  value={draftFilters.minSalePrice}
                  onChange={(e) => setDraftFilters((p) => ({ ...p, minSalePrice: e.target.value }))}
                  placeholder="0"
                  className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-900"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Retail Sale Price Max (₹)</label>
                <input
                  type="number"
                  value={draftFilters.maxSalePrice}
                  onChange={(e) => setDraftFilters((p) => ({ ...p, maxSalePrice: e.target.value }))}
                  placeholder="Any"
                  className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-900"
                />
              </div>
            </div>
          )}
        </form>

        {/* Graphical Dashboard Section (8 Live Charts) */}
        {showGraph && (
          <section className="space-y-4">
            <div className="flex items-center justify-between bg-indigo-50 border border-indigo-200 rounded-xl px-4 py-2.5">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-indigo-700" />
                <span className="text-xs font-bold text-indigo-900">
                  Graphical Inventory Analytics (Synchronized with Table &amp; Applied Filters)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowGraph(false)}
                className="print:hidden text-xs font-semibold text-indigo-700 hover:text-indigo-900"
              >
                Hide Graph
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* A. Stock In vs Stock Out — Bar Chart */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
                <h3 className="text-sm font-bold text-slate-900">A. Stock In vs Stock Out</h3>
                <p className="text-xs text-slate-500 mb-3">Actual inward &amp; outward movement quantities by top active items</p>
                <div className="h-[260px]">
                  {charts.stockInVsOut.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={charts.stockInVsOut} margin={{ top: 8, right: 12, left: -12, bottom: 24 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                        <XAxis
                          dataKey="itemName"
                          tick={{ fontSize: 10, fill: '#475569' }}
                          tickFormatter={(v) => truncateLabel(v, 11)}
                          angle={-18}
                          textAnchor="end"
                        />
                        <YAxis tick={{ fontSize: 10, fill: '#475569' }} />
                        <Tooltip content={<ChartTooltip />} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Bar dataKey="stockIn" name="Stock In" fill="#10b981" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="stockOut" name="Stock Out" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-slate-400">
                      No Stock In / Stock Out movements in current filter scope
                    </div>
                  )}
                </div>
              </div>

              {/* B. Opening vs Closing Stock — Comparison Chart */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
                <h3 className="text-sm font-bold text-slate-900">B. Opening vs Closing Stock</h3>
                <p className="text-xs text-slate-500 mb-3">Period start vs live closing balance across top stocked items</p>
                <div className="h-[260px]">
                  {charts.openingVsClosing.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={charts.openingVsClosing} margin={{ top: 8, right: 12, left: -12, bottom: 24 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                        <XAxis
                          dataKey="itemName"
                          tick={{ fontSize: 10, fill: '#475569' }}
                          tickFormatter={(v) => truncateLabel(v, 11)}
                          angle={-18}
                          textAnchor="end"
                        />
                        <YAxis tick={{ fontSize: 10, fill: '#475569' }} />
                        <Tooltip content={<ChartTooltip />} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Bar dataKey="openingStock" name="Opening Stock" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="closingStock" name="Closing Stock" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-slate-400">
                      No inventory records in current filter scope
                    </div>
                  )}
                </div>
              </div>

              {/* C. Category-wise Stock — Bar / Donut Chart */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">C. Category-wise Stock</h3>
                    <p className="text-xs text-slate-500">Closing quantity distribution by item category</p>
                  </div>
                  <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setCategoryChartMode('bar')}
                      className={`px-2 py-1 rounded-md font-semibold ${categoryChartMode === 'bar' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600'}`}
                    >
                      Bar
                    </button>
                    <button
                      type="button"
                      onClick={() => setCategoryChartMode('donut')}
                      className={`px-2 py-1 rounded-md font-semibold ${categoryChartMode === 'donut' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600'}`}
                    >
                      Donut
                    </button>
                  </div>
                </div>
                <div className="h-[260px]">
                  {charts.categoryWise.length > 0 ? (
                    categoryChartMode === 'bar' ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={charts.categoryWise} margin={{ top: 8, right: 12, left: -12, bottom: 24 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                          <XAxis
                            dataKey="category"
                            tick={{ fontSize: 10, fill: '#475569' }}
                            tickFormatter={(v) => truncateLabel(v, 12)}
                            angle={-15}
                            textAnchor="end"
                          />
                          <YAxis tick={{ fontSize: 10, fill: '#475569' }} />
                          <Tooltip content={<ChartTooltip />} />
                          <Bar dataKey="closingStock" name="Closing Stock" fill="#0284c7" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={charts.categoryWise}
                            dataKey="closingStock"
                            nameKey="category"
                            cx="50%"
                            cy="50%"
                            innerRadius={55}
                            outerRadius={90}
                            paddingAngle={2}
                          >
                            {charts.categoryWise.map((_, idx) => (
                              <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip content={<ChartTooltip />} />
                          <Legend wrapperStyle={{ fontSize: 10 }} />
                        </PieChart>
                      </ResponsiveContainer>
                    )
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-slate-400">
                      No category stock data
                    </div>
                  )}
                </div>
              </div>

              {/* D. Colour-wise Stock — Bar Chart */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
                <h3 className="text-sm font-bold text-slate-900">D. Colour / Shade-wise Stock</h3>
                <p className="text-xs text-slate-500 mb-3">Live closing stock grouped by Colour / Shade &amp; Dye Lot</p>
                <div className="h-[260px]">
                  {charts.colourWise.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={charts.colourWise} margin={{ top: 8, right: 12, left: -12, bottom: 24 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                        <XAxis
                          dataKey="colour"
                          tick={{ fontSize: 10, fill: '#475569' }}
                          tickFormatter={(v) => truncateLabel(v, 12)}
                          angle={-15}
                          textAnchor="end"
                        />
                        <YAxis tick={{ fontSize: 10, fill: '#475569' }} />
                        <Tooltip content={<ChartTooltip />} />
                        <Bar dataKey="closingStock" name="Closing Stock" fill="#7c3aed" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-slate-400">
                      No colour / shade-specific stock in current scope
                    </div>
                  )}
                </div>
              </div>

              {/* E. Fabric / Material-wise Stock — Bar Chart */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
                <h3 className="text-sm font-bold text-slate-900">E. Fabric / Material-wise Stock</h3>
                <p className="text-xs text-slate-500 mb-3">Stock balance segmented by fabric/material type</p>
                <div className="h-[260px]">
                  {charts.materialWise.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={charts.materialWise} margin={{ top: 8, right: 12, left: -12, bottom: 24 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                        <XAxis
                          dataKey="material"
                          tick={{ fontSize: 10, fill: '#475569' }}
                          tickFormatter={(v) => truncateLabel(v, 12)}
                          angle={-15}
                          textAnchor="end"
                        />
                        <YAxis tick={{ fontSize: 10, fill: '#475569' }} />
                        <Tooltip content={<ChartTooltip />} />
                        <Bar dataKey="closingStock" name="Closing Stock" fill="#0d9488" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-slate-400">
                      No material-tagged stock in current scope
                    </div>
                  )}
                </div>
              </div>

              {/* F. Batch-wise Stock Movement — Bar Chart */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
                <h3 className="text-sm font-bold text-slate-900">F. Batch-wise Stock Movement</h3>
                <p className="text-xs text-slate-500 mb-3">Top batches showing Stock In, Stock Out &amp; Closing Balance</p>
                <div className="h-[260px]">
                  {charts.batchWiseMovement.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={charts.batchWiseMovement} margin={{ top: 8, right: 12, left: -12, bottom: 24 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                        <XAxis
                          dataKey="batchLabel"
                          tick={{ fontSize: 10, fill: '#475569' }}
                          tickFormatter={(v) => truncateLabel(v, 12)}
                          angle={-18}
                          textAnchor="end"
                        />
                        <YAxis tick={{ fontSize: 10, fill: '#475569' }} />
                        <Tooltip content={<ChartTooltip />} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Bar dataKey="stockIn" name="Stock In" fill="#10b981" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="stockOut" name="Stock Out" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="closingStock" name="Closing Stock" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-slate-400">
                      No batch movement data available
                    </div>
                  )}
                </div>
              </div>

              {/* G. Stock Movement Trend — Daily / Weekly / Monthly Line Chart */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">G. Stock Movement Trend</h3>
                    <p className="text-xs text-slate-500">Time-series Stock In vs Stock Out velocity</p>
                  </div>
                  <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
                    {(['daily', 'weekly', 'monthly'] as const).map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setTrendGranularity(g)}
                        className={`px-2 py-1 rounded-md font-semibold capitalize ${
                          trendGranularity === g ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600'
                        }`}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="h-[260px]">
                  {activeTrendData.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={activeTrendData} margin={{ top: 8, right: 12, left: -12, bottom: 20 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="period" tick={{ fontSize: 10, fill: '#475569' }} />
                        <YAxis tick={{ fontSize: 10, fill: '#475569' }} />
                        <Tooltip content={<ChartTooltip />} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Line type="monotone" dataKey="stockIn" name="Stock In" stroke="#10b981" strokeWidth={2.5} dot={{ r: 3 }} />
                        <Line type="monotone" dataKey="stockOut" name="Stock Out" stroke="#f43f5e" strokeWidth={2.5} dot={{ r: 3 }} />
                      </LineChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-slate-400">
                      No movement dates recorded in current filter range
                    </div>
                  )}
                </div>
              </div>

              {/* H. Inventory Value by Category — Bar Chart */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
                <h3 className="text-sm font-bold text-slate-900">H. Inventory Value by Category (₹)</h3>
                <p className="text-xs text-slate-500 mb-3">Capital locked in closing stock per category (Closing × Batch Cost Rate)</p>
                <div className="h-[260px]">
                  {charts.valueByCategory.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={charts.valueByCategory} margin={{ top: 8, right: 12, left: 4, bottom: 24 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                        <XAxis
                          dataKey="category"
                          tick={{ fontSize: 10, fill: '#475569' }}
                          tickFormatter={(v) => truncateLabel(v, 12)}
                          angle={-15}
                          textAnchor="end"
                        />
                        <YAxis tick={{ fontSize: 10, fill: '#475569' }} tickFormatter={(v) => `₹${Math.round(v / 1000)}k`} />
                        <Tooltip content={<ChartTooltip currency />} />
                        <Bar dataKey="stockValue" name="Inventory Value" fill="#d97706" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-slate-400">
                      No category valuation data
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Main Item Register Table */}
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
            <div className="flex items-center gap-2 text-xs text-slate-700">
              <Package className="w-4 h-4 text-indigo-600" />
              <span className="font-bold">Showing {rows.length} batch / item rows</span>
              <span className="text-slate-400">•</span>
              <span className="text-slate-500">
                Click any <span className="font-bold text-emerald-700">Stock In</span> or{' '}
                <span className="font-bold text-rose-700">Stock Out</span> quantity to inspect source vouchers.
              </span>
            </div>
            <div className="text-[11px] font-semibold text-slate-600">
              Formula Check: {fmtQty(summary.totalOpeningStock)} + {fmtQty(summary.totalStockIn)} - {fmtQty(summary.totalStockOut)} ={' '}
              <span className="text-indigo-700 font-bold">{fmtQty(summary.totalClosingStock)}</span>
            </div>
          </div>

          {error ? (
            <div className="p-8 text-center">
              <p className="text-sm font-bold text-rose-700 mb-2">{error}</p>
              <button
                type="button"
                onClick={() => loadRegister(appliedFilters)}
                className="px-4 py-2 text-xs font-bold rounded-lg bg-slate-900 text-white hover:bg-slate-800"
              >
                Retry
              </button>
            </div>
          ) : loading ? (
            <div className="p-8 space-y-3">
              {[...Array(6)].map((_, i) => (
                <div key={i} className="h-9 bg-slate-100 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : rows.length === 0 ? (
            <div className="p-12 text-center">
              <Package className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-bold text-slate-700">No items match the selected filters</p>
              <p className="text-xs text-slate-500 mt-1">Try adjusting your search query, date range, or click Clear All.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse whitespace-nowrap">
                <thead>
                  <tr className="bg-slate-100/90 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wide text-slate-700">
                    <th className="px-3 py-2.5">Item Code / SKU</th>
                    <th className="px-3 py-2.5">Item Name</th>
                    <th className="px-3 py-2.5">Category</th>
                    <th className="px-3 py-2.5">Batch No.</th>
                    <th className="px-3 py-2.5">Shade / Dye Lot</th>
                    <th className="px-3 py-2.5">Design No.</th>
                    <th className="px-3 py-2.5">Colour / Shade</th>
                    <th className="px-3 py-2.5">Rack / Location</th>
                    <th className="px-3 py-2.5">Material / Fabric</th>
                    <th className="px-3 py-2.5">Fabric Width</th>
                    <th className="px-3 py-2.5">Supplier / Mill</th>
                    <th className="px-3 py-2.5">Unit</th>
                    <th className="px-3 py-2.5 text-right">Opening Stock</th>
                    <th className="px-3 py-2.5 text-right text-emerald-700">Stock In</th>
                    <th className="px-3 py-2.5 text-right text-rose-700">Stock Out</th>
                    <th className="px-3 py-2.5 text-right text-indigo-800">Closing Stock</th>
                    <th className="px-3 py-2.5 text-right">Purchase Price</th>
                    <th className="px-3 py-2.5 text-right">Retail Sale</th>
                    <th className="px-3 py-2.5 text-right">Wholesale Sale</th>
                    <th className="px-3 py-2.5 text-right">Stock Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((r, idx) => {
                    const rackLoc =
                      r.rack !== '-' && r.location !== '-'
                        ? `${r.rack} / ${r.location}`
                        : r.rack !== '-'
                        ? r.rack
                        : r.location;
                    const rowNegative = r.closingStock < -0.001;
                    return (
                      <tr
                        key={`${r.productId}-${r.batchId || r.batchNo}-${idx}`}
                        className={rowNegative ? 'bg-rose-50/70 hover:bg-rose-100/70' : 'hover:bg-indigo-50/30 transition-colors'}
                      >
                        <td className="px-3 py-2 font-mono text-[11px] font-semibold text-slate-700">{r.itemCode}</td>
                        <td className="px-3 py-2 font-semibold text-slate-900">{r.name}</td>
                        <td className="px-3 py-2 text-slate-600">{r.category}</td>
                        <td className="px-3 py-2">
                          {r.batchNo !== '-' ? (
                            <span className="inline-flex px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 font-mono text-[11px] font-semibold">
                              {r.batchNo}
                            </span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-slate-600">{r.shadeNo}</td>
                        <td className="px-3 py-2 text-slate-600">{r.designNo}</td>
                        <td className="px-3 py-2 text-slate-600">{r.shadeCode}</td>
                        <td className="px-3 py-2 text-slate-600">{rackLoc}</td>
                        <td className="px-3 py-2 text-slate-600">{r.materialType}</td>
                        <td className="px-3 py-2 text-slate-600">{r.fabricWidth}</td>
                        <td className="px-3 py-2 text-slate-600">{r.supplierMillName}</td>
                        <td className="px-3 py-2">
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-medium text-[11px]">
                            {r.unit}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">
                          {fmtQty(r.openingStock)}
                        </td>
                        <td className="px-3 py-2 text-right">
                          {r.stockIn > 0 ? (
                            <button
                              type="button"
                              onClick={() => setStockInModalRow(r)}
                              title="Click to view Stock In voucher breakdown"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 font-bold tabular-nums transition cursor-pointer"
                            >
                              <ArrowDownLeft className="w-3 h-3" />
                              +{fmtQty(r.stockIn)}
                            </button>
                          ) : (
                            <span className="text-slate-400 tabular-nums font-mono">0.00</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right">
                          {r.stockOut > 0 ? (
                            <button
                              type="button"
                              onClick={() => setStockOutModalRow(r)}
                              title="Click to view Stock Out invoice & transaction breakdown"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 font-bold tabular-nums transition cursor-pointer"
                            >
                              <ArrowUpRight className="w-3 h-3" />
                              -{fmtQty(r.stockOut)}
                            </button>
                          ) : (
                            <span className="text-slate-400 tabular-nums font-mono">0.00</span>
                          )}
                        </td>
                        <td className={`px-3 py-2 text-right font-bold tabular-nums font-mono ${rowNegative ? 'text-rose-700' : 'text-indigo-800'}`}>
                          {fmtQty(r.closingStock)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-slate-700">{fmtINR(r.purchasePrice)}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-slate-700">{fmtINR(r.retailSalePrice)}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-slate-700">{fmtINR(r.wholesaleSalePrice)}</td>
                        <td className="px-3 py-2 text-right font-bold tabular-nums text-slate-900">{fmtINR(r.stockValue)}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-indigo-50/80 border-t-2 border-indigo-200 font-bold text-slate-900 text-xs">
                    <td colSpan={12} className="px-3 py-3 text-right uppercase tracking-wide text-indigo-900">
                      Totals ({summary.totalItems} Unique Items • {rows.length} Batch Rows):
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums font-mono">{fmtQty(summary.totalOpeningStock)}</td>
                    <td className="px-3 py-3 text-right tabular-nums font-mono text-emerald-700">+{fmtQty(summary.totalStockIn)}</td>
                    <td className="px-3 py-3 text-right tabular-nums font-mono text-rose-700">-{fmtQty(summary.totalStockOut)}</td>
                    <td className="px-3 py-3 text-right tabular-nums font-mono text-indigo-900">{fmtQty(summary.totalClosingStock)}</td>
                    <td colSpan={3} />
                    <td className="px-3 py-3 text-right tabular-nums text-indigo-900">{fmtINR(summary.totalInventoryValue)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      </main>

      {/* Stock In Transaction Detail Popup */}
      {stockInModalRow && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-4xl w-full max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-emerald-50/60">
              <div>
                <h2 className="text-base font-bold text-emerald-950 flex items-center gap-2">
                  <ArrowDownLeft className="w-4 h-4 text-emerald-600" />
                  Stock In Transactions — {stockInModalRow.name}
                </h2>
                <p className="text-xs text-emerald-800 mt-0.5">
                  Batch: <span className="font-mono font-bold">{stockInModalRow.batchNo}</span> • Total Stock In:{' '}
                  <span className="font-bold">+{fmtQty(stockInModalRow.stockIn)} {stockInModalRow.unit}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStockInModalRow(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-white hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 overflow-auto flex-1">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-700">
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Transaction Type</th>
                    <th className="px-3 py-2">Purchase / Reference No</th>
                    <th className="px-3 py-2">Item Name</th>
                    <th className="px-3 py-2">Batch No.</th>
                    <th className="px-3 py-2 text-right">Quantity</th>
                    <th className="px-3 py-2">Unit</th>
                    <th className="px-3 py-2">Source</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {stockInModalRow.stockInDetails.map((d, i) => (
                    <tr key={i} className="hover:bg-slate-50">
                      <td className="px-3 py-2 whitespace-nowrap">{fmtDate(d.date)}</td>
                      <td className="px-3 py-2 font-semibold text-emerald-800">{d.transactionType}</td>
                      <td className="px-3 py-2 font-mono font-semibold text-slate-800">{d.referenceNo}</td>
                      <td className="px-3 py-2">{d.itemName}</td>
                      <td className="px-3 py-2 font-mono">{d.batchNo}</td>
                      <td className="px-3 py-2 text-right font-bold text-emerald-700 tabular-nums">+{fmtQty(d.quantity)}</td>
                      <td className="px-3 py-2">{d.unit}</td>
                      <td className="px-3 py-2 text-slate-600">{d.source}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end">
              <button
                type="button"
                onClick={() => setStockInModalRow(null)}
                className="px-4 py-1.5 text-xs font-bold rounded-lg bg-slate-900 text-white hover:bg-slate-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stock Out Transaction Detail Popup */}
      {stockOutModalRow && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-4xl w-full max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-rose-50/60">
              <div>
                <h2 className="text-base font-bold text-rose-950 flex items-center gap-2">
                  <ArrowUpRight className="w-4 h-4 text-rose-600" />
                  Stock Out Transactions — {stockOutModalRow.name}
                </h2>
                <p className="text-xs text-rose-800 mt-0.5">
                  Batch: <span className="font-mono font-bold">{stockOutModalRow.batchNo}</span> • Total Stock Out:{' '}
                  <span className="font-bold">-{fmtQty(stockOutModalRow.stockOut)} {stockOutModalRow.unit}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStockOutModalRow(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-white hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 overflow-auto flex-1">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-700">
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Sales Invoice / Ref No</th>
                    <th className="px-3 py-2">Customer / Party Name</th>
                    <th className="px-3 py-2">Item Name</th>
                    <th className="px-3 py-2">Batch No.</th>
                    <th className="px-3 py-2 text-right">Quantity</th>
                    <th className="px-3 py-2">Unit</th>
                    <th className="px-3 py-2">Transaction Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {stockOutModalRow.stockOutDetails.map((d, i) => (
                    <tr key={i} className="hover:bg-slate-50">
                      <td className="px-3 py-2 whitespace-nowrap">{fmtDate(d.date)}</td>
                      <td className="px-3 py-2 font-mono font-semibold text-slate-800">{d.invoiceNo}</td>
                      <td className="px-3 py-2 font-medium text-slate-800">{d.customerName}</td>
                      <td className="px-3 py-2">{d.itemName}</td>
                      <td className="px-3 py-2 font-mono">{d.batchNo}</td>
                      <td className="px-3 py-2 text-right font-bold text-rose-700 tabular-nums">-{fmtQty(d.quantity)}</td>
                      <td className="px-3 py-2">{d.unit}</td>
                      <td className="px-3 py-2">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-100 text-slate-700 border border-slate-200">
                          {d.status} ({d.transactionType})
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end">
              <button
                type="button"
                onClick={() => setStockOutModalRow(null)}
                className="px-4 py-1.5 text-xs font-bold rounded-lg bg-slate-900 text-white hover:bg-slate-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
