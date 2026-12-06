'use client';
import React, { useState, useRef, useEffect } from 'react';
import { Check, ChevronDown, Layers, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { getBatchMaxStockInUnit, round3, SelectedBatchQty } from '../../lib/batchStockUtils';

interface InlineBatchSelectProps {
  availableBatches: any[];
  selectedBatchNo?: string;
  selectedBatches?: { batchNo: string; quantity: number }[];
  unit?: string;
  item?: { unit?: string; secondaryUnit?: string; conversionRate?: number; sellingPrice2?: number } | null;
  isWholesale?: boolean;
  extraAllowedMap?: Record<string, number>;
  onChange: (batchNo: string, batchObj: any | null) => void;
  onBatchesQtyChange?: (batches: SelectedBatchQty[], primaryBatchObj: any | null) => void;
  onOpenMultiBatch?: () => void;
}

export default function InlineBatchSelect({
  availableBatches,
  selectedBatchNo,
  selectedBatches,
  unit,
  item,
  isWholesale,
  extraAllowedMap = {},
  onChange,
  onBatchesQtyChange,
  onOpenMultiBatch,
}: InlineBatchSelectProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const batchesList = Array.isArray(availableBatches) ? availableBatches : [];
  const activeUnit = unit || item?.unit || '';

  // Close popover on click outside or Escape
  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // Build normalized qty map of active selections
  const activeMap = new Map<string, number>();
  if (Array.isArray(selectedBatches) && selectedBatches.length > 0) {
    selectedBatches.forEach((b) => {
      if (b.batchNo) activeMap.set(String(b.batchNo), Number(b.quantity || 0));
    });
  } else if (selectedBatchNo) {
    activeMap.set(String(selectedBatchNo), 0);
  }

  const activeEntries = Array.from(activeMap.entries());
  const hasSelection = activeEntries.length > 0;
  const totalAllocated = round3(activeEntries.reduce((s, [, qty]) => s + (qty || 0), 0));

  const emitChange = (nextMap: Map<string, number>, clickedBatch?: any) => {
    const list: SelectedBatchQty[] = [];
    let primaryObj: any | null = clickedBatch || null;

    for (const [bNo, qty] of Array.from(nextMap.entries())) {
      const bObj = batchesList.find((b) => String(b.batchNo) === bNo) || null;
      if (!primaryObj && bObj) primaryObj = bObj;
      list.push({
        batchNo: bNo,
        quantity: round3(qty),
        mrp: bObj?.mrp,
        salePrice: isWholesale && bObj?.salePrice2 > 0 ? bObj.salePrice2 : bObj?.salePrice,
        salePrice2: bObj?.salePrice2,
        salePrice3: bObj?.salePrice3,
      });
    }

    if (onBatchesQtyChange) {
      onBatchesQtyChange(list, primaryObj);
    } else {
      // Backward-compatible fallback
      if (list.length === 0) onChange('', null);
      else onChange(list[0].batchNo, primaryObj);
    }
  };

  const toggleBatch = (b: any) => {
    const bNo = String(b.batchNo);
    const next = new Map(activeMap);
    const maxAvail = getBatchMaxStockInUnit(b, item, activeUnit, extraAllowedMap[bNo] || 0);

    if (next.has(bNo)) {
      next.delete(bNo);
      emitChange(next, null);
    } else {
      if (maxAvail <= 0) {
        toast.error(`Batch ${bNo} has 0 stock available`);
        return;
      }
      // Default to min(1, maxAvail) or full maxAvail if stock <= 1
      const initialQty = maxAvail < 1 ? maxAvail : Math.min(maxAvail, 1);
      next.set(bNo, initialQty);
      emitChange(next, b);
    }
  };

  const setBatchQty = (b: any, rawStr: string) => {
    const bNo = String(b.batchNo);
    const maxAvail = getBatchMaxStockInUnit(b, item, activeUnit, extraAllowedMap[bNo] || 0);
    let val = rawStr === '' ? 0 : parseFloat(rawStr);
    if (!Number.isFinite(val) || val < 0) val = 0;

    if (val > maxAvail) {
      val = maxAvail;
      toast.error(`Batch ${bNo} only has ${maxAvail} ${activeUnit} in stock`.trim());
    }

    const next = new Map(activeMap);
    if (val === 0 && rawStr === '') {
      // Keep checked at 0 while user edits cleanly, or remove? Keep checked at 0 so user can finish typing!
      next.set(bNo, 0);
    } else if (val <= 0) {
      next.delete(bNo);
    } else {
      next.set(bNo, round3(val));
    }
    emitChange(next, b);
  };

  const fillBatchMax = (b: any) => {
    const bNo = String(b.batchNo);
    const maxAvail = getBatchMaxStockInUnit(b, item, activeUnit, extraAllowedMap[bNo] || 0);
    if (maxAvail <= 0) {
      toast.error(`Batch ${bNo} has 0 stock available`);
      return;
    }
    const next = new Map(activeMap);
    next.set(bNo, maxAvail);
    emitChange(next, b);
  };

  const clearAll = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    emitChange(new Map(), null);
    setOpen(false);
  };

  const summaryText = !hasSelection
    ? batchesList.length === 0
      ? 'No Batch Available (Optional)'
      : `Select Batch & Qty (${batchesList.length} avail)`
    : activeEntries.map(([bNo, qty]) => (qty > 0 ? `${bNo} (${qty})` : bNo)).join(', ');

  return (
    <div ref={containerRef} className="relative mt-1.5 rounded-md border border-slate-300 bg-slate-50/80 px-2 py-1">
      <div className="flex items-center justify-between gap-2 mb-0.5">
        <span className="text-[10px] font-bold text-slate-700 flex items-center gap-1">
          Batch No:
          {hasSelection ? (
            <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[3]" />
          ) : (
            <span className="text-[9px] font-normal text-slate-400">(Optional)</span>
          )}
          {hasSelection && totalAllocated > 0 && (
            <span className="text-[9px] font-bold text-indigo-700 bg-indigo-50 px-1.5 rounded">
              Qty: {totalAllocated} {activeUnit}
            </span>
          )}
        </span>

        <div className="flex items-center gap-2">
          {hasSelection && (
            <button
              type="button"
              onClick={clearAll}
              className="text-[9px] font-semibold text-rose-500 hover:underline"
            >
              Clear
            </button>
          )}
          {onOpenMultiBatch && batchesList.length > 0 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenMultiBatch();
              }}
              className="text-[9px] font-semibold text-indigo-600 hover:text-indigo-800 hover:underline flex items-center gap-0.5"
              title="Open detailed batch & price-tier modal"
            >
              <Layers className="w-2.5 h-2.5" /> Multi
            </button>
          )}
        </div>
      </div>

      {/* Dropdown Trigger Button */}
      <button
        type="button"
        disabled={batchesList.length === 0}
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-1 text-[11px] bg-white border border-slate-300 rounded px-2 py-1 text-left text-slate-800 font-medium focus:outline-none focus:border-blue-500 disabled:bg-slate-100 disabled:text-slate-400"
      >
        <span className="truncate">{summaryText}</span>
        <ChevronDown className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {/* Interactive Batch + Quantity Dropdown Panel */}
      {open && batchesList.length > 0 && (
        <div className="absolute left-0 top-full mt-1 z-50 w-[340px] max-w-[90vw] bg-white border border-slate-300 rounded-xl shadow-2xl overflow-hidden">
          <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-[11px]">
            <span className="font-bold text-slate-800">
              Select Batch &amp; Qty ({activeUnit || 'Unit'})
            </span>
            <span className="font-semibold text-indigo-700">
              Total: {totalAllocated} {activeUnit}
            </span>
          </div>

          <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
            {batchesList.map((b) => {
              const bNo = String(b.batchNo);
              const isChecked = activeMap.has(bNo);
              const enteredQty = activeMap.get(bNo) ?? 0;
              const maxAvail = getBatchMaxStockInUnit(b, item, activeUnit, extraAllowedMap[bNo] || 0);
              const displayPrice = isWholesale && b.salePrice2 > 0 ? b.salePrice2 : (b.salePrice || 0);

              return (
                <div
                  key={b._id || bNo}
                  className={`px-3 py-2 flex items-center justify-between gap-2 text-xs transition ${
                    isChecked ? 'bg-indigo-50/50' : 'hover:bg-slate-50'
                  }`}
                >
                  <label className="flex items-start gap-2 min-w-0 flex-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      disabled={maxAvail <= 0 && !isChecked}
                      onChange={() => toggleBatch(b)}
                      className="mt-0.5 accent-indigo-600 w-3.5 h-3.5 rounded shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 truncate flex items-center gap-1.5">
                        <span>{bNo}</span>
                        {displayPrice > 0 && (
                          <span className="text-[10px] font-semibold text-slate-500">₹{displayPrice}</span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-500 flex flex-wrap gap-x-2">
                        <span className={maxAvail <= 0 ? 'text-rose-600 font-bold' : 'text-emerald-700 font-semibold'}>
                          Avail: {maxAvail} {activeUnit}
                        </span>
                        {b.shadeNo && <span>Shade: {b.shadeNo}</span>}
                        {b.location && <span>Rack: {b.location}</span>}
                      </div>
                    </div>
                  </label>

                  <div className="flex items-center gap-1 shrink-0">
                    <input
                      type="number"
                      min={0}
                      max={maxAvail}
                      step="0.001"
                      disabled={maxAvail <= 0}
                      value={isChecked ? (enteredQty === 0 ? '' : enteredQty) : ''}
                      placeholder="Qty"
                      onChange={(e) => setBatchQty(b, e.target.value)}
                      className="w-16 px-1.5 py-1 text-xs font-bold text-center border border-slate-300 rounded bg-white focus:outline-none focus:border-indigo-500 disabled:bg-slate-100"
                    />
                    {maxAvail > 0 && (
                      <button
                        type="button"
                        onClick={() => fillBatchMax(b)}
                        className="px-1.5 py-1 text-[10px] font-bold rounded border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                        title={`Set max available (${maxAvail})`}
                      >
                        Max
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
            <button
              type="button"
              onClick={clearAll}
              className="text-[11px] font-semibold text-rose-600 hover:underline"
            >
              Clear Batch
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-900 text-white text-[11px] font-bold hover:bg-slate-800"
            >
              <X className="w-3 h-3" /> Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
