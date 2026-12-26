'use client';

import React from 'react';
import { usePathname } from 'next/navigation';

/**
 * Lightweight, GPU-only route transition wrapper rendered inside persistent DashboardLayout
 * so Sidebar, Topbar drawers, and modals never remount across navigation.
 * Honors prefers-reduced-motion via .erp-page-transition in globals.css.
 */
export default function PageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <div key={pathname} className="erp-page-transition min-w-0 w-full">
      {children}
    </div>
  );
}
