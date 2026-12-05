'use client';
import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import DetailedReportShell from '../../../../components/reports/DetailedReportShell';
import MinimalChartCard from '../../../../components/reports/MinimalChartCard';
import { accountsApi } from '../../../../lib/erp-api';
import api from '../../../../lib/api';
import { getBillHref } from '../../../../lib/report-utils';
import { exportReportExcel, exportReportPDF, fmtINR, fmtDate, getMonthDateRange, ExportColumn } from '../../../../lib/report-export';
import { Banknote, Building2 } from 'lucide-react';
import toast from 'react-hot-toast';

interface Account {
  _id: string;
  name: string;
  type: string;
  bankName?: string;
  currentBalance: number;
  balanceType: 'Dr' | 'Cr';
}

interface LedgerEntry {
  _id: string;
  date: string;
  description: string;
  debit: number;
  credit: number;
  closingBalance: number;
  voucherType: string;
  voucherNo: string;
  referenceType: string;
}

const VOUCHER_COLORS: Record<string, string> = {
  Receipt: 'text-emerald-700 bg-emerald-50 border-emerald-200',
  Payment: 'text-rose-700 bg-rose-50 border-rose-200',
  Expense: 'text-amber-700 bg-amber-50 border-amber-200',
  Sale: 'text-indigo-700 bg-indigo-50 border-indigo-200',
  Purchase: 'text-purple-700 bg-purple-50 border-purple-200',
  Opening: 'text-slate-600 bg-slate-50 border-slate-200',
};

export default function LedgerReportPage() {
  const defaultRange = useMemo(() => getMonthDateRange(), []);
  const [activeTab, setActiveTab] = useState<'CASH' | 'BANK'>('CASH');
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [fromDate, setFromDate] = useState(defaultRange.fromDate);
  const [toDate, setToDate] = useState(defaultRange.toDate);
  const [search, setSearch] = useState('');

  const loadAccounts = useCallback(async () => {
    setLoadingAccounts(true);
    try {
      const res = await accountsApi.list({ type: activeTab === 'CASH' ? 'Cash' : 'Bank' });
      const accts: Account[] = res.accounts || [];
      setAccounts(accts);
      if (accts.length > 0) {
        setSelectedAccountId(accts[0]._id);
      } else {
        setSelectedAccountId('');
        setEntries([]);
      }
    } catch {
      toast.error('Failed to load accounts');
    } finally {
      setLoadingAccounts(false);
    }
  }, [activeTab]);

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  const loadLedger = useCallback(async () => {
    if (!selectedAccountId) {
      setEntries([]);
      return;
    }
    setLoading(true);
    try {
      const res = await api.get(`/accounts/${selectedAccountId}/ledger`, {
        params: { from: fromDate, to: toDate, limit: 500 },
      });
      setEntries(res.data.ledger || res.data.entries || []);
    } catch {
      toast.error('Failed to load ledger');
      setEntries([]);
    } finally {
      setLoading(false);
    }
  }, [selectedAccountId, fromDate, toDate]);

  useEffect(() => {
    if (selectedAccountId) loadLedger();
  }, [selectedAccountId, loadLedger]);

  const selectedAccount = useMemo(
    () => accounts.find(a => a._id === selectedAccountId),
    [accounts, selectedAccountId]
  );

  const filtered = useMemo(() => {
    if (!search.trim()) return entries;
    const q = search.toLowerCase();
    return entries.filter(
      e =>
        String(e.description || '').toLowerCase().includes(q) ||
        String(e.voucherType || '').toLowerCase().includes(q) ||
        String(e.voucherNo || '').toLowerCase().includes(q)
    );
  }, [entries, search]);

  const totalDebits = useMemo(() => filtered.reduce((s, e) => s + Number(e.debit || 0), 0), [filtered]);
  const totalCredits = useMemo(() => filtered.reduce((s, e) => s + Number(e.credit || 0), 0), [filtered]);
  const netFlow = totalDebits - totalCredits;

  const chartData = useMemo(() => {
    const map = new Map<string, { date: string; debit: number; credit: number }>();
    filtered.forEach(e => {
      const key = fmtDate(e.date);
      const cur = map.get(key) || { date: key, debit: 0, credit: 0 };
      cur.debit += Number(e.debit || 0);
      cur.credit += Number(e.credit || 0);
      map.set(key, cur);
    });
    return Array.from(map.values()).slice(-12);
  }, [filtered]);

  const exportColumns: ExportColumn[] = [
    { label: 'Date', getValue: e => fmtDate(e.date) },
    { label: 'Description', getValue: e => e.description || '-' },
    { label: 'Voucher Type', getValue: e => e.voucherType || '-' },
    { label: 'Voucher No', getValue: e => e.voucherNo || '-' },
    { label: 'In (Dr)', getValue: e => Number(e.debit || 0).toFixed(2) },
    { label: 'Out (Cr)', getValue: e => Number(e.credit || 0).toFixed(2) },
    { label: 'Balance', getValue: e => Number(e.closingBalance || 0).toFixed(2) },
  ];

  const handleExcel = () => {
    const name = selectedAccount?.name || 'cash-bank-ledger';
    exportReportExcel(
      `${name}-${fromDate}-to-${toDate}`,
      'Account Ledger',
      exportColumns,
      filtered,
      ['Total', `${filtered.length} entries`, '', '', totalDebits.toFixed(2), totalCredits.toFixed(2), netFlow.toFixed(2)]
    );
  };

  const handlePDF = () => {
    const name = selectedAccount?.name || 'Cash & Bank Ledger';
    exportReportPDF(
      `ledger-${fromDate}-to-${toDate}`,
      `${name} — Account Statement`,
      `Period: ${fromDate} to ${toDate} | Net Flow: Rs. ${netFlow.toFixed(2)}`,
      exportColumns,
      filtered,
      ['Total', `${filtered.length} entries`, '', '', totalDebits.toFixed(2), totalCredits.toFixed(2), netFlow.toFixed(2)]
    );
  };

  return (
    <DetailedReportShell
      title="Cash & Bank Ledger"
      subtitle={`${selectedAccount?.name || 'Select account'} (${fromDate} to ${toDate})`}
      badge="Accounts Ledger"
      loading={loading || loadingAccounts}
      onRefresh={loadLedger}
      onExportExcel={handleExcel}
      onExportPDF={handlePDF}
      summaryCards={[
        {
          label: 'Current Balance',
          value: fmtINR(Math.abs(selectedAccount?.currentBalance ?? 0)),
          sub: selectedAccount ? `${selectedAccount.balanceType === 'Dr' ? 'Debit' : 'Credit'} balance` : 'No account selected',
          tone: (selectedAccount?.currentBalance ?? 0) >= 0 ? 'emerald' : 'rose',
        },
        { label: 'Total In (Receipts / Dr)', value: fmtINR(totalDebits), tone: 'emerald' },
        { label: 'Total Out (Payments / Cr)', value: fmtINR(totalCredits), tone: 'rose' },
        { label: 'Net Flow (Period)', value: `${netFlow >= 0 ? '+' : '-'}${fmtINR(Math.abs(netFlow))}`, sub: `${filtered.length} entries`, tone: netFlow >= 0 ? 'indigo' : 'rose' },
      ]}
      filters={
        <div className="flex flex-wrap items-center gap-3 w-full">
          <div className="inline-flex bg-slate-100 rounded-lg p-0.5 border border-slate-200">
            {(['CASH', 'BANK'] as const).map(tab => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition ${
                  activeTab === tab ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                {tab === 'CASH' ? <Banknote className="w-3.5 h-3.5 text-emerald-600" /> : <Building2 className="w-3.5 h-3.5 text-indigo-600" />}
                {tab === 'CASH' ? 'Cash' : 'Bank'}
              </button>
            ))}
          </div>

          <select
            value={selectedAccountId}
            onChange={e => setSelectedAccountId(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 min-w-[190px] focus:outline-none focus:border-orange-300"
          >
            {loadingAccounts ? (
              <option>Loading accounts...</option>
            ) : accounts.length === 0 ? (
              <option>No {activeTab === 'CASH' ? 'Cash' : 'Bank'} accounts</option>
            ) : (
              accounts.map(a => (
                <option key={a._id} value={a._id}>
                  {a.name}{a.bankName ? ` — ${a.bankName}` : ''}
                </option>
              ))
            )}
          </select>

          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs">
            <span className="text-slate-400 font-semibold">From</span>
            <input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)} className="bg-transparent text-slate-700 font-medium focus:outline-none" />
            <span className="text-slate-300">-</span>
            <span className="text-slate-400 font-semibold">To</span>
            <input type="date" value={toDate} onChange={e => setToDate(e.target.value)} className="bg-transparent text-slate-700 font-medium focus:outline-none" />
          </div>

          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search description, voucher..."
            className="flex-1 min-w-[180px] px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-300"
          />
        </div>
      }
    >
      <div className="space-y-4">
        {chartData.length > 0 && (
          <MinimalChartCard
            title="Cash / Bank Inflow vs Outflow Trend"
            data={chartData}
            xKey="date"
            series={[
              { key: 'debit', label: 'In (Dr)', color: '#10b981' },
              { key: 'credit', label: 'Out (Cr)', color: '#f43f5e' },
            ]}
            height={190}
            isCurrency
          />
        )}

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          {filtered.length === 0 ? (
            <div className="py-14 text-center text-slate-400 text-sm">
              <Banknote className="w-10 h-10 mx-auto mb-3 text-slate-200" />
              <p>No ledger entries found for this period.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="text-left px-4 py-3">Date</th>
                    <th className="text-left px-4 py-3">Description</th>
                    <th className="text-center px-4 py-3">Voucher Type</th>
                    <th className="text-right px-4 py-3">In (Dr)</th>
                    <th className="text-right px-4 py-3">Out (Cr)</th>
                    <th className="text-right px-4 py-3">Running Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((entry, i) => {
                    const billHref = getBillHref(entry);
                    return (
                      <tr key={entry._id || i} className="hover:bg-slate-50/80 transition">
                        <td className="px-4 py-3 text-slate-500 text-xs whitespace-nowrap">{fmtDate(entry.date)}</td>
                        <td className="px-4 py-3 text-slate-800">
                          {billHref ? (
                            <Link href={billHref} className="text-indigo-600 hover:text-indigo-800 hover:underline font-medium">
                              {entry.description}
                            </Link>
                          ) : (
                            entry.description
                          )}
                        </td>
                        <td className="px-4 py-3 text-center">
                          {entry.voucherType ? (
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${VOUCHER_COLORS[entry.voucherType] || 'text-slate-500 bg-slate-50 border-slate-200'}`}>
                              {entry.voucherType}
                            </span>
                          ) : '-'}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-emerald-600">
                          {entry.debit > 0 ? fmtINR(entry.debit) : '-'}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-rose-600">
                          {entry.credit > 0 ? fmtINR(entry.credit) : '-'}
                        </td>
                        <td className={`px-4 py-3 text-right font-bold ${(entry.closingBalance ?? 0) >= 0 ? 'text-slate-900' : 'text-rose-600'}`}>
                          {entry.closingBalance !== undefined ? fmtINR(Math.abs(entry.closingBalance)) : '-'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="border-t-2 border-slate-300 bg-slate-50 font-bold text-slate-800">
                  <tr>
                    <td colSpan={3} className="px-4 py-3 text-xs uppercase tracking-wider">
                      Period Total ({filtered.length} entries)
                    </td>
                    <td className="px-4 py-3 text-right text-emerald-700">{fmtINR(totalDebits)}</td>
                    <td className="px-4 py-3 text-right text-rose-700">{fmtINR(totalCredits)}</td>
                    <td className={`px-4 py-3 text-right ${netFlow >= 0 ? 'text-indigo-700' : 'text-rose-700'}`}>
                      {netFlow >= 0 ? '+' : '-'}{fmtINR(Math.abs(netFlow))}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      </div>
    </DetailedReportShell>
  );
}
