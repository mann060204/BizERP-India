'use client';
import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import DetailedReportShell from '../../../../../components/reports/DetailedReportShell';
import MinimalChartCard from '../../../../../components/reports/MinimalChartCard';
import WorldSalesMap, { AreaSalePoint } from '../../../../../components/reports/WorldSalesMap';
import { reportsApi } from '../../../../../lib/erp-api';
import { exportReportExcel, exportReportPDF, fmtINR, fmtDate, ExportColumn } from '../../../../../lib/report-export';
import { MapPin, Users, FileText, Package } from 'lucide-react';
import toast from 'react-hot-toast';

function getLast12MonthsRange() {
  const now = new Date();
  const to = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().split('T')[0];
  const from = new Date(now.getFullYear() - 1, now.getMonth() + 1, 1).toISOString().split('T')[0];
  return { fromDate: from, toDate: to };
}

export default function AreaWiseSalesReportPage() {
  const defaultRange = useMemo(() => getLast12MonthsRange(), []);
  const [fromDate, setFromDate] = useState(defaultRange.fromDate);
  const [toDate, setToDate] = useState(defaultRange.toDate);
  const [countryFilter, setCountryFilter] = useState('ALL');
  const [stateFilter, setStateFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [selectedAreaKey, setSelectedAreaKey] = useState<string | null>(null);

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await reportsApi.getAreaWiseSales({
        fromDate,
        toDate,
        country: countryFilter,
        state: stateFilter,
        search,
      });
      setData(res.data?.data || null);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to load area-wise sales report');
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, countryFilter, stateFilter, search]);

  useEffect(() => {
    const t = setTimeout(loadData, 200);
    return () => clearTimeout(t);
  }, [loadData]);

  const summary = data?.summary || {};
  const allCountries: string[] = data?.allCountries || [];
  const allStates: string[] = data?.allStates || [];
  const areas: (AreaSalePoint & {
    totalQty: number;
    taxableAmount: number;
    gstAmount: number;
    discountAmount: number;
    lastSaleDate?: string;
    topCustomers?: { id: string; name: string; sales: number; invoices: number }[];
    recentInvoices?: { _id: string; invoiceNumber: string; invoiceDate: string; customerName: string; customerId?: string; grandTotal: number; balance: number; status: string }[];
  })[] = data?.data || [];

  const selectedArea = useMemo(
    () => areas.find((a) => a.areaKey === selectedAreaKey) || null,
    [areas, selectedAreaKey]
  );

  const chartData = useMemo(
    () =>
      areas.slice(0, 10).map((a) => ({
        area: a.city !== a.state ? `${a.city}` : a.state,
        sales: a.totalSales,
        received: a.totalReceived,
      })),
    [areas]
  );

  const exportColumns: ExportColumn[] = [
    { label: 'Area / Location', getValue: (r) => r.areaLabel },
    { label: 'City', getValue: (r) => r.city },
    { label: 'State', getValue: (r) => r.state },
    { label: 'Country', getValue: (r) => r.country },
    { label: 'Customers', getValue: (r) => r.customerCount },
    { label: 'Invoices', getValue: (r) => r.invoiceCount },
    { label: 'Taxable (Rs.)', getValue: (r) => Number(r.taxableAmount || 0).toFixed(2) },
    { label: 'GST (Rs.)', getValue: (r) => Number(r.gstAmount || 0).toFixed(2) },
    { label: 'Total Sales (Rs.)', getValue: (r) => Number(r.totalSales || 0).toFixed(2) },
    { label: 'Received (Rs.)', getValue: (r) => Number(r.totalReceived || 0).toFixed(2) },
    { label: 'Outstanding (Rs.)', getValue: (r) => Number(r.outstanding || 0).toFixed(2) },
    { label: 'Share %', getValue: (r) => `${Number(r.sharePct || 0).toFixed(1)}%` },
    { label: 'Top Product', getValue: (r) => r.topProduct || '-' },
  ];

  const handleExcel = () => {
    exportReportExcel(
      `area-wise-sales-${fromDate}-to-${toDate}`,
      'Area Sales',
      exportColumns,
      areas,
      [
        'Total',
        `${areas.length} areas`,
        '',
        '',
        summary.totalCustomers || 0,
        summary.totalInvoices || 0,
        areas.reduce((s, r) => s + Number(r.taxableAmount || 0), 0).toFixed(2),
        areas.reduce((s, r) => s + Number(r.gstAmount || 0), 0).toFixed(2),
        Number(summary.totalSales || 0).toFixed(2),
        Number(summary.totalReceived || 0).toFixed(2),
        Number(summary.totalOutstanding || 0).toFixed(2),
        '100%',
        summary.topArea || '-',
      ]
    );
  };

  const handlePDF = () => {
    exportReportPDF(
      `area-wise-sales-${fromDate}-to-${toDate}`,
      'Area-wise Sales Report',
      `Period: ${fromDate} to ${toDate} | Areas: ${areas.length} | Total Sales: Rs. ${Number(summary.totalSales || 0).toFixed(2)}`,
      [
        { label: 'Area', getValue: (r) => r.areaLabel },
        { label: 'Country', getValue: (r) => r.country },
        { label: 'Cust', getValue: (r) => r.customerCount },
        { label: 'Inv', getValue: (r) => r.invoiceCount },
        { label: 'Sales (Rs.)', getValue: (r) => Number(r.totalSales || 0).toFixed(2) },
        { label: 'Pending (Rs.)', getValue: (r) => Number(r.outstanding || 0).toFixed(2) },
        { label: 'Share', getValue: (r) => `${Number(r.sharePct || 0).toFixed(1)}%` },
      ],
      areas
    );
  };

  return (
    <DetailedReportShell
      title="Area-wise Sales Report (World Map)"
      subtitle={`Locate geographic sales hubs on the world map with regional revenue, receivables & customer drill-down (${fromDate} to ${toDate})`}
      badge="Geo Analytics"
      loading={loading}
      onRefresh={loadData}
      onExportExcel={handleExcel}
      onExportPDF={handlePDF}
      summaryCards={[
        { label: 'Total Area Sales', value: fmtINR(summary.totalSales || 0), sub: `${summary.totalInvoices || 0} invoices`, tone: 'emerald' },
        { label: 'Received Amount', value: fmtINR(summary.totalReceived || 0), sub: `Avg Order: ${fmtINR(summary.avgOrderValue || 0)}`, tone: 'indigo' },
        { label: 'Area Outstanding', value: fmtINR(summary.totalOutstanding || 0), tone: (summary.totalOutstanding || 0) > 0 ? 'amber' : 'emerald' },
        { label: 'Active Regions', value: `${summary.totalAreas || 0} Areas`, sub: `${summary.totalStates || 0} States • ${summary.totalCountries || 0} Countries`, tone: 'slate' },
        { label: 'Top Performing Area', value: summary.topArea || '-', sub: fmtINR(summary.topAreaSales || 0), tone: 'indigo' },
      ]}
      filters={
        <div className="flex flex-wrap items-center gap-2.5 w-full">
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs">
            <span className="text-slate-400 font-semibold">From</span>
            <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="bg-transparent text-slate-700 font-medium focus:outline-none" />
            <span className="text-slate-300">-</span>
            <span className="text-slate-400 font-semibold">To</span>
            <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="bg-transparent text-slate-700 font-medium focus:outline-none" />
          </div>

          <select
            value={countryFilter}
            onChange={(e) => { setCountryFilter(e.target.value); setSelectedAreaKey(null); }}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-indigo-300"
          >
            <option value="ALL">All Countries ({allCountries.length})</option>
            {allCountries.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <select
            value={stateFilter}
            onChange={(e) => { setStateFilter(e.target.value); setSelectedAreaKey(null); }}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-indigo-300"
          >
            <option value="ALL">All States ({allStates.length})</option>
            {allStates.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>

          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search city, state, country, customer, invoice..."
            className="flex-1 min-w-[210px] px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-300"
          />
        </div>
      }
    >
      <div className="space-y-4">
        {/* Interactive World Map Locator */}
        <WorldSalesMap
          areas={areas}
          selectedAreaKey={selectedAreaKey}
          onSelectArea={(area) => setSelectedAreaKey(area ? area.areaKey : null)}
        />

        {/* Selected Area Drill-Down Card (appears when a pin or table row is clicked) */}
        {selectedArea && (
          <div className="bg-white border border-indigo-200 rounded-xl shadow-sm p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <MapPin className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">
                    {selectedArea.areaLabel} <span className="text-xs font-normal text-slate-500">({selectedArea.country})</span>
                  </h3>
                  <p className="text-xs text-slate-500">
                    Top Product: <strong className="text-slate-700">{selectedArea.topProduct}</strong> • Avg Order: <strong className="text-slate-700">{fmtINR(selectedArea.avgOrderValue)}</strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAreaKey(null)}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200"
              >
                Close Area Detail
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Top Customers in Selected Area */}
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <Users className="w-3.5 h-3.5 text-indigo-600" />
                  Customers in {selectedArea.city} ({selectedArea.customerCount})
                </div>
                <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
                  {(selectedArea.topCustomers || []).map((c, idx) => (
                    <div key={idx} className="px-3.5 py-2 flex items-center justify-between text-xs hover:bg-slate-50">
                      <div>
                        {c.id ? (
                          <Link href={`/dashboard/reports/customers/customer-360?customerId=${encodeURIComponent(c.id)}`} className="font-semibold text-indigo-600 hover:underline">
                            {c.name}
                          </Link>
                        ) : (
                          <span className="font-medium text-slate-800">{c.name}</span>
                        )}
                        <span className="text-slate-400 ml-2">({c.invoices} inv)</span>
                      </div>
                      <span className="font-bold text-slate-900">{fmtINR(c.sales)}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Recent Invoices in Selected Area */}
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <FileText className="w-3.5 h-3.5 text-emerald-600" />
                  Recent Invoices in {selectedArea.city} ({selectedArea.invoiceCount})
                </div>
                <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
                  {(selectedArea.recentInvoices || []).map((inv) => (
                    <div key={inv._id} className="px-3.5 py-2 flex items-center justify-between text-xs hover:bg-slate-50">
                      <div className="flex items-center gap-2 min-w-0">
                        <Link href={`/dashboard/sales/${inv._id}/edit`} className="font-mono font-semibold text-indigo-600 hover:underline shrink-0">
                          {inv.invoiceNumber}
                        </Link>
                        <span className="text-slate-500 truncate">{inv.customerName}</span>
                        <span className="text-[10px] text-slate-400 shrink-0">{fmtDate(inv.invoiceDate)}</span>
                      </div>
                      <div className="text-right shrink-0 ml-2">
                        <span className="font-bold text-slate-900">{fmtINR(inv.grandTotal)}</span>
                        {inv.balance > 0 && <span className="block text-[10px] text-amber-600">Due {fmtINR(inv.balance)}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Top Areas Minimal Comparison Chart */}
        {chartData.length > 0 && (
          <MinimalChartCard
            title="Top Performing Areas (Sales vs Received)"
            data={chartData}
            xKey="area"
            series={[
              { key: 'sales', label: 'Total Sales', color: '#4f46e5' },
              { key: 'received', label: 'Received', color: '#10b981' },
            ]}
            height={210}
            isCurrency
          />
        )}

        {/* Area Breakdown Table */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          {areas.length === 0 ? (
            <div className="p-14 text-center">
              <Package className="w-12 h-12 text-slate-300 mx-auto mb-3" />
              <p className="text-slate-800 font-semibold">No area-wise sales found</p>
              <p className="text-slate-500 text-xs mt-1">Adjust date filters or record customer addresses/states.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="text-left px-4 py-3">Area (City / State)</th>
                    <th className="text-left px-4 py-3">Country</th>
                    <th className="text-center px-4 py-3">Customers</th>
                    <th className="text-center px-4 py-3">Invoices</th>
                    <th className="text-right px-4 py-3">Taxable</th>
                    <th className="text-right px-4 py-3">GST</th>
                    <th className="text-right px-4 py-3">Total Sales</th>
                    <th className="text-right px-4 py-3">Received</th>
                    <th className="text-right px-4 py-3">Outstanding</th>
                    <th className="text-right px-4 py-3">Share %</th>
                    <th className="text-left px-4 py-3">Top Item</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {areas.map((a) => {
                    const isSel = a.areaKey === selectedAreaKey;
                    return (
                      <tr
                        key={a.areaKey}
                        onClick={() => setSelectedAreaKey(isSel ? null : a.areaKey)}
                        className={`cursor-pointer transition ${
                          isSel ? 'bg-indigo-50/70' : 'hover:bg-slate-50/80'
                        }`}
                        title="Click to locate on World Map & view area details"
                      >
                        <td className="px-4 py-3 font-semibold text-indigo-700">
                          <span className="inline-flex items-center gap-1.5">
                            <MapPin className={`w-3.5 h-3.5 shrink-0 ${isSel ? 'text-orange-600' : 'text-indigo-500'}`} />
                            {a.areaLabel}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">{a.country}</td>
                        <td className="px-4 py-3 text-center text-slate-700 font-medium">{a.customerCount}</td>
                        <td className="px-4 py-3 text-center text-slate-700">{a.invoiceCount}</td>
                        <td className="px-4 py-3 text-right text-slate-600">{fmtINR(a.taxableAmount)}</td>
                        <td className="px-4 py-3 text-right text-slate-500">{fmtINR(a.gstAmount)}</td>
                        <td className="px-4 py-3 text-right font-bold text-slate-900">{fmtINR(a.totalSales)}</td>
                        <td className="px-4 py-3 text-right font-medium text-emerald-700">{fmtINR(a.totalReceived)}</td>
                        <td className={`px-4 py-3 text-right font-semibold ${a.outstanding > 0 ? 'text-amber-600' : 'text-slate-400'}`}>
                          {fmtINR(a.outstanding)}
                        </td>
                        <td className="px-4 py-3 text-right text-xs font-bold text-indigo-600">
                          {a.sharePct.toFixed(1)}%
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 max-w-[160px] truncate" title={a.topProduct}>
                          {a.topProduct}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="border-t-2 border-slate-300 bg-slate-50 font-bold text-slate-900 text-xs">
                  <tr>
                    <td colSpan={2} className="px-4 py-3 uppercase">
                      Total ({areas.length} areas)
                    </td>
                    <td className="px-4 py-3 text-center">{summary.totalCustomers || 0}</td>
                    <td className="px-4 py-3 text-center">{summary.totalInvoices || 0}</td>
                    <td className="px-4 py-3 text-right">
                      {fmtINR(areas.reduce((s, r) => s + Number(r.taxableAmount || 0), 0))}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {fmtINR(areas.reduce((s, r) => s + Number(r.gstAmount || 0), 0))}
                    </td>
                    <td className="px-4 py-3 text-right text-indigo-700">{fmtINR(summary.totalSales || 0)}</td>
                    <td className="px-4 py-3 text-right text-emerald-700">{fmtINR(summary.totalReceived || 0)}</td>
                    <td className="px-4 py-3 text-right text-amber-700">{fmtINR(summary.totalOutstanding || 0)}</td>
                    <td className="px-4 py-3 text-right">100.0%</td>
                    <td className="px-4 py-3 text-slate-500">Top: {summary.topArea || '-'}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      </div>
    </DetailedReportShell>
  );
}
