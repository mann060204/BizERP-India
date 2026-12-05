'use client';
import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import DetailedReportShell from '../../../../../components/reports/DetailedReportShell';
import MinimalChartCard from '../../../../../components/reports/MinimalChartCard';
import { reportsApi } from '../../../../../lib/erp-api';
import { exportReportExcel, exportReportPDF, fmtINR, ExportColumn } from '../../../../../lib/report-export';
import { Scale } from 'lucide-react';
import toast from 'react-hot-toast';

interface AccountItem {
  name: string;
  accountType: string;
  balance: number;
  balanceType: string;
  category?: string;
}

interface BalanceSheetData {
  assets: AccountItem[];
  liabilities: AccountItem[];
  equity: AccountItem[];
}

export default function BalanceSheetPage() {
  const [data, setData] = useState<BalanceSheetData | null>(null);
  const [loading, setLoading] = useState(true);
  const [asOfDate, setAsOfDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [search, setSearch] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await reportsApi.getBalanceSheet();
      const d = res.data?.data;
      setData(d || { assets: [], liabilities: [], equity: [] });
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to load balance sheet');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filterList = useCallback((items: AccountItem[] = []) => {
    if (!search.trim()) return items;
    const q = search.toLowerCase();
    return items.filter(a => a.name?.toLowerCase().includes(q) || a.accountType?.toLowerCase().includes(q));
  }, [search]);

  const assets = useMemo(() => filterList(data?.assets), [data?.assets, filterList]);
  const liabilities = useMemo(() => filterList(data?.liabilities), [data?.liabilities, filterList]);
  const equity = useMemo(() => filterList(data?.equity), [data?.equity, filterList]);

  const totalAssets = assets.reduce((s, a) => s + Number(a.balance || 0), 0);
  const totalLiabilities = liabilities.reduce((s, a) => s + Number(a.balance || 0), 0);
  const totalEquity = equity.reduce((s, a) => s + Number(a.balance || 0), 0);
  const totalLiabilitiesEquity = totalLiabilities + totalEquity;
  const isBalanced = Math.abs(totalAssets - totalLiabilitiesEquity) < 0.01;

  const flatRows = useMemo(() => [
    ...assets.map(a => ({ ...a, category: 'Asset' })),
    ...liabilities.map(a => ({ ...a, category: 'Liability' })),
    ...equity.map(a => ({ ...a, category: 'Equity' })),
  ], [assets, liabilities, equity]);

  const exportColumns: ExportColumn[] = [
    { label: 'Group', getValue: r => r.category || '-' },
    { label: 'Account Name', getValue: r => r.name || '-' },
    { label: 'Account Type', getValue: r => r.accountType || '-' },
    { label: 'Balance (Rs.)', getValue: r => Number(r.balance || 0).toFixed(2) },
  ];

  const handleExcel = () => {
    exportReportExcel(
      `balance-sheet-${asOfDate}`,
      'Balance Sheet',
      exportColumns,
      flatRows,
      ['Totals', `Assets: ${totalAssets.toFixed(2)}`, `Liab+Eq: ${totalLiabilitiesEquity.toFixed(2)}`, (totalAssets - totalLiabilitiesEquity).toFixed(2)]
    );
  };

  const handlePDF = () => {
    exportReportPDF(
      `balance-sheet-${asOfDate}`,
      'Balance Sheet',
      `As of ${asOfDate} | Assets = Liabilities + Equity`,
      exportColumns,
      flatRows,
      ['Totals', `Assets: ${totalAssets.toFixed(2)}`, `Liab+Eq: ${totalLiabilitiesEquity.toFixed(2)}`, (totalAssets - totalLiabilitiesEquity).toFixed(2)]
    );
  };

  const chartData = useMemo(() => [
    { name: 'Assets', amount: totalAssets },
    { name: 'Liabilities', amount: totalLiabilities },
    { name: 'Equity / Capital', amount: totalEquity },
  ], [totalAssets, totalLiabilities, totalEquity]);

  const SectionTable = ({ title, items, total, accent }: { title: string; items: AccountItem[]; total: number; accent: 'indigo' | 'rose' | 'emerald' }) => {
    const headerCls =
      accent === 'indigo' ? 'bg-indigo-50/70 text-indigo-700' :
      accent === 'rose' ? 'bg-rose-50/70 text-rose-700' :
      'bg-emerald-50/70 text-emerald-700';

    return (
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className={`px-4 py-3 border-b border-slate-200 flex items-center justify-between ${headerCls}`}>
          <h3 className="font-bold text-xs uppercase tracking-wider">{title}</h3>
          <span className="text-xs font-bold">{fmtINR(total)}</span>
        </div>
        {items.length === 0 ? (
          <p className="p-6 text-slate-400 text-xs text-center">No matching accounts</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-slate-100">
                {items.map((item, i) => (
                  <tr key={i} className="hover:bg-slate-50/80 transition">
                    <td className="px-4 py-3 font-medium">
                      <Link href="/dashboard/reports/ledger" className="text-indigo-600 hover:text-indigo-800 hover:underline">
                        {item.name}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-500 text-xs">{item.accountType}</td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-900">{fmtINR(item.balance || 0)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-slate-300 bg-slate-50 font-bold text-slate-800">
                <tr>
                  <td colSpan={2} className="px-4 py-3 text-xs uppercase tracking-wider">Total {title} ({items.length})</td>
                  <td className="px-4 py-3 text-right">{fmtINR(total)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    );
  };

  return (
    <DetailedReportShell
      title="Balance Sheet"
      subtitle={`Financial position statement (Assets = Liabilities + Equity) as of ${asOfDate}`}
      badge="Accounts Report"
      loading={loading}
      onRefresh={loadData}
      onExportExcel={handleExcel}
      onExportPDF={handlePDF}
      summaryCards={[
        { label: 'Total Assets', value: fmtINR(totalAssets), sub: `${assets.length} account(s)`, tone: 'indigo' },
        { label: 'Total Liabilities', value: fmtINR(totalLiabilities), sub: `${liabilities.length} account(s)`, tone: 'rose' },
        { label: 'Total Equity / Capital', value: fmtINR(totalEquity), sub: `${equity.length} account(s)`, tone: 'emerald' },
        { label: 'Balance Equation', value: isBalanced ? 'Balanced' : `Diff ${fmtINR(Math.abs(totalAssets - totalLiabilitiesEquity))}`, tone: isBalanced ? 'emerald' : 'amber' },
      ]}
      filters={
        <div className="flex flex-wrap items-center gap-3 w-full">
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs">
            <span className="text-slate-400 font-semibold">As of</span>
            <input type="date" value={asOfDate} onChange={e => setAsOfDate(e.target.value)} className="bg-transparent text-slate-700 font-medium focus:outline-none" />
          </div>
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search account name or type..."
            className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-300"
          />
        </div>
      }
    >
      <div className="space-y-4">
        <div className={`rounded-xl px-4 py-3 border flex flex-wrap items-center justify-between gap-3 ${isBalanced ? 'bg-emerald-50/70 border-emerald-200' : 'bg-amber-50/70 border-amber-200'}`}>
          <div className="flex items-center gap-2 text-sm">
            <Scale className="w-4 h-4 text-slate-600" />
            <span className="font-semibold text-slate-800">Assets = Liabilities + Equity</span>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs font-semibold">
            <span className="text-indigo-700">Assets: {fmtINR(totalAssets)}</span>
            <span className="text-slate-400">=</span>
            <span className="text-slate-700">Liabilities + Equity: {fmtINR(totalLiabilitiesEquity)}</span>
          </div>
        </div>

        <MinimalChartCard
          title="Capital Structure Overview"
          data={chartData}
          xKey="name"
          series={[{ key: 'amount', label: 'Balance', color: '#4f46e5' }]}
          height={180}
          isCurrency
        />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <SectionTable title="Assets" items={assets} total={totalAssets} accent="indigo" />
          <div className="space-y-4">
            <SectionTable title="Liabilities" items={liabilities} total={totalLiabilities} accent="rose" />
            <SectionTable title="Equity / Capital" items={equity} total={totalEquity} accent="emerald" />
          </div>
        </div>
      </div>
    </DetailedReportShell>
  );
}
