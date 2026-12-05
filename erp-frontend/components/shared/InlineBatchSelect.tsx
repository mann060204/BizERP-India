'use client';
import React from 'react';
import { Check, Layers } from 'lucide-react';

interface InlineBatchSelectProps {
  availableBatches: any[];
  selectedBatchNo?: string;
  selectedBatches?: { batchNo: string; quantity: number }[];
  onChange: (batchNo: string, batchObj: any | null) => void;
  onOpenMultiBatch?: () => void;
}

export default function InlineBatchSelect({
  availableBatches,
  selectedBatchNo,
  selectedBatches,
  onChange,
  onOpenMultiBatch,
}: InlineBatchSelectProps) {
  const batchesList = Array.isArray(availableBatches) ? availableBatches : [];
  const hasMulti = Array.isArray(selectedBatches) && selectedBatches.length > 1;
  const activeValue = !hasMulti ? (selectedBatchNo || (selectedBatches?.[0]?.batchNo ?? '')) : '';
  const isSelected = Boolean(activeValue || hasMulti);

  const formatOptionLabel = (b: any) => {
    const meta: string[] = [];
    if (b.shadeNo) meta.push(`Shade: ${b.shadeNo}`);
    if (b.location) meta.push(`Location: ${b.location}`);
    if (b.currentStock !== undefined) meta.push(`Qty: ${parseFloat(Number(b.currentStock).toFixed(3))}`);
    const details = meta.length > 0 ? ` (${meta.join(', ')})` : '';
    return `Batch Selected: ${b.batchNo}${details}`;
  };

  return (
    <div className="mt-1.5 rounded-md border border-slate-300 bg-slate-50/80 px-2 py-1">
      <div className="flex items-center justify-between gap-2 mb-0.5">
        <span className="text-[10px] font-bold text-slate-700 flex items-center gap-1">
          Batch No:
          {isSelected ? (
            <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[3]" />
          ) : (
            <span className="text-[9px] font-normal text-slate-400">(Optional)</span>
          )}
        </span>
        {batchesList.length > 1 && onOpenMultiBatch && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenMultiBatch();
            }}
            className="text-[9px] font-semibold text-indigo-600 hover:text-indigo-800 hover:underline flex items-center gap-0.5"
            title="Split across multiple batches"
          >
            <Layers className="w-2.5 h-2.5" /> Multi
          </button>
        )}
      </div>

      {hasMulti ? (
        <div className="flex items-center justify-between gap-1 text-[10px] bg-white border border-slate-200 rounded px-1.5 py-1 text-slate-800">
          <span className="truncate font-medium">
            {selectedBatches!.map((b) => `${b.batchNo} (${b.quantity})`).join(', ')}
          </span>
          <button
            type="button"
            onClick={() => onChange('', null)}
            className="text-[9px] text-red-500 hover:underline shrink-0"
          >
            Clear
          </button>
        </div>
      ) : (
        <select
          value={activeValue}
          onChange={(e) => {
            const val = e.target.value;
            const found = batchesList.find((b) => String(b.batchNo) === val) || null;
            onChange(val, found);
          }}
          className="w-full text-[11px] bg-white border border-slate-300 rounded px-1.5 py-1 text-slate-800 font-medium focus:outline-none focus:border-blue-500 truncate"
        >
          <option value="">
            {batchesList.length === 0 ? 'No Batch Available (Optional)' : '-- Select Batch (Optional) --'}
          </option>
          {activeValue && !batchesList.some((b) => String(b.batchNo) === String(activeValue)) && (
            <option value={activeValue}>Batch Selected: {activeValue}</option>
          )}
          {batchesList.map((b) => (
            <option key={b._id || b.batchNo} value={b.batchNo}>
              {formatOptionLabel(b)}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
