'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BellRing, Volume2, VolumeX, Check, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { remindersApi } from '../../lib/erp-api';
import {
  playReminderRingtone,
  getLocalYMD,
  getLocalHHMM,
  formatTime12h,
  RingtoneStyle,
} from '../../lib/ringtone';

export interface ReminderRecord {
  _id: string;
  title: string;
  reminderDate: string;
  reminderTime: string;
  partyType?: 'Customer' | 'Supplier' | 'Bill' | 'General';
  partyName?: string;
  category?: string;
  amount?: number;
  consumerNo?: string;
  recurrence?: 'none' | 'monthly' | 'quarterly' | 'yearly';
  notes?: string;
  ringtone?: RingtoneStyle;
  status: 'pending' | 'done';
  completedAt?: string;
}

const formatDisplayTitle = (r: ReminderRecord): string => {
  const party = (r.partyName || '').trim();
  const title = (r.title || '').trim();
  let base = title || party || 'Reminder';
  if (party && !title.toLowerCase().includes(party.toLowerCase())) {
    base = `${title} (${party})`;
  }
  if (r.amount && r.amount > 0) {
    return `${base} • ₹${r.amount.toLocaleString('en-IN')}`;
  }
  return base;
};

/**
 * Topbar center pill showing active today/overdue reminders, playing an exact-time
 * ringtone at the scheduled minute and staying visible for the whole day until marked Done.
 */
export default function TopbarReminderPill() {
  const pathname = usePathname();
  const [activeList, setActiveList] = useState<ReminderRecord[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [ringingId, setRingingId] = useState<string | null>(null);
  const [markingId, setMarkingId] = useState<string | null>(null);

  const firedKeysRef = useRef<Set<string>>(new Set());
  const ringIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const ringTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopRinging = useCallback(() => {
    if (ringIntervalRef.current) {
      clearInterval(ringIntervalRef.current);
      ringIntervalRef.current = null;
    }
    if (ringTimeoutRef.current) {
      clearTimeout(ringTimeoutRef.current);
      ringTimeoutRef.current = null;
    }
    setRingingId(null);
  }, []);

  const triggerAlarm = useCallback(
    (reminder: ReminderRecord) => {
      stopRinging();
      const style: RingtoneStyle = reminder.ringtone || 'chime';
      setRingingId(reminder._id);

      // Focus the ringing reminder in the topbar pill
      setActiveList((prev) => {
        const idx = prev.findIndex((item) => item._id === reminder._id);
        if (idx >= 0) setActiveIdx(idx);
        return prev;
      });

      playReminderRingtone(style);
      ringIntervalRef.current = setInterval(() => {
        playReminderRingtone(style);
      }, 3500);

      // Automatically stop audible burst after ~21 seconds; reminder stays all day in pill
      ringTimeoutRef.current = setTimeout(() => {
        stopRinging();
      }, 21_000);

      toast(
        `🔔 Reminder (${formatTime12h(reminder.reminderTime)}): ${formatDisplayTitle(reminder)}`,
        { duration: 8000 }
      );
    },
    [stopRinging]
  );

  const fetchReminders = useCallback(async () => {
    try {
      const todayYMD = getLocalYMD();
      const res = await remindersApi.list({ today: todayYMD });
      const todayItems: ReminderRecord[] = res.data.todayReminders || [];
      const overdueItems: ReminderRecord[] = res.data.overdueReminders || [];
      const fallbackActive: ReminderRecord[] = res.data.activeReminders || [];

      const merged =
        todayItems.length > 0 || overdueItems.length > 0
          ? [...todayItems, ...overdueItems]
          : fallbackActive;

      setActiveList(merged);
      setActiveIdx((prev) => (prev >= merged.length ? 0 : prev));
    } catch {
      // Ignore silent background polling errors
    }
  }, []);

  useEffect(() => {
    fetchReminders();
    const poll = setInterval(fetchReminders, 30_000);
    const onRefresh = () => {
      fetchReminders();
    };
    window.addEventListener('erp:refresh-reminders', onRefresh);
    return () => {
      clearInterval(poll);
      window.removeEventListener('erp:refresh-reminders', onRefresh);
    };
  }, [fetchReminders, pathname]);

  // Cleanup ring timers on unmount
  useEffect(() => {
    return () => stopRinging();
  }, [stopRinging]);

  // Check every second whether any pending reminder matches local YYYY-MM-DD & HH:mm
  useEffect(() => {
    if (activeList.length === 0) return;

    const checkSchedule = () => {
      const now = new Date();
      const nowYMD = getLocalYMD(now);
      const nowHHMM = getLocalHHMM(now);

      for (const rem of activeList) {
        if (rem.status !== 'pending') continue;
        if (rem.reminderDate !== nowYMD || rem.reminderTime !== nowHHMM) continue;

        const key = `erp_ringtone_fired_${rem._id}_${rem.reminderDate}_${rem.reminderTime}`;
        if (firedKeysRef.current.has(key)) continue;

        let alreadyFiredInStorage = false;
        try {
          alreadyFiredInStorage = window.localStorage.getItem(key) === '1';
        } catch {
          alreadyFiredInStorage = false;
        }
        if (alreadyFiredInStorage) {
          firedKeysRef.current.add(key);
          continue;
        }

        firedKeysRef.current.add(key);
        try {
          window.localStorage.setItem(key, '1');
        } catch {
          // Ignore storage quota errors
        }

        triggerAlarm(rem);
        break;
      }
    };

    checkSchedule();
    const ticker = setInterval(checkSchedule, 1000);
    return () => clearInterval(ticker);
  }, [activeList, triggerAlarm]);

  const handleMarkDone = async (rem: ReminderRecord) => {
    try {
      setMarkingId(rem._id);
      if (ringingId === rem._id) stopRinging();
      const res = await remindersApi.markDone(rem._id, 'done');
      const nextRem = res.data?.nextReminder;
      if (nextRem?.reminderDate) {
        toast.success(`Marked done! Next cycle set for ${nextRem.reminderDate}`);
      } else {
        toast.success('Reminder marked done');
      }
      await fetchReminders();
      window.dispatchEvent(new Event('erp:refresh-reminders'));
    } catch {
      toast.error('Failed to mark reminder done');
    } finally {
      setMarkingId(null);
    }
  };

  const handleSpeakerClick = (rem: ReminderRecord) => {
    if (ringingId === rem._id) {
      stopRinging();
      toast('Ringtone stopped', { duration: 2000 });
    } else {
      playReminderRingtone(rem.ringtone || 'chime');
    }
  };

  if (activeList.length === 0) return null;

  const safeIdx = activeIdx < activeList.length ? activeIdx : 0;
  const current = activeList[safeIdx];
  const todayYMD = getLocalYMD();
  const isOverdue = current.reminderDate < todayYMD;
  const isRinging = ringingId === current._id;

  return (
    <div
      className={`hidden md:flex items-center gap-2 rounded-full px-3 py-1 border shadow-sm transition-all max-w-[540px] ${
        isRinging
          ? 'bg-amber-100 border-amber-500 ring-2 ring-amber-400/60 animate-pulse'
          : 'bg-[#fdf4d7] border-amber-300/90 hover:border-amber-400'
      }`}
    >
      <Link
        href="/dashboard/reminders"
        className="flex items-center gap-2 min-w-0 text-amber-950 hover:text-amber-800 transition-colors"
        title="Click to manage all reminders"
      >
        <BellRing
          className={`w-4 h-4 flex-shrink-0 ${
            isRinging ? 'text-red-600' : 'text-amber-600'
          }`}
        />
        <span className="text-[12px] font-semibold truncate">
          <span className={isOverdue ? 'text-red-700 font-bold' : 'text-amber-900 font-bold'}>
            {isOverdue ? `Pending (${current.reminderDate}):` : 'Today:'}
          </span>{' '}
          {formatDisplayTitle(current)}{' '}
          <span className="text-amber-800/90 font-medium">
            ({formatTime12h(current.reminderTime)})
          </span>
        </span>
      </Link>

      {activeList.length > 1 && (
        <div className="flex items-center gap-0.5 text-[10px] font-bold text-amber-800 border-l border-amber-300/80 pl-1.5 flex-shrink-0">
          <button
            type="button"
            onClick={() =>
              setActiveIdx((prev) => (prev - 1 + activeList.length) % activeList.length)
            }
            className="p-0.5 rounded hover:bg-amber-200/70"
            title="Previous reminder"
          >
            <ChevronLeft className="w-3 h-3" />
          </button>
          <span className="px-0.5">
            {safeIdx + 1}/{activeList.length}
          </span>
          <button
            type="button"
            onClick={() => setActiveIdx((prev) => (prev + 1) % activeList.length)}
            className="p-0.5 rounded hover:bg-amber-200/70"
            title="Next reminder"
          >
            <ChevronRight className="w-3 h-3" />
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={() => handleSpeakerClick(current)}
        className={`p-1 rounded-full transition-colors flex-shrink-0 ${
          isRinging
            ? 'bg-red-100 text-red-700 hover:bg-red-200'
            : 'text-amber-700 hover:bg-amber-200/70 hover:text-amber-900'
        }`}
        title={isRinging ? 'Mute / Stop ringtone' : 'Play reminder sound'}
      >
        {isRinging ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
      </button>

      <button
        type="button"
        onClick={() => handleMarkDone(current)}
        disabled={markingId === current._id}
        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-[11px] font-bold shadow-sm transition-colors flex-shrink-0"
      >
        {markingId === current._id ? (
          <Loader2 className="w-3 h-3 animate-spin" />
        ) : (
          <Check className="w-3 h-3" />
        )}
        Done
      </button>
    </div>
  );
}
