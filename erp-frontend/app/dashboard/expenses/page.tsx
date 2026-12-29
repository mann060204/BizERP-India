'use client';
import { useState, useEffect, useCallback, useRef, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Topbar from '../../../components/layout/Topbar';
import { expensesApi, businessApi, accountsApi, paymentModesApi } from '../../../lib/erp-api';
import { Plus, Search, Receipt, Trash2, Loader2, X, Edit, AlertTriangle } from 'lucide-react';
import toast from 'react-hot-toast';
import { isRequestAborted, useAbortableRequest } from '../../../hooks/useDebouncedSearch';
import { useOptimisticMutation } from '../../../hooks/useOptimisticMutation';
import { KpiCardsSkeleton, TableSkeleton } from '../../../components/ui/Skeleton';
import EmptyState from '../../../components/ui/EmptyState';

interface Expense { _id: string; category: string; amount: number; date: string; paymentMode: string; vendorName?: string; notes?: string; totalWithTax: number; bankAccountId?: string; }
interface PaymentModeDoc { _id: string; name: string; ledgerType: 'CASH' | 'BANK'; linkedAccountId: any; isActive: boolean; }

const DEFAULT_CATEGORIES = ['Rent', 'Salaries', 'Electricity', 'Internet', 'Marketing', 'Travel', 'Office Supplies', 'Maintenance', 'Legal & Professional', 'Miscellaneous'];


function ExpensesContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const autoOpenedRef = useRef(false);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(false);
  const [summary, setSummary] = useState<any>({ monthTotal: 0, byCategory: [] });
  const { nextSignal, isLatest } = useAbortableRequest();
  const { runOptimistic } = useOptimisticMutation();

  const [modes, setModes] = useState<PaymentModeDoc[]>([]);
  const [modeResolution, setModeResolution] = useState<{ resolved: boolean; account: any; ledgerType: string; warning: string | null } | null>(null);
  const [resolving, setResolving] = useState(false);

  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [categories, setCategories] = useState<string[]>(DEFAULT_CATEGORIES);
  const [bankAccounts, setBankAccounts] = useState<any[]>([]);
  const [form, setForm] = useState({ category: 'Miscellaneous', amount: 0, date: new Date().toISOString().split('T')[0], paymentMode: 'Cash', vendorName: '', notes: '', gstRate: 0, isInterState: false, bankAccountId: '' });

  useEffect(() => {
    accountsApi.list({ type: 'Bank' }).then((res: any) => setBankAccounts(res.accounts || [])).catch(() => {});
    paymentModesApi.list().then((res: any) => setModes(res.data?.modes || [])).catch(() => {});
  }, []);

  useEffect(() => {
    if (!showModal) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [showModal]);

  // Load categories from business profile on mount
  useEffect(() => {
    businessApi.getProfile().then(res => {
      const cats = res.data?.business?.expenseCategories;
      if (cats && cats.length > 0) {
        setCategories(cats);
        setForm(f => ({ ...f, category: cats[0] }));
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    const action = searchParams.get('action');
    const shouldAutoOpen =
      action === 'add-expense' ||
      action === 'add' ||
      searchParams.get('add') === '1' ||
      searchParams.get('new') === '1';

    if (shouldAutoOpen && !autoOpenedRef.current) {
      autoOpenedRef.current = true;
      setEditingId(null);
      setForm(f => ({
        ...f,
        category: categories[0] || 'Miscellaneous',
        amount: 0,
        date: new Date().toISOString().split('T')[0],
        paymentMode: 'Cash',
        vendorName: '',
        notes: '',
        gstRate: 0,
        isInterState: false,
        bankAccountId: '',
      }));
      setShowModal(true);
    }
  }, [searchParams, categories]);

  const closeModal = () => {
    setShowModal(false);
    if (searchParams.get('action') || searchParams.get('add') || searchParams.get('new')) {
      router.replace('/dashboard/expenses', { scroll: false });
    }
  };

  const fetchExpenses = useCallback(async () => {
    const { signal, requestId } = nextSignal();
    setLoading(true);
    setFetchError(false);
    try {
      const [expRes, sumRes] = await Promise.all([
        expensesApi.list({ category: search || undefined, limit: 100, signal }),
        expensesApi.summary({ signal })
      ]);
      if (!isLatest(requestId)) return;
      setExpenses(expRes.data.expenses);
      setSummary(sumRes.data);
    } catch (err) {
      if (isRequestAborted(err) || !isLatest(requestId)) return;
      setFetchError(true);
      toast.error('Failed to load expenses');
    } finally {
      if (isLatest(requestId)) setLoading(false);
    }
  }, [search, nextSignal, isLatest]);

  useEffect(() => { fetchExpenses(); }, [fetchExpenses]);

  // Resolve payment mode when mode selection changes in the form
  useEffect(() => {
    if (!showModal) return;
    setResolving(true);
    setModeResolution(null);
    paymentModesApi.resolve(form.paymentMode)
      .then((res: any) => setModeResolution(res.data))
      .catch(() => setModeResolution(null))
      .finally(() => setResolving(false));
  }, [form.paymentMode, showModal]);

  const paymentModeNames = modes.length > 0 ? modes.filter(m => m.isActive).map(m => m.name) : ['Cash', 'UPI', 'NEFT', 'RTGS', 'Cheque', 'Credit Card', 'Bank Transfer'];

  const isBankMode = modeResolution
    ? modeResolution.ledgerType === 'BANK'
    : ['UPI', 'NEFT', 'RTGS', 'Cheque', 'Bank Transfer', 'Card', 'Credit Card'].includes(form.paymentMode);
  const showBankSelect = isBankMode && bankAccounts.length > 0;
  const selectedBank = isBankMode && form.bankAccountId
    ? bankAccounts.find(b => b._id === form.bankAccountId) || null
    : null;
  const effectiveAccount = selectedBank || modeResolution?.account || null;
  const isEffectivelyResolved = modeResolution
    ? (modeResolution.ledgerType === 'CASH' || !!effectiveAccount)
    : !!selectedBank;

  const renderPostsToPreview = (className = '') => {
    if (resolving) {
      return (
        <div className={`px-2.5 py-2 rounded-lg bg-slate-50 border border-slate-200 flex items-center gap-1.5 text-[11px] text-slate-400 ${className}`}>
          <Loader2 className="w-3 h-3 animate-spin shrink-0" /> Resolving account...
        </div>
      );
    }
    if (!modeResolution && !selectedBank) return null;
    const isCashTarget = modeResolution?.ledgerType === 'CASH' && !selectedBank;
    return (
      <div className={`text-[11px] font-semibold px-2.5 py-2 rounded-lg flex items-center gap-1.5 ${
        isEffectivelyResolved
          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
          : 'bg-red-50 text-red-600 border border-red-200'
      } ${className}`}>
        {isEffectivelyResolved ? (
          <span className="leading-snug">
            ✅ Posts to: <strong>{isCashTarget ? 'Cash in Hand' : effectiveAccount?.name}</strong>
            {!isCashTarget && effectiveAccount?.bankName && <span className="text-slate-500"> — {effectiveAccount.bankName}</span>}
            {!isCashTarget && effectiveAccount?.accountNumber && <span className="text-slate-500"> ({effectiveAccount.accountNumber})</span>}
          </span>
        ) : (
          <><AlertTriangle className="w-3 h-3 shrink-0" /> <span className="leading-snug">{modeResolution?.warning || 'Select a bank account or configure a linked account'}</span></>
        )}
      </div>
    );
  };

  const openCreate = () => { setEditingId(null); setForm({ category: categories[0] || 'Miscellaneous', amount: 0, date: new Date().toISOString().split('T')[0], paymentMode: 'Cash', vendorName: '', notes: '', gstRate: 0, isInterState: false, bankAccountId: '' }); setShowModal(true); };

  const openEdit = (e: any) => {
    setEditingId(e._id);
    setForm({
      category: e.category || 'Miscellaneous',
      amount: e.amount || 0,
      date: e.date ? new Date(e.date).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
      paymentMode: e.paymentMode || 'Cash',
      vendorName: e.vendorName || '',
      notes: e.notes || '',
      gstRate: e.gstRate || 0,
      isInterState: e.isInterState || false,
      bankAccountId: e.bankAccountId || ''
    });
    setShowModal(true);
  };

  const handleSave = async () => {
    if (!form.amount || form.amount <= 0) { toast.error('Amount is required'); return; }
    // Block save if mode has no linked account and no bank account was explicitly selected
    if (modeResolution && !isEffectivelyResolved) {
      toast.error(modeResolution.warning || 'Configure a linked account for this payment mode first');
      return;
    }
    setSaving(true);
    const payload = {
      ...form,
      bankAccountId: isBankMode ? form.bankAccountId : '',
    };
    try {
      if (editingId) {
        await expensesApi.update(editingId, payload);
        toast.success('Expense updated');
      } else {
        await expensesApi.create(payload);
        toast.success('Expense recorded');
      }
      closeModal(); fetchExpenses();
    } catch (e: any) { toast.error(e.response?.data?.message || 'Failed to save'); }
    finally { setSaving(false); }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this expense record?')) return;
    await runOptimistic({
      key: `delete-exp-${id}`,
      getSnapshot: () => expenses,
      applyOptimistic: () => setExpenses(prev => prev.filter(e => e._id !== id)),
      rollback: prev => setExpenses(prev),
      request: () => expensesApi.delete(id),
      onSuccess: () => fetchExpenses(),
      successMessage: 'Expense deleted',
      errorMessage: 'Failed to delete expense',
    });
  };

  return (
    <div className="flex flex-col min-h-screen">
      <Topbar title="Expenses" />
      <main className="flex-1 p-3 sm:p-6 space-y-5 sm:space-y-6">
        {/* KPI Row */}
        {loading && expenses.length === 0 ? (
          <KpiCardsSkeleton count={3} />
        ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
          <div className="glass rounded-2xl p-6 lg:col-span-1 flex flex-col justify-center">
            <p className="text-slate-600 text-sm font-medium uppercase tracking-wider mb-2">Total Expenses (This Month)</p>
            <p className="text-3xl font-bold text-red-400">₹{(summary.monthTotal || 0).toFixed(2)}</p>
          </div>
          
          <div className="glass rounded-2xl p-5 lg:col-span-2 overflow-x-auto whitespace-nowrap space-x-4 flex items-center">
            {summary.byCategory && summary.byCategory.length > 0 ? (
              summary.byCategory.map((c: any) => (
                <div key={c._id} className="inline-block bg-white border border-slate-200 rounded-xl p-3 min-w-[140px]">
                  <p className="text-slate-600 text-xs font-medium truncate">{c._id}</p>
                  <p className="text-slate-900 font-bold mt-1">₹{(c.total || 0).toFixed(2)}</p>
                </div>
              ))
            ) : (
              <p className="text-slate-600 text-sm w-full text-center">No expenses recorded this month.</p>
            )}
          </div>
        </div>
        )}

        {/* Header & Filters */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="relative max-w-sm flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-600" />
            <select value={search} onChange={e => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-900 focus:outline-none focus:border-[#D4D4D4] transition text-sm appearance-none">
              <option value="">All Categories</option>
              {categories.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <button onClick={openCreate} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-white hover:bg-primary-hover font-semibold text-sm hover:opacity-90 transition shadow-lg shadow-white/10/30">
            <Plus className="w-4 h-4" /> Record Expense
          </button>
        </div>

        {/* Table */}
        {loading ? (
          <TableSkeleton rows={6} cols={6} withAvatar={false} />
        ) : fetchError ? (
          <EmptyState
            variant="error"
            title="Could not load expenses"
            actionLabel="Retry"
            onAction={fetchExpenses}
          />
        ) : expenses.length === 0 ? (
          search ? (
            <EmptyState
              variant="no-search"
              title="No expenses found in this category."
              actionLabel="Show All Categories"
              onAction={() => setSearch('')}
            />
          ) : (
            <EmptyState
              variant="no-data"
              icon={Receipt}
              title="No expenses recorded yet"
              description="Record your shop, salary, utility, and operational expenses to track cash outflows."
              actionLabel="Record Expense"
              onAction={openCreate}
            />
          )
        ) : (
          <div className="glass rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200">
                    {['Date', 'Category', 'Vendor / Notes', 'Mode', 'Amount', 'Actions'].map(h => (
                      <th key={h} className="text-left px-5 py-3.5 text-slate-600 font-medium text-xs uppercase tracking-wider">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1A1A1A]">
                  {expenses.map((e) => (
                    <tr key={e._id} className="hover:bg-[#F1F5F9] transition-colors group">
                      <td className="px-5 py-4 text-slate-600">{new Date(e.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</td>
                      <td className="px-5 py-4"><span className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-slate-900 text-xs">{e.category}</span></td>
                      <td className="px-5 py-4">
                        <p className="text-slate-900 font-medium">{e.vendorName || '—'}</p>
                        {e.notes && <p className="text-slate-600 text-xs mt-0.5 max-w-[200px] truncate">{e.notes}</p>}
                      </td>
                      <td className="px-5 py-4 text-slate-600">{e.paymentMode}</td>
                      <td className="px-5 py-4 font-bold text-red-400">₹{(e.totalWithTax || e.amount || 0).toFixed(2)}</td>
                      <td className="px-5 py-4 flex items-center gap-1">
                        <button onClick={() => openEdit(e)} className="p-1.5 rounded-lg hover:bg-primary/10 text-slate-600 hover:text-primary transition opacity-0 group-hover:opacity-100"><Edit className="w-4 h-4" /></button>
                        <button onClick={() => handleDelete(e._id)} className="p-1.5 rounded-lg hover:bg-red-900/20 text-slate-600 hover:text-red-400 transition opacity-0 group-hover:opacity-100"><Trash2 className="w-4 h-4" /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm overflow-hidden">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg max-h-[90vh] flex flex-col shadow-2xl">
            <div className="flex items-center justify-between p-6 border-b border-slate-200 shrink-0">
              <h3 className="text-slate-900 font-bold text-lg">{editingId ? 'Edit Expense' : 'Record Expense'}</h3>
              <button onClick={closeModal} className="text-slate-600 hover:text-slate-900 transition"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 space-y-4 overflow-y-auto flex-1 min-h-0">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Category *</label>
                  <select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg bg-[#F1F5F9] border border-slate-200 text-slate-900 focus:outline-none focus:border-[#D4D4D4] text-sm transition">
                    {categories.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Amount (₹) *</label>
                  <input type="number" value={form.amount} onChange={e => setForm({ ...form, amount: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2.5 rounded-lg bg-[#F1F5F9] border border-slate-200 text-slate-900 focus:outline-none focus:border-[#D4D4D4] text-sm transition" />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Date</label>
                  <input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg bg-[#F1F5F9] border border-slate-200 text-slate-900 focus:outline-none focus:border-[#D4D4D4] text-sm transition" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">Payment Mode</label>
                  <select value={form.paymentMode} onChange={e => {
                    const nextMode = e.target.value;
                    const matched = modes.find(m => m.name.toLowerCase() === nextMode.toLowerCase());
                    const isNextCash = matched ? matched.ledgerType === 'CASH' : nextMode.toLowerCase() === 'cash';
                    setForm({ ...form, paymentMode: nextMode, bankAccountId: isNextCash ? '' : form.bankAccountId });
                  }}
                    className="w-full px-3 py-2.5 rounded-lg bg-[#F1F5F9] border border-slate-200 text-slate-900 focus:outline-none focus:border-[#D4D4D4] text-sm transition">
                    {paymentModeNames.map(m => <option key={m} value={m}>{m}</option>)}
                  </select>
                  {!showBankSelect && renderPostsToPreview('mt-1.5')}
                </div>
              </div>
              {showBankSelect && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">Bank Account</label>
                    <select value={form.bankAccountId} onChange={e => setForm({ ...form, bankAccountId: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-lg bg-[#F1F5F9] border border-slate-200 text-slate-900 focus:outline-none focus:border-[#D4D4D4] text-sm transition">
                      <option value="">Select Bank Account...</option>
                      {bankAccounts.map(b => <option key={b._id} value={b._id}>{b.name} {b.accountNumber ? `(${b.accountNumber})` : ''}</option>)}
                    </select>
                  </div>
                  <div>
                    {renderPostsToPreview('min-h-[42px]')}
                  </div>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Vendor / Payee Name</label>
                <input value={form.vendorName} onChange={e => setForm({ ...form, vendorName: e.target.value })} placeholder="e.g. BSNL, Reliance, John Doe"
                  className="w-full px-3 py-2.5 rounded-lg bg-[#F1F5F9] border border-slate-200 text-slate-900 placeholder-[#475569] focus:outline-none focus:border-[#D4D4D4] text-sm transition" />
              </div>
              
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
                <p className="text-xs font-semibold text-slate-900 uppercase tracking-wider">Tax Details (Optional)</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">GST %</label>
                    <select value={form.gstRate} onChange={e => setForm({ ...form, gstRate: parseInt(e.target.value) })}
                      className="w-full px-3 py-2.5 rounded-lg bg-[#F1F5F9] border border-slate-200 text-slate-900 focus:outline-none focus:border-[#D4D4D4] text-sm transition">
                      {[0, 5, 12, 18, 28].map(r => <option key={r} value={r}>{r}% GST</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">Supply Type</label>
                    <div className="flex rounded-lg overflow-hidden border border-slate-200">
                      {[{ label: 'Intra (C+S)', v: false }, { label: 'Inter (I)', v: true }].map(({ label, v }) => (
                        <button key={label} type="button" onClick={() => setForm({ ...form, isInterState: v })} disabled={form.gstRate === 0}
                          className={`flex-1 py-2 text-xs font-medium transition ${form.isInterState === v ? 'bg-primary text-white hover:bg-primary-hover' : 'bg-[#F1F5F9] text-slate-600 hover:text-slate-900'} disabled:opacity-50`}>
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Notes</label>
                <textarea value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} rows={2}
                  className="w-full px-3 py-2 rounded-lg bg-[#F1F5F9] border border-slate-200 text-slate-900 focus:outline-none focus:border-[#D4D4D4] text-sm transition resize-none" />
              </div>
            </div>
            <div className="flex gap-3 p-6 border-t border-slate-200 shrink-0">
              <button onClick={closeModal} className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:text-slate-900 hover:border-[#D4D4D4] font-medium text-sm transition">Cancel</button>
              <button onClick={handleSave} disabled={saving} className="flex-1 py-2.5 rounded-xl bg-primary text-white hover:bg-primary-hover font-semibold text-sm hover:opacity-90 disabled:opacity-60 transition flex items-center justify-center gap-2">
                {saving && <Loader2 className="w-4 h-4 animate-spin" />} {editingId ? 'Update' : 'Record'} Expense
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ExpensesPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-slate-400" /></div>}>
      <ExpensesContent />
    </Suspense>
  );
}
