'use client';

import { Suspense } from 'react';
import { useParams } from 'next/navigation';
import PartyEditWorkspace from '@/components/parties/PartyEditWorkspace';

export default function EditSupplierPage() {
  const { id } = useParams();
  const partyId = Array.isArray(id) ? id[0] : (id || '');

  return (
    <Suspense fallback={<div className="p-8 text-center text-slate-500">Loading supplier workspace...</div>}>
      <PartyEditWorkspace entityType="supplier" partyId={partyId} />
    </Suspense>
  );
}
