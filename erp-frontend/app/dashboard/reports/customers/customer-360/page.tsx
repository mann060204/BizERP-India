'use client';
import { useState, useEffect, useCallback, useRef, Suspense } from 'react';
import { RefreshCw, ArrowLeft, Search, Users, IndianRupee, AlertTriangle, Package, AlertCircle, Download, FileSpreadsheet, Printer } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { customersApi, reportsApi } from '../../../../../lib/erp-api';
import { safeINR, extractArray, getBillHref } from '../../../../../lib/report-utils';
import { exportReportExcel, exportReportPDF, fmtDate, ExportColumn } from '../../../../../lib/report-export';
import { formatAccountingBalance } from '@/lib/utils';

const INR = safeINR;

const TABS = ['Overview', 'Ledger', 'Invoice History', 'Items Bought', 'Aging'] as const;
type Tab = typeof TABS[number];

/** Build an "Items Bought" summary from invoice lineItems */
function buildItemSummary(invoices: any[]) {
  const map = new Map<string, { itemName: string; lastRate: number; totalQty: number; lastDate: Date | null; unit: string }>();
  // Sort invoices newest first so first seen = latest
  const sorted = [...invoices].sort((a, b) => new Date(b.invoiceDate).getTime() - new Date(a.invoiceDate).getTime());
  sorted.forEach(inv => {
    (inv.lineItems || []).forEach((li: any) => {
      const key = li.productId?.toString() || li.productName;
      if (!key) return;
      if (!map.has(key)) {
        map.set(key, { itemName: li.productName || '—', lastRate: li.rate || 0, totalQty: 0, lastDate: inv.invoiceDate ? new Date(inv.invoiceDate) : null, unit: li.unit || '' });
      }
      const entry = map.get(key)!;
      entry.totalQty += (li.quantity || 0);
    });
  });
  return Array.from(map.values()).sort((a, b) => b.totalQty - a.totalQty);
}

/** Export data as CSV — accepts any[][] and stringifies each cell */
function exportCSV(filename: string, headers: string[], rows: any[][]) {
  const csv = [headers.join(','), ...rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(','))].join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = filename;
  a.click();
}

function Customer360Content() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const qCustomerId = searchParams.get('customerId');
  const qCustomerName = searchParams.get('name');
  const autoLoadedRef = useRef<string | null>(null);
  const [customers, setCustomers] = useState<any[]>([]);
  const [selected, setSelected] = useState<any>(null);
  const [ledger, setLedger] = useState<any[]>([]);
  const [ledgerBalance, setLedgerBalance] = useState<number | null>(null);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [loadingCustomers, setLoadingCustomers] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('Overview');
  const [search, setSearch] = useState('');
  const [sortDir, setSortDir] = useState<'asc'|'desc'>('desc');

  useEffect(() => {
    customersApi.list({ limit: 200 }).then(res => {
      setCustomers((res as any).data?.customers || (res as any).data || []);
    }).catch(console.error).finally(() => setLoadingCustomers(false));
  }, []);

  const loadCustomerDetail = useCallback(async (c: any) => {
    setSelected(c);
    setTab('Overview');
    setDetailError(null);
    setLoadingDetail(true);
    try {
      const [ledgerRes, invRes] = await Promise.all([
        customersApi.getLedger(c._id),
        // FIXED: pass customerId so backend strictly filters to this customer only
        reportsApi.getSalesInvoicewise({ customerId: c._id }),
      ]);
      setLedger(extractArray((ledgerRes as any).data?.ledger || (ledgerRes as any).data || ledgerRes));
      const balVal = (ledgerRes as any).data?.currentBalance;
      setLedgerBalance(balVal !== undefined && balVal !== null ? Number(balVal) : null);
      // Backend returns { success, data: { summary, data: [...] } }
      const invData = (invRes as any)?.data?.data || (invRes as any)?.data || invRes;
      setInvoices(extractArray(invData));
    } catch (e: any) {
      setDetailError(e?.response?.data?.message || e?.message || 'Failed to load customer data');
    } finally { setLoadingDetail(false); }
  }, []);

  const filtered = customers.filter(c =>
    (c.name || '').toLowerCase().includes(search.toLowerCase()) ||
    (c.mobile || c.phone || '').includes(search) ||
    (c.billingAddress?.city || c.city || '').toLowerCase().includes(search.toLowerCase())
  );

  useEffect(() => {
    const queryKey = qCustomerId ? `id:${qCustomerId}` : qCustomerName ? `name:${qCustomerName}` : null;
    if (!queryKey || autoLoadedRef.current === queryKey) return;

    if (qCustomerId) {
      const match = customers.find(c => String(c._id) === String(qCustomerId));
      if (match) {
        autoLoadedRef.current = queryKey;
        loadCustomerDetail(match);
        return;
      }
      if (!loadingCustomers) {
        autoLoadedRef.current = queryKey;
        customersApi.get(qCustomerId).then(res => {
          const cust = (res as any)?.data?.customer || (res as any)?.data;
          if (cust?._id) {
            setCustomers(prev => prev.some(x => x._id === cust._id) ? prev : [cust, ...prev]);
            loadCustomerDetail(cust);
          }
        }).catch(console.error);
      }
      return;
    }

    if (qCustomerName && customers.length > 0) {
      const target = qCustomerName.trim().toLowerCase();
      const exact = customers.find(c => (c.name || '').trim().toLowerCase() === target)
        || customers.find(c => (c.name || '').trim().toLowerCase().includes(target));
      if (exact) {
        autoLoadedRef.current = queryKey;
        loadCustomerDetail(exact);
      } else if (!loadingCustomers) {
        autoLoadedRef.current = queryKey;
        customersApi.list({ search: qCustomerName, limit: 10 }).then(res => {
          const list = (res as any)?.data?.customers || (res as any)?.data || [];
          const found = list[0];
          if (found?._id) {
            setCustomers(prev => prev.some(x => x._id === found._id) ? prev : [found, ...prev]);
            loadCustomerDetail(found);
          }
        }).catch(console.error);
      }
    }
  }, [qCustomerId, qCustomerName, customers, loadingCustomers, loadCustomerDetail]);

  const safeInvoices = (Array.isArray(invoices) ? invoices : []).filter(i => i.status !== 'cancelled');
  const safeLedger = Array.isArray(ledger) ? ledger : [];

  // ── CANONICAL CALCULATIONS using correct field names + authoritative Ledger balance ──
  const totalSales = safeInvoices.reduce((s, i) => s + (i.grandTotal || 0), 0);
  const totalPaid = safeInvoices.reduce((s, i) => s + (i.amountReceived || 0), 0);
  const totalInvReturns = safeInvoices.reduce((s, i) => s + (i.returnedAmount || 0), 0);
  // Authoritative Customer Ledger balance (positive means receivable; 0 or negative Cr means cleared/advance)
  const outstanding =
    ledgerBalance !== null
      ? Math.max(0, Math.round(ledgerBalance * 100) / 100)
      : Math.max(0, Math.round((totalSales - totalPaid - totalInvReturns) * 100) / 100);
  const invoiceCount = safeInvoices.length;

  const itemSummary = buildItemSummary(safeInvoices);

  const sortedInvoices = [...safeInvoices].sort((a, b) => {
    const diff = new Date(a.invoiceDate).getTime() - new Date(b.invoiceDate).getTime();
    return sortDir === 'desc' ? -diff : diff;
  });

  const exportCustomerReport = (mode: 'excel' | 'pdf') => {
    if (!selected) return;
    const cols: ExportColumn[] = [
      { label: 'Invoice No', getValue: inv => inv.invoiceNumber || '-' },
      { label: 'Date', getValue: inv => fmtDate(inv.invoiceDate) },
      { label: 'Amount (Rs.)', getValue: inv => Number(inv.grandTotal || 0).toFixed(2) },
      { label: 'Paid (Rs.)', getValue: inv => Number(inv.amountReceived || 0).toFixed(2) },
      { label: 'Balance (Rs.)', getValue: inv => Number(inv.balance ?? Math.max(0, (inv.grandTotal || 0) - (inv.amountReceived || 0))).toFixed(2) },
      { label: 'Status', getValue: inv => (inv.status === 'draft' ? 'unpaid' : (inv.status || '-')) },
    ];
    const footer = ['Total', `${sortedInvoices.length} invoices`, totalSales.toFixed(2), totalPaid.toFixed(2), outstanding.toFixed(2), ''];
    if (mode === 'excel') {
      exportReportExcel(`customer-360-${selected.name}`, 'Customer 360', cols, sortedInvoices, footer);
    } else {
      exportReportPDF(
        `customer-360-${selected.name}`,
        `Customer 360° — ${selected.name}`,
        `Total Sales: Rs. ${totalSales.toFixed(2)} | Paid: Rs. ${totalPaid.toFixed(2)} | Outstanding: Rs. ${outstanding.toFixed(2)}`,
        cols,
        sortedInvoices,
        footer,
        {
          party: {
            kind: 'Customer',
            name: selected.name,
            mobile: selected.mobile,
            gstin: selected.gstin,
            address: selected.billingAddress,
          },
        }
      );
    }
  };

  return (
    <div className="flex flex-col min-h-screen bg-[#f4f6f9]">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="flex items-center justify-between px-6 h-16 max-w-[1400px] mx-auto w-full">
          <div className="flex items-center gap-4">
            {/* Back to Customer Reports list */}
            <Link href="/dashboard/reports/customers" className="print:hidden w-8 h-8 flex items-center justify-center rounded-lg hover:bg-slate-100 text-slate-500 transition"><ArrowLeft className="w-5 h-5" /></Link>
            <div>
              <span className="text-[10px] font-bold tracking-wider uppercase px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">Customer Reports</span>
              <h1 className="text-lg font-bold text-slate-900 leading-tight mt-0.5">Customer 360°</h1>
            </div>
          </div>
          <div className="print:hidden flex items-center gap-2">
            {selected && (
              <>
                <button type="button" onClick={() => exportCustomerReport('excel')} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 text-xs font-bold text-emerald-800 hover:bg-emerald-100 transition">
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" /> Excel
                </button>
                <button type="button" onClick={() => exportCustomerReport('pdf')} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 transition">
                  <Download className="w-3.5 h-3.5 text-slate-600" /> PDF
                </button>
              </>
            )}
            <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 text-xs font-bold text-white hover:bg-slate-900 transition">
              <Printer className="w-3.5 h-3.5" /> Print/PDF
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex overflow-hidden print:overflow-visible" style={{ height: 'calc(100vh - 64px)' }}>
        {/* Customer List */}
        <aside className="print:hidden w-72 bg-white border-r border-slate-200 flex flex-col">
          <div className="p-3 border-b border-slate-100">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text" placeholder="Search customers..." value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-400"
              />
            </div>
          </div>
          <div className="flex-1 overflow-y-auto">
            {loadingCustomers ? (
              <div className="flex justify-center py-12"><RefreshCw className="w-5 h-5 animate-spin text-slate-400" /></div>
            ) : filtered.length === 0 ? (
              <div className="text-center py-12 text-slate-400 text-sm">No customers found</div>
            ) : filtered.map(c => (
              <button key={c._id} onClick={() => loadCustomerDetail(c)}
                className={`w-full flex items-start gap-3 p-4 text-left border-b border-slate-50 transition hover:bg-blue-50 ${selected?._id === c._id ? 'bg-blue-50 border-l-2 border-l-blue-500' : ''}`}>
                <div className="w-9 h-9 rounded-full bg-blue-100 flex items-center justify-center shrink-0 font-bold text-blue-700 text-sm">
                  {(c.name || '?').charAt(0).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-slate-800 text-sm truncate">{c.name}</p>
                  <p className="text-xs text-slate-400 mt-0.5 truncate">{c.mobile || c.phone || c.billingAddress?.city || c.city || 'No details'}</p>
                </div>
              </button>
            ))}
          </div>
        </aside>

        {/* Detail Panel */}
        <div className="flex-1 overflow-y-auto p-6">
          {!selected ? (
            <div className="flex flex-col items-center justify-center h-full text-slate-400">
              <Users className="w-16 h-16 mb-4 opacity-30" />
              <h3 className="text-lg font-semibold text-slate-500">Select a Customer</h3>
              <p className="text-sm mt-1">Choose a customer from the list to view their 360° profile</p>
            </div>
          ) : loadingDetail ? (
            <div className="flex items-center justify-center py-32"><RefreshCw className="w-8 h-8 text-blue-400 animate-spin" /></div>
          ) : detailError ? (
            <div className="flex flex-col items-center justify-center h-full gap-4">
              <AlertCircle className="w-12 h-12 text-red-400" />
              <p className="font-semibold text-slate-700">Failed to load customer data</p>
              <p className="text-sm text-slate-400">{detailError}</p>
              <button onClick={() => selected && loadCustomerDetail(selected)} className="px-4 py-2 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 transition">Try Again</button>
            </div>
          ) : (
            <>
              {/* Header Card */}
              <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm mb-6">
                <div className="flex items-start gap-5">
                  <div className="w-16 h-16 rounded-2xl bg-blue-100 flex items-center justify-center font-bold text-blue-700 text-2xl shrink-0">
                    {(selected.name || '?').charAt(0).toUpperCase()}
                  </div>
                  <div className="flex-1">
                    <h2 className="text-xl font-bold text-slate-900">{selected.name}</h2>
                    <div className="flex flex-wrap gap-4 mt-2 text-sm text-slate-500">
                      {(selected.mobile || selected.phone) && <span>📞 {selected.mobile || selected.phone}</span>}
                      {selected.email && <span>✉ {selected.email}</span>}
                      {(selected.billingAddress?.city || selected.city) && <span>📍 {selected.billingAddress?.city || selected.city}, {selected.billingAddress?.state || selected.state}</span>}
                      {(selected.gstin || selected.gstNumber) && <span>🏛 GST: {selected.gstin || selected.gstNumber}</span>}
                    </div>
                  </div>
                </div>
                {/* KPI Row */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-5 pt-5 border-t border-slate-100">
                  {[
                    { icon: IndianRupee, label: 'Total Sales', value: INR(totalSales), color: 'text-emerald-600', bg: 'bg-emerald-50' },
                    { icon: IndianRupee, label: 'Total Paid', value: INR(totalPaid), color: 'text-blue-600', bg: 'bg-blue-50' },
                    { icon: AlertTriangle, label: 'Outstanding', value: INR(outstanding), color: outstanding > 0 ? 'text-amber-600' : 'text-slate-400', bg: outstanding > 0 ? 'bg-amber-50' : 'bg-slate-50' },
                    { icon: Package, label: 'Total Invoices', value: invoiceCount, color: 'text-indigo-600', bg: 'bg-indigo-50' },
                  ].map((k, i) => (
                    <div key={i} className="flex items-center gap-3">
                      <div className={`w-9 h-9 rounded-lg ${k.bg} flex items-center justify-center`}>
                        <k.icon className={`w-4 h-4 ${k.color}`} />
                      </div>
                      <div>
                        <div className="text-xs text-slate-400">{k.label}</div>
                        <div className={`text-lg font-bold ${k.color}`}>{k.value}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Tabs */}
              <div className="flex gap-1 bg-slate-100 rounded-xl p-1 w-fit mb-5">
                {TABS.map(t => (
                  <button key={t} onClick={() => setTab(t)}
                    className={`px-4 py-1.5 text-sm font-semibold rounded-lg transition-all ${tab === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>
                    {t}
                  </button>
                ))}
              </div>

              {/* ── Tab: Overview ─────────────────────────────────────────────── */}
              {tab === 'Overview' && (
                <div className="space-y-4">
                  <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
                    <h3 className="font-semibold text-slate-800 mb-4">Customer Information</h3>
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      {[
                        ['Name', selected.name],
                        ['Phone', selected.mobile || selected.phone],
                        ['Email', selected.email],
                        ['City', selected.billingAddress?.city || selected.city],
                        ['State', selected.billingAddress?.state || selected.state],
                        ['Pincode', selected.billingAddress?.pinCode || selected.pincode],
                        ['GST Number', selected.gstin || selected.gstNumber],
                        ['Credit Limit', selected.creditLimit ? INR(selected.creditLimit) : ''],
                        ['Credit Days', selected.creditDays ? `${selected.creditDays} days` : ''],
                        ['Current Balance', formatAccountingBalance(selected.currentBalance ?? selected.balance ?? outstanding, 'customer').text],
                      ].filter(([,v]) => v).map(([label, value], i) => (
                        <div key={i}><div className="text-xs text-slate-400 mb-0.5">{label}</div><div className="font-medium text-slate-800">{value || '—'}</div></div>
                      ))}
                    </div>
                  </div>
                  <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
                    <h3 className="font-semibold text-slate-800 mb-3">Recent Invoices</h3>
                    {safeInvoices.length === 0 ? (
                      <p className="text-center py-6 text-slate-400 text-sm">No invoices found for this customer</p>
                    ) : (
                      <table className="w-full text-sm">
                        <thead><tr className="text-xs text-slate-400 uppercase border-b">
                          <th className="pb-2 text-left">Invoice</th>
                          <th className="pb-2 text-left">Date</th>
                          <th className="pb-2 text-right">Amount</th>
                          <th className="pb-2 text-right">Paid</th>
                          <th className="pb-2 text-right">Balance</th>
                          <th className="pb-2 text-center">Status</th>
                        </tr></thead>
                        <tbody className="divide-y divide-slate-50">
                          {sortedInvoices.slice(0, 10).map((inv: any, i: number) => {
                            const bal = inv.balance ?? Math.max(0, (inv.grandTotal||0) - (inv.amountReceived||0));
                            const invHref = getBillHref(inv, 'invoiceNumber');
                            return (
                              <tr key={i} className={`hover:bg-slate-50 ${invHref ? 'cursor-pointer' : ''}`} onClick={() => invHref && router.push(invHref)}>
                                <td className="py-2 font-medium">
                                  {invHref ? (
                                    <Link href={invHref} onClick={e => e.stopPropagation()} className="font-mono font-semibold text-indigo-600 hover:text-indigo-800 hover:underline">
                                      {inv.invoiceNumber}
                                    </Link>
                                  ) : inv.invoiceNumber}
                                </td>
                                <td className="py-2 text-slate-500 text-xs">{inv.invoiceDate ? new Date(inv.invoiceDate).toLocaleDateString('en-IN') : '—'}</td>
                                <td className="py-2 text-right">{INR(inv.grandTotal)}</td>
                                <td className="py-2 text-right text-emerald-600">{INR(inv.amountReceived)}</td>
                                <td className="py-2 text-right text-amber-600">{INR(bal)}</td>
                                <td className="py-2 text-center"><span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${inv.status === 'paid' ? 'bg-emerald-50 text-emerald-700' : inv.status === 'partial' ? 'bg-amber-50 text-amber-700' : 'bg-red-50 text-red-700'}`}>{inv.status === 'draft' ? 'unpaid' : inv.status}</span></td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              )}

              {/* ── Tab: Ledger ─────────────────────────────────────────────── */}
              {tab === 'Ledger' && (() => {
                const chronologicalLedger = [...safeLedger].sort((a: any, b: any) => {
                  const da = new Date(a.date || 0).getTime();
                  const db = new Date(b.date || 0).getTime();
                  if (da !== db) return da - db;
                  return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
                });
                const openingRaw = Number(selected?.openingBalance || 0);
                let runningBal = selected?.balanceType === 'Credit' ? -Math.abs(openingRaw) : Math.abs(openingRaw);
                const openingFmt = formatAccountingBalance(runningBal, 'customer');
                let periodDr = 0;
                let periodCr = 0;

                const ledgerRows = chronologicalLedger.map((e: any) => {
                  const dr = Number(e.debit || 0);
                  const cr = Number(e.credit || 0);
                  periodDr += dr;
                  periodCr += cr;
                  runningBal =
                    e.closingBalance !== undefined && e.closingBalance !== null
                      ? Number(e.closingBalance)
                      : runningBal + dr - cr;
                  return { entry: e, rowBal: runningBal };
                });
                const closingFmt = formatAccountingBalance(runningBal, 'customer');

                return (
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
                    <h3 className="font-semibold text-slate-800">Account Ledger (Transaction-wise)</h3>
                    <span className="text-xs text-slate-500 font-medium">{chronologicalLedger.length} transactions</span>
                  </div>
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 z-10"><tr className="text-xs text-slate-400 uppercase bg-slate-50 border-b">
                      <th className="px-4 py-2.5 text-left">Date</th>
                      <th className="px-4 py-2.5 text-left">Description</th>
                      <th className="px-4 py-2.5 text-right">Debit</th>
                      <th className="px-4 py-2.5 text-right">Credit</th>
                      <th className="px-4 py-2.5 text-right">Balance</th>
                    </tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      <tr className="bg-slate-50/70 font-semibold">
                        <td className="px-4 py-2.5 text-slate-400 text-xs">—</td>
                        <td className="px-4 py-2.5 text-slate-700">Opening Balance</td>
                        <td className="px-4 py-2.5 text-right"></td>
                        <td className="px-4 py-2.5 text-right"></td>
                        <td className="px-4 py-2.5 text-right">
                          <span className={openingFmt.colorClass}>{openingFmt.text}</span>
                        </td>
                      </tr>
                      {ledgerRows.length === 0 ? (
                        <tr><td colSpan={5} className="text-center py-10 text-slate-400">No transactions recorded yet</td></tr>
                      ) : ledgerRows.map(({ entry: e, rowBal }, i: number) => {
                        const billHref = getBillHref(e);
                        const fmtBal = formatAccountingBalance(rowBal, 'customer');
                        return (
                        <tr key={e._id || i} className={`hover:bg-slate-50 ${billHref ? 'cursor-pointer' : ''}`} onClick={() => billHref && router.push(billHref)}>
                          <td className="px-4 py-2.5 text-slate-500 text-xs whitespace-nowrap">{e.date ? new Date(e.date).toLocaleDateString('en-IN') : '—'}</td>
                          <td className="px-4 py-2.5">
                            {billHref ? (
                              <Link href={billHref} onClick={ev => ev.stopPropagation()} className="text-indigo-600 hover:text-indigo-800 hover:underline font-medium">
                                {e.description || e.narration || '—'}
                              </Link>
                            ) : (e.description || e.narration || '—')}
                          </td>
                          <td className="px-4 py-2.5 text-right text-red-600">{e.debit ? INR(e.debit) : ''}</td>
                          <td className="px-4 py-2.5 text-right text-emerald-600">{e.credit ? INR(e.credit) : ''}</td>
                          <td className="px-4 py-2.5 text-right font-semibold">
                            <span className={fmtBal.colorClass}>{fmtBal.text}</span>
                          </td>
                        </tr>
                      );})}
                    </tbody>
                    <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-800">
                      <tr>
                        <td colSpan={2} className="px-4 py-2.5 text-xs uppercase tracking-wider text-slate-500">
                          Closing Balance ({ledgerRows.length} entries)
                        </td>
                        <td className="px-4 py-2.5 text-right text-red-600">
                          {INR(periodDr)}
                        </td>
                        <td className="px-4 py-2.5 text-right text-emerald-600">
                          {INR(periodCr)}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <span className={closingFmt.colorClass}>{closingFmt.text}</span>
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
                );
              })()}

              {/* ── Tab: Invoice History ─────────────────────────────────────── */}
              {tab === 'Invoice History' && (
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
                    <h3 className="font-semibold text-slate-800">All Invoices ({safeInvoices.length})</h3>
                    <div className="flex items-center gap-2">
                      <select value={sortDir} onChange={e => setSortDir(e.target.value as any)}
                        className="text-xs border border-slate-200 rounded-lg px-2 py-1 focus:outline-none focus:border-indigo-400">
                        <option value="desc">Newest First</option>
                        <option value="asc">Oldest First</option>
                      </select>
                      <button onClick={() => exportCSV(`invoices_${selected?.name}.csv`,
                        ['Invoice', 'Date', 'Amount', 'Paid', 'Balance', 'Status'],
                        sortedInvoices.map(i => [i.invoiceNumber, new Date(i.invoiceDate).toLocaleDateString('en-IN'), i.grandTotal, i.amountReceived, i.balance ?? Math.max(0,(i.grandTotal||0)-(i.amountReceived||0)), i.status === 'draft' ? 'unpaid' : i.status])
                      )} className="flex items-center gap-1 text-xs px-3 py-1 border border-slate-200 rounded-lg hover:bg-slate-50 transition">
                        <Download className="w-3 h-3" /> Export
                      </button>
                    </div>
                  </div>
                  <div className="overflow-auto max-h-[60vh]">
                    <table className="w-full text-sm">
                      <thead className="sticky top-0 z-10"><tr className="text-xs text-slate-400 uppercase bg-slate-50 border-b">
                        <th className="px-4 py-2.5 text-left">Invoice</th>
                        <th className="px-4 py-2.5 text-left">Date</th>
                        <th className="px-4 py-2.5 text-right">Amount</th>
                        <th className="px-4 py-2.5 text-right">Paid</th>
                        <th className="px-4 py-2.5 text-right">Balance</th>
                        <th className="px-4 py-2.5 text-center">Status</th>
                      </tr></thead>
                      <tbody className="divide-y divide-slate-100">
                        {safeInvoices.length === 0 ? (
                          <tr><td colSpan={6} className="text-center py-12 text-slate-400">No invoices found for this customer</td></tr>
                        ) : sortedInvoices.map((inv: any, i: number) => {
                          const bal = inv.balance ?? Math.max(0, (inv.grandTotal||0) - (inv.amountReceived||0));
                          const invHref = getBillHref(inv, 'invoiceNumber');
                          return (
                            <tr key={i} className={`hover:bg-slate-50 ${invHref ? 'cursor-pointer' : ''}`} onClick={() => invHref && router.push(invHref)}>
                              <td className="px-4 py-2.5 font-medium">
                                {invHref ? (
                                  <Link href={invHref} onClick={e => e.stopPropagation()} className="font-mono font-semibold text-indigo-600 hover:text-indigo-800 hover:underline">
                                    {inv.invoiceNumber}
                                  </Link>
                                ) : inv.invoiceNumber}
                              </td>
                              <td className="px-4 py-2.5 text-slate-500 text-xs">{inv.invoiceDate ? new Date(inv.invoiceDate).toLocaleDateString('en-IN') : '—'}</td>
                              <td className="px-4 py-2.5 text-right">{INR(inv.grandTotal)}</td>
                              <td className="px-4 py-2.5 text-right text-emerald-600">
                                {INR(inv.amountReceived)}
                                {Number(inv.returnedAmount || 0) > 0 && (
                                  <span className="block text-[10px] text-teal-600 font-medium">
                                    Return: {INR(inv.returnedAmount)}
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-2.5 text-right text-amber-600">{INR(bal)}</td>
                              <td className="px-4 py-2.5 text-center">
                                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                                  inv.status === 'paid'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : inv.status === 'returned'
                                    ? 'bg-teal-50 text-teal-700'
                                    : inv.status === 'partial'
                                    ? 'bg-amber-50 text-amber-700'
                                    : 'bg-red-50 text-red-700'
                                }`}>{inv.status === 'draft' ? 'unpaid' : inv.status}</span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* ── Tab: Items Bought ─────────────────────────────────────────── */}
              {tab === 'Items Bought' && (
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
                    <h3 className="font-semibold text-slate-800">Items Bought from {selected.name}</h3>
                    <button onClick={() => exportCSV(`items_${selected?.name}.csv`,
                      ['Item', 'Last Rate', 'Total Qty', 'Last Purchase'],
                      itemSummary.map(it => [it.itemName, it.lastRate, it.totalQty, it.lastDate ? it.lastDate.toLocaleDateString('en-IN') : '—'])
                    )} className="flex items-center gap-1 text-xs px-3 py-1 border border-slate-200 rounded-lg hover:bg-slate-50 transition">
                      <Download className="w-3 h-3" /> Export
                    </button>
                  </div>
                  {itemSummary.length === 0 ? (
                    <div className="text-center py-12 text-slate-400">No items found — ensure invoices have line items.</div>
                  ) : (
                    <div className="overflow-auto max-h-[60vh]">
                      <table className="w-full text-sm">
                        <thead className="sticky top-0 z-10"><tr className="text-xs text-slate-400 uppercase bg-slate-50 border-b">
                          <th className="px-4 py-2.5 text-left">Item Name</th>
                          <th className="px-4 py-2.5 text-right">Last Rate</th>
                          <th className="px-4 py-2.5 text-right">Total Qty</th>
                          <th className="px-4 py-2.5 text-left">Last Purchase</th>
                        </tr></thead>
                        <tbody className="divide-y divide-slate-100">
                          {itemSummary.map((it, i) => (
                            <tr key={i} className="hover:bg-slate-50">
                              <td className="px-4 py-2.5 font-medium">{it.itemName}</td>
                              <td className="px-4 py-2.5 text-right font-semibold text-indigo-700">{INR(it.lastRate)}</td>
                              <td className="px-4 py-2.5 text-right">{it.totalQty} {it.unit}</td>
                              <td className="px-4 py-2.5 text-slate-500 text-xs">{it.lastDate ? it.lastDate.toLocaleDateString('en-IN') : '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* ── Tab: Aging ───────────────────────────────────────────────── */}
              {tab === 'Aging' && (
                <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
                  <h3 className="font-semibold text-slate-800 mb-5">Receivable Aging</h3>
                  <div className="space-y-3">
                    {(() => {
                      const now = Date.now();
                      const buckets = [
                        { label: 'Current (0–30 days)', test: (ms: number) => ms <= 30 * 86400000 },
                        { label: '31–60 days', test: (ms: number) => ms > 30 * 86400000 && ms <= 60 * 86400000 },
                        { label: '61–90 days', test: (ms: number) => ms > 60 * 86400000 && ms <= 90 * 86400000 },
                        { label: '91–180 days', test: (ms: number) => ms > 90 * 86400000 && ms <= 180 * 86400000 },
                        { label: '180+ days (Critical)', test: (ms: number) => ms > 180 * 86400000 },
                      ];
                      const colors = ['text-emerald-700 bg-emerald-50', 'text-amber-700 bg-amber-50', 'text-orange-700 bg-orange-50', 'text-red-700 bg-red-50', 'text-red-900 bg-red-100'];
                      return buckets.map((b, i) => {
                        // Only show unpaid/partial invoices with a real pending balance (and 0 if customer ledger is cleared)
                        const invs = outstanding <= 0.05 ? [] : safeInvoices.filter(inv => {
                          if (inv.status === 'paid' || inv.status === 'returned') return false;
                          const pendingBal = inv.balance ?? Math.max(0, (inv.grandTotal||0) - (inv.amountReceived||0));
                          if (pendingBal <= 0.05) return false;
                          const ageMs = now - new Date(inv.invoiceDate).getTime();
                          return b.test(ageMs);
                        });
                        // Use stored balance or compute fallback — NEVER use undefined paidAmount
                        const total = invs.reduce((s: number, inv: any) =>
                          s + (inv.balance ?? Math.max(0, (inv.grandTotal||0) - (inv.amountReceived||0))), 0);
                        return (
                          <div key={i} className={`flex items-center justify-between p-4 rounded-xl ${colors[i].split(' ')[1]}`}>
                            <div>
                              <div className={`font-semibold text-sm ${colors[i].split(' ')[0]}`}>{b.label}</div>
                              <div className="text-xs text-slate-500 mt-0.5">{invs.length} invoice{invs.length !== 1 ? 's' : ''}</div>
                            </div>
                            <div className={`text-xl font-bold ${colors[i].split(' ')[0]}`}>{INR(total)}</div>
                          </div>
                        );
                      });
                    })()}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}

export default function Customer360Page() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center min-h-screen text-slate-400 text-sm">Loading Customer 360°...</div>}>
      <Customer360Content />
    </Suspense>
  );
}