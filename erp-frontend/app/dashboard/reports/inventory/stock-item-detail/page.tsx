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
  getMonthDateRange,
  ExportColumn,
} from '../../../../../lib/report-export';
import { Search, Loader2, Layers, ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import toast from 'react-hot-toast';

export default function StockDetailAndBatchReportPage() {
  const defaultRange = getMonthDateRange();
  const [fromDate, setFromDate] = useState(defaultRange.fromDate);
  const [toDate, setToDate] = useState(defaultRange.toDate);
  const [productId, setProductId] = useState('');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'both' | 'batch' | 'history'>('both');

  const [batchRows, setBatchRows] = useState<any[]>([]);
  const [movements, setMovements] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await reportsApi.getStockItemDetail({
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        productId: productId || undefined,
        search: search.trim() || undefined,
      });
      const payload = res.data?.data || {};
      setBatchRows(payload.batchStockRows || []);
      setMovements(payload.movements || []);
      setSummary(payload.summary || null);
      if (Array.isArray(payload.products)) setProducts(payload.products);
    } catch {
      toast.error('Failed to load Item Batch / Stock Report');
      setBatchRows([]);
      setMovements([]);
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, productId, search]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const batchExportCols: ExportColumn[] = [
    { label: 'Item Name', getValue: (r) => r.itemName || '-' },
    { label: 'Design No', getValue: (r) => r.designNo || '-' },
    { label: 'Material', getValue: (r) => r.materialType || '-' },
    { label: 'Width', getValue: (r) => r.fabricWidth || '-' },
    { label: 'Supplier / Mill', getValue: (r) => r.supplierMillName || '-' },
    { label: 'Batch/Lot No', getValue: (r) => r.batchNo || '-' },
    { label: 'Shade', getValue: (r) => r.shade || '-' },
    { label: 'Rack', getValue: (r) => r.rack || '-' },
    { label: 'Opening Qty', getValue: (r) => `${r.openingQty} ${r.unit || ''}`.trim() },
    { label: 'In Qty', getValue: (r) => (r.inQty > 0 ? `${r.inQty} ${r.unit || ''}`.trim() : 0) },
    { label: 'Out Qty', getValue: (r) => (r.outQty > 0 ? `${r.outQty} ${r.unit || ''}`.trim() : 0) },
    { label: 'Closing Qty', getValue: (r) => `${r.closingQty} ${r.unit || ''}`.trim() },
    { label: 'Stock Value (Rs)', getValue: (r) => Number(r.stockValue || 0).toFixed(2) },
  ];

  const movementExportCols: ExportColumn[] = [
    { label: 'Date', getValue: (m) => fmtDate(m.date) },
    { label: 'Voucher No', getValue: (m) => m.voucherNo || '-' },
    { label: 'Type', getValue: (m) => m.type || '-' },
    { label: 'Customer / Supplier', getValue: (m) => `${m.partyType ? `${m.partyType}: ` : ''}${m.partyName || '-'}` },
    { label: 'Item Name', getValue: (m) => m.itemName || '-' },
    { label: 'Batch/Lot No', getValue: (m) => m.batchNo || '-' },
    { label: 'Shade', getValue: (m) => m.shade || '-' },
    { label: 'Rack', getValue: (m) => m.rack || '-' },
    { label: 'In Qty', getValue: (m) => m.inQty || 0 },
    { label: 'Out Qty', getValue: (m) => m.outQty || 0 },
    { label: 'Rate', getValue: (m) => Number(m.rate || 0).toFixed(2) },
    { label: 'Amount (Rs)', getValue: (m) => Number(m.amount || 0).toFixed(2) },
  ];

  const handleExcel = () => {
    if (viewMode === 'history') {
      if (!movements.length) {
        toast.error('No movement rows to export');
        return;
      }
      exportReportExcel('Stock_Transaction_History', 'Movements', movementExportCols, movements);
      return;
    }
    if (!batchRows.length) {
      toast.error('No stock rows to export');
      return;
    }
    exportReportExcel('Item_Batch_Stock_Report', 'Batch Stock', batchExportCols, batchRows, [
      'Total Closing Stock Value',
      '',
      '',
      '',
      summary?.totalOpeningQty ?? 0,
      summary?.totalInQty ?? 0,
      summary?.totalOutQty ?? 0,
      summary?.totalClosingQty ?? 0,
      Number(summary?.totalClosingStockValue || 0).toFixed(2),
    ]);
  };

  const handlePDF = () => {
    const subtitle = `Period: ${fromDate || 'All'} to ${toDate || 'Today'}`;
    if (viewMode === 'history') {
      if (!movements.length) {
        toast.error('No movement rows to export');
        return;
      }
      exportReportPDF(
        'Stock_Transaction_History',
        'Stock Movement & Transaction History',
        subtitle,
        movementExportCols,
        movements
      );
      return;
    }
    if (!batchRows.length) {
      toast.error('No stock rows to export');
      return;
    }
    exportReportPDF(
      'Item_Batch_Stock_Report',
      'Item Batch / Stock Report',
      subtitle,
      batchExportCols,
      batchRows,
      [
        'Total Closing Stock Value',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        fmtINR(summary?.totalClosingStockValue || 0),
      ]
    );
  };

  const formatQty = (qty: number, unit: string, zeroAsZero = false) => {
    const clean = parseFloat(Number(qty || 0).toFixed(3));
    if (zeroAsZero && clean === 0) return '0';
    return `${clean} ${unit || ''}`.trim();
  };

  return (
    <DetailedReportShell
      title="Item Batch / Stock Report"
      subtitle="Opening, purchased (In), sold (Out), closing stock, batch/shade/rack valuation, and full date-wise transaction history."
      badge="Inventory"
      onExportExcel={handleExcel}
      onExportPDF={handlePDF}
      onRefresh={fetchReport}
      loading={loading}
      filters={
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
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

          <div className="md:col-span-3">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Select Item</label>
            <select
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-900 bg-white focus:outline-none focus:border-purple-500"
            >
              <option value="">All Items ({products.length})</option>
              {products.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Search</label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search item, batch/lot, shade, rack, party..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-purple-500"
              />
            </div>
          </div>

          <div className="md:col-span-2 flex gap-1">
            {(
              [
                { k: 'both', label: 'All' },
                { k: 'batch', label: 'Stock' },
                { k: 'history', label: 'History' },
              ] as const
            ).map((t) => (
              <button
                key={t.k}
                type="button"
                onClick={() => setViewMode(t.k)}
                className={`flex-1 py-2 rounded-lg text-xs font-bold border transition ${
                  viewMode === t.k
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      }
      summaryCards={
        summary && (
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Opening Qty</p>
              <p className="text-lg font-bold text-slate-900 mt-0.5">{summary.totalOpeningQty ?? 0}</p>
            </div>
            <div className="bg-white border border-emerald-200 rounded-xl p-3 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-emerald-700">Purchased (In Qty)</p>
              <p className="text-lg font-bold text-emerald-700 mt-0.5">+{summary.totalInQty ?? 0}</p>
            </div>
            <div className="bg-white border border-rose-200 rounded-xl p-3 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-rose-700">Sold (Out Qty)</p>
              <p className="text-lg font-bold text-rose-700 mt-0.5">-{summary.totalOutQty ?? 0}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-sm">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Closing Qty</p>
              <p className="text-lg font-bold text-slate-900 mt-0.5">{summary.totalClosingQty ?? 0}</p>
            </div>
            <div className="bg-white border border-purple-200 rounded-xl p-3 shadow-sm bg-purple-50/30">
              <p className="text-[11px] font-semibold uppercase text-purple-700">
                Total Closing Stock Value
              </p>
              <p className="text-lg font-bold text-purple-800 mt-0.5">
                {fmtINR(summary.totalClosingStockValue || 0)}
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
      ) : (
        <div className="space-y-5">
          {/* Table 1: Item Batch / Stock Report (Matches Reference Screenshot) */}
          {(viewMode === 'both' || viewMode === 'batch') && (
            <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                  <Layers className="w-4 h-4 text-purple-600" />
                  Item Batch / Stock Summary ({batchRows.length})
                </div>
                {productId && (
                  <button
                    type="button"
                    onClick={() => setProductId('')}
                    className="print:hidden text-[11px] font-semibold text-purple-700 hover:underline"
                  >
                    Show All Items
                  </button>
                )}
              </div>

              {batchRows.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500">
                  No stock batches match the selected filters.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#f8fafc] border-b border-slate-200 text-slate-800 font-bold">
                        <th className="px-3 py-2.5 border-r border-slate-200">Item Name</th>
                        <th className="px-3 py-2.5 border-r border-slate-200">Batch/Lot No</th>
                        <th className="px-3 py-2.5 border-r border-slate-200">Shade</th>
                        <th className="px-3 py-2.5 border-r border-slate-200">Rack</th>
                        <th className="px-3 py-2.5 border-r border-slate-200 text-right">Opening Qty</th>
                        <th className="px-3 py-2.5 border-r border-slate-200 text-right">In Qty</th>
                        <th className="px-3 py-2.5 border-r border-slate-200 text-right">Out Qty</th>
                        <th className="px-3 py-2.5 border-r border-slate-200 text-right">Closing Qty</th>
                        <th className="px-3 py-2.5 text-right">Stock Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {batchRows.map((row, idx) => (
                        <tr
                          key={`${row.productId}-${row.batchNo}-${idx}`}
                          onClick={() => setProductId(row.productId)}
                          className="hover:bg-purple-50/40 cursor-pointer transition-colors"
                          title="Click to filter movement history for this item"
                        >
                          <td className="px-3 py-2.5 border-r border-slate-200 font-medium text-slate-900">
                            <div>{row.itemName}</div>
                            {(row.designNo !== '-' || row.materialType !== '-' || row.fabricWidth !== '-') && (
                              <div className="text-[10px] text-slate-500 mt-0.5">
                                {[row.designNo !== '-' && `D:${row.designNo}`, row.materialType !== '-' && row.materialType, row.fabricWidth !== '-' && row.fabricWidth].filter(Boolean).join(' • ')}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 border-r border-slate-200 font-mono text-[11px] text-slate-700">
                            {row.batchNo || '-'}
                          </td>
                          <td className="px-3 py-2.5 border-r border-slate-200 text-slate-700">
                            {row.shade || '-'}
                          </td>
                          <td className="px-3 py-2.5 border-r border-slate-200 text-slate-700">
                            {row.rack || '-'}
                          </td>
                          <td className="px-3 py-2.5 border-r border-slate-200 text-right text-slate-800">
                            {formatQty(row.openingQty, row.unit)}
                          </td>
                          <td className="px-3 py-2.5 border-r border-slate-200 text-right text-emerald-700 font-medium">
                            {formatQty(row.inQty, row.unit, true)}
                          </td>
                          <td className="px-3 py-2.5 border-r border-slate-200 text-right text-rose-700 font-medium">
                            {formatQty(row.outQty, row.unit, true)}
                          </td>
                          <td className="px-3 py-2.5 border-r border-slate-200 text-right font-semibold text-slate-900">
                            {formatQty(row.closingQty, row.unit)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-semibold text-slate-900">
                            {fmtINR(row.stockValue)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-100/90 border-t-2 border-slate-300 font-bold text-slate-900">
                        <td colSpan={8} className="px-3 py-2.5 text-right border-r border-slate-200">
                          Total Closing Stock Value
                        </td>
                        <td className="px-3 py-2.5 text-right text-sm font-extrabold text-slate-900">
                          {fmtINR(summary?.totalClosingStockValue || 0)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Table 2: Complete Date-wise Purchase & Sales Movement History */}
          {(viewMode === 'both' || viewMode === 'history') && (
            <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <div className="text-xs font-bold text-slate-800">
                  Date-wise Purchase &amp; Sales History ({movements.length} transactions)
                </div>
              </div>

              {movements.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500">
                  No purchase, sale, return, or adjustment transactions in this date range.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#f8fafc] border-b border-slate-200 text-slate-700 font-bold">
                        <th className="px-3 py-2 border-r border-slate-200">Date</th>
                        <th className="px-3 py-2 border-r border-slate-200">Type</th>
                        <th className="px-3 py-2 border-r border-slate-200">Voucher / Bill No</th>
                        <th className="px-3 py-2 border-r border-slate-200">Customer / Supplier</th>
                        <th className="px-3 py-2 border-r border-slate-200">Item Name</th>
                        <th className="px-3 py-2 border-r border-slate-200">Batch / Shade / Rack</th>
                        <th className="px-3 py-2 border-r border-slate-200 text-right">In Qty</th>
                        <th className="px-3 py-2 border-r border-slate-200 text-right">Out Qty</th>
                        <th className="px-3 py-2 border-r border-slate-200 text-right">Rate</th>
                        <th className="px-3 py-2 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {movements.map((m, idx) => (
                        <tr key={`${m.voucherNo}-${m.productId}-${idx}`} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2 border-r border-slate-200 whitespace-nowrap text-slate-600">
                            {fmtDate(m.date)}
                          </td>
                          <td className="px-3 py-2 border-r border-slate-200 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                m.inQty > 0
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-rose-50 text-rose-700 border border-rose-200'
                              }`}
                            >
                              {m.inQty > 0 ? (
                                <ArrowDownLeft className="w-3 h-3" />
                              ) : (
                                <ArrowUpRight className="w-3 h-3" />
                              )}
                              {m.type}
                            </span>
                          </td>
                          <td className="px-3 py-2 border-r border-slate-200 font-medium text-slate-800 whitespace-nowrap">
                            {m.type === 'Sale' && m.voucherId ? (
                              <Link
                                href={`/dashboard/sales/${m.voucherId}/edit`}
                                className="text-indigo-700 hover:underline"
                              >
                                {m.voucherNo}
                              </Link>
                            ) : m.type === 'Purchase' && m.voucherId ? (
                              <Link
                                href={`/dashboard/purchases/${m.voucherId}/edit`}
                                className="text-indigo-700 hover:underline"
                              >
                                {m.voucherNo}
                              </Link>
                            ) : (
                              m.voucherNo
                            )}
                          </td>
                          <td className="px-3 py-2 border-r border-slate-200">
                            <span className="text-[10px] font-bold uppercase text-slate-400 mr-1">
                              {m.partyType}:
                            </span>
                            {m.partyType === 'Customer' && m.partyId ? (
                              <Link
                                href={`/dashboard/reports/customers/customer-360?customerId=${m.partyId}`}
                                className="font-semibold text-blue-700 hover:underline"
                              >
                                {m.partyName}
                              </Link>
                            ) : m.partyType === 'Supplier' && m.partyId ? (
                              <Link
                                href={`/dashboard/reports/suppliers/supplier-360?supplierId=${m.partyId}`}
                                className="font-semibold text-amber-700 hover:underline"
                              >
                                {m.partyName}
                              </Link>
                            ) : (
                              <span className="font-medium text-slate-700">{m.partyName}</span>
                            )}
                          </td>
                          <td className="px-3 py-2 border-r border-slate-200 font-medium text-slate-900">
                            {m.itemName}
                          </td>
                          <td className="px-3 py-2 border-r border-slate-200 text-[11px] text-slate-600">
                            <span className="font-mono">{m.batchNo || '-'}</span>
                            {(m.shade !== '-' || m.rack !== '-') && (
                              <span className="text-slate-400">
                                {' '}
                                ({m.shade !== '-' ? `Shade: ${m.shade}` : ''}
                                {m.shade !== '-' && m.rack !== '-' ? ', ' : ''}
                                {m.rack !== '-' ? `Rack: ${m.rack}` : ''})
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 border-r border-slate-200 text-right font-bold text-emerald-700">
                            {m.inQty > 0 ? `+${formatQty(m.inQty, m.unit)}` : '-'}
                          </td>
                          <td className="px-3 py-2 border-r border-slate-200 text-right font-bold text-rose-700">
                            {m.outQty > 0 ? `-${formatQty(m.outQty, m.unit)}` : '-'}
                          </td>
                          <td className="px-3 py-2 border-r border-slate-200 text-right text-slate-700">
                            {fmtINR(m.rate)}
                          </td>
                          <td className="px-3 py-2 text-right font-semibold text-slate-900">
                            {fmtINR(m.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </DetailedReportShell>
  );
}
