'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import DetailedReportShell from '../../../../../components/reports/DetailedReportShell';
import MinimalChartCard from '../../../../../components/reports/MinimalChartCard';
import { reportsApi, dashboardApi } from '../../../../../lib/erp-api';
import {
  exportReportExcel,
  exportReportPDF,
  fmtINR,
  ExportColumn,
} from '../../../../../lib/report-export';
import { extractArray } from '../../../../../lib/report-utils';
import { Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';

const PERIODS = [
  { label: 'This Month', value: 'this_month' },
  { label: 'Last 3 Months', value: 'last_3_months' },
  { label: 'This Year', value: 'this_year' },
  { label: 'Last Year', value: 'last_year' },
];

export default function BusinessHealthDashboard() {
  const [period, setPeriod] = useState('this_year');
  const [loading, setLoading] = useState(true);
  const [kpis, setKpis] = useState<any>(null);
  const [trend, setTrend] = useState<any[]>([]);
  const [topCustomers, setTopCustomers] = useState<any[]>([]);
  const [topProducts, setTopProducts] = useState<any[]>([]);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [dashRes, trendRes, custRes, prodRes] = await Promise.all([
        reportsApi.getBusinessDashboardAdvanced({ period }),
        dashboardApi.businessTrend({ period }),
        dashboardApi.topCustomers({ period }),
        reportsApi.getTopSellingProducts({ period }),
      ]);
      setKpis(
        (dashRes as any).data?.data?.kpis ||
          (dashRes as any).data?.kpis ||
          (dashRes as any).kpis ||
          null
      );
      setTrend(extractArray((trendRes as any).trend || (trendRes as any).data || trendRes));
      setTopCustomers(
        extractArray((custRes as any).data?.customers || (custRes as any).data || custRes)
      );
      setTopProducts(extractArray((prodRes as any).data?.data || (prodRes as any).data || prodRes));
    } catch {
      toast.error('Failed to load Business Health summary');
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const snapshotRows = kpis
    ? [
        { metric: 'Total Revenue', value: fmtINR(kpis.revenue), numeric: kpis.revenue || 0 },
        { metric: 'Total Purchases', value: fmtINR(kpis.purchases), numeric: kpis.purchases || 0 },
        { metric: 'Net Profit', value: fmtINR(kpis.profit), numeric: kpis.profit || 0 },
        { metric: 'Total Expenses', value: fmtINR(kpis.expenses), numeric: kpis.expenses || 0 },
        { metric: 'Receivables', value: fmtINR(kpis.receivables), numeric: kpis.receivables || 0 },
        { metric: 'Payables', value: fmtINR(kpis.payables), numeric: kpis.payables || 0 },
        { metric: 'Stock Value', value: fmtINR(kpis.inventoryValue), numeric: kpis.inventoryValue || 0 },
        { metric: 'Cash & Bank', value: fmtINR(kpis.cashBalance), numeric: kpis.cashBalance || 0 },
        { metric: 'GST Liability', value: fmtINR(kpis.gstLiability), numeric: kpis.gstLiability || 0 },
      ]
    : [];

  const exportCols: ExportColumn[] = [
    { label: 'Metric', getValue: (r) => r.metric },
    { label: 'Value (Rs)', getValue: (r) => Number(r.numeric || 0).toFixed(2) },
  ];

  const handleExcel = () => {
    if (!snapshotRows.length) return;
    exportReportExcel(`Business_Health_${period}`, 'Business Health', exportCols, snapshotRows);
  };

  const handlePDF = () => {
    if (!snapshotRows.length) return;
    exportReportPDF(
      `Business_Health_${period}`,
      'Business Health Snapshot',
      `Period: ${PERIODS.find((p) => p.value === period)?.label || period}`,
      exportCols,
      snapshotRows
    );
  };

  return (
    <DetailedReportShell
      title="Business Health Dashboard"
      subtitle="Executive overview of revenue, purchases, net profit, working capital, top customers, and top products."
      badge="Management Analytics"
      onExportExcel={handleExcel}
      onExportPDF={handlePDF}
      onRefresh={fetchAll}
      loading={loading}
      filters={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {PERIODS.map((p) => (
              <button
                key={p.value}
                type="button"
                onClick={() => setPeriod(p.value)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                  period === p.value
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              { label: 'Margin Analysis', href: '/dashboard/reports/management/margin-analysis' },
              { label: 'Product Performance', href: '/dashboard/reports/management/product-performance' },
              { label: 'Aging Summary', href: '/dashboard/reports/management/aging-summary' },
            ].map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className="px-2.5 py-1 rounded-lg border border-indigo-200 bg-indigo-50/70 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100"
              >
                {l.label}
              </Link>
            ))}
          </div>
        </div>
      }
      summaryCards={
        kpis && (
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Revenue</p>
              <p className="text-lg font-bold text-slate-900 mt-1">{fmtINR(kpis.revenue)}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Purchases</p>
              <p className="text-lg font-bold text-slate-800 mt-1">{fmtINR(kpis.purchases)}</p>
            </div>
            <div className="bg-white border border-emerald-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-emerald-700">Net Profit</p>
              <p className="text-lg font-bold text-emerald-700 mt-1">{fmtINR(kpis.profit)}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Stock Value</p>
              <p className="text-lg font-bold text-purple-800 mt-1">{fmtINR(kpis.inventoryValue)}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Cash &amp; Bank</p>
              <p className="text-lg font-bold text-indigo-800 mt-1">{fmtINR(kpis.cashBalance)}</p>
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
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <MinimalChartCard
              title="Revenue vs Purchase Trend"
              type="area"
              data={trend}
              xKey="date"
              series={[
                { key: 'sales', label: 'Revenue', color: '#4f46e5' },
                { key: 'purchases', label: 'Purchases', color: '#f59e0b' },
              ]}
            />
            <MinimalChartCard
              title="Top Products by Revenue"
              data={topProducts.slice(0, 8).map((p) => ({
                ...p,
                __label: String(p.itemName || p.product || p.name || '-').slice(0, 14),
              }))}
              xKey="__label"
              series={[{ key: 'revenue', label: 'Revenue', color: '#10b981' }]}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Financial Snapshot Table */}
            <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800">
                Financial Snapshot
              </div>
              <table className="w-full text-left border-collapse text-xs">
                <tbody className="divide-y divide-slate-200">
                  {snapshotRows.map((row) => (
                    <tr key={row.metric} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2 border-r border-slate-200 font-medium text-slate-700">
                        {row.metric}
                      </td>
                      <td className="px-3 py-2 text-right font-bold text-slate-900">{row.value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Top Customers Table */}
            <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800">
                Top Customers ({topCustomers.slice(0, 8).length})
              </div>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                    <th className="px-3 py-2 border-r border-slate-200">Customer</th>
                    <th className="px-3 py-2 text-right">Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {topCustomers.slice(0, 8).map((c, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2 border-r border-slate-200 font-semibold text-slate-900">
                        {c.customer || c.customerName || c.name || 'Customer'}
                      </td>
                      <td className="px-3 py-2 text-right font-bold text-emerald-700">
                        {fmtINR(c.revenue || c.totalSales || c.totalRevenue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </DetailedReportShell>
  );
}
