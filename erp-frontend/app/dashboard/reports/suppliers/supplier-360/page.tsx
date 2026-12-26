'use client';
import { useState, useEffect, useCallback, useRef, Suspense } from 'react';
import { RefreshCw, ArrowLeft, Search, Truck, IndianRupee, AlertTriangle, Package, AlertCircle, FileSpreadsheet, Download, Printer } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { suppliersApi, reportsApi } from '../../../../../lib/erp-api';
import { safeINR, safeNum, extractArray, getBillHref } from '../../../../../lib/report-utils';
import { exportReportExcel, exportReportPDF, fmtDate, ExportColumn } from '../../../../../lib/report-export';
import { formatAccountingBalance } from '@/lib/utils';

const INR = safeINR;

const TABS = ['Overview', 'Ledger', 'Purchase History', 'Rate History', 'Aging'] as const;
type Tab = typeof TABS[number];

function Supplier360Content() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const qSupplierId = searchParams.get('supplierId');
  const qSupplierName = searchParams.get('name');
  const autoLoadedRef = useRef<string | null>(null);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [selected, setSelected] = useState<any>(null);
  const [ledger, setLedger] = useState<any[]>([]);
  const [ledgerBalance, setLedgerBalance] = useState<number | null>(null);
  const [purchases, setPurchases] = useState<any[]>([]);
  const [loadingSuppliers, setLoadingSuppliers] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('Overview');
  const [search, setSearch] = useState('');

  useEffect(() => {
    suppliersApi.list({ limit: 200 }).then(res => {
      setSuppliers((res as any).data?.suppliers || (res as any).data || []);
    }).catch(console.error).finally(() => setLoadingSuppliers(false));
  }, []);

  const loadDetail = useCallback(async (s: any) => {
    setSelected(s);
    setTab('Overview');
    setDetailError(null);
    setLoadingDetail(true);
    try {
      const [ledgerRes, purchRes] = await Promise.all([
        suppliersApi.getLedger(s._id),
        // FIXED: pass supplierId so backend strictly filters to this supplier only
        reportsApi.getPurchasesBillwise({ supplierId: s._id }),
      ]);
      setLedger(extractArray((ledgerRes as any).data?.ledger || (ledgerRes as any).data || ledgerRes));
      const balVal = (ledgerRes as any).data?.currentBalance;
      setLedgerBalance(balVal !== undefined && balVal !== null ? Number(balVal) : null);
      // Backend returns { success, data: { summary, data: [...] } }
      const purchData = (purchRes as any)?.data?.data || (purchRes as any)?.data || purchRes;
      setPurchases(extractArray(purchData));
    } catch (e: any) {
      setDetailError(e?.response?.data?.message || e?.message || 'Failed to load supplier data');
    } finally { setLoadingDetail(false); }
  }, []);

  const filtered = (Array.isArray(suppliers) ? suppliers : []).filter(s =>
    (s.name || '').toLowerCase().includes(search.toLowerCase()) ||
    (s.mobile || s.phone || '').includes(search)
  );

  useEffect(() => {
    const queryKey = qSupplierId ? `id:${qSupplierId}` : qSupplierName ? `name:${qSupplierName}` : null;
    if (!queryKey || autoLoadedRef.current === queryKey) return;

    if (qSupplierId) {
      const match = suppliers.find(s => String(s._id) === String(qSupplierId));
      if (match) {
        autoLoadedRef.current = queryKey;
        loadDetail(match);
        return;
      }
      if (!loadingSuppliers) {
        autoLoadedRef.current = queryKey;
        suppliersApi.get(qSupplierId).then(res => {
          const supp = (res as any)?.data?.supplier || (res as any)?.data;
          if (supp?._id) {
            setSuppliers(prev => prev.some(x => x._id === supp._id) ? prev : [supp, ...prev]);
            loadDetail(supp);
          }
        }).catch(console.error);
      }
      return;
    }

    if (qSupplierName && suppliers.length > 0) {
      const target = qSupplierName.trim().toLowerCase();
      const exact = suppliers.find(s => (s.name || '').trim().toLowerCase() === target)
        || suppliers.find(s => (s.name || '').trim().toLowerCase().includes(target));
      if (exact) {
        autoLoadedRef.current = queryKey;
        loadDetail(exact);
      } else if (!loadingSuppliers) {
        autoLoadedRef.current = queryKey;
        suppliersApi.list({ search: qSupplierName, limit: 10 }).then(res => {
          const list = (res as any)?.data?.suppliers || (res as any)?.data || [];
          const found = list[0];
          if (found?._id) {
            setSuppliers(prev => prev.some(x => x._id === found._id) ? prev : [found, ...prev]);
            loadDetail(found);
          }
        }).catch(console.error);
      }
    }
  }, [qSupplierId, qSupplierName, suppliers, loadingSuppliers, loadDetail]);

  // Always-safe arrays — never crash on .reduce/.map/.filter
  const safePurchases = (Array.isArray(purchases) ? purchases : []).filter(p => p.status !== 'cancelled');
  const safeLedger = Array.isArray(ledger) ? ledger : [];

  // ── CANONICAL CALCULATIONS using correct PurchaseBill field names + authoritative Ledger balance ──
  const totalPurchases = safePurchases.reduce((s, i) => s + (i.grandTotal || 0), 0);
  // PurchaseBill model field is `amountPaid` — NOT `amountReceived` or `paidAmount`
  const totalPaid = safePurchases.reduce((s, i) => s + (i.amountPaid || 0), 0);
  const totalBillReturns = safePurchases.reduce((s, i) => s + (i.returnedAmount || 0), 0);
  // Authoritative Supplier Ledger balance (negative means payable; 0 or positive means settled / advance)
  const outstanding =
    ledgerBalance !== null
      ? Math.max(0, Math.round(-ledgerBalance * 100) / 100)
      : Math.max(0, Math.round((totalPurchases - totalPaid - totalBillReturns) * 100) / 100);

  const exportSupplierReport = (mode: 'excel' | 'pdf') => {
    if (!selected) return;
    const cols: ExportColumn[] = [
      { label: 'Bill No', getValue: p => p.billNumber || p.purchaseNumber || '-' },
      { label: 'Date', getValue: p => fmtDate(p.billDate) },
      { label: 'Amount (Rs.)', getValue: p => Number(p.grandTotal || 0).toFixed(2) },
      { label: 'Paid (Rs.)', getValue: p => Number(p.amountPaid || 0).toFixed(2) },
      { label: 'Balance (Rs.)', getValue: p => Number(p.balance ?? Math.max(0, (p.grandTotal || 0) - (p.amountPaid || 0))).toFixed(2) },
      { label: 'Status', getValue: p => (p.status === 'draft' ? 'unpaid' : p.status || '-') },
    ];
    const footer = ['Total', `${safePurchases.length} bills`, totalPurchases.toFixed(2), totalPaid.toFixed(2), outstanding.toFixed(2), ''];
    if (mode === 'excel') {
      exportReportExcel(`supplier-360-${selected.name}`, 'Supplier 360', cols, safePurchases, footer);
    } else {
      exportReportPDF(
        `supplier-360-${selected.name}`,
        `Supplier 360° — ${selected.name}`,
        `Total Purchases: Rs. ${totalPurchases.toFixed(2)} | Paid: Rs. ${totalPaid.toFixed(2)} | Outstanding: Rs. ${outstanding.toFixed(2)}`,
        cols,
        safePurchases,
        footer,
        {
          party: {
            kind: 'Supplier',
            name: selected.name,
            mobile: selected.mobile,
            gstin: selected.gstin,
            address: selected.address,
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
            <Link href="/dashboard/reports" className="print:hidden w-8 h-8 flex items-center justify-center rounded-lg hover:bg-slate-100 text-slate-500 transition"><ArrowLeft className="w-5 h-5" /></Link>
            <div>
              <span className="text-[10px] font-bold tracking-wider uppercase px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">Supplier Reports</span>
              <h1 className="text-lg font-bold text-slate-900 leading-tight mt-0.5">Supplier 360°</h1>
            </div>
          </div>
          <div className="print:hidden flex items-center gap-2">
            {selected && (
              <>
                <button type="button" onClick={() => exportSupplierReport('excel')} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 text-xs font-bold text-emerald-800 hover:bg-emerald-100 transition">
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" /> Excel
                </button>
                <button type="button" onClick={() => exportSupplierReport('pdf')} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 transition">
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
        {/* Supplier List */}
        <aside className="print:hidden w-72 bg-white border-r border-slate-200 flex flex-col">
          <div className="p-3 border-b border-slate-100">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input type="text" placeholder="Search suppliers..." value={search} onChange={e => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-amber-400" />
            </div>
          </div>
          <div className="flex-1 overflow-y-auto">
            {loadingSuppliers ? (
              <div className="flex justify-center py-12"><RefreshCw className="w-5 h-5 animate-spin text-slate-400" /></div>
            ) : filtered.length === 0 ? (
              <div className="text-center py-12 text-slate-400 text-sm">No suppliers found</div>
            ) : filtered.map(s => (
              <button key={s._id} onClick={() => loadDetail(s)}
                className={`w-full flex items-start gap-3 p-4 text-left border-b border-slate-50 transition hover:bg-amber-50 ${selected?._id === s._id ? 'bg-amber-50 border-l-2 border-l-amber-500' : ''}`}>
                <div className="w-9 h-9 rounded-full bg-amber-100 flex items-center justify-center shrink-0 font-bold text-amber-700 text-sm">
                  {(s.name || '?').charAt(0).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-slate-800 text-sm truncate">{s.name}</p>
                  <p className="text-xs text-slate-400 mt-0.5 truncate">{s.mobile || s.phone || s.address?.city || s.city || 'No details'}</p>
                </div>
              </button>
            ))}
          </div>
        </aside>

        {/* Detail Panel */}
        <div className="flex-1 overflow-y-auto p-6">
          {!selected ? (
            <div className="flex flex-col items-center justify-center h-full text-slate-400">
              <Truck className="w-16 h-16 mb-4 opacity-30" />
              <h3 className="text-lg font-semibold text-slate-500">Select a Supplier</h3>
              <p className="text-sm mt-1">Choose a supplier to view their complete profile</p>
            </div>
          ) : loadingDetail ? (
            <div className="flex items-center justify-center py-32"><RefreshCw className="w-8 h-8 text-amber-400 animate-spin" /></div>
          ) : detailError ? (
            <div className="flex flex-col items-center justify-center h-full gap-4">
              <AlertCircle className="w-12 h-12 text-red-400" />
              <p className="font-semibold text-slate-700">Failed to load supplier data</p>
              <p className="text-sm text-slate-400">{detailError}</p>
              <button onClick={() => selected && loadDetail(selected)} className="px-4 py-2 bg-amber-600 text-white text-sm font-semibold rounded-lg hover:bg-amber-700 transition">Try Again</button>
            </div>
          ) : (
            <>
              {/* Header Card */}
              <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm mb-6">
                <div className="flex items-start gap-5">
                  <div className="w-16 h-16 rounded-2xl bg-amber-100 flex items-center justify-center font-bold text-amber-700 text-2xl shrink-0">
                    {(selected.name || '?').charAt(0).toUpperCase()}
                  </div>
                  <div className="flex-1">
                    <h2 className="text-xl font-bold text-slate-900">{selected.name}</h2>
                    <div className="flex flex-wrap gap-4 mt-2 text-sm text-slate-500">
                      {(selected.mobile || selected.phone) && <span>📞 {selected.mobile || selected.phone}</span>}
                      {selected.email && <span>✉ {selected.email}</span>}
                      {(selected.address?.city || selected.billingAddress?.city || selected.city) && (
                        <span>📍 {selected.address?.city || selected.billingAddress?.city || selected.city}, {selected.address?.state || selected.billingAddress?.state || selected.state}</span>
                      )}
                      {(selected.gstin || selected.gstNumber) && <span>🏛 GST: {selected.gstin || selected.gstNumber}</span>}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-5 pt-5 border-t border-slate-100">
                  {[
                    { icon: IndianRupee, label: 'Total Purchases', value: INR(totalPurchases), color: 'text-amber-600', bg: 'bg-amber-50' },
                    { icon: IndianRupee, label: 'Total Paid', value: INR(totalPaid), color: 'text-emerald-600', bg: 'bg-emerald-50' },
                    { icon: AlertTriangle, label: 'Outstanding', value: INR(outstanding), color: outstanding > 0 ? 'text-red-600' : 'text-slate-400', bg: outstanding > 0 ? 'bg-red-50' : 'bg-slate-50' },
                    { icon: Package, label: 'Total Bills', value: safePurchases.length, color: 'text-indigo-600', bg: 'bg-indigo-50' },
                  ].map((k, i) => (
                    <div key={i} className="flex items-center gap-3">
                      <div className={`w-9 h-9 rounded-lg ${k.bg} flex items-center justify-center`}><k.icon className={`w-4 h-4 ${k.color}`} /></div>
                      <div><div className="text-xs text-slate-400">{k.label}</div><div className={`text-lg font-bold ${k.color}`}>{k.value}</div></div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Tabs */}
              <div className="flex gap-1 bg-slate-100 rounded-xl p-1 w-fit mb-5">
                {TABS.map(t => (
                  <button key={t} onClick={() => setTab(t)}
                    className={`px-4 py-1.5 text-sm font-semibold rounded-lg transition-all ${tab === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>{t}</button>
                ))}
              </div>

              {tab === 'Overview' && (
                <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
                  <h3 className="font-semibold text-slate-800 mb-4">Supplier Information</h3>
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    {[
                      ['Name', selected.name],
                      ['Phone', selected.mobile || selected.phone],
                      ['Email', selected.email],
                      ['City', selected.address?.city || selected.billingAddress?.city || selected.city],
                      ['State', selected.address?.state || selected.billingAddress?.state || selected.state],
                      ['GST Number', selected.gstin || selected.gstNumber],
                      ['Current Balance', formatAccountingBalance(selected.currentBalance ?? selected.balance ?? -outstanding, 'supplier').text],
                    ].filter(([,v]) => v).map(([label, value], i) => (
                      <div key={i}><div className="text-xs text-slate-400 mb-0.5">{label}</div><div className="font-medium text-slate-800">{value || '—'}</div></div>
                    ))}
                  </div>
                </div>
              )}

              {tab === 'Ledger' && (() => {
                const chronologicalLedger = [...safeLedger].sort((a: any, b: any) => {
                  const da = new Date(a.date || 0).getTime();
                  const db = new Date(b.date || 0).getTime();
                  if (da !== db) return da - db;
                  return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
                });
                const openingRaw = Number(selected?.openingBalance || 0);
                let runningBal = selected?.balanceType === 'Debit' ? Math.abs(openingRaw) : -Math.abs(openingRaw);
                const openingFmt = formatAccountingBalance(runningBal, 'supplier');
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
                const closingFmt = formatAccountingBalance(runningBal, 'supplier');

                return (
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
                    <h3 className="font-semibold text-slate-800">Account Ledger (Transaction-wise)</h3>
                    <span className="text-xs text-slate-500 font-medium">{chronologicalLedger.length} transactions</span>
                  </div>
                  <table className="w-full text-sm">
                    <thead><tr className="text-xs text-slate-400 uppercase bg-slate-50 border-b">
                      <th className="px-4 py-2.5 text-left">Date</th><th className="px-4 py-2.5 text-left">Description</th>
                      <th className="px-4 py-2.5 text-right">Debit</th><th className="px-4 py-2.5 text-right">Credit</th><th className="px-4 py-2.5 text-right">Balance</th>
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
                      {ledgerRows.length === 0 ? <tr><td colSpan={5} className="text-center py-10 text-slate-400">No transactions recorded yet</td></tr> :
                        ledgerRows.map(({ entry: e, rowBal }, i: number) => {
                          const billHref = getBillHref(e);
                          const fmtBal = formatAccountingBalance(rowBal, 'supplier');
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
                        );})
                      }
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

              {tab === 'Purchase History' && (
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/50"><h3 className="font-semibold text-slate-800">All Purchase Bills ({safePurchases.length})</h3></div>
                  <table className="w-full text-sm">
                    <thead><tr className="text-xs text-slate-400 uppercase bg-slate-50 border-b">
                      <th className="px-4 py-2.5 text-left">Bill No.</th><th className="px-4 py-2.5 text-left">Date</th>
                      <th className="px-4 py-2.5 text-right">Amount</th><th className="px-4 py-2.5 text-right">Paid</th><th className="px-4 py-2.5 text-right">Balance</th>
                      <th className="px-4 py-2.5 text-center">Status</th>
                    </tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {safePurchases.length === 0 ? <tr><td colSpan={6} className="text-center py-12 text-slate-400">No purchase bills found</td></tr> :
                        safePurchases.map((p: any, i: number) => {
                          // FIXED: use amountPaid (PurchaseBill model field)
                          const paid = p.amountPaid || 0;
                          const bal = p.balance ?? Math.max(0, (p.grandTotal || 0) - paid);
                          const billHref = getBillHref(p, 'billNumber');
                          return (
                          <tr key={i} className={`hover:bg-slate-50 ${billHref ? 'cursor-pointer' : ''}`} onClick={() => billHref && router.push(billHref)}>
                            <td className="px-4 py-2.5 font-medium">
                              {billHref ? (
                                <Link href={billHref} onClick={e => e.stopPropagation()} className="font-mono font-semibold text-amber-700 hover:text-amber-900 hover:underline">
                                  {p.billNumber || p.purchaseNumber || '—'}
                                </Link>
                              ) : (p.billNumber || p.purchaseNumber || '—')}
                            </td>
                            <td className="px-4 py-2.5 text-slate-500 text-xs">{p.billDate ? new Date(p.billDate).toLocaleDateString('en-IN') : '—'}</td>
                            <td className="px-4 py-2.5 text-right">{INR(p.grandTotal)}</td>
                            <td className="px-4 py-2.5 text-right text-emerald-600">
                              {INR(paid)}
                              {Number(p.returnedAmount || 0) > 0 && (
                                <span className="block text-[10px] text-teal-600 font-medium">
                                  Return: {INR(p.returnedAmount)}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-right text-amber-600">{INR(bal)}</td>
                            <td className="px-4 py-2.5 text-center">
                              <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                                p.status === 'paid'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : p.status === 'returned'
                                  ? 'bg-teal-50 text-teal-700'
                                  : p.status === 'partial'
                                  ? 'bg-amber-50 text-amber-700'
                                  : 'bg-red-50 text-red-700'
                              }`}>{p.status === 'draft' ? 'unpaid' : p.status || '—'}</span>
                            </td>
                          </tr>
                        );})}

                    </tbody>
                  </table>
                </div>
              )}

              {tab === 'Rate History' && (
                <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
                  <h3 className="font-semibold text-slate-800 mb-4">Item Rate History</h3>
                  <p className="text-sm text-slate-500 mb-4">This shows all items purchased from <strong>{selected.name}</strong> and their last purchase rates.</p>
                  {safePurchases.length > 0 ? (
                    <table className="w-full text-sm">
                      <thead><tr className="text-xs text-slate-400 uppercase bg-slate-50 border-b">
                        <th className="px-4 py-2.5 text-left">Item</th><th className="px-4 py-2.5 text-right">Last Rate</th><th className="px-4 py-2.5 text-right">Qty</th><th className="px-4 py-2.5 text-left">Date</th>
                      </tr></thead>
                      <tbody className="divide-y divide-slate-100">
                        {/* FIXED: read lineItems (correct field) not p.items (undefined) */}
                        {safePurchases.flatMap((p: any) =>
                          (Array.isArray(p.lineItems) ? p.lineItems : []).map((item: any) => ({
                            ...item,
                            billDate: p.billDate,
                            billNumber: p.billNumber || p.purchaseNumber,
                            purchaseId: p.purchaseId || p._id,
                          }))
                        ).slice(0, 50).map((item: any, i: number) => {
                          const billHref = getBillHref(item, 'billNumber');
                          return (
                          <tr key={i} className={`hover:bg-slate-50 ${billHref ? 'cursor-pointer' : ''}`} onClick={() => billHref && router.push(billHref)}>
                            <td className="px-4 py-2.5 font-medium">
                              {item.productName || item.name || '—'}
                              {item.billNumber && billHref && (
                                <Link href={billHref} onClick={e => e.stopPropagation()} className="ml-2 text-xs font-mono text-amber-700 hover:underline">
                                  ({item.billNumber})
                                </Link>
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-right font-semibold">{INR(item.rate || item.unitPrice)}</td>
                            <td className="px-4 py-2.5 text-right">{item.quantity} {item.unit}</td>
                            <td className="px-4 py-2.5 text-slate-500 text-xs">{item.billDate ? new Date(item.billDate).toLocaleDateString('en-IN') : '—'}</td>
                          </tr>
                        );})}
                      </tbody>
                    </table>
                  ) : <div className="text-center py-12 text-slate-400">No rate history available</div>}
                </div>
              )}

              {tab === 'Aging' && (
                <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
                  <h3 className="font-semibold text-slate-800 mb-5">Payable Aging</h3>
                  <div className="space-y-3">
                    {(() => {
                      const now = Date.now();
                      const accountSettled = outstanding <= 0.05;
                      const isUnpaidBill = (p: any) => {
                        if (accountSettled) return false;
                        if (p.paymentStatus === 'PAID' || p.status === 'paid' || p.status === 'returned') return false;
                        const bal = p.balance ?? Math.max(0, (p.grandTotal || 0) - (p.amountPaid || 0));
                        return bal > 0.05;
                      };
                      const buckets = [
                        { label: 'Current (0–30 days)', filter: (p: any) => isUnpaidBill(p) && (now - new Date(p.billDate).getTime()) <= 30 * 86400000 },
                        { label: '31–60 days', filter: (p: any) => isUnpaidBill(p) && (now - new Date(p.billDate).getTime()) > 30 * 86400000 && (now - new Date(p.billDate).getTime()) <= 60 * 86400000 },
                        { label: '61–90 days', filter: (p: any) => isUnpaidBill(p) && (now - new Date(p.billDate).getTime()) > 60 * 86400000 && (now - new Date(p.billDate).getTime()) <= 90 * 86400000 },
                        { label: '91–180 days', filter: (p: any) => isUnpaidBill(p) && (now - new Date(p.billDate).getTime()) > 90 * 86400000 && (now - new Date(p.billDate).getTime()) <= 180 * 86400000 },
                        { label: '180+ days (Overdue)', filter: (p: any) => isUnpaidBill(p) && (now - new Date(p.billDate).getTime()) > 180 * 86400000 },
                      ];
                      const colors = ['text-emerald-700 bg-emerald-50', 'text-amber-700 bg-amber-50', 'text-orange-700 bg-orange-50', 'text-red-700 bg-red-50', 'text-red-900 bg-red-100'];
                      return buckets.map((b, i) => {
                        const matching = safePurchases.filter(b.filter);
                        // FIXED: use amountPaid (PurchaseBill model field) for balance
                        const total = matching.reduce((s: number, p: any) =>
                          s + (p.balance ?? Math.max(0, (p.grandTotal || 0) - (p.amountPaid || 0))), 0);
                        return (
                          <div key={i} className={`flex items-center justify-between p-4 rounded-xl ${colors[i].split(' ')[1]}`}>
                            <div>
                              <div className={`font-semibold text-sm ${colors[i].split(' ')[0]}`}>{b.label}</div>
                              <div className="text-xs text-slate-500 mt-0.5">{matching.length} bill{matching.length !== 1 ? 's' : ''}</div>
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

export default function Supplier360Page() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center min-h-screen text-slate-400 text-sm">Loading Supplier 360°...</div>}>
      <Supplier360Content />
    </Suspense>
  );
}
