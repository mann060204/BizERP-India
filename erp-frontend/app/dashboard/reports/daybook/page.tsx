'use client';
import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import DetailedReportShell from '../../../../components/reports/DetailedReportShell';
import MinimalChartCard from '../../../../components/reports/MinimalChartCard';
import { reportsApi } from '../../../../lib/erp-api';
import { getBillHref, getPartyHref } from '../../../../lib/report-utils';
import { exportReportExcel, exportReportPDF, fmtINR, ExportColumn } from '../../../../lib/report-export';
import { ArrowUpRight, ArrowDownRight, BookOpen } from 'lucide-react';
import toast from 'react-hot-toast';

export default function DaybookPage() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [targetDate, setTargetDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await reportsApi.daybook({ date: targetDate });
      setData(res.data || null);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to load daybook');
    } finally {
      setLoading(false);
    }
  }, [targetDate]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const rawTransactions: any[] = data?.transactions || [];

  const filtered = useMemo(() => {
    return rawTransactions.filter(t => {
      if (typeFilter !== 'ALL' && t.type !== typeFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hit =
          String(t.ref || '').toLowerCase().includes(q) ||
          String(t.party || '').toLowerCase().includes(q) ||
          String(t.mode || '').toLowerCase().includes(q) ||
          String(t.type || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [rawTransactions, typeFilter, search]);

  const totalInflow = useMemo(
    () => filtered.filter(t => t.type === 'Sale').reduce((s, t) => s + Number(t.received || 0), 0),
    [filtered]
  );
  const totalOutflow = useMemo(
    () => filtered.filter(t => t.type !== 'Sale').reduce((s, t) => s + Number(t.paid || 0), 0),
    [filtered]
  );
  const netCashFlow = totalInflow - totalOutflow;

  const chartData = useMemo(() => [
    { name: 'Sales Inflow', amount: totalInflow },
    { name: 'Purchase Outflow', amount: filtered.filter(t => t.type === 'Purchase').reduce((s, t) => s + Number(t.paid || 0), 0) },
    { name: 'Expense Outflow', amount: filtered.filter(t => t.type === 'Expense').reduce((s, t) => s + Number(t.paid || 0), 0) },
  ], [filtered, totalInflow]);

  const exportColumns: ExportColumn[] = [
    { label: 'Time', getValue: t => new Date(t.date).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) },
    { label: 'Type', getValue: t => t.type || '-' },
    { label: 'Reference', getValue: t => t.ref || '-' },
    { label: 'Party / Details', getValue: t => t.party || '-' },
    { label: 'Mode', getValue: t => t.mode || 'Cash' },
    { label: 'Inflow (Rs.)', getValue: t => (t.type === 'Sale' ? Number(t.received || 0).toFixed(2) : '0.00') },
    { label: 'Outflow (Rs.)', getValue: t => (t.type !== 'Sale' ? Number(t.paid || 0).toFixed(2) : '0.00') },
  ];

  const handleExcel = () => {
    exportReportExcel(
      `daybook-${targetDate}`,
      'Daybook',
      exportColumns,
      filtered,
      ['Total', `${filtered.length} entries`, '', '', '', totalInflow.toFixed(2), totalOutflow.toFixed(2)]
    );
  };

  const handlePDF = () => {
    exportReportPDF(
      `daybook-${targetDate}`,
      'Daily Daybook Ledger',
      `Date: ${targetDate} | Net Cash Flow: Rs. ${netCashFlow.toFixed(2)}`,
      exportColumns,
      filtered,
      ['Total', `${filtered.length} entries`, '', '', '', totalInflow.toFixed(2), totalOutflow.toFixed(2)]
    );
  };

  const typeColor: Record<string, string> = {
    Sale: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Purchase: 'bg-rose-50 text-rose-700 border-rose-200',
    Expense: 'bg-amber-50 text-amber-700 border-amber-200',
  };

  return (
    <DetailedReportShell
      title="Daybook Ledger"
      subtitle={`Chronological daily cash & voucher register for ${targetDate}`}
      badge="Daily Register"
      loading={loading}
      onRefresh={fetchReport}
      onExportExcel={handleExcel}
      onExportPDF={handlePDF}
      summaryCards={[
        { label: 'Total Receipts (Inflow)', value: fmtINR(totalInflow), sub: `${filtered.filter(t => t.type === 'Sale').length} sales`, tone: 'emerald' },
        { label: 'Total Payments (Outflow)', value: fmtINR(totalOutflow), sub: `${filtered.filter(t => t.type !== 'Sale').length} outflows`, tone: 'rose' },
        { label: 'Net Cash Flow', value: `${netCashFlow >= 0 ? '+' : '-'}${fmtINR(Math.abs(netCashFlow))}`, tone: netCashFlow >= 0 ? 'indigo' : 'rose' },
        { label: 'Transactions', value: String(filtered.length), tone: 'slate' },
      ]}
      filters={
        <div className="flex flex-wrap items-center gap-3 w-full">
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs">
            <span className="text-slate-400 font-semibold">Date</span>
            <input type="date" value={targetDate} onChange={e => setTargetDate(e.target.value)} className="bg-transparent text-slate-700 font-medium focus:outline-none" />
          </div>
          <select
            value={typeFilter}
            onChange={e => setTypeFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-orange-300"
          >
            <option value="ALL">All Types</option>
            <option value="Sale">Sales Only</option>
            <option value="Purchase">Purchases Only</option>
            <option value="Expense">Expenses Only</option>
          </select>
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search voucher no, party, payment mode..."
            className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-300"
          />
        </div>
      }
    >
      <div className="space-y-4">
        {filtered.length > 0 && (
          <MinimalChartCard
            title="Daily Inflow vs Outflow Split"
            data={chartData}
            xKey="name"
            series={[{ key: 'amount', label: 'Amount', color: '#4f46e5' }]}
            height={190}
            isCurrency
          />
        )}

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          {filtered.length === 0 ? (
            <div className="p-14 text-center">
              <BookOpen className="w-12 h-12 text-slate-300 mx-auto mb-3" />
              <p className="text-slate-800 font-semibold">No transactions on {targetDate}</p>
              <p className="text-slate-500 text-xs mt-1">Try selecting another date or clearing filters.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="text-left px-4 py-3">Time</th>
                    <th className="text-left px-4 py-3">Type</th>
                    <th className="text-left px-4 py-3">Reference</th>
                    <th className="text-left px-4 py-3">Party / Details</th>
                    <th className="text-left px-4 py-3">Mode</th>
                    <th className="text-right px-4 py-3">Inflow (+)</th>
                    <th className="text-right px-4 py-3">Outflow (-)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((t, idx) => {
                    const isInflow = t.type === 'Sale';
                    const billHref = getBillHref(t, 'ref');
                    const partyHref = t.type === 'Sale' || t.type === 'Purchase' ? getPartyHref(t, 'party') : null;
                    return (
                      <tr key={idx} className="hover:bg-slate-50/80 transition">
                        <td className="px-4 py-3 text-slate-500 text-xs whitespace-nowrap">
                          {new Date(t.date).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-medium ${typeColor[t.type] || 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                            {isInflow ? <ArrowDownRight className="w-3 h-3" /> : <ArrowUpRight className="w-3 h-3" />}
                            {t.type}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs">
                          {billHref ? (
                            <Link href={billHref} className="font-semibold text-indigo-600 hover:text-indigo-800 hover:underline">
                              {t.ref || '-'}
                            </Link>
                          ) : (
                            t.ref || '-'
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-900 font-medium">
                          {partyHref ? (
                            <Link href={partyHref} className="text-indigo-600 hover:text-indigo-800 hover:underline" title="Open 360° Report">
                              {t.party}
                            </Link>
                          ) : (
                            t.party || '-'
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-500 text-xs">{t.mode || 'Cash'}</td>
                        <td className="px-4 py-3 text-right font-semibold text-emerald-600">
                          {isInflow ? fmtINR(Number(t.received || 0)) : '-'}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-rose-600">
                          {!isInflow ? fmtINR(Number(t.paid || 0)) : '-'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="border-t-2 border-slate-300 bg-slate-50 font-bold text-slate-800">
                  <tr>
                    <td colSpan={5} className="px-4 py-3 text-xs uppercase tracking-wider">
                      Total ({filtered.length} transactions)
                    </td>
                    <td className="px-4 py-3 text-right text-emerald-700">{fmtINR(totalInflow)}</td>
                    <td className="px-4 py-3 text-right text-rose-700">{fmtINR(totalOutflow)}</td>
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
