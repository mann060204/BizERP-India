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
import { extractArray } from '../../../../../lib/report-utils';
import { Search, Loader2, Users } from 'lucide-react';
import toast from 'react-hot-toast';

export default function CustomerPerformancePage() {
  const [tab, setTab] = useState<'top' | 'clv' | 'repeat' | 'freq'>('top');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [topCust, setTopCust] = useState<any[]>([]);
  const [clv, setClv] = useState<any[]>([]);
  const [repeat, setRepeat] = useState<any[]>([]);
  const [freq, setFreq] = useState<any[]>([]);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const [topRes, clvRes, repeatRes, freqRes] = await Promise.allSettled([
        reportsApi.getTopCustomersAdvanced(),
        reportsApi.getCustomerLifetimeValue(),
        reportsApi.getRepeatCustomerReport(),
        reportsApi.getCustomerPurchaseFrequency(),
      ]);

      const norm = (res: any) => (res.status === 'fulfilled' ? extractArray(res.value) : []);

      setTopCust(
        norm(topRes).map((r: any) => {
          const customerName = r.customerName || r.customer || r.name || 'Cash Customer';
          const totalSales = Number(r.totalSales ?? r.revenue ?? r.totalRevenue ?? 0);
          const invoiceCount = Number(r.invoiceCount ?? r.ordersCount ?? r.orders ?? 1);
          return {
            ...r,
            customerName,
            totalSales,
            invoiceCount,
            avgInvoice: invoiceCount > 0 ? totalSales / invoiceCount : totalSales,
          };
        })
      );

      setClv(
        norm(clvRes).map((r: any) => ({
          ...r,
          customerName: r.customerName || r.customer || r.name || 'Cash Customer',
          lifetimeValue: Number(r.lifetimeValue ?? r.clv ?? r.totalSales ?? r.revenue ?? 0),
          totalOrders: Number(r.totalOrders ?? r.ordersCount ?? r.invoiceCount ?? 1),
          avgOrderValue: Number(r.avgOrderValue ?? r.averageOrderValue ?? 0),
          firstPurchase: r.firstPurchase || r.firstOrderDate || null,
        }))
      );

      setRepeat(
        norm(repeatRes).map((r: any) => ({
          ...r,
          customerName: r.customerName || r.customer || r.name || 'Cash Customer',
          totalOrders: Number(r.totalOrders ?? r.ordersCount ?? r.invoiceCount ?? 0),
          totalRevenue: Number(r.totalRevenue ?? r.totalSales ?? r.revenue ?? 0),
          lastPurchase: r.lastPurchase || r.latestPurchase || r.lastOrderDate || null,
        }))
      );

      setFreq(
        norm(freqRes).map((r: any) => ({
          ...r,
          customerName: r.customerName || r.customer || r.name || 'Cash Customer',
          totalPurchases: Number(r.totalPurchases ?? r.ordersCount ?? r.invoiceCount ?? 0),
          avgDaysBetween: Number(r.avgDaysBetween ?? r.purchaseFrequency ?? 0),
          totalSpend: Number(r.totalSpend ?? r.revenue ?? r.totalRevenue ?? 0),
        }))
      );
    } catch {
      toast.error('Failed to load Customer Performance report');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const activeRows = useMemo(() => {
    const base = tab === 'top' ? topCust : tab === 'clv' ? clv : tab === 'repeat' ? repeat : freq;
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter((r) => `${r.customerName}`.toLowerCase().includes(q));
  }, [tab, topCust, clv, repeat, freq, search]);

  const exportCols: ExportColumn[] =
    tab === 'top'
      ? [
          { label: 'Customer', getValue: (r) => r.customerName },
          { label: 'Invoices', getValue: (r) => r.invoiceCount },
          { label: 'Avg Invoice (Rs)', getValue: (r) => Number(r.avgInvoice || 0).toFixed(2) },
          { label: 'Total Sales (Rs)', getValue: (r) => Number(r.totalSales || 0).toFixed(2) },
        ]
      : tab === 'clv'
        ? [
            { label: 'Customer', getValue: (r) => r.customerName },
            { label: 'Orders', getValue: (r) => r.totalOrders },
            { label: 'Avg Order Value (Rs)', getValue: (r) => Number(r.avgOrderValue || 0).toFixed(2) },
            { label: 'First Purchase', getValue: (r) => fmtDate(r.firstPurchase) },
            { label: 'Lifetime Value (Rs)', getValue: (r) => Number(r.lifetimeValue || 0).toFixed(2) },
          ]
        : tab === 'repeat'
          ? [
              { label: 'Customer', getValue: (r) => r.customerName },
              { label: 'Total Orders', getValue: (r) => r.totalOrders },
              { label: 'Last Purchase', getValue: (r) => fmtDate(r.lastPurchase) },
              { label: 'Total Revenue (Rs)', getValue: (r) => Number(r.totalRevenue || 0).toFixed(2) },
            ]
          : [
              { label: 'Customer', getValue: (r) => r.customerName },
              { label: 'Purchases', getValue: (r) => r.totalPurchases },
              { label: 'Avg Days Between', getValue: (r) => Number(r.avgDaysBetween || 0).toFixed(1) },
              { label: 'Total Spend (Rs)', getValue: (r) => Number(r.totalSpend || 0).toFixed(2) },
            ];

  const handleExcel = () => {
    if (!activeRows.length) {
      toast.error('No customer records to export');
      return;
    }
    exportReportExcel(`Customer_Performance_${tab}`, 'Customer Performance', exportCols, activeRows);
  };

  const handlePDF = () => {
    if (!activeRows.length) {
      toast.error('No customer records to export');
      return;
    }
    exportReportPDF(
      `Customer_Performance_${tab}`,
      `Customer Performance — ${tab.toUpperCase()}`,
      `${activeRows.length} customers analyzed`,
      exportCols,
      activeRows
    );
  };

  const chartMetricKey =
    tab === 'top'
      ? 'totalSales'
      : tab === 'clv'
        ? 'lifetimeValue'
        : tab === 'repeat'
          ? 'totalRevenue'
          : 'totalSpend';

  return (
    <DetailedReportShell
      title="Customer Performance"
      subtitle="Top customers, lifetime value (CLV), repeat buying rate, and purchase frequency."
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
                { k: 'top', label: `Top Customers (${topCust.length})` },
                { k: 'clv', label: `Lifetime Value (${clv.length})` },
                { k: 'repeat', label: `Repeat Customers (${repeat.length})` },
                { k: 'freq', label: `Purchase Frequency (${freq.length})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.k}
                type="button"
                onClick={() => setTab(opt.k)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                  tab === opt.k
                    ? 'bg-blue-600 text-white border-blue-600'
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
              placeholder="Search customer..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>
      }
      summaryCards={
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
            <p className="text-[11px] font-semibold uppercase text-slate-500">Top Customers</p>
            <p className="text-xl font-bold text-slate-900 mt-1">{topCust.length}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
            <p className="text-[11px] font-semibold uppercase text-slate-500">Repeat Buyers</p>
            <p className="text-xl font-bold text-blue-700 mt-1">{repeat.length}</p>
          </div>
          <div className="bg-white border border-emerald-200 rounded-xl p-3.5 shadow-sm bg-emerald-50/20">
            <p className="text-[11px] font-semibold uppercase text-emerald-700">
              Top Customer Revenue
            </p>
            <p className="text-xl font-bold text-emerald-700 mt-1">
              {fmtINR(topCust.reduce((s, r) => s + Number(r.totalSales || 0), 0))}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
            <p className="text-[11px] font-semibold uppercase text-slate-500">CLV Tracked</p>
            <p className="text-xl font-bold text-slate-900 mt-1">{clv.length}</p>
          </div>
        </div>
      }
    >
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl py-16 flex justify-center">
          <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
        </div>
      ) : (
        <div className="space-y-4">
          {activeRows.length > 0 && (
            <MinimalChartCard
              title="Top 10 Customers"
              data={activeRows.slice(0, 10).map((r) => ({
                ...r,
                __label: String(r.customerName || 'Customer').slice(0, 16),
              }))}
              xKey="__label"
              series={[{ key: chartMetricKey, label: 'Revenue / Spend', color: '#2563eb' }]}
            />
          )}

          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
            {activeRows.length === 0 ? (
              <div className="p-14 text-center">
                <Users className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                <p className="text-sm font-semibold text-slate-700">No customer data available</p>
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
                          const cid = r.customerId || r._id;
                          return (
                            <td
                              key={j}
                              className={`px-3 py-2 border-r last:border-r-0 border-slate-200 ${
                                j === 0 ? 'font-semibold text-slate-900' : 'text-right font-medium text-slate-800'
                              }`}
                            >
                              {j === 0 && cid ? (
                                <Link
                                  href={`/dashboard/reports/customers/customer-360?customerId=${cid}`}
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
