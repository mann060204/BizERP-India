'use client';

import { useState, useEffect, useCallback } from 'react';
import { usePathname } from 'next/navigation';
import { remindersApi } from '../../lib/erp-api';
import { getLocalYMD } from '../../lib/ringtone';

interface SidebarReminderBadgeProps {
  collapsed?: boolean;
}

/**
 * Displays the live count badge of today's/active pending reminders in the sidebar.
 */
export default function SidebarReminderBadge({ collapsed }: SidebarReminderBadgeProps) {
  const pathname = usePathname();
  const [count, setCount] = useState<number>(0);

  const fetchCount = useCallback(async () => {
    try {
      const res = await remindersApi.list({ today: getLocalYMD() });
      const active = res.data.activeCount ?? res.data.todayCount ?? 0;
      setCount(active);
    } catch {
      // Ignore network/auth errors silently during navigation
    }
  }, []);

  useEffect(() => {
    fetchCount();
    const interval = setInterval(fetchCount, 60_000);
    const onRefresh = () => {
      fetchCount();
    };
    window.addEventListener('erp:refresh-reminders', onRefresh);
    return () => {
      clearInterval(interval);
      window.removeEventListener('erp:refresh-reminders', onRefresh);
    };
  }, [fetchCount, pathname]);

  if (count <= 0) return null;

  if (collapsed) {
    return (
      <span
        className="ml-1 inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[9px] font-bold leading-none shadow-sm"
        title={`${count} pending reminder(s)`}
      >
        {count > 99 ? '99+' : count}
      </span>
    );
  }

  return (
    <span
      className="ml-auto inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-red-600 text-white text-[10px] font-bold leading-none shadow-sm"
      title={`${count} pending reminder(s)`}
    >
      {count > 99 ? '99+' : count}
    </span>
  );
}
