'use client';

import { useState, useEffect, useCallback } from 'react';
import DetailedReportShell from '../../../../../components/reports/DetailedReportShell';
import { reportsApi } from '../../../../../lib/erp-api';
import {
  exportReportExcel,
  exportReportPDF,
  fmtINR,
  fmtDate,
  ExportColumn,
} from '../../../../../lib/report-export';
import { Search, Loader2, Package } from 'lucide-react';
import toast from 'react-hot-toast';

export default function ProductPerformancePage() {
  const [tab, setTab] = useState<'top' | 'bottom' | 'abc'>('top');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');

  const [topProducts, setTopProducts] = useState<any[]>([]);
  const [bottomProducts, setBottomProducts] = useState<any[]>([]);
  const [abcProducts, setAbcProducts] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await reportsApi.getProductPerformance({
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        search: search.trim() || undefined,
      });
      const payload = res.data?.data || {};
      setTopProducts(payload.topProducts || []);
      setBottomProducts(payload.bottomProducts || []);
      setAbcProducts(payload.abcProducts || []);
      setSummary(payload.summary || null);
    } catch {
      toast.error('Failed to load Product Performance report');
      setTopProducts([]);
      setBottomProducts([]);
      setAbcProducts([]);
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, search]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const activeRows =
    tab === 'top' ? topProducts : tab === 'bottom' ? bottomProducts : abcProducts;

  const exportCols: ExportColumn[] =
    tab === 'abc'
      ? [
          { label: 'Item Code', getValue: (r) => r.itemCode || '-' },
          { label: 'Product Name', getValue: (r) => r.itemName || '-' },
          { label: 'Category', getValue: (r) => r.category || '-' },
          { label: 'ABC Class', getValue: (r) => `Class ${r.abcClass}` },
          { label: 'Qty Sold', getValue: (r) => `${r.quantitySold} ${r.unit || ''}`.trim() },
          { label: 'Revenue (Rs)', getValue: (r) => Number(r.revenue || 0).toFixed(2) },
          { label: 'Contribution %', getValue: (r) => `${Number(r.contributionPct || 0).toFixed(1)}%` },
          { label: 'Cumulative %', getValue: (r) => `${Number(r.cumulativePct || 0).toFixed(1)}%` },
        ]
      : [
          { label: 'Item Code', getValue: (r) => r.itemCode || '-' },
          { label: 'Product Name', getValue: (r) => r.itemName || '-' },
          { label: 'Category', getValue: (r) => r.category || '-' },
          { label: 'Qty Sold', getValue: (r) => `${r.quantitySold} ${r.unit || ''}`.trim() },
          { label: 'Current Stock', getValue: (r) => `${r.currentStock ?? 0} ${r.unit || ''}`.trim() },
          { label: 'Revenue (Rs)', getValue: (r) => Number(r.revenue || 0).toFixed(2) },
          { label: 'Gross Profit (Rs)', getValue: (r) => Number(r.profit || 0).toFixed(2) },
          { label: 'Margin %', getValue: (r) => `${Number(r.marginPct || 0).toFixed(1)}%` },
          { label: 'Last Sold', getValue: (r) => fmtDate(r.lastSoldDate) },
        ];

  const handleExcel = () => {
    if (!activeRows.length) {
      toast.error('No records to export');
      return;
    }
    exportReportExcel(`Product_Performance_${tab}`, `Product ${tab}`, exportCols, activeRows);
  };

  const handlePDF = () => {
    if (!activeRows.length) {
      toast.error('No records to export');
      return;
    }
    const label =
      tab === 'top' ? 'Top Selling Products' : tab === 'bottom' ? 'Slow / Bottom Movers' : 'ABC Classification';
    exportReportPDF(
      `Product_Performance_${tab}`,
      `Product Performance — ${label}`,
      `${fromDate || toDate ? `Period: ${fromDate || 'Start'} to ${toDate || 'Today'}` : 'All Dates'} | Total Revenue: ${fmtINR(summary?.totalRevenue || 0)}`,
      exportCols,
      activeRows
    );
  };

  return (
    <DetailedReportShell
      title="Product Performance"
      subtitle="Top selling products, slowest movers, and ABC revenue classification with live stock and margin %."
      badge="Management Analytics"
      onExportExcel={handleExcel}
      onExportPDF={handlePDF}
      onRefresh={fetchReport}
      loading={loading}
      filters={
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5 pb-2 border-b border-slate-100">
            {(
              [
                { k: 'top', label: `Top Selling (${topProducts.length})` },
                { k: 'bottom', label: `Bottom / Slow Movers (${bottomProducts.length})` },
                { k: 'abc', label: `ABC Analysis (${abcProducts.length})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.k}
                type="button"
                onClick={() => setTab(opt.k)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border transition ${
                  tab === opt.k
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-3">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">From Date</label>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-purple-500"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">To Date</label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-purple-500"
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
                  placeholder="Search product name, SKU/code, category..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-purple-500"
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
              <p className="text-[11px] font-semibold uppercase text-slate-500">
                Active / Sold Products
              </p>
              <p className="text-xl font-bold text-slate-900 mt-1">
                {summary.soldProductsCount || 0}{' '}
                <span className="text-xs font-normal text-slate-500">
                  / {summary.totalActiveProducts || 0}
                </span>
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Total Qty Sold</p>
              <p className="text-xl font-bold text-indigo-700 mt-1">
                {parseFloat(Number(summary.totalQtySold || 0).toFixed(3))}
              </p>
            </div>
            <div className="bg-white border border-emerald-200 rounded-xl p-3.5 shadow-sm bg-emerald-50/20">
              <p className="text-[11px] font-semibold uppercase text-emerald-700">Total Revenue</p>
              <p className="text-xl font-bold text-emerald-700 mt-1">
                {fmtINR(summary.totalRevenue || 0)}
              </p>
            </div>
            <div className="bg-white border border-purple-200 rounded-xl p-3.5 shadow-sm bg-purple-50/20">
              <p className="text-[11px] font-semibold uppercase text-purple-700">
                ABC Mix / Avg Margin
              </p>
              <p className="text-sm font-bold text-purple-900 mt-1.5">
                A: {summary.aCount || 0} · B: {summary.bCount || 0} · C: {summary.cCount || 0}{' '}
                <span className="text-slate-500 font-semibold">
                  ({Number(summary.avgMarginPct || 0).toFixed(1)}%)
                </span>
              </p>
            </div>
          </div>
        )
      }
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-7 h-7 animate-spin text-purple-600" />
          </div>
        ) : activeRows.length === 0 ? (
          <div className="p-14 text-center">
            <Package className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-700">No product performance data</p>
            <p className="text-xs text-slate-500 mt-1">
              Record sales or adjust your date/search filters.
            </p>
          </div>
        ) : tab === 'abc' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                  <th className="px-3 py-2.5 border-r border-slate-200 w-10 text-center">#</th>
                  <th className="px-3 py-2.5 border-r border-slate-200">Product Name</th>
                  <th className="px-3 py-2.5 border-r border-slate-200">Category</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-center">ABC Class</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-right">Qty Sold</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-right">Revenue</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-right">Share %</th>
                  <th className="px-3 py-2.5 text-right">Cumulative %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {abcProducts.map((r, i) => (
                  <tr key={`${r.itemName}-${i}`} className="hover:bg-slate-50/80">
                    <td className="px-3 py-2 border-r border-slate-200 text-center text-slate-500">
                      {i + 1}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 font-semibold text-slate-900">
                      {r.itemName}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-slate-600">
                      {r.category}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-center">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          r.abcClass === 'A'
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                            : r.abcClass === 'B'
                              ? 'bg-amber-100 text-amber-800 border border-amber-200'
                              : 'bg-slate-100 text-slate-700 border border-slate-200'
                        }`}
                      >
                        Class {r.abcClass}
                      </span>
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-right">
                      {parseFloat(Number(r.quantitySold || 0).toFixed(3))} {r.unit}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-right font-bold text-slate-900">
                      {fmtINR(r.revenue)}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-right font-semibold text-indigo-700">
                      {Number(r.contributionPct || 0).toFixed(1)}%
                    </td>
                    <td className="px-3 py-2 text-right text-slate-600">
                      {Number(r.cumulativePct || 0).toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                  <th className="px-3 py-2.5 border-r border-slate-200 w-10 text-center">#</th>
                  <th className="px-3 py-2.5 border-r border-slate-200">Product Name</th>
                  <th className="px-3 py-2.5 border-r border-slate-200">Category</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-right">Qty Sold</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-right">Current Stock</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-right">Revenue</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-right">Profit</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-right">Margin %</th>
                  <th className="px-3 py-2.5 text-center">Last Sold</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {activeRows.map((r, i) => (
                  <tr key={`${r.itemName}-${i}`} className="hover:bg-slate-50/80">
                    <td className="px-3 py-2 border-r border-slate-200 text-center text-slate-500">
                      {i + 1}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 font-semibold text-slate-900">
                      {r.itemName}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-slate-600">
                      {r.category}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-right font-medium">
                      {parseFloat(Number(r.quantitySold || 0).toFixed(3))} {r.unit}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-right text-slate-700">
                      {parseFloat(Number(r.currentStock || 0).toFixed(3))} {r.unit}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-right font-bold text-slate-900">
                      {fmtINR(r.revenue)}
                    </td>
                    <td
                      className={`px-3 py-2 border-r border-slate-200 text-right font-bold ${
                        (r.profit || 0) < 0 ? 'text-rose-600' : 'text-emerald-700'
                      }`}
                    >
                      {fmtINR(r.profit)}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-right font-semibold">
                      {Number(r.marginPct || 0).toFixed(1)}%
                    </td>
                    <td className="px-3 py-2 text-center text-slate-600 whitespace-nowrap">
                      {fmtDate(r.lastSoldDate)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
                  <td colSpan={3} className="px-3 py-2.5 text-right border-r border-slate-200">
                    Total ({activeRows.length} products)
                  </td>
                  <td className="px-3 py-2.5 text-right border-r border-slate-200">
                    {parseFloat(activeRows.reduce((s, r) => s + Number(r.quantitySold || 0), 0).toFixed(3))}
                  </td>
                  <td className="px-3 py-2.5 border-r border-slate-200" />
                  <td className="px-3 py-2.5 text-right border-r border-slate-200">
                    {fmtINR(activeRows.reduce((s, r) => s + Number(r.revenue || 0), 0))}
                  </td>
                  <td className="px-3 py-2.5 text-right border-r border-slate-200 text-emerald-700">
                    {fmtINR(activeRows.reduce((s, r) => s + Number(r.profit || 0), 0))}
                  </td>
                  <td colSpan={2} className="px-3 py-2.5" />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </DetailedReportShell>
  );
}
