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
import { Search, Loader2, ShoppingCart } from 'lucide-react';
import toast from 'react-hot-toast';

export default function CustomerReportByItemPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [customers, setCustomers] = useState<{ _id: string; name: string; mobile?: string }[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const [customerId, setCustomerId] = useState('');
  const [category, setCategory] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await reportsApi.getCustomerWiseItemSales({
        customerId: customerId || undefined,
        category: category || undefined,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        search: search.trim() || undefined,
      });
      const payload = res.data?.data || {};
      setRows(payload.data || []);
      setSummary(payload.summary || null);
      if (Array.isArray(payload.customers)) setCustomers(payload.customers);
      if (Array.isArray(payload.categories)) setCategories(payload.categories);
    } catch {
      toast.error('Failed to load Customer Report by Item');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [customerId, category, fromDate, toDate, search]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const exportCols: ExportColumn[] = [
    { label: 'Date', getValue: (r) => fmtDate(r.purchaseDate) },
    { label: 'Invoice No', getValue: (r) => r.invoiceNumber || '-' },
    { label: 'Customer', getValue: (r) => r.customerName || '-' },
    { label: 'Category', getValue: (r) => r.category || '-' },
    { label: 'Item Name', getValue: (r) => r.itemName || '-' },
    { label: 'Batch / Lot No', getValue: (r) => r.batchNo || '-' },
    { label: 'Shade', getValue: (r) => r.shade || '-' },
    { label: 'Qty', getValue: (r) => `${r.quantity} ${r.unit || ''}`.trim() },
    { label: 'Rate (Rs)', getValue: (r) => Number(r.rate || 0).toFixed(2) },
    { label: 'Discount (Rs)', getValue: (r) => Number(r.discountAmount || 0).toFixed(2) },
    { label: 'Total Amount (Rs)', getValue: (r) => Number(r.totalAmount || 0).toFixed(2) },
  ];

  const handleExcel = () => {
    if (!rows.length) {
      toast.error('No records to export');
      return;
    }
    exportReportExcel('Customer_Report_By_Item', 'Customer Items', exportCols, rows, [
      'TOTAL',
      '',
      '',
      '',
      '',
      '',
      '',
      summary?.totalProductsSold ?? 0,
      '',
      Number(summary?.totalDiscount || 0).toFixed(2),
      Number(summary?.revenueGenerated || 0).toFixed(2),
    ]);
  };

  const handlePDF = () => {
    const custLabel = customerId
      ? customers.find((c) => c._id === customerId)?.name || 'Selected Customer'
      : 'All Customers';
    exportReportPDF(
      'Customer_Report_By_Item',
      'Customer Report by Item',
      `Customer: ${custLabel}${category ? ` | Category: ${category}` : ''}${fromDate || toDate ? ` | Period: ${fromDate || 'Start'} to ${toDate || 'Today'}` : ''}`,
      exportCols,
      rows,
      [
        'TOTAL',
        '',
        '',
        '',
        '',
        '',
        '',
        summary?.totalProductsSold ?? 0,
        '',
        fmtINR(summary?.totalDiscount || 0),
        fmtINR(summary?.revenueGenerated || 0),
      ]
    );
  };

  return (
    <DetailedReportShell
      title="Customer Report by Item"
      subtitle="Select a customer to view all purchased items (fabric, blinds, bedsheets, etc.) with batch/lot, shade, quantity, rate, and discounts."
      badge="Customers"
      onExportExcel={handleExcel}
      onExportPDF={handlePDF}
      onRefresh={fetchReport}
      loading={loading}
      filters={
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-3">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Select Customer / Party
            </label>
            <select
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-900 bg-white focus:outline-none focus:border-blue-500"
            >
              <option value="">All Customers ({customers.length})</option>
              <option value="cash">Cash Customer</option>
              {customers.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.name} {c.mobile ? `(${c.mobile})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Category / Group
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-900 bg-white focus:outline-none focus:border-blue-500"
            >
              <option value="">All Products</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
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
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">To Date</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Search</label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search item, batch, shade, invoice..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>
        </div>
      }
      summaryCards={
        summary && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Customers</p>
              <p className="text-xl font-bold text-slate-900 mt-1">{summary.totalCustomers || 0}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">
                Total Quantity Bought
              </p>
              <p className="text-xl font-bold text-indigo-700 mt-1">
                {parseFloat(Number(summary.totalProductsSold || 0).toFixed(3))}
              </p>
            </div>
            <div className="bg-white border border-amber-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-amber-700">Total Discount</p>
              <p className="text-xl font-bold text-amber-700 mt-1">
                {fmtINR(summary.totalDiscount || 0)}
              </p>
            </div>
            <div className="bg-white border border-emerald-200 rounded-xl p-3.5 shadow-sm bg-emerald-50/30">
              <p className="text-[11px] font-semibold uppercase text-emerald-700">
                Total Purchase Amount
              </p>
              <p className="text-xl font-bold text-emerald-700 mt-1">
                {fmtINR(summary.revenueGenerated || 0)}
              </p>
            </div>
          </div>
        )
      }
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
          </div>
        ) : rows.length === 0 ? (
          <div className="p-14 text-center">
            <ShoppingCart className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-700">No purchased items found</p>
            <p className="text-xs text-slate-500 mt-1">
              Try changing the selected customer, category, or date range.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                  <th className="px-3 py-2.5 border-r border-slate-200">Date / Inv No</th>
                  <th className="px-3 py-2.5 border-r border-slate-200">Customer</th>
                  <th className="px-3 py-2.5 border-r border-slate-200">Item Name</th>
                  <th className="px-3 py-2.5 border-r border-slate-200">Category</th>
                  <th className="px-3 py-2.5 border-r border-slate-200">Batch/Lot No</th>
                  <th className="px-3 py-2.5 border-r border-slate-200">Shade</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-right">Qty</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-right">Rate</th>
                  <th className="px-3 py-2.5 border-r border-slate-200 text-right">Discount</th>
                  <th className="px-3 py-2.5 text-right">Total Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {rows.map((r, i) => (
                  <tr key={`${r.invoiceId}-${i}`} className="hover:bg-slate-50/80">
                    <td className="px-3 py-2 border-r border-slate-200 whitespace-nowrap">
                      <div className="text-slate-600">{fmtDate(r.purchaseDate)}</div>
                      {r.invoiceId ? (
                        <Link
                          href={`/dashboard/sales/${r.invoiceId}/edit`}
                          className="text-[11px] font-semibold text-indigo-700 hover:underline"
                        >
                          {r.invoiceNumber}
                        </Link>
                      ) : (
                        <span className="text-[11px] text-slate-500">{r.invoiceNumber}</span>
                      )}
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
                        r.customerName
                      )}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 font-medium text-slate-900">
                      {r.itemName}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700">
                        {r.category}
                      </span>
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 font-mono text-[11px] text-slate-700">
                      {r.batchNo || '-'}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-slate-600">
                      {r.shade || '-'}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-right font-semibold">
                      {parseFloat(Number(r.quantity || 0).toFixed(3))} {r.unit}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-right text-slate-700">
                      {fmtINR(r.rate)}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-right text-rose-600 font-medium">
                      {r.discountAmount > 0
                        ? `${fmtINR(r.discountAmount)}${r.discountPercent > 0 ? ` (${r.discountPercent}%)` : ''}`
                        : '-'}
                    </td>
                    <td className="px-3 py-2 text-right font-bold text-slate-900">
                      {fmtINR(r.totalAmount)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
                  <td colSpan={6} className="px-3 py-2.5 text-right border-r border-slate-200">
                    Total ({rows.length} items)
                  </td>
                  <td className="px-3 py-2.5 text-right border-r border-slate-200">
                    {parseFloat(Number(summary?.totalProductsSold || 0).toFixed(3))}
                  </td>
                  <td className="px-3 py-2.5 border-r border-slate-200" />
                  <td className="px-3 py-2.5 text-right border-r border-slate-200 text-rose-600">
                    {fmtINR(summary?.totalDiscount || 0)}
                  </td>
                  <td className="px-3 py-2.5 text-right text-emerald-700">
                    {fmtINR(summary?.revenueGenerated || 0)}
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
