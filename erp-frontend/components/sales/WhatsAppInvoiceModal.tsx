'use client';

import React from 'react';
import WhatsAppShareModal from './WhatsAppShareModal';

interface WhatsAppInvoiceModalProps {
  invoiceSummary: any | null;
  onClose: () => void;
}

export default function WhatsAppInvoiceModal({ invoiceSummary, onClose }: WhatsAppInvoiceModalProps) {
  return (
    <WhatsAppShareModal
      docType="invoice"
      documentSummary={invoiceSummary}
      onClose={onClose}
    />
  );
}
