'use client';
import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import DetailedReportShell from '../../../../components/reports/DetailedReportShell';
import MinimalChartCard from '../../../../components/reports/MinimalChartCard';
import { reportsApi } from '../../../../lib/erp-api';
import { exportReportExcel, exportReportPDF, fmtINR, getMonthDateRange, ExportColumn } from '../../../../lib/report-export';
import toast from 'react-hot-toast';

export default function GstReportPage() {
  const defaultRange = useMemo(() => getMonthDateRange(), []);
  const [fromDate, setFromDate] = useState(defaultRange.fromDate);
  const [toDate, setToDate] = useState(defaultRange.toDate);
  const [search, setSearch] = useState('');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await reportsApi.gstr({ from: fromDate, to: toDate });
      setData(res.data || null);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to load GST summary');
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const n = (v: any) => Number(v || 0);
  const outward = data?.outward || {};
  const inward = data?.inward || {};
  const netGstPayable = data?.netGstPayable || {};
  const totalNetPayable = n(data?.totalNetPayable);

  const breakdownRows = useMemo(() => {
    const rows = [
      { head: 'CGST', output: n(outward.cgst), itc: n(inward.cgst), payable: n(netGstPayable.cgst) },
      { head: 'SGST', output: n(outward.sgst), itc: n(inward.sgst), payable: n(netGstPayable.sgst) },
      { head: 'IGST', output: n(outward.igst), itc: n(inward.igst), payable: n(netGstPayable.igst) },
    ];
    if (!search.trim()) return rows;
    const q = search.toLowerCase();
    return rows.filter(r => r.head.toLowerCase().includes(q));
  }, [outward, inward, netGstPayable, search]);

  const exportColumns: ExportColumn[] = [
    { label: 'Tax Head', getValue: r => r.head },
    { label: 'Output Tax (Sales)', getValue: r => r.output.toFixed(2) },
    { label: 'Eligible ITC (Purchases)', getValue: r => r.itc.toFixed(2) },
    { label: 'Net GST Payable', getValue: r => r.payable.toFixed(2) },
  ];

  const handleExcel = () => {
    exportReportExcel(
      `gst-summary-${fromDate}-to-${toDate}`,
      'GST Summary',
      exportColumns,
      breakdownRows,
      ['Total', n(outward.totalTax).toFixed(2), n(inward.totalTax).toFixed(2), totalNetPayable.toFixed(2)]
    );
  };

  const handlePDF = () => {
    exportReportPDF(
      `gst-summary-${fromDate}-to-${toDate}`,
      'GST Summary (GSTR-3B Overview)',
      `Period: ${fromDate} to ${toDate} | Taxable Outward: Rs. ${n(outward.taxableValue).toFixed(2)}`,
      exportColumns,
      breakdownRows,
      ['Total', n(outward.totalTax).toFixed(2), n(inward.totalTax).toFixed(2), totalNetPayable.toFixed(2)]
    );
  };

  const chartData = useMemo(() => breakdownRows.map(r => ({
    head: r.head,
    output: r.output,
    itc: r.itc,
    payable: r.payable,
  })), [breakdownRows]);

  return (
    <DetailedReportShell
      title="GST Summary (GSTR-3B)"
      subtitle={`Outward tax liability, eligible ITC, and net GST payable (${fromDate} to ${toDate})`}
      badge="GST Compliance"
      loading={loading}
      onRefresh={fetchReport}
      onExportExcel={handleExcel}
      onExportPDF={handlePDF}
      summaryCards={[
        { label: 'Output Tax (Sales)', value: fmtINR(n(outward.totalTax)), sub: `Taxable: ${fmtINR(n(outward.taxableValue))}`, tone: 'indigo' },
        { label: 'ITC Available (Purchases)', value: fmtINR(n(inward.totalTax)), sub: `Taxable: ${fmtINR(n(inward.taxableValue))}`, tone: 'emerald' },
        { label: 'Net GST Payable', value: fmtINR(totalNetPayable), sub: 'Output Tax - Eligible ITC', tone: totalNetPayable > 0 ? 'amber' : 'emerald' },
        { label: 'Quick Filing Links', value: 'GSTR-1 & 3B', sub: 'Detailed returns below', tone: 'slate' },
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
            placeholder="Filter tax head (CGST, SGST, IGST)..."
            className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-300"
          />
          <div className="flex items-center gap-2 text-xs">
            <Link href="/dashboard/reports/gstr/gstr1" className="px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 font-semibold hover:bg-indigo-100 transition">
              Open GSTR-1
            </Link>
            <Link href="/dashboard/reports/gstr/gstr3b" className="px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 font-semibold hover:bg-indigo-100 transition">
              Open GSTR-3B
            </Link>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <MinimalChartCard
          title="Output Tax vs Eligible ITC by Tax Head"
          data={chartData}
          xKey="head"
          series={[
            { key: 'output', label: 'Output GST', color: '#4f46e5' },
            { key: 'itc', label: 'Input ITC', color: '#10b981' },
            { key: 'payable', label: 'Net Payable', color: '#f97316' },
          ]}
          height={200}
          isCurrency
        />

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="text-left px-4 py-3">Tax Head</th>
                  <th className="text-right px-4 py-3">Output Tax (Sales)</th>
                  <th className="text-right px-4 py-3">Eligible ITC (Purchases)</th>
                  <th className="text-right px-4 py-3">Net GST Payable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {breakdownRows.map(row => (
                  <tr key={row.head} className="hover:bg-slate-50/80 transition">
                    <td className="px-4 py-3 font-semibold text-slate-900">{row.head}</td>
                    <td className="px-4 py-3 text-right text-indigo-700 font-medium">{fmtINR(row.output)}</td>
                    <td className="px-4 py-3 text-right text-emerald-700 font-medium">{fmtINR(row.itc)}</td>
                    <td className="px-4 py-3 text-right font-bold text-slate-900">{fmtINR(row.payable)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-slate-300 bg-slate-50 font-bold text-slate-900">
                <tr>
                  <td className="px-4 py-3 text-xs uppercase tracking-wider">Total GST Summary</td>
                  <td className="px-4 py-3 text-right text-indigo-700">{fmtINR(n(outward.totalTax))}</td>
                  <td className="px-4 py-3 text-right text-emerald-700">{fmtINR(n(inward.totalTax))}</td>
                  <td className="px-4 py-3 text-right text-orange-600">{fmtINR(totalNetPayable)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>
    </DetailedReportShell>
  );
}
