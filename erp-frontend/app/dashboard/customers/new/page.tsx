'use client';

import { Suspense } from 'react';
import CustomerManagementWorkspace from '@/components/parties/CustomerManagementWorkspace';

export default function AddCustomerPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-slate-500">Loading customer workspace...</div>}>
      <CustomerManagementWorkspace mode="new" />
    </Suspense>
  );
}
