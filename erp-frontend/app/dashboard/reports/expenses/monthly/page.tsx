'use client';
import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import DetailedReportShell from '../../../../../components/reports/DetailedReportShell';
import { reportsApi } from '../../../../../lib/erp-api';
import { exportReportExcel, exportReportPDF, fmtINR, fmtDate, ExportColumn } from '../../../../../lib/report-export';
import {
  ResponsiveContainer, BarChart, Bar, AreaChart, Area, XAxis, YAxis,
  CartesianGrid, Tooltip, Legend, Cell,
} from 'recharts';
import { BarChart3, Layers, TrendingUp, Eye, EyeOff } from 'lucide-react';
import toast from 'react-hot-toast';

const SPECTRUM_COLORS = [
  '#6366f1', // Indigo
  '#0ea5e9', // Sky
  '#10b981', // Emerald
  '#f59e0b', // Amber
  '#f43f5e', // Rose
  '#8b5cf6', // Violet
  '#14b8a6', // Teal
  '#f97316', // Orange
  '#ec4899', // Pink
  '#84cc16', // Lime
  '#06b6d4', // Cyan
  '#64748b', // Slate
];

function getLast12MonthsRange() {
  const now = new Date();
  const to = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().split('T')[0];
  const from = new Date(now.getFullYear() - 1, now.getMonth() + 1, 1).toISOString().split('T')[0];
  return { fromDate: from, toDate: to };
}

type ChartMode = 'spectrum-bar' | 'spectrum-area' | 'total-trend';
type ViewTab = 'monthly' | 'category-month' | 'entries';

export default function MonthlyExpenseReportPage() {
  const defaultRange = useMemo(() => getLast12MonthsRange(), []);
  const [fromDate, setFromDate] = useState(defaultRange.fromDate);
  const [toDate, setToDate] = useState(defaultRange.toDate);
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [modeFilter, setModeFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>('ALL');
  const [chartMode, setChartMode] = useState<ChartMode>('spectrum-bar');
  const [showGraph, setShowGraph] = useState(true);
  const [viewTab, setViewTab] = useState<ViewTab>('monthly');

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await reportsApi.getMonthlyExpenses({
        fromDate,
        toDate,
        category: categoryFilter,
        paymentMode: modeFilter,
        search,
      });
      setData(res.data?.data || null);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to load monthly expense report');
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, categoryFilter, modeFilter, search]);

  useEffect(() => {
    const t = setTimeout(loadData, 200);
    return () => clearTimeout(t);
  }, [loadData]);

  const summary = data?.summary || {};
  const months: any[] = data?.months || [];
  const categories: string[] = data?.categories || [];
  const allCategories: string[] = data?.allCategories || [];
  const allPaymentModes: string[] = data?.allPaymentModes || [];
  const categoryTotals: any[] = data?.categoryTotals || [];
  const rawRows: any[] = data?.rows || [];
  const rawEntries: any[] = data?.entries || [];

  const colorMap = useMemo(() => {
    const m = new Map<string, string>();
    categories.forEach((c, idx) => m.set(c, SPECTRUM_COLORS[idx % SPECTRUM_COLORS.length]));
    return m;
  }, [categories]);

  const chartData = useMemo(() => {
    return months.map((m) => {
      const point: Record<string, any> = {
        monthKey: m.monthKey,
        month: m.monthShort || m.monthLabel,
        monthLabel: m.monthLabel,
        totalAmount: m.totalAmount,
      };
      categories.forEach((cat) => {
        point[cat] = Number(m.byCategory?.[cat] || 0);
      });
      return point;
    });
  }, [months, categories]);

  const visibleRows = useMemo(() => {
    if (selectedMonthKey === 'ALL') return rawRows;
    return rawRows.filter((r) => r.monthKey === selectedMonthKey);
  }, [rawRows, selectedMonthKey]);

  const visibleEntries = useMemo(() => {
    if (selectedMonthKey === 'ALL') return rawEntries;
    return rawEntries.filter((e) => e.monthKey === selectedMonthKey);
  }, [rawEntries, selectedMonthKey]);

  const visibleMonths = useMemo(() => {
    if (selectedMonthKey === 'ALL') return [...months].reverse();
    return months.filter((m) => m.monthKey === selectedMonthKey);
  }, [months, selectedMonthKey]);

  const activeRowsForExport = viewTab === 'monthly' ? visibleMonths : viewTab === 'category-month' ? visibleRows : visibleEntries;

  const handleExcel = () => {
    if (viewTab === 'monthly') {
      const cols: ExportColumn[] = [
        { label: 'Month', getValue: (r) => r.monthLabel },
        { label: 'Entries', getValue: (r) => r.count },
        { label: 'Top Category', getValue: (r) => r.topCategory },
        { label: 'Base Amount (Rs.)', getValue: (r) => Number(r.baseAmount || 0).toFixed(2) },
        { label: 'GST / Tax (Rs.)', getValue: (r) => Number(r.taxAmount || 0).toFixed(2) },
        { label: 'Total Expense (Rs.)', getValue: (r) => Number(r.totalAmount || 0).toFixed(2) },
        { label: 'MoM Change %', getValue: (r) => `${r.growthPct >= 0 ? '+' : ''}${Number(r.growthPct || 0).toFixed(1)}%` },
      ];
      exportReportExcel(
        `monthly-expenses-${fromDate}-to-${toDate}`,
        'Monthly Expenses',
        cols,
        visibleMonths,
        ['Total', visibleMonths.reduce((s, m) => s + m.count, 0), summary.topCategory || '-', visibleMonths.reduce((s, m) => s + m.baseAmount, 0).toFixed(2), visibleMonths.reduce((s, m) => s + m.taxAmount, 0).toFixed(2), visibleMonths.reduce((s, m) => s + m.totalAmount, 0).toFixed(2), '']
      );
    } else if (viewTab === 'category-month') {
      const cols: ExportColumn[] = [
        { label: 'Month', getValue: (r) => r.monthLabel },
        { label: 'Expense Category', getValue: (r) => r.category },
        { label: 'Entries', getValue: (r) => r.count },
        { label: 'Payment Modes', getValue: (r) => r.paymentModes || '-' },
        { label: 'Base Amount (Rs.)', getValue: (r) => Number(r.baseAmount || 0).toFixed(2) },
        { label: 'Tax (Rs.)', getValue: (r) => Number(r.taxAmount || 0).toFixed(2) },
        { label: 'Total Amount (Rs.)', getValue: (r) => Number(r.totalAmount || 0).toFixed(2) },
        { label: '% of Month', getValue: (r) => `${Number(r.shareOfMonthPct || 0).toFixed(1)}%` },
      ];
      exportReportExcel(
        `monthly-expense-categories-${fromDate}-to-${toDate}`,
        'Category Breakdown',
        cols,
        visibleRows,
        ['Total', `${visibleRows.length} groups`, visibleRows.reduce((s, r) => s + r.count, 0), '', visibleRows.reduce((s, r) => s + r.baseAmount, 0).toFixed(2), visibleRows.reduce((s, r) => s + r.taxAmount, 0).toFixed(2), visibleRows.reduce((s, r) => s + r.totalAmount, 0).toFixed(2), '100%']
      );
    } else {
      const cols: ExportColumn[] = [
        { label: 'Date', getValue: (r) => fmtDate(r.date) },
        { label: 'Voucher No', getValue: (r) => r.voucherNumber },
        { label: 'Category', getValue: (r) => r.category },
        { label: 'Vendor / Party', getValue: (r) => r.vendorName },
        { label: 'Mode', getValue: (r) => r.paymentMode },
        { label: 'Base (Rs.)', getValue: (r) => Number(r.baseAmount || 0).toFixed(2) },
        { label: 'Tax (Rs.)', getValue: (r) => Number(r.taxAmount || 0).toFixed(2) },
        { label: 'Total (Rs.)', getValue: (r) => Number(r.totalAmount || 0).toFixed(2) },
        { label: 'Notes', getValue: (r) => r.notes },
      ];
      exportReportExcel(
        `expense-vouchers-${fromDate}-to-${toDate}`,
        'Expense Vouchers',
        cols,
        visibleEntries,
        ['Total', `${visibleEntries.length} entries`, '', '', '', visibleEntries.reduce((s, r) => s + r.baseAmount, 0).toFixed(2), visibleEntries.reduce((s, r) => s + r.taxAmount, 0).toFixed(2), visibleEntries.reduce((s, r) => s + r.totalAmount, 0).toFixed(2), '']
      );
    }
  };

  const handlePDF = () => {
    const cols: ExportColumn[] =
      viewTab === 'monthly'
        ? [
            { label: 'Month', getValue: (r) => r.monthLabel },
            { label: 'Entries', getValue: (r) => r.count },
            { label: 'Top Category', getValue: (r) => r.topCategory },
            { label: 'Base', getValue: (r) => Number(r.baseAmount || 0).toFixed(2) },
            { label: 'Tax', getValue: (r) => Number(r.taxAmount || 0).toFixed(2) },
            { label: 'Total (Rs.)', getValue: (r) => Number(r.totalAmount || 0).toFixed(2) },
          ]
        : viewTab === 'category-month'
        ? [
            { label: 'Month', getValue: (r) => r.monthLabel },
            { label: 'Category', getValue: (r) => r.category },
            { label: 'Entries', getValue: (r) => r.count },
            { label: 'Total (Rs.)', getValue: (r) => Number(r.totalAmount || 0).toFixed(2) },
            { label: 'Month Share', getValue: (r) => `${Number(r.shareOfMonthPct || 0).toFixed(1)}%` },
          ]
        : [
            { label: 'Date', getValue: (r) => fmtDate(r.date) },
            { label: 'Voucher', getValue: (r) => r.voucherNumber },
            { label: 'Category', getValue: (r) => r.category },
            { label: 'Vendor', getValue: (r) => r.vendorName },
            { label: 'Total (Rs.)', getValue: (r) => Number(r.totalAmount || 0).toFixed(2) },
          ];

    exportReportPDF(
      `monthly-expense-report-${fromDate}-to-${toDate}`,
      'Monthly Expense-wise Report',
      `Period: ${fromDate} to ${toDate} | Total Spend: Rs. ${Number(summary.totalSpend || 0).toFixed(2)}`,
      cols,
      activeRowsForExport
    );
  };

  return (
    <DetailedReportShell
      title="Monthly Expense-wise Report"
      subtitle={`Month-over-month expense breakdown with category spectrum analytics (${fromDate} to ${toDate})`}
      badge="Expense Spectrum"
      loading={loading}
      onRefresh={loadData}
      onExportExcel={handleExcel}
      onExportPDF={handlePDF}
      summaryCards={[
        { label: 'Total Expenses', value: fmtINR(summary.totalSpend || 0), sub: `${summary.totalEntries || 0} entries`, tone: 'rose' },
        { label: 'Monthly Average', value: fmtINR(summary.monthlyAverage || 0), sub: `Across ${summary.activeMonths || 0} month(s)`, tone: 'indigo' },
        { label: 'Peak Expense Month', value: summary.peakMonthLabel || '-', sub: fmtINR(summary.peakMonthAmount || 0), tone: 'amber' },
        { label: 'Top Expense Head', value: summary.topCategory || '-', sub: fmtINR(summary.topCategoryAmount || 0), tone: 'slate' },
        { label: 'Total Input Tax', value: fmtINR(summary.totalTax || 0), sub: `Base: ${fmtINR(summary.totalBase || 0)}`, tone: 'emerald' },
      ]}
      filters={
        <div className="flex flex-wrap items-center gap-2.5 w-full">
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs">
            <span className="text-slate-400 font-semibold">From</span>
            <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="bg-transparent text-slate-700 font-medium focus:outline-none" />
            <span className="text-slate-300">-</span>
            <span className="text-slate-400 font-semibold">To</span>
            <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="bg-transparent text-slate-700 font-medium focus:outline-none" />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-indigo-300"
          >
            <option value="ALL">All Categories</option>
            {allCategories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <select
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-indigo-300"
          >
            <option value="ALL">All Payment Modes</option>
            {allPaymentModes.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>

          <select
            value={selectedMonthKey}
            onChange={(e) => setSelectedMonthKey(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-indigo-300"
          >
            <option value="ALL">All Months ({months.length})</option>
            {months.map((m) => (
              <option key={m.monthKey} value={m.monthKey}>{m.monthLabel}</option>
            ))}
          </select>

          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search category, vendor, notes..."
            className="flex-1 min-w-[180px] px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-300"
          />

          <button
            type="button"
            onClick={() => setShowGraph((v) => !v)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            {showGraph ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {showGraph ? 'Hide Graph' : 'Show Graph'}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Spectrum Visualization Section */}
        {showGraph && months.length > 0 && (
          <div className="print:hidden bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Monthly Expense Spectrum
                </h3>
                <p className="text-[11px] text-slate-400">
                  Category-wise monthly expenditure distribution & spectrum trend
                </p>
              </div>
              <div className="inline-flex bg-slate-100 rounded-lg p-0.5 border border-slate-200">
                <button
                  type="button"
                  onClick={() => setChartMode('spectrum-bar')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition ${
                    chartMode === 'spectrum-bar' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5 text-indigo-600" />
                  Spectrum Bar
                </button>
                <button
                  type="button"
                  onClick={() => setChartMode('spectrum-area')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition ${
                    chartMode === 'spectrum-area' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5 text-emerald-600" />
                  Spectrum Wave
                </button>
                <button
                  type="button"
                  onClick={() => setChartMode('total-trend')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition ${
                    chartMode === 'total-trend' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <TrendingUp className="w-3.5 h-3.5 text-rose-600" />
                  Monthly Totals
                </button>
              </div>
            </div>

            {/* Category Proportion Spectrum Strip */}
            {categoryTotals.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex h-3 w-full rounded-full overflow-hidden bg-slate-100 border border-slate-200">
                  {categoryTotals.map((ct, idx) => (
                    <div
                      key={ct.category}
                      title={`${ct.category}: ${fmtINR(ct.totalAmount)} (${ct.sharePct}%)`}
                      onClick={() => setCategoryFilter((prev) => (prev === ct.category ? 'ALL' : ct.category))}
                      className="h-full cursor-pointer transition-opacity hover:opacity-80"
                      style={{
                        width: `${Math.max(ct.sharePct, 1)}%`,
                        backgroundColor: SPECTRUM_COLORS[idx % SPECTRUM_COLORS.length],
                      }}
                    />
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600">
                  {categoryTotals.slice(0, 8).map((ct, idx) => (
                    <button
                      key={ct.category}
                      type="button"
                      onClick={() => setCategoryFilter((prev) => (prev === ct.category ? 'ALL' : ct.category))}
                      className={`inline-flex items-center gap-1.5 hover:text-slate-900 ${
                        categoryFilter === ct.category ? 'font-bold underline' : ''
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: SPECTRUM_COLORS[idx % SPECTRUM_COLORS.length] }}
                      />
                      <span>{ct.category}</span>
                      <span className="text-slate-400">({ct.sharePct}%)</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Main Recharts Spectrum Canvas */}
            <div style={{ width: '100%', height: 270 }}>
              <ResponsiveContainer width="100%" height="100%">
                {chartMode === 'spectrum-bar' ? (
                  <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={{ stroke: '#e2e8f0' }} tickLine={false} />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                      width={56}
                      tickFormatter={(v) => {
                        const n = Number(v || 0);
                        if (Math.abs(n) >= 100000) return `₹${(n / 100000).toFixed(1)}L`;
                        if (Math.abs(n) >= 1000) return `₹${(n / 1000).toFixed(0)}k`;
                        return `₹${n}`;
                      }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#ffffff',
                        borderColor: '#e2e8f0',
                        borderRadius: '10px',
                        fontSize: '12px',
                        boxShadow: '0 6px 18px rgba(15, 23, 42, 0.08)',
                      }}
                      formatter={(val: any, name: any) => [fmtINR(Number(val || 0)), String(name)]}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }} />
                    {categories.slice(0, 10).map((cat, idx) => (
                      <Bar
                        key={cat}
                        dataKey={cat}
                        stackId="expenseSpectrum"
                        fill={SPECTRUM_COLORS[idx % SPECTRUM_COLORS.length]}
                        radius={idx === categories.slice(0, 10).length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]}
                        maxBarSize={44}
                      />
                    ))}
                  </BarChart>
                ) : chartMode === 'spectrum-area' ? (
                  <AreaChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <defs>
                      {categories.slice(0, 8).map((cat, idx) => {
                        const c = SPECTRUM_COLORS[idx % SPECTRUM_COLORS.length];
                        return (
                          <linearGradient key={cat} id={`specGrad-${idx}`} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={c} stopOpacity={0.55} />
                            <stop offset="95%" stopColor={c} stopOpacity={0.05} />
                          </linearGradient>
                        );
                      })}
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={{ stroke: '#e2e8f0' }} tickLine={false} />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                      width={56}
                      tickFormatter={(v) => {
                        const n = Number(v || 0);
                        if (Math.abs(n) >= 100000) return `₹${(n / 100000).toFixed(1)}L`;
                        if (Math.abs(n) >= 1000) return `₹${(n / 1000).toFixed(0)}k`;
                        return `₹${n}`;
                      }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#ffffff',
                        borderColor: '#e2e8f0',
                        borderRadius: '10px',
                        fontSize: '12px',
                        boxShadow: '0 6px 18px rgba(15, 23, 42, 0.08)',
                      }}
                      formatter={(val: any, name: any) => [fmtINR(Number(val || 0)), String(name)]}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }} />
                    {categories.slice(0, 8).map((cat, idx) => (
                      <Area
                        key={cat}
                        type="monotone"
                        dataKey={cat}
                        stackId="waveSpectrum"
                        stroke={SPECTRUM_COLORS[idx % SPECTRUM_COLORS.length]}
                        strokeWidth={2}
                        fill={`url(#specGrad-${idx})`}
                      />
                    ))}
                  </AreaChart>
                ) : (
                  <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={{ stroke: '#e2e8f0' }} tickLine={false} />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                      width={56}
                      tickFormatter={(v) => {
                        const n = Number(v || 0);
                        if (Math.abs(n) >= 100000) return `₹${(n / 100000).toFixed(1)}L`;
                        if (Math.abs(n) >= 1000) return `₹${(n / 1000).toFixed(0)}k`;
                        return `₹${n}`;
                      }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#ffffff',
                        borderColor: '#e2e8f0',
                        borderRadius: '10px',
                        fontSize: '12px',
                        boxShadow: '0 6px 18px rgba(15, 23, 42, 0.08)',
                      }}
                      formatter={(val: any) => [fmtINR(Number(val || 0)), 'Total Spend']}
                    />
                    <Bar dataKey="totalAmount" name="Monthly Spend" radius={[5, 5, 0, 0]} maxBarSize={44}>
                      {chartData.map((_, i) => (
                        <Cell key={i} fill={SPECTRUM_COLORS[i % SPECTRUM_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                )}
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* View Switcher & Quick Links */}
        <div className="print:hidden flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex bg-white border border-slate-200 rounded-xl p-1 shadow-sm">
            {[
              { id: 'monthly', label: `Month-wise Summary (${visibleMonths.length})` },
              { id: 'category-month', label: `Month × Category (${visibleRows.length})` },
              { id: 'entries', label: `Expense Vouchers (${visibleEntries.length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setViewTab(t.id as ViewTab)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                  viewTab === t.id ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs">
            <Link href="/dashboard/reports/expenses/indirect" className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-indigo-600 font-semibold transition">
              Category Analysis
            </Link>
            <Link href="/dashboard/reports/expenses/search" className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-indigo-600 font-semibold transition">
              Search Expenses
            </Link>
            <Link href="/dashboard/expenses" className="px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-semibold transition">
              Manage Expenses
            </Link>
          </div>
        </div>

        {/* Tables */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          {viewTab === 'monthly' && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="text-left px-4 py-3">Month</th>
                    <th className="text-center px-4 py-3">Entries</th>
                    <th className="text-left px-4 py-3">Top Expense Category</th>
                    <th className="text-right px-4 py-3">Base Amount</th>
                    <th className="text-right px-4 py-3">Tax / GST</th>
                    <th className="text-right px-4 py-3">Total Expense</th>
                    <th className="text-right px-4 py-3">MoM Change</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleMonths.length === 0 ? (
                    <tr><td colSpan={7} className="px-4 py-12 text-center text-slate-400 text-xs">No expenses recorded in this period.</td></tr>
                  ) : (
                    visibleMonths.map((m) => (
                      <tr
                        key={m.monthKey}
                        onClick={() => { setSelectedMonthKey(m.monthKey); setViewTab('category-month'); }}
                        className="hover:bg-slate-50/80 cursor-pointer transition"
                        title="Click to inspect categories in this month"
                      >
                        <td className="px-4 py-3 font-semibold text-indigo-600 hover:underline">{m.monthLabel}</td>
                        <td className="px-4 py-3 text-center text-slate-600">{m.count}</td>
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-800">
                            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: colorMap.get(m.topCategory) || '#64748b' }} />
                            {m.topCategory} ({fmtINR(m.topCategoryAmount)})
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right text-slate-700">{fmtINR(m.baseAmount)}</td>
                        <td className="px-4 py-3 text-right text-slate-500">{fmtINR(m.taxAmount)}</td>
                        <td className="px-4 py-3 text-right font-bold text-slate-900">{fmtINR(m.totalAmount)}</td>
                        <td className={`px-4 py-3 text-right text-xs font-semibold ${m.growthPct > 0 ? 'text-rose-600' : m.growthPct < 0 ? 'text-emerald-600' : 'text-slate-400'}`}>
                          {m.growthPct !== 0 ? `${m.growthPct > 0 ? '+' : ''}${m.growthPct.toFixed(1)}%` : '-'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {visibleMonths.length > 0 && (
                  <tfoot className="border-t-2 border-slate-300 bg-slate-50 font-bold text-slate-900 text-xs">
                    <tr>
                      <td className="px-4 py-3 uppercase">Total ({visibleMonths.length} months)</td>
                      <td className="px-4 py-3 text-center">{visibleMonths.reduce((s, m) => s + m.count, 0)}</td>
                      <td className="px-4 py-3 text-slate-500">Top: {summary.topCategory || '-'}</td>
                      <td className="px-4 py-3 text-right">{fmtINR(visibleMonths.reduce((s, m) => s + m.baseAmount, 0))}</td>
                      <td className="px-4 py-3 text-right">{fmtINR(visibleMonths.reduce((s, m) => s + m.taxAmount, 0))}</td>
                      <td className="px-4 py-3 text-right text-rose-700">{fmtINR(visibleMonths.reduce((s, m) => s + m.totalAmount, 0))}</td>
                      <td className="px-4 py-3" />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          )}

          {viewTab === 'category-month' && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="text-left px-4 py-3">Month</th>
                    <th className="text-left px-4 py-3">Expense Category</th>
                    <th className="text-center px-4 py-3">Entries</th>
                    <th className="text-left px-4 py-3">Payment Modes</th>
                    <th className="text-right px-4 py-3">Base</th>
                    <th className="text-right px-4 py-3">Tax</th>
                    <th className="text-right px-4 py-3">Total Amount</th>
                    <th className="text-right px-4 py-3">% of Month</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleRows.length === 0 ? (
                    <tr><td colSpan={8} className="px-4 py-12 text-center text-slate-400 text-xs">No expense category breakdown matches your filter.</td></tr>
                  ) : (
                    visibleRows.map((r, i) => (
                      <tr key={i} className="hover:bg-slate-50/80 transition">
                        <td className="px-4 py-3 font-medium text-slate-700 whitespace-nowrap">{r.monthLabel}</td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => setCategoryFilter((prev) => (prev === r.category ? 'ALL' : r.category))}
                            className="inline-flex items-center gap-2 font-semibold text-indigo-600 hover:underline"
                          >
                            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: colorMap.get(r.category) || '#64748b' }} />
                            {r.category}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-center text-slate-600">{r.count}</td>
                        <td className="px-4 py-3 text-xs text-slate-500">{r.paymentModes || '-'}</td>
                        <td className="px-4 py-3 text-right text-slate-700">{fmtINR(r.baseAmount)}</td>
                        <td className="px-4 py-3 text-right text-slate-500">{fmtINR(r.taxAmount)}</td>
                        <td className="px-4 py-3 text-right font-bold text-slate-900">{fmtINR(r.totalAmount)}</td>
                        <td className="px-4 py-3 text-right text-xs font-semibold text-slate-600">{r.shareOfMonthPct.toFixed(1)}%</td>
                      </tr>
                    ))
                  )}
                </tbody>
                {visibleRows.length > 0 && (
                  <tfoot className="border-t-2 border-slate-300 bg-slate-50 font-bold text-slate-900 text-xs">
                    <tr>
                      <td colSpan={2} className="px-4 py-3 uppercase">Total ({visibleRows.length} groups)</td>
                      <td className="px-4 py-3 text-center">{visibleRows.reduce((s, r) => s + r.count, 0)}</td>
                      <td className="px-4 py-3" />
                      <td className="px-4 py-3 text-right">{fmtINR(visibleRows.reduce((s, r) => s + r.baseAmount, 0))}</td>
                      <td className="px-4 py-3 text-right">{fmtINR(visibleRows.reduce((s, r) => s + r.taxAmount, 0))}</td>
                      <td className="px-4 py-3 text-right text-rose-700">{fmtINR(visibleRows.reduce((s, r) => s + r.totalAmount, 0))}</td>
                      <td className="px-4 py-3" />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          )}

          {viewTab === 'entries' && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="text-left px-4 py-3">Date</th>
                    <th className="text-left px-4 py-3">Voucher</th>
                    <th className="text-left px-4 py-3">Category</th>
                    <th className="text-left px-4 py-3">Vendor / Party</th>
                    <th className="text-left px-4 py-3">Mode</th>
                    <th className="text-right px-4 py-3">Base</th>
                    <th className="text-right px-4 py-3">Tax</th>
                    <th className="text-right px-4 py-3">Total</th>
                    <th className="text-left px-4 py-3">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleEntries.length === 0 ? (
                    <tr><td colSpan={9} className="px-4 py-12 text-center text-slate-400 text-xs">No expense vouchers match your filter.</td></tr>
                  ) : (
                    visibleEntries.map((e) => (
                      <tr key={e._id} className="hover:bg-slate-50/80 transition">
                        <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">{fmtDate(e.date)}</td>
                        <td className="px-4 py-3 font-mono text-xs text-indigo-600 font-semibold">{e.voucherNumber}</td>
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: colorMap.get(e.category) || '#64748b' }} />
                            {e.category}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-700">{e.vendorName}</td>
                        <td className="px-4 py-3 text-xs text-slate-500">{e.paymentMode}</td>
                        <td className="px-4 py-3 text-right text-slate-700">{fmtINR(e.baseAmount)}</td>
                        <td className="px-4 py-3 text-right text-slate-500">{fmtINR(e.taxAmount)}</td>
                        <td className="px-4 py-3 text-right font-bold text-slate-900">{fmtINR(e.totalAmount)}</td>
                        <td className="px-4 py-3 text-xs text-slate-500 max-w-[200px] truncate" title={e.notes}>{e.notes}</td>
                      </tr>
                    ))
                  )}
                </tbody>
                {visibleEntries.length > 0 && (
                  <tfoot className="border-t-2 border-slate-300 bg-slate-50 font-bold text-slate-900 text-xs">
                    <tr>
                      <td colSpan={5} className="px-4 py-3 uppercase">Total ({visibleEntries.length} vouchers)</td>
                      <td className="px-4 py-3 text-right">{fmtINR(visibleEntries.reduce((s, r) => s + r.baseAmount, 0))}</td>
                      <td className="px-4 py-3 text-right">{fmtINR(visibleEntries.reduce((s, r) => s + r.taxAmount, 0))}</td>
                      <td className="px-4 py-3 text-right text-rose-700">{fmtINR(visibleEntries.reduce((s, r) => s + r.totalAmount, 0))}</td>
                      <td className="px-4 py-3" />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          )}
        </div>
      </div>
    </DetailedReportShell>
  );
}
