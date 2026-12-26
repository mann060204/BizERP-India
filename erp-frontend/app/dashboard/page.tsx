// @ts-nocheck
'use client';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { formatAccountingBalance } from '@/lib/utils';
import Topbar from '../../components/layout/Topbar';
import ProductQuickSearch from '../../components/shared/ProductQuickSearch';
import { useAppSelector } from '../../hooks/useRedux';
import QuickPaymentModal from './components/QuickPaymentModal';
import { Skeleton } from '../../components/ui/Skeleton';
import EmptyState from '../../components/ui/EmptyState';
import { invoicesApi, purchasesApi, inventoryApi, dashboardApi, businessApi, expensesApi } from '../../lib/erp-api';
import {
  TrendingUp, TrendingDown, CreditCard, Wallet, AlertTriangle,
  ArrowUpRight, ShoppingCart, Loader2, FilePlus, PackagePlus,
  UserPlus, SlidersHorizontal, BarChart2, Package, Users,
  AlertCircle, Receipt, FileText, Wrench, ChevronRight, ChevronDown, ChevronUp, IndianRupee, Eye, EyeOff, X,
  RefreshCw, Activity, Bell, Clock, Calculator
} from 'lucide-react';
import { banksApi, accountsApi, reportsApi } from '../../lib/erp-api';
import { useEstimationDrawer } from '../../components/estimation/EstimationContext';
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip,
  CartesianGrid, BarChart, Bar, PieChart, Pie, Cell, LineChart, Line, Legend
} from 'recharts';

const QUICK_ACTIONS = [
  { label: 'New Invoice',      href: '/dashboard/sales/new',      icon: FilePlus,       color: 'text-amber-700',   bg: 'bg-amber-50',   desc: 'Create GST invoice' },
  { label: 'Add Purchase',     href: '/dashboard/purchases/new',  icon: PackagePlus,    color: 'text-sky-700',     bg: 'bg-sky-50',     desc: 'Record a purchase bill' },
  { label: 'Add Customer',     href: '/dashboard/customers/new',  icon: UserPlus,       color: 'text-emerald-700', bg: 'bg-emerald-50', desc: 'Add new customer' },
  { label: 'Add Product',      href: '/dashboard/masters/items?action=add-product', icon: Package, color: 'text-purple-700', bg: 'bg-purple-50', desc: 'Add new product or service' },
  { label: 'Stock Adjust',     href: '/dashboard/inventory',      icon: SlidersHorizontal, color: 'text-orange-700', bg: 'bg-orange-50', desc: 'Manage inventory' },
  { label: 'New Expense',      href: '/dashboard/expenses?action=add-expense', icon: Receipt, color: 'text-rose-700', bg: 'bg-rose-50', desc: 'Record an expense' },
  { label: 'Estimation Book',  href: '#estimation-book', action: 'ESTIMATION_BOOK', icon: Calculator, color: 'text-indigo-700', bg: 'bg-indigo-50', desc: 'Curtain, blinds & mattress' },
];

const DONUT_COLORS = ['var(--primary)', 'var(--accent)'];
const TOP_COLORS   = ['var(--primary)', 'var(--accent)', 'var(--warning)', 'var(--text)', 'var(--bg-elevated)'];
const BOT_COLORS   = ['var(--danger)', 'var(--primary)', 'var(--accent)', 'var(--success)', 'var(--text-muted)'];

const fmt = (n: number) => {
  if (!n) return '₹0';
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(1)}k`;
  return `${sign}₹${abs.toFixed(0)}`;
};

const fmtFull = (n: number) => {
  const val = Number(n || 0);
  const hasPaise = Math.abs(val - Math.round(val)) >= 0.01;
  return `₹${val.toLocaleString('en-IN', {
    minimumFractionDigits: hasPaise ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
};

const fmtIstDate = (d: any) => {
  if (!d) return '—';
  const parsed = new Date(d);
  if (isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' });
};

// ── Compact Date Filter ─────────────────────────────────────────────────────
function MiniFilter({ onChange, defaultPeriod = 'month' }: { onChange: (p: any) => void; defaultPeriod?: string }) {
  const [active, setActive] = useState(defaultPeriod);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [showCustom, setShowCustom] = useState(false);

  const pick = (p: string) => {
    setActive(p);
    if (p === 'custom') { setShowCustom(true); return; }
    setShowCustom(false);
    onChange({ period: p });
  };

  const apply = () => { if (from && to) { setActive('custom'); onChange({ from, to }); setShowCustom(false); } };

  const btn = (p: string, label: string) => (
    <button key={p} onClick={() => pick(p)}
      className={`px-2 py-0.5 rounded text-[10px] font-semibold transition ${active === p ? 'text-white' : 'text-slate-500 hover:text-slate-700 hover:bg-slate-100'}`}
      style={active === p ? { background: 'var(--primary)' } : undefined}>
      {label}
    </button>
  );

  return (
    <div className="relative">
      <div className="flex items-center gap-0.5">
        {btn('week', 'W')}
        {btn('month', 'M')}
        {btn('year', 'Y')}
        {btn('custom', '⋯')}
      </div>
      {showCustom && (
        <div className="absolute right-0 top-7 z-50 bg-white shadow-xl rounded-xl p-3 flex flex-col gap-2 w-52" style={{ border: '1px solid var(--border)' }}>
          <input type="date" value={from} onChange={e => setFrom(e.target.value)} className="w-full px-2 py-1.5 rounded-lg text-xs" style={{ border: '1px solid var(--border)' }} />
          <input type="date" value={to} onChange={e => setTo(e.target.value)} className="w-full px-2 py-1.5 rounded-lg text-xs" style={{ border: '1px solid var(--border)' }} />
          <button onClick={apply} className="w-full py-1.5 rounded-lg text-white text-xs font-semibold" style={{ background: 'var(--primary)' }}>Apply</button>
        </div>
      )}
    </div>
  );
}

// ── Small Chart Card ────────────────────────────────────────────────────────
function ChartCard({ title, icon, filter, loading, children, span = 1 }: any) {
  return (
    <div className={`rounded-2xl p-4 flex flex-col gap-3 transition ${span === 2 ? 'col-span-2' : ''}`}
      style={{ background: 'var(--bg-card)', border: '0.5px solid var(--border)', borderRadius: '14px' }}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <span className="text-lg">{icon}</span>
          <h3 className="text-sm font-medium" style={{ color: 'var(--text)' }}>{title}</h3>
        </div>
        {filter}
      </div>
      {loading
        ? <Skeleton className="h-64 w-full rounded-xl" />
        : children}
    </div>
  );
}

const CustomTip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="p-2.5 rounded-xl shadow-lg text-xs" style={{ background: 'var(--bg-card)', border: '0.5px solid var(--border)' }}>
      <p className="font-medium mb-1" style={{ color: 'var(--text-muted)' }}>{label}</p>
      {payload.map((e: any, i: number) => (
        <p key={i} style={{ color: e.color }} className="font-medium">
          {e.name}: {['Sales', 'Purchases', 'Expenses', 'Revenue'].includes(e.name) || e.name?.includes('Revenue') ? fmtFull(e.value) : (typeof e.value === 'number' ? e.value.toLocaleString('en-IN') : e.value)}
        </p>
      ))}
    </div>
  );
};

// ── Main Page ───────────────────────────────────────────────────────────────
export default function DashboardPage() {
  const router = useRouter();
  const { user } = useAppSelector((s) => s.auth);
  const { openDrawer: openEstimationBook } = useEstimationDrawer();
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Morning' : hour < 17 ? 'Afternoon' : 'Evening';
  const [businessName, setBusinessName] = useState('My Business');
  const [chartHeight, setChartHeight] = useState('h-64');
  const [privacyMode, setPrivacyMode] = useState(false);

  const [banks, setBanks] = useState<any[]>([]);
  const [cashAccounts, setCashAccounts] = useState<any[]>([]);
  const [cashInHand, setCashInHand] = useState(0);
  const [cashAccount, setCashAccount] = useState<any>(null);

  const dragItem = useRef<number | null>(null);
  const dragOverItem = useRef<number | null>(null);
  const [actions, setActions] = useState(QUICK_ACTIONS);
  const [paymentModalMode, setPaymentModalMode] = useState<'IN' | 'OUT' | null>(null);
  const [payBillTarget, setPayBillTarget] = useState<any>(null);

  const dragKpiItem = useRef<number | null>(null);
  const dragOverKpiItem = useRef<number | null>(null);
  const defaultKpiOrder = [
    'Sales', 'Purchases', 'Expenses', 
    'Received', 'Outstanding', 'Paid Out', 'Low Stock'
  ];
  const [kpiOrder, setKpiOrder] = useState<string[]>(defaultKpiOrder);
  const [selectedKpi, setSelectedKpi] = useState<any>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('erp_kpi_order');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length === defaultKpiOrder.length) {
          setKpiOrder(parsed);
        }
      }
    } catch {}
  }, []);

  const handleKpiSort = () => {
    let _order = [...kpiOrder];
    if (dragKpiItem.current !== null && dragOverKpiItem.current !== null && dragKpiItem.current !== dragOverKpiItem.current) {
      const draggedItem = _order.splice(dragKpiItem.current, 1)[0];
      _order.splice(dragOverKpiItem.current, 0, draggedItem);
      setKpiOrder(_order);
      try { localStorage.setItem('erp_kpi_order', JSON.stringify(_order)); } catch {}
    }
    dragKpiItem.current = null;
    dragOverKpiItem.current = null;
  };

  const handleSort = () => {
    let _actions = [...actions];
    if (dragItem.current !== null && dragOverItem.current !== null && dragItem.current !== dragOverItem.current) {
      const draggedItemContent = _actions.splice(dragItem.current, 1)[0];
      _actions.splice(dragOverItem.current, 0, draggedItemContent);
      setActions(_actions);
    }
    dragItem.current = null;
    dragOverItem.current = null;
  };

  const [kpiLoading, setKpiLoading] = useState(true);
  const [stats, setStats] = useState({ sales: 0, received: 0, salesOutstanding: 0, purchases: 0, paid: 0, lowStock: 0, expenses: 0, todaySales: 0 });
  const [kpiPeriod, setKpiPeriod] = useState('month');

  const [trendData, setTrendData] = useState<any[]>([]);
  const [trendLoading, setTrendLoading] = useState(true);
  const [inventoryData, setInventoryData] = useState<{ high: any[]; low: any[] }>({ high: [], low: [] });
  const [inventoryLoading, setInventoryLoading] = useState(true);
  const [topProfit, setTopProfit] = useState<any[]>([]);
  const [topProfitLoading, setTopProfitLoading] = useState(true);
  const [bottomProfit, setBottomProfit] = useState<any[]>([]);
  const [bottomProfitLoading, setBottomProfitLoading] = useState(true);
  const [stockMovement, setStockMovement] = useState<any>({ summary: [], deadItems: [] });
  const [stockLoading, setStockLoading] = useState(true);
  const [topCustomers, setTopCustomers] = useState<any[]>([]);
  const [topCustLoading, setTopCustLoading] = useState(true);
  const [pendingCustomers, setPendingCustomers] = useState<any[]>([]);
  const [pendingSuppliers, setPendingSuppliers] = useState<any[]>([]);
  const [pendingLoading, setPendingLoading] = useState(true);
  const [dueAlerts, setDueAlerts] = useState<any[]>([]);
  const [allPendingBills, setAllPendingBills] = useState<any[]>([]);
  const [dueSummary, setDueSummary] = useState<any>(null);
  const [customerDueAlerts, setCustomerDueAlerts] = useState<any[]>([]);
  const [allPendingInvoices, setAllPendingInvoices] = useState<any[]>([]);
  const [customerDueSummary, setCustomerDueSummary] = useState<any>(null);
  const [dueBannerTab, setDueBannerTab] = useState<'today' | 'overdue'>('today');
  const [dueLoading, setDueLoading] = useState(true);
  const [minCustomerDue, setMinCustomerDue] = useState(false);
  const [minPurchaseDue, setMinPurchaseDue] = useState(false);

  const loadPendingAndDue = useCallback(() => {
    setPendingLoading(true);
    setDueLoading(true);
    Promise.all([
      dashboardApi.customerPending().catch(() => ({ data: [] })),
      dashboardApi.supplierPending().catch(() => ({ data: [] })),
      purchasesApi.dueAlerts().catch(() => ({ data: { dueAlerts: [], allPendingBills: [], summary: null } })),
      invoicesApi.dueAlerts().catch(() => ({ data: { dueAlerts: [], allPendingBills: [], summary: null } })),
    ]).then(([cust, supp, dueRes, custDueRes]) => {
      setPendingCustomers(cust.data || []);
      setPendingSuppliers(supp.data || []);
      setDueAlerts(dueRes.data?.dueAlerts || []);
      setAllPendingBills(dueRes.data?.allPendingBills || []);
      setDueSummary(dueRes.data?.summary || null);
      setCustomerDueAlerts(custDueRes.data?.dueAlerts || []);
      setAllPendingInvoices(custDueRes.data?.allPendingBills || []);
      setCustomerDueSummary(custDueRes.data?.summary || null);
    }).finally(() => {
      setPendingLoading(false);
      setDueLoading(false);
    });
  }, []);

  const loadKpiStats = useCallback(() => {
    setKpiLoading(true);
    Promise.all([
      invoicesApi.summary({ period: kpiPeriod }).catch(() => ({ data: {} })),
      purchasesApi.summary({ period: kpiPeriod }).catch(() => ({ data: {} })),
      inventoryApi.list({ lowStock: 'true', limit: 1 }).catch(() => ({ data: {} })),
      expensesApi.summary({ period: kpiPeriod }).catch(() => ({ data: {} })),
    ]).then(([inv, pur, inven, exp]) => {
      setStats({
        sales: inv.data.monthSales || 0,
        todaySales: inv.data.todaySales || 0,
        received: inv.data.totalReceived || 0,
        salesOutstanding: inv.data.outstanding || inv.data.totalOutstanding || 0,
        purchases: pur.data.monthPurchases || 0,
        paid: pur.data.totalPaid || 0,
        lowStock: inven.data.lowStockCount || 0,
        expenses: exp.data.monthTotal || 0,
      });
    }).finally(() => setKpiLoading(false));
  }, [kpiPeriod]);

  const refreshDashboardDues = useCallback(() => {
    loadPendingAndDue();
    loadKpiStats();
  }, [loadPendingAndDue, loadKpiStats]);

  useEffect(() => {
    const onRefresh = () => refreshDashboardDues();
    window.addEventListener('erp:refresh-due-alerts', onRefresh);
    return () => window.removeEventListener('erp:refresh-due-alerts', onRefresh);
  }, [refreshDashboardDues]);

  // Today's Activity — auto-refresh state
  const [todayActivity, setTodayActivity] = useState<any>(null);
  const [activityLoading, setActivityLoading] = useState(true);
  const [activityPeriod, setActivityPeriod] = useState('today');
  const [activityLastRefresh, setActivityLastRefresh] = useState<Date>(new Date());

  const fetchActivity = useCallback((period: string) => {
    setActivityLoading(true);
    dashboardApi.todayActivity({ period }).then(res => {
      setTodayActivity(res.data || null);
      setActivityLastRefresh(new Date());
    }).catch(() => setTodayActivity(null)).finally(() => setActivityLoading(false));
  }, []);

  // Auto-refresh every 60 seconds
  useEffect(() => {
    fetchActivity(activityPeriod);
    const interval = setInterval(() => fetchActivity(activityPeriod), 60000);
    return () => clearInterval(interval);
  }, [activityPeriod, fetchActivity]);

  useEffect(() => {
    

    let baseCash = 0;
    businessApi.getProfile().then(res => {
      if (res.data.business?.name) setBusinessName(res.data.business.name);
      else if (res.data.business?.businessName) setBusinessName(res.data.business.businessName);
      if (res.data.business?.cashInHand) baseCash = res.data.business.cashInHand;
      setCashInHand(baseCash);
    }).catch(() => {
      setCashInHand(baseCash);
    });

    accountsApi.list().then(res => {
      const allAccounts = res.data?.accounts || [];
      const cashAccs = allAccounts.filter((a: any) => a.type === 'Cash');
      setCashAccounts(cashAccs);
      setBanks(allAccounts.filter((a: any) => a.type === 'Bank'));

      if (cashAccs.length > 0) {
        setCashAccount(cashAccs[0]);
        const sum = cashAccs.reduce((acc, curr) => acc + (curr.currentBalance || 0), 0);
        setCashInHand(sum);
      } else {
        const legacyCash = allAccounts.find((a: any) => a.name === 'Cash');
        if (legacyCash) setCashAccount(legacyCash);
      }
    }).catch(console.error);

    loadPendingAndDue();
  }, [loadPendingAndDue]);

  useEffect(() => {
    loadKpiStats();
  }, [loadKpiStats]);

  const fetchAll = useCallback((params: any) => {
    setTrendLoading(true); setInventoryLoading(true); setTopProfitLoading(true);
    setBottomProfitLoading(true); setStockLoading(true); setTopCustLoading(true);

    dashboardApi.businessTrend(params).then(d => setTrendData(d.data || [])).catch(() => setTrendData([])).finally(() => setTrendLoading(false));
    dashboardApi.inventoryVolume().then(d => setInventoryData(d.data || { high: [], low: [] })).catch(() => {}).finally(() => setInventoryLoading(false));
    dashboardApi.topItemsProfit(params).then(d => setTopProfit(d.data || [])).catch(() => setTopProfit([])).finally(() => setTopProfitLoading(false));
    dashboardApi.bottomItemsProfit(params).then(d => setBottomProfit(d.data || [])).catch(() => setBottomProfit([])).finally(() => setBottomProfitLoading(false));
    dashboardApi.stockMovement(params).then(d => setStockMovement(d.data || { summary: [], deadItems: [] })).catch(() => {}).finally(() => setStockLoading(false));
    dashboardApi.topCustomers(params).then(d => setTopCustomers(d.data || [])).catch(() => setTopCustomers([])).finally(() => setTopCustLoading(false));
  }, []);

  useEffect(() => { fetchAll({ period: 'month' }); }, []);

  const renderAmount = (amount: any, formatter = fmtFull) => {
    if (privacyMode) return '****';
    return typeof amount === 'number' ? formatter(amount) : amount;
  };

  const ALL_KPI_CARDS = [
    { label: 'Sales', type: 'sales', value: renderAmount(stats.sales), icon: TrendingUp, color: 'text-emerald-700', bg: 'bg-emerald-50' },
    { label: 'Purchases', type: 'purchases', value: renderAmount(stats.purchases), icon: ShoppingCart, color: 'text-sky-700', bg: 'bg-sky-50' },
    { label: 'Expenses', type: 'expenses', value: renderAmount(stats.expenses), icon: Receipt, color: 'text-amber-700', bg: 'bg-amber-50' },
    { label: 'Received', type: 'received', value: renderAmount(stats.received), icon: Wallet, color: 'text-emerald-700', bg: 'bg-emerald-50' },
    { label: 'Outstanding', type: 'outstanding', value: renderAmount(stats.salesOutstanding), icon: CreditCard, color: 'text-orange-700', bg: 'bg-orange-50' },
    { label: 'Paid Out', type: 'paid', value: renderAmount(stats.paid), icon: TrendingDown, color: 'text-red-700', bg: 'bg-red-50' },
    { label: 'Low Stock', type: 'lowStock', value: `${stats.lowStock}`, icon: AlertTriangle, color: 'text-amber-700', bg: 'bg-amber-50' },
  ];

  const orderedCards = kpiOrder.map(label => ALL_KPI_CARDS.find(c => c.label === label)).filter(Boolean);

  return (
    <div className="flex flex-col min-h-screen" style={{ background: 'var(--bg)' }}>
      <Topbar title="Dashboard" />

      <main className="flex-1 p-5 overflow-auto">
        {/* Greeting & KPI Period */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-medium tracking-tight" style={{ color: 'var(--text)' }}>Welcome back, {businessName || 'Admin'} 👋</h1>
            <p className="font-normal tracking-wide mt-1" style={{ color: 'var(--text-muted)' }}>Here is what's happening with your business.</p>
          </div>
          <div className="flex items-center w-full md:w-auto md:flex-1 md:px-8 max-w-2xl">
            <ProductQuickSearch />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium uppercase tracking-wider" style={{ color: 'var(--text-subtle)' }}>Metrics:</span>
            <select value={kpiPeriod} onChange={e => setKpiPeriod(e.target.value)} className="shadow-sm text-sm font-medium rounded-lg py-1.5 px-3 cursor-pointer outline-none" style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', color: 'var(--text)' }}>
              <option value="today">Today</option>
              <option value="week">This Week</option>
              <option value="month">This Month</option>
              <option value="year">This Year</option>
            </select>
          </div>
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg shadow-sm" style={{ background: 'var(--bg-card)', border: '1px solid var(--border)' }}>
            <span className="text-xs font-medium uppercase tracking-wider" style={{ color: 'var(--text-subtle)' }}>Chart Size:</span>
            <select 
              value={chartHeight}
              onChange={(e) => setChartHeight(e.target.value)}
              className="text-sm border-none bg-transparent font-medium outline-none cursor-pointer" style={{ color: 'var(--text)' }}
            >
              <option value="h-48">Small</option>
              <option value="h-64">Medium</option>
              <option value="h-96">Large</option>
            </select>
          </div>
          <button 
            onClick={() => setPrivacyMode(!privacyMode)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg shadow-sm hover:opacity-80 transition"
            style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', color: 'var(--text)' }}
            title={privacyMode ? "Show Figures" : "Hide Figures"}
          >
            {privacyMode ? <EyeOff className="w-5 h-5" style={{ color: 'var(--primary)' }} /> : <Eye className="w-5 h-5" style={{ color: 'var(--text-subtle)' }} />}
            <span className="text-xs font-medium uppercase tracking-wider hidden md:block">Privacy</span>
          </button>
        </div>

        {/* ── Two-column layout ────────────────────────────────────────────── */}
        <div className="flex flex-col xl:flex-row gap-5 items-start">

          {/* LEFT: KPIs + Charts (main area) */}
          <div className="flex-1 min-w-0 space-y-4">

            {/* Unified Today's Due Date & Persistent Due Bills Panel (Customers + Suppliers) */}
            {(dueAlerts.length > 0 || customerDueAlerts.length > 0) && (() => {
              const taggedCustomers = customerDueAlerts.map((c: any) => ({ ...c, _partyType: 'customer' }));
              const taggedSuppliers = dueAlerts.map((s: any) => ({ ...s, _partyType: 'supplier' }));
              const combined = [...taggedCustomers, ...taggedSuppliers].sort((a, b) => a.daysLeft - b.daysLeft || b.balance - a.balance);
              const todayDue = combined.filter(x => x.daysLeft === 0);
              const overdueList = combined.filter(x => x.daysLeft < 0);
              const activeRows = dueBannerTab === 'today' ? todayDue : overdueList;

              return (
                <div className="rounded-2xl p-4 bg-gradient-to-r from-red-50/90 via-amber-50/90 to-red-50/90 border border-red-200 shadow-sm space-y-3">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-red-100 text-red-700 flex items-center justify-center shrink-0">
                        <Bell className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm font-bold text-red-950">
                            Today&apos;s Due Date — Customer &amp; Supplier Pending Bills
                          </h3>
                          <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-red-600 text-white">
                            Active Until Paid
                          </span>
                        </div>
                        <p className="text-xs text-red-900/80 mt-0.5">
                          <strong>{todayDue.length}</strong> due today ({todayDue.filter(x => x._partyType === 'customer').length} Customer • {todayDue.filter(x => x._partyType === 'supplier').length} Supplier)
                          {' • '}
                          <strong>{overdueList.length}</strong> overdue ({overdueList.filter(x => x._partyType === 'customer').length} Customer • {overdueList.filter(x => x._partyType === 'supplier').length} Supplier)
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                      <button
                        type="button"
                        onClick={() => setDueBannerTab('today')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition border ${
                          dueBannerTab === 'today'
                            ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-amber-50'
                        }`}
                      >
                        Today&apos;s Due ({todayDue.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setDueBannerTab('overdue')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition border ${
                          dueBannerTab === 'overdue'
                            ? 'bg-red-600 text-white border-red-600 shadow-sm'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-red-50'
                        }`}
                      >
                        Overdue ({overdueList.length})
                      </button>
                      <Link
                        href="/dashboard/reports/financial/outstanding-receivables"
                        className="px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-indigo-700 hover:bg-indigo-50 text-xs font-semibold transition"
                      >
                        Receivables
                      </Link>
                      <Link
                        href="/dashboard/reports/financial/outstanding-payables"
                        className="px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold transition"
                      >
                        Payables
                      </Link>
                    </div>
                  </div>

                  {activeRows.length === 0 ? (
                    <div className="bg-white/80 border border-amber-200/80 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-700">
                        {dueBannerTab === 'today'
                          ? 'No customer or supplier bills have a due date matching today.'
                          : 'No overdue customer or supplier bills pending.'}
                      </span>
                      {dueBannerTab === 'today' && overdueList.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setDueBannerTab('overdue')}
                          className="text-xs font-bold text-red-700 hover:underline"
                        >
                          View {overdueList.length} Overdue Bills →
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="bg-white/95 rounded-xl border border-red-100 overflow-x-auto max-h-56">
                      <table className="w-full text-xs">
                        <thead className="sticky top-0 bg-slate-50 border-b border-slate-100 z-10">
                          <tr>
                            <th className="text-left py-2 px-3 text-[10px] font-bold uppercase text-slate-500">Type</th>
                            <th className="text-left py-2 px-3 text-[10px] font-bold uppercase text-slate-500">Customer / Supplier</th>
                            <th className="text-left py-2 px-3 text-[10px] font-bold uppercase text-slate-500">Bill / Invoice #</th>
                            <th className="text-left py-2 px-3 text-[10px] font-bold uppercase text-slate-500">Bill Date</th>
                            <th className="text-left py-2 px-3 text-[10px] font-bold uppercase text-slate-500">Due Date</th>
                            <th className="text-center py-2 px-3 text-[10px] font-bold uppercase text-slate-500">Status</th>
                            <th className="text-right py-2 px-3 text-[10px] font-bold uppercase text-slate-500">Pending</th>
                            <th className="text-right py-2 px-3 text-[10px] font-bold uppercase text-slate-500">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {activeRows.map((item: any) => {
                            const isCust = item._partyType === 'customer';
                            const partyName = isCust ? item.customerName : item.supplierName;
                            const partyId = isCust ? item.customerId : item.supplierId;
                            const partyHref = isCust
                              ? (partyId ? `/dashboard/reports/customers/customer-360?customerId=${partyId}` : `/dashboard/reports/customers/customer-360?name=${encodeURIComponent(partyName || '')}`)
                              : (partyId ? `/dashboard/reports/suppliers/supplier-360?supplierId=${partyId}` : `/dashboard/reports/suppliers/supplier-360?name=${encodeURIComponent(partyName || '')}`);
                            const billHref = isCust ? `/dashboard/sales/${item._id}/edit` : `/dashboard/purchases/${item._id}/edit`;
                            const billNo = isCust ? item.invoiceNumber : item.billNumber;
                            const billDt = isCust ? item.invoiceDate : item.billDate;
                            return (
                              <tr key={`${item._partyType}-${item._id}`} className="hover:bg-slate-50/80 transition">
                                <td className="py-2 px-3">
                                  <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full ${isCust ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'}`}>
                                    {isCust ? 'Customer' : 'Supplier'}
                                  </span>
                                </td>
                                <td className="py-2 px-3 font-semibold">
                                  <Link href={partyHref} className="text-slate-800 hover:text-indigo-600 hover:underline">
                                    {partyName}
                                  </Link>
                                </td>
                                <td className="py-2 px-3 font-mono font-semibold">
                                  <Link href={billHref} className="text-indigo-600 hover:text-indigo-800 hover:underline">
                                    {billNo}
                                  </Link>
                                </td>
                                <td className="py-2 px-3 text-slate-500">{fmtIstDate(billDt)}</td>
                                <td className="py-2 px-3 text-slate-600">{fmtIstDate(item.dueDate)}</td>
                                <td className="py-2 px-3 text-center">
                                  <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full ${item.daysLeft < 0 ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'}`}>
                                    {item.dueLabel}
                                  </span>
                                </td>
                                <td className="py-2 px-3 text-right font-bold text-slate-900">{renderAmount(item.balance)}</td>
                                <td className="py-2 px-3 text-right">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (isCust && item.customer) {
                                        setPayBillTarget(item);
                                        setPaymentModalMode('IN');
                                      } else if (!isCust && item.supplier) {
                                        setPayBillTarget(item);
                                        setPaymentModalMode('OUT');
                                      } else {
                                        router.push(billHref);
                                      }
                                    }}
                                    className={`px-2.5 py-1 rounded-lg text-white text-[11px] font-bold transition ${isCust ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'}`}
                                  >
                                    {isCust ? 'Receive' : 'Pay'}
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* KPI Strip */}
            {kpiLoading
              ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-7 gap-3">
                  {Array.from({ length: 7 }).map((_, i) => (
                    <div key={i} className="rounded-xl p-3 flex flex-col gap-2 min-h-[104px]" style={{ background: 'var(--bg-card)', border: '0.5px solid var(--border)' }}>
                      <Skeleton className="w-8 h-8 rounded-lg" />
                      <Skeleton className="h-6 w-20" />
                      <Skeleton className="h-3 w-16" />
                    </div>
                  ))}
                </div>
              )
              : (
                <div className="grid grid-cols-1 md:grid-cols-2 sm:grid-cols-3 xl:grid-cols-7 gap-3">
                  {orderedCards.map((card, index) => {
                    if (!card) return null;
                    const { label, value, icon: Icon, color, bg } = card;
                    return (
                    <div 
                      key={label} 
                      draggable
                      onDragStart={() => (dragKpiItem.current = index)}
                      onDragEnter={() => (dragOverKpiItem.current = index)}
                      onDragEnd={handleKpiSort}
                      onDragOver={(e) => e.preventDefault()}
                      onClick={() => setSelectedKpi(card)}
                      className="rounded-xl p-3 flex flex-col gap-1.5 transition cursor-grab active:cursor-grabbing hover:opacity-90"
                      style={{ background: 'var(--bg-card)', border: '0.5px solid var(--border)', borderRadius: '12px' }}>
                      <div className={`w-8 h-8 rounded-lg ${bg} flex items-center justify-center pointer-events-none`}>
                        <Icon className={`w-4 h-4 ${color}`} />
                      </div>
                      <p className="text-xl font-medium pointer-events-none" style={{ color: 'var(--text)' }}>{value}</p>
                      <p className="text-xs font-medium leading-tight tracking-wide pointer-events-none" style={{ color: 'var(--text-subtle)' }}>{label}</p>
                    </div>
                  )})}
                </div>
              )}

            {/* Today's Activity Widget */}
            <div className="rounded-2xl p-4 flex flex-col gap-3 transition" style={{ background: 'var(--bg-card)', border: '0.5px solid var(--border)', borderRadius: '14px' }}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-violet-50 flex items-center justify-center">
                    <Activity className="w-4 h-4 text-violet-700" />
                  </div>
                  <h3 className="text-sm font-medium" style={{ color: 'var(--text)' }}>Today's Activity</h3>
                  <div className="flex items-center gap-1 ml-2">
                    <span className="relative flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                    </span>
                    <span className="text-[9px] font-medium" style={{ color: 'var(--text-subtle)' }}>LIVE</span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[9px]" style={{ color: 'var(--text-subtle)' }}>
                    Updated {activityLastRefresh.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                  <select value={activityPeriod} onChange={e => setActivityPeriod(e.target.value)}
                    className="text-[10px] font-semibold rounded px-1.5 py-0.5" style={{ background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text)' }}>
                    <option value="today">Today</option>
                    <option value="week">This Week</option>
                    <option value="month">This Month</option>
                  </select>
                  <button onClick={() => fetchActivity(activityPeriod)} className="p-1 rounded hover:bg-slate-100 transition">
                    <RefreshCw className={`w-3.5 h-3.5 ${activityLoading ? 'animate-spin' : ''}`} style={{ color: 'var(--text-subtle)' }} />
                  </button>
                </div>
              </div>
              {activityLoading && !todayActivity
                ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-2">
                    {Array.from({ length: 7 }).map((_, i) => (
                      <Skeleton key={i} className="h-[68px] w-full rounded-lg" />
                    ))}
                  </div>
                )
                : todayActivity ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-2">
                    {[
                      { label: 'Sales', value: todayActivity.sales?.total, count: todayActivity.sales?.count, color: 'text-emerald-700', bg: 'bg-emerald-50' },
                      { label: 'Purchases', value: todayActivity.purchases?.total, count: todayActivity.purchases?.count, color: 'text-sky-700', bg: 'bg-sky-50' },
                      { label: 'Expenses', value: todayActivity.expenses?.total, count: todayActivity.expenses?.count, color: 'text-amber-700', bg: 'bg-amber-50' },
                      { label: 'Received', value: todayActivity.paymentsReceived?.total, count: todayActivity.paymentsReceived?.count, color: 'text-emerald-700', bg: 'bg-emerald-50' },
                      { label: 'Paid Out', value: todayActivity.paymentsMade?.total, count: todayActivity.paymentsMade?.count, color: 'text-rose-700', bg: 'bg-rose-50' },
                      { label: 'Returns', value: (todayActivity.salesReturns?.total || 0) + (todayActivity.purchaseReturns?.total || 0), count: (todayActivity.salesReturns?.count || 0) + (todayActivity.purchaseReturns?.count || 0), color: 'text-orange-700', bg: 'bg-orange-50' },
                      { label: 'Net Profit', value: todayActivity.profit, count: null, color: todayActivity.profit >= 0 ? 'text-emerald-700' : 'text-rose-700', bg: todayActivity.profit >= 0 ? 'bg-emerald-50' : 'bg-rose-50' },
                    ].map(item => (
                      <div key={item.label} className={`rounded-lg p-2.5 ${item.bg}`}>
                        <p className={`text-[10px] font-semibold uppercase tracking-wider ${item.color} opacity-70`}>{item.label}</p>
                        <p className={`text-base font-medium ${item.color}`}>{renderAmount(item.value || 0)}</p>
                        {item.count !== null && <p className="text-[9px] font-medium" style={{ color: 'var(--text-subtle)' }}>{item.count || 0} txn{(item.count || 0) !== 1 ? 's' : ''}</p>}
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyState variant="no-activity" compact />
                )
              }
            </div>

            {/* Chart Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

              {/* Business Trend — full width */}
              {!privacyMode && (
              <ChartCard span={2} title="Business Trend — Sales vs Purchases vs Expenses" icon={<TrendingUp className="w-5 h-5" style={{ color: 'var(--primary)' }} />}
                filter={<MiniFilter onChange={p => { setTrendLoading(true); dashboardApi.businessTrend(p).then(d => setTrendData(d.data || [])).finally(() => setTrendLoading(false)); }} />}
                loading={trendLoading}>
                <div className={chartHeight}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={trendData} margin={{ top: 2, right: 4, left: -22, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.06)" vertical={false} />
                      <XAxis dataKey="date" fontSize={11} fontWeight={500} tickLine={false} axisLine={false} stroke="#999" minTickGap={24} />
                      <YAxis fontSize={11} fontWeight={500} tickLine={false} axisLine={false} stroke="#999" tickFormatter={v => fmt(v)} />
                      <Tooltip content={<CustomTip />} />
                      <Legend iconType="circle" wrapperStyle={{ fontSize: '10px' }} />
                      <Line type="monotone" dataKey="sales" name="Sales" stroke="var(--primary)" strokeWidth={1.5} dot={false} />
                      <Line type="monotone" dataKey="purchases" name="Purchases" stroke="var(--accent)" strokeWidth={1.5} dot={false} />
                      <Line type="monotone" dataKey="expenses" name="Expenses" stroke="var(--text)" strokeWidth={1.5} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>
              )}

              {/* High Volume Inventory */}
              <ChartCard title="High Volume Inventory" icon={<Package className="w-5 h-5 text-emerald-500" />}
                filter={<MiniFilter onChange={p => { setInventoryLoading(true); dashboardApi.inventoryVolume(p).then(d => setInventoryData(d.data || { high: [], low: [] })).finally(() => setInventoryLoading(false)); }} />}
                loading={inventoryLoading}>
                <div className={chartHeight}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={inventoryData.high.slice(0, chartHeight === 'h-48' ? 4 : 6)} layout="vertical" margin={{ top: 0, right: 4, left: 55, bottom: 0 }}>
                      <XAxis type="number" fontSize={11} fontWeight={500} tickLine={false} axisLine={false} stroke="#999" />
                      <YAxis type="category" dataKey="name" fontSize={11} fontWeight={500} tickLine={false} axisLine={false} stroke="#999" width={80} />
                      <Tooltip content={<CustomTip />} />
                      <Bar dataKey="stock" name="Stock" fill="var(--accent)" radius={[0, 3, 3, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>

              {/* Low Volume Inventory */}
              <ChartCard title="Low Volume Inventory" icon={<TrendingDown className="w-5 h-5 text-amber-500" />} filter={null} loading={inventoryLoading}>
                <div className={chartHeight}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={inventoryData.low.slice(0, chartHeight === 'h-48' ? 4 : 6)} layout="vertical" margin={{ top: 0, right: 4, left: 55, bottom: 0 }}>
                      <XAxis type="number" fontSize={11} fontWeight={500} tickLine={false} axisLine={false} stroke="#999" />
                      <YAxis type="category" dataKey="name" fontSize={11} fontWeight={500} tickLine={false} axisLine={false} stroke="#999" width={80} />
                      <Tooltip content={<CustomTip />} />
                      <Bar dataKey="stock" name="Stock" fill="var(--warning)" radius={[0, 3, 3, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>

              {/* Top 5 by Revenue */}
              {!privacyMode && (
              <ChartCard title="Top 5 Items by Revenue" icon={<ArrowUpRight className="w-5 h-5 text-emerald-600" />}
                filter={<MiniFilter onChange={p => { setTopProfitLoading(true); dashboardApi.topItemsProfit(p).then(d => setTopProfit(d.data || [])).finally(() => setTopProfitLoading(false)); }} />}
                loading={topProfitLoading}>
                <div className={chartHeight}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={topProfit} margin={{ top: 2, right: 4, left: -22, bottom: 0 }}>
                      <XAxis dataKey="name" fontSize={11} fontWeight="bold" tickLine={false} axisLine={false} stroke="#000" />
                      <YAxis fontSize={11} fontWeight="bold" tickLine={false} axisLine={false} stroke="#000" tickFormatter={v => fmt(v)} />
                      <Tooltip content={<CustomTip />} />
                      <Bar dataKey="revenue" name="Revenue" radius={[3, 3, 0, 0]}>
                        {topProfit.map((_, i) => <Cell key={i} fill={TOP_COLORS[i % TOP_COLORS.length]} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>
              )}

              {/* Bottom 5 by Revenue */}
              {!privacyMode && (
              <ChartCard title="Bottom 5 Items by Revenue" icon={<AlertTriangle className="w-5 h-5 text-amber-500" />}
                filter={<MiniFilter onChange={p => { setBottomProfitLoading(true); dashboardApi.bottomItemsProfit(p).then(d => setBottomProfit(d.data || [])).finally(() => setBottomProfitLoading(false)); }} />}
                loading={bottomProfitLoading}>
                <div className={chartHeight}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={bottomProfit} margin={{ top: 2, right: 4, left: -22, bottom: 0 }}>
                      <XAxis dataKey="name" fontSize={11} fontWeight="bold" tickLine={false} axisLine={false} stroke="#000" />
                      <YAxis fontSize={11} fontWeight="bold" tickLine={false} axisLine={false} stroke="#000" tickFormatter={v => fmt(v)} />
                      <Tooltip content={<CustomTip />} />
                      <Bar dataKey="revenue" name="Revenue" radius={[3, 3, 0, 0]}>
                        {bottomProfit.map((_, i) => <Cell key={i} fill={BOT_COLORS[i % BOT_COLORS.length]} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>
              )}

              {/* Cash Flow Overview */}
              <ChartCard title="Cash Flow Overview" icon={<IndianRupee className="w-5 h-5" style={{ color: 'var(--success, #1D9E75)' }} />}>
                <div className="flex items-center gap-3 h-64">
                  <div className="w-48 h-full flex-shrink-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={[
                          { name: 'Income', value: Math.max(0, stats.sales || 0) },
                          { name: 'Purchases', value: Math.max(0, stats.purchases || 0) },
                          { name: 'Expenses', value: Math.max(0, stats.expenses || 0) }
                        ]} cx="50%" cy="50%" innerRadius={35} outerRadius={60} dataKey="value" nameKey="name" paddingAngle={4}>
                          <Cell fill="var(--primary)" />
                          <Cell fill="var(--accent)" />
                          <Cell fill="var(--text)" />
                        </Pie>
                        <Tooltip content={<CustomTip />} />
                        <Legend iconType="circle" wrapperStyle={{ fontSize: '10px' }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="flex-1 space-y-3 pr-2 flex flex-col justify-center">
                    <div className="pb-2" style={{ borderBottom: '0.5px solid var(--border)' }}>
                      <p className="text-[10px] uppercase font-medium tracking-wider mb-0.5" style={{ color: 'var(--text-subtle)' }}>Total Income</p>
                      <p className="text-sm font-medium text-emerald-700">{fmt(stats.sales || 0)}</p>
                    </div>
                    <div className="pb-2" style={{ borderBottom: '0.5px solid var(--border)' }}>
                      <p className="text-[10px] uppercase font-medium tracking-wider mb-0.5" style={{ color: 'var(--text-subtle)' }}>Total Purchases</p>
                      <p className="text-sm font-medium text-sky-700">{fmt(stats.purchases || 0)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase font-medium tracking-wider mb-0.5" style={{ color: 'var(--text-subtle)' }}>Total Expenses</p>
                      <p className="text-sm font-medium text-amber-700">{fmt(stats.expenses || 0)}</p>
                    </div>
                  </div>
                </div>
              </ChartCard>

              {/* Top 5 Customers */}
              {!privacyMode && (
              <ChartCard title="Top 5 Customers by Revenue" icon={<Users className="w-5 h-5 text-amber-500" />}
                filter={<MiniFilter onChange={p => { setTopCustLoading(true); dashboardApi.topCustomers(p).then(d => setTopCustomers(d.data || [])).finally(() => setTopCustLoading(false)); }} />}
                loading={topCustLoading}>
                <div className={chartHeight}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={topCustomers} layout="vertical" margin={{ top: 0, right: 4, left: 60, bottom: 0 }}>
                      <XAxis type="number" fontSize={11} fontWeight="bold" tickLine={false} axisLine={false} stroke="#000" tickFormatter={v => fmt(v)} />
                      <YAxis type="category" dataKey="name" fontSize={11} fontWeight="bold" tickLine={false} axisLine={false} stroke="#000" width={80} />
                      <Tooltip content={<CustomTip />} />
                      <Bar dataKey="totalRevenue" name="Revenue" radius={[0, 3, 3, 0]}>
                        {topCustomers.map((_: any, i: number) => <Cell key={i} fill={TOP_COLORS[i % TOP_COLORS.length]} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>
              )}

              {/* Customer Pending */}
              <ChartCard span={1} title="Customer Pending Payments" icon={<AlertCircle className="w-5 h-5 text-amber-500" />} filter={null} loading={pendingLoading}>
                {pendingCustomers.length === 0
                  ? <div className="flex items-center gap-2 p-3 rounded-lg" style={{ background: 'var(--success-light)', border: '0.5px solid var(--success)' }}>
                      <span className="text-xs font-medium" style={{ color: 'var(--success)' }}>✓ All customers are settled — no pending dues!</span>
                    </div>
                  : (
                    <div className="overflow-x-auto overflow-y-auto max-h-96">
                      <table className="w-full text-xs">
                        <thead className="sticky top-0 bg-white shadow-sm z-10">
                          <tr className="border-b border-slate-100">
                            <th className="text-left py-2 px-2 text-[11px] text-slate-500 font-bold uppercase tracking-wider">#</th>
                            <th className="text-left py-2 px-2 text-[11px] text-slate-500 font-bold uppercase tracking-wider">Customer</th>
                            <th className="text-center py-2 px-2 text-[11px] text-slate-500 font-bold uppercase tracking-wider">Due / Days Left</th>
                            <th className="text-right py-2 px-2 text-[11px] text-slate-500 font-bold uppercase tracking-wider">Pending</th>
                          </tr>
                        </thead>
                        <tbody>
                          {pendingCustomers.map((c, i) => (
                            <tr key={c._id} className="border-b border-slate-50 hover:bg-slate-50 transition">
                              <td className="py-1.5 px-2 text-slate-400">{i + 1}</td>
                              <td className="py-1.5 px-2 font-semibold">
                                <Link href={`/dashboard/reports/customers/customer-360?customerId=${c._id}`} className="text-slate-700 hover:text-indigo-600 hover:underline">
                                  {c.name}
                                </Link>
                              </td>
                              <td className="py-1.5 px-2 text-center">
                                {c.earliestDueDate ? (
                                  <div className="flex flex-col items-center gap-0.5">
                                    <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                      c.daysLeft < 0
                                        ? 'bg-red-100 text-red-700 border border-red-200'
                                        : c.daysLeft === 0
                                          ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                          : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    }`}>
                                      {c.dueLabel}
                                    </span>
                                    <span className="text-[10px] text-slate-400">{fmtIstDate(c.earliestDueDate)}</span>
                                  </div>
                                ) : (
                                  <span className="inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                                    {c.dueLabel || 'Ledger Balance'}
                                  </span>
                                )}
                              </td>
                              <td className={`py-1.5 px-2 text-right font-bold ${formatAccountingBalance(c.currentBalance, 'customer').colorClass}`}>{formatAccountingBalance(c.currentBalance, 'customer').text}</td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot className="sticky bottom-0 bg-white">
                          <tr className="border-t-2 border-slate-200">
                            <td colSpan={3} className="py-2 px-2 text-[11px] font-bold text-slate-700 uppercase tracking-wider">Total Pending ({pendingCustomers.length})</td>
                            <td className={`py-2 px-2 text-right font-bold ${formatAccountingBalance(pendingCustomers.reduce((s, c) => s + c.currentBalance, 0), 'customer').colorClass}`}>
                              {formatAccountingBalance(pendingCustomers.reduce((s, c) => s + c.currentBalance, 0), 'customer').text}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}
              </ChartCard>

              {/* Supplier Pending */}
              <ChartCard span={1} title="Supplier Pending Payments" icon={<AlertCircle className="w-5 h-5 text-amber-500" />} filter={null} loading={pendingLoading}>
                {pendingSuppliers.length === 0
                  ? <div className="flex items-center gap-2 p-3 rounded-lg" style={{ background: 'var(--success-light)', border: '0.5px solid var(--success)' }}>
                      <span className="text-xs font-medium" style={{ color: 'var(--success)' }}>✓ All suppliers are settled — no pending dues!</span>
                    </div>
                  : (
                    <div className="overflow-x-auto overflow-y-auto max-h-96">
                      <table className="w-full text-xs">
                        <thead className="sticky top-0 bg-white shadow-sm z-10">
                          <tr className="border-b border-slate-100">
                            <th className="text-left py-2 px-2 text-[11px] text-slate-500 font-bold uppercase tracking-wider">#</th>
                            <th className="text-left py-2 px-2 text-[11px] text-slate-500 font-bold uppercase tracking-wider">Supplier</th>
                            <th className="text-center py-2 px-2 text-[11px] text-slate-500 font-bold uppercase tracking-wider">Due / Days Left</th>
                            <th className="text-right py-2 px-2 text-[11px] text-slate-500 font-bold uppercase tracking-wider">Pending</th>
                          </tr>
                        </thead>
                        <tbody>
                          {pendingSuppliers.map((s, i) => (
                            <tr key={s._id} className="border-b border-slate-50 hover:bg-slate-50 transition">
                              <td className="py-1.5 px-2 text-slate-400">{i + 1}</td>
                              <td className="py-1.5 px-2 font-semibold">
                                <Link href={`/dashboard/reports/suppliers/supplier-360?supplierId=${s._id}`} className="text-slate-700 hover:text-indigo-600 hover:underline">
                                  {s.name}
                                </Link>
                              </td>
                              <td className="py-1.5 px-2 text-center">
                                {s.earliestDueDate ? (
                                  <div className="flex flex-col items-center gap-0.5">
                                    <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                      s.daysLeft < 0
                                        ? 'bg-red-100 text-red-700 border border-red-200'
                                        : s.daysLeft === 0
                                          ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                          : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    }`}>
                                      {s.dueLabel}
                                    </span>
                                    <span className="text-[10px] text-slate-400">{fmtIstDate(s.earliestDueDate)}</span>
                                  </div>
                                ) : (
                                  <span className="inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                                    {s.dueLabel || 'Ledger Balance'}
                                  </span>
                                )}
                              </td>
                              <td className={`py-1.5 px-2 text-right font-bold ${formatAccountingBalance(s.currentBalance, 'supplier').colorClass}`}>{formatAccountingBalance(s.currentBalance, 'supplier').text}</td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot className="sticky bottom-0 bg-white">
                          <tr className="border-t-2 border-slate-200">
                            <td colSpan={3} className="py-2 px-2 text-[11px] font-bold text-slate-700 uppercase tracking-wider">Total Pending ({pendingSuppliers.length})</td>
                            <td className={`py-2 px-2 text-right font-bold ${formatAccountingBalance(pendingSuppliers.reduce((sum, s) => sum + s.currentBalance, 0), 'supplier').colorClass}`}>
                              {formatAccountingBalance(pendingSuppliers.reduce((sum, s) => sum + s.currentBalance, 0), 'supplier').text}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}
              </ChartCard>

              {/* Customer Payment Due Schedule (with Days Left Timer & Invoice Date) */}
              <ChartCard
                span={2}
                title="Customer Payment Due Dates & Days Left"
                icon={<Clock className="w-5 h-5 text-indigo-500" />}
                filter={
                  <div className="flex items-center gap-2 flex-wrap justify-end">
                    {customerDueSummary && (
                      <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-bold">
                        {customerDueSummary.overdueCount > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 border border-red-200">
                            Overdue: {renderAmount(customerDueSummary.overdueAmount)}
                          </span>
                        )}
                        {customerDueSummary.dueTodayCount > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                            Today: {renderAmount(customerDueSummary.dueTodayAmount)}
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                          Bills Due: {renderAmount(customerDueSummary.totalPendingAmount)}
                        </span>
                        {Math.abs((customerDueSummary.totalLedgerPending || 0) - (customerDueSummary.totalPendingAmount || 0)) > 1 && (
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200" title="Total net receivable across all customer ledgers (includes opening balances & unbilled adjustments)">
                            Ledger Due: {renderAmount(customerDueSummary.totalLedgerPending)}
                          </span>
                        )}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setMinCustomerDue((m) => !m)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-600 hover:text-slate-900 transition"
                      title={minCustomerDue ? 'Expand table' : 'Minimize table'}
                    >
                      {minCustomerDue ? (
                        <>
                          <ChevronDown className="w-3.5 h-3.5" />
                          <span>Expand ({allPendingInvoices.length})</span>
                        </>
                      ) : (
                        <>
                          <ChevronUp className="w-3.5 h-3.5" />
                          <span>Minimize</span>
                        </>
                      )}
                    </button>
                  </div>
                }
                loading={minCustomerDue ? false : dueLoading}
              >
                {!minCustomerDue && (allPendingInvoices.length === 0 ? (
                  <div className="flex items-center gap-2 p-3 rounded-lg" style={{ background: 'var(--success-light)', border: '0.5px solid var(--success)' }}>
                    <span className="text-xs font-medium" style={{ color: 'var(--success)' }}>✓ No unpaid customer invoices with pending dues!</span>
                  </div>
                ) : (
                  <div className="overflow-x-auto overflow-y-auto max-h-80">
                    <table className="w-full text-xs">
                      <thead className="sticky top-0 bg-white shadow-sm z-10">
                        <tr className="border-b border-slate-100">
                          <th className="text-left py-2 px-2 text-[11px] text-slate-500 font-bold uppercase tracking-wider">Invoice #</th>
                          <th className="text-left py-2 px-2 text-[11px] text-slate-500 font-bold uppercase tracking-wider">Customer</th>
                          <th className="text-left py-2 px-2 text-[11px] text-slate-500 font-bold uppercase tracking-wider">Bill Date</th>
                          <th className="text-left py-2 px-2 text-[11px] text-slate-500 font-bold uppercase tracking-wider">Due Date</th>
                          <th className="text-center py-2 px-2 text-[11px] text-slate-500 font-bold uppercase tracking-wider">Days Left</th>
                          <th className="text-right py-2 px-2 text-[11px] text-slate-500 font-bold uppercase tracking-wider">Pending</th>
                          <th className="text-right py-2 px-2 text-[11px] text-slate-500 font-bold uppercase tracking-wider">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {allPendingInvoices.map((inv: any) => (
                          <tr key={inv._id} className={`border-b border-slate-50 transition ${inv.daysLeft <= 0 ? 'bg-amber-50/40 hover:bg-amber-50/70' : 'hover:bg-slate-50'}`}>
                            <td className="py-2 px-2 font-mono font-semibold">
                              <Link href={`/dashboard/sales/${inv._id}/edit`} className="text-indigo-600 hover:text-indigo-800 hover:underline">
                                {inv.invoiceNumber}
                              </Link>
                            </td>
                            <td className="py-2 px-2 font-semibold">
                              <Link
                                href={inv.customerId ? `/dashboard/reports/customers/customer-360?customerId=${inv.customerId}` : `/dashboard/reports/customers/customer-360?name=${encodeURIComponent(inv.customerName || '')}`}
                                className="text-slate-700 hover:text-indigo-600 hover:underline"
                              >
                                {inv.customerName}
                              </Link>
                            </td>
                            <td className="py-2 px-2 text-slate-500">{fmtIstDate(inv.invoiceDate)}</td>
                            <td className="py-2 px-2 text-slate-600">{fmtIstDate(inv.dueDate)}</td>
                            <td className="py-2 px-2 text-center">
                              <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                inv.daysLeft < 0
                                  ? 'bg-red-100 text-red-700 border border-red-200'
                                  : inv.daysLeft === 0
                                    ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                    : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              }`}>
                                {inv.dueLabel}
                              </span>
                            </td>
                            <td className="py-2 px-2 text-right font-bold text-indigo-700">{renderAmount(inv.balance)}</td>
                            <td className="py-2 px-2 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  if (inv.customer) {
                                    setPayBillTarget(inv);
                                    setPaymentModalMode('IN');
                                  } else {
                                    router.push(`/dashboard/sales/${inv._id}/edit`);
                                  }
                                }}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition"
                              >
                                Receive
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="sticky bottom-0 bg-white">
                        <tr className="border-t-2 border-slate-200">
                          <td colSpan={5} className="py-2 px-2 text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                            Total Reconciled Bills Due ({allPendingInvoices.length})
                          </td>
                          <td className="py-2 px-2 text-right font-bold text-indigo-700">
                            {renderAmount(allPendingInvoices.reduce((s, inv) => s + Number(inv.balance || 0), 0))}
                          </td>
                          <td />
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                ))}
              </ChartCard>

              {/* Purchase Payment Due Schedule (with Days Left & Purchase Date) */}
              <ChartCard
                span={2}
                title="Purchase Payment Due Dates & Days Left"
                icon={<Clock className="w-5 h-5 text-rose-500" />}
                filter={
                  <div className="flex items-center gap-2 flex-wrap justify-end">
                    {dueSummary && (
                      <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-bold">
                        {dueSummary.overdueCount > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 border border-red-200">
                            Overdue: {renderAmount(dueSummary.overdueAmount)}
                          </span>
                        )}
                        {dueSummary.dueTodayCount > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                            Today: {renderAmount(dueSummary.dueTodayAmount)}
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                          Bills Due: {renderAmount(dueSummary.totalPendingAmount)}
                        </span>
                        {Math.abs((dueSummary.totalLedgerPending || 0) - (dueSummary.totalPendingAmount || 0)) > 1 && (
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200" title="Total net payable across all supplier ledgers (includes opening balances & unbilled adjustments)">
                            Ledger Payable: {renderAmount(dueSummary.totalLedgerPending)}
                          </span>
                        )}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setMinPurchaseDue((m) => !m)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-600 hover:text-slate-900 transition"
                      title={minPurchaseDue ? 'Expand table' : 'Minimize table'}
                    >
                      {minPurchaseDue ? (
                        <>
                          <ChevronDown className="w-3.5 h-3.5" />
                          <span>Expand ({allPendingBills.length})</span>
                        </>
                      ) : (
                        <>
                          <ChevronUp className="w-3.5 h-3.5" />
                          <span>Minimize</span>
                        </>
                      )}
                    </button>
                  </div>
                }
                loading={minPurchaseDue ? false : dueLoading}
              >
                {!minPurchaseDue && (allPendingBills.length === 0 ? (
                  <div className="flex items-center gap-2 p-3 rounded-lg" style={{ background: 'var(--success-light)', border: '0.5px solid var(--success)' }}>
                    <span className="text-xs font-medium" style={{ color: 'var(--success)' }}>✓ No unpaid purchase bills with pending dues!</span>
                  </div>
                ) : (
                  <div className="overflow-x-auto overflow-y-auto max-h-80">
                    <table className="w-full text-xs">
                      <thead className="sticky top-0 bg-white shadow-sm z-10">
                        <tr className="border-b border-slate-100">
                          <th className="text-left py-2 px-2 text-[11px] text-slate-500 font-bold uppercase tracking-wider">Bill #</th>
                          <th className="text-left py-2 px-2 text-[11px] text-slate-500 font-bold uppercase tracking-wider">Supplier</th>
                          <th className="text-left py-2 px-2 text-[11px] text-slate-500 font-bold uppercase tracking-wider">Purchase Date</th>
                          <th className="text-left py-2 px-2 text-[11px] text-slate-500 font-bold uppercase tracking-wider">Due Date</th>
                          <th className="text-center py-2 px-2 text-[11px] text-slate-500 font-bold uppercase tracking-wider">Days Left</th>
                          <th className="text-right py-2 px-2 text-[11px] text-slate-500 font-bold uppercase tracking-wider">Balance</th>
                          <th className="text-right py-2 px-2 text-[11px] text-slate-500 font-bold uppercase tracking-wider">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {allPendingBills.map((b: any) => (
                          <tr key={b._id} className={`border-b border-slate-50 transition ${b.daysLeft <= 0 ? 'bg-red-50/40 hover:bg-red-50/70' : 'hover:bg-slate-50'}`}>
                            <td className="py-2 px-2 font-mono font-semibold">
                              <Link href={`/dashboard/purchases/${b._id}/edit`} className="text-indigo-600 hover:text-indigo-800 hover:underline">
                                {b.billNumber}
                              </Link>
                            </td>
                            <td className="py-2 px-2 font-semibold">
                              <Link
                                href={b.supplierId ? `/dashboard/reports/suppliers/supplier-360?supplierId=${b.supplierId}` : `/dashboard/reports/suppliers/supplier-360?name=${encodeURIComponent(b.supplierName || '')}`}
                                className="text-slate-700 hover:text-indigo-600 hover:underline"
                              >
                                {b.supplierName}
                              </Link>
                            </td>
                            <td className="py-2 px-2 text-slate-500">{fmtIstDate(b.billDate)}</td>
                            <td className="py-2 px-2 text-slate-600">{fmtIstDate(b.dueDate)}</td>
                            <td className="py-2 px-2 text-center">
                              <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                b.daysLeft < 0
                                  ? 'bg-red-100 text-red-700 border border-red-200'
                                  : b.daysLeft === 0
                                    ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                    : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              }`}>
                                {b.dueLabel}
                              </span>
                            </td>
                            <td className="py-2 px-2 text-right font-bold text-rose-700">{renderAmount(b.balance)}</td>
                            <td className="py-2 px-2 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  if (b.supplier) {
                                    setPayBillTarget(b);
                                    setPaymentModalMode('OUT');
                                  } else {
                                    router.push(`/dashboard/purchases/${b._id}/edit`);
                                  }
                                }}
                                className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold transition"
                              >
                                Pay
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="sticky bottom-0 bg-white">
                        <tr className="border-t-2 border-slate-200">
                          <td colSpan={5} className="py-2 px-2 text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                            Total Reconciled Bills Due ({allPendingBills.length})
                          </td>
                          <td className="py-2 px-2 text-right font-bold text-rose-700">
                            {renderAmount(allPendingBills.reduce((s, b) => s + Number(b.balance || 0), 0))}
                          </td>
                          <td />
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                ))}
              </ChartCard>

            </div>
          </div>

          {/* RIGHT: Quick Actions sidebar */}
          <div className="w-full xl:w-52 flex-shrink-0 space-y-3 xl:sticky xl:top-5">
            <h3 className="text-xs font-medium uppercase tracking-wider px-1" style={{ color: 'var(--text-subtle)' }}>Quick Actions</h3>
            {actions.map(({ label, href, icon: Icon, color, bg, desc }, index) => (
              <div key={label}
                draggable
                onDragStart={(e) => (dragItem.current = index)}
                onDragEnter={(e) => (dragOverItem.current = index)}
                onDragEnd={handleSort}
                onDragOver={(e) => e.preventDefault()}
                className="w-full">
                { (actions[index] as any).action ? (
                  <button onClick={() => {
                    if ((actions[index] as any).action === 'PAY_IN') setPaymentModalMode('IN');
                    else if ((actions[index] as any).action === 'PAY_OUT') setPaymentModalMode('OUT');
                    else if ((actions[index] as any).action === 'ESTIMATION_BOOK') openEstimationBook();
                  }}
                  className="w-full flex items-center gap-3 p-3 rounded-xl hover:-translate-y-0.5 transition-all text-left group cursor-grab active:cursor-grabbing"
                  style={{ background: 'var(--bg-card)', border: '0.5px solid var(--border)' }}>
                    <div className={`w-8 h-8 rounded-lg ${bg} flex items-center justify-center flex-shrink-0 group-hover:scale-105 transition-transform`}>
                      <Icon className={`w-4 h-4 ${color}`} />
                    </div>
                    <div className="min-w-0 pointer-events-none">
                      <p className="text-sm font-medium transition" style={{ color: 'var(--text)' }}>{label}</p>
                      <p className="text-xs truncate font-normal mt-0.5" style={{ color: 'var(--text-subtle)' }}>{desc}</p>
                    </div>
                    <div className="ml-auto flex items-center transition" style={{ color: 'var(--text-subtle)' }}>
                      <ChevronRight className="w-4 h-4" />
                    </div>
                  </button>
                ) : (
                  <Link href={href as string} className="w-full flex items-center gap-3 p-3 rounded-xl hover:-translate-y-0.5 transition-all text-left group cursor-grab active:cursor-grabbing"
                    style={{ background: 'var(--bg-card)', border: '0.5px solid var(--border)' }}>
                    <div className={`w-8 h-8 rounded-lg ${bg} flex items-center justify-center flex-shrink-0 group-hover:scale-105 transition-transform`}>
                      <Icon className={`w-4 h-4 ${color}`} />
                    </div>
                    <div className="min-w-0 pointer-events-none">
                      <p className="text-sm font-medium transition" style={{ color: 'var(--text)' }}>{label}</p>
                      <p className="text-xs truncate font-normal mt-0.5" style={{ color: 'var(--text-subtle)' }}>{desc}</p>
                    </div>
                    <div className="ml-auto flex items-center transition" style={{ color: 'var(--text-subtle)' }}>
                      <ChevronRight className="w-4 h-4" />
                    </div>
                  </Link>
                )}
              </div>
            ))}

            {/* Mini KPI card below QA */}
            <div className="mt-2 pt-3" style={{ borderTop: '0.5px solid var(--border)' }}>
              <h3 className="text-xs font-medium uppercase tracking-wider px-1 mb-2" style={{ color: 'var(--text-subtle)' }}>Today's Snapshot</h3>
              <div className="rounded-xl p-4 text-white shadow-sm mb-3" style={{ background: 'linear-gradient(135deg, var(--primary), var(--accent))' }}>
                <p className="text-white/80 text-xs font-medium uppercase tracking-wider mb-0.5">Today's Sales</p>
                <p className="text-white font-medium text-2xl">{renderAmount(stats.todaySales)}</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <button onClick={() => setPaymentModalMode('IN')} className="flex items-center gap-2 p-2.5 bg-emerald-50 border border-emerald-100 rounded-xl hover:bg-emerald-100 hover:border-emerald-200 transition-colors group">
                  <div className="bg-emerald-100 p-1.5 rounded-lg group-hover:scale-105 transition-transform">
                    <IndianRupee className="w-4 h-4 text-emerald-700" />
                  </div>
                  <div className="text-left">
                    <span className="block text-xs font-medium text-emerald-800">Pay In</span>
                    <span className="block text-[9px] font-medium text-emerald-600/70 uppercase">Customer</span>
                  </div>
                </button>
                <button onClick={() => setPaymentModalMode('OUT')} className="flex items-center gap-2 p-2.5 bg-rose-50 border border-rose-100 rounded-xl hover:bg-rose-100 hover:border-rose-200 transition-colors group">
                  <div className="bg-rose-100 p-1.5 rounded-lg group-hover:scale-105 transition-transform">
                    <CreditCard className="w-4 h-4 text-rose-700" />
                  </div>
                  <div className="text-left">
                    <span className="block text-xs font-medium text-rose-800">Pay Out</span>
                    <span className="block text-[9px] font-medium text-rose-600/70 uppercase">Supplier</span>
                  </div>
                </button>
              </div>
            </div>

            {/* Bank & Cash Balances Widget */}
            <div className="mt-2 pt-3" style={{ borderTop: '0.5px solid var(--border)' }}>
              <h3 className="text-xs font-medium uppercase tracking-wider px-1 mb-2" style={{ color: 'var(--text-subtle)' }}>Fund Balances</h3>
              <div className="space-y-2">
                <div 
                    onClick={() => {
                      if (cashAccount) {
                        setSelectedKpi({ type: 'cash', label: 'Cash Transactions', bg: 'bg-emerald-100', color: 'text-emerald-700', icon: IndianRupee, accountId: cashAccount._id });
                      } else {
                        alert("⚠️ Please restart your backend server terminal!\n\nThe new auto-create logic needs the backend server to restart so it can create your default 'Main Cash' ledger.");
                      }
                    }}
                    className="flex items-center justify-between rounded-lg p-2 cursor-pointer transition-colors hover:opacity-80"
                    style={{ background: 'var(--bg-card)', border: '0.5px solid var(--border)' }}>
                    <div className="flex items-center gap-2">
                      <div className="bg-emerald-100 p-1.5 rounded-lg text-emerald-700">
                      <IndianRupee className="w-4 h-4" />
                    </div>
                    <span className="text-xs font-medium" style={{ color: 'var(--text)' }}>Cash in Hand</span>
                  </div>
                  <span className={`text-sm font-medium ${cashInHand < 0 ? 'text-red-600' : 'text-emerald-700'}`}>{renderAmount(cashInHand)}</span>
                </div>
                {cashAccounts.filter(c => c.name !== 'Cash').map(cash => (
                  <div key={cash._id}
                    onClick={() => setSelectedKpi({ type: 'cash', label: cash.name, bg: 'bg-emerald-100', color: 'text-emerald-700', icon: IndianRupee, accountId: cash._id })}
                    className="flex items-center justify-between rounded-lg p-2 cursor-pointer transition-colors hover:opacity-80"
                    style={{ background: 'var(--bg-card)', border: '0.5px solid var(--border)' }}>
                    <div className="flex items-center gap-2">
                      <div className="bg-emerald-100 p-1.5 rounded-lg text-emerald-700">
                        <IndianRupee className="w-4 h-4" />
                      </div>
                      <span className="text-xs font-medium" style={{ color: 'var(--text)' }}>{cash.name}</span>
                    </div>
                    <span className={`text-sm font-medium ${cash.currentBalance < 0 ? 'text-red-600' : 'text-emerald-700'}`}>{renderAmount(cash.currentBalance)}</span>
                  </div>
                ))}
                {banks.map(bank => (
                  <div key={bank._id} 
                    onClick={() => setSelectedKpi({ type: 'bank', label: bank.name || bank.bankName, bg: 'bg-sky-100', color: 'text-sky-700', icon: Wallet, accountId: bank._id })}
                    className="flex items-center justify-between rounded-lg p-2 cursor-pointer transition-colors hover:opacity-80"
                    style={{ background: 'var(--bg-card)', border: '0.5px solid var(--border)' }}>
                    <div className="flex items-center gap-2">
                      <div className="bg-sky-100 p-1.5 rounded-lg text-sky-700">
                        <Wallet className="w-4 h-4" />
                      </div>
                      <div className="flex flex-col min-w-0">
                        <span className="text-xs font-medium truncate max-w-[100px]" style={{ color: 'var(--text)' }}>{bank.name}</span>
                        {bank.accountNumber && <span className="text-[9px] truncate max-w-[100px]" style={{ color: 'var(--text-subtle)' }}>A/C: {bank.accountNumber}</span>}
                      </div>
                    </div>
                    <span className={`text-sm font-medium ${bank.currentBalance < 0 ? 'text-red-600' : 'text-sky-700'}`}>{renderAmount(bank.currentBalance)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

        </div>
      </main>
      {selectedKpi && <KpiModal kpi={selectedKpi} onClose={() => setSelectedKpi(null)} />}
      {paymentModalMode && (
        <QuickPaymentModal
          mode={paymentModalMode}
          initialEntity={payBillTarget?.customer || payBillTarget?.supplier}
          initialBill={payBillTarget}
          onSuccess={refreshDashboardDues}
          onClose={() => { setPaymentModalMode(null); setPayBillTarget(null); }}
        />
      )}
    </div>
  );
}

function KpiModal({ kpi, onClose }: { kpi: any; onClose: () => void }) {
  const router = useRouter();
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    let promise;

    if (['sales', 'received', 'outstanding'].includes(kpi.type)) {
      promise = invoicesApi.list({ limit: 500 }).then(res => res.data?.invoices || []);
    } else if (['purchases', 'paid'].includes(kpi.type)) {
      promise = purchasesApi.list({ limit: 500 }).then(res => res.data?.purchases || []);
    } else if (kpi.type === 'cash' || kpi.type === 'bank') {
      promise = accountsApi.getLedger(kpi.accountId).then(res => (res.data?.ledger || []).slice(-500).reverse());
    } else if (kpi.type === 'expenses') {
      promise = expensesApi.list({ limit: 500 }).then(res => res.data?.expenses || []);
    } else if (kpi.type === 'lowStock') {
      promise = inventoryApi.list({ lowStock: 'true', limit: 500 }).then(res => res.data?.inventory || []);
    } else {
      promise = Promise.resolve([]);
    }

    promise.then(resData => {
      if (active) { setData(resData); setLoading(false); }
    }).catch(() => {
      if (active) setLoading(false);
    });

    return () => { active = false; };
  }, [kpi.type]);

  const handleViewAll = () => {
    onClose();
    if (['sales', 'received', 'outstanding'].includes(kpi.type)) router.push('/dashboard/sales');
    else if (['purchases', 'paid'].includes(kpi.type)) router.push('/dashboard/purchases');
    else if (kpi.type === 'expenses') router.push('/dashboard/expenses');
    else if (kpi.type === 'lowStock') router.push('/dashboard/inventory');
    else if (kpi.type === 'cash' || kpi.type === 'bank') router.push('/dashboard/reports/accounts/cash-book');
  };

  const renderRow = (item: any, i: number) => {
    if (kpi.type === 'lowStock') {
      return (
        <div key={i} className="flex justify-between items-center py-2.5 border-b last:border-0 text-sm">
          <div><p className="font-semibold text-slate-800">{item.name}</p><p className="text-xs text-slate-500">SKU: {item.sku || 'N/A'}</p></div>
          <div className="text-right"><p className="font-bold text-red-600">{item.currentStock} left</p></div>
        </div>
      );
    } else if (kpi.type === 'expenses') {
      return (
        <div key={i} className="flex justify-between items-center py-2.5 border-b last:border-0 text-sm">
          <div><p className="font-semibold text-slate-800">{item.category}</p><p className="text-xs text-slate-500">{new Date(item.date).toLocaleDateString()}</p></div>
          <div className="text-right"><p className="font-bold text-slate-900">{fmtFull(item.totalWithTax)}</p></div>
        </div>
      );
    } else if (kpi.type === 'cash' || kpi.type === 'bank') {
      return (
        <div key={i} className="flex justify-between items-center py-2.5 border-b last:border-0 text-sm hover:bg-slate-50 transition-colors -mx-2 px-2 rounded-lg">
          <div className="flex-1 min-w-0 pr-4">
            <p className="font-semibold text-slate-800 truncate" title={item.description || item.particulars || item.voucherType || 'Transaction'}>
              {item.description || item.particulars || item.voucherType || 'Transaction'}
            </p>
            <p className="text-xs text-slate-500">{new Date(item.date).toLocaleDateString()}</p>
          </div>
          <div className="text-right whitespace-nowrap flex flex-col items-end">
            <div className="flex gap-4">
              <div className="w-20 text-right">
                {item.debit > 0 ? (
                  <p className="font-bold text-emerald-600">{fmtFull(item.debit)}</p>
                ) : <p className="text-slate-300">-</p>}
              </div>
              <div className="w-20 text-right">
                {item.credit > 0 ? (
                  <p className="font-bold text-red-600">{fmtFull(item.credit)}</p>
                ) : <p className="text-slate-300">-</p>}
              </div>
            </div>
            {item.closingBalance !== undefined && item.closingBalance !== null && (
              <p className="text-[10px] text-slate-500 font-medium mt-0.5">
                Bal: {fmtFull(Math.abs(item.closingBalance))} {item.closingBalance >= 0 ? 'Dr' : 'Cr'}
              </p>
            )}
          </div>
        </div>
      );
    } else {
      const billHref = item.invoiceNumber
        ? `/dashboard/sales/${item._id}/edit`
        : item.billNumber
          ? `/dashboard/purchases/${item._id}/edit`
          : null;
      return (
        <div key={i} className="flex justify-between items-center py-2.5 border-b last:border-0 text-sm">
          <div>
            {billHref ? (
              <Link href={billHref} onClick={onClose} className="font-semibold font-mono text-indigo-600 hover:text-indigo-800 hover:underline">
                {item.invoiceNumber || item.billNumber}
              </Link>
            ) : (
              <p className="font-semibold text-slate-800">{item.invoiceNumber || item.billNumber}</p>
            )}
            <p className="text-xs text-slate-500">
              {item.customerId?.name ? (
                <Link
                  href={`/dashboard/reports/customers/customer-360?customerId=${item.customerId?._id || item.customerId}`}
                  onClick={onClose}
                  className="hover:text-indigo-600 hover:underline font-medium"
                >
                  {item.customerId.name}
                </Link>
              ) : item.supplierId?.name ? (
                <Link
                  href={`/dashboard/reports/suppliers/supplier-360?supplierId=${item.supplierId?._id || item.supplierId}`}
                  onClick={onClose}
                  className="hover:text-indigo-600 hover:underline font-medium"
                >
                  {item.supplierId.name}
                </Link>
              ) : 'Walk-in'}
              {' • '}
              {new Date(item.invoiceDate || item.billDate).toLocaleDateString()}
            </p>
          </div>
          <div className="text-right">
            <p className="font-bold text-slate-900">{fmtFull(item.grandTotal)}</p>
            <p className={`text-[10px] font-bold uppercase tracking-wider ${item.status === 'paid' ? 'text-emerald-600' : item.status === 'partial' ? 'text-blue-600' : 'text-orange-600'}`}>{item.status}</p>
          </div>
        </div>
      );
    }
  };

  const Icon = kpi.icon;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4 animate-in fade-in duration-200" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200" onClick={e => e.stopPropagation()}>
        <div className="p-5 border-b border-slate-100 flex items-center gap-3">
          <div className={`w-10 h-10 rounded-xl ${kpi.bg} flex items-center justify-center`}>
             <Icon className={`w-5 h-5 ${kpi.color}`} />
          </div>
          <div>
            <h3 className="font-bold text-slate-900 text-lg leading-tight">{kpi.label}</h3>
            <p className="text-slate-500 text-xs font-medium mt-0.5">Recent related activity</p>
          </div>
        </div>
        <div className="p-5 min-h-[200px] max-h-[60vh] overflow-y-auto">
           {loading ? <div className="h-32 flex flex-col gap-2 items-center justify-center"><Loader2 className="w-6 h-6 text-indigo-500 animate-spin"/><p className="text-xs text-slate-500 font-medium tracking-wide animate-pulse">Loading details...</p></div> 
            : data.length === 0 ? <div className="h-32 flex flex-col gap-2 items-center justify-center text-slate-400"><FileText className="w-8 h-8 opacity-20" /><p className="text-sm font-medium">No recent records found.</p></div>
            : <div className="flex flex-col">
                {(kpi.type === 'cash' || kpi.type === 'bank') && (
                  <div className="flex justify-between items-center py-2 border-b-2 border-slate-100 mb-1 text-[10px] uppercase font-bold text-slate-400 tracking-wider sticky top-0 bg-white z-10 px-2 -mx-2">
                    <div className="flex-1">Particulars</div>
                    <div className="flex gap-4">
                      <div className="w-20 text-right text-emerald-600/70">Debit (In)</div>
                      <div className="w-20 text-right text-red-600/70">Credit (Out)</div>
                    </div>
                  </div>
                )}
                {data.map(renderRow)}
              </div>
           }
        </div>
        <div className="p-4 bg-slate-50 border-t border-slate-100 flex gap-3">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-xl font-bold text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 transition shadow-sm">Close</button>
          <button onClick={handleViewAll} className="flex-1 py-2.5 rounded-xl font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition shadow-sm shadow-indigo-200">View All Module</button>
        </div>
      </div>
    </div>
  )
}
