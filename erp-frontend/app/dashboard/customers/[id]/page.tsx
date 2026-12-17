'use client';

import { Suspense } from 'react';
import { useParams } from 'next/navigation';
import PartyEditWorkspace from '@/components/parties/PartyEditWorkspace';

export default function EditCustomerPage() {
  const { id } = useParams();
  const partyId = Array.isArray(id) ? id[0] : (id || '');

  return (
    <Suspense fallback={<div className="p-8 text-center text-slate-500">Loading customer workspace...</div>}>
      <PartyEditWorkspace entityType="customer" partyId={partyId} />
    </Suspense>
  );
}
