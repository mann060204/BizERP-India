'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Topbar from '../../../components/layout/Topbar';
import { remindersApi, customersApi, suppliersApi } from '../../../lib/erp-api';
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
} from 'lucide-react';
import toast from 'react-hot-toast';
import type { ReminderRecord } from '../../../components/layout/TopbarReminderPill';

type TabKey = 'today' | 'overdue' | 'upcoming' | 'pending' | 'done';

const CATEGORIES = ['Measurement', 'Follow-up', 'Payment', 'Delivery', 'Meeting', 'General'];

const RINGTONE_OPTIONS: { value: RingtoneStyle; label: string }[] = [
  { value: 'chime', label: 'Gentle Chime' },
  { value: 'bell', label: 'Classic Bell' },
  { value: 'alert', label: 'Loud Alert' },
];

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
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<TabKey>('today');
  const [search, setSearch] = useState('');

  const [customers, setCustomers] = useState<{ _id: string; name: string }[]>([]);
  const [suppliers, setSuppliers] = useState<{ _id: string; name: string }[]>([]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<{
    title: string;
    reminderDate: string;
    reminderTime: string;
    partyType: 'General' | 'Customer' | 'Supplier';
    partyName: string;
    category: string;
    ringtone: RingtoneStyle;
    notes: string;
  }>({
    title: '',
    reminderDate: getLocalYMD(),
    reminderTime: getDefaultTimeHHMM(),
    partyType: 'General',
    partyName: '',
    category: 'Measurement',
    ringtone: 'chime',
    notes: '',
  });

  const fetchAll = useCallback(async () => {
    try {
      const res = await remindersApi.list({ today: getLocalYMD() });
      setReminders(res.data.reminders || []);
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
      ringtone: 'chime',
      notes: '',
    });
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
      const payload = {
        title: form.title.trim(),
        reminderDate: form.reminderDate,
        reminderTime: form.reminderTime,
        partyType: form.partyType,
        partyName: form.partyName.trim(),
        category: form.category.trim() || 'General',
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
      partyType: (rem.partyType as 'General' | 'Customer' | 'Supplier') || 'General',
      partyName: rem.partyName || '',
      category: rem.category || 'General',
      ringtone: (rem.ringtone as RingtoneStyle) || 'chime',
      notes: rem.notes || '',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleDone = async (rem: ReminderRecord) => {
    const nextStatus = rem.status === 'done' ? 'pending' : 'done';
    try {
      await remindersApi.markDone(rem._id, nextStatus);
      toast.success(nextStatus === 'done' ? 'Reminder marked done' : 'Reminder reopened');
      await fetchAll();
      window.dispatchEvent(new Event('erp:refresh-reminders'));
    } catch {
      toast.error('Failed to update status');
    }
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
    try {
      await remindersApi.delete(id);
      toast.success('Reminder deleted');
      if (editingId === id) resetForm();
      await fetchAll();
      window.dispatchEvent(new Event('erp:refresh-reminders'));
    } catch {
      toast.error('Failed to delete reminder');
    }
  };

  const todayYMD = getLocalYMD();

  const { todayList, overdueList, upcomingList, pendingList, doneList } = useMemo(() => {
    const todayItems: ReminderRecord[] = [];
    const overdueItems: ReminderRecord[] = [];
    const upcomingItems: ReminderRecord[] = [];
    const pendingItems: ReminderRecord[] = [];
    const doneItems: ReminderRecord[] = [];

    for (const r of reminders) {
      if (r.status === 'done') {
        doneItems.push(r);
        continue;
      }
      pendingItems.push(r);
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
      pendingList: pendingItems,
      doneList: doneItems,
    };
  }, [reminders, todayYMD]);

  const currentTabList = useMemo(() => {
    const base =
      activeTab === 'today'
        ? todayList
        : activeTab === 'overdue'
          ? overdueList
          : activeTab === 'upcoming'
            ? upcomingList
            : activeTab === 'pending'
              ? pendingList
              : doneList;

    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter((r) =>
      `${r.title} ${r.partyName || ''} ${r.category || ''} ${r.notes || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [activeTab, todayList, overdueList, upcomingList, pendingList, doneList, search]);

  const partySuggestions = form.partyType === 'Customer' ? customers : suppliers;

  return (
    <div className="flex flex-col min-h-screen bg-[#f8fafc]">
      <Topbar title="Reminders" />

      <div className="p-6 space-y-6 max-w-6xl w-full mx-auto">
        {/* KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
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
                  {editingId ? 'Edit Reminder' : 'Schedule New Reminder'}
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

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-5">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Reminder Title *
              </label>
              <input
                type="text"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="e.g. Anand Sharma - Measurement"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Date *</label>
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
              <label className="block text-xs font-semibold text-slate-700 mb-1">Party Type</label>
              <select
                value={form.partyType}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    partyType: e.target.value as 'General' | 'Customer' | 'Supplier',
                  }))
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-amber-400"
              >
                <option value="General">General</option>
                <option value="Customer">Customer</option>
                <option value="Supplier">Supplier</option>
              </select>
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Party / Contact Name
              </label>
              <input
                type="text"
                list="reminder-party-options"
                value={form.partyName}
                onChange={(e) => setForm((f) => ({ ...f, partyName: e.target.value }))}
                placeholder={
                  form.partyType === 'General'
                    ? 'Optional person or firm'
                    : `Search ${form.partyType.toLowerCase()}...`
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-amber-400"
              />
              {form.partyType !== 'General' && (
                <datalist id="reminder-party-options">
                  {partySuggestions.map((p) => (
                    <option key={p._id} value={p.name} />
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
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
              <input
                type="text"
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                placeholder="Optional site address / details..."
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
                  { key: 'overdue', label: `Overdue (${overdueList.length})` },
                  { key: 'upcoming', label: `Upcoming (${upcomingList.length})` },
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
                placeholder="Search reminders..."
                className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>

          {loading ? (
            <div className="flex justify-center py-16">
              <Loader2 className="w-7 h-7 animate-spin text-amber-600" />
            </div>
          ) : currentTabList.length === 0 ? (
            <div className="p-12 text-center">
              <BellRing className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <p className="text-sm font-semibold text-slate-700">No reminders in this view</p>
              <p className="text-xs text-slate-500 mt-1">
                Schedule a reminder above with your preferred date, time, and ringtone.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {currentTabList.map((rem) => {
                const isDone = rem.status === 'done';
                const isToday = !isDone && rem.reminderDate === todayYMD;
                const isOverdue = !isDone && rem.reminderDate < todayYMD;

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
                              ) : (
                                <User className="w-3.5 h-3.5 text-slate-400" />
                              )}
                              {rem.partyType && rem.partyType !== 'General'
                                ? `${rem.partyType}: ${rem.partyName}`
                                : rem.partyName}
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
