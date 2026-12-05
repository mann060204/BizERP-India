'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import Topbar from '../../../components/layout/Topbar';
import { purchasesApi } from '../../../lib/erp-api';
import { Plus, Search, FileText, Loader2, CheckCircle, Clock, AlertCircle, XCircle, Printer } from 'lucide-react';
import toast from 'react-hot-toast';
import ExportDropdown from '../../../components/shared/ExportDropdown';

interface Purchase { _id: string; billNumber: string; billDate: string; dueDate?: string; supplierSnapshot: { name: string }; grandTotal: number; amountPaid: number; balance: number; status: string; paymentMode: string; }

const STATUS_CONFIG: Record<string, { label: string; color: string; icon: any }> = {
  draft:     { label: 'Draft',    color: 'text-slate-800 bg-slate-200 font-bold border border-slate-300 shadow-sm', icon: FileText },
  received:  { label: 'Unpaid',   color: 'text-red-700 bg-red-50 border border-red-200 font-bold',    icon: Clock },
  paid:      { label: 'Paid',     color: 'text-white bg-emerald-500 font-bold shadow-sm border border-emerald-600',  icon: CheckCircle },
  partial:   { label: 'Partial',  color: 'text-white bg-orange-500 font-bold shadow-sm border border-orange-600',icon: AlertCircle },
  overdue:   { label: 'Overdue',  color: 'text-white bg-red-500 font-bold shadow-sm border border-red-600',      icon: AlertCircle },
  cancelled: { label: 'Cancelled',color: 'text-white bg-slate-500 font-bold shadow-sm border border-slate-600', icon: XCircle },
};

export default function PurchasesPage() {
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [summary, setSummary] = useState<any>({});

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery), 500);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const [purRes, sumRes] = await Promise.all([
          purchasesApi.list({ status: statusFilter || undefined, search: debouncedSearch || undefined, limit: 50 }),
          purchasesApi.summary(),
        ]);
        setPurchases(purRes.data.purchases);
        setSummary(sumRes.data);
      } catch { toast.error('Failed to load purchases'); }
      finally { setLoading(false); }
    };
    fetchData();
  }, [statusFilter, debouncedSearch]);

  const handleCancel = async (id: string, num: string) => {
    if (!confirm(`Cancel purchase bill ${num}?`)) return;
    try { await purchasesApi.cancel(id); toast.success('Purchase bill cancelled'); 
          // Keep it in the list but update status
          setPurchases(pur => pur.map(p => p._id === id ? { ...p, status: 'cancelled' } : p)); 
    }
    catch { toast.error('Failed to cancel'); }
  };

  const handleDelete = async (id: string, num: string) => {
    if (!confirm(`Are you sure you want to completely delete purchase bill ${num}? This cannot be undone.`)) return;
    try { await purchasesApi.hardDelete(id); toast.success('Purchase bill deleted'); setPurchases(pur => pur.filter(p => p._id !== id)); }
    catch { toast.error('Failed to delete'); }
  };

  return (
    <div className="flex flex-col min-h-screen">
      <Topbar title="Purchases" />
      <main className="flex-1 p-6 space-y-6">
        {/* KPI Row */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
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

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <h2 className="text-xl font-bold text-slate-900">All Purchases</h2>
          <div className="flex items-center gap-3">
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
              <button key={val} onClick={() => setStatusFilter(val)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition ${statusFilter === val ? 'bg-primary text-white hover:bg-primary-hover border-transparent' : 'border-slate-200 text-slate-600 hover:text-slate-900 hover:border-[#D4D4D4]'}`}>
                {label}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input 
              type="text" 
              placeholder="Search Supplier, Address, Bill No..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all shadow-sm"
            />
          </div>
        </div>

        {/* Table */}
        {loading ? (
          <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 text-slate-700 animate-spin" /></div>
        ) : purchases.length === 0 ? (
          <div className="glass rounded-2xl p-16 text-center">
            <FileText className="w-14 h-14 text-[#1A1A1A] mx-auto mb-4" />
            <p className="text-slate-900 font-semibold text-lg">No purchases yet</p>
            <p className="text-slate-600 text-sm mt-1 mb-6">Record your first purchase bill to update stock</p>
            <Link href="/dashboard/purchases/new" className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-white hover:bg-primary-hover text-sm font-semibold hover:opacity-90 transition">
              <Plus className="w-4 h-4" /> Add Purchase Bill
            </Link>
          </div>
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
                          <div className="flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition">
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
          </div>
        )}
      </main>
    </div>
  );
}
