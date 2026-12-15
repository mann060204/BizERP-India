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
import { Search, Loader2, BookOpen, ArrowRightLeft } from 'lucide-react';
import toast from 'react-hot-toast';

export default function SupplierLedgerReportPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [parties, setParties] = useState<{ _id: string; name: string; mobile?: string }[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const [supplierId, setSupplierId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await reportsApi.getSupplierLedgerReport({
        supplierId: supplierId || undefined,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        search: search.trim() || undefined,
      });
      const payload = res.data?.data || {};
      setRows(payload.data || []);
      setSummary(payload.summary || null);
      if (Array.isArray(payload.parties)) setParties(payload.parties);
    } catch {
      toast.error('Failed to load Supplier Ledger');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [supplierId, fromDate, toDate, search]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const exportCols: ExportColumn[] = [
    { label: 'Date', getValue: (r) => fmtDate(r.date) },
    { label: 'Supplier', getValue: (r) => r.partyName || '-' },
    { label: 'Bill / Voucher No', getValue: (r) => r.voucherNumber || '-' },
    { label: 'Payment Details / Type', getValue: (r) => r.paymentDetails || '-' },
    { label: 'Particulars', getValue: (r) => r.particulars || '-' },
    { label: 'Debit / Paid (Rs)', getValue: (r) => Number(r.debit || 0).toFixed(2) },
    { label: 'Credit / Purchases (Rs)', getValue: (r) => Number(r.credit || 0).toFixed(2) },
    { label: 'Running Balance (Rs)', getValue: (r) => Number(r.balance || 0).toFixed(2) },
  ];

  const handleExcel = () => {
    if (!rows.length) {
      toast.error('No ledger entries to export');
      return;
    }
    exportReportExcel('Supplier_Ledger_Report', 'Supplier Ledger', exportCols, rows, [
      'CLOSING',
      '',
      '',
      '',
      `Opening: ${fmtINR(summary?.openingBalance || 0)}`,
      Number(summary?.totalDebit || 0).toFixed(2),
      Number(summary?.totalCredit || 0).toFixed(2),
      Number(summary?.closingBalance || 0).toFixed(2),
    ]);
  };

  const handlePDF = () => {
    const selectedParty = supplierId ? parties.find((p) => p._id === supplierId) : null;
    const label = selectedParty?.name || 'All Suppliers';
    exportReportPDF(
      'Supplier_Ledger_Report',
      'Supplier Account Ledger Statement',
      `Supplier: ${label}${fromDate || toDate ? ` | Period: ${fromDate || 'Start'} to ${toDate || 'Today'}` : ''}`,
      exportCols,
      rows,
      [
        'TOTAL',
        '',
        '',
        '',
        `Opening: ${fmtINR(summary?.openingBalance || 0)}`,
        fmtINR(summary?.totalDebit || 0),
        fmtINR(summary?.totalCredit || 0),
        fmtINR(summary?.closingBalance || 0),
      ],
      selectedParty
        ? { party: { kind: 'Supplier', name: selectedParty.name, mobile: selectedParty.mobile } }
        : undefined
    );
  };

  return (
    <DetailedReportShell
      title="Supplier Ledger Report"
      subtitle="Complete supplier account statement showing purchases (credit), payments (debit), bill numbers, and running balance."
      badge="Suppliers"
      onExportExcel={handleExcel}
      onExportPDF={handlePDF}
      onRefresh={fetchReport}
      loading={loading}
      filters={
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Link
                href="/dashboard/reports/special/customer-ledger-report"
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold bg-slate-100 text-slate-700 hover:bg-blue-50 hover:text-blue-700 transition"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" /> Switch to Customer Ledger
              </Link>
              <span className="px-3 py-1 rounded-lg text-xs font-bold bg-amber-600 text-white">
                Supplier Ledger
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-4">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Select Supplier
              </label>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-900 bg-white focus:outline-none focus:border-amber-500"
              >
                <option value="">All Suppliers ({parties.length})</option>
                {parties.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name} {s.mobile ? `(${s.mobile})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                From Date
              </label>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                To Date
              </label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="md:col-span-4">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Search
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search bill no, supplier, payment details..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-amber-500"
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
              <p className="text-[11px] font-semibold uppercase text-slate-500">Opening Balance</p>
              <p className="text-xl font-bold text-slate-900 mt-1">
                {fmtINR(summary.openingBalance || 0)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">
                Purchases (Credit)
              </p>
              <p className="text-xl font-bold text-rose-700 mt-1">
                {fmtINR(summary.purchases ?? summary.totalCredit ?? 0)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">
                Payments (Debit)
              </p>
              <p className="text-xl font-bold text-emerald-700 mt-1">
                {fmtINR(summary.payments ?? summary.totalDebit ?? 0)}
              </p>
            </div>
            <div className="bg-white border border-amber-200 rounded-xl p-3.5 shadow-sm bg-amber-50/30">
              <p className="text-[11px] font-semibold uppercase text-amber-700">
                Outstanding / Closing Payable
              </p>
              <p className="text-xl font-bold text-amber-800 mt-1">
                {fmtINR(summary.closingBalance || 0)}
              </p>
            </div>
          </div>
        )
      }
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-7 h-7 animate-spin text-amber-600" />
          </div>
        ) : rows.length === 0 ? (
          <div className="p-14 text-center">
            <BookOpen className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-700">No supplier ledger entries found</p>
            <p className="text-xs text-slate-500 mt-1">
              Select another supplier or adjust the date filter.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                  <th className="px-3 py-2.5 border-r border-slate-200">Date</th>
                  <th className="px-3 py-2.5 border-r border-slate-200">Supplier</th>
                  <th className="px-3 py-2.5 border-r border-slate-200">Bill / Voucher No</th>
                  <th className="px-3 py-2.5 border-r border-slate-200">Payment Details</th>
                  <th className="px-3 py-2.5 border-r border-slate-200">Particulars</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-right">Debit (Paid)</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-right">Credit (Billed)</th>
                  <th className="px-3 py-2.5 text-right">Running Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {summary && (
                  <tr className="bg-slate-50/70 font-semibold text-slate-700">
                    <td colSpan={7} className="px-3 py-2 text-right border-r border-slate-200">
                      Opening Balance B/F
                    </td>
                    <td className="px-3 py-2 text-right font-bold text-slate-900">
                      {fmtINR(summary.openingBalance || 0)}
                    </td>
                  </tr>
                )}
                {rows.map((r, i) => (
                  <tr key={r._id || i} className="hover:bg-slate-50/80">
                    <td className="px-3 py-2 border-r border-slate-200 whitespace-nowrap text-slate-600">
                      {fmtDate(r.date)}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 font-semibold text-slate-900">
                      {r.supplierId ? (
                        <Link
                          href={`/dashboard/reports/suppliers/supplier-360?supplierId=${r.supplierId}`}
                          className="text-amber-700 hover:underline"
                        >
                          {r.partyName}
                        </Link>
                      ) : (
                        r.partyName
                      )}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 font-medium text-indigo-700">
                      {r.voucherNumber}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-slate-600">
                      {r.paymentDetails}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-slate-700">
                      {r.particulars}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-right font-semibold text-emerald-700">
                      {r.debit > 0 ? fmtINR(r.debit) : '-'}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-right font-semibold text-rose-700">
                      {r.credit > 0 ? fmtINR(r.credit) : '-'}
                    </td>
                    <td className="px-3 py-2 text-right font-bold text-slate-900">
                      {fmtINR(r.balance)}{' '}
                      <span className="text-[10px] font-semibold text-slate-500">
                        {r.balance >= 0 ? 'Cr' : 'Dr'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
                  <td colSpan={5} className="px-3 py-2.5 text-right border-r border-slate-200">
                    Period Totals &amp; Closing Payable
                  </td>
                  <td className="px-3 py-2.5 text-right border-r border-slate-200 text-emerald-700">
                    {fmtINR(summary?.totalDebit || 0)}
                  </td>
                  <td className="px-3 py-2.5 text-right border-r border-slate-200 text-rose-700">
                    {fmtINR(summary?.totalCredit || 0)}
                  </td>
                  <td className="px-3 py-2.5 text-right text-amber-800">
                    {fmtINR(summary?.closingBalance || 0)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </DetailedReportShell>
  );
}
