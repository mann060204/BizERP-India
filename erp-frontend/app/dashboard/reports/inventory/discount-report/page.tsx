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
import { Search, Loader2, Tag } from 'lucide-react';
import toast from 'react-hot-toast';

export default function DiscountReportPage() {
  const [customerDiscounts, setCustomerDiscounts] = useState<any[]>([]);
  const [supplierDiscounts, setSupplierDiscounts] = useState<any[]>([]);
  const [combinedRows, setCombinedRows] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const [tab, setTab] = useState<'all' | 'customer' | 'supplier'>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await reportsApi.getDiscountReport({
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        type: tab,
        search: search.trim() || undefined,
      });
      const payload = res.data?.data || {};
      setCustomerDiscounts(payload.customerDiscounts || []);
      setSupplierDiscounts(payload.supplierDiscounts || []);
      setCombinedRows(payload.data || []);
      setSummary(payload.summary || null);
    } catch {
      toast.error('Failed to load Discount Report');
      setCombinedRows([]);
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, tab, search]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const activeRows =
    tab === 'customer'
      ? customerDiscounts
      : tab === 'supplier'
        ? supplierDiscounts
        : combinedRows;

  const exportCols: ExportColumn[] = [
    { label: 'Type', getValue: (r) => `${r.type} Discount` },
    { label: 'Party Name', getValue: (r) => r.partyName || '-' },
    { label: 'Invoice / Bill No', getValue: (r) => r.voucherNumber || '-' },
    { label: 'Transaction Date', getValue: (r) => fmtDate(r.transactionDate) },
    { label: 'Original Amount (Rs)', getValue: (r) => Number(r.originalAmount || 0).toFixed(2) },
    { label: 'Discount Amount (Rs)', getValue: (r) => Number(r.discountAmount || 0).toFixed(2) },
    { label: 'Final Amount (Rs)', getValue: (r) => Number(r.finalAmount || 0).toFixed(2) },
  ];

  const handleExcel = () => {
    if (!activeRows.length) {
      toast.error('No discount records to export');
      return;
    }
    exportReportExcel('Discount_Report', 'Discounts', exportCols, activeRows, [
      'SEPARATE TOTALS',
      `Customer Disc: ${fmtINR(summary?.totalCustomerDiscounts || 0)}`,
      `Supplier Disc: ${fmtINR(summary?.totalSupplierDiscounts || 0)}`,
      '',
      '',
      Number(
        (summary?.totalCustomerDiscounts || 0) + (summary?.totalSupplierDiscounts || 0)
      ).toFixed(2),
      '',
    ]);
  };

  const handlePDF = () => {
    exportReportPDF(
      'Discount_Report',
      'Customer & Supplier Discount Report',
      `Customer Discounts Given: ${fmtINR(summary?.totalCustomerDiscounts || 0)} | Supplier Discounts Received: ${fmtINR(summary?.totalSupplierDiscounts || 0)}`,
      exportCols,
      activeRows
    );
  };

  const renderSectionTable = (title: string, rows: any[], accent: 'blue' | 'amber', totalLabel: string, totalVal: number) => (
    <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
      <div
        className={`px-4 py-2.5 border-b border-slate-200 flex items-center justify-between ${
          accent === 'blue' ? 'bg-blue-50/70' : 'bg-amber-50/70'
        }`}
      >
        <span className="text-xs font-bold text-slate-900">
          {title} ({rows.length})
        </span>
        <span
          className={`text-xs font-extrabold ${
            accent === 'blue' ? 'text-blue-800' : 'text-amber-800'
          }`}
        >
          {totalLabel}: {fmtINR(totalVal)}
        </span>
      </div>

      {rows.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-500">No discounts recorded in this view.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                <th className="px-3 py-2.5 border-r border-slate-200">
                  {accent === 'blue' ? 'Customer Name' : 'Supplier Name'}
                </th>
                <th className="px-3 py-2.5 border-r border-slate-200">
                  {accent === 'blue' ? 'Invoice Number' : 'Purchase Bill No'}
                </th>
                <th className="px-3 py-2.5 border-r border-slate-200 text-center">Transaction Date</th>
                <th className="px-3 py-2.5 border-r border-slate-200 text-right">Original Amount</th>
                <th className="px-3 py-2.5 border-r border-slate-200 text-right">Discount Amount</th>
                <th className="px-3 py-2.5 text-right">Final Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {rows.map((r, i) => (
                <tr key={`${r.voucherId}-${i}`} className="hover:bg-slate-50/80">
                  <td className="px-3 py-2 border-r border-slate-200 font-semibold text-slate-900">
                    {r.partyId ? (
                      <Link
                        href={
                          accent === 'blue'
                            ? `/dashboard/reports/customers/customer-360?customerId=${r.partyId}`
                            : `/dashboard/reports/suppliers/supplier-360?supplierId=${r.partyId}`
                        }
                        className={accent === 'blue' ? 'text-blue-700 hover:underline' : 'text-amber-700 hover:underline'}
                      >
                        {r.partyName}
                      </Link>
                    ) : (
                      r.partyName
                    )}
                  </td>
                  <td className="px-3 py-2 border-r border-slate-200 font-medium text-indigo-700">
                    {r.voucherId ? (
                      <Link
                        href={
                          accent === 'blue'
                            ? `/dashboard/sales/${r.voucherId}/edit`
                            : `/dashboard/purchases/${r.voucherId}/edit`
                        }
                        className="hover:underline"
                      >
                        {r.voucherNumber}
                      </Link>
                    ) : (
                      r.voucherNumber
                    )}
                  </td>
                  <td className="px-3 py-2 border-r border-slate-200 text-center text-slate-600">
                    {fmtDate(r.transactionDate)}
                  </td>
                  <td className="px-3 py-2 border-r border-slate-200 text-right text-slate-700">
                    {fmtINR(r.originalAmount)}
                  </td>
                  <td
                    className={`px-3 py-2 border-r border-slate-200 text-right font-bold ${
                      accent === 'blue' ? 'text-rose-600' : 'text-emerald-700'
                    }`}
                  >
                    {fmtINR(r.discountAmount)}
                  </td>
                  <td className="px-3 py-2 text-right font-bold text-slate-900">
                    {fmtINR(r.finalAmount)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
                <td colSpan={3} className="px-3 py-2.5 text-right border-r border-slate-200">
                  {totalLabel}
                </td>
                <td className="px-3 py-2.5 text-right border-r border-slate-200">
                  {fmtINR(rows.reduce((s, r) => s + Number(r.originalAmount || 0), 0))}
                </td>
                <td
                  className={`px-3 py-2.5 text-right border-r border-slate-200 ${
                    accent === 'blue' ? 'text-rose-700' : 'text-emerald-700'
                  }`}
                >
                  {fmtINR(totalVal)}
                </td>
                <td className="px-3 py-2.5 text-right">
                  {fmtINR(rows.reduce((s, r) => s + Number(r.finalAmount || 0), 0))}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );

  return (
    <DetailedReportShell
      title="Discount Report"
      subtitle="Track discounts given to customers on sales invoices and discounts received from suppliers on purchase bills separately."
      badge="Inventory"
      onExportExcel={handleExcel}
      onExportPDF={handlePDF}
      onRefresh={fetchReport}
      loading={loading}
      filters={
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-4 flex gap-1.5">
            {(
              [
                { k: 'all', label: 'All (Separate Sections)' },
                { k: 'customer', label: `Customers (${customerDiscounts.length})` },
                { k: 'supplier', label: `Suppliers (${supplierDiscounts.length})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.k}
                type="button"
                onClick={() => setTab(opt.k)}
                className={`flex-1 py-2 px-2 rounded-lg text-xs font-bold border transition ${
                  tab === opt.k
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="md:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">From Date</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-purple-500"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">To Date</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-purple-500"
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
                placeholder="Search customer, supplier, invoice or bill no..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-purple-500"
              />
            </div>
          </div>
        </div>
      }
      summaryCards={
        summary && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-rose-200 rounded-xl p-3.5 shadow-sm bg-rose-50/20">
              <p className="text-[11px] font-semibold uppercase text-rose-700">
                Total Customer Discounts Given
              </p>
              <p className="text-xl font-bold text-rose-700 mt-1">
                {fmtINR(summary.totalCustomerDiscounts || 0)}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Across {summary.customerCount || 0} sales invoice(s)
              </p>
            </div>

            <div className="bg-white border border-emerald-200 rounded-xl p-3.5 shadow-sm bg-emerald-50/20">
              <p className="text-[11px] font-semibold uppercase text-emerald-700">
                Total Supplier Discounts Received
              </p>
              <p className="text-xl font-bold text-emerald-700 mt-1">
                {fmtINR(summary.totalSupplierDiscounts || 0)}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Across {summary.supplierCount || 0} purchase bill(s)
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">
                Customer Final Billed Value
              </p>
              <p className="text-xl font-bold text-slate-900 mt-1">
                {fmtINR(summary.customerFinalTotal || 0)}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">
                Supplier Final Purchase Value
              </p>
              <p className="text-xl font-bold text-slate-900 mt-1">
                {fmtINR(summary.supplierFinalTotal || 0)}
              </p>
            </div>
          </div>
        )
      }
    >
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl py-16 flex justify-center">
          <Loader2 className="w-7 h-7 animate-spin text-purple-600" />
        </div>
      ) : activeRows.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-14 text-center">
          <Tag className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="text-sm font-semibold text-slate-700">No discounts found</p>
          <p className="text-xs text-slate-500 mt-1">
            Discounts recorded on sales invoices and purchase bills will appear here automatically.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {(tab === 'all' || tab === 'customer') &&
            renderSectionTable(
              'Customer-Wise Sales Discounts Given',
              customerDiscounts,
              'blue',
              'Total Customer Discounts',
              summary?.totalCustomerDiscounts || 0
            )}

          {(tab === 'all' || tab === 'supplier') &&
            renderSectionTable(
              'Supplier-Wise Purchase Discounts Received',
              supplierDiscounts,
              'amber',
              'Total Supplier Discounts',
              summary?.totalSupplierDiscounts || 0
            )}
        </div>
      )}
    </DetailedReportShell>
  );
}
