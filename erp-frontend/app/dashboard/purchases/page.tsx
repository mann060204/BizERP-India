'use client';
import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import Topbar from '../../../components/layout/Topbar';
import { purchasesApi } from '../../../lib/erp-api';
import { Plus, Search, FileText, Loader2, CheckCircle, Clock, AlertCircle, XCircle, Printer, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, X } from 'lucide-react';
import toast from 'react-hot-toast';
import ExportDropdown from '../../../components/shared/ExportDropdown';
import { isRequestAborted, useAbortableRequest, useDebouncedValue } from '../../../hooks/useDebouncedSearch';
import { useOptimisticMutation } from '../../../hooks/useOptimisticMutation';
import { KpiCardsSkeleton, TableSkeleton } from '../../../components/ui/Skeleton';
import EmptyState from '../../../components/ui/EmptyState';

interface Purchase { _id: string; billNumber: string; billDate: string; dueDate?: string; supplierSnapshot: { name: string }; grandTotal: number; amountPaid: number; balance: number; status: string; paymentMode: string; }

const STATUS_CONFIG: Record<string, { label: string; color: string; icon: any }> = {
  draft:     { label: 'Draft',    color: 'text-slate-800 bg-slate-200 font-bold border border-slate-300 shadow-sm', icon: FileText },
  received:  { label: 'Unpaid',   color: 'text-red-700 bg-red-50 border border-red-200 font-bold',    icon: Clock },
  paid:      { label: 'Paid',     color: 'text-white bg-emerald-500 font-bold shadow-sm border border-emerald-600',  icon: CheckCircle },
  partial:   { label: 'Partial',  color: 'text-white bg-orange-500 font-bold shadow-sm border border-orange-600',icon: AlertCircle },
  overdue:   { label: 'Overdue',  color: 'text-white bg-red-500 font-bold shadow-sm border border-red-600',      icon: AlertCircle },
  cancelled: { label: 'Cancelled',color: 'text-white bg-slate-500 font-bold shadow-sm border border-slate-600', icon: XCircle },
};

const ITEMS_PER_PAGE = 20;

export default function PurchasesPage() {
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const { debouncedValue: debouncedSearch, isDebouncing } = useDebouncedValue(searchQuery, 350);
  const { nextSignal, isLatest } = useAbortableRequest();
  const { runOptimistic } = useOptimisticMutation();
  const [summary, setSummary] = useState<any>({});
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalPurchases, setTotalPurchases] = useState(0);

  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch]);

  const fetchData = useCallback(async () => {
    const { signal, requestId } = nextSignal();
    setLoading(true);
    setFetchError(false);
    try {
      const activeSearch = debouncedSearch.trim();
      const [purRes, sumRes] = await Promise.all([
        purchasesApi.list({
          status: statusFilter || undefined,
          search: activeSearch || undefined,
          limit: activeSearch ? 500 : ITEMS_PER_PAGE,
          page: activeSearch ? 1 : currentPage,
          signal,
        }),
        purchasesApi.summary({ signal }),
      ]);
      if (!isLatest(requestId)) return;
      setPurchases(purRes.data.purchases);
      setTotalPages(purRes.data.pages || 1);
      setTotalPurchases(purRes.data.total || 0);
      setSummary(sumRes.data);
    } catch (err) {
      if (isRequestAborted(err) || !isLatest(requestId)) return;
      setFetchError(true);
      toast.error('Failed to load purchases');
    } finally {
      if (isLatest(requestId)) setLoading(false);
    }
  }, [statusFilter, debouncedSearch, currentPage, nextSignal, isLatest]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleCancel = async (id: string, num: string) => {
    if (!confirm(`Cancel purchase bill ${num}?`)) return;
    await runOptimistic({
      key: `cancel-pur-${id}`,
      getSnapshot: () => purchases,
      applyOptimistic: () =>
        setPurchases(pur => pur.map(p => (p._id === id ? { ...p, status: 'cancelled' } : p))),
      rollback: prev => setPurchases(prev),
      request: () => purchasesApi.cancel(id),
      successMessage: 'Purchase bill cancelled',
      errorMessage: 'Failed to cancel purchase bill',
    });
  };

  const handleDelete = async (id: string, num: string) => {
    if (!confirm(`Are you sure you want to completely delete purchase bill ${num}? This cannot be undone.`)) return;
    await runOptimistic({
      key: `delete-pur-${id}`,
      getSnapshot: () => purchases,
      applyOptimistic: () => setPurchases(pur => pur.filter(p => p._id !== id)),
      rollback: prev => setPurchases(prev),
      request: () => purchasesApi.hardDelete(id),
      successMessage: 'Purchase bill deleted',
      errorMessage: 'Failed to delete purchase bill',
    });
  };

  return (
    <div className="flex flex-col min-h-screen">
      <Topbar title="Purchases" />
      <main className="flex-1 p-3 sm:p-6 space-y-5 sm:space-y-6">
        {/* KPI Row */}
        {loading && purchases.length === 0 ? (
          <KpiCardsSkeleton count={3} />
        ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
          {[
            { label: 'This Month', value: `₹${(summary.monthPurchases || 0).toFixed(2)}`, sub: `${summary.monthPurchaseCount || 0} bills`, color: 'text-emerald-400', bg: 'bg-emerald-400/10' },
            { label: 'Total Paid', value: `₹${(summary.totalPaid || 0).toFixed(2)}`, sub: 'Total payments made', color: 'text-blue-400', bg: 'bg-blue-400/10' },
            { label: 'Outstanding Payables', value: `₹${(summary.outstanding || 0).toFixed(2)}`, sub: 'Pending to suppliers', color: 'text-orange-400', bg: 'bg-orange-400/10' },
          ].map(({ label, value, sub, color, bg }) => (
            <div key={label} className="glass rounded-2xl p-4">
              <p className="text-slate-600 text-xs font-medium uppercase tracking-wider mb-1">{label}</p>
              <p className={`text-xl font-bold ${color}`}>{value}</p>
              <p className="text-slate-600 text-xs mt-0.5">{sub}</p>
            </div>
          ))}
        </div>
        )}

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
          <h2 className="text-lg sm:text-xl font-bold text-slate-900">All Purchases</h2>
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
            <ExportDropdown 
              data={purchases.filter(p => !statusFilter || p.status === statusFilter)}
              filename="Purchases_Export"
              columns={[
                { header: 'Date', render: (p) => new Date(p.billDate).toLocaleDateString('en-GB') },
                { header: 'Bill No.', key: 'billNumber' },
                { header: 'Supplier', render: (p) => p.supplierSnapshot?.name || '' },
                { header: 'Total Amount', render: (p) => (p.grandTotal || 0).toFixed(2) },
                { header: 'Amount Paid', render: (p) => (p.amountPaid || 0).toFixed(2) },
                { header: 'Balance', render: (p) => (p.balance || 0).toFixed(2) },
                { header: 'Status', render: (p) => STATUS_CONFIG[p.status]?.label || p.status }
              ]}
            />
            <Link href="/dashboard/purchases/new" className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-white hover:bg-primary-hover font-semibold text-sm hover:opacity-90 transition shadow-lg shadow-white/10/30">
              <Plus className="w-4 h-4" /> Add Purchase Bill
            </Link>
          </div>
        </div>

        {/* Status Filters and Search */}
        <div className="flex flex-col sm:flex-row justify-between gap-4">
          <div className="flex gap-2 flex-wrap">
            {[['', 'All'], ...Object.entries(STATUS_CONFIG).map(([k, v]) => [k, v.label])].map(([val, label]) => (
              <button key={val} onClick={() => { setStatusFilter(val); setCurrentPage(1); }}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition ${statusFilter === val ? 'bg-primary text-white hover:bg-primary-hover border-transparent' : 'border-slate-200 text-slate-600 hover:text-slate-900 hover:border-[#D4D4D4]'}`}>
                {label}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-80">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input 
              type="text" 
              placeholder="Search Bill No, Supplier, Phone, Item..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-10 py-2 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all shadow-sm"
            />
            {(isDebouncing || (loading && searchQuery)) && (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-primary absolute right-8 top-1/2 -translate-y-1/2" />
            )}
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Table */}
        {loading ? (
          <TableSkeleton rows={8} cols={7} withAvatar={false} />
        ) : fetchError ? (
          <EmptyState
            variant="error"
            title="Could not load purchase bills"
            actionLabel="Retry"
            onAction={fetchData}
          />
        ) : purchases.length === 0 ? (
          debouncedSearch.trim() || statusFilter ? (
            <EmptyState
              variant="no-search"
              title="We couldn't find any matching purchase bills."
              description="Try adjusting your search keywords or reset the status filter."
              actionLabel="Clear Filters"
              onAction={() => { setSearchQuery(''); setStatusFilter(''); }}
            />
          ) : (
            <EmptyState
              variant="no-data"
              icon={FileText}
              title="No purchases yet"
              description="Record your first purchase bill to update inventory stock and supplier balances."
              actionLabel="Add Purchase Bill"
              actionHref="/dashboard/purchases/new"
            />
          )
        ) : (
          <div className="glass rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200">
                    {['Bill #', 'Date', 'Supplier', 'Amount', 'Paid', 'Balance', 'Due / Days Left', 'Mode', 'Status', 'Actions'].map(h => (
                      <th key={h} className="text-left px-5 py-3.5 text-slate-600 font-medium text-xs uppercase tracking-wider">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1A1A1A]">
                  {purchases.map((pur) => {
                    const sc = STATUS_CONFIG[pur.status] || STATUS_CONFIG['draft'];
                    const StatusIcon = sc.icon;
                    return (
                      <tr key={pur._id} className="hover:bg-[#F1F5F9] transition-colors group">
                        <td className="px-5 py-4 font-mono text-xs font-semibold">
                          <Link href={`/dashboard/purchases/${pur._id}/edit`} className="text-indigo-600 hover:text-indigo-800 hover:underline">
                            {pur.billNumber}
                          </Link>
                        </td>
                        <td className="px-5 py-4 text-slate-600">{new Date(pur.billDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</td>
                        <td className="px-5 py-4 text-slate-900 font-medium">
                          {((pur as any).supplierId || pur.supplierSnapshot?.name) ? (
                            <Link
                              href={(pur as any).supplierId
                                ? `/dashboard/reports/suppliers/supplier-360?supplierId=${typeof (pur as any).supplierId === 'object' ? (pur as any).supplierId._id : (pur as any).supplierId}`
                                : `/dashboard/reports/suppliers/supplier-360?name=${encodeURIComponent(pur.supplierSnapshot?.name || '')}`}
                              className="hover:text-indigo-600 hover:underline transition"
                              title="Open Supplier 360° Report"
                            >
                              {pur.supplierSnapshot?.name}
                            </Link>
                          ) : pur.supplierSnapshot?.name}
                        </td>
                        <td className="px-5 py-4 text-slate-900 font-semibold">₹{(pur.grandTotal || 0).toFixed(2)}</td>
                        <td className="px-5 py-4 text-green-400">₹{(pur.amountPaid || 0).toFixed(2)}</td>
                        <td className="px-5 py-4"><span className={(pur.balance || 0) > 0 ? 'text-red-400 font-medium' : 'text-slate-600'}>₹{(pur.balance || 0).toFixed(2)}</span></td>
                        <td className="px-5 py-4">
                          {pur.status === 'paid' || pur.status === 'cancelled' || (pur.balance || 0) <= 0.05 ? (
                            <span className="text-xs text-slate-400">—</span>
                          ) : (() => {
                            const today = new Date(); today.setHours(0, 0, 0, 0);
                            const due = new Date(pur.dueDate || pur.billDate); due.setHours(0, 0, 0, 0);
                            const d = Math.round((due.getTime() - today.getTime()) / 86400000);
                            const cls = d < 0 ? 'bg-red-100 text-red-700' : d === 0 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-50 text-emerald-700';
                            const label = d < 0 ? `Overdue ${Math.abs(d)}d` : d === 0 ? 'Due Today' : `${d}d left`;
                            return <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold ${cls}`}>{label}</span>;
                          })()}
                        </td>
                        <td className="px-5 py-4 text-slate-600">{pur.paymentMode}</td>
                        <td className="px-5 py-4">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${sc.color}`}>
                            <StatusIcon className="w-3 h-3" /> {sc.label}
                          </span>
                        </td>
                        <td className="px-5 py-4">
                          <div className="flex items-center justify-end gap-2 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition">
                            <Link href={`/print/purchase/${pur._id}`} target="_blank" className="p-1.5 rounded-lg bg-[#E2E8F0] text-slate-600 hover:text-slate-900 hover:bg-[#D4D4D4] transition" title="Print Purchase Bill">
                              <Printer className="w-4 h-4" />
                            </Link>
                            <Link href={`/dashboard/purchases/${pur._id}/edit`} className="px-2 py-1 rounded-lg text-xs text-blue-500 hover:bg-blue-100 transition">Edit</Link>
                            {pur.status !== 'cancelled' && (
                              <button onClick={() => handleCancel(pur._id, pur.billNumber)} className="px-2 py-1 rounded-lg text-xs text-orange-500 hover:bg-orange-100 transition">Cancel</button>
                            )}
                            {pur.status === 'cancelled' && (
                              <button onClick={() => handleDelete(pur._id, pur.billNumber)} className="px-2 py-1 rounded-lg text-xs text-red-500 hover:bg-red-100 transition">Delete</button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {/* Pagination / Search Count */}
            {debouncedSearch.trim() ? (
              <div className="px-5 py-3 border-t border-slate-200 text-xs text-slate-500">
                Showing all <span className="font-semibold text-slate-800">{purchases.length}</span> matching purchase bill{purchases.length === 1 ? '' : 's'} across all records
                {totalPurchases > purchases.length ? ` (of ${totalPurchases} total)` : ''}
              </div>
            ) : totalPages > 1 && (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-5 py-4 border-t border-slate-200">
                <p className="text-xs text-slate-500">
                  Showing <span className="font-semibold text-slate-700">{((currentPage - 1) * ITEMS_PER_PAGE) + 1}</span>–<span className="font-semibold text-slate-700">{Math.min(currentPage * ITEMS_PER_PAGE, totalPurchases)}</span> of <span className="font-semibold text-slate-700">{totalPurchases}</span> bills
                </p>
                <div className="flex items-center gap-1">
                  <button onClick={() => setCurrentPage(1)} disabled={currentPage === 1} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 disabled:cursor-not-allowed transition" title="First page">
                    <ChevronsLeft className="w-4 h-4" />
                  </button>
                  <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 disabled:cursor-not-allowed transition" title="Previous page">
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  {Array.from({ length: totalPages }, (_, i) => i + 1)
                    .filter(p => p === 1 || p === totalPages || Math.abs(p - currentPage) <= 2)
                    .reduce<(number | string)[]>((acc, p, i, arr) => {
                      if (i > 0 && p - (arr[i - 1] as number) > 1) acc.push('...');
                      acc.push(p);
                      return acc;
                    }, [])
                    .map((p, i) =>
                      typeof p === 'string' ? (
                        <span key={`ellipsis-${i}`} className="px-1 text-slate-400 text-xs">...</span>
                      ) : (
                        <button
                          key={p}
                          onClick={() => setCurrentPage(p)}
                          className={`min-w-[32px] h-8 rounded-lg text-xs font-medium transition ${
                            currentPage === p ? 'bg-primary text-white shadow-md' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                          }`}
                        >
                          {p}
                        </button>
                      )
                    )}
                  <button onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 disabled:cursor-not-allowed transition" title="Next page">
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <button onClick={() => setCurrentPage(totalPages)} disabled={currentPage === totalPages} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 disabled:cursor-not-allowed transition" title="Last page">
                    <ChevronsRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
