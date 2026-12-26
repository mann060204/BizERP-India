'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Topbar from '../../../components/layout/Topbar';
import { remindersApi, customersApi, suppliersApi, quotationConversionApi } from '../../../lib/erp-api';
import {
  playReminderRingtone,
  getLocalYMD,
  formatTime12h,
  RingtoneStyle,
} from '../../../lib/ringtone';
import {
  BellRing,
  Plus,
  Check,
  RotateCcw,
  Trash2,
  Edit2,
  Volume2,
  Clock,
  Calendar,
  Search,
  Loader2,
  User,
  Truck,
  Tag,
  X,
  Zap,
  Flame,
  Droplets,
  Wifi,
  Home,
  Landmark,
  Smartphone,
  Receipt,
  Repeat,
  IndianRupee,
} from 'lucide-react';
import toast from 'react-hot-toast';
import type { ReminderRecord } from '../../../components/layout/TopbarReminderPill';
import { useDebouncedValue } from '../../../hooks/useDebouncedSearch';
import { useOptimisticMutation } from '../../../hooks/useOptimisticMutation';
import { TableSkeleton } from '../../../components/ui/Skeleton';
import EmptyState from '../../../components/ui/EmptyState';

type TabKey = 'today' | 'overdue' | 'upcoming' | 'bills' | 'quotations' | 'pending' | 'done';
type PartyType = 'General' | 'Customer' | 'Supplier' | 'Bill';
type RecurrenceType = 'none' | 'monthly' | 'quarterly' | 'yearly';

interface PendingQuotationFollowUp {
  _id: string;
  quotationNumber: string;
  quotationDate: string;
  customerName: string;
  grandTotal: number;
  salesperson: string;
  pendingDays: number;
  followUpDate?: string;
  followUpStatus?: string;
  followUpRemarks?: string;
}

const BILL_CATEGORIES = [
  'Electricity Bill',
  'Gas Bill',
  'Water Bill',
  'Internet / Wi-Fi',
  'Phone / Mobile',
  'Shop / Office Rent',
  'Loan / EMI',
  'Insurance',
  'GST / Tax',
  'Maintenance',
  'Salary',
  'Credit Card',
  'Subscription',
  'Other Bill',
];

const GENERAL_CATEGORIES = [
  'Measurement',
  'Follow-up',
  'Payment',
  'Delivery',
  'Meeting',
  'General',
];

const ALL_CATEGORIES = [...BILL_CATEGORIES, ...GENERAL_CATEGORIES];

const BILL_PRESETS: {
  label: string;
  title: string;
  category: string;
  recurrence: RecurrenceType;
  icon: typeof Zap;
}[] = [
  { label: 'Electricity Bill', title: 'Electricity Bill Payment', category: 'Electricity Bill', recurrence: 'monthly', icon: Zap },
  { label: 'Gas Bill', title: 'Gas Bill Payment', category: 'Gas Bill', recurrence: 'monthly', icon: Flame },
  { label: 'Water Bill', title: 'Water Bill Payment', category: 'Water Bill', recurrence: 'monthly', icon: Droplets },
  { label: 'Internet / Wi-Fi', title: 'Internet / Wi-Fi Bill', category: 'Internet / Wi-Fi', recurrence: 'monthly', icon: Wifi },
  { label: 'Mobile / Phone', title: 'Phone / Mobile Recharge', category: 'Phone / Mobile', recurrence: 'monthly', icon: Smartphone },
  { label: 'Rent', title: 'Shop / Office Rent', category: 'Shop / Office Rent', recurrence: 'monthly', icon: Home },
  { label: 'Loan / EMI', title: 'Loan / EMI Payment', category: 'Loan / EMI', recurrence: 'monthly', icon: Landmark },
  { label: 'GST / Tax', title: 'GST / Tax Filing & Payment', category: 'GST / Tax', recurrence: 'monthly', icon: Receipt },
];

const COMMON_BILLERS = [
  'Torrent Power',
  'MSEB / Mahavitaran',
  'Tata Power',
  'Adani Electricity',
  'DGVCL / MGVCL / UGVCL / PGVCL',
  'Adani Gas',
  'Gujarat Gas',
  'Mahanagar Gas (MGL)',
  'Indraprastha Gas (IGL)',
  'HP Gas / Bharat Gas / Indane',
  'JioFiber',
  'Airtel Xstream',
  'BSNL',
  'Municipal Water Board',
];

const RINGTONE_OPTIONS: { value: RingtoneStyle; label: string }[] = [
  { value: 'chime', label: 'Gentle Chime' },
  { value: 'bell', label: 'Classic Bell' },
  { value: 'alert', label: 'Loud Alert' },
];

const RECURRENCE_LABELS: Record<RecurrenceType, string> = {
  none: 'One-time',
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  yearly: 'Yearly',
};

function getDefaultTimeHHMM(): string {
  const d = new Date();
  d.setMinutes(d.getMinutes() + 15);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function addMinutesToSchedule(dateYMD: string, timeHHMM: string, deltaMinutes: number) {
  const [y, m, d] = dateYMD.split('-').map(Number);
  const [hh, mm] = timeHHMM.split(':').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1, hh || 0, (mm || 0) + deltaMinutes);
  const ny = dt.getFullYear();
  const nm = String(dt.getMonth() + 1).padStart(2, '0');
  const nd = String(dt.getDate()).padStart(2, '0');
  const nh = String(dt.getHours()).padStart(2, '0');
  const nmin = String(dt.getMinutes()).padStart(2, '0');
  return { reminderDate: `${ny}-${nm}-${nd}`, reminderTime: `${nh}:${nmin}` };
}

export default function RemindersPage() {
  const [reminders, setReminders] = useState<ReminderRecord[]>([]);
  const [pendingQuotationFollowUps, setPendingQuotationFollowUps] = useState<PendingQuotationFollowUp[]>([]);
  const [followUpDates, setFollowUpDates] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<TabKey>('today');
  const [search, setSearch] = useState('');
  const { debouncedValue: debouncedSearch } = useDebouncedValue(search, 300);
  const { runOptimistic } = useOptimisticMutation();

  const [customers, setCustomers] = useState<{ _id: string; name: string }[]>([]);
  const [suppliers, setSuppliers] = useState<{ _id: string; name: string }[]>([]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<{
    title: string;
    reminderDate: string;
    reminderTime: string;
    partyType: PartyType;
    partyName: string;
    category: string;
    amount: string;
    consumerNo: string;
    recurrence: RecurrenceType;
    ringtone: RingtoneStyle;
    notes: string;
  }>({
    title: '',
    reminderDate: getLocalYMD(),
    reminderTime: getDefaultTimeHHMM(),
    partyType: 'General',
    partyName: '',
    category: 'Measurement',
    amount: '',
    consumerNo: '',
    recurrence: 'none',
    ringtone: 'chime',
    notes: '',
  });

  const fetchAll = useCallback(async () => {
    try {
      const [res, qRes] = await Promise.all([
        remindersApi.list({ today: getLocalYMD() }),
        quotationConversionApi.pendingFollowUps({ minDays: 7 }).catch(() => ({ items: [] })),
      ]);
      setReminders(res.data.reminders || []);
      setPendingQuotationFollowUps(qRes?.items || []);
    } catch {
      toast.error('Failed to load reminders');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
    const onRefresh = () => fetchAll();
    window.addEventListener('erp:refresh-reminders', onRefresh);
    return () => window.removeEventListener('erp:refresh-reminders', onRefresh);
  }, [fetchAll]);

  useEffect(() => {
    customersApi
      .list({ limit: 300 })
      .then((res: any) => setCustomers(res.data?.customers || []))
      .catch(() => {});
    suppliersApi
      .list({ limit: 300 })
      .then((res: any) => setSuppliers(res.data?.suppliers || []))
      .catch(() => {});
  }, []);

  const resetForm = () => {
    setEditingId(null);
    setForm({
      title: '',
      reminderDate: getLocalYMD(),
      reminderTime: getDefaultTimeHHMM(),
      partyType: 'General',
      partyName: '',
      category: 'Measurement',
      amount: '',
      consumerNo: '',
      recurrence: 'none',
      ringtone: 'chime',
      notes: '',
    });
  };

  const applyBillPreset = (preset: (typeof BILL_PRESETS)[number]) => {
    setForm((f) => ({
      ...f,
      partyType: 'Bill',
      category: preset.category,
      recurrence: preset.recurrence,
      title: preset.title,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      toast.error('Please enter a reminder title');
      return;
    }
    if (!form.reminderDate || !form.reminderTime) {
      toast.error('Please select date and time');
      return;
    }

    setSaving(true);
    try {
      const numericAmount = form.amount.trim() ? Number(form.amount) : undefined;
      const payload = {
        title: form.title.trim(),
        reminderDate: form.reminderDate,
        reminderTime: form.reminderTime,
        partyType: form.partyType,
        partyName: form.partyName.trim(),
        category: form.category.trim() || 'General',
        amount: numericAmount && numericAmount > 0 ? numericAmount : undefined,
        consumerNo: form.consumerNo.trim(),
        recurrence: form.recurrence,
        ringtone: form.ringtone,
        notes: form.notes.trim(),
      };

      if (editingId) {
        await remindersApi.update(editingId, payload);
        toast.success('Reminder updated');
      } else {
        await remindersApi.create(payload);
        toast.success('Reminder added');
      }

      resetForm();
      await fetchAll();
      window.dispatchEvent(new Event('erp:refresh-reminders'));
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to save reminder');
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (rem: ReminderRecord) => {
    setEditingId(rem._id);
    setForm({
      title: rem.title || '',
      reminderDate: rem.reminderDate || getLocalYMD(),
      reminderTime: rem.reminderTime || '12:00',
      partyType: (rem.partyType as PartyType) || 'General',
      partyName: rem.partyName || '',
      category: rem.category || 'General',
      amount: rem.amount && rem.amount > 0 ? String(rem.amount) : '',
      consumerNo: rem.consumerNo || '',
      recurrence: (rem.recurrence as RecurrenceType) || 'none',
      ringtone: (rem.ringtone as RingtoneStyle) || 'chime',
      notes: rem.notes || '',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleDone = async (rem: ReminderRecord) => {
    const nextStatus: 'pending' | 'done' = rem.status === 'done' ? 'pending' : 'done';
    await runOptimistic({
      key: `toggle-rem-${rem._id}`,
      getSnapshot: () => reminders,
      applyOptimistic: () =>
        setReminders((prev) =>
          prev.map((r) => (r._id === rem._id ? { ...r, status: nextStatus } : r))
        ),
      rollback: (prev) => setReminders(prev),
      request: () => remindersApi.markDone(rem._id, nextStatus),
      onSuccess: (res) => {
        const nextRem = res.data?.nextReminder;
        if (nextStatus === 'done' && nextRem?.reminderDate) {
          toast.success(`Next recurring reminder set for ${nextRem.reminderDate}`);
        }
        void fetchAll();
        window.dispatchEvent(new Event('erp:refresh-reminders'));
      },
      successMessage: nextStatus === 'done' ? 'Reminder marked done' : 'Reminder reopened',
      errorMessage: 'Failed to update reminder status',
    });
  };

  const handleSnooze15m = async (rem: ReminderRecord) => {
    const nowYMD = getLocalYMD();
    const nowHHMM = `${String(new Date().getHours()).padStart(2, '0')}:${String(
      new Date().getMinutes()
    ).padStart(2, '0')}`;
    const baseDate = rem.reminderDate < nowYMD ? nowYMD : rem.reminderDate;
    const baseTime =
      baseDate === nowYMD && rem.reminderTime < nowHHMM ? nowHHMM : rem.reminderTime;
    const next = addMinutesToSchedule(baseDate, baseTime, 15);

    try {
      await remindersApi.update(rem._id, {
        reminderDate: next.reminderDate,
        reminderTime: next.reminderTime,
        status: 'pending',
      });
      toast.success(`Snoozed to ${next.reminderDate} ${formatTime12h(next.reminderTime)}`);
      await fetchAll();
      window.dispatchEvent(new Event('erp:refresh-reminders'));
    } catch {
      toast.error('Failed to snooze reminder');
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this reminder?')) return;
    await runOptimistic({
      key: `delete-rem-${id}`,
      getSnapshot: () => reminders,
      applyOptimistic: () => {
        setReminders((prev) => prev.filter((r) => r._id !== id));
        if (editingId === id) resetForm();
      },
      rollback: (prev) => setReminders(prev),
      request: () => remindersApi.delete(id),
      onSuccess: () => {
        window.dispatchEvent(new Event('erp:refresh-reminders'));
      },
      successMessage: 'Reminder deleted',
      errorMessage: 'Failed to delete reminder',
    });
  };

  const handleScheduleQuotationFollowUp = async (qId: string, markCompleted = false) => {
    const chosenDate = followUpDates[qId] || getLocalYMD();
    try {
      await quotationConversionApi.scheduleFollowUp(qId, {
        followUpDate: markCompleted ? undefined : chosenDate,
        markCompleted,
      });
      toast.success(markCompleted ? 'Quotation follow-up marked completed' : 'Follow-up date saved');
      await fetchAll();
      window.dispatchEvent(new Event('erp:refresh-reminders'));
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to update quotation follow-up');
    }
  };

  const todayYMD = getLocalYMD();

  const { todayList, overdueList, upcomingList, billList, pendingList, doneList } = useMemo(() => {
    const todayItems: ReminderRecord[] = [];
    const overdueItems: ReminderRecord[] = [];
    const upcomingItems: ReminderRecord[] = [];
    const billItems: ReminderRecord[] = [];
    const pendingItems: ReminderRecord[] = [];
    const doneItems: ReminderRecord[] = [];

    for (const r of reminders) {
      if (r.status === 'done') {
        doneItems.push(r);
        continue;
      }
      pendingItems.push(r);
      if (r.partyType === 'Bill' || BILL_CATEGORIES.includes(r.category || '')) {
        billItems.push(r);
      }
      if (r.reminderDate === todayYMD) {
        todayItems.push(r);
      } else if (r.reminderDate < todayYMD) {
        overdueItems.push(r);
      } else {
        upcomingItems.push(r);
      }
    }

    return {
      todayList: todayItems,
      overdueList: overdueItems,
      upcomingList: upcomingItems,
      billList: billItems,
      pendingList: pendingItems,
      doneList: doneItems,
    };
  }, [reminders, todayYMD]);

  const filteredPendingQuotations = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return pendingQuotationFollowUps;
    return pendingQuotationFollowUps.filter((item) =>
      `${item.quotationNumber} ${item.customerName} ${item.salesperson}`
        .toLowerCase()
        .includes(q)
    );
  }, [pendingQuotationFollowUps, search]);

  const currentTabList = useMemo(() => {
    const base =
      activeTab === 'today'
        ? todayList
        : activeTab === 'overdue'
          ? overdueList
          : activeTab === 'upcoming'
            ? upcomingList
            : activeTab === 'bills'
              ? billList
              : activeTab === 'pending'
                ? pendingList
                : doneList;

    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter((r) =>
      `${r.title} ${r.partyName || ''} ${r.category || ''} ${r.consumerNo || ''} ${r.notes || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [activeTab, todayList, overdueList, upcomingList, billList, pendingList, doneList, search]);

  const partySuggestions =
    form.partyType === 'Customer'
      ? customers.map((c) => c.name)
      : form.partyType === 'Supplier'
        ? suppliers.map((s) => s.name)
        : form.partyType === 'Bill'
          ? COMMON_BILLERS
          : [];

  return (
    <div className="flex flex-col min-h-screen bg-[#f8fafc]">
      <Topbar title="Reminders" />

      <div className="p-6 space-y-6 max-w-6xl w-full mx-auto">
        {/* KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <button
            type="button"
            onClick={() => setActiveTab('today')}
            className={`text-left rounded-2xl p-4 border transition-all bg-white shadow-sm ${
              activeTab === 'today'
                ? 'border-amber-400 ring-2 ring-amber-200/70'
                : 'border-slate-200 hover:border-amber-300'
            }`}
          >
            <p className="text-xs font-semibold uppercase tracking-wider text-amber-700">
              Today&apos;s Active
            </p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{todayList.length}</p>
            <p className="text-[11px] text-slate-500 mt-0.5">Shown in topbar all day</p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('bills')}
            className={`text-left rounded-2xl p-4 border transition-all bg-white shadow-sm ${
              activeTab === 'bills'
                ? 'border-orange-400 ring-2 ring-orange-200/70'
                : 'border-slate-200 hover:border-orange-300'
            }`}
          >
            <p className="text-xs font-semibold uppercase tracking-wider text-orange-600">
              Bill Payments
            </p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{billList.length}</p>
            <p className="text-[11px] text-slate-500 mt-0.5">Electricity, Gas, Rent, EMI</p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('overdue')}
            className={`text-left rounded-2xl p-4 border transition-all bg-white shadow-sm ${
              activeTab === 'overdue'
                ? 'border-red-400 ring-2 ring-red-200/70'
                : 'border-slate-200 hover:border-red-300'
            }`}
          >
            <p className="text-xs font-semibold uppercase tracking-wider text-red-600">
              Pending / Overdue
            </p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{overdueList.length}</p>
            <p className="text-[11px] text-slate-500 mt-0.5">Not yet marked Done</p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('upcoming')}
            className={`text-left rounded-2xl p-4 border transition-all bg-white shadow-sm ${
              activeTab === 'upcoming'
                ? 'border-indigo-400 ring-2 ring-indigo-200/70'
                : 'border-slate-200 hover:border-indigo-300'
            }`}
          >
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
              Upcoming
            </p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{upcomingList.length}</p>
            <p className="text-[11px] text-slate-500 mt-0.5">Future scheduled dates</p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('done')}
            className={`text-left rounded-2xl p-4 border transition-all bg-white shadow-sm ${
              activeTab === 'done'
                ? 'border-emerald-400 ring-2 ring-emerald-200/70'
                : 'border-slate-200 hover:border-emerald-300'
            }`}
          >
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-600">
              Completed
            </p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{doneList.length}</p>
            <p className="text-[11px] text-slate-500 mt-0.5">Finished reminders</p>
          </button>
        </div>

        {/* Add / Edit Reminder Card */}
        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                <BellRing className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  {editingId ? 'Edit Reminder' : 'Schedule New Reminder or Bill Payment'}
                </h2>
                <p className="text-xs text-slate-500">
                  Plays the selected ringtone at exact date &amp; time and stays in the top bar all
                  day until marked Done.
                </p>
              </div>
            </div>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 px-2.5 py-1 rounded-lg border border-slate-200"
              >
                <X className="w-3.5 h-3.5" /> Cancel Edit
              </button>
            )}
          </div>

          {/* Quick Bill Payment Presets */}
          <div className="pt-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
              Quick Bill Payment Presets
            </p>
            <div className="flex flex-wrap gap-1.5">
              {BILL_PRESETS.map((preset) => {
                const Icon = preset.icon;
                const isSelected =
                  form.partyType === 'Bill' && form.category === preset.category;
                return (
                  <button
                    key={preset.category}
                    type="button"
                    onClick={() => applyBillPreset(preset)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                      isSelected
                        ? 'bg-amber-100 border-amber-400 text-amber-900'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-amber-50 hover:border-amber-300'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 text-amber-600" />
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-5">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Reminder / Bill Title *
              </label>
              <input
                type="text"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="e.g. Anand Sharma - Measurement or Electricity Bill Payment"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Due Date *</label>
              <input
                type="date"
                value={form.reminderDate}
                onChange={(e) => setForm((f) => ({ ...f, reminderDate: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Time *</label>
              <input
                type="time"
                value={form.reminderTime}
                onChange={(e) => setForm((f) => ({ ...f, reminderTime: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Ringtone</label>
              <div className="flex items-center gap-1.5">
                <select
                  value={form.ringtone}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, ringtone: e.target.value as RingtoneStyle }))
                  }
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-amber-400"
                >
                  {RINGTONE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => playReminderRingtone(form.ringtone)}
                  className="px-2.5 py-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 text-xs font-semibold inline-flex items-center gap-1"
                  title="Test selected ringtone"
                >
                  <Volume2 className="w-4 h-4" /> Test
                </button>
              </div>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Type</label>
              <select
                value={form.partyType}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    partyType: e.target.value as PartyType,
                  }))
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-amber-400"
              >
                <option value="General">General</option>
                <option value="Bill">Bill / Utility</option>
                <option value="Customer">Customer</option>
                <option value="Supplier">Supplier</option>
              </select>
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {form.partyType === 'Bill' ? 'Provider / Biller Name' : 'Party / Contact Name'}
              </label>
              <input
                type="text"
                list="reminder-party-options"
                value={form.partyName}
                onChange={(e) => setForm((f) => ({ ...f, partyName: e.target.value }))}
                placeholder={
                  form.partyType === 'Bill'
                    ? 'e.g. Torrent Power, Adani Gas'
                    : form.partyType === 'General'
                      ? 'Optional person or firm'
                      : `Search ${form.partyType.toLowerCase()}...`
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-amber-400"
              />
              {partySuggestions.length > 0 && (
                <datalist id="reminder-party-options">
                  {partySuggestions.map((name, idx) => (
                    <option key={`${name}-${idx}`} value={name} />
                  ))}
                </datalist>
              )}
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
              <select
                value={form.category}
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-amber-400"
              >
                <optgroup label="Bill Payments">
                  {BILL_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="General & Business">
                  {GENERAL_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Bill Amount (₹)
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={form.amount}
                onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
                placeholder="Optional e.g. 2450"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Consumer / Account No.
              </label>
              <input
                type="text"
                value={form.consumerNo}
                onChange={(e) => setForm((f) => ({ ...f, consumerNo: e.target.value }))}
                placeholder="Optional Meter / Policy / ID"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Repeat</label>
              <select
                value={form.recurrence}
                onChange={(e) =>
                  setForm((f) => ({ ...f, recurrence: e.target.value as RecurrenceType }))
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-amber-400"
              >
                <option value="none">One-time</option>
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="yearly">Yearly</option>
              </select>
            </div>

            <div className="md:col-span-8">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
              <input
                type="text"
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                placeholder="Optional site address, UPI / portal note, or details..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="md:col-span-2 flex items-end">
              <button
                type="submit"
                disabled={saving}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-sm font-bold shadow-sm transition"
              >
                {saving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                {editingId ? 'Update' : 'Add Reminder'}
              </button>
            </div>
          </div>
        </form>

        {/* Filter Tabs & List */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { key: 'today', label: `Today (${todayList.length})` },
                  { key: 'bills', label: `Bills & Utilities (${billList.length})` },
                  { key: 'overdue', label: `Overdue (${overdueList.length})` },
                  { key: 'upcoming', label: `Upcoming (${upcomingList.length})` },
                  { key: 'quotations', label: `Quotation Follow-Ups (>7d) (${pendingQuotationFollowUps.length})` },
                  { key: 'pending', label: `All Pending (${pendingList.length})` },
                  { key: 'done', label: `Completed (${doneList.length})` },
                ] as { key: TabKey; label: string }[]
              ).map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setActiveTab(t.key)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                    activeTab === t.key
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="relative w-full md:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, biller, consumer no..."
                className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>

          {loading ? (
            <div className="p-4">
              <TableSkeleton rows={5} cols={4} withAvatar={false} />
            </div>
          ) : activeTab === 'quotations' ? (
            filteredPendingQuotations.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  variant={debouncedSearch.trim() ? 'no-search' : 'no-data'}
                  icon={BellRing}
                  compact
                  title={debouncedSearch.trim() ? "We couldn't find matching quotation follow-ups." : 'No pending quotations older than 7 days'}
                  description="Pending quotations automatically appear here when awaiting follow-up for more than 7 days."
                  actionLabel={debouncedSearch.trim() ? 'Clear Search' : undefined}
                  onAction={debouncedSearch.trim() ? () => setSearch('') : undefined}
                />
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredPendingQuotations.map((q) => {
                  const dateVal =
                    followUpDates[q._id] ??
                    (q.followUpDate ? String(q.followUpDate).slice(0, 10) : getLocalYMD());
                  return (
                    <div
                      key={q._id}
                      className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-amber-50/30 hover:bg-amber-50/60 transition-colors"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-slate-900">{q.customerName}</span>
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                            {q.quotationNumber}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-orange-50 text-orange-700 border border-orange-200">
                            {q.pendingDays} days pending
                          </span>
                          {q.followUpStatus === 'Completed' && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Follow-up Completed
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                          <span>Date: {new Date(q.quotationDate).toLocaleDateString('en-IN')}</span>
                          <span>Amount: <strong className="text-slate-900">₹{Number(q.grandTotal || 0).toLocaleString('en-IN')}</strong></span>
                          <span>Salesperson: <strong>{q.salesperson || 'Unassigned'}</strong></span>
                          {q.followUpDate && (
                            <span className="text-amber-700 font-semibold">
                              Next Follow-up: {new Date(q.followUpDate).toLocaleDateString('en-IN')}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="date"
                          value={dateVal}
                          onChange={(e) =>
                            setFollowUpDates((prev) => ({ ...prev, [q._id]: e.target.value }))
                          }
                          className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs text-slate-900 bg-white"
                        />
                        <button
                          type="button"
                          onClick={() => handleScheduleQuotationFollowUp(q._id, false)}
                          className="px-3 py-1.5 rounded-xl bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 transition"
                        >
                          {q.followUpDate ? 'Reschedule' : 'Schedule Follow-up'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleScheduleQuotationFollowUp(q._id, true)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition"
                        >
                          <Check className="w-3.5 h-3.5" /> Completed
                        </button>
                        <a
                          href={`/dashboard/quotations/${q._id}/edit`}
                          className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
                        >
                          Open Quote
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : currentTabList.length === 0 ? (
            <div className="p-6">
              <EmptyState
                variant={debouncedSearch.trim() ? 'no-search' : 'no-data'}
                icon={BellRing}
                compact
                title={debouncedSearch.trim() ? "We couldn't find any matching reminders." : 'No reminders in this view'}
                description="Pick a bill preset or schedule a reminder above with your date, time, and ringtone."
                actionLabel={debouncedSearch.trim() ? 'Clear Search' : undefined}
                onAction={debouncedSearch.trim() ? () => setSearch('') : undefined}
              />
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {currentTabList.map((rem) => {
                const isDone = rem.status === 'done';
                const isToday = !isDone && rem.reminderDate === todayYMD;
                const isOverdue = !isDone && rem.reminderDate < todayYMD;
                const isBill =
                  rem.partyType === 'Bill' || BILL_CATEGORIES.includes(rem.category || '');
                const rec = (rem.recurrence || 'none') as RecurrenceType;

                return (
                  <div
                    key={rem._id}
                    className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                      isToday
                        ? 'bg-amber-50/40 hover:bg-amber-50/70'
                        : isOverdue
                          ? 'bg-red-50/30 hover:bg-red-50/50'
                          : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => handleToggleDone(rem)}
                        className={`mt-0.5 w-6 h-6 rounded-full border-2 flex items-center justify-center flex-shrink-0 transition-colors ${
                          isDone
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-slate-300 hover:border-emerald-500 text-transparent hover:text-emerald-500'
                        }`}
                        title={isDone ? 'Reopen reminder' : 'Mark as Done'}
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>

                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-sm font-bold ${
                              isDone ? 'line-through text-slate-400' : 'text-slate-900'
                            }`}
                          >
                            {rem.title}
                          </span>

                          {isBill && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-100 text-orange-800 border border-orange-200">
                              <Receipt className="w-3 h-3" /> Bill
                            </span>
                          )}
                          {rem.amount && rem.amount > 0 ? (
                            <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-800 border border-slate-200">
                              <IndianRupee className="w-2.5 h-2.5" />
                              {rem.amount.toLocaleString('en-IN')}
                            </span>
                          ) : null}
                          {rec !== 'none' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                              <Repeat className="w-2.5 h-2.5" />
                              {RECURRENCE_LABELS[rec]}
                            </span>
                          )}
                          {isToday && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                              Today
                            </span>
                          )}
                          {isOverdue && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-700 border border-red-200">
                              Pending
                            </span>
                          )}
                          {isDone && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 border border-emerald-200">
                              Done
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                          <span className="inline-flex items-center gap-1 font-medium">
                            <Calendar className="w-3.5 h-3.5 text-slate-400" />
                            {rem.reminderDate}
                          </span>
                          <span className="inline-flex items-center gap-1 font-semibold text-amber-800">
                            <Clock className="w-3.5 h-3.5 text-amber-600" />
                            {formatTime12h(rem.reminderTime)}
                          </span>
                          {rem.partyName && (
                            <span className="inline-flex items-center gap-1">
                              {rem.partyType === 'Supplier' ? (
                                <Truck className="w-3.5 h-3.5 text-slate-400" />
                              ) : rem.partyType === 'Bill' ? (
                                <Receipt className="w-3.5 h-3.5 text-orange-500" />
                              ) : (
                                <User className="w-3.5 h-3.5 text-slate-400" />
                              )}
                              {rem.partyType === 'Bill'
                                ? `Biller: ${rem.partyName}`
                                : rem.partyType && rem.partyType !== 'General'
                                  ? `${rem.partyType}: ${rem.partyName}`
                                  : rem.partyName}
                            </span>
                          )}
                          {rem.consumerNo && (
                            <span className="text-xs font-mono bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">
                              No: {rem.consumerNo}
                            </span>
                          )}
                          {rem.category && (
                            <span className="inline-flex items-center gap-1">
                              <Tag className="w-3.5 h-3.5 text-slate-400" />
                              {rem.category}
                            </span>
                          )}
                        </div>

                        {rem.notes && (
                          <p className="text-xs text-slate-500 line-clamp-2">{rem.notes}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 flex-shrink-0 pl-9 sm:pl-0">
                      <button
                        type="button"
                        onClick={() => playReminderRingtone(rem.ringtone || 'chime')}
                        className="p-2 rounded-xl border border-slate-200 text-amber-700 hover:bg-amber-50 transition"
                        title={`Play ringtone (${rem.ringtone || 'chime'})`}
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>

                      {!isDone && (
                        <button
                          type="button"
                          onClick={() => handleSnooze15m(rem)}
                          className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
                          title="Snooze 15 minutes"
                        >
                          +15m
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleToggleDone(rem)}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                          isDone
                            ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                            : 'bg-emerald-600 text-white hover:bg-emerald-700'
                        }`}
                      >
                        {isDone ? (
                          <>
                            <RotateCcw className="w-3.5 h-3.5" /> Reopen
                          </>
                        ) : (
                          <>
                            <Check className="w-3.5 h-3.5" /> Done
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => startEdit(rem)}
                        className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 transition"
                        title="Edit"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDelete(rem._id)}
                        className="p-2 rounded-xl border border-slate-200 text-red-600 hover:bg-red-50 transition"
                        title="Delete"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
