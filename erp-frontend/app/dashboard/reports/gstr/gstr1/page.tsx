'use client';
import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import DetailedReportShell from '../../../../../components/reports/DetailedReportShell';
import MinimalChartCard from '../../../../../components/reports/MinimalChartCard';
import { reportsApi } from '../../../../../lib/erp-api';
import { getPartyHref } from '../../../../../lib/report-utils';
import { exportReportExcel, exportReportPDF, fmtINR, fmtDate, getMonthDateRange, ExportColumn } from '../../../../../lib/report-export';
import toast from 'react-hot-toast';

export default function GSTR1Page() {
  const defaultRange = useMemo(() => getMonthDateRange(), []);
  const [fromDate, setFromDate] = useState(defaultRange.fromDate);
  const [toDate, setToDate] = useState(defaultRange.toDate);
  const [search, setSearch] = useState('');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await reportsApi.getGSTR1({ from: fromDate, to: toDate });
      setData(res.data?.data || null);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to load GSTR-1');
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filterRows = useCallback((rows: any[] = []) => {
    if (!search.trim()) return rows;
    const q = search.toLowerCase();
    return rows.filter(r =>
      String(r.invoiceNumber || '').toLowerCase().includes(q) ||
      String(r.customerName || '').toLowerCase().includes(q) ||
      String(r.gstin || '').toLowerCase().includes(q) ||
      String(r.state || '').toLowerCase().includes(q) ||
      String(r.exportType || '').toLowerCase().includes(q)
    );
  }, [search]);

  const b2b = useMemo(() => filterRows(data?.b2b), [data?.b2b, filterRows]);
  const b2cLarge = useMemo(() => filterRows(data?.b2cLarge), [data?.b2cLarge, filterRows]);
  const b2cSmall = useMemo(() => filterRows(data?.b2cSmall), [data?.b2cSmall, filterRows]);
  const exportsList = useMemo(() => filterRows(data?.exports), [data?.exports, filterRows]);

  const summary = data?.summary || {};

  const combinedExportRows = useMemo(() => [
    ...b2b.map((r: any) => ({ section: 'B2B', invoiceNumber: r.invoiceNumber, date: fmtDate(r.invoiceDate), party: r.customerName, gstin: r.gstin || '-', state: r.state || '-', taxableValue: Number(r.taxableValue || 0), gstAmount: Number(r.gstAmount || 0), invoiceTotal: Number(r.invoiceTotal || 0) })),
    ...b2cLarge.map((r: any) => ({ section: 'B2C Large', invoiceNumber: r.invoiceNumber, date: fmtDate(r.invoiceDate), party: r.customerName || 'B2C', gstin: '-', state: r.state || '-', taxableValue: Number(r.taxableValue || 0), gstAmount: Number(r.gstAmount || 0), invoiceTotal: Number(r.taxableValue || 0) + Number(r.gstAmount || 0) })),
    ...b2cSmall.map((r: any) => ({ section: 'B2C Small', invoiceNumber: '-', date: '-', party: 'Retail Summary', gstin: '-', state: r.state || 'Local', taxableValue: Number(r.taxableValue || 0), gstAmount: Number(r.gstAmount || 0), invoiceTotal: Number(r.taxableValue || 0) + Number(r.gstAmount || 0) })),
    ...exportsList.map((r: any) => ({ section: 'Exports', invoiceNumber: r.invoiceNumber, date: fmtDate(r.invoiceDate), party: r.exportType || 'Export', gstin: '-', state: 'Export', taxableValue: Number(r.taxableValue || 0), gstAmount: 0, invoiceTotal: Number(r.taxableValue || 0) })),
  ], [b2b, b2cLarge, b2cSmall, exportsList]);

  const exportColumns: ExportColumn[] = [
    { label: 'Section', getValue: r => r.section },
    { label: 'Invoice No', getValue: r => r.invoiceNumber || '-' },
    { label: 'Date', getValue: r => r.date || '-' },
    { label: 'Customer / Type', getValue: r => r.party || '-' },
    { label: 'GSTIN', getValue: r => r.gstin || '-' },
    { label: 'State', getValue: r => r.state || '-' },
    { label: 'Taxable Value', getValue: r => Number(r.taxableValue || 0).toFixed(2) },
    { label: 'GST Amount', getValue: r => Number(r.gstAmount || 0).toFixed(2) },
    { label: 'Invoice Total', getValue: r => Number(r.invoiceTotal || 0).toFixed(2) },
  ];

  const totalTaxableFiltered = combinedExportRows.reduce((s, r) => s + r.taxableValue, 0);
  const totalGstFiltered = combinedExportRows.reduce((s, r) => s + r.gstAmount, 0);
  const totalInvoiceFiltered = combinedExportRows.reduce((s, r) => s + r.invoiceTotal, 0);

  const handleExcel = () => {
    exportReportExcel(
      `gstr1-${fromDate}-to-${toDate}`,
      'GSTR-1',
      exportColumns,
      combinedExportRows,
      ['Total', `${combinedExportRows.length} rows`, '', '', '', '', totalTaxableFiltered.toFixed(2), totalGstFiltered.toFixed(2), totalInvoiceFiltered.toFixed(2)]
    );
  };

  const handlePDF = () => {
    exportReportPDF(
      `gstr1-${fromDate}-to-${toDate}`,
      'GSTR-1 Outward Supplies Statement',
      `Period: ${fromDate} to ${toDate}`,
      exportColumns,
      combinedExportRows,
      ['Total', `${combinedExportRows.length} rows`, '', '', '', '', totalTaxableFiltered.toFixed(2), totalGstFiltered.toFixed(2), totalInvoiceFiltered.toFixed(2)]
    );
  };

  const chartData = useMemo(() => [
    { name: 'B2B', taxable: b2b.reduce((s: number, r: any) => s + Number(r.taxableValue || 0), 0), gst: b2b.reduce((s: number, r: any) => s + Number(r.gstAmount || 0), 0) },
    { name: 'B2C Large', taxable: b2cLarge.reduce((s: number, r: any) => s + Number(r.taxableValue || 0), 0), gst: b2cLarge.reduce((s: number, r: any) => s + Number(r.gstAmount || 0), 0) },
    { name: 'B2C Small', taxable: b2cSmall.reduce((s: number, r: any) => s + Number(r.taxableValue || 0), 0), gst: b2cSmall.reduce((s: number, r: any) => s + Number(r.gstAmount || 0), 0) },
    { name: 'Exports', taxable: exportsList.reduce((s: number, r: any) => s + Number(r.taxableValue || 0), 0), gst: 0 },
  ], [b2b, b2cLarge, b2cSmall, exportsList]);

  return (
    <DetailedReportShell
      title="GSTR-1 Outward Supplies"
      subtitle={`Detailed outward sales supplies for GST return filing (${fromDate} to ${toDate})`}
      badge="GSTR Report"
      loading={loading}
      onRefresh={loadData}
      onExportExcel={handleExcel}
      onExportPDF={handlePDF}
      summaryCards={[
        { label: 'Total Taxable Sales', value: fmtINR(summary.totalTaxableSales || 0), tone: 'indigo' },
        { label: 'Total GST Collected', value: fmtINR(summary.totalGSTCollected || 0), tone: 'emerald' },
        { label: 'Total Invoices', value: String(summary.numberOfInvoices || 0), tone: 'slate' },
        { label: 'Export Sales Value', value: fmtINR(summary.exportSalesValue || 0), tone: 'amber' },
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
            placeholder="Search invoice no, customer, GSTIN, state..."
            className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-300"
          />
        </div>
      }
    >
      <div className="space-y-4">
        <MinimalChartCard
          title="Outward Supply Mix (Taxable vs GST)"
          data={chartData}
          xKey="name"
          series={[
            { key: 'taxable', label: 'Taxable Value', color: '#4f46e5' },
            { key: 'gst', label: 'GST Collected', color: '#10b981' },
          ]}
          height={190}
          isCurrency
        />

        {/* B2B Supplies */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <h3 className="font-bold text-slate-800 text-xs uppercase tracking-wider">B2B Supplies (Registered Customers)</h3>
            <span className="text-xs font-semibold text-slate-500">{b2b.length} records</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="text-left px-4 py-2.5">Invoice No</th>
                  <th className="text-left px-4 py-2.5">Date</th>
                  <th className="text-left px-4 py-2.5">Customer Name</th>
                  <th className="text-left px-4 py-2.5">GSTIN</th>
                  <th className="text-left px-4 py-2.5">State</th>
                  <th className="text-right px-4 py-2.5">Taxable Value</th>
                  <th className="text-right px-4 py-2.5">GST Total</th>
                  <th className="text-right px-4 py-2.5">Invoice Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {b2b.map((row: any, i: number) => {
                  const partyHref = getPartyHref(row, 'customerName', 'GSTR');
                  return (
                    <tr key={i} className="hover:bg-slate-50/80 transition">
                      <td className="px-4 py-2.5 font-mono text-xs">
                        {row._id || row.invoiceId ? (
                          <Link href={`/dashboard/sales/${row._id || row.invoiceId}/edit`} className="text-indigo-600 hover:text-indigo-800 hover:underline font-semibold">
                            {row.invoiceNumber}
                          </Link>
                        ) : row.invoiceNumber}
                      </td>
                      <td className="px-4 py-2.5 text-slate-500 text-xs">{fmtDate(row.invoiceDate)}</td>
                      <td className="px-4 py-2.5">
                        {partyHref ? (
                          <Link href={partyHref} className="font-medium text-indigo-600 hover:text-indigo-800 hover:underline">
                            {row.customerName}
                          </Link>
                        ) : row.customerName}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{row.gstin}</td>
                      <td className="px-4 py-2.5 text-slate-600 text-xs">{row.state}</td>
                      <td className="px-4 py-2.5 text-right">{fmtINR(row.taxableValue || 0)}</td>
                      <td className="px-4 py-2.5 text-right">{fmtINR(row.gstAmount || 0)}</td>
                      <td className="px-4 py-2.5 text-right font-semibold text-slate-900">{fmtINR(row.invoiceTotal || 0)}</td>
                    </tr>
                  );
                })}
                {!b2b.length && <tr><td colSpan={8} className="px-4 py-5 text-center text-slate-400 text-xs">No B2B Supplies</td></tr>}
              </tbody>
              {b2b.length > 0 && (
                <tfoot className="border-t-2 border-slate-300 bg-slate-50 font-bold text-slate-800 text-xs">
                  <tr>
                    <td colSpan={5} className="px-4 py-2.5 uppercase">B2B Total ({b2b.length})</td>
                    <td className="px-4 py-2.5 text-right">{fmtINR(b2b.reduce((s: number, r: any) => s + Number(r.taxableValue || 0), 0))}</td>
                    <td className="px-4 py-2.5 text-right">{fmtINR(b2b.reduce((s: number, r: any) => s + Number(r.gstAmount || 0), 0))}</td>
                    <td className="px-4 py-2.5 text-right">{fmtINR(b2b.reduce((s: number, r: any) => s + Number(r.invoiceTotal || 0), 0))}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>

        {/* B2C Large */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <h3 className="font-bold text-slate-800 text-xs uppercase tracking-wider">B2C Large Supplies (Interstate &gt; 2.5L)</h3>
            <span className="text-xs font-semibold text-slate-500">{b2cLarge.length} records</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="text-left px-4 py-2.5">Invoice No</th>
                  <th className="text-left px-4 py-2.5">State</th>
                  <th className="text-right px-4 py-2.5">Taxable Value</th>
                  <th className="text-right px-4 py-2.5">GST Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {b2cLarge.map((row: any, i: number) => (
                  <tr key={i} className="hover:bg-slate-50/80 transition">
                    <td className="px-4 py-2.5 font-mono text-xs">
                      {row._id || row.invoiceId ? (
                        <Link href={`/dashboard/sales/${row._id || row.invoiceId}/edit`} className="text-indigo-600 hover:text-indigo-800 hover:underline font-semibold">
                          {row.invoiceNumber}
                        </Link>
                      ) : row.invoiceNumber}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">{row.state}</td>
                    <td className="px-4 py-2.5 text-right">{fmtINR(row.taxableValue || 0)}</td>
                    <td className="px-4 py-2.5 text-right font-semibold">{fmtINR(row.gstAmount || 0)}</td>
                  </tr>
                ))}
                {!b2cLarge.length && <tr><td colSpan={4} className="px-4 py-5 text-center text-slate-400 text-xs">No B2C Large Supplies</td></tr>}
              </tbody>
              {b2cLarge.length > 0 && (
                <tfoot className="border-t-2 border-slate-300 bg-slate-50 font-bold text-slate-800 text-xs">
                  <tr>
                    <td colSpan={2} className="px-4 py-2.5 uppercase">B2C Large Total ({b2cLarge.length})</td>
                    <td className="px-4 py-2.5 text-right">{fmtINR(b2cLarge.reduce((s: number, r: any) => s + Number(r.taxableValue || 0), 0))}</td>
                    <td className="px-4 py-2.5 text-right">{fmtINR(b2cLarge.reduce((s: number, r: any) => s + Number(r.gstAmount || 0), 0))}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>

        {/* B2C Small + Exports */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-bold text-slate-800 text-xs uppercase tracking-wider">B2C Small Supplies</h3>
              <span className="text-xs font-semibold text-slate-500">{b2cSmall.length} states</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="text-left px-4 py-2.5">State</th>
                    <th className="text-right px-4 py-2.5">Taxable Value</th>
                    <th className="text-right px-4 py-2.5">GST Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {b2cSmall.map((row: any, i: number) => (
                    <tr key={i} className="hover:bg-slate-50/80 transition">
                      <td className="px-4 py-2.5 text-slate-800">{row.state || 'Local'}</td>
                      <td className="px-4 py-2.5 text-right">{fmtINR(row.taxableValue || 0)}</td>
                      <td className="px-4 py-2.5 text-right font-semibold">{fmtINR(row.gstAmount || 0)}</td>
                    </tr>
                  ))}
                  {!b2cSmall.length && <tr><td colSpan={3} className="px-4 py-5 text-center text-slate-400 text-xs">No B2C Small Supplies</td></tr>}
                </tbody>
                {b2cSmall.length > 0 && (
                  <tfoot className="border-t-2 border-slate-300 bg-slate-50 font-bold text-slate-800 text-xs">
                    <tr>
                      <td className="px-4 py-2.5 uppercase">Total ({b2cSmall.length})</td>
                      <td className="px-4 py-2.5 text-right">{fmtINR(b2cSmall.reduce((s: number, r: any) => s + Number(r.taxableValue || 0), 0))}</td>
                      <td className="px-4 py-2.5 text-right">{fmtINR(b2cSmall.reduce((s: number, r: any) => s + Number(r.gstAmount || 0), 0))}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-bold text-slate-800 text-xs uppercase tracking-wider">Exports</h3>
              <span className="text-xs font-semibold text-slate-500">{exportsList.length} records</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="text-left px-4 py-2.5">Invoice No</th>
                    <th className="text-left px-4 py-2.5">Export Type</th>
                    <th className="text-right px-4 py-2.5">Taxable Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {exportsList.map((row: any, i: number) => (
                    <tr key={i} className="hover:bg-slate-50/80 transition">
                      <td className="px-4 py-2.5 font-mono text-xs">
                        {row._id || row.invoiceId ? (
                          <Link href={`/dashboard/sales/${row._id || row.invoiceId}/edit`} className="text-indigo-600 hover:text-indigo-800 hover:underline font-semibold">
                            {row.invoiceNumber}
                          </Link>
                        ) : row.invoiceNumber}
                      </td>
                      <td className="px-4 py-2.5 text-slate-700">{row.exportType}</td>
                      <td className="px-4 py-2.5 text-right font-semibold">{fmtINR(row.taxableValue || 0)}</td>
                    </tr>
                  ))}
                  {!exportsList.length && <tr><td colSpan={3} className="px-4 py-5 text-center text-slate-400 text-xs">No Export Supplies</td></tr>}
                </tbody>
                {exportsList.length > 0 && (
                  <tfoot className="border-t-2 border-slate-300 bg-slate-50 font-bold text-slate-800 text-xs">
                    <tr>
                      <td colSpan={2} className="px-4 py-2.5 uppercase">Exports Total ({exportsList.length})</td>
                      <td className="px-4 py-2.5 text-right">{fmtINR(exportsList.reduce((s: number, r: any) => s + Number(r.taxableValue || 0), 0))}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </div>
      </div>
    </DetailedReportShell>
  );
}
