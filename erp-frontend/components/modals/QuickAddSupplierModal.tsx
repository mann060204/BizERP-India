'use client';

import PartyAddForm from '@/components/parties/PartyAddForm';

export default function QuickAddSupplierModal({
  onClose,
  onAdded,
  supplierToEdit,
}: {
  onClose: () => void;
  onAdded: (Supplier: any) => void;
  supplierToEdit?: any;
}) {
  return (
    <PartyAddForm
      entityType="supplier"
      mode="modal"
      partyToEdit={supplierToEdit}
      onClose={onClose}
      onSaved={onAdded}
    />
  );
}
