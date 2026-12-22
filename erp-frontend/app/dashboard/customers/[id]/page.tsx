'use client';

import { Suspense } from 'react';
import { useParams } from 'next/navigation';
import CustomerManagementWorkspace from '@/components/parties/CustomerManagementWorkspace';

export default function EditCustomerPage() {
  const { id } = useParams();
  const partyId = Array.isArray(id) ? id[0] : (id || '');

  return (
    <Suspense fallback={<div className="p-8 text-center text-slate-500">Loading customer workspace...</div>}>
      <CustomerManagementWorkspace mode="edit" customerId={partyId} />
    </Suspense>
  );
}
