'use client';

import React, { useState } from 'react';
import { AlertTriangle, ArrowRightLeft, Loader2, Recycle, Scissors, X } from 'lucide-react';
import toast from 'react-hot-toast';

const UNITS = ['Mtr', 'Meter', 'Sqft', 'Pieces', 'Nos', 'Roll', 'Yard', 'Kg', 'Set'];
const WASTAGE_REASONS = ['Cutting Margin', 'Mill Defect / Damage', 'Wrong Cut', 'Short End-Piece', 'Other'];

const round2 = (num: number) => Math.round((Number(num || 0) + Number.EPSILON) * 100) / 100;
const round3 = (num: number) => Math.round((Number(num || 0) + Number.EPSILON) * 1000) / 1000;

const formatINR = (val: number) =>
  `₹${Number(val || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export interface CutSplitBatchPayload {
  mode: 'cut' | 'split' | 'dead';
  date: string;
  karigar: string;
  reason: string;
  notes?: string;
  reusableQty: number;
  deadQty: number;
  totalDeducted: number;
  unit: string;
  targetBatchNo: string;
  rack: string;
  location: string;
  shadeNo?: string;
}

interface CutSplitBatchModalProps {
  batch: {
    _id: string;
    batchNo: string;
    shadeNo?: string;
    location?: string;
    currentStock: number;
    purchaseRate?: number;
    productId?: {
      name?: string;
      unit?: string;
      location?: string;
      purchasePrice?: number;
    };
  };
  saving?: boolean;
  onClose: () => void;
  onConfirm: (payload: CutSplitBatchPayload) => Promise<void> | void;
}

export default function CutSplitBatchModal({ batch, saving = false, onClose, onConfirm }: CutSplitBatchModalProps) {
  const itemName = batch.productId?.name || 'Item';
  const baseUnit = batch.productId?.unit || 'Mtr';
  const availableStock = Number(batch.currentStock || 0);
  const costRate = Number(batch.purchaseRate ?? batch.productId?.purchasePrice ?? 0);

  // 3 Modes: 'cut' (Reusable Cut-Piece), 'split' (Cutting Wastage Split), 'dead' (Dead Wastage Only)
  const [mode, setMode] = useState<'cut' | 'split' | 'dead'>('cut');

  // Common fields
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [karigar, setKarigar] = useState('');
  const [reason, setReason] = useState('Cutting Margin');
  const [notes, setNotes] = useState('');

  // Controlled decimal string states (allows intermediate ".", "0.", "0.90", "4", etc.)
  const [reusableQtyStr, setReusableQtyStr] = useState('');
  const [deadQtyStr, setDeadQtyStr] = useState('');
  const [unit, setUnit] = useState(baseUnit);

  // Target CUT batch fields
  const [targetBatchNo, setTargetBatchNo] = useState(`${batch.batchNo}-CUT`);
  const [rackTag, setRackTag] = useState('CUT');
  const [location, setLocation] = useState(batch.location || batch.productId?.location || 'CUT');

  const handleNumericChange =
    (setter: React.Dispatch<React.SetStateAction<string>>) => (e: React.ChangeEvent<HTMLInputElement>) => {
      const val = e.target.value;
      if (val === '' || /^\d*\.?\d*$/.test(val)) {
        setter(val);
      }
    };

  const reusableQty = mode === 'dead' ? 0 : parseFloat(reusableQtyStr) || 0;
  const deadQty = mode === 'cut' ? 0 : parseFloat(deadQtyStr) || 0;
  const totalDeducted = round3(reusableQty + deadQty);
  const remainingStock = round3(availableStock - totalDeducted);
  const deadLossValue = round2(deadQty * costRate);

  const unitOptions = Array.from(new Set([baseUnit, ...UNITS]));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (mode === 'cut' && reusableQty <= 0) {
      toast.error('Cut / Reusable quantity must be greater than 0');
      return;
    }
    if (mode === 'dead' && deadQty <= 0) {
      toast.error('Dead Wastage quantity must be greater than 0');
      return;
    }
    if (mode === 'split' && totalDeducted <= 0) {
      toast.error('Enter at least one quantity (Reusable or Dead Wastage) greater than 0');
      return;
    }
    if (totalDeducted > availableStock + 1e-6) {
      toast.error(`Insufficient stock in selected batch (Available: ${parseFloat(availableStock.toFixed(2))} ${baseUnit})`);
      return;
    }
    if (reusableQty > 0 && !targetBatchNo.trim()) {
      toast.error('Target CUT Batch No. is required');
      return;
    }

    await onConfirm({
      mode,
      date,
      karigar: karigar.trim() || 'Staff',
      reason,
      notes: notes.trim() || undefined,
      reusableQty: round3(reusableQty),
      deadQty: round3(deadQty),
      totalDeducted,
      unit,
      targetBatchNo: targetBatchNo.trim(),
      rack: rackTag.trim() || 'CUT',
      location: location.trim() || batch.location || 'CUT',
      shadeNo: batch.shadeNo || '',
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl overflow-hidden my-auto">
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3 bg-gradient-to-r from-amber-50/80 to-orange-50/60">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 border border-amber-200/80 text-amber-700 flex items-center justify-center shrink-0">
              <Scissors className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900 leading-tight">
                Cut / Split Batch &amp; Wastage
              </h3>
              <p className="text-xs font-semibold text-slate-500 mt-0.5">
                {itemName} • <span className="text-indigo-600 font-mono">{batch.batchNo}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-amber-100/70 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Source Batch Info Strip */}
        <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <span className="text-slate-500">Available: </span>
            <span className="font-extrabold text-slate-900">
              {availableStock.toFixed(2)} {baseUnit}
            </span>
          </div>
          <div>
            <span className="text-slate-500">Inherited Cost Rate: </span>
            <span className="font-extrabold text-emerald-700">{formatINR(costRate)}</span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[78vh] overflow-y-auto">
          {/* 3-Mode Segmented Tab Selector */}
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
              Select Operation Mode
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setMode('cut')}
                className={`px-3 py-2.5 rounded-xl border text-left transition-all ${
                  mode === 'cut'
                    ? 'bg-amber-50 border-amber-400 ring-2 ring-amber-400/20 text-amber-900'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <Recycle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>Cut / Reusable</span>
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">Convert to CUT batch</div>
              </button>

              <button
                type="button"
                onClick={() => setMode('split')}
                className={`px-3 py-2.5 rounded-xl border text-left transition-all ${
                  mode === 'split'
                    ? 'bg-indigo-50 border-indigo-400 ring-2 ring-indigo-400/20 text-indigo-900'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <ArrowRightLeft className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  <span>Cutting Wastage</span>
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">Split Reusable + Dead</div>
              </button>

              <button
                type="button"
                onClick={() => setMode('dead')}
                className={`px-3 py-2.5 rounded-xl border text-left transition-all ${
                  mode === 'dead'
                    ? 'bg-rose-50 border-rose-400 ring-2 ring-rose-400/20 text-rose-900'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                  <span>Dead Wastage</span>
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">100% unusable loss</div>
              </button>
            </div>
          </div>

          {/* Common Fields: Date, Karigar, Reason, Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Date
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Karigar / Staff
              </label>
              <input
                type="text"
                list="cut-karigar-suggestions"
                value={karigar}
                onChange={(e) => setKarigar(e.target.value)}
                placeholder="e.g. KIRAN"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
              <datalist id="cut-karigar-suggestions">
                <option value="KIRAN" />
                <option value="RAJU" />
                <option value="MAHESH" />
                <option value="SURESH" />
              </datalist>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Reason
              </label>
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              >
                {WASTAGE_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Notes (Optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. FRESS, CUT PIC, END ROLL, WEAVE TEAR..."
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>

          {/* SECTION A: Reusable Cut-Piece (Visible in Mode 1 & Mode 2) */}
          {(mode === 'cut' || mode === 'split') && (
            <div className="p-3.5 rounded-xl bg-amber-50/50 border border-amber-200/80 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                  <Recycle className="w-3.5 h-3.5 text-amber-600" />
                  Reusable Cut-Piece Stock
                </span>
                <span className="text-[10px] font-semibold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full">
                  Converts to CUT Batch
                </span>
              </div>

              {/* Quantity + Unit Selector */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="col-span-2">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Quantity to Cut *
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={reusableQtyStr}
                    onChange={handleNumericChange(setReusableQtyStr)}
                    placeholder="e.g. 4 or 0.90"
                    className="w-full px-3 py-2 text-sm font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Unit
                  </label>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                  >
                    {unitOptions.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Target CUT Batch No, Rack Tag, Location */}
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Target CUT Batch No. *
                </label>
                <input
                  type="text"
                  value={targetBatchNo}
                  onChange={(e) => setTargetBatchNo(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Rack Tag
                  </label>
                  <input
                    type="text"
                    value={rackTag}
                    onChange={(e) => setRackTag(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Location
                  </label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                  />
                </div>
              </div>
            </div>
          )}

          {/* SECTION B: Dead Wastage (Visible in Mode 2 & Mode 3) */}
          {(mode === 'split' || mode === 'dead') && (
            <div className="p-3.5 rounded-xl bg-rose-50/60 border border-rose-200/80 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-rose-900 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                  Dead Wastage (Unusable Loss)
                </span>
                <span className="text-[10px] font-bold text-rose-700 bg-rose-100 px-2 py-0.5 rounded-full">
                  Loss: {formatINR(deadLossValue)}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div className="col-span-2">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Dead Wastage Qty *
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={deadQtyStr}
                    onChange={handleNumericChange(setDeadQtyStr)}
                    placeholder="e.g. 0.50 or 1.25"
                    className="w-full px-3 py-2 text-sm font-semibold bg-white border border-rose-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500/30 focus:border-rose-500"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Unit
                  </label>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm font-semibold bg-white border border-rose-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500/30 focus:border-rose-500"
                  >
                    {unitOptions.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* Live Summary & Reconciliation Strip */}
          <div
            className={`p-3 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
              remainingStock < -1e-6
                ? 'bg-rose-50 border-rose-300 text-rose-900'
                : 'bg-slate-50 border-slate-200 text-slate-700'
            }`}
          >
            <div className="flex flex-wrap items-center gap-3">
              {reusableQty > 0 && (
                <span>
                  Reusable: <strong className="text-emerald-700">{reusableQty} {unit}</strong>
                </span>
              )}
              {deadQty > 0 && (
                <span>
                  Dead Loss: <strong className="text-rose-700">{deadQty} {unit} ({formatINR(deadLossValue)})</strong>
                </span>
              )}
              <span>
                Total Deducted: <strong className="text-slate-900">{totalDeducted} {unit}</strong>
              </span>
            </div>
            <div>
              Remaining Stock:{' '}
              <strong className={remainingStock < -1e-6 ? 'text-rose-700' : 'text-indigo-700'}>
                {remainingStock.toFixed(2)} {baseUnit}
              </strong>
            </div>
          </div>

          {/* Footer Buttons */}
          <div className="flex gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-sm font-semibold transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || remainingStock < -1e-6 || totalDeducted <= 0}
              className={`flex-1 py-2.5 rounded-xl text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-50 ${
                mode === 'dead'
                  ? 'bg-rose-600 hover:bg-rose-700'
                  : mode === 'split'
                  ? 'bg-indigo-600 hover:bg-indigo-700'
                  : 'bg-amber-600 hover:bg-amber-700'
              }`}
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Scissors className="w-4 h-4" />
              )}
              {mode === 'dead'
                ? 'Record Dead Wastage'
                : mode === 'split'
                ? 'Split & Record Wastage'
                : 'Create CUT Batch'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
