'use client';

import PartyAddForm from '@/components/parties/PartyAddForm';

export default function QuickAddCustomerModal({
  onClose,
  onAdded,
  initialData,
}: {
  onClose: () => void;
  onAdded: (customer: any) => void;
  initialData?: any;
}) {
  return (
    <PartyAddForm
      entityType="customer"
      mode="modal"
      partyToEdit={initialData}
      onClose={onClose}
      onSaved={onAdded}
    />
  );
}
