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
import { Search, Loader2, Package } from 'lucide-react';
import toast from 'react-hot-toast';

export default function ItemReportByCustomerPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [products, setProducts] = useState<{ _id: string; name: string; unit?: string }[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const [productId, setProductId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await reportsApi.getInventoryWiseCustomerSummary({
        productId: productId || undefined,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        search: search.trim() || undefined,
      });
      const payload = res.data?.data || {};
      setRows(payload.data || []);
      setSummary(payload.summary || null);
      if (Array.isArray(payload.products)) setProducts(payload.products);
    } catch {
      toast.error('Failed to load Item Report by Customer');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [productId, fromDate, toDate, search]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const exportCols: ExportColumn[] = [
    { label: 'Customer Name', getValue: (r) => r.customerName || '-' },
    { label: 'Item Name', getValue: (r) => r.itemName || '-' },
    { label: 'Batch / Lot No', getValue: (r) => r.batchNo || '-' },
    { label: 'Qty Purchased', getValue: (r) => `${r.quantity ?? r.quantitySold ?? 0} ${r.unit || ''}`.trim() },
    { label: 'Purchase Date', getValue: (r) => fmtDate(r.purchaseDate || r.lastPurchaseDate) },
    { label: 'Invoice Number', getValue: (r) => r.invoiceNumber || '-' },
    { label: 'Total Amount (Rs)', getValue: (r) => Number(r.totalAmount ?? r.salesValue ?? 0).toFixed(2) },
  ];

  const handleExcel = () => {
    if (!rows.length) {
      toast.error('No records to export');
      return;
    }
    exportReportExcel('Item_Report_By_Customer', 'Item By Customer', exportCols, rows, [
      'TOTAL',
      '',
      '',
      summary?.totalItemsSold ?? 0,
      '',
      `${summary?.totalInvoices ?? 0} Invoices`,
      Number(summary?.totalRevenue || 0).toFixed(2),
    ]);
  };

  const handlePDF = () => {
    if (!rows.length) {
      toast.error('No records to export');
      return;
    }
    const itemLabel = productId
      ? products.find((p) => p._id === productId)?.name || 'Selected Item'
      : 'All Items';
    exportReportPDF(
      'Item_Report_By_Customer',
      'Item Report by Customer',
      `Item: ${itemLabel}${fromDate || toDate ? ` | Period: ${fromDate || 'Start'} to ${toDate || 'Today'}` : ''}`,
      exportCols,
      rows,
      ['TOTAL', '', '', summary?.totalItemsSold ?? 0, '', '', fmtINR(summary?.totalRevenue || 0)]
    );
  };

  return (
    <DetailedReportShell
      title="Item Report by Customer"
      subtitle="Select any item to view all customers who purchased it, with dates, invoice numbers, and totals."
      badge="Customers"
      onExportExcel={handleExcel}
      onExportPDF={handlePDF}
      onRefresh={fetchReport}
      loading={loading}
      filters={
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-4">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Select Item
            </label>
            <select
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-900 bg-white focus:outline-none focus:border-indigo-500"
            >
              <option value="">All Items ({products.length})</option>
              {products.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">From Date</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">To Date</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="md:col-span-4">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Search</label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search customer, item, or invoice no..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>
        </div>
      }
      summaryCards={
        summary && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Unique Customers
              </p>
              <p className="text-xl font-bold text-slate-900 mt-1">{summary.totalCustomers || 0}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Invoices Matched
              </p>
              <p className="text-xl font-bold text-slate-900 mt-1">{summary.totalInvoices ?? rows.length}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Total Quantity Purchased
              </p>
              <p className="text-xl font-bold text-indigo-700 mt-1">
                {parseFloat(Number(summary.totalItemsSold || 0).toFixed(3))}
              </p>
            </div>
            <div className="bg-white border border-emerald-200 rounded-xl p-3.5 shadow-sm bg-emerald-50/30">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                Total Sales Amount
              </p>
              <p className="text-xl font-bold text-emerald-700 mt-1">
                {fmtINR(summary.totalRevenue || 0)}
              </p>
            </div>
          </div>
        )
      }
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
          </div>
        ) : rows.length === 0 ? (
          <div className="p-14 text-center">
            <Package className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-700">No purchase records found</p>
            <p className="text-xs text-slate-500 mt-1">
              Try selecting a different item or clearing the date range filter.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                  <th className="px-3 py-2.5 border-r border-slate-200">Customer Name</th>
                  <th className="px-3 py-2.5 border-r border-slate-200">Item Name</th>
                  <th className="px-3 py-2.5 border-r border-slate-200">Batch / Lot No</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-right">Qty Purchased</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-center">Purchase Date</th>
                  <th className="px-3 py-2.5 border-r border-slate-200">Invoice Number</th>
                  <th className="px-3 py-2.5 text-right">Total Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {rows.map((r, i) => (
                  <tr key={`${r.invoiceId}-${i}`} className="hover:bg-slate-50/80">
                    <td className="px-3 py-2 border-r border-slate-200 font-semibold text-slate-900">
                      {r.customerId ? (
                        <Link
                          href={`/dashboard/reports/customers/customer-360?customerId=${r.customerId}`}
                          className="text-blue-700 hover:underline"
                        >
                          {r.customerName}
                        </Link>
                      ) : (
                        r.customerName
                      )}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-slate-800">{r.itemName}</td>
                    <td className="px-3 py-2 border-r border-slate-200 font-mono text-[11px] text-slate-600">
                      {r.batchNo || '-'}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-right font-semibold text-slate-800">
                      {parseFloat(Number(r.quantity || 0).toFixed(3))} {r.unit}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-center text-slate-600">
                      {fmtDate(r.purchaseDate)}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 font-medium">
                      {r.invoiceId ? (
                        <Link
                          href={`/dashboard/sales/${r.invoiceId}/edit`}
                          className="text-indigo-700 hover:underline"
                        >
                          {r.invoiceNumber}
                        </Link>
                      ) : (
                        r.invoiceNumber
                      )}
                    </td>
                    <td className="px-3 py-2 text-right font-bold text-slate-900">
                      {fmtINR(r.totalAmount)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
                  <td colSpan={3} className="px-3 py-2.5 text-right border-r border-slate-200">
                    Total ({rows.length} entries)
                  </td>
                  <td className="px-3 py-2.5 text-right border-r border-slate-200">
                    {parseFloat(Number(summary?.totalItemsSold || 0).toFixed(3))}
                  </td>
                  <td colSpan={2} className="px-3 py-2.5 border-r border-slate-200" />
                  <td className="px-3 py-2.5 text-right text-emerald-700">
                    {fmtINR(summary?.totalRevenue || 0)}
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
