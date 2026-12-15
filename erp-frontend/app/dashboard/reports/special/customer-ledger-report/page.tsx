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

export default function CustomerLedgerReportPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [parties, setParties] = useState<{ _id: string; name: string; mobile?: string }[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const [customerId, setCustomerId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await reportsApi.getCustomerLedgerReport({
        customerId: customerId || undefined,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        search: search.trim() || undefined,
      });
      const payload = res.data?.data || {};
      setRows(payload.data || []);
      setSummary(payload.summary || null);
      if (Array.isArray(payload.parties)) setParties(payload.parties);
    } catch {
      toast.error('Failed to load Customer Ledger');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [customerId, fromDate, toDate, search]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const exportCols: ExportColumn[] = [
    { label: 'Date', getValue: (r) => fmtDate(r.date) },
    { label: 'Customer', getValue: (r) => r.partyName || '-' },
    { label: 'Invoice / Voucher No', getValue: (r) => r.voucherNumber || '-' },
    { label: 'Payment Details / Type', getValue: (r) => r.paymentDetails || '-' },
    { label: 'Particulars', getValue: (r) => r.particulars || '-' },
    { label: 'Debit (Rs)', getValue: (r) => Number(r.debit || 0).toFixed(2) },
    { label: 'Credit (Rs)', getValue: (r) => Number(r.credit || 0).toFixed(2) },
    { label: 'Running Balance (Rs)', getValue: (r) => Number(r.balance || 0).toFixed(2) },
  ];

  const handleExcel = () => {
    if (!rows.length) {
      toast.error('No ledger entries to export');
      return;
    }
    exportReportExcel('Customer_Ledger_Report', 'Customer Ledger', exportCols, rows, [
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
    const selectedParty = customerId ? parties.find((p) => p._id === customerId) : null;
    const label = selectedParty?.name || 'All Customers';
    exportReportPDF(
      'Customer_Ledger_Report',
      'Customer Account Ledger Statement',
      `Customer: ${label}${fromDate || toDate ? ` | Period: ${fromDate || 'Start'} to ${toDate || 'Today'}` : ''}`,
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
        ? { party: { kind: 'Customer', name: selectedParty.name, mobile: selectedParty.mobile } }
        : undefined
    );
  };

  return (
    <DetailedReportShell
      title="Customer Ledger Report"
      subtitle="Complete account statement with debit/credit transactions, invoice numbers, payment details, and running balance."
      badge="Customers"
      onExportExcel={handleExcel}
      onExportPDF={handlePDF}
      onRefresh={fetchReport}
      loading={loading}
      filters={
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <span className="px-3 py-1 rounded-lg text-xs font-bold bg-blue-600 text-white">
                Customer Ledger
              </span>
              <Link
                href="/dashboard/reports/special/supplier-ledger-report"
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold bg-slate-100 text-slate-700 hover:bg-amber-50 hover:text-amber-800 transition"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" /> Switch to Supplier Ledger
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-4">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Select Customer
              </label>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-900 bg-white focus:outline-none focus:border-blue-500"
              >
                <option value="">All Customers ({parties.length})</option>
                {parties.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name} {c.mobile ? `(${c.mobile})` : ''}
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
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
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
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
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
                  placeholder="Search invoice no, customer, payment mode..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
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
                Total Debit (Sales / Charges)
              </p>
              <p className="text-xl font-bold text-rose-700 mt-1">
                {fmtINR(summary.totalDebit || 0)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">
                Total Credit (Receipts)
              </p>
              <p className="text-xl font-bold text-emerald-700 mt-1">
                {fmtINR(summary.totalCredit || 0)}
              </p>
            </div>
            <div className="bg-white border border-blue-200 rounded-xl p-3.5 shadow-sm bg-blue-50/30">
              <p className="text-[11px] font-semibold uppercase text-blue-700">
                Outstanding / Closing Balance
              </p>
              <p className="text-xl font-bold text-blue-800 mt-1">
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
            <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
          </div>
        ) : rows.length === 0 ? (
          <div className="p-14 text-center">
            <BookOpen className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-700">No ledger transactions found</p>
            <p className="text-xs text-slate-500 mt-1">
              Select another customer or adjust the date filter.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                  <th className="px-3 py-2.5 border-r border-slate-200">Date</th>
                  <th className="px-3 py-2.5 border-r border-slate-200">Customer</th>
                  <th className="px-3 py-2.5 border-r border-slate-200">Invoice / Voucher No</th>
                  <th className="px-3 py-2.5 border-r border-slate-200">Payment Details</th>
                  <th className="px-3 py-2.5 border-r border-slate-200">Particulars</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-right">Debit (₹)</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-right">Credit (₹)</th>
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
                      {r.customerId ? (
                        <Link
                          href={`/dashboard/reports/customers/customer-360?customerId=${r.customerId}`}
                          className="text-blue-700 hover:underline"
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
                    <td className="px-3 py-2 border-r border-slate-200 text-right font-semibold text-rose-700">
                      {r.debit > 0 ? fmtINR(r.debit) : '-'}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-right font-semibold text-emerald-700">
                      {r.credit > 0 ? fmtINR(r.credit) : '-'}
                    </td>
                    <td className="px-3 py-2 text-right font-bold text-slate-900">
                      {fmtINR(r.balance)}{' '}
                      <span className="text-[10px] font-semibold text-slate-500">
                        {r.balance >= 0 ? 'Dr' : 'Cr'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
                  <td colSpan={5} className="px-3 py-2.5 text-right border-r border-slate-200">
                    Period Totals &amp; Closing Outstanding
                  </td>
                  <td className="px-3 py-2.5 text-right border-r border-slate-200 text-rose-700">
                    {fmtINR(summary?.totalDebit || 0)}
                  </td>
                  <td className="px-3 py-2.5 text-right border-r border-slate-200 text-emerald-700">
                    {fmtINR(summary?.totalCredit || 0)}
                  </td>
                  <td className="px-3 py-2.5 text-right text-blue-800">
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
