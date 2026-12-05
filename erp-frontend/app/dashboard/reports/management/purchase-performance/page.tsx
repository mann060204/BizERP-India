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
  ExportColumn,
} from '../../../../../lib/report-export';
import { safeNum } from '../../../../../lib/report-utils';
import { Search, Loader2, ShoppingCart } from 'lucide-react';
import toast from 'react-hot-toast';

export default function PurchasePerformancePage() {
  const [tab, setTab] = useState<'trend' | 'suppliers'>('trend');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [trend, setTrend] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const [trendRes, suppRes] = await Promise.all([
        reportsApi.getPurchaseTrend(),
        reportsApi.getSupplierPerformance(),
      ]);
      const trendData = (trendRes as any).data?.data?.data || (trendRes as any).data?.data || [];
      setTrend(Array.isArray(trendData) ? trendData : []);
      setSummary((trendRes as any).data?.data?.summary || null);
      const suppRaw =
        (suppRes as any).data?.data?.data || (suppRes as any).data?.data || (suppRes as any).data || [];
      setSuppliers(Array.isArray(suppRaw) ? suppRaw : []);
    } catch {
      toast.error('Failed to load Purchase Performance report');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const activeRows = useMemo(() => {
    const base = tab === 'trend' ? trend : suppliers;
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter((r) => JSON.stringify(r).toLowerCase().includes(q));
  }, [tab, trend, suppliers, search]);

  const exportCols: ExportColumn[] =
    tab === 'trend'
      ? [
          { label: 'Month / Period', getValue: (r) => r.month || r.period || r.label || '-' },
          { label: 'Bills Count', getValue: (r) => r.bills ?? r.billCount ?? r.orders ?? 0 },
          { label: 'Purchase Amount (Rs)', getValue: (r) => Number(r.purchases ?? r.revenue ?? r.amount ?? 0).toFixed(2) },
        ]
      : [
          { label: 'Supplier', getValue: (r) => r.supplier || r.supplierName || r.name || '-' },
          { label: 'Purchase Value (Rs)', getValue: (r) => Number(r.purchaseValue ?? r.totalPurchases ?? 0).toFixed(2) },
          { label: 'Deliveries', getValue: (r) => r.deliveries ?? r.billCount ?? 0 },
          { label: 'Delayed Deliveries', getValue: (r) => r.delayedDeliveries ?? 0 },
        ];

  const handleExcel = () => {
    if (!activeRows.length) {
      toast.error('No records to export');
      return;
    }
    exportReportExcel(`Purchase_Performance_${tab}`, `Purchase ${tab}`, exportCols, activeRows);
  };

  const handlePDF = () => {
    if (!activeRows.length) {
      toast.error('No records to export');
      return;
    }
    exportReportPDF(
      `Purchase_Performance_${tab}`,
      `Purchase Performance — ${tab === 'trend' ? 'Monthly Trend' : 'Suppliers'}`,
      `Avg Monthly Purchase: ${fmtINR(summary?.monthlyPurchases || summary?.monthlyRevenue || 0)}`,
      exportCols,
      activeRows
    );
  };

  return (
    <DetailedReportShell
      title="Purchase Performance"
      subtitle="Monthly purchase spend trend and supplier delivery & volume evaluation."
      badge="Management Analytics"
      onExportExcel={handleExcel}
      onExportPDF={handlePDF}
      onRefresh={fetchReport}
      loading={loading}
      filters={
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5 pb-2 border-b border-slate-100">
            <button
              type="button"
              onClick={() => setTab('trend')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                tab === 'trend'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              Monthly Trend ({trend.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('suppliers')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                tab === 'suppliers'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              Supplier Performance ({suppliers.length})
            </button>
          </div>

          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search purchase trend or supplier..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-amber-500"
            />
          </div>
        </div>
      }
      summaryCards={
        summary && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">
                Avg Monthly Purchase
              </p>
              <p className="text-xl font-bold text-slate-900 mt-1">
                {fmtINR(summary.monthlyPurchases || summary.monthlyRevenue || 0)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Total Bills</p>
              <p className="text-xl font-bold text-slate-900 mt-1">
                {safeNum(summary.billCount || summary.ordersCount)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Avg Bill Value</p>
              <p className="text-xl font-bold text-slate-900 mt-1">
                {fmtINR(summary.averageOrderValue || 0)}
              </p>
            </div>
            <div className="bg-white border border-amber-200 rounded-xl p-3.5 shadow-sm bg-amber-50/20">
              <p className="text-[11px] font-semibold uppercase text-amber-700">Growth %</p>
              <p className="text-xl font-bold text-amber-800 mt-1">
                {safeNum(summary.purchaseGrowthPct || summary.growthPct).toFixed(1)}%
              </p>
            </div>
          </div>
        )
      }
    >
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl py-16 flex justify-center">
          <Loader2 className="w-7 h-7 animate-spin text-amber-600" />
        </div>
      ) : (
        <div className="space-y-4">
          {activeRows.length > 0 && (
            <MinimalChartCard
              title={tab === 'trend' ? 'Monthly Purchase Trend' : 'Top 10 Suppliers by Purchase Value'}
              type={tab === 'trend' ? 'area' : 'bar'}
              data={activeRows.slice(0, 10).map((r) => ({
                ...r,
                __label: String(r.month || r.period || r.supplier || r.supplierName || r.name || '-').slice(0, 16),
                __val: Number(r.purchases ?? r.revenue ?? r.amount ?? r.purchaseValue ?? r.totalPurchases ?? 0),
              }))}
              xKey="__label"
              series={[{ key: '__val', label: 'Purchase Value', color: '#f59e0b' }]}
            />
          )}

          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
            {activeRows.length === 0 ? (
              <div className="p-14 text-center">
                <ShoppingCart className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                <p className="text-sm font-semibold text-slate-700">No purchase data found</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                      <th className="px-3 py-2.5 border-r border-slate-200 w-10 text-center">#</th>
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
                    {activeRows.map((r, i) => (
                      <tr key={i} className="hover:bg-slate-50/80">
                        <td className="px-3 py-2 border-r border-slate-200 text-center text-slate-500">
                          {i + 1}
                        </td>
                        {exportCols.map((c, j) => {
                          const raw = c.getValue(r);
                          const isSupLink = tab === 'suppliers' && j === 0 && (r.supplierId || r._id);
                          return (
                            <td
                              key={j}
                              className={`px-3 py-2 border-r last:border-r-0 border-slate-200 ${
                                j === 0 ? 'font-semibold text-slate-900' : 'text-right font-medium text-slate-800'
                              }`}
                            >
                              {isSupLink ? (
                                <Link
                                  href={`/dashboard/reports/suppliers/supplier-360?supplierId=${r.supplierId || r._id}`}
                                  className="text-amber-700 hover:underline"
                                >
                                  {raw}
                                </Link>
                              ) : c.label.includes('(Rs)') ? (
                                fmtINR(Number(raw))
                              ) : (
                                raw
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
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
