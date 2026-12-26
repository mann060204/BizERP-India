'use client';
import { useEffect, useState, useCallback, useRef } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut, Loader2, CalendarDays, Bell, AlertTriangle, Clock } from 'lucide-react';
import { useAppSelector, useAppDispatch } from '../../hooks/useRedux';
import { logout } from '../../store/slices/authSlice';
import { businessApi, financialYearApi, purchasesApi, invoicesApi } from '../../lib/erp-api';
import { setCachedBusinessProfile } from '../../lib/report-export';
import TopbarReminderPill from './TopbarReminderPill';
import toast from 'react-hot-toast';
import FinancialYearDropdown from './FinancialYearDropdown';
import QuickPaymentModal from '../../app/dashboard/components/QuickPaymentModal';
import EmptyState from '../ui/EmptyState';

export default function Topbar({ title }: { title?: string }) {
  const { user } = useAppSelector((s) => s.auth);
  const dispatch = useAppDispatch();
  const pathname = usePathname();
  const router = useRouter();
  const [businessName, setBusinessName] = useState('My Business');
  const [currentTime, setCurrentTime] = useState<Date | null>(null);

  // Persistent payment due notifications (Customers & Suppliers — cannot be dismissed until paid)
  const [dueAlerts, setDueAlerts] = useState<any[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [payTarget, setPayTarget] = useState<any>(null);
  const [payMode, setPayMode] = useState<'IN' | 'OUT'>('OUT');
  const notifRef = useRef<HTMLDivElement>(null);

  const fetchDueAlerts = useCallback(() => {
    Promise.all([
      invoicesApi.dueAlerts().catch(() => ({ data: { dueAlerts: [] } })),
      purchasesApi.dueAlerts().catch(() => ({ data: { dueAlerts: [] } })),
    ]).then(([custRes, suppRes]) => {
      const custs = (custRes.data?.dueAlerts || []).map((c: any) => ({ ...c, _partyType: 'customer' }));
      const supps = (suppRes.data?.dueAlerts || []).map((s: any) => ({ ...s, _partyType: 'supplier' }));
      const combined = [...custs, ...supps].sort((a, b) => Math.abs(a.daysLeft) - Math.abs(b.daysLeft) || b.balance - a.balance);
      setDueAlerts(combined);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    fetchDueAlerts();
    const interval = setInterval(fetchDueAlerts, 60000);
    const onRefresh = () => fetchDueAlerts();
    window.addEventListener('erp:refresh-due-alerts', onRefresh);
    return () => {
      clearInterval(interval);
      window.removeEventListener('erp:refresh-due-alerts', onRefresh);
    };
  }, [fetchDueAlerts]);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNotifOpen(false);
    };
    document.addEventListener('mousedown', onClickOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClickOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  useEffect(() => {
    setCurrentTime(new Date());
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const timeStr = currentTime
    ? currentTime.toLocaleString('en-IN', {
        weekday: 'long', year: 'numeric', month: 'short',
        day: 'numeric', hour: '2-digit', minute: '2-digit',
        second: '2-digit', hour12: true
      })
    : 'Loading...';

  const [showLegacyModal, setShowLegacyModal] = useState(false);
  const [newFyName, setNewFyName] = useState('');
  const [renaming, setRenaming] = useState(false);

  useEffect(() => {
    businessApi.getProfile().then(res => {
      if (res.data.business) setCachedBusinessProfile(res.data.business);
      if (res.data.business?.name) setBusinessName(res.data.business.name);
      else if (res.data.business?.businessName) setBusinessName(res.data.business.businessName);

      if (res.data.business?.financialYearLabel === 'FY Legacy') {
        setShowLegacyModal(true);
      }
    }).catch(() => {});
  }, []);

  const handleRenameLegacy = async () => {
    if (!newFyName.trim()) {
      toast.error('Financial Year name is required');
      return;
    }
    setRenaming(true);
    try {
      await (financialYearApi as any).renameYear(newFyName);
      toast.success('Financial Year updated successfully!');
      setTimeout(() => window.location.reload(), 1000);
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Failed to update financial year');
      setRenaming(false);
    }
  };

  return (
    <>
    <header className="topbar-root h-14 flex items-center justify-between px-3 sm:px-5 gap-2 sticky top-0 z-40">
      {/* Left */}
      <div className="flex items-center gap-2 sm:gap-4 min-w-0">
        <h1 className="text-slate-900 font-bold text-sm sm:text-base ml-10 lg:ml-0 tracking-tight truncate">{title || 'Dashboard'}</h1>
        <div className="hidden sm:flex flex-col items-start shrink-0">
          <span className="topbar-clock px-3 py-1 text-[11px] font-bold rounded-lg min-w-[220px] text-center leading-5">
            {timeStr}
          </span>
        </div>
      </div>

      {/* Center Active Reminder */}
      <TopbarReminderPill />

      {/* Right */}
      <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
        {/* Persistent Customer & Purchase Due Notifications Bell */}
        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => setNotifOpen(o => !o)}
            aria-label={`Payment due notifications (${dueAlerts.length})`}
            aria-expanded={notifOpen}
            className={`relative p-2 rounded-xl border transition ${
              dueAlerts.length > 0
                ? 'bg-red-50 border-red-200 text-red-600 hover:bg-red-100'
                : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100'
            }`}
            title={dueAlerts.length > 0 ? `${dueAlerts.length} payment(s) due` : 'No payments due today'}
          >
            <Bell className="w-4 h-4" />
            {dueAlerts.length > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center shadow">
                {dueAlerts.length}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="fixed sm:absolute left-3 right-3 sm:left-auto sm:right-0 top-16 sm:top-auto sm:mt-2 w-auto sm:w-96 bg-white border border-slate-200 rounded-2xl shadow-2xl z-50 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-slate-900">Customer &amp; Supplier Due Alerts</p>
                  <p className="text-[10px] text-slate-500">Persistent until paid in full</p>
                </div>
                {dueAlerts.length > 0 && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-700">
                    {dueAlerts.length} Due
                  </span>
                )}
              </div>

              <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                {dueAlerts.length === 0 ? (
                  <div className="p-3">
                    <EmptyState
                      variant="no-notifications"
                      compact
                      description="No customer or supplier payments due today or overdue."
                    />
                  </div>
                ) : dueAlerts.map((b: any) => {
                  const isCust = b._partyType === 'customer';
                  const partyName = isCust ? b.customerName : b.supplierName;
                  const partyId = isCust ? b.customerId : b.supplierId;
                  const partyHref = isCust
                    ? (partyId ? `/dashboard/reports/customers/customer-360?customerId=${partyId}` : `/dashboard/reports/customers/customer-360?name=${encodeURIComponent(partyName || '')}`)
                    : (partyId ? `/dashboard/reports/suppliers/supplier-360?supplierId=${partyId}` : `/dashboard/reports/suppliers/supplier-360?name=${encodeURIComponent(partyName || '')}`);
                  const billHref = isCust ? `/dashboard/sales/${b._id}/edit` : `/dashboard/purchases/${b._id}/edit`;
                  const billNo = isCust ? b.invoiceNumber : b.billNumber;
                  return (
                  <div key={`${b._partyType}-${b._id}`} className="p-3.5 hover:bg-slate-50 transition flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {b.daysLeft < 0
                          ? <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                          : <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />}
                        <span className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded ${isCust ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                          {isCust ? 'Customer' : 'Supplier'}
                        </span>
                        <Link href={partyHref} onClick={() => setNotifOpen(false)} className="text-xs font-bold text-slate-900 hover:text-indigo-600 hover:underline truncate">
                          {partyName}
                        </Link>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {isCust ? 'Inv' : 'Bill'}{' '}
                        <Link
                          href={billHref}
                          onClick={() => setNotifOpen(false)}
                          className="font-mono font-semibold text-indigo-600 hover:text-indigo-800 hover:underline"
                        >
                          {billNo}
                        </Link>{' '}
                        • Due {new Date(b.dueDate).toLocaleDateString('en-IN')}
                      </p>
                      <div className="flex items-center gap-2 mt-1.5">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          b.daysLeft < 0
                            ? 'bg-red-100 text-red-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}>
                          {b.dueLabel}
                        </span>
                        <span className="text-xs font-bold text-slate-900">
                          ₹{Number(b.balance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        if (isCust && b.customer) {
                          setPayMode('IN');
                          setPayTarget(b);
                        } else if (!isCust && b.supplier) {
                          setPayMode('OUT');
                          setPayTarget(b);
                        } else {
                          router.push(billHref);
                        }
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-white text-[11px] font-bold shrink-0 transition ${isCust ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'}`}
                    >
                      {isCust ? 'Receive' : 'Pay Now'}
                    </button>
                  </div>
                );})}
              </div>
            </div>
          )}
        </div>

        <FinancialYearDropdown />

        <div className="flex items-center gap-2 pl-3 border-l" style={{ borderColor: 'var(--border)' }}>
          <div className="hidden md:flex flex-col items-end">
            <p className="text-[13px] font-bold text-slate-900 truncate max-w-[160px]">{businessName}</p>
            <p className="text-[11px] capitalize" style={{ color: 'var(--text-muted)' }}>{user?.role || 'Admin'}</p>
          </div>
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center text-white font-bold text-sm shadow-md"
            style={{ background: 'var(--primary)' }}
          >
            {businessName.charAt(0).toUpperCase()}
          </div>
          <button
            onClick={() => {
              dispatch(logout());
              window.location.href = '/login';
            }}
            className="p-2 rounded-xl transition-all hover:scale-110"
            style={{ color: 'var(--text-muted)' }}
            title="Logout"
            onMouseEnter={e => (e.currentTarget.style.color = '#f43f5e')}
            onMouseLeave={e => (e.currentTarget.style.color = 'var(--text-muted)')}
          >
            <LogOut style={{ width: '16px', height: '16px' }} />
          </button>
        </div>
      </div>
    </header>

      {/* Legacy FY Modal */}
      {showLegacyModal && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden flex flex-col transform transition-all">
            <div className="p-6 border-b border-slate-100 bg-gradient-to-br from-indigo-50 to-blue-50/50">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-2xl bg-indigo-100 text-indigo-600 flex items-center justify-center shadow-sm">
                  <CalendarDays className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-lg">Update Financial Year</h3>
                  <p className="text-xs text-slate-500 mt-0.5">Please name your current active data</p>
                </div>
              </div>
            </div>
            
            <div className="p-6 space-y-4">
              <p className="text-sm text-slate-600 leading-relaxed">
                We noticed your data is under a legacy label. To enable robust financial year roll-overs and backups, please provide a name for your current financial year (e.g., <strong>FY 2024-25</strong>).
              </p>
              
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">Financial Year Name</label>
                <input 
                  autoFocus
                  placeholder="e.g. FY 2024-25"
                  value={newFyName}
                  onChange={e => setNewFyName(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 text-sm transition"
                  onKeyDown={e => { if (e.key === 'Enter') handleRenameLegacy(); }}
                />
              </div>
            </div>

            <div className="p-5 border-t border-slate-100 bg-slate-50 flex justify-end">
              <button 
                onClick={handleRenameLegacy} 
                disabled={renaming || !newFyName.trim()}
                className="w-full px-5 py-3 rounded-xl bg-indigo-600 text-white font-semibold text-sm hover:bg-indigo-700 transition flex items-center justify-center gap-2 shadow-lg shadow-indigo-200 disabled:opacity-60"
              >
                {renaming ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Update Name & Continue'}
              </button>
            </div>
          </div>
        </div>
      )}
      {payTarget && (
        <QuickPaymentModal
          mode={payMode}
          initialEntity={payTarget.customer || payTarget.supplier}
          initialBill={payTarget}
          onSuccess={fetchDueAlerts}
          onClose={() => setPayTarget(null)}
        />
      )}
    </>
  );
}
