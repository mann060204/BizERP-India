'use client';
import React, { useState, useRef, useEffect } from 'react';
import { Check, ChevronDown, Layers } from 'lucide-react';
import { getBatchMaxStockInUnit } from '../../lib/batchStockUtils';

interface InlineBatchSelectProps {
  availableBatches: any[];
  selectedBatchNo?: string;
  selectedBatches?: { batchNo: string; quantity: number }[];
  unit?: string;
  item?: { unit?: string; secondaryUnit?: string; conversionRate?: number; sellingPrice2?: number; designNo?: string; shadeCode?: string; location?: string } | null;
  isWholesale?: boolean;
  extraAllowedMap?: Record<string, number>;
  autoOpenTrigger?: number;
  onChange: (batchNo: string, batchObj: any | null) => void;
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
  autoOpenTrigger = 0,
  onChange,
  onOpenMultiBatch,
}: InlineBatchSelectProps) {
  const [open, setOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const batchesList = Array.isArray(availableBatches) ? availableBatches : [];
  const activeUnit = unit || item?.unit || '';
  const hasMulti = Array.isArray(selectedBatches) && selectedBatches.length > 1;
  const activeValue = !hasMulti ? (selectedBatchNo || (selectedBatches?.[0]?.batchNo ?? '')) : '';
  const isSelected = Boolean(activeValue || hasMulti);

  // Auto-open dropdown when a product with batches is selected
  useEffect(() => {
    if (autoOpenTrigger > 0 && batchesList.length > 0) {
      setOpen(true);
      setHighlightIdx(-1);
      // Focus trigger so Tab moves cleanly to the next input with no batch forced
      requestAnimationFrame(() => triggerRef.current?.focus());
    } else if (batchesList.length === 0) {
      setOpen(false);
    }
  }, [autoOpenTrigger, batchesList.length]);

  // Close without selecting when clicking outside, pressing Tab/Escape, or focus leaves container
  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Tab') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const formatOptionLabel = (b: any) => {
    const bNo = String(b.batchNo);
    const maxAvail = getBatchMaxStockInUnit(b, item, activeUnit, extraAllowedMap[bNo] || 0);
    const price = isWholesale && b.salePrice2 > 0 ? b.salePrice2 : (b.salePrice || 0);
    const designNo = b.designNo || item?.designNo;
    const shadeCode = b.shadeCode || item?.shadeCode;
    const loc = b.location || item?.location;
    const meta: string[] = [];
    meta.push(`Qty: ${maxAvail}${activeUnit ? ` ${activeUnit}` : ''}`);
    if (price > 0) meta.push(`₹${price}`);
    if (b.shadeNo) meta.push(`Shade: ${b.shadeNo}`);
    if (designNo) meta.push(`D.No: ${designNo}`);
    if (shadeCode) meta.push(`Colour: ${shadeCode}`);
    if (b.rack) meta.push(`Rack: ${b.rack}`);
    if (loc) meta.push(`Loc: ${loc}`);
    return `${bNo} (${meta.join(' • ')})`;
  };

  const selectedBatchObj = batchesList.find((b) => String(b.batchNo) === String(activeValue)) || null;

  const handleSelect = (bNo: string, bObj: any | null) => {
    onChange(bNo, bObj);
    setOpen(false);
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (batchesList.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setHighlightIdx(0);
      } else {
        setHighlightIdx((i) => Math.min(batchesList.length - 1, i + 1));
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (open) {
        setHighlightIdx((i) => Math.max(-1, i - 1));
      }
    } else if (e.key === 'Enter' && open) {
      e.preventDefault();
      if (highlightIdx >= 0 && batchesList[highlightIdx]) {
        const b = batchesList[highlightIdx];
        handleSelect(String(b.batchNo), b);
      } else {
        // User pressed Enter/went next without highlighting any batch -> keep empty
        setOpen(false);
      }
    }
  };

  return (
    <div
      ref={containerRef}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setOpen(false);
        }
      }}
      className="relative mt-1.5 rounded-md border border-slate-300 bg-slate-50/80 px-2 py-1"
    >
      <div className="flex items-center justify-between gap-2 mb-0.5">
        <span className="text-[10px] font-bold text-slate-700 flex items-center gap-1">
          Batch No:
          {isSelected ? (
            <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[3]" />
          ) : (
            <span className="text-[9px] font-normal text-slate-400">(Optional)</span>
          )}
        </span>
        <div className="flex items-center gap-2">
          {isSelected && (
            <button
              type="button"
              tabIndex={-1}
              onClick={() => handleSelect('', null)}
              className="text-[9px] font-semibold text-rose-500 hover:underline"
            >
              Clear
            </button>
          )}
          {batchesList.length > 1 && onOpenMultiBatch && (
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.stopPropagation();
                setOpen(false);
                onOpenMultiBatch();
              }}
              className="text-[9px] font-semibold text-indigo-600 hover:text-indigo-800 hover:underline flex items-center gap-0.5"
              title="Split across multiple batches"
            >
              <Layers className="w-2.5 h-2.5" /> Multi
            </button>
          )}
        </div>
      </div>

      {hasMulti ? (
        <div className="flex items-center justify-between gap-1 text-[10px] bg-white border border-slate-200 rounded px-1.5 py-1 text-slate-800">
          <span className="truncate font-medium">
            {selectedBatches!.map((b) => `${b.batchNo} (${b.quantity})`).join(', ')}
          </span>
          <button
            type="button"
            tabIndex={-1}
            onClick={() => handleSelect('', null)}
            className="text-[9px] text-rose-500 hover:underline shrink-0"
          >
            Clear
          </button>
        </div>
      ) : (
        <button
          ref={triggerRef}
          type="button"
          disabled={batchesList.length === 0}
          onClick={() => setOpen((v) => !v)}
          onKeyDown={handleTriggerKeyDown}
          className="w-full flex items-center justify-between gap-1 text-[11px] bg-white border border-slate-300 rounded px-2 py-1 text-left text-slate-800 font-medium focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 disabled:bg-slate-100 disabled:text-slate-400"
        >
          <span className="truncate">
            {selectedBatchObj
              ? formatOptionLabel(selectedBatchObj)
              : activeValue
              ? `Batch Selected: ${activeValue}`
              : batchesList.length === 0
              ? 'No Batch Available (Optional)'
              : '-- Select Batch (Optional) --'}
          </span>
          <ChevronDown className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      )}

      {!hasMulti && open && batchesList.length > 0 && (
        <div className="absolute left-0 right-0 top-full mt-1 z-50 bg-white border border-slate-300 rounded-lg shadow-xl max-h-48 overflow-y-auto divide-y divide-slate-100">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => handleSelect('', null)}
            className={`w-full px-2.5 py-1.5 text-left text-[11px] text-slate-500 hover:bg-slate-100 ${
              !isSelected ? 'bg-slate-50 font-semibold' : ''
            }`}
          >
            -- No Batch (Skip / Go Next) --
          </button>
          {batchesList.map((b, idx) => {
            const bNo = String(b.batchNo);
            const selected = String(activeValue) === bNo;
            const highlighted = highlightIdx === idx;
            const maxAvail = getBatchMaxStockInUnit(b, item, activeUnit, extraAllowedMap[bNo] || 0);
            const price = isWholesale && b.salePrice2 > 0 ? b.salePrice2 : (b.salePrice || 0);
            return (
              <button
                key={b._id || bNo}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleSelect(bNo, b)}
                className={`w-full px-2.5 py-1.5 text-left text-[11px] flex items-center justify-between gap-2 transition ${
                  selected
                    ? 'bg-emerald-50 text-emerald-900 font-bold'
                    : highlighted
                    ? 'bg-blue-50 text-slate-900'
                    : 'hover:bg-slate-50 text-slate-800'
                }`}
              >
                <div className="min-w-0 truncate">
                  <span className="font-semibold">{bNo}</span>
                  {(() => {
                    const designNo = b.designNo || item?.designNo;
                    const shadeCode = b.shadeCode || item?.shadeCode;
                    const loc = b.location || item?.location;
                    const details = [
                      b.shadeNo && `Shade: ${b.shadeNo}`,
                      designNo && `D.No: ${designNo}`,
                      shadeCode && `Colour: ${shadeCode}`,
                      b.rack && `Rack: ${b.rack}`,
                      loc && `Loc: ${loc}`,
                    ].filter(Boolean);
                    return details.length > 0 ? (
                      <span className="text-[10px] text-slate-500 ml-1.5">{details.join(' • ')}</span>
                    ) : null;
                  })()}
                </div>
                <div className="flex items-center gap-2 shrink-0 text-[10px]">
                  {price > 0 && <span className="text-slate-600 font-medium">₹{price}</span>}
                  <span className={`font-bold px-1.5 py-0.5 rounded ${maxAvail <= 0 ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-700'}`}>
                    Qty: {maxAvail}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
