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
import { Search, Loader2, BarChart3 } from 'lucide-react';
import toast from 'react-hot-toast';

export default function ProfitPerformancePage() {
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [pnlData, setPnlData] = useState<any>(null);
  const [categoryData, setCategoryData] = useState<any[]>([]);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const [pnlRes, catRes] = await Promise.all([
        reportsApi.pnl(),
        reportsApi.getCategoryWiseProfitAndLoss(),
      ]);
      setPnlData((pnlRes as any).data?.data || (pnlRes as any).data || pnlRes || null);
      setCategoryData(extractArray(catRes));
    } catch {
      toast.error('Failed to load Profit Performance report');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const grossProfit = (pnlData?.totalSales || 0) - (pnlData?.totalPurchases || 0);
  const netProfit = grossProfit - (pnlData?.totalExpenses || 0);
  const gpm = pnlData?.totalSales > 0 ? (grossProfit / pnlData.totalSales) * 100 : 0;
  const npm = pnlData?.totalSales > 0 ? (netProfit / pnlData.totalSales) * 100 : 0;

  const filteredCats = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return categoryData;
    return categoryData.filter((r) => JSON.stringify(r).toLowerCase().includes(q));
  }, [categoryData, search]);

  const exportCols: ExportColumn[] = [
    { label: 'Category', getValue: (r) => r.category || r.name || 'General' },
    { label: 'Sales / Revenue (Rs)', getValue: (r) => Number(r.revenue ?? r.totalSales ?? 0).toFixed(2) },
    { label: 'Cost (Rs)', getValue: (r) => Number(r.cost ?? r.totalCost ?? 0).toFixed(2) },
    { label: 'Gross Profit (Rs)', getValue: (r) => Number(r.profit ?? r.grossProfit ?? 0).toFixed(2) },
    { label: 'Margin %', getValue: (r) => `${Number(r.marginPct ?? 0).toFixed(1)}%` },
  ];

  const handleExcel = () => {
    if (!filteredCats.length) {
      toast.error('No category profit rows to export');
      return;
    }
    exportReportExcel('Profit_Performance', 'Profit Performance', exportCols, filteredCats);
  };

  const handlePDF = () => {
    exportReportPDF(
      'Profit_Performance',
      'Profit Performance Summary',
      `Sales: ${fmtINR(pnlData?.totalSales || 0)} | Gross Profit: ${fmtINR(grossProfit)} (${gpm.toFixed(1)}%) | Net Profit: ${fmtINR(netProfit)} (${npm.toFixed(1)}%)`,
      exportCols,
      filteredCats
    );
  };

  return (
    <DetailedReportShell
      title="Profit Performance"
      subtitle="Gross profit, net profit after expenses, P&L breakdown, and category profitability."
      badge="Management Analytics"
      onExportExcel={handleExcel}
      onExportPDF={handlePDF}
      onRefresh={fetchReport}
      loading={loading}
      filters={
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search category profit..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-emerald-500"
          />
        </div>
      }
      summaryCards={
        pnlData && (
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Total Sales</p>
              <p className="text-lg font-bold text-slate-900 mt-1">
                {fmtINR(pnlData.totalSales || 0)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Total Purchases</p>
              <p className="text-lg font-bold text-slate-800 mt-1">
                {fmtINR(pnlData.totalPurchases || 0)}
              </p>
            </div>
            <div className="bg-white border border-emerald-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-emerald-700">Gross Profit</p>
              <p className="text-lg font-bold text-emerald-700 mt-1">
                {fmtINR(grossProfit)}{' '}
                <span className="text-xs font-semibold">({gpm.toFixed(1)}%)</span>
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Total Expenses</p>
              <p className="text-lg font-bold text-rose-700 mt-1">
                {fmtINR(pnlData.totalExpenses || 0)}
              </p>
            </div>
            <div className="bg-white border border-indigo-200 rounded-xl p-3.5 shadow-sm bg-indigo-50/20">
              <p className="text-[11px] font-semibold uppercase text-indigo-700">Net Profit</p>
              <p
                className={`text-lg font-bold mt-1 ${
                  netProfit < 0 ? 'text-rose-600' : 'text-indigo-800'
                }`}
              >
                {fmtINR(netProfit)}{' '}
                <span className="text-xs font-semibold">({npm.toFixed(1)}%)</span>
              </p>
            </div>
          </div>
        )
      }
    >
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl py-16 flex justify-center">
          <Loader2 className="w-7 h-7 animate-spin text-emerald-600" />
        </div>
      ) : (
        <div className="space-y-4">
          {pnlData && (
            <MinimalChartCard
              title="P&L Financial Snapshot"
              data={[
                { label: 'Sales', amount: pnlData.totalSales || 0 },
                { label: 'Purchases', amount: pnlData.totalPurchases || 0 },
                { label: 'Gross Profit', amount: grossProfit },
                { label: 'Expenses', amount: pnlData.totalExpenses || 0 },
                { label: 'Net Profit', amount: netProfit },
              ]}
              xKey="label"
              series={[{ key: 'amount', label: 'Amount', color: '#4f46e5' }]}
            />
          )}

          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800">
              Category-Wise Profit Breakdown ({filteredCats.length})
            </div>
            {filteredCats.length === 0 ? (
              <div className="p-12 text-center">
                <BarChart3 className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                <p className="text-sm font-semibold text-slate-700">No category profitability data</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                      <th className="px-3 py-2.5 border-r border-slate-200">Category</th>
                      <th className="px-3 py-2.5 border-r border-slate-200 text-right">Revenue</th>
                      <th className="px-3 py-2.5 border-r border-slate-200 text-right">Cost</th>
                      <th className="px-3 py-2.5 border-r border-slate-200 text-right">Gross Profit</th>
                      <th className="px-3 py-2.5 text-right">Margin %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredCats.map((r, i) => {
                      const rev = Number(r.revenue ?? r.totalSales ?? 0);
                      const cost = Number(r.cost ?? r.totalCost ?? 0);
                      const prof = Number(r.profit ?? r.grossProfit ?? rev - cost);
                      const mPct = rev > 0 ? (prof / rev) * 100 : 0;
                      return (
                        <tr key={i} className="hover:bg-slate-50/80">
                          <td className="px-3 py-2 border-r border-slate-200 font-semibold text-slate-900">
                            {r.category || r.name || 'General'}
                          </td>
                          <td className="px-3 py-2 border-r border-slate-200 text-right">
                            {fmtINR(rev)}
                          </td>
                          <td className="px-3 py-2 border-r border-slate-200 text-right text-slate-700">
                            {fmtINR(cost)}
                          </td>
                          <td
                            className={`px-3 py-2 border-r border-slate-200 text-right font-bold ${
                              prof < 0 ? 'text-rose-600' : 'text-emerald-700'
                            }`}
                          >
                            {fmtINR(prof)}
                          </td>
                          <td className="px-3 py-2 text-right font-semibold">{mPct.toFixed(1)}%</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </DetailedReportShell>
  );
}
