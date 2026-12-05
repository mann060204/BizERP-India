'use client';
import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import DetailedReportShell from '../../../../../components/reports/DetailedReportShell';
import MinimalChartCard from '../../../../../components/reports/MinimalChartCard';
import { reportsApi } from '../../../../../lib/erp-api';
import { exportReportExcel, exportReportPDF, fmtINR, getMonthDateRange, ExportColumn } from '../../../../../lib/report-export';
import toast from 'react-hot-toast';

export default function GSTR3BPage() {
  const defaultRange = useMemo(() => getMonthDateRange(), []);
  const [fromDate, setFromDate] = useState(defaultRange.fromDate);
  const [toDate, setToDate] = useState(defaultRange.toDate);
  const [search, setSearch] = useState('');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await reportsApi.getGSTR3B({ from: fromDate, to: toDate });
      setData(res.data?.data || null);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to load GSTR-3B');
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const summary = data?.summary || {};
  const outwardSupplies = useMemo(() => {
    const rows: any[] = data?.outwardSupplies || [];
    if (!search.trim()) return rows;
    const q = search.toLowerCase();
    return rows.filter(r => String(r.supplyType || '').toLowerCase().includes(q));
  }, [data?.outwardSupplies, search]);

  const eligibleITC = useMemo(() => {
    const rows: any[] = data?.eligibleITC || [];
    if (!search.trim()) return rows;
    const q = search.toLowerCase();
    return rows.filter(r => String(r.itcCategory || '').toLowerCase().includes(q));
  }, [data?.eligibleITC, search]);

  const exportRows = useMemo(() => [
    ...outwardSupplies.map(r => ({
      section: '3.1 Outward Supplies',
      particular: r.supplyType || '-',
      taxableValue: Number(r.taxableValue || 0),
      igst: Number(r.igst || 0),
      cgst: Number(r.cgst || 0),
      sgst: Number(r.sgst || 0),
    })),
    ...eligibleITC.map(r => ({
      section: '4. Eligible ITC',
      particular: r.itcCategory || '-',
      taxableValue: 0,
      igst: Number(r.igst || 0),
      cgst: Number(r.cgst || 0),
      sgst: Number(r.sgst || 0),
    })),
  ], [outwardSupplies, eligibleITC]);

  const exportColumns: ExportColumn[] = [
    { label: 'Section', getValue: r => r.section },
    { label: 'Particulars', getValue: r => r.particular },
    { label: 'Taxable Value', getValue: r => Number(r.taxableValue || 0).toFixed(2) },
    { label: 'IGST', getValue: r => Number(r.igst || 0).toFixed(2) },
    { label: 'CGST', getValue: r => Number(r.cgst || 0).toFixed(2) },
    { label: 'SGST', getValue: r => Number(r.sgst || 0).toFixed(2) },
  ];

  const handleExcel = () => {
    exportReportExcel(
      `gstr3b-${fromDate}-to-${toDate}`,
      'GSTR-3B',
      exportColumns,
      exportRows,
      ['Summary', 'Net GST Payable', Number(summary.taxableTurnover || 0).toFixed(2), '', '', Number(summary.netGSTPayable || 0).toFixed(2)]
    );
  };

  const handlePDF = () => {
    exportReportPDF(
      `gstr3b-${fromDate}-to-${toDate}`,
      'GSTR-3B Monthly Return Summary',
      `Period: ${fromDate} to ${toDate} | Net Payable: Rs. ${Number(summary.netGSTPayable || 0).toFixed(2)}`,
      exportColumns,
      exportRows,
      ['Summary', 'Net GST Payable', Number(summary.taxableTurnover || 0).toFixed(2), '', '', Number(summary.netGSTPayable || 0).toFixed(2)]
    );
  };

  const chartData = useMemo(() => [
    { name: 'Output GST', amount: Number(summary.totalOutputGST || 0) },
    { name: 'Input ITC', amount: Number(summary.totalInputGST || 0) },
    { name: 'Net Payable', amount: Number(summary.netGSTPayable || 0) },
  ], [summary]);

  return (
    <DetailedReportShell
      title="GSTR-3B Return Summary"
      subtitle={`Monthly tax liability & input credit offset statement (${fromDate} to ${toDate})`}
      badge="GSTR Report"
      loading={loading}
      onRefresh={loadData}
      onExportExcel={handleExcel}
      onExportPDF={handlePDF}
      summaryCards={[
        { label: 'Total Output GST', value: fmtINR(summary.totalOutputGST || 0), tone: 'indigo' },
        { label: 'Total Input GST (ITC)', value: fmtINR(summary.totalInputGST || 0), tone: 'emerald' },
        { label: 'Net GST Payable', value: fmtINR(summary.netGSTPayable || 0), tone: (summary.netGSTPayable || 0) > 0 ? 'amber' : 'emerald' },
        { label: 'Taxable Turnover', value: fmtINR(summary.taxableTurnover || 0), tone: 'slate' },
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
            placeholder="Filter supply type or ITC category..."
            className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-300"
          />
          <Link href="/dashboard/reports/gstr/gstr1" className="px-2.5 py-1.5 text-xs rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 font-semibold hover:bg-indigo-100 transition">
            View GSTR-1
          </Link>
        </div>
      }
    >
      <div className="space-y-4">
        <MinimalChartCard
          title="Output GST vs ITC vs Net Payable"
          data={chartData}
          xKey="name"
          series={[{ key: 'amount', label: 'Amount', color: '#4f46e5' }]}
          height={190}
          isCurrency
        />

        {/* Section 3.1: Outward Supplies */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200">
            <h3 className="font-bold text-slate-800 text-xs uppercase tracking-wider">Section 3.1: Outward Supplies & Reverse Charge</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="text-left px-4 py-2.5">Nature of Supplies</th>
                  <th className="text-right px-4 py-2.5">Taxable Value</th>
                  <th className="text-right px-4 py-2.5">IGST</th>
                  <th className="text-right px-4 py-2.5">CGST</th>
                  <th className="text-right px-4 py-2.5">SGST</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {outwardSupplies.map((row: any, i: number) => (
                  <tr key={i} className="hover:bg-slate-50/80 transition">
                    <td className="px-4 py-2.5 font-medium text-slate-800">{row.supplyType}</td>
                    <td className="px-4 py-2.5 text-right">{fmtINR(row.taxableValue || 0)}</td>
                    <td className="px-4 py-2.5 text-right">{fmtINR(row.igst || 0)}</td>
                    <td className="px-4 py-2.5 text-right">{fmtINR(row.cgst || 0)}</td>
                    <td className="px-4 py-2.5 text-right">{fmtINR(row.sgst || 0)}</td>
                  </tr>
                ))}
                {!outwardSupplies.length && <tr><td colSpan={5} className="px-4 py-5 text-center text-slate-400 text-xs">No Outward Supplies</td></tr>}
              </tbody>
              {outwardSupplies.length > 0 && (
                <tfoot className="border-t-2 border-slate-300 bg-slate-50 font-bold text-slate-800 text-xs">
                  <tr>
                    <td className="px-4 py-2.5 uppercase">Total Outward ({outwardSupplies.length})</td>
                    <td className="px-4 py-2.5 text-right">{fmtINR(outwardSupplies.reduce((s, r) => s + Number(r.taxableValue || 0), 0))}</td>
                    <td className="px-4 py-2.5 text-right">{fmtINR(outwardSupplies.reduce((s, r) => s + Number(r.igst || 0), 0))}</td>
                    <td className="px-4 py-2.5 text-right">{fmtINR(outwardSupplies.reduce((s, r) => s + Number(r.cgst || 0), 0))}</td>
                    <td className="px-4 py-2.5 text-right">{fmtINR(outwardSupplies.reduce((s, r) => s + Number(r.sgst || 0), 0))}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>

        {/* Section 4: Eligible ITC */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200">
            <h3 className="font-bold text-slate-800 text-xs uppercase tracking-wider">Section 4: Eligible Input Tax Credit (ITC)</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="text-left px-4 py-2.5">ITC Category</th>
                  <th className="text-right px-4 py-2.5">IGST</th>
                  <th className="text-right px-4 py-2.5">CGST</th>
                  <th className="text-right px-4 py-2.5">SGST</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {eligibleITC.map((row: any, i: number) => (
                  <tr key={i} className="hover:bg-slate-50/80 transition">
                    <td className="px-4 py-2.5 font-medium text-slate-800">{row.itcCategory}</td>
                    <td className="px-4 py-2.5 text-right">{fmtINR(row.igst || 0)}</td>
                    <td className="px-4 py-2.5 text-right">{fmtINR(row.cgst || 0)}</td>
                    <td className="px-4 py-2.5 text-right">{fmtINR(row.sgst || 0)}</td>
                  </tr>
                ))}
                {!eligibleITC.length && <tr><td colSpan={4} className="px-4 py-5 text-center text-slate-400 text-xs">No Eligible ITC</td></tr>}
              </tbody>
              {eligibleITC.length > 0 && (
                <tfoot className="border-t-2 border-slate-300 bg-slate-50 font-bold text-slate-800 text-xs">
                  <tr>
                    <td className="px-4 py-2.5 uppercase">Total Eligible ITC ({eligibleITC.length})</td>
                    <td className="px-4 py-2.5 text-right">{fmtINR(eligibleITC.reduce((s, r) => s + Number(r.igst || 0), 0))}</td>
                    <td className="px-4 py-2.5 text-right">{fmtINR(eligibleITC.reduce((s, r) => s + Number(r.cgst || 0), 0))}</td>
                    <td className="px-4 py-2.5 text-right">{fmtINR(eligibleITC.reduce((s, r) => s + Number(r.sgst || 0), 0))}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      </div>
    </DetailedReportShell>
  );
}
