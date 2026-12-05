'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import DetailedReportShell from '../../../../../components/reports/DetailedReportShell';
import MinimalChartCard from '../../../../../components/reports/MinimalChartCard';
import { reportsApi } from '../../../../../lib/erp-api';
import {
  exportReportExcel,
  exportReportPDF,
  fmtINR,
  ExportColumn,
} from '../../../../../lib/report-export';
import {
  safeNum,
  formatDateForAPI,
  currentFYStart,
  getPresetRange,
} from '../../../../../lib/report-utils';
import { Search, Loader2, Tag } from 'lucide-react';
import toast from 'react-hot-toast';

type TabId = 'customer' | 'product' | 'category' | 'salesperson';

export default function DiscountImpactPage() {
  const [tab, setTab] = useState<TabId>('customer');
  const [fromDate, setFromDate] = useState(formatDateForAPI(currentFYStart()));
  const [toDate, setToDate] = useState(formatDateForAPI(new Date()));
  const [search, setSearch] = useState('');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await reportsApi.getDiscountImpact({ fromDate, toDate });
      setData((res as any).data?.data || (res as any).data || res || null);
    } catch {
      toast.error('Failed to load Discount Impact report');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const applyPreset = (preset: string) => {
    const r = getPresetRange(preset as any);
    setFromDate(r.from);
    setToDate(r.to);
  };

  const nameKey =
    tab === 'customer'
      ? 'customerName'
      : tab === 'product'
        ? 'productName'
        : tab === 'category'
          ? 'category'
          : 'salesperson';

  const rows = useMemo(() => {
    const raw: any[] =
      tab === 'customer'
        ? data?.byCustomer || []
        : tab === 'product'
          ? data?.byProduct || []
          : tab === 'category'
            ? data?.byCategory || []
            : data?.bySalesperson || [];
    const q = search.trim().toLowerCase();
    if (!q) return raw;
    return raw.filter((r) => String(r[nameKey] || '').toLowerCase().includes(q));
  }, [tab, data, search, nameKey]);

  const summary = data?.summary;

  const exportCols: ExportColumn[] = [
    {
      label:
        tab === 'customer'
          ? 'Customer'
          : tab === 'product'
            ? 'Product'
            : tab === 'category'
              ? 'Category'
              : 'Salesperson',
      getValue: (r) => r[nameKey] || '-',
    },
    { label: tab === 'product' ? 'Qty Sold' : 'Invoices', getValue: (r) => (tab === 'product' ? safeNum(r.qtySold) : r.invoiceCount || 0) },
    { label: 'Gross Sales (Rs)', getValue: (r) => Number(r.grossSales || 0).toFixed(2) },
    { label: 'Discount (Rs)', getValue: (r) => Number(r.discount || 0).toFixed(2) },
    { label: 'Discount %', getValue: (r) => `${safeNum(r.discountPct).toFixed(1)}%` },
    { label: 'Net Sales (Rs)', getValue: (r) => Number(r.netSales || 0).toFixed(2) },
  ];

  const handleExcel = () => {
    if (!rows.length) {
      toast.error('No discount records to export');
      return;
    }
    exportReportExcel(`Discount_Impact_${tab}`, 'Discount Impact', exportCols, rows);
  };

  const handlePDF = () => {
    if (!rows.length) {
      toast.error('No discount records to export');
      return;
    }
    exportReportPDF(
      `Discount_Impact_${tab}`,
      `Discount Impact Analysis (${tab})`,
      `Period: ${fromDate} to ${toDate} | Total Discount: ${fmtINR(summary?.totalDiscount || 0)}`,
      exportCols,
      rows
    );
  };

  return (
    <DetailedReportShell
      title="Discount Impact Analysis"
      subtitle="Compare gross sales, discount given, discount %, and net sales across customers, products, categories, and salespeople."
      badge="Management Analytics"
      onExportExcel={handleExcel}
      onExportPDF={handlePDF}
      onRefresh={fetchReport}
      loading={loading}
      filters={
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { k: 'customer', label: 'By Customer' },
                  { k: 'product', label: 'By Product' },
                  { k: 'category', label: 'By Category' },
                  { k: 'salesperson', label: 'By Salesperson' },
                ] as const
              ).map((t) => (
                <button
                  key={t.k}
                  type="button"
                  onClick={() => setTab(t.k)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                    tab === t.k
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                { label: 'Today', key: 'today' },
                { label: 'This Month', key: 'this_month' },
                { label: 'Last Month', key: 'last_month' },
                { label: 'This FY', key: 'this_fy' },
              ].map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => applyPreset(p.key)}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-indigo-50 text-[11px] font-semibold text-slate-700"
                >
                  {p.label}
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
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">To Date</label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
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
                  placeholder="Search discount breakdown..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>
          </div>
        </div>
      }
      summaryCards={
        summary && (
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Gross Sales</p>
              <p className="text-lg font-bold text-slate-900 mt-1">{fmtINR(summary.grossSales)}</p>
            </div>
            <div className="bg-white border border-rose-200 rounded-xl p-3.5 shadow-sm bg-rose-50/20">
              <p className="text-[11px] font-semibold uppercase text-rose-700">Total Discount</p>
              <p className="text-lg font-bold text-rose-700 mt-1">{fmtINR(summary.totalDiscount)}</p>
            </div>
            <div className="bg-white border border-emerald-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-emerald-700">Net Sales</p>
              <p className="text-lg font-bold text-emerald-700 mt-1">{fmtINR(summary.netSales)}</p>
            </div>
            <div className="bg-white border border-amber-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-amber-700">Discount %</p>
              <p className="text-lg font-bold text-amber-800 mt-1">
                {safeNum(summary.discountPct).toFixed(1)}%
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Invoices</p>
              <p className="text-lg font-bold text-slate-900 mt-1">{safeNum(summary.invoiceCount)}</p>
            </div>
          </div>
        )
      }
    >
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl py-16 flex justify-center">
          <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
        </div>
      ) : (
        <div className="space-y-4">
          {rows.length > 0 && (
            <MinimalChartCard
              title="Top 10 Discount Impact"
              data={rows.slice(0, 10).map((r) => ({
                ...r,
                __label: String(r[nameKey] || '-').slice(0, 16),
              }))}
              xKey="__label"
              series={[
                { key: 'discount', label: 'Discount', color: '#ef4444' },
                { key: 'netSales', label: 'Net Sales', color: '#10b981' },
              ]}
            />
          )}

          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
            {rows.length === 0 ? (
              <div className="p-14 text-center">
                <Tag className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                <p className="text-sm font-semibold text-slate-700">No discount impact data</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                      {exportCols.map((c, idx) => (
                        <th
                          key={c.label}
                          className={`px-3 py-2.5 border-r last:border-r-0 border-slate-200 ${
                            idx > 0 ? 'text-right' : ''
                          }`}
                        >
                          {c.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {rows.map((r, i) => (
                      <tr key={i} className="hover:bg-slate-50/80">
                        <td className="px-3 py-2 border-r border-slate-200 font-semibold text-slate-900">
                          {r[nameKey] || '-'}
                        </td>
                        <td className="px-3 py-2 border-r border-slate-200 text-right">
                          {tab === 'product' ? safeNum(r.qtySold) : r.invoiceCount || 0}
                        </td>
                        <td className="px-3 py-2 border-r border-slate-200 text-right">
                          {fmtINR(r.grossSales)}
                        </td>
                        <td className="px-3 py-2 border-r border-slate-200 text-right font-bold text-rose-600">
                          {fmtINR(r.discount)}
                        </td>
                        <td className="px-3 py-2 border-r border-slate-200 text-right font-semibold text-amber-700">
                          {safeNum(r.discountPct).toFixed(1)}%
                        </td>
                        <td className="px-3 py-2 text-right font-bold text-emerald-700">
                          {fmtINR(r.netSales)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
                      <td className="px-3 py-2.5 border-r border-slate-200">Total ({rows.length})</td>
                      <td className="px-3 py-2.5 text-right border-r border-slate-200">
                        {rows.reduce((s, r) => s + safeNum(tab === 'product' ? r.qtySold : r.invoiceCount), 0)}
                      </td>
                      <td className="px-3 py-2.5 text-right border-r border-slate-200">
                        {fmtINR(rows.reduce((s, r) => s + safeNum(r.grossSales), 0))}
                      </td>
                      <td className="px-3 py-2.5 text-right border-r border-slate-200 text-rose-700">
                        {fmtINR(rows.reduce((s, r) => s + safeNum(r.discount), 0))}
                      </td>
                      <td className="px-3 py-2.5 text-right border-r border-slate-200">
                        {safeNum(summary?.discountPct).toFixed(1)}%
                      </td>
                      <td className="px-3 py-2.5 text-right text-emerald-700">
                        {fmtINR(rows.reduce((s, r) => s + safeNum(r.netSales), 0))}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </DetailedReportShell>
  );
}
