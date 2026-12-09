'use client';

import React, { useState } from 'react';
import { X, AlertTriangle } from 'lucide-react';
import toast from 'react-hot-toast';
import { quotationConversionApi } from '../../lib/erp-api';

export const LOST_QUOTATION_REASONS = [
  'Rate High',
  'Design Not Available',
  'Customer Postponed',
  'Bought Elsewhere',
  'Other',
] as const;

interface LostQuotationModalProps {
  quotation: { _id: string; quotationNumber?: string; customerSnapshot?: { name?: string }; grandTotal?: number };
  defaultStatus?: 'Cancelled' | 'Rejected';
  onClose: () => void;
  onSuccess: () => void;
}

export default function LostQuotationModal({
  quotation,
  defaultStatus = 'Cancelled',
  onClose,
  onSuccess,
}: LostQuotationModalProps) {
  const [status, setStatus] = useState<'Cancelled' | 'Rejected'>(defaultStatus);
  const [lostReason, setLostReason] = useState<string>('');
  const [lostRemarks, setLostRemarks] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lostReason) {
      toast.error('Please select a mandatory reason');
      return;
    }
    setSaving(true);
    try {
      await quotationConversionApi.markLost(quotation._id, {
        status,
        lostReason,
        lostRemarks: lostRemarks.trim() || undefined,
      });
      toast.success(`Quotation ${quotation.quotationNumber || ''} marked as ${status}`);
      onSuccess();
      onClose();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to update quotation status');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200"
      >
        <div className="px-5 py-4 bg-rose-600 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-5 h-5" />
            <h3 className="font-bold text-sm">Mark Quotation Lost / Cancelled</h3>
          </div>
          <button type="button" onClick={onClose} className="text-white/80 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-700">
            <p className="font-bold text-slate-900">{quotation.quotationNumber}</p>
            <p className="mt-0.5">
              {quotation.customerSnapshot?.name || 'Customer'} • ₹{Number(quotation.grandTotal || 0).toLocaleString('en-IN')}
            </p>
          </div>

          <div>
            <label className="block font-bold uppercase text-slate-600 mb-1">Status *</label>
            <div className="grid grid-cols-2 gap-2">
              {(['Cancelled', 'Rejected'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatus(st)}
                  className={`py-2 px-3 rounded-xl border font-bold transition ${
                    status === st
                      ? 'bg-rose-50 border-rose-500 text-rose-700'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  {st === 'Rejected' ? 'Lost (Rejected)' : 'Cancelled'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block font-bold uppercase text-slate-600 mb-1">
              Lost / Cancelled Reason <span className="text-rose-500">*</span>
            </label>
            <select
              required
              value={lostReason}
              onChange={(e) => setLostReason(e.target.value)}
              className="erp-input w-full rounded-xl py-2 text-xs"
            >
              <option value="">-- Select Mandatory Reason --</option>
              {LOST_QUOTATION_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-bold uppercase text-slate-600 mb-1">Remarks (Optional)</label>
            <textarea
              value={lostRemarks}
              onChange={(e) => setLostRemarks(e.target.value)}
              rows={2}
              placeholder="Competitor rate, design detail, or follow-up notes..."
              className="erp-input w-full rounded-xl py-2 text-xs"
            />
          </div>
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-600 text-xs"
          >
            Back
          </button>
          <button
            type="submit"
            disabled={saving || !lostReason}
            className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Confirm'}
          </button>
        </div>
      </form>
    </div>
  );
}
