'use client';
import React, { useState, useRef, useEffect } from 'react';
import { Check, ChevronDown, Layers, Search } from 'lucide-react';
import { getBatchMaxStockInUnit } from '../../lib/batchStockUtils';

interface InlineBatchSelectProps {
  availableBatches: any[];
  selectedBatchNo?: string;
  selectedBatches?: { batchNo: string; batchId?: string; quantity: number }[];
  unit?: string;
  item?: { unit?: string; secondaryUnit?: string; conversionRate?: number; sellingPrice2?: number; sellingPrice3?: number; designNo?: string; shadeCode?: string; location?: string } | null;
  isWholesale?: boolean;
  priceTier?: '1' | '2' | '3';
  extraAllowedMap?: Record<string, number>;
  onlyPositive?: boolean;
  placeholder?: string;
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
  priceTier,
  extraAllowedMap = {},
  onlyPositive = true,
  placeholder,
  autoOpenTrigger = 0,
  onChange,
  onOpenMultiBatch,
}: InlineBatchSelectProps) {
  const [open, setOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(-1);
  const [searchQuery, setSearchQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const rawBatchesList = Array.isArray(availableBatches) ? availableBatches : [];
  const activeUnit = unit || item?.unit || '';
  const hasMulti = Array.isArray(selectedBatches) && selectedBatches.length > 1;
  const activeValue = !hasMulti ? (selectedBatchNo || (selectedBatches?.[0]?.batchNo ?? '')) : '';
  const isSelected = Boolean(activeValue || hasMulti);

  const eligibleBatches = rawBatchesList.filter((b) => {
    if (!onlyPositive) return true;
    const bNo = String(b.batchNo || '');
    if (activeValue && bNo === String(activeValue)) return true;
    const maxAvail = getBatchMaxStockInUnit(b, item, activeUnit, extraAllowedMap[bNo] || 0);
    return maxAvail > 0.0001;
  });

  const batchesList = eligibleBatches.filter((b) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      String(b.batchNo || '').toLowerCase().includes(q) ||
      String(b.shadeNo || '').toLowerCase().includes(q) ||
      String(b.designNo || item?.designNo || '').toLowerCase().includes(q) ||
      String(b.shadeCode || item?.shadeCode || '').toLowerCase().includes(q) ||
      String(b.rack || '').toLowerCase().includes(q) ||
      String(b.location || item?.location || '').toLowerCase().includes(q)
    );
  });

  // Auto-open dropdown when a product with batches is selected
  useEffect(() => {
    if (autoOpenTrigger > 0 && eligibleBatches.length > 0) {
      setOpen(true);
      setHighlightIdx(0);
      setSearchQuery('');
      requestAnimationFrame(() => searchInputRef.current?.focus());
    } else if (eligibleBatches.length === 0) {
      setOpen(false);
    }
  }, [autoOpenTrigger, eligibleBatches.length]);

  useEffect(() => {
    if (!open || highlightIdx < 0) return;
    requestAnimationFrame(() => {
      const el = containerRef.current?.querySelector<HTMLElement>('[data-batch-active="true"]');
      el?.scrollIntoView({ block: 'nearest' });
    });
  }, [open, highlightIdx]);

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

  const effectiveTier: '1' | '2' | '3' = priceTier || (isWholesale ? '2' : '1');
  const getBatchTierPrice = (b: any) => {
    if (effectiveTier === '3') return b.salePrice3 > 0 ? b.salePrice3 : (b.salePrice2 > 0 ? b.salePrice2 : (b.salePrice || 0));
    if (effectiveTier === '2') return b.salePrice2 > 0 ? b.salePrice2 : (b.salePrice || 0);
    return b.salePrice || 0;
  };

  const formatOptionLabel = (b: any) => {
    const bNo = String(b.batchNo);
    const maxAvail = getBatchMaxStockInUnit(b, item, activeUnit, extraAllowedMap[bNo] || 0);
    const price = getBatchTierPrice(b);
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

  const selectedBatchObj = rawBatchesList.find((b) => String(b.batchNo) === String(activeValue)) || null;

  const handleSelect = (bNo: string, bObj: any | null) => {
    onChange(bNo, bObj);
    setOpen(false);
    setSearchQuery('');
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (eligibleBatches.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setHighlightIdx(0);
        requestAnimationFrame(() => searchInputRef.current?.focus());
      } else {
        setHighlightIdx((i) => Math.min(batchesList.length - 1, i + 1));
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (open) {
        setHighlightIdx((i) => Math.max(0, i - 1));
      }
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      setOpen(false);
    } else if (e.key === 'Enter' && open) {
      e.preventDefault();
      e.stopPropagation();
      const targetIdx = highlightIdx >= 0 ? highlightIdx : (searchQuery.trim() ? 0 : -1);
      if (targetIdx >= 0 && batchesList[targetIdx]) {
        const b = batchesList[targetIdx];
        handleSelect(String(b.batchNo), b);
      } else {
        setOpen(false);
      }
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== ' ') {
      e.preventDefault();
      setOpen(true);
      setSearchQuery(e.key);
      setHighlightIdx(0);
      requestAnimationFrame(() => {
        const inp = searchInputRef.current;
        if (inp) {
          inp.focus();
          try {
            inp.setSelectionRange(e.key.length, e.key.length);
          } catch {}
        }
      });
    }
  };

  const handleSearchInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      if (batchesList.length > 0) {
        setHighlightIdx((i) => (i < 0 ? 0 : Math.min(batchesList.length - 1, i + 1)));
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      if (batchesList.length > 0) {
        setHighlightIdx((i) => Math.max(0, i - 1));
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      const targetIdx = highlightIdx >= 0 ? highlightIdx : (searchQuery.trim() ? 0 : -1);
      if (targetIdx >= 0 && batchesList[targetIdx]) {
        const b = batchesList[targetIdx];
        handleSelect(String(b.batchNo), b);
        requestAnimationFrame(() => triggerRef.current?.focus());
      } else {
        setOpen(false);
        requestAnimationFrame(() => triggerRef.current?.focus());
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      requestAnimationFrame(() => triggerRef.current?.focus());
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
          {eligibleBatches.length > 1 && onOpenMultiBatch && (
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
          disabled={eligibleBatches.length === 0}
          onClick={() => {
            const next = !open;
            setOpen(next);
            if (next) {
              setSearchQuery('');
              requestAnimationFrame(() => searchInputRef.current?.focus());
            }
          }}
          onKeyDown={handleTriggerKeyDown}
          className="w-full flex items-center justify-between gap-1 text-[11px] bg-white border border-slate-300 rounded px-2 py-1 text-left text-slate-800 font-medium focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 disabled:bg-slate-100 disabled:text-slate-400"
        >
          <span className="truncate">
            {selectedBatchObj
              ? formatOptionLabel(selectedBatchObj)
              : activeValue
              ? `Batch Selected: ${activeValue}`
              : eligibleBatches.length === 0
              ? 'No In-Stock Batch Available'
              : (placeholder || '-- Select Batch --')}
          </span>
          <ChevronDown className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      )}

      {!hasMulti && open && eligibleBatches.length > 0 && (
        <div className="absolute left-0 right-0 top-full mt-1 z-50 bg-white border border-slate-300 rounded-lg shadow-xl max-h-56 overflow-y-auto divide-y divide-slate-100">
          <div className="p-1.5 bg-slate-50 sticky top-0 z-10 border-b border-slate-200">
            <div className="relative">
              <Search className="w-3 h-3 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => { setSearchQuery(e.target.value); setHighlightIdx(0); }}
                onKeyDown={handleSearchInputKeyDown}
                onMouseDown={(e) => e.stopPropagation()}
                placeholder="Search batch, shade, D.No, rack..."
                className="w-full pl-6 pr-2 py-1 text-[11px] bg-white border border-slate-300 rounded focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => handleSelect('', null)}
            className={`w-full px-2.5 py-1.5 text-left text-[11px] text-slate-500 hover:bg-slate-100 ${
              !isSelected ? 'bg-slate-50 font-semibold' : ''
            }`}
          >
            -- Clear Selection --
          </button>
          {batchesList.map((b, idx) => {
            const bNo = String(b.batchNo);
            const selected = String(activeValue) === bNo;
            const highlighted = highlightIdx === idx;
            const maxAvail = getBatchMaxStockInUnit(b, item, activeUnit, extraAllowedMap[bNo] || 0);
            const price = getBatchTierPrice(b);
            return (
              <button
                key={b._id || bNo}
                type="button"
                data-batch-active={highlighted ? 'true' : undefined}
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
