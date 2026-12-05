'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import Topbar from '../../../components/layout/Topbar';
import { invoicesApi } from '../../../lib/erp-api';
import { Plus, Filter, Search, FileText, TrendingUp, Loader2, CheckCircle, Clock, AlertCircle, XCircle, Printer, MessageCircle, Mail, Edit3, Trash2, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, X } from 'lucide-react';
import toast from 'react-hot-toast';
import ExportDropdown from '../../../components/shared/ExportDropdown';

interface Invoice { _id: string; invoiceNumber: string; invoiceDate: string; customerSnapshot: { name: string; mobile?: string }; grandTotal: number; amountReceived: number; balance: number; status: string; paymentMode: string; }

const STATUS_CONFIG: Record<string, { label: string; color: string; icon: any }> = {
  draft:     { label: 'Unpaid',    color: 'text-red-700 bg-red-100 font-bold border border-red-300 shadow-sm', icon: FileText },
  partial:   { label: 'Partial',   color: 'text-white bg-orange-500 font-bold shadow-sm border border-orange-600',icon: AlertCircle },
  paid:      { label: 'Paid',      color: 'text-white bg-emerald-500 font-bold shadow-sm border border-emerald-600',  icon: CheckCircle },
  overdue:   { label: 'Overdue',   color: 'text-white bg-red-500 font-bold shadow-sm border border-red-600',      icon: AlertCircle },
  cancelled: { label: 'Cancelled', color: 'text-white bg-slate-500 font-bold shadow-sm border border-slate-600', icon: XCircle },
};

const ITEMS_PER_PAGE = 20;

export default function SalesPage() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [summary, setSummary] = useState<any>({});
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalInvoices, setTotalInvoices] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setCurrentPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const activeSearch = debouncedSearch.trim();
        const [invRes, sumRes] = await Promise.all([
          invoicesApi.list({
            status: activeTab !== 'All' ? activeTab.toLowerCase() : undefined,
            search: activeSearch || undefined,
            limit: activeSearch ? 500 : ITEMS_PER_PAGE,
            page: activeSearch ? 1 : currentPage,
          }),
          invoicesApi.summary(),
        ]);
        setInvoices(invRes.data.invoices);
        setTotalPages(invRes.data.pages || 1);
        setTotalInvoices(invRes.data.total || 0);
        setSummary(sumRes.data);
      } catch { toast.error('Failed to load invoices'); }
      finally { setLoading(false); }
    };
    fetchData();
  }, [activeTab, currentPage, debouncedSearch]);

  const handleCancel = async (id: string, num: string) => {
    if (!confirm(`Cancel invoice ${num}?`)) return;
    try { await invoicesApi.cancel(id); toast.success('Invoice cancelled'); setInvoices(inv => inv.map(i => i._id === id ? { ...i, status: 'cancelled' } : i)); }
    catch { toast.error('Failed to cancel'); }
  };

  const handleDelete = async (id: string, num: string) => {
    if (!confirm(`⚠️ PERMANENTLY DELETE invoice ${num}?\n\nThis action CANNOT be undone. The invoice will be removed forever.`)) return;
    try { await invoicesApi.hardDelete(id); toast.success('Invoice permanently deleted'); setInvoices(inv => inv.filter(i => i._id !== id)); }
    catch (e: any) { toast.error(e.response?.data?.message || 'Failed to delete invoice'); }
  };

  const handleWhatsApp = (inv: Invoice) => {
    const docName = inv.invoiceNumber ? 'invoice ' + inv.invoiceNumber : ((inv as any).quotationNumber ? 'quotation ' + (inv as any).quotationNumber : 'document');
    const text = `Hello ${inv.customerSnapshot?.name || 'Customer'},

Your ${docName} for ₹${(inv.grandTotal || 0).toFixed(2)} is ready.

Thank you for your business!`;
    const phone = inv.customerSnapshot?.mobile ? inv.customerSnapshot.mobile.replace(/\D/g,'') : '';
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank');
  };

  const filteredInvoices = invoices;

  const handleEmail = (inv: Invoice) => {
    const subject = `Invoice ${inv.invoiceNumber} from our business`;
    const body = `Hello ${inv.customerSnapshot?.name || 'Customer'},\n\nYour invoice ${inv.invoiceNumber} for ₹${(inv.grandTotal || 0).toFixed(2)} is ready.`;
    window.open(`mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`);
  };

  return (
    <div className="flex flex-col min-h-screen">
      <Topbar title="Sales" />
      <main className="flex-1 p-6 space-y-6">
        {/* KPI Row */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'This Month', value: `₹${(summary.monthSales || 0).toFixed(2)}`, sub: `${summary.monthInvoiceCount || 0} invoices`, color: 'text-emerald-400', bg: 'bg-emerald-400/10' },
            { label: "Today's Sales", value: `₹${(summary.todaySales || 0).toFixed(2)}`, sub: 'Today', color: 'text-blue-400', bg: 'bg-blue-400/10' },
            { label: 'Amount Received', value: `₹${(summary.totalReceived || 0).toFixed(2)}`, sub: 'Total collected', color: 'text-violet-400', bg: 'bg-violet-400/10' },
            { label: 'Outstanding', value: `₹${(summary.outstanding || 0).toFixed(2)}`, sub: 'Pending balance', color: 'text-orange-400', bg: 'bg-orange-400/10' },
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
          <h2 className="text-xl font-bold text-slate-900">All Invoices</h2>
          <div className="flex items-center gap-3">
            <ExportDropdown 
              data={filteredInvoices}
              filename="Sales_Export"
              columns={[
                { header: 'Date', render: (inv) => new Date(inv.invoiceDate).toLocaleDateString('en-GB') },
                { header: 'Invoice No.', key: 'invoiceNumber' },
                { header: 'Customer', render: (inv) => inv.customerSnapshot?.name || '' },
                { header: 'Mobile', render: (inv) => inv.customerSnapshot?.mobile || '' },
                { header: 'Total Amount', render: (inv) => (inv.grandTotal || 0).toFixed(2) },
                { header: 'Balance', render: (inv) => (inv.balance || 0).toFixed(2) },
                { header: 'Status', render: (inv) => STATUS_CONFIG[inv.status]?.label || inv.status }
              ]}
            />
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input 
                type="text" 
                placeholder="Search Bill No, Name, Phone, Item..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="pl-9 pr-8 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary w-72 text-slate-900"
              />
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
            <Link href="/dashboard/sales/new" className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-white hover:bg-primary-hover font-semibold text-sm hover:opacity-90 transition shadow-lg shadow-white/10/30 whitespace-nowrap">
              <Plus className="w-4 h-4" /> New Invoice
            </Link>
          </div>
        </div>

        {/* Status Filters */}
        <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-hide">
          {['All', 'Unpaid', 'Partial', 'Paid', 'Overdue', 'Cancelled'].map(tab => (
            <button
              key={tab}
              onClick={() => { setActiveTab(tab); setCurrentPage(1); }}
              className={`px-4 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all duration-200 ${
                activeTab === tab 
                  ? 'bg-primary text-white shadow-md' 
                  : 'bg-[var(--bg-card)] text-[var(--text-muted)] border border-[var(--border)] hover:border-[var(--border-focus)]'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        {/* Table */}
        {loading ? (
          <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 text-slate-700 animate-spin" /></div>
        ) : filteredInvoices.length === 0 ? (
          <div className="glass rounded-2xl p-16 text-center">
            <FileText className="w-14 h-14 text-[#1A1A1A] mx-auto mb-4" />
            <p className="text-slate-900 font-semibold text-lg">No invoices yet</p>
            <p className="text-slate-600 text-sm mt-1 mb-6">Create your first GST invoice to get started</p>
            <Link href="/dashboard/sales/new" className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-white hover:bg-primary-hover text-sm font-semibold hover:opacity-90 transition">
              <Plus className="w-4 h-4" /> Create Invoice
            </Link>
          </div>
        ) : (
          <div className="glass rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200">
                    {['Invoice #', 'Date', 'Customer', 'Amount', 'Received', 'Balance', 'Mode', 'Status', 'Actions'].map(h => (
                      <th key={h} className="text-left px-5 py-3.5 text-slate-600 font-medium text-xs uppercase tracking-wider">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1A1A1A]">
                  {filteredInvoices.map((inv) => {
                    const sc = STATUS_CONFIG[inv.status] || STATUS_CONFIG['draft'];
                    const StatusIcon = sc.icon;
                    return (
                      <tr key={inv._id} className="hover:bg-[#F1F5F9] transition-colors group">
                        <td className="px-5 py-4 font-mono text-xs font-semibold">
                          <Link href={`/dashboard/sales/${inv._id}/edit`} className="text-indigo-600 hover:text-indigo-800 hover:underline">
                            {inv.invoiceNumber}
                          </Link>
                        </td>
                        <td className="px-5 py-4 text-slate-600">{new Date(inv.invoiceDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</td>
                        <td className="px-5 py-4 text-slate-900 font-medium">
                          {((inv as any).customerId || (inv.customerSnapshot?.name && !['Walk-in Customer', 'Cash', 'Cash Customer'].includes(inv.customerSnapshot.name))) ? (
                            <Link
                              href={(inv as any).customerId
                                ? `/dashboard/reports/customers/customer-360?customerId=${typeof (inv as any).customerId === 'object' ? (inv as any).customerId._id : (inv as any).customerId}`
                                : `/dashboard/reports/customers/customer-360?name=${encodeURIComponent(inv.customerSnapshot?.name || '')}`}
                              className="hover:text-indigo-600 hover:underline transition"
                              title="Open Customer 360° Report"
                            >
                              {inv.customerSnapshot?.name || 'Walk-in Customer'}
                            </Link>
                          ) : (inv.customerSnapshot?.name || 'Walk-in Customer')}
                        </td>
                        <td className="px-5 py-4 text-slate-900 font-semibold">₹{(inv.grandTotal || 0).toFixed(2)}</td>
                        <td className="px-5 py-4 text-green-400">₹{(inv.amountReceived || 0).toFixed(2)}</td>
                        <td className="px-5 py-4"><span className={(inv.balance || 0) > 0 ? 'text-red-400 font-medium' : 'text-slate-600'}>₹{(inv.balance || 0).toFixed(2)}</span></td>
                        <td className="px-5 py-4 text-slate-600">{inv.paymentMode}</td>
                        <td className="px-5 py-4">
                            <div className="flex flex-col items-center gap-1">
                              <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[10px] uppercase tracking-wider ${sc.color}`}>
                                <StatusIcon className="w-3 h-3" />
                                {sc.label}
                              </span>
                              {inv.balance > 0 && inv.status !== 'cancelled' && inv.status !== 'paid' && (
                                <span className="text-[10px] font-bold text-orange-700 bg-orange-100 px-1.5 py-0.5 rounded border border-orange-300 shadow-sm">
                                  {Math.max(0, Math.floor((new Date().getTime() - new Date(inv.invoiceDate).getTime()) / (1000 * 3600 * 24)))} days pending
                                </span>
                              )}
                            </div>
                        </td>
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                            <Link href={`/print/invoice/${inv._id}`} target="_blank" className="p-1.5 rounded-lg bg-[#E2E8F0] text-slate-600 hover:text-slate-900 hover:bg-[#D4D4D4] transition tooltip" title="Print Invoice">
                              <Printer className="w-4 h-4" />
                            </Link>
                            {inv.status !== 'cancelled' && (
                              <Link href={`/dashboard/sales/${inv._id}/edit`} className="p-1.5 rounded-lg bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-white hover:bg-primary transition tooltip" title="Edit Invoice">
                                <Edit3 className="w-4 h-4" />
                              </Link>
                            )}
                            <button onClick={() => handleWhatsApp(inv)} className="p-1.5 rounded-lg bg-[#E2E8F0] text-slate-600 hover:text-slate-900 hover:bg-[#22c55e] transition" title="Share via WhatsApp">
                              <MessageCircle className="w-4 h-4" />
                            </button>
                            <button onClick={() => handleEmail(inv)} className="p-1.5 rounded-lg bg-[#E2E8F0] text-slate-600 hover:text-slate-900 hover:bg-[#D4D4D4] transition" title="Share via Email">
                              <Mail className="w-4 h-4" />
                            </button>
                            <button onClick={() => window.open(`/print/invoice/${inv._id}?action=share`, `_blank`)} className="p-1.5 rounded-lg bg-[#E2E8F0] text-slate-600 hover:text-slate-900 hover:bg-[#60a5fa] transition" title="Share via SMS">
                              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
                            </button>
                            {inv.status !== 'cancelled' && (
                              <button onClick={() => handleCancel(inv._id, inv.invoiceNumber)} className="p-1.5 rounded-lg bg-[#E2E8F0] text-slate-600 hover:text-slate-900 hover:bg-red-500 transition" title="Cancel Invoice">
                                <XCircle className="w-4 h-4" />
                              </button>
                            )}
                            {inv.status === 'cancelled' && (
                              <button onClick={() => handleDelete(inv._id, inv.invoiceNumber)} className="p-1.5 rounded-lg bg-red-100 text-red-600 hover:text-white hover:bg-red-600 transition" title="Delete Permanently">
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {/* Pagination */}
            {debouncedSearch.trim() ? (
              <div className="px-5 py-3 border-t border-slate-200 text-xs text-slate-500">
                Showing all <span className="font-semibold text-slate-800">{filteredInvoices.length}</span> matching invoice{filteredInvoices.length === 1 ? '' : 's'} across all records
                {totalInvoices > filteredInvoices.length ? ` (of ${totalInvoices} total)` : ''}
              </div>
            ) : totalPages > 1 && (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-5 py-4 border-t border-slate-200">
                <p className="text-xs text-slate-500">
                  Showing <span className="font-semibold text-slate-700">{((currentPage - 1) * ITEMS_PER_PAGE) + 1}</span>–<span className="font-semibold text-slate-700">{Math.min(currentPage * ITEMS_PER_PAGE, totalInvoices)}</span> of <span className="font-semibold text-slate-700">{totalInvoices}</span> invoices
                </p>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setCurrentPage(1)}
                    disabled={currentPage === 1}
                    className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 disabled:cursor-not-allowed transition"
                    title="First page"
                  >
                    <ChevronsLeft className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                    className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 disabled:cursor-not-allowed transition"
                    title="Previous page"
                  >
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
                            currentPage === p
                              ? 'bg-primary text-white shadow-md'
                              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                          }`}
                        >
                          {p}
                        </button>
                      )
                    )}
                  <button
                    onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                    disabled={currentPage === totalPages}
                    className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 disabled:cursor-not-allowed transition"
                    title="Next page"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setCurrentPage(totalPages)}
                    disabled={currentPage === totalPages}
                    className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 disabled:cursor-not-allowed transition"
                    title="Last page"
                  >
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
