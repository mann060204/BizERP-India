'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import DetailedReportShell from '../../../../../components/reports/DetailedReportShell';
import MinimalChartCard from '../../../../../components/reports/MinimalChartCard';
import { reportsApi } from '../../../../../lib/erp-api';
import {
  exportReportExcel,
  exportReportPDF,
  fmtINR,
  fmtDate,
  ExportColumn,
} from '../../../../../lib/report-export';
import { Search, Loader2, PieChart } from 'lucide-react';
import toast from 'react-hot-toast';

type Dimension = 'item' | 'customer' | 'category' | 'brand' | 'invoice';

const DIMENSIONS: { id: Dimension; label: string; colLabel: string }[] = [
  { id: 'item', label: 'By Product', colLabel: 'Product Name' },
  { id: 'customer', label: 'By Customer', colLabel: 'Customer Name' },
  { id: 'category', label: 'By Category', colLabel: 'Category' },
  { id: 'brand', label: 'By Brand', colLabel: 'Brand' },
  { id: 'invoice', label: 'By Invoice', colLabel: 'Invoice No.' },
];

export default function MarginAnalysisPage() {
  const [dimension, setDimension] = useState<Dimension>('item');
  const [sortBy, setSortBy] = useState<'profit' | 'margin' | 'revenue'>('profit');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');

  const [rows, setRows] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await reportsApi.getMarginAnalysis({
        dimension,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        search: search.trim() || undefined,
      });
      const payload = res.data?.data || {};
      setRows(payload.data || []);
      setSummary(payload.summary || null);
    } catch {
      toast.error('Failed to load Margin Analysis');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [dimension, fromDate, toDate, search]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const sortedRows = useMemo(() => {
    return [...rows].sort((a, b) => {
      if (sortBy === 'margin') return (b.marginPct || 0) - (a.marginPct || 0);
      if (sortBy === 'revenue') return (b.revenue || 0) - (a.revenue || 0);
      return (b.profit || 0) - (a.profit || 0);
    });
  }, [rows, sortBy]);

  const dimMeta = DIMENSIONS.find((d) => d.id === dimension) || DIMENSIONS[0];

  const exportCols: ExportColumn[] = [
    { label: dimMeta.colLabel, getValue: (r) => r.name || '-' },
    { label: dimension === 'invoice' ? 'Customer' : 'Details', getValue: (r) => r.secondaryLabel || (r.date ? fmtDate(r.date) : '-') },
    { label: 'Qty Sold', getValue: (r) => r.qtySold ?? 0 },
    { label: 'Revenue (Rs)', getValue: (r) => Number(r.revenue || 0).toFixed(2) },
    { label: 'Cost (Rs)', getValue: (r) => Number(r.cost || 0).toFixed(2) },
    { label: 'Gross Profit (Rs)', getValue: (r) => Number(r.profit || 0).toFixed(2) },
    { label: 'Margin %', getValue: (r) => `${Number(r.marginPct || 0).toFixed(1)}%` },
  ];

  const handleExcel = () => {
    if (!sortedRows.length) {
      toast.error('No records to export');
      return;
    }
    exportReportExcel(`Margin_Analysis_${dimension}`, 'Margin Analysis', exportCols, sortedRows, [
      'TOTAL',
      '',
      sortedRows.reduce((s, r) => s + Number(r.qtySold || 0), 0),
      Number(summary?.totalRevenue || 0).toFixed(2),
      Number(summary?.totalCost || 0).toFixed(2),
      Number(summary?.totalProfit || 0).toFixed(2),
      `${Number(summary?.overallMarginPct || 0).toFixed(1)}%`,
    ]);
  };

  const handlePDF = () => {
    if (!sortedRows.length) {
      toast.error('No records to export');
      return;
    }
    exportReportPDF(
      `Margin_Analysis_${dimension}`,
      `Margin Analysis — ${dimMeta.label}`,
      `${fromDate || toDate ? `Period: ${fromDate || 'Start'} to ${toDate || 'Today'}` : 'All Dates'} | Overall Margin: ${Number(summary?.overallMarginPct || 0).toFixed(1)}%`,
      exportCols,
      sortedRows,
      [
        'TOTAL',
        '',
        '',
        fmtINR(summary?.totalRevenue || 0),
        fmtINR(summary?.totalCost || 0),
        fmtINR(summary?.totalProfit || 0),
        `${Number(summary?.overallMarginPct || 0).toFixed(1)}%`,
      ]
    );
  };

  return (
    <DetailedReportShell
      title="Margin Analysis"
      subtitle="Profit margins by product, customer, category, brand, and invoice using live purchase, batch, and BOM cost."
      badge="Management Analytics"
      onExportExcel={handleExcel}
      onExportPDF={handlePDF}
      onRefresh={fetchReport}
      loading={loading}
      filters={
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <div className="flex flex-wrap gap-1.5">
              {DIMENSIONS.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setDimension(d.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                    dimension === d.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-500">Sort by:</span>
              {(
                [
                  { k: 'profit', label: 'Gross Profit' },
                  { k: 'margin', label: 'Margin %' },
                  { k: 'revenue', label: 'Revenue' },
                ] as const
              ).map((s) => (
                <button
                  key={s.k}
                  type="button"
                  onClick={() => setSortBy(s.k)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                    sortBy === s.k
                      ? 'bg-sky-600 text-white border-sky-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-3">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">From Date</label>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-sky-500"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">To Date</label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-sky-500"
              />
            </div>

            <div className="md:col-span-6">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Search</label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={`Search ${dimMeta.colLabel.toLowerCase()}...`}
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>
          </div>
        </div>
      }
      summaryCards={
        summary && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Total Revenue</p>
              <p className="text-xl font-bold text-slate-900 mt-1">
                {fmtINR(summary.totalRevenue || 0)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">
                Total Purchase / BOM Cost
              </p>
              <p className="text-xl font-bold text-slate-800 mt-1">
                {fmtINR(summary.totalCost || 0)}
              </p>
            </div>
            <div className="bg-white border border-emerald-200 rounded-xl p-3.5 shadow-sm bg-emerald-50/20">
              <p className="text-[11px] font-semibold uppercase text-emerald-700">
                Total Gross Profit
              </p>
              <p
                className={`text-xl font-bold mt-1 ${
                  (summary.totalProfit || 0) < 0 ? 'text-rose-600' : 'text-emerald-700'
                }`}
              >
                {fmtINR(summary.totalProfit || 0)}
              </p>
            </div>
            <div className="bg-white border border-sky-200 rounded-xl p-3.5 shadow-sm bg-sky-50/20">
              <p className="text-[11px] font-semibold uppercase text-sky-700">Overall Margin %</p>
              <p
                className={`text-xl font-bold mt-1 ${
                  (summary.overallMarginPct || 0) < 0 ? 'text-rose-600' : 'text-sky-800'
                }`}
              >
                {Number(summary.overallMarginPct || 0).toFixed(1)}%
              </p>
            </div>
          </div>
        )
      }
    >
      <div className="space-y-4">
        {!loading && sortedRows.length >= 2 && (
          <MinimalChartCard
            title={`Top ${Math.min(10, sortedRows.length)} Revenue vs Profit (${dimMeta.label})`}
            data={sortedRows.slice(0, 10).map((r) => ({
              ...r,
              __x: String(r.name || '-').slice(0, 16),
            }))}
            xKey="__x"
            series={[
              { key: 'revenue', label: 'Revenue', color: '#4f46e5' },
              { key: 'profit', label: 'Gross Profit', color: '#10b981' },
            ]}
          />
        )}

      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-7 h-7 animate-spin text-sky-600" />
          </div>
        ) : sortedRows.length === 0 ? (
          <div className="p-14 text-center">
            <PieChart className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-700">No margin records found</p>
            <p className="text-xs text-slate-500 mt-1">
              Record sales invoices or adjust the selected date filter.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                  <th className="px-3 py-2.5 border-r border-slate-200 w-10 text-center">#</th>
                  <th className="px-3 py-2.5 border-r border-slate-200">{dimMeta.colLabel}</th>
                  <th className="px-3 py-2.5 border-r border-slate-200">
                    {dimension === 'invoice' ? 'Customer / Date' : 'Details'}
                  </th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-right">Qty Sold</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-right">Revenue</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-right">Cost</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-right">Gross Profit</th>
                  <th className="px-3 py-2.5 text-right">Margin %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {sortedRows.map((r, i) => {
                  const isLoss = (r.profit || 0) < 0;
                  return (
                    <tr key={`${r.name}-${i}`} className="hover:bg-slate-50/80">
                      <td className="px-3 py-2 border-r border-slate-200 text-center text-slate-500 font-semibold">
                        {i + 1}
                      </td>
                      <td className="px-3 py-2 border-r border-slate-200 font-semibold text-slate-900">
                        {dimension === 'customer' && r.customerId ? (
                          <Link
                            href={`/dashboard/reports/customers/customer-360?customerId=${r.customerId}`}
                            className="text-blue-700 hover:underline"
                          >
                            {r.name}
                          </Link>
                        ) : dimension === 'invoice' && r.invoiceId ? (
                          <Link
                            href={`/dashboard/sales/${r.invoiceId}/edit`}
                            className="text-indigo-700 hover:underline"
                          >
                            {r.name}
                          </Link>
                        ) : (
                          r.name
                        )}
                      </td>
                      <td className="px-3 py-2 border-r border-slate-200 text-slate-600">
                        {r.secondaryLabel || '-'}
                        {dimension === 'invoice' && r.date ? (
                          <span className="ml-2 text-[10px] text-slate-400">({fmtDate(r.date)})</span>
                        ) : null}
                      </td>
                      <td className="px-3 py-2 border-r border-slate-200 text-right text-slate-700">
                        {parseFloat(Number(r.qtySold || 0).toFixed(3))}
                      </td>
                      <td className="px-3 py-2 border-r border-slate-200 text-right font-medium text-slate-900">
                        {fmtINR(r.revenue)}
                      </td>
                      <td className="px-3 py-2 border-r border-slate-200 text-right text-slate-700">
                        {fmtINR(r.cost)}
                      </td>
                      <td
                        className={`px-3 py-2 border-r border-slate-200 text-right font-bold ${
                          isLoss ? 'text-rose-600' : 'text-emerald-700'
                        }`}
                      >
                        {fmtINR(r.profit)}
                      </td>
                      <td className="px-3 py-2 text-right font-bold">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] ${
                            (r.marginPct || 0) >= 20
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : (r.marginPct || 0) >= 0
                                ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                : 'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}
                        >
                          {Number(r.marginPct || 0).toFixed(1)}%
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
                  <td colSpan={3} className="px-3 py-2.5 text-right border-r border-slate-200">
                    Total ({sortedRows.length} records)
                  </td>
                  <td className="px-3 py-2.5 text-right border-r border-slate-200">
                    {parseFloat(sortedRows.reduce((s, r) => s + Number(r.qtySold || 0), 0).toFixed(3))}
                  </td>
                  <td className="px-3 py-2.5 text-right border-r border-slate-200">
                    {fmtINR(summary?.totalRevenue || 0)}
                  </td>
                  <td className="px-3 py-2.5 text-right border-r border-slate-200">
                    {fmtINR(summary?.totalCost || 0)}
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right border-r border-slate-200 ${
                      (summary?.totalProfit || 0) < 0 ? 'text-rose-600' : 'text-emerald-700'
                    }`}
                  >
                    {fmtINR(summary?.totalProfit || 0)}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    {Number(summary?.overallMarginPct || 0).toFixed(1)}%
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
      </div>
    </DetailedReportShell>
  );
}
