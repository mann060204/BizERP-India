'use client';
import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Topbar from '../../../components/layout/Topbar';
import { customersApi } from '../../../lib/erp-api';
import { Plus, Search, Users, Phone, Edit2, Trash2, Loader2, User as UserIcon, Info, X } from 'lucide-react';
import { formatAccountingBalance } from '@/lib/utils';
import toast from 'react-hot-toast';
import ExportDropdown from '../../../components/shared/ExportDropdown';
import { isRequestAborted, useAbortableRequest, useDebouncedValue } from '../../../hooks/useDebouncedSearch';
import { useOptimisticMutation } from '../../../hooks/useOptimisticMutation';
import { TableSkeleton } from '../../../components/ui/Skeleton';
import EmptyState from '../../../components/ui/EmptyState';

interface Customer { _id: string; name: string; mobile?: string; email?: string; gstin?: string; billingAddress?: any; openingBalance: number; currentBalance?: number; photo?: string; }

const INDIAN_STATES = [
  'Andhra Pradesh','Assam','Bihar','Chhattisgarh','Delhi','Goa','Gujarat','Haryana',
  'Himachal Pradesh','Jharkhand','Karnataka','Kerala','Madhya Pradesh','Maharashtra',
  'Manipur','Meghalaya','Mizoram','Nagaland','Odisha','Punjab','Rajasthan','Sikkim',
  'Tamil Nadu','Telangana','Tripura','Uttar Pradesh','Uttarakhand','West Bengal',
];

export default function CustomersPage() {
  const router = useRouter();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(false);
  const { debouncedValue: debouncedSearch, isDebouncing } = useDebouncedValue(search, 350);
  const { nextSignal, isLatest } = useAbortableRequest();
  const { runOptimistic } = useOptimisticMutation();

  const fetchCustomers = useCallback(async () => {
    const { signal, requestId } = nextSignal();
    setLoading(true);
    setFetchError(false);
    try {
      const { data } = await customersApi.list({ search: debouncedSearch, limit: 100, signal });
      if (!isLatest(requestId)) return;
      setCustomers(data.customers);
    } catch (err) {
      if (isRequestAborted(err) || !isLatest(requestId)) return;
      setFetchError(true);
      toast.error('Failed to load customers');
    } finally {
      if (isLatest(requestId)) setLoading(false);
    }
  }, [debouncedSearch, nextSignal, isLatest]);

  useEffect(() => { fetchCustomers(); }, [fetchCustomers]);

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Delete "${name}"? This action is irreversible.`)) return;
    await runOptimistic({
      key: `delete-cust-${id}`,
      getSnapshot: () => customers,
      applyOptimistic: () => setCustomers(prev => prev.filter(c => c._id !== id)),
      rollback: prev => setCustomers(prev),
      request: () => customersApi.delete(id),
      successMessage: 'Customer deleted',
      errorMessage: 'Failed to delete customer',
    });
  };

  return (
    <div className="flex flex-col min-h-screen">
      <Topbar title="Customers" />
      <main className="flex-1 p-3 sm:p-6 space-y-5 sm:space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-slate-900">Customer Directory</h2>
            <p className="text-slate-600 text-sm mt-0.5">{customers.length} customer{customers.length !== 1 ? 's' : ''} total</p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
            <ExportDropdown 
              data={customers}
              filename="Customers_Export"
              columns={[
                { header: 'Name', key: 'name' },
                { header: 'Mobile', key: 'mobile' },
                { header: 'Email', key: 'email' },
                { header: 'GSTIN', key: 'gstin' },
                { header: 'PAN No', key: 'panNo' },
                { header: 'Trade Name', key: 'tradeName' },
                { header: 'Credit Limit', key: 'creditLimit' },
                { header: 'Opening Balance', key: 'openingBalance' },
                { header: 'Street', render: (c) => c.billingAddress?.street || '' },
                { header: 'City', render: (c) => c.billingAddress?.city || '' },
                { header: 'State', render: (c) => c.billingAddress?.state || '' },
                { header: 'Pincode', render: (c) => c.billingAddress?.pincode || '' }
              ]}
            />
            <Link href="/dashboard/customers/new" className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-white hover:bg-primary-hover font-semibold text-sm hover:opacity-90 transition shadow-lg shadow-white/10/30">
              <Plus className="w-4 h-4" /> Add Customer
            </Link>
          </div>
        </div>

        {/* Search */}
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-600" />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by name, mobile, address, GSTIN..."
            className="w-full pl-9 pr-12 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-900 placeholder-[#475569] focus:outline-none focus:border-[#D4D4D4] transition text-sm" />
          {(isDebouncing || (loading && search)) && (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-primary absolute right-8 top-1/2 -translate-y-1/2" />
          )}
          {search && (
            <button type="button" onClick={() => setSearch('')} aria-label="Clear search" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Table */}
        {loading ? (
          <TableSkeleton rows={7} cols={6} withAvatar />
        ) : fetchError ? (
          <EmptyState
            variant="error"
            title="Could not load customers"
            actionLabel="Retry"
            onAction={fetchCustomers}
          />
        ) : customers.length === 0 ? (
          debouncedSearch.trim() ? (
            <EmptyState
              variant="no-search"
              actionLabel="Clear Search"
              onAction={() => setSearch('')}
            />
          ) : (
            <EmptyState
              variant="no-data"
              icon={Users}
              title="No customers yet"
              description="Add your first customer to manage billing, credit limits, and ledgers."
              actionLabel="Add Customer"
              actionHref="/dashboard/customers/new"
            />
          )
        ) : (
          <div className="glass rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200">
                    {['Name', 'Mobile', 'Email', 'GSTIN', 'City / State', 'Balance', 'Actions'].map(h => (
                      <th key={h} className="text-left px-5 py-3.5 text-slate-600 font-medium text-xs uppercase tracking-wider">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1A1A1A]">
                  {customers.map((c) => (
                    <tr key={c._id} className="hover:bg-[#F1F5F9] transition-colors group">
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          {c.photo ? (
                            <img src={c.photo} alt={c.name} width={32} height={32} className="w-8 h-8 rounded-lg object-cover border border-slate-200 shrink-0" />
                          ) : (
                            <div className="w-8 h-8 rounded-lg gradient-primary flex items-center justify-center text-slate-900 text-xs font-bold shrink-0">{c.name.charAt(0).toUpperCase()}</div>
                          )}
                          <Link
                            href={`/dashboard/reports/customers/customer-360?customerId=${c._id}`}
                            className="text-slate-900 font-medium hover:text-indigo-600 hover:underline transition"
                            title="Open Customer 360° Report"
                          >
                            {c.name}
                          </Link>
                        </div>
                      </td>
                      <td className="px-5 py-4 text-slate-600">
                        {c.mobile ? (
                          <Link
                            href={`/dashboard/reports/customers/customer-360?customerId=${c._id}`}
                            className="text-slate-700 hover:text-indigo-600 hover:underline transition"
                            title="Open Customer 360° Report"
                          >
                            {c.mobile}
                          </Link>
                        ) : '—'}
                      </td>
                      <td className="px-5 py-4 text-slate-600">{c.email || '—'}</td>
                      <td className="px-5 py-4 text-slate-600 font-mono text-xs">{c.gstin || '—'}</td>
                      <td className="px-5 py-4 text-slate-600">{[c.billingAddress?.city, c.billingAddress?.state].filter(Boolean).join(', ') || '—'}</td>
                      <td className="px-5 py-4">
                        <span className={`${formatAccountingBalance(c.currentBalance || 0, 'customer').colorClass} font-medium`}>
                          {formatAccountingBalance(c.currentBalance || 0, 'customer').text}
                        </span>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                          <button onClick={() => router.push(`/dashboard/customers/${c._id}?mode=view`)} className="p-1.5 rounded-lg hover:bg-blue-100 text-blue-600 hover:text-blue-700 transition" title="View Profile"><Info className="w-4 h-4" /></button>
                          <button onClick={() => router.push(`/dashboard/customers/${c._id}`)} className="p-1.5 rounded-lg hover:bg-[#E2E8F0] text-slate-600 hover:text-slate-900 transition" title="Edit Customer"><Edit2 className="w-4 h-4" /></button>
                          <button onClick={() => handleDelete(c._id, c.name)} className="p-1.5 rounded-lg hover:bg-red-900/20 text-slate-600 hover:text-red-400 transition" title="Delete Customer"><Trash2 className="w-4 h-4" /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
           </div>
         )}
      </main>
    </div>
  );
}
