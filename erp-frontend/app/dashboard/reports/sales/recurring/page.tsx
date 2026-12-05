'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import DetailedReportShell from '../../../../../components/reports/DetailedReportShell';
import { reportsApi } from '../../../../../lib/erp-api';
import {
  exportReportExcel,
  exportReportPDF,
  fmtINR,
  fmtDate,
  ExportColumn,
} from '../../../../../lib/report-export';
import { Search, Loader2, ArrowDownCircle } from 'lucide-react';
import toast from 'react-hot-toast';

export default function ActiveRecurringInvoicesPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const [statusFilter, setStatusFilter] = useState<'all' | 'overdue' | 'unpaid' | 'partial' | 'scheduled'>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await reportsApi.getActiveRecurring({
        status: statusFilter !== 'all' ? statusFilter : undefined,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        search: search.trim() || undefined,
      });
      const payload = res.data?.data || {};
      setRows(payload.data || []);
      setSummary(payload.summary || null);
    } catch {
      toast.error('Failed to load Active Recurring Invoices report');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, fromDate, toDate, search]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const exportCols: ExportColumn[] = [
    { label: 'Invoice / Ref No', getValue: (r) => r.recurringInvoiceNumber || '-' },
    { label: 'Customer / Party', getValue: (r) => r.customer || '-' },
    { label: 'Frequency / Cycle', getValue: (r) => r.frequency || '-' },
    { label: 'Start / Invoice Date', getValue: (r) => fmtDate(r.startDate) },
    { label: 'Due / Next Billing Date', getValue: (r) => fmtDate(r.nextBillingDate) },
    { label: 'Total Amount (Rs)', getValue: (r) => Number(r.amount || 0).toFixed(2) },
    { label: 'Balance Due (Rs)', getValue: (r) => Number(r.balanceDue ?? r.amount ?? 0).toFixed(2) },
    { label: 'Status', getValue: (r) => r.status || '-' },
  ];

  const handleExcel = () => {
    if (!rows.length) {
      toast.error('No records to export');
      return;
    }
    exportReportExcel('Active_Recurring_Invoices', 'Active Recurring', exportCols, rows, [
      'TOTAL',
      `${rows.length} Active`,
      '',
      '',
      '',
      rows.reduce((s, r) => s + Number(r.amount || 0), 0).toFixed(2),
      Number(summary?.monthlyRecurringRevenue || 0).toFixed(2),
      '',
    ]);
  };

  const handlePDF = () => {
    if (!rows.length) {
      toast.error('No records to export');
      return;
    }
    exportReportPDF(
      'Active_Recurring_Invoices',
      'Active Recurring & Unpaid Invoices',
      `Active Count: ${summary?.activeRecurringInvoices || rows.length} | Pending Total: ${fmtINR(summary?.monthlyRecurringRevenue || 0)}`,
      exportCols,
      rows,
      [
        'TOTAL',
        '',
        '',
        '',
        '',
        fmtINR(rows.reduce((s, r) => s + Number(r.amount || 0), 0)),
        fmtINR(summary?.monthlyRecurringRevenue || 0),
        '',
      ]
    );
  };

  return (
    <DetailedReportShell
      title="Active Recurring"
      subtitle="All unpaid repeat/credit invoices and scheduled recurring payment cycles with due dates and balances."
      badge="Sales"
      onExportExcel={handleExcel}
      onExportPDF={handlePDF}
      onRefresh={fetchReport}
      loading={loading}
      filters={
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5 pb-2 border-b border-slate-100">
            {(
              [
                { k: 'all', label: 'All Active' },
                { k: 'overdue', label: 'Overdue' },
                { k: 'unpaid', label: 'Unpaid' },
                { k: 'partial', label: 'Partial Paid' },
                { k: 'scheduled', label: 'Scheduled Recurring' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.k}
                type="button"
                onClick={() => setStatusFilter(opt.k)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                  statusFilter === opt.k
                    ? 'bg-emerald-700 text-white border-emerald-700'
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
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">To Date</label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-emerald-500"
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
                  placeholder="Search invoice no, customer, frequency..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-emerald-500"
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
                Active Unpaid / Recurring
              </p>
              <p className="text-xl font-bold text-slate-900 mt-1">
                {summary.activeRecurringInvoices || 0}
              </p>
            </div>
            <div className="bg-white border border-emerald-200 rounded-xl p-3.5 shadow-sm bg-emerald-50/20">
              <p className="text-[11px] font-semibold uppercase text-emerald-700">
                Total Pending Value
              </p>
              <p className="text-xl font-bold text-emerald-700 mt-1">
                {fmtINR(summary.monthlyRecurringRevenue || 0)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">
                Due Within 30 Days
              </p>
              <p className="text-xl font-bold text-indigo-700 mt-1">
                {fmtINR(summary.nextBillingAmount || 0)}
              </p>
            </div>
            <div className="bg-white border border-rose-200 rounded-xl p-3.5 shadow-sm bg-rose-50/20">
              <p className="text-[11px] font-semibold uppercase text-rose-700">Overdue Count</p>
              <p className="text-xl font-bold text-rose-700 mt-1">
                {summary.upcomingRenewals || 0}
              </p>
            </div>
          </div>
        )
      }
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-7 h-7 animate-spin text-emerald-600" />
          </div>
        ) : rows.length === 0 ? (
          <div className="p-14 text-center">
            <ArrowDownCircle className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-700">
              No active recurring or unpaid invoices found
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Unpaid customer invoices and recurring payment schedules will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                  <th className="px-3 py-2.5 border-r border-slate-200">Invoice / Ref No</th>
                  <th className="px-3 py-2.5 border-r border-slate-200">Customer / Party</th>
                  <th className="px-3 py-2.5 border-r border-slate-200">Frequency / Type</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-center">Start Date</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-center">
                    Due / Next Date
                  </th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-right">Bill Amount</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-right">Balance Due</th>
                  <th className="px-3 py-2.5 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {rows.map((r, i) => (
                  <tr key={`${r.recordId}-${i}`} className="hover:bg-slate-50/80">
                    <td className="px-3 py-2 border-r border-slate-200 font-semibold text-indigo-700">
                      {r.sourceType === 'Invoice' && r.recordId ? (
                        <Link
                          href={`/dashboard/sales/${r.recordId}/edit`}
                          className="hover:underline"
                        >
                          {r.recurringInvoiceNumber}
                        </Link>
                      ) : (
                        <Link href="/dashboard/reminders" className="hover:underline">
                          {r.recurringInvoiceNumber}
                        </Link>
                      )}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 font-semibold text-slate-900">
                      {r.customerId ? (
                        <Link
                          href={`/dashboard/reports/customers/customer-360?customerId=${r.customerId}`}
                          className="text-blue-700 hover:underline"
                        >
                          {r.customer}
                        </Link>
                      ) : (
                        r.customer
                      )}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-slate-700">
                      {r.frequency}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-center text-slate-600 whitespace-nowrap">
                      {fmtDate(r.startDate)}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-center font-medium text-slate-800 whitespace-nowrap">
                      {fmtDate(r.nextBillingDate)}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-right text-slate-700">
                      {fmtINR(r.amount)}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-right font-bold text-slate-900">
                      {fmtINR(r.balanceDue ?? r.amount)}
                    </td>
                    <td className="px-3 py-2 text-center">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          r.status === 'Overdue'
                            ? 'bg-rose-100 text-rose-800 border-rose-200'
                            : r.status === 'Partial'
                              ? 'bg-amber-100 text-amber-800 border-amber-200'
                              : r.status === 'Scheduled'
                                ? 'bg-indigo-100 text-indigo-800 border-indigo-200'
                                : 'bg-blue-100 text-blue-800 border-blue-200'
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
                  <td colSpan={5} className="px-3 py-2.5 text-right border-r border-slate-200">
                    Total ({rows.length} active)
                  </td>
                  <td className="px-3 py-2.5 text-right border-r border-slate-200">
                    {fmtINR(rows.reduce((s, r) => s + Number(r.amount || 0), 0))}
                  </td>
                  <td className="px-3 py-2.5 text-right border-r border-slate-200 text-rose-700">
                    {fmtINR(summary?.monthlyRecurringRevenue || 0)}
                  </td>
                  <td className="px-3 py-2.5" />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </DetailedReportShell>
  );
}
