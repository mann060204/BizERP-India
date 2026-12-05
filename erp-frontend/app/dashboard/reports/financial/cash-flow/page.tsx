'use client';
import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import DetailedReportShell from '../../../../../components/reports/DetailedReportShell';
import MinimalChartCard from '../../../../../components/reports/MinimalChartCard';
import { reportsApi } from '../../../../../lib/erp-api';
import { exportReportExcel, exportReportPDF, fmtINR, getMonthDateRange, ExportColumn } from '../../../../../lib/report-export';
import toast from 'react-hot-toast';

export default function CashFlowPage() {
  const defaultRange = useMemo(() => getMonthDateRange(), []);
  const [fromDate, setFromDate] = useState(defaultRange.fromDate);
  const [toDate, setToDate] = useState(defaultRange.toDate);
  const [search, setSearch] = useState('');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await reportsApi.getCashFlowStatement();
      setData(res.data?.data || null);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to load Cash Flow Statement');
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const summary = data?.summary || {};
  const sections: any[] = data?.sections || [];

  const filtered = useMemo(() => {
    if (!search.trim()) return sections;
    const q = search.toLowerCase();
    return sections.filter((s: any) => String(s.category || '').toLowerCase().includes(q));
  }, [sections, search]);

  const netFromFiltered = useMemo(
    () => filtered.reduce((acc, s) => acc + Number(s.amount || 0), 0),
    [filtered]
  );

  const exportColumns: ExportColumn[] = [
    { label: 'Cash Flow Activity / Category', getValue: s => s.category || '-' },
    { label: 'Amount (Rs.)', getValue: s => Number(s.amount || 0).toFixed(2) },
  ];

  const handleExcel = () => {
    exportReportExcel(
      `cash-flow-${fromDate}-to-${toDate}`,
      'Cash Flow',
      exportColumns,
      filtered,
      ['Net Cash Flow', Number(summary.netCashFlow ?? netFromFiltered).toFixed(2)]
    );
  };

  const handlePDF = () => {
    exportReportPDF(
      `cash-flow-${fromDate}-to-${toDate}`,
      'Cash Flow Statement',
      `Period: ${fromDate} to ${toDate}`,
      exportColumns,
      filtered,
      ['Net Cash Flow', Number(summary.netCashFlow ?? netFromFiltered).toFixed(2)]
    );
  };

  const chartData = useMemo(() => [
    { name: 'Operating', amount: Number(summary.operatingCashFlow || 0) },
    { name: 'Investing', amount: Number(summary.investingCashFlow || 0) },
    { name: 'Financing', amount: Number(summary.financingCashFlow || 0) },
    { name: 'Net Cash Flow', amount: Number(summary.netCashFlow || 0) },
  ], [summary]);

  return (
    <DetailedReportShell
      title="Cash Flow Statement"
      subtitle={`Operating, investing, and financing cash movements (${fromDate} to ${toDate})`}
      badge="Financial Report"
      loading={loading}
      onRefresh={loadData}
      onExportExcel={handleExcel}
      onExportPDF={handlePDF}
      summaryCards={[
        { label: 'Operating Cash Flow', value: fmtINR(summary.operatingCashFlow || 0), tone: (summary.operatingCashFlow || 0) >= 0 ? 'emerald' : 'rose' },
        { label: 'Investing Cash Flow', value: fmtINR(summary.investingCashFlow || 0), tone: 'slate' },
        { label: 'Financing Cash Flow', value: fmtINR(summary.financingCashFlow || 0), tone: 'slate' },
        { label: 'Net Cash Flow', value: fmtINR(summary.netCashFlow || 0), tone: (summary.netCashFlow || 0) >= 0 ? 'indigo' : 'rose' },
      ]}
      filters={
        <div className="flex flex-wrap items-center gap-3 w-full">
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
            placeholder="Filter cash flow activity..."
            className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-300"
          />
        </div>
      }
    >
      <div className="space-y-4">
        <MinimalChartCard
          title="Cash Flow Breakdown"
          data={chartData}
          xKey="name"
          series={[{ key: 'amount', label: 'Cash Flow', color: '#4f46e5' }]}
          height={200}
          isCurrency
        />

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="text-left px-4 py-3">Activity / Category</th>
                  <th className="text-right px-4 py-3">Net Cash Movement</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={2} className="px-4 py-10 text-center text-slate-400 text-xs">No cash flow entries found</td>
                  </tr>
                ) : (
                  filtered.map((section: any, i: number) => {
                    const amt = Number(section.amount || 0);
                    return (
                      <tr key={i} className="hover:bg-slate-50/80 transition">
                        <td className="px-4 py-3 font-medium text-slate-800">
                          <Link href="/dashboard/reports/daybook" className="text-indigo-600 hover:text-indigo-800 hover:underline">
                            {section.category}
                          </Link>
                        </td>
                        <td className={`px-4 py-3 text-right font-semibold ${amt >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                          {amt >= 0 ? '' : '-'}{fmtINR(Math.abs(amt))}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              <tfoot className="border-t-2 border-slate-300 bg-slate-50 font-bold text-slate-900">
                <tr>
                  <td className="px-4 py-3.5 text-sm uppercase tracking-wide">Net Cash Flow</td>
                  <td className={`px-4 py-3.5 text-right text-base ${(summary.netCashFlow || 0) >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {fmtINR(summary.netCashFlow ?? netFromFiltered)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>
    </DetailedReportShell>
  );
}
