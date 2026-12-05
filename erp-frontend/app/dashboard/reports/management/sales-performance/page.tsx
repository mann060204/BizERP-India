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
import { extractArray, safeNum } from '../../../../../lib/report-utils';
import { Search, Loader2, BarChart3 } from 'lucide-react';
import toast from 'react-hot-toast';

type TabKey = 'trend' | 'customers' | 'products' | 'salesperson';

export default function SalesPerformancePage() {
  const [tab, setTab] = useState<TabKey>('trend');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [trend, setTrend] = useState<any[]>([]);
  const [topCustomers, setTopCustomers] = useState<any[]>([]);
  const [topProducts, setTopProducts] = useState<any[]>([]);
  const [salesperson, setSalesperson] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const [trendRes, custRes, prodRes, spRes] = await Promise.all([
        reportsApi.getSalesTrend(),
        reportsApi.getTopCustomersAdvanced(),
        reportsApi.getTopSellingProducts(),
        reportsApi.getSalespersonPerformance(),
      ]);
      setTrend(extractArray(trendRes));
      setSummary(
        (trendRes as any)?.data?.data?.summary ||
          (trendRes as any)?.data?.summary ||
          (trendRes as any)?.summary ||
          null
      );
      setTopCustomers(extractArray(custRes));
      setTopProducts(extractArray(prodRes));
      setSalesperson(extractArray(spRes));
    } catch {
      toast.error('Failed to load Sales Performance report');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const activeRows = useMemo(() => {
    const base =
      tab === 'trend'
        ? trend
        : tab === 'customers'
          ? topCustomers
          : tab === 'products'
            ? topProducts
            : salesperson;
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter((r) =>
      JSON.stringify(r).toLowerCase().includes(q)
    );
  }, [tab, trend, topCustomers, topProducts, salesperson, search]);

  const exportCols: ExportColumn[] =
    tab === 'trend'
      ? [
          { label: 'Period', getValue: (r) => r.month || r.period || r.label || '-' },
          { label: 'Orders', getValue: (r) => r.orders ?? r.ordersCount ?? r.count ?? 0 },
          { label: 'Revenue (Rs)', getValue: (r) => Number(r.revenue ?? r.sales ?? r.totalSales ?? 0).toFixed(2) },
        ]
      : tab === 'customers'
        ? [
            { label: 'Customer', getValue: (r) => r.customer || r.customerName || r.name || '-' },
            { label: 'Orders', getValue: (r) => r.orders ?? r.ordersCount ?? r.invoiceCount ?? 0 },
            { label: 'Revenue (Rs)', getValue: (r) => Number(r.revenue ?? r.totalSales ?? 0).toFixed(2) },
            { label: 'Outstanding (Rs)', getValue: (r) => Number(r.outstanding ?? r.balance ?? 0).toFixed(2) },
          ]
        : tab === 'products'
          ? [
              { label: 'Product', getValue: (r) => r.product || r.itemName || r.name || '-' },
              { label: 'Qty Sold', getValue: (r) => r.quantitySold ?? r.qtySold ?? 0 },
              { label: 'Revenue (Rs)', getValue: (r) => Number(r.revenue ?? r.totalRevenue ?? 0).toFixed(2) },
              { label: 'Margin %', getValue: (r) => `${Number(r.margin ?? r.marginPct ?? 0).toFixed(1)}%` },
            ]
          : [
              { label: 'Salesperson', getValue: (r) => r.salesperson || r.name || 'Direct' },
              { label: 'Orders', getValue: (r) => r.orders ?? r.invoiceCount ?? 0 },
              { label: 'Revenue (Rs)', getValue: (r) => Number(r.revenue ?? r.totalSales ?? 0).toFixed(2) },
              { label: 'Profit (Rs)', getValue: (r) => Number(r.profit ?? 0).toFixed(2) },
              { label: 'Collection %', getValue: (r) => `${Number(r.collectionPct ?? 0).toFixed(1)}%` },
            ];

  const handleExcel = () => {
    if (!activeRows.length) {
      toast.error('No records to export');
      return;
    }
    exportReportExcel(`Sales_Performance_${tab}`, `Sales ${tab}`, exportCols, activeRows);
  };

  const handlePDF = () => {
    if (!activeRows.length) {
      toast.error('No records to export');
      return;
    }
    exportReportPDF(
      `Sales_Performance_${tab}`,
      `Sales Performance — ${tab.toUpperCase()}`,
      `Avg Monthly Revenue: ${fmtINR(summary?.monthlyRevenue || 0)} | Orders: ${safeNum(summary?.ordersCount)}`,
      exportCols,
      activeRows
    );
  };

  return (
    <DetailedReportShell
      title="Sales Performance"
      subtitle="Revenue trend, top customers, top products, and salesperson contribution."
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
                { k: 'trend', label: `Monthly Trend (${trend.length})` },
                { k: 'customers', label: `Top Customers (${topCustomers.length})` },
                { k: 'products', label: `Top Products (${topProducts.length})` },
                { k: 'salesperson', label: `Salesperson (${salesperson.length})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.k}
                type="button"
                onClick={() => setTab(opt.k)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                  tab === opt.k
                    ? 'bg-emerald-700 text-white border-emerald-700'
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
              placeholder="Search sales records..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-emerald-500"
            />
          </div>
        </div>
      }
      summaryCards={
        summary && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">
                Avg Monthly Revenue
              </p>
              <p className="text-xl font-bold text-slate-900 mt-1">
                {fmtINR(summary.monthlyRevenue || 0)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Total Orders</p>
              <p className="text-xl font-bold text-indigo-700 mt-1">
                {safeNum(summary.ordersCount)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Avg Order Value</p>
              <p className="text-xl font-bold text-slate-900 mt-1">
                {fmtINR(summary.averageOrderValue || 0)}
              </p>
            </div>
            <div className="bg-white border border-emerald-200 rounded-xl p-3.5 shadow-sm bg-emerald-50/20">
              <p className="text-[11px] font-semibold uppercase text-emerald-700">Growth Rate</p>
              <p
                className={`text-xl font-bold mt-1 ${
                  safeNum(summary.growthPct) < 0 ? 'text-rose-600' : 'text-emerald-700'
                }`}
              >
                {safeNum(summary.growthPct) > 0 ? '+' : ''}
                {safeNum(summary.growthPct).toFixed(1)}%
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
          {activeRows.length > 0 && (
            <MinimalChartCard
              title={
                tab === 'trend'
                  ? 'Monthly Revenue Trend'
                  : tab === 'customers'
                    ? 'Top 10 Customers by Revenue'
                    : tab === 'products'
                      ? 'Top 10 Products by Revenue'
                      : 'Salesperson Revenue vs Profit'
              }
              type={tab === 'trend' ? 'area' : 'bar'}
              data={activeRows.slice(0, 10).map((r) => ({
                ...r,
                __label: String(
                  r.month || r.period || r.customer || r.customerName || r.product || r.itemName || r.salesperson || r.name || '-'
                ).slice(0, 16),
                __rev: Number(r.revenue ?? r.sales ?? r.totalSales ?? r.totalRevenue ?? 0),
                __profit: Number(r.profit ?? 0),
              }))}
              xKey="__label"
              series={
                tab === 'salesperson'
                  ? [
                      { key: '__rev', label: 'Revenue', color: '#4f46e5' },
                      { key: '__profit', label: 'Profit', color: '#10b981' },
                    ]
                  : [{ key: '__rev', label: 'Revenue', color: '#10b981' }]
              }
            />
          )}

          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
            {activeRows.length === 0 ? (
              <div className="p-14 text-center">
                <BarChart3 className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                <p className="text-sm font-semibold text-slate-700">No sales performance data</p>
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
                          const isCustomerLink =
                            tab === 'customers' && j === 0 && (r.customerId || r._id);
                          return (
                            <td
                              key={j}
                              className={`px-3 py-2 border-r last:border-r-0 border-slate-200 ${
                                j === 0 ? 'font-semibold text-slate-900' : 'text-right font-medium text-slate-800'
                              }`}
                            >
                              {isCustomerLink ? (
                                <Link
                                  href={`/dashboard/reports/customers/customer-360?customerId=${r.customerId || r._id}`}
                                  className="text-blue-700 hover:underline"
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
