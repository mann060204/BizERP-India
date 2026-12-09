'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import * as XLSX from 'xlsx';
import Topbar from '../../../../../components/layout/Topbar';
import { upiReconciliationApi, UPI_APP_OPTIONS } from '../../../../../lib/erp-api';
import { exportReportExcel, exportReportPDF, fmtINR, ExportColumn } from '../../../../../lib/report-export';
import {
  Smartphone,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Upload,
  FileSpreadsheet,
  Printer,
  FileText,
  Search,
  RefreshCw,
  Check,
  X,
  Pencil,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import toast from 'react-hot-toast';

function fmtDateTime(val?: string | Date): string {
  if (!val) return '-';
  const d = new Date(val);
  if (isNaN(d.getTime())) return '-';
  const datePart = d.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const timePart = d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
  return `${datePart} ${timePart}`;
}

export default function UpiReconciliationReportPage() {
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<any>({
    totalUpiReceived: 0,
    totalTransactions: 0,
    bankMatchedAmount: 0,
    bankMatchedCount: 0,
    pendingCheckAmount: 0,
    pendingCheckCount: 0,
  });
  const [transactions, setTransactions] = useState<any[]>([]);
  const [statements, setStatements] = useState<any[]>([]);
  const [filterOptions, setFilterOptions] = useState<{ upiAccounts: string[]; staffMembers: string[] }>({
    upiAccounts: UPI_APP_OPTIONS,
    staffMembers: [],
  });

  // Filters
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [upiAccount, setUpiAccount] = useState('ALL');
  const [staffName, setStaffName] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [customerName, setCustomerName] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');

  // Bank statement import
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const [importAccountLabel, setImportAccountLabel] = useState('Shop QR');

  // Edit UTR Modal
  const [editingPayment, setEditingPayment] = useState<any>(null);
  const [editUtr, setEditUtr] = useState('');
  const [editUpiApp, setEditUpiApp] = useState('Shop QR');
  const [editNotes, setEditNotes] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await upiReconciliationApi.report({
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        upiAccount: upiAccount !== 'ALL' ? upiAccount : undefined,
        staffName: staffName !== 'ALL' ? staffName : undefined,
        status: status !== 'ALL' ? status : undefined,
        customerName: customerName.trim() || undefined,
        invoiceNumber: invoiceNumber.trim() || undefined,
        limit: 250,
      });
      setSummary(res.summary || {});
      setTransactions(res.transactions || []);
      setStatements(res.statements || []);
      if (res.filterOptions) setFilterOptions(res.filterOptions);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to load UPI reconciliation report');
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, upiAccount, staffName, status, customerName, invoiceNumber]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rawRows: any[] = XLSX.utils.sheet_to_json(sheet, { defval: '' });

      if (rawRows.length === 0) {
        toast.error('No rows found in uploaded bank statement');
        return;
      }

      const mapped = rawRows
        .map((r) => {
          const keys = Object.keys(r);
          const pick = (patterns: RegExp[]) => {
            const matchKey = keys.find((k) => patterns.some((p) => p.test(k.trim())));
            return matchKey ? r[matchKey] : '';
          };
          const rawDate = pick([/date/i, /txn.*dt/i, /value.*dt/i]);
          const rawDesc = String(pick([/desc/i, /narration/i, /particular/i, /remark/i, /detail/i]) || '');
          const rawUtr = String(pick([/utr/i, /ref/i, /txn.*id/i, /chq/i, /rrn/i]) || '');
          const rawCredit = pick([/credit/i, /deposit/i, /^cr$/i, /amount/i]);
          const rawAcct = String(pick([/account/i, /upi/i, /qr/i, /bank/i]) || importAccountLabel || 'Bank Statement');

          let parsedDate = rawDate;
          if (typeof rawDate === 'number' && rawDate > 20000) {
            const excelEpoch = new Date(Math.round((rawDate - 25569) * 86400 * 1000));
            parsedDate = excelEpoch.toISOString();
          }

          const amount = Number(String(rawCredit).replace(/[^0-9.-]/g, '')) || 0;
          return {
            transactionDate: parsedDate || new Date().toISOString(),
            utrNumber: rawUtr.trim(),
            description: rawDesc.trim(),
            amount,
            upiAccount: rawAcct.trim(),
          };
        })
        .filter((r) => r.amount > 0);

      if (mapped.length === 0) {
        toast.error('Could not find valid credit/amount rows in statement');
        return;
      }

      const result = await upiReconciliationApi.importStatement({
        rows: mapped,
        defaultUpiAccount: importAccountLabel,
      });
      toast.success(result.message || 'Statement imported');
      await loadReport();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to parse or import bank statement');
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleAction = async (
    action: 'confirm' | 'reject' | 'mark_matched' | 'mark_unmatched' | 'mark_pending',
    paymentId?: string,
    statementId?: string
  ) => {
    try {
      await upiReconciliationApi.match({ paymentId, statementId, action });
      toast.success(
        action === 'confirm' || action === 'mark_matched'
          ? 'Payment marked Matched'
          : action === 'reject'
          ? 'Suggestion rejected'
          : 'Status updated'
      );
      await loadReport();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to update reconciliation');
    }
  };

  const saveEditUtr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPayment) return;
    setSavingEdit(true);
    try {
      await upiReconciliationApi.updateDetails(editingPayment._id, {
        utrNumber: editUtr,
        upiApp: editUpiApp,
        notes: editNotes,
      });
      toast.success('UPI details updated');
      setEditingPayment(null);
      await loadReport();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to update details');
    } finally {
      setSavingEdit(false);
    }
  };

  const suggestedStatements = statements.filter((s) => s.status === 'Suggested' && s.suggestedPaymentId);

  const exportColumns: ExportColumn[] = [
    { label: 'Date & Time', getValue: (r) => fmtDateTime(r.paymentDate) },
    { label: 'Invoice / Receipt #', getValue: (r) => r.invoiceNumber || r.receiptNumber || '-' },
    { label: 'Customer Name', getValue: (r) => r.customerName || '-' },
    { label: 'UPI App / QR Account', getValue: (r) => r.upiAccountName || r.upiApp || 'Shop QR' },
    { label: 'UTR / Ref No', getValue: (r) => r.utrNumber || 'Not Entered' },
    { label: 'Amount (Rs)', getValue: (r) => Number(r.amount || 0).toFixed(2) },
    { label: 'Received By', getValue: (r) => r.receivedByName || 'Staff' },
    { label: 'Bank Match Status', getValue: (r) => r.reconciliationStatus || 'Pending Verification' },
  ];

  const handleExcel = () => {
    exportReportExcel(
      'UPI_Payment_Reconciliation_Report',
      'UPI Reconciliation',
      exportColumns,
      transactions,
      ['Total', `${transactions.length} txns`, '', '', '', Number(summary.totalUpiReceived || 0).toFixed(2), '', '']
    );
  };

  const handlePDF = () => {
    exportReportPDF(
      'UPI_Payment_Reconciliation_Report',
      'UPI Payment Reconciliation Report',
      `Total: Rs. ${Number(summary.totalUpiReceived || 0).toFixed(2)} | Matched: Rs. ${Number(summary.bankMatchedAmount || 0).toFixed(2)} | Pending: Rs. ${Number(summary.pendingCheckAmount || 0).toFixed(2)}`,
      exportColumns,
      transactions
    );
  };

  return (
    <div className="flex flex-col min-h-screen bg-slate-50">
      <Topbar title="UPI Payment Reconciliation" />

      <main className="flex-1 max-w-[1440px] mx-auto w-full p-5 space-y-5 print:p-0">
        {/* Header Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center">
                <Smartphone className="w-5 h-5" />
              </span>
              UPI Payment Report &amp; Bank Reconciliation
            </h2>
            <p className="text-slate-500 text-sm mt-1">
              Track GPay, PhonePe, Paytm &amp; Shop QR collections and match with bank statement UTRs.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <select
              value={importAccountLabel}
              onChange={(e) => setImportAccountLabel(e.target.value)}
              className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700"
              title="Default UPI Account for imported rows"
            >
              {UPI_APP_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  Import as: {opt}
                </option>
              ))}
            </select>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              type="button"
              disabled={importing}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition disabled:opacity-60"
            >
              {importing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              Import Bank Statement (CSV/Excel)
            </button>
            <button
              type="button"
              onClick={handleExcel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition"
            >
              <FileSpreadsheet className="w-4 h-4" /> Excel
            </button>
            <button
              type="button"
              onClick={handlePDF}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold transition"
            >
              <FileText className="w-4 h-4" /> PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold transition"
            >
              <Printer className="w-4 h-4" /> Print
            </button>
          </div>
        </div>

        {/* 4 Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="glass rounded-2xl p-4 border border-slate-200">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Total UPI Received</span>
              <Smartphone className="w-4 h-4 text-indigo-600" />
            </div>
            <p className="text-2xl font-extrabold text-slate-900 mt-1">{fmtINR(summary.totalUpiReceived)}</p>
            <p className="text-xs text-slate-500 mt-0.5">Filtered UPI collections</p>
          </div>

          <div className="glass rounded-2xl p-4 border border-slate-200">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Total Transactions</span>
              <RefreshCw className="w-4 h-4 text-blue-600" />
            </div>
            <p className="text-2xl font-extrabold text-blue-700 mt-1">{summary.totalTransactions || 0}</p>
            <p className="text-xs text-slate-500 mt-0.5">Recorded UPI receipts</p>
          </div>

          <div className="glass rounded-2xl p-4 border border-emerald-200 bg-emerald-50/40">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">Bank Matched</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            </div>
            <p className="text-2xl font-extrabold text-emerald-700 mt-1">{fmtINR(summary.bankMatchedAmount)}</p>
            <p className="text-xs text-emerald-700/80 mt-0.5">{summary.bankMatchedCount || 0} transaction(s) verified</p>
          </div>

          <div className="glass rounded-2xl p-4 border border-amber-200 bg-amber-50/40">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-800">Pending Check</span>
              <Clock className="w-4 h-4 text-amber-600" />
            </div>
            <p className="text-2xl font-extrabold text-amber-800 mt-1">{fmtINR(summary.pendingCheckAmount)}</p>
            <p className="text-xs text-amber-800/80 mt-0.5">{summary.pendingCheckCount || 0} awaiting reconciliation</p>
          </div>
        </div>

        {/* Suggested Matches Queue */}
        {suggestedStatements.length > 0 && (
          <div className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-4 space-y-3 print:hidden">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-indigo-950">
                  Suggested Bank Statement Matches ({suggestedStatements.length})
                </h3>
              </div>
              <span className="text-xs text-indigo-700 font-medium">
                Confirm or reject each match carefully — amount-only matches never auto-confirm.
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {suggestedStatements.map((s: any) => {
                const pmt = s.suggestedPaymentId;
                return (
                  <div key={s._id} className="bg-white rounded-xl border border-indigo-200 p-3 flex items-center justify-between gap-3 shadow-sm">
                    <div className="min-w-0 space-y-1 text-xs">
                      <p className="font-bold text-slate-900 truncate">
                        Bank: {fmtINR(s.amount)} • {s.utrNumber ? `UTR ${s.utrNumber}` : 'No UTR'} ({fmtDateTime(s.transactionDate).split(' ')[0]})
                      </p>
                      <p className="text-slate-600 truncate">
                        Matches: <span className="font-semibold text-indigo-700">{pmt?.invoiceNumber || pmt?.receiptNumber || 'Receipt'}</span> — {pmt?.customerName} ({fmtINR(pmt?.amount)})
                      </p>
                      <p className="text-[11px] font-medium text-amber-700">{s.suggestionReason}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleAction('confirm', pmt?._id, s._id)}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5" /> Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAction('reject', undefined, s._id)}
                        className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold inline-flex items-center gap-1"
                      >
                        <X className="w-3.5 h-3.5" /> Reject
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Filters */}
        <div className="glass rounded-2xl p-4 border border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3 items-end print:hidden">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">From Date</label>
            <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="erp-input w-full rounded-lg py-1.5" />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">To Date</label>
            <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="erp-input w-full rounded-lg py-1.5" />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">UPI Account / QR</label>
            <select value={upiAccount} onChange={(e) => setUpiAccount(e.target.value)} className="erp-input w-full rounded-lg py-1.5">
              <option value="ALL">All UPI Accounts</option>
              {filterOptions.upiAccounts.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">Staff Member</label>
            <select value={staffName} onChange={(e) => setStaffName(e.target.value)} className="erp-input w-full rounded-lg py-1.5">
              <option value="ALL">All Staff</option>
              {filterOptions.staffMembers.map((st) => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">Match Status</label>
            <select value={status} onChange={(e) => setStatus(e.target.value)} className="erp-input w-full rounded-lg py-1.5">
              <option value="ALL">All Statuses</option>
              <option value="Matched">Matched</option>
              <option value="Pending Verification">Pending Verification</option>
              <option value="Unmatched">Unmatched</option>
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">Customer</label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Customer name..."
                className="erp-input w-full pl-7 rounded-lg py-1.5"
              />
            </div>
          </div>
          <div className="flex gap-1.5 items-end">
            <div className="flex-1">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">Invoice / UTR</label>
              <input
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                placeholder="Bill # or UTR..."
                className="erp-input w-full rounded-lg py-1.5"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setDateFrom('');
                setDateTo('');
                setUpiAccount('ALL');
                setStaffName('ALL');
                setStatus('ALL');
                setCustomerName('');
                setInvoiceNumber('');
              }}
              className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600"
              title="Reset Filters"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Main Payment Report Table */}
        <div className="glass rounded-2xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="bg-slate-100/80 border-b border-slate-200 text-[11px] uppercase text-slate-600 font-bold">
                  <th className="px-4 py-3">Date &amp; Time</th>
                  <th className="px-4 py-3">Invoice / Receipt</th>
                  <th className="px-4 py-3">Customer Name</th>
                  <th className="px-4 py-3">UPI App / QR Account</th>
                  <th className="px-4 py-3">UTR / Ref Number</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Received By</th>
                  <th className="px-4 py-3 text-center">Bank Match Status</th>
                  <th className="px-4 py-3 text-center print:hidden">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {loading ? (
                  <tr>
                    <td colSpan={9} className="p-10 text-center text-slate-400">
                      <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2" /> Loading UPI transactions...
                    </td>
                  </tr>
                ) : transactions.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="p-12 text-center text-slate-400">
                      No UPI transactions found for the selected filters.
                    </td>
                  </tr>
                ) : (
                  transactions.map((row) => {
                    const st = row.reconciliationStatus || 'Pending Verification';
                    const badgeCls =
                      st === 'Matched'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : st === 'Unmatched'
                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200';
                    return (
                      <tr key={row._id} className="hover:bg-slate-50 transition">
                        <td className="px-4 py-3 whitespace-nowrap text-slate-600">{fmtDateTime(row.paymentDate)}</td>
                        <td className="px-4 py-3 font-mono font-semibold text-indigo-700">
                          {row.invoiceId ? (
                            <Link href={`/dashboard/sales/${row.invoiceId}/edit`} className="hover:underline">
                              {row.invoiceNumber || row.receiptNumber || '-'}
                            </Link>
                          ) : (
                            row.invoiceNumber || row.receiptNumber || '-'
                          )}
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {row.customerId ? (
                            <Link href={`/dashboard/reports/customers/customer-360?customerId=${row.customerId}`} className="hover:text-indigo-600 hover:underline">
                              {row.customerName}
                            </Link>
                          ) : (
                            row.customerName
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold">
                            {row.upiAccountName || row.upiApp || 'Shop QR'}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono">
                          {row.utrNumber ? (
                            <span className="text-slate-900 font-semibold">{row.utrNumber}</span>
                          ) : (
                            <span className="text-slate-400 italic">No UTR</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-slate-900">{fmtINR(row.amount)}</td>
                        <td className="px-4 py-3 text-slate-700">{row.receivedByName || 'Staff'}</td>
                        <td className="px-4 py-3 text-center">
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${badgeCls}`}>
                            {st}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center print:hidden">
                          <div className="inline-flex items-center gap-1">
                            {st !== 'Matched' && (
                              <button
                                type="button"
                                onClick={() => handleAction('mark_matched', row._id)}
                                className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                                title="Mark as Matched"
                              >
                                Match
                              </button>
                            )}
                            {st !== 'Unmatched' && (
                              <button
                                type="button"
                                onClick={() => handleAction('mark_unmatched', row._id)}
                                className="px-2 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold"
                                title="Mark Unmatched"
                              >
                                Unmatch
                              </button>
                            )}
                            {st === 'Unmatched' && (
                              <button
                                type="button"
                                onClick={() => handleAction('mark_pending', row._id)}
                                className="px-2 py-1 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-bold"
                              >
                                Pending
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setEditingPayment(row);
                                setEditUtr(row.utrNumber || '');
                                setEditUpiApp(row.upiApp || 'Shop QR');
                                setEditNotes(row.notes || '');
                              }}
                              className="p-1.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700"
                              title="Edit UTR / UPI App"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>

      {/* Edit UTR Modal */}
      {editingPayment && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <form onSubmit={saveEditUtr} className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200">
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Edit UPI Reference &amp; Account</h3>
              <button type="button" onClick={() => setEditingPayment(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-sm">
              <div className="text-xs text-slate-500">
                {editingPayment.invoiceNumber || 'Receipt'} • {editingPayment.customerName} • <strong className="text-slate-900">{fmtINR(editingPayment.amount)}</strong>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">UPI App / QR Account</label>
                <select value={editUpiApp} onChange={(e) => setEditUpiApp(e.target.value)} className="erp-input w-full rounded-xl py-2 text-sm">
                  {UPI_APP_OPTIONS.map((o) => (
                    <option key={o} value={o}>{o}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">UTR / Transaction Reference No.</label>
                <input
                  value={editUtr}
                  onChange={(e) => setEditUtr(e.target.value)}
                  placeholder="Enter full 12-digit UTR or last 4-6 digits"
                  className="erp-input w-full rounded-xl py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">Remarks / Notes</label>
                <textarea
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  rows={2}
                  className="erp-input w-full rounded-xl py-2 text-sm"
                />
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setEditingPayment(null)} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600">
                Cancel
              </button>
              <button type="submit" disabled={savingEdit} className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold">
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
