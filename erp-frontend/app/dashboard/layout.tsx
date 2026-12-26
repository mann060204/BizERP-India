'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppSelector, useAppDispatch } from '../../hooks/useRedux';
import { fetchMe } from '../../store/slices/authSlice';
import Sidebar from '../../components/layout/Sidebar';
import PageTransition from '../../components/layout/PageTransition';
import LegacyFYModal from '../../components/LegacyFYModal';
import { EstimationDrawerProvider } from '../../components/estimation/EstimationContext';
import EstimationBookDrawer from '../../components/estimation/EstimationBookDrawer';
import { DashboardSkeleton } from '../../components/ui/Skeleton';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const { token } = useAppSelector((s) => s.auth);
  const [checking, setChecking] = useState(true);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    const stored = localStorage.getItem('erp_token');
    if (!stored) {
      router.replace('/login');
    } else {
      setChecking(false);
      dispatch(fetchMe());
    }
  }, [dispatch, router]);

  if (checking) {
    return (
      <div className="min-h-screen p-4 sm:p-6 lg:pl-[240px]" style={{ background: 'var(--bg)' }}>
        <div className="h-14 mb-5 rounded-2xl erp-skeleton" />
        <DashboardSkeleton />
      </div>
    );
  }

  return (
    <EstimationDrawerProvider>
      <div className="flex min-h-screen overflow-x-clip" style={{ background: 'var(--bg)' }}>
        <LegacyFYModal />
        <Sidebar collapsed={collapsed} setCollapsed={setCollapsed} />
        <div className={`flex-1 transition-[padding] duration-300 min-w-0 ${collapsed ? 'lg:pl-[64px]' : 'lg:pl-[220px]'}`}>
          <PageTransition>{children}</PageTransition>
        </div>
        <EstimationBookDrawer />
      </div>
    </EstimationDrawerProvider>
  );
}
