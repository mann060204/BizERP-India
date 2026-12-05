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
import { extractArray } from '../../../../../lib/report-utils';
import { Search, Loader2, Layers } from 'lucide-react';
import toast from 'react-hot-toast';

export default function CategoryPerformancePage() {
  const [tab, setTab] = useState<'sales' | 'pnl' | 'margin'>('sales');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [catSales, setCatSales] = useState<any[]>([]);
  const [catPnl, setCatPnl] = useState<any[]>([]);
  const [catMargin, setCatMargin] = useState<any[]>([]);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const [salesRes, pnlRes, marginRes] = await Promise.allSettled([
        reportsApi.getCategoryWiseSales(),
        reportsApi.getCategoryWiseProfitAndLoss(),
        reportsApi.getCategoryWiseMargin(),
      ]);

      const normalizeCat = (arr: any[]) =>
        arr.map((r: any) => {
          const cat = r.category || r._id || r.name || 'General';
          const sales = Number(r.totalSales ?? r.revenue ?? r.totalRevenue ?? 0);
          const qty = Number(r.totalQty ?? r.quantitySold ?? r.quantity ?? 0);
          const gp = Number(r.grossProfit ?? r.profit ?? sales - (r.cost || 0));
          const margin = Number(r.marginPct ?? (sales > 0 ? (gp / sales) * 100 : 0));
          return {
            ...r,
            category: cat,
            totalSales: sales,
            totalQty: qty,
            grossProfit: gp,
            marginPct: margin,
          };
        });

      setCatSales(normalizeCat(salesRes.status === 'fulfilled' ? extractArray(salesRes.value) : []));
      setCatPnl(normalizeCat(pnlRes.status === 'fulfilled' ? extractArray(pnlRes.value) : []));
      setCatMargin(normalizeCat(marginRes.status === 'fulfilled' ? extractArray(marginRes.value) : []));
    } catch {
      toast.error('Failed to load Category Performance report');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const activeRows = useMemo(() => {
    const base = tab === 'sales' ? catSales : tab === 'pnl' ? catPnl : catMargin;
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter((r) => `${r.category}`.toLowerCase().includes(q));
  }, [tab, catSales, catPnl, catMargin, search]);

  const exportCols: ExportColumn[] = [
    { label: 'Category', getValue: (r) => r.category || 'General' },
    { label: 'Qty Sold', getValue: (r) => r.totalQty || 0 },
    { label: 'Revenue (Rs)', getValue: (r) => Number(r.totalSales || 0).toFixed(2) },
    { label: 'Gross Profit (Rs)', getValue: (r) => Number(r.grossProfit || 0).toFixed(2) },
    { label: 'Margin %', getValue: (r) => `${Number(r.marginPct || 0).toFixed(1)}%` },
  ];

  const handleExcel = () => {
    if (!activeRows.length) {
      toast.error('No category records to export');
      return;
    }
    exportReportExcel(`Category_Performance_${tab}`, 'Category Performance', exportCols, activeRows);
  };

  const handlePDF = () => {
    if (!activeRows.length) {
      toast.error('No category records to export');
      return;
    }
    exportReportPDF(
      `Category_Performance_${tab}`,
      `Category Performance — ${tab.toUpperCase()}`,
      `${activeRows.length} categories analyzed`,
      exportCols,
      activeRows
    );
  };

  return (
    <DetailedReportShell
      title="Category Performance"
      subtitle="Sales revenue, P&L contribution, and profit margins grouped by product category."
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
                { k: 'sales', label: `Category Sales (${catSales.length})` },
                { k: 'pnl', label: `Category P&L (${catPnl.length})` },
                { k: 'margin', label: `Category Margin (${catMargin.length})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.k}
                type="button"
                onClick={() => setTab(opt.k)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                  tab === opt.k
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search category..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>
      }
      summaryCards={
        activeRows.length > 0 && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Categories</p>
              <p className="text-xl font-bold text-slate-900 mt-1">{activeRows.length}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Total Qty Sold</p>
              <p className="text-xl font-bold text-indigo-700 mt-1">
                {parseFloat(activeRows.reduce((s, r) => s + Number(r.totalQty || 0), 0).toFixed(3))}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Total Sales</p>
              <p className="text-xl font-bold text-slate-900 mt-1">
                {fmtINR(activeRows.reduce((s, r) => s + Number(r.totalSales || 0), 0))}
              </p>
            </div>
            <div className="bg-white border border-emerald-200 rounded-xl p-3.5 shadow-sm bg-emerald-50/20">
              <p className="text-[11px] font-semibold uppercase text-emerald-700">Total Profit</p>
              <p className="text-xl font-bold text-emerald-700 mt-1">
                {fmtINR(activeRows.reduce((s, r) => s + Number(r.grossProfit || 0), 0))}
              </p>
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
          {activeRows.length > 0 && (
            <MinimalChartCard
              title="Top Categories — Revenue vs Profit"
              data={activeRows.slice(0, 10).map((r) => ({
                ...r,
                __label: String(r.category || 'General').slice(0, 16),
              }))}
              xKey="__label"
              series={[
                { key: 'totalSales', label: 'Revenue', color: '#4f46e5' },
                { key: 'grossProfit', label: 'Gross Profit', color: '#10b981' },
              ]}
            />
          )}

          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
            {activeRows.length === 0 ? (
              <div className="p-14 text-center">
                <Layers className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                <p className="text-sm font-semibold text-slate-700">No category data available</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                      <th className="px-3 py-2.5 border-r border-slate-200">Category</th>
                      <th className="px-3 py-2.5 border-r border-slate-200 text-right">Qty Sold</th>
                      <th className="px-3 py-2.5 border-r border-slate-200 text-right">Revenue</th>
                      <th className="px-3 py-2.5 border-r border-slate-200 text-right">
                        Gross Profit
                      </th>
                      <th className="px-3 py-2.5 text-right">Margin %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {activeRows.map((r, i) => (
                      <tr key={i} className="hover:bg-slate-50/80">
                        <td className="px-3 py-2 border-r border-slate-200 font-semibold text-slate-900">
                          {r.category}
                        </td>
                        <td className="px-3 py-2 border-r border-slate-200 text-right">
                          {parseFloat(Number(r.totalQty || 0).toFixed(3))}
                        </td>
                        <td className="px-3 py-2 border-r border-slate-200 text-right font-medium text-slate-900">
                          {fmtINR(r.totalSales)}
                        </td>
                        <td
                          className={`px-3 py-2 border-r border-slate-200 text-right font-bold ${
                            (r.grossProfit || 0) < 0 ? 'text-rose-600' : 'text-emerald-700'
                          }`}
                        >
                          {fmtINR(r.grossProfit)}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold">
                          {Number(r.marginPct || 0).toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
                      <td className="px-3 py-2.5 border-r border-slate-200">
                        Total ({activeRows.length})
                      </td>
                      <td className="px-3 py-2.5 text-right border-r border-slate-200">
                        {parseFloat(activeRows.reduce((s, r) => s + Number(r.totalQty || 0), 0).toFixed(3))}
                      </td>
                      <td className="px-3 py-2.5 text-right border-r border-slate-200">
                        {fmtINR(activeRows.reduce((s, r) => s + Number(r.totalSales || 0), 0))}
                      </td>
                      <td className="px-3 py-2.5 text-right border-r border-slate-200 text-emerald-700">
                        {fmtINR(activeRows.reduce((s, r) => s + Number(r.grossProfit || 0), 0))}
                      </td>
                      <td className="px-3 py-2.5" />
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
