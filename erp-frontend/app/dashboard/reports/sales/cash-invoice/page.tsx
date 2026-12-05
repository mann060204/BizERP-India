'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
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
import {
  safeNum,
  getPresetRange,
  formatDateForAPI,
  currentFYStart,
  extractArray,
} from '../../../../../lib/report-utils';
import { Search, Loader2, Banknote } from 'lucide-react';
import toast from 'react-hot-toast';

export default function CashInvoiceReportPage() {
  const [fromDate, setFromDate] = useState(formatDateForAPI(currentFYStart()));
  const [toDate, setToDate] = useState(formatDateForAPI(new Date()));
  const [paymentMode, setPaymentMode] = useState('');
  const [invoiceType, setInvoiceType] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');

  const [summary, setSummary] = useState<any>(null);
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const params: any = { fromDate, toDate };
      if (paymentMode) params.paymentMode = paymentMode;
      if (invoiceType) params.invoiceType = invoiceType;
      if (statusFilter) params.status = statusFilter;

      const res = await reportsApi.getCashInvoiceReport(params);
      setSummary(
        (res as any)?.data?.data?.summary || (res as any)?.data?.summary || (res as any)?.summary || null
      );
      setRows(extractArray(res));
    } catch {
      toast.error('Failed to load Cash Invoice Report');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, paymentMode, invoiceType, statusFilter]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const applyPreset = (key: string) => {
    const r = getPresetRange(key as any);
    setFromDate(r.from);
    setToDate(r.to);
  };

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      `${r.invoiceNumber || ''} ${r.customerName || ''} ${r.paymentMode || ''} ${r.soldBy || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [rows, search]);

  const exportCols: ExportColumn[] = [
    { label: 'Invoice No.', getValue: (r) => r.invoiceNumber || '-' },
    { label: 'Date', getValue: (r) => fmtDate(r.invoiceDate) },
    { label: 'Customer', getValue: (r) => r.customerName || 'Cash Customer' },
    { label: 'Payment Mode', getValue: (r) => r.paymentMode || 'Cash' },
    { label: 'Subtotal (Rs)', getValue: (r) => Number(r.subtotal || 0).toFixed(2) },
    { label: 'Discount (Rs)', getValue: (r) => Number(r.discount || 0).toFixed(2) },
    { label: 'GST (Rs)', getValue: (r) => Number(r.gst || 0).toFixed(2) },
    { label: 'Grand Total (Rs)', getValue: (r) => Number(r.grandTotal || 0).toFixed(2) },
    { label: 'Received (Rs)', getValue: (r) => Number(r.amountReceived || 0).toFixed(2) },
    { label: 'Balance (Rs)', getValue: (r) => Number(r.balance || 0).toFixed(2) },
    { label: 'Status', getValue: (r) => r.status || '-' },
  ];

  const handleExcel = () => {
    if (!filteredRows.length) {
      toast.error('No invoices to export');
      return;
    }
    exportReportExcel('Cash_Invoice_Report', 'Cash Invoices', exportCols, filteredRows, [
      'TOTAL',
      '',
      `${filteredRows.length} invoices`,
      '',
      filteredRows.reduce((s, r) => s + safeNum(r.subtotal), 0).toFixed(2),
      filteredRows.reduce((s, r) => s + safeNum(r.discount), 0).toFixed(2),
      filteredRows.reduce((s, r) => s + safeNum(r.gst), 0).toFixed(2),
      filteredRows.reduce((s, r) => s + safeNum(r.grandTotal), 0).toFixed(2),
      filteredRows.reduce((s, r) => s + safeNum(r.amountReceived), 0).toFixed(2),
      filteredRows.reduce((s, r) => s + safeNum(r.balance), 0).toFixed(2),
      '',
    ]);
  };

  const handlePDF = () => {
    if (!filteredRows.length) {
      toast.error('No invoices to export');
      return;
    }
    exportReportPDF(
      'Cash_Invoice_Report',
      'Cash Invoice Report',
      `Period: ${fromDate} to ${toDate} | Total Sales: ${fmtINR(summary?.totalSales || 0)}`,
      exportCols,
      filteredRows
    );
  };

  return (
    <DetailedReportShell
      title="Cash Invoice Report"
      subtitle="Detailed register of cash sales invoices with payment modes, discounts, GST, and pending balances."
      badge="Sales"
      onExportExcel={handleExcel}
      onExportPDF={handlePDF}
      onRefresh={fetchReport}
      loading={loading}
      filters={
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5 pb-2 border-b border-slate-100">
            {[
              { label: 'Today', key: 'today' },
              { label: 'Yesterday', key: 'yesterday' },
              { label: 'This Month', key: 'this_month' },
              { label: 'Last Month', key: 'last_month' },
              { label: 'This FY', key: 'this_fy' },
            ].map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => applyPreset(p.key)}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-[11px] font-semibold text-slate-700"
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">From Date</label>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">To Date</label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Type</label>
              <select
                value={invoiceType}
                onChange={(e) => setInvoiceType(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white"
              >
                <option value="">All Types</option>
                <option value="GST">GST</option>
                <option value="NON-GST">NON-GST</option>
                <option value="Bill of Supply">Bill of Supply</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Mode</label>
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white"
              >
                <option value="">All Modes</option>
                <option value="Cash">Cash</option>
                <option value="UPI">UPI</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Cheque">Cheque</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Status</label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white"
              >
                <option value="">All</option>
                <option value="paid">Paid</option>
                <option value="partial">Partial</option>
                <option value="overdue">Overdue</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Search</label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Inv / Customer..."
                  className="w-full pl-8 pr-2 py-2 rounded-lg border border-slate-200 text-xs"
                />
              </div>
            </div>
          </div>
        </div>
      }
      summaryCards={
        summary && (
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Invoices</p>
              <p className="text-lg font-bold text-slate-900 mt-0.5">{safeNum(summary.totalInvoices)}</p>
            </div>
            <div className="bg-white border border-emerald-200 rounded-xl p-3 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-emerald-700">Total Sales</p>
              <p className="text-lg font-bold text-emerald-700 mt-0.5">{fmtINR(summary.totalSales)}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-rose-700">Discount</p>
              <p className="text-lg font-bold text-rose-700 mt-0.5">{fmtINR(summary.totalDiscount)}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-indigo-700">Total GST</p>
              <p className="text-lg font-bold text-indigo-700 mt-0.5">{fmtINR(summary.totalGST)}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-blue-700">Received</p>
              <p className="text-lg font-bold text-blue-700 mt-0.5">{fmtINR(summary.totalReceived)}</p>
            </div>
            <div className="bg-white border border-amber-200 rounded-xl p-3 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-amber-700">Outstanding</p>
              <p className="text-lg font-bold text-amber-800 mt-0.5">{fmtINR(summary.totalOutstanding)}</p>
            </div>
          </div>
        )
      }
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-7 h-7 animate-spin text-emerald-600" />
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="p-14 text-center">
            <Banknote className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-700">No cash invoices found</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                  <th className="px-3 py-2.5 border-r border-slate-200">Invoice No.</th>
                  <th className="px-3 py-2.5 border-r border-slate-200">Date</th>
                  <th className="px-3 py-2.5 border-r border-slate-200">Customer</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-center">Mode</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-right">Subtotal</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-right">Discount</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-right">GST</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-right">Grand Total</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-right">Received</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-right">Balance</th>
                  <th className="px-3 py-2.5 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredRows.map((r, i) => (
                  <tr key={i} className="hover:bg-slate-50/80">
                    <td className="px-3 py-2 border-r border-slate-200 font-mono font-semibold text-indigo-700">
                      {r._id || r.invoiceId ? (
                        <Link href={`/dashboard/sales/${r._id || r.invoiceId}/edit`} className="hover:underline">
                          {r.invoiceNumber || '-'}
                        </Link>
                      ) : (
                        r.invoiceNumber || '-'
                      )}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-slate-600 whitespace-nowrap">
                      {fmtDate(r.invoiceDate)}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 font-semibold text-slate-900">
                      {r.customerId ? (
                        <Link
                          href={`/dashboard/reports/customers/customer-360?customerId=${r.customerId}`}
                          className="text-blue-700 hover:underline"
                        >
                          {r.customerName}
                        </Link>
                      ) : (
                        r.customerName || 'Cash Customer'
                      )}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-center">
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                        {r.paymentMode || 'Cash'}
                      </span>
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-right">{fmtINR(r.subtotal)}</td>
                    <td className="px-3 py-2 border-r border-slate-200 text-right text-rose-600">
                      {safeNum(r.discount) > 0 ? fmtINR(r.discount) : '-'}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-right text-indigo-700">
                      {safeNum(r.gst) > 0 ? fmtINR(r.gst) : '-'}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-right font-bold text-slate-900">
                      {fmtINR(r.grandTotal)}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-right font-semibold text-emerald-700">
                      {fmtINR(r.amountReceived)}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-right font-semibold text-amber-700">
                      {safeNum(r.balance) > 0 ? fmtINR(r.balance) : '-'}
                    </td>
                    <td className="px-3 py-2 text-center capitalize font-semibold">{r.status}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
                  <td colSpan={4} className="px-3 py-2.5 border-r border-slate-200 text-right">
                    Total ({filteredRows.length})
                  </td>
                  <td className="px-3 py-2.5 border-r border-slate-200 text-right">
                    {fmtINR(filteredRows.reduce((s, r) => s + safeNum(r.subtotal), 0))}
                  </td>
                  <td className="px-3 py-2.5 border-r border-slate-200 text-right text-rose-700">
                    {fmtINR(filteredRows.reduce((s, r) => s + safeNum(r.discount), 0))}
                  </td>
                  <td className="px-3 py-2.5 border-r border-slate-200 text-right text-indigo-700">
                    {fmtINR(filteredRows.reduce((s, r) => s + safeNum(r.gst), 0))}
                  </td>
                  <td className="px-3 py-2.5 border-r border-slate-200 text-right">
                    {fmtINR(filteredRows.reduce((s, r) => s + safeNum(r.grandTotal), 0))}
                  </td>
                  <td className="px-3 py-2.5 border-r border-slate-200 text-right text-emerald-700">
                    {fmtINR(filteredRows.reduce((s, r) => s + safeNum(r.amountReceived), 0))}
                  </td>
                  <td className="px-3 py-2.5 border-r border-slate-200 text-right text-amber-800">
                    {fmtINR(filteredRows.reduce((s, r) => s + safeNum(r.balance), 0))}
                  </td>
                  <td className="px-3 py-2.5" />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </DetailedReportShell>
  );
}
