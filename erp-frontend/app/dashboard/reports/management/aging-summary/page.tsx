'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import DetailedReportShell from '../../../../../components/reports/DetailedReportShell';
import { reportsApi } from '../../../../../lib/erp-api';
import {
  exportReportExcel,
  exportReportPDF,
  fmtINR,
  ExportColumn,
} from '../../../../../lib/report-export';
import { Search, Loader2, AlertTriangle } from 'lucide-react';
import toast from 'react-hot-toast';

const BUCKETS = [
  { label: '0–30 days', key: 'b0_30', cardCls: 'border-emerald-200 bg-emerald-50/40 text-emerald-800' },
  { label: '31–60 days', key: 'b31_60', cardCls: 'border-yellow-200 bg-yellow-50/40 text-yellow-800' },
  { label: '61–90 days', key: 'b61_90', cardCls: 'border-orange-200 bg-orange-50/40 text-orange-800' },
  { label: '91–180 days', key: 'b91_180', cardCls: 'border-rose-200 bg-rose-50/40 text-rose-800' },
  { label: '180+ days', key: 'b180plus', cardCls: 'border-red-300 bg-red-50/60 text-red-900' },
] as const;

export default function AgingSummaryPage() {
  const [view, setView] = useState<'receivables' | 'payables'>('receivables');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');

  const [receivables, setReceivables] = useState<any[]>([]);
  const [payables, setPayables] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await reportsApi.getAgingSummary({
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        search: search.trim() || undefined,
      });
      const payload = res.data?.data || {};
      setReceivables(payload.receivables || []);
      setPayables(payload.payables || []);
    } catch {
      toast.error('Failed to load Receivable & Payable Aging report');
      setReceivables([]);
      setPayables([]);
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, search]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const activeRows = view === 'receivables' ? receivables : payables;

  const bucketTotals = useMemo(() => {
    const out: Record<string, number> = {};
    for (const b of BUCKETS) {
      out[b.key] = activeRows.reduce((s, r) => s + Number(r[b.key] || 0), 0);
    }
    return out;
  }, [activeRows]);

  const grandTotal = useMemo(
    () => activeRows.reduce((s, r) => s + Number(r.totalOutstanding || 0), 0),
    [activeRows]
  );

  const exportCols: ExportColumn[] = [
    { label: view === 'receivables' ? 'Customer' : 'Supplier', getValue: (r) => r.partyName || '-' },
    { label: 'Pending Bills', getValue: (r) => r.billCount || 0 },
    { label: '0–30 days (Rs)', getValue: (r) => Number(r.b0_30 || 0).toFixed(2) },
    { label: '31–60 days (Rs)', getValue: (r) => Number(r.b31_60 || 0).toFixed(2) },
    { label: '61–90 days (Rs)', getValue: (r) => Number(r.b61_90 || 0).toFixed(2) },
    { label: '91–180 days (Rs)', getValue: (r) => Number(r.b91_180 || 0).toFixed(2) },
    { label: '180+ days (Rs)', getValue: (r) => Number(r.b180plus || 0).toFixed(2) },
    { label: 'Total Outstanding (Rs)', getValue: (r) => Number(r.totalOutstanding || 0).toFixed(2) },
  ];

  const handleExcel = () => {
    if (!activeRows.length) {
      toast.error('No aging records to export');
      return;
    }
    exportReportExcel(
      `Aging_${view}`,
      view === 'receivables' ? 'Receivables Aging' : 'Payables Aging',
      exportCols,
      activeRows,
      [
        'TOTAL',
        activeRows.reduce((s, r) => s + Number(r.billCount || 0), 0),
        Number(bucketTotals.b0_30 || 0).toFixed(2),
        Number(bucketTotals.b31_60 || 0).toFixed(2),
        Number(bucketTotals.b61_90 || 0).toFixed(2),
        Number(bucketTotals.b91_180 || 0).toFixed(2),
        Number(bucketTotals.b180plus || 0).toFixed(2),
        Number(grandTotal).toFixed(2),
      ]
    );
  };

  const handlePDF = () => {
    if (!activeRows.length) {
      toast.error('No aging records to export');
      return;
    }
    exportReportPDF(
      `Aging_${view}`,
      view === 'receivables' ? 'Outstanding Receivables Aging' : 'Outstanding Payables Aging',
      `Total Outstanding: ${fmtINR(grandTotal)}`,
      exportCols,
      activeRows,
      [
        'TOTAL',
        activeRows.reduce((s, r) => s + Number(r.billCount || 0), 0),
        fmtINR(bucketTotals.b0_30 || 0),
        fmtINR(bucketTotals.b31_60 || 0),
        fmtINR(bucketTotals.b61_90 || 0),
        fmtINR(bucketTotals.b91_180 || 0),
        fmtINR(bucketTotals.b180plus || 0),
        fmtINR(grandTotal),
      ]
    );
  };

  return (
    <DetailedReportShell
      title="Receivable & Payable Aging"
      subtitle="Customer receivable & supplier payable overdue buckets (0–30, 31–60, 61–90, 91–180, 180+ days)."
      badge="Management Analytics"
      onExportExcel={handleExcel}
      onExportPDF={handlePDF}
      onRefresh={fetchReport}
      loading={loading}
      filters={
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2 pb-2 border-b border-slate-100">
            <button
              type="button"
              onClick={() => setView('receivables')}
              className={`px-4 py-1.5 rounded-lg text-xs font-bold border transition ${
                view === 'receivables'
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              Outstanding Receivables ({receivables.length})
            </button>
            <button
              type="button"
              onClick={() => setView('payables')}
              className={`px-4 py-1.5 rounded-lg text-xs font-bold border transition ${
                view === 'payables'
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              Outstanding Payables ({payables.length})
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-3">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Bill From Date
              </label>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Bill To Date
              </label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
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
                  placeholder={`Search ${view === 'receivables' ? 'customer' : 'supplier'} name or mobile...`}
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>
          </div>
        </div>
      }
      summaryCards={
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {BUCKETS.map((b) => (
              <div key={b.key} className={`rounded-xl border p-3.5 shadow-sm ${b.cardCls}`}>
                <p className="text-[11px] font-bold uppercase tracking-wider">{b.label}</p>
                <p className="text-lg font-bold mt-1">{fmtINR(bucketTotals[b.key] || 0)}</p>
                <p className="text-[11px] opacity-75 mt-0.5">
                  {grandTotal > 0
                    ? `${(((bucketTotals[b.key] || 0) / grandTotal) * 100).toFixed(1)}% of total`
                    : '0%'}
                </p>
              </div>
            ))}
          </div>

          <div
            className={`rounded-xl border px-4 py-3 flex items-center justify-between ${
              view === 'receivables'
                ? 'bg-amber-50/70 border-amber-200 text-amber-900'
                : 'bg-rose-50/70 border-rose-200 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-2 text-xs font-bold">
              <AlertTriangle className="w-4 h-4" />
              Total {view === 'receivables' ? 'Receivable' : 'Payable'} Outstanding Across{' '}
              {activeRows.length} {view === 'receivables' ? 'Customer(s)' : 'Supplier(s)'}
            </div>
            <span className="text-lg font-extrabold">{fmtINR(grandTotal)}</span>
          </div>
        </div>
      }
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
          </div>
        ) : activeRows.length === 0 ? (
          <div className="p-14 text-center">
            <AlertTriangle className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-700">
              No outstanding {view === 'receivables' ? 'receivables' : 'payables'} found
            </p>
            <p className="text-xs text-slate-500 mt-1">
              All pending balances in this filter have been settled.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                  <th className="px-3 py-2.5 border-r border-slate-200">
                    {view === 'receivables' ? 'Customer' : 'Supplier'}
                  </th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-center">Bills</th>
                  {BUCKETS.map((b) => (
                    <th key={b.key} className="px-3 py-2.5 border-r border-slate-200 text-right">
                      {b.label}
                    </th>
                  ))}
                  <th className="px-3 py-2.5 text-right">Total Outstanding</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {activeRows.map((r, i) => (
                  <tr key={`${r.partyName}-${i}`} className="hover:bg-slate-50/80">
                    <td className="px-3 py-2 border-r border-slate-200 font-semibold text-slate-900">
                      {r.partyId ? (
                        <Link
                          href={
                            view === 'receivables'
                              ? `/dashboard/reports/customers/customer-360?customerId=${r.partyId}`
                              : `/dashboard/reports/suppliers/supplier-360?supplierId=${r.partyId}`
                          }
                          className={
                            view === 'receivables'
                              ? 'text-blue-700 hover:underline'
                              : 'text-amber-700 hover:underline'
                          }
                        >
                          {r.partyName}
                        </Link>
                      ) : (
                        r.partyName
                      )}
                      {r.mobile && (
                        <span className="ml-1.5 text-[10px] font-normal text-slate-400">
                          ({r.mobile})
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-center font-medium text-slate-600">
                      {r.billCount}
                    </td>
                    {BUCKETS.map((b) => (
                      <td
                        key={b.key}
                        className={`px-3 py-2 border-r border-slate-200 text-right ${
                          (r[b.key] || 0) > 0 ? 'font-semibold text-slate-800' : 'text-slate-300'
                        }`}
                      >
                        {(r[b.key] || 0) > 0 ? fmtINR(r[b.key]) : '-'}
                      </td>
                    ))}
                    <td className="px-3 py-2 text-right font-bold text-slate-900">
                      {fmtINR(r.totalOutstanding)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
                  <td className="px-3 py-2.5 border-r border-slate-200">
                    Total ({activeRows.length})
                  </td>
                  <td className="px-3 py-2.5 border-r border-slate-200 text-center">
                    {activeRows.reduce((s, r) => s + Number(r.billCount || 0), 0)}
                  </td>
                  {BUCKETS.map((b) => (
                    <td key={b.key} className="px-3 py-2.5 border-r border-slate-200 text-right">
                      {fmtINR(bucketTotals[b.key] || 0)}
                    </td>
                  ))}
                  <td className="px-3 py-2.5 text-right text-rose-700">{fmtINR(grandTotal)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </DetailedReportShell>
  );
}
