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
import { Search, Loader2, Landmark, ArrowRightLeft, Building2 } from 'lucide-react';
import toast from 'react-hot-toast';

interface BankAccountSummary {
  _id: string;
  name: string;
  bankName?: string;
  accountNumber?: string;
  isDefaultUpi?: boolean;
  isDefaultNeft?: boolean;
  isDefaultCheque?: boolean;
  openingBalance: number;
  totalDeposits: number;
  totalWithdrawals: number;
  closingBalance: number;
  txCount: number;
}

export default function BankLedgerStatementPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<BankAccountSummary[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const [accountId, setAccountId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await reportsApi.getBankLedgerDetailed({
        accountId: accountId || undefined,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        search: search.trim() || undefined,
      });
      const payload = res.data?.data || {};
      setRows(payload.data || []);
      setSummary(payload.summary || null);
      if (Array.isArray(payload.accounts)) setAccounts(payload.accounts);
    } catch {
      toast.error('Failed to load Bank Account Ledger Statement');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [accountId, fromDate, toDate, search]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const selectedAccount = accountId ? accounts.find((a) => a._id === accountId) || null : null;

  const exportCols: ExportColumn[] = [
    { label: 'Date', getValue: (r) => fmtDate(r.date) },
    {
      label: 'Bank Account',
      getValue: (r) =>
        `${r.accountName || '-'}${r.accountNumber ? ` (${r.accountNumber})` : ''}`,
    },
    { label: 'Voucher / Ref', getValue: (r) => `${r.voucherType || ''} ${r.voucherNo || ''}`.trim() || '-' },
    { label: 'Party / Ref', getValue: (r) => r.partyName || '-' },
    { label: 'Particulars', getValue: (r) => r.description || '-' },
    { label: 'Deposit / Debit (Rs)', getValue: (r) => Number(r.deposit || 0).toFixed(2) },
    { label: 'Withdrawal / Credit (Rs)', getValue: (r) => Number(r.withdrawal || 0).toFixed(2) },
    { label: 'Running Balance (Rs)', getValue: (r) => Number(r.balance || 0).toFixed(2) },
  ];

  const handleExcel = () => {
    if (!rows.length && !summary) {
      toast.error('No bank ledger entries to export');
      return;
    }
    const baseName = selectedAccount
      ? `Bank_Statement_${selectedAccount.name.replace(/[^a-zA-Z0-9]+/g, '_')}`
      : 'All_Bank_Accounts_Statement';
    exportReportExcel(baseName, 'Bank Ledger Statement', exportCols, rows, [
      'CLOSING',
      selectedAccount ? selectedAccount.name : `All Banks (${accounts.length})`,
      '',
      '',
      `Opening B/F: ${fmtINR(summary?.openingBalance || 0)}`,
      Number(summary?.totalDeposits || 0).toFixed(2),
      Number(summary?.totalWithdrawals || 0).toFixed(2),
      Number(summary?.closingBalance || 0).toFixed(2),
    ]);
  };

  const handlePDF = () => {
    const label = selectedAccount
      ? `${selectedAccount.name}${selectedAccount.accountNumber ? ` (${selectedAccount.accountNumber})` : ''}`
      : `All Bank Accounts (${accounts.length})`;
    exportReportPDF(
      selectedAccount
        ? `Bank_Statement_${selectedAccount.name.replace(/[^a-zA-Z0-9]+/g, '_')}`
        : 'All_Bank_Accounts_Statement',
      'Bank Account Ledger Statement',
      `Bank: ${label}${fromDate || toDate ? ` | Period: ${fromDate || 'Start'} to ${toDate || 'Today'}` : ''}`,
      exportCols,
      rows,
      [
        'TOTAL',
        '',
        '',
        '',
        `Opening B/F: ${fmtINR(summary?.openingBalance || 0)}`,
        fmtINR(summary?.totalDeposits || 0),
        fmtINR(summary?.totalWithdrawals || 0),
        fmtINR(summary?.closingBalance || 0),
      ]
    );
  };

  return (
    <DetailedReportShell
      title="Bank Account Ledger Statement"
      subtitle="All bank account-wise ledger statements with deposits, withdrawals, opening B/F, and running balance."
      badge="Financials"
      onExportExcel={handleExcel}
      onExportPDF={handlePDF}
      onRefresh={fetchReport}
      loading={loading}
      filters={
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-1 rounded-lg text-xs font-bold bg-teal-600 text-white">
                Bank Account Statement
              </span>
              <Link
                href="/dashboard/reports/financial/bank-book"
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold bg-slate-100 text-slate-700 hover:bg-teal-50 hover:text-teal-800 transition"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" /> Bank Book
              </Link>
              <Link
                href="/dashboard/reports/financial/general-ledger"
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold bg-slate-100 text-slate-700 hover:bg-teal-50 hover:text-teal-800 transition"
              >
                General Ledger
              </Link>
              <Link
                href="/dashboard/reports/financial/bank-reconciliation"
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold bg-slate-100 text-slate-700 hover:bg-teal-50 hover:text-teal-800 transition"
              >
                Bank Reconciliation
              </Link>
            </div>
            <Link
              href="/dashboard/accounts/Bank"
              className="text-xs font-semibold text-teal-700 hover:underline"
            >
              Manage Bank Accounts →
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-4">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Select Bank Account
              </label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-900 bg-white focus:outline-none focus:border-teal-500"
              >
                <option value="">All Bank Accounts ({accounts.length})</option>
                {accounts.map((a) => (
                  <option key={a._id} value={a._id}>
                    {a.name}
                    {a.bankName && a.bankName !== a.name ? ` — ${a.bankName}` : ''}
                    {a.accountNumber ? ` (${a.accountNumber})` : ''}
                    {' '}• Bal: {fmtINR(a.closingBalance)}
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
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-teal-500"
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
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-teal-500"
              />
            </div>

            <div className="md:col-span-4">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Search Statement
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search bank, voucher no, party, particulars..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-teal-500"
                />
              </div>
            </div>
          </div>

          {/* Bank Account-Wise Quick Cards */}
          {accounts.length > 0 && (
            <div className="pt-2">
              <div className="flex items-center justify-between mb-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-teal-600" />
                  Bank Account Summary ({accounts.length}) — Click a bank to open its statement
                </p>
                {accountId && (
                  <button
                    type="button"
                    onClick={() => setAccountId('')}
                    className="text-[11px] font-semibold text-teal-700 hover:underline"
                  >
                    Show All Banks
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
                {accounts.map((acc) => {
                  const isActive = accountId === acc._id;
                  return (
                    <button
                      key={acc._id}
                      type="button"
                      onClick={() => setAccountId(isActive ? '' : acc._id)}
                      className={`text-left rounded-xl border p-3 transition ${
                        isActive
                          ? 'border-teal-600 bg-teal-50/70 ring-1 ring-teal-500 shadow-sm'
                          : 'border-slate-200 bg-slate-50/60 hover:bg-white hover:border-teal-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">{acc.name}</p>
                          <p className="text-[10px] text-slate-500 truncate">
                            {acc.bankName && acc.bankName !== acc.name ? acc.bankName : 'Bank Account'}
                            {acc.accountNumber ? ` • ${acc.accountNumber}` : ''}
                          </p>
                        </div>
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600 shrink-0">
                          {acc.txCount} txn
                        </span>
                      </div>
                      <div className="mt-2 pt-2 border-t border-slate-200/80 grid grid-cols-3 gap-1 text-[10px]">
                        <div>
                          <span className="text-slate-400 block">Deposits</span>
                          <span className="font-semibold text-emerald-700">{fmtINR(acc.totalDeposits)}</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Withdrawals</span>
                          <span className="font-semibold text-rose-700">{fmtINR(acc.totalWithdrawals)}</span>
                        </div>
                        <div className="text-right">
                          <span className="text-slate-400 block">Closing</span>
                          <span className={`font-bold ${acc.closingBalance >= 0 ? 'text-teal-800' : 'text-rose-700'}`}>
                            {fmtINR(acc.closingBalance)}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      }
      summaryCards={
        summary && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Opening Balance B/F</p>
              <p className="text-xl font-bold text-slate-900 mt-1">
                {fmtINR(summary.openingBalance || 0)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">
                Total Deposits (Debit)
              </p>
              <p className="text-xl font-bold text-emerald-700 mt-1">
                {fmtINR(summary.totalDeposits || 0)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">
                Total Withdrawals (Credit)
              </p>
              <p className="text-xl font-bold text-rose-700 mt-1">
                {fmtINR(summary.totalWithdrawals || 0)}
              </p>
            </div>
            <div className="bg-white border border-teal-200 rounded-xl p-3.5 shadow-sm bg-teal-50/30">
              <p className="text-[11px] font-semibold uppercase text-teal-700">
                Closing Bank Balance
              </p>
              <p className="text-xl font-bold text-teal-800 mt-1">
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
            <Loader2 className="w-7 h-7 animate-spin text-teal-600" />
          </div>
        ) : accounts.length === 0 ? (
          <div className="p-14 text-center">
            <Landmark className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-700">No bank accounts found</p>
            <p className="text-xs text-slate-500 mt-1">
              Add a bank account under Accounts → Bank to track bank statements.
            </p>
          </div>
        ) : rows.length === 0 ? (
          <div className="p-14 text-center">
            <Landmark className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-700">No bank transactions in this period</p>
            <p className="text-xs text-slate-500 mt-1">
              Opening Balance: <span className="font-bold text-slate-800">{fmtINR(summary?.openingBalance || 0)}</span> • Closing Balance: <span className="font-bold text-teal-700">{fmtINR(summary?.closingBalance || 0)}</span>
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                  <th className="px-3 py-2.5 border-r border-slate-200">Date</th>
                  <th className="px-3 py-2.5 border-r border-slate-200">Bank Account</th>
                  <th className="px-3 py-2.5 border-r border-slate-200">Voucher / Type</th>
                  <th className="px-3 py-2.5 border-r border-slate-200">Party / Ref</th>
                  <th className="px-3 py-2.5 border-r border-slate-200">Particulars</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-right">Deposit / Dr (₹)</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-right">Withdrawal / Cr (₹)</th>
                  <th className="px-3 py-2.5 text-right">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {summary && (
                  <tr className="bg-slate-50/70 font-semibold text-slate-700">
                    <td colSpan={7} className="px-3 py-2 text-right border-r border-slate-200">
                      Opening Balance B/F
                    </td>
                    <td className="px-3 py-2 text-right font-bold text-slate-900">
                      {fmtINR(summary.openingBalance || 0)}{' '}
                      <span className="text-[10px] font-semibold text-slate-500">
                        {(summary.openingBalance || 0) >= 0 ? 'Dr' : 'Cr'}
                      </span>
                    </td>
                  </tr>
                )}
                {rows.map((r, i) => (
                  <tr key={r._id || i} className="hover:bg-slate-50/80">
                    <td className="px-3 py-2 border-r border-slate-200 whitespace-nowrap text-slate-600">
                      {fmtDate(r.date)}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200">
                      <button
                        type="button"
                        onClick={() => setAccountId(r.accountId)}
                        className="font-semibold text-teal-700 hover:underline text-left"
                        title="Filter statement to this bank"
                      >
                        {r.accountName}
                      </button>
                      {r.accountNumber && (
                        <div className="text-[10px] text-slate-400 font-mono">{r.accountNumber}</div>
                      )}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 whitespace-nowrap">
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 mr-1">
                        {r.voucherType}
                      </span>
                      {r.voucherNo && r.voucherNo !== '-' && (
                        <span className="font-medium text-indigo-700">{r.voucherNo}</span>
                      )}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-slate-600">
                      {r.partyName || '-'}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-slate-700">
                      {r.description}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-right font-semibold text-emerald-700">
                      {r.deposit > 0 ? fmtINR(r.deposit) : '-'}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-right font-semibold text-rose-700">
                      {r.withdrawal > 0 ? fmtINR(r.withdrawal) : '-'}
                    </td>
                    <td className="px-3 py-2 text-right font-bold text-slate-900 whitespace-nowrap">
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
                    Period Totals &amp; Closing Bank Balance
                  </td>
                  <td className="px-3 py-2.5 text-right border-r border-slate-200 text-emerald-700">
                    {fmtINR(summary?.totalDeposits || 0)}
                  </td>
                  <td className="px-3 py-2.5 text-right border-r border-slate-200 text-rose-700">
                    {fmtINR(summary?.totalWithdrawals || 0)}
                  </td>
                  <td className="px-3 py-2.5 text-right text-teal-800 whitespace-nowrap">
                    {fmtINR(summary?.closingBalance || 0)}{' '}
                    <span className="text-[10px] font-semibold text-teal-700">
                      {(summary?.closingBalance || 0) >= 0 ? 'Dr' : 'Cr'}
                    </span>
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
