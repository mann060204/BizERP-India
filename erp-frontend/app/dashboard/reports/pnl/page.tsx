'use client';
import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import DetailedReportShell from '../../../../components/reports/DetailedReportShell';
import MinimalChartCard from '../../../../components/reports/MinimalChartCard';
import { reportsApi } from '../../../../lib/erp-api';
import { exportReportExcel, exportReportPDF, fmtINR, getMonthDateRange, ExportColumn } from '../../../../lib/report-export';
import toast from 'react-hot-toast';

export default function PnlReportPage() {
  const defaultRange = useMemo(() => getMonthDateRange(), []);
  const [fromDate, setFromDate] = useState(defaultRange.fromDate);
  const [toDate, setToDate] = useState(defaultRange.toDate);
  const [search, setSearch] = useState('');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await reportsApi.pnl({ from: fromDate, to: toDate });
      setData(res.data || null);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to load Profit & Loss report');
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const totalSales = Number(data?.totalSales || 0);
  const totalPurchases = Number(data?.totalPurchases || 0);
  const totalExpenses = Number(data?.totalExpenses || 0);
  const grossProfit = Number(data?.grossProfit ?? (totalSales - totalPurchases));
  const netProfit = Number(data?.netProfit ?? (grossProfit - totalExpenses));
  const totalCosts = totalPurchases + totalExpenses;
  const profitMargin = totalSales > 0 ? (netProfit / totalSales) * 100 : 0;

  const statementRows = useMemo(() => {
    const rows = [
      { section: 'Income', particular: 'Operating Revenue (Sales)', href: '/dashboard/reports/sales/summary', amount: totalSales, kind: 'income' },
      { section: 'Income', particular: 'Total Income (A)', href: '', amount: totalSales, kind: 'subtotal' },
      { section: 'Cost & Expenses', particular: 'Cost of Goods Sold (Purchases)', href: '/dashboard/reports/purchases/summary', amount: totalPurchases, kind: 'expense' },
      { section: 'Cost & Expenses', particular: 'Gross Profit (Sales - Purchases)', href: '/dashboard/reports/management/margin-analysis', amount: grossProfit, kind: 'highlight' },
      { section: 'Cost & Expenses', particular: 'Indirect & Operating Expenses', href: '/dashboard/expenses', amount: totalExpenses, kind: 'expense' },
      { section: 'Cost & Expenses', particular: 'Total Expenses (B = Purchases + Expenses)', href: '', amount: totalCosts, kind: 'subtotal-red' },
    ];
    if (!search.trim()) return rows;
    const q = search.toLowerCase();
    return rows.filter(r => r.particular.toLowerCase().includes(q) || r.section.toLowerCase().includes(q));
  }, [totalSales, totalPurchases, grossProfit, totalExpenses, totalCosts, search]);

  const exportColumns: ExportColumn[] = [
    { label: 'Section', getValue: r => r.section },
    { label: 'Particulars', getValue: r => r.particular },
    { label: 'Amount (Rs.)', getValue: r => Number(r.amount || 0).toFixed(2) },
  ];

  const handleExcel = () => {
    exportReportExcel(
      `profit-and-loss-${fromDate}-to-${toDate}`,
      'Profit & Loss',
      exportColumns,
      statementRows,
      ['Summary', netProfit >= 0 ? 'Net Profit (A - B)' : 'Net Loss (A - B)', netProfit.toFixed(2)]
    );
  };

  const handlePDF = () => {
    exportReportPDF(
      `profit-and-loss-${fromDate}-to-${toDate}`,
      'Statement of Profit & Loss',
      `Period: ${fromDate} to ${toDate} | Net Margin: ${profitMargin.toFixed(1)}%`,
      exportColumns,
      statementRows,
      ['Summary', netProfit >= 0 ? 'Net Profit (A - B)' : 'Net Loss (A - B)', netProfit.toFixed(2)]
    );
  };

  const chartData = useMemo(() => [
    { name: 'Sales', amount: totalSales },
    { name: 'Purchases', amount: totalPurchases },
    { name: 'Gross Profit', amount: Math.max(0, grossProfit) },
    { name: 'Expenses', amount: totalExpenses },
    { name: netProfit >= 0 ? 'Net Profit' : 'Net Loss', amount: Math.abs(netProfit) },
  ], [totalSales, totalPurchases, grossProfit, totalExpenses, netProfit]);

  return (
    <DetailedReportShell
      title="Profit & Loss Statement"
      subtitle={`Revenue vs. purchases & expenses breakdown (${fromDate} to ${toDate})`}
      badge="Financial Report"
      loading={loading}
      onRefresh={fetchReport}
      onExportExcel={handleExcel}
      onExportPDF={handlePDF}
      summaryCards={[
        { label: 'Total Sales (Revenue)', value: fmtINR(totalSales), tone: 'emerald' },
        { label: 'Purchases (COGS)', value: fmtINR(totalPurchases), tone: 'slate' },
        { label: 'Indirect Expenses', value: fmtINR(totalExpenses), tone: 'amber' },
        { label: 'Gross Profit', value: fmtINR(grossProfit), sub: `${totalSales > 0 ? ((grossProfit / totalSales) * 100).toFixed(1) : '0.0'}% gross margin`, tone: grossProfit >= 0 ? 'indigo' : 'rose' },
        { label: netProfit >= 0 ? 'Net Profit' : 'Net Loss', value: fmtINR(Math.abs(netProfit)), sub: `${profitMargin.toFixed(1)}% net margin`, tone: netProfit >= 0 ? 'emerald' : 'rose' },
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
            placeholder="Filter particulars..."
            className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-300"
          />
        </div>
      }
    >
      <div className="space-y-4">
        <MinimalChartCard
          title="Revenue, Cost & Profit Overview"
          data={chartData}
          xKey="name"
          series={[{ key: 'amount', label: 'Amount', color: '#4f46e5' }]}
          height={210}
          isCurrency
        />

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="text-left px-4 py-3">Section</th>
                  <th className="text-left px-4 py-3">Particulars</th>
                  <th className="text-right px-4 py-3">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {statementRows.map((row, i) => {
                  const rowBg =
                    row.kind === 'subtotal' ? 'bg-emerald-50/50 font-bold text-emerald-700' :
                    row.kind === 'subtotal-red' ? 'bg-red-50/50 font-bold text-red-700' :
                    row.kind === 'highlight' ? 'bg-slate-50/60 font-semibold' :
                    'hover:bg-slate-50/80';
                  return (
                    <tr key={i} className={`${rowBg} transition`}>
                      <td className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-500">{row.section}</td>
                      <td className="px-4 py-3 text-slate-900">
                        {row.href ? (
                          <Link href={row.href} className="text-indigo-600 hover:text-indigo-800 hover:underline font-medium">
                            {row.particular}
                          </Link>
                        ) : (
                          row.particular
                        )}
                      </td>
                      <td className={`px-4 py-3 text-right font-semibold ${row.amount < 0 ? 'text-rose-600' : 'text-slate-900'}`}>
                        {fmtINR(row.amount)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className={`border-t-2 border-slate-300 font-bold ${netProfit >= 0 ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'}`}>
                <tr>
                  <td colSpan={2} className="px-4 py-3.5 text-sm uppercase tracking-wide">
                    Net {netProfit >= 0 ? 'Profit' : 'Loss'} (A - B)
                  </td>
                  <td className="px-4 py-3.5 text-right text-base">
                    {netProfit < 0 ? '-' : ''}{fmtINR(Math.abs(netProfit))}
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
