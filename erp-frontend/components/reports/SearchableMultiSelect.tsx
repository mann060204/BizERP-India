'use client';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import { ChevronDown, Check, Search, X } from 'lucide-react';

interface SearchableMultiSelectProps {
  label: string;
  options: string[];
  selected: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
}

export default function SearchableMultiSelect({
  label,
  options,
  selected,
  onChange,
  placeholder = 'All',
}: SearchableMultiSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightIdx, setHighlightIdx] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.toLowerCase().includes(q));
  }, [options, query]);

  const toggleValue = (val: string) => {
    if (selected.includes(val)) {
      onChange(selected.filter((x) => x !== val));
    } else {
      onChange([...selected, val]);
    }
  };

  const summaryText =
    selected.length === 0
      ? placeholder
      : selected.length === 1
        ? selected[0]
        : `${selected.length} selected`;

  return (
    <div ref={rootRef} className="relative">
      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 truncate">
        {label}
      </label>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`w-full flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs text-left transition ${
          selected.length > 0
            ? 'border-indigo-300 bg-indigo-50/60 text-indigo-900 font-semibold'
            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
        }`}
      >
        <span className="truncate">{summaryText}</span>
        <span className="flex items-center gap-1 shrink-0">
          {selected.length > 0 && (
            <span
              role="button"
              tabIndex={-1}
              onClick={(e) => {
                e.stopPropagation();
                onChange([]);
              }}
              className="p-0.5 rounded hover:bg-indigo-100 text-indigo-600"
              title="Clear"
            >
              <X className="w-3 h-3" />
            </span>
          )}
          <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
        </span>
      </button>

      {open && (
        <div role="listbox" className="absolute left-0 right-0 mt-1 z-50 bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden min-w-[210px]">
          <div className="p-2 border-b border-slate-100 bg-slate-50">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setHighlightIdx(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setHighlightIdx((p) =>
                      filteredOptions.length === 0 ? 0 : Math.min(p + 1, filteredOptions.length - 1)
                    );
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setHighlightIdx((p) => Math.max(p - 1, 0));
                  } else if (e.key === 'Enter' && filteredOptions.length > 0) {
                    e.preventDefault();
                    const opt = filteredOptions[Math.max(0, highlightIdx)] || filteredOptions[0];
                    if (opt) toggleValue(opt);
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setOpen(false);
                  }
                }}
                placeholder={`Search ${label}...`}
                className="w-full pl-8 pr-2 py-1 rounded-md border border-slate-200 bg-white text-xs text-slate-800 focus:outline-none focus:border-indigo-400"
                autoFocus
              />
            </div>
          </div>
          <div className="max-h-48 overflow-y-auto divide-y divide-slate-50">
            {filteredOptions.length === 0 ? (
              <div className="px-3 py-2.5 text-xs text-slate-400 text-center">No options</div>
            ) : (
              filteredOptions.map((opt, idx) => {
                const checked = selected.includes(opt);
                const isActive = idx === highlightIdx;
                return (
                  <button
                    key={opt}
                    type="button"
                    role="option"
                    aria-selected={checked}
                    data-kbd-dd-active={isActive ? 'true' : undefined}
                    onMouseEnter={() => setHighlightIdx(idx)}
                    onClick={() => toggleValue(opt)}
                    className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between gap-2 transition ${
                      isActive
                        ? 'bg-indigo-100/80 text-indigo-950 font-semibold'
                        : checked
                        ? 'bg-indigo-50/60 text-indigo-900 font-semibold'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="truncate">{opt}</span>
                    <span
                      className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                        checked
                          ? 'bg-indigo-600 border-indigo-600 text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {checked && <Check className="w-2.5 h-2.5" />}
                    </span>
                  </button>
                );
              })
            )}
          </div>
          {selected.length > 0 && (
            <div className="px-2.5 py-1.5 border-t border-slate-100 bg-slate-50 flex justify-between items-center text-[11px]">
              <span className="text-slate-500">{selected.length} selected</span>
              <button
                type="button"
                onClick={() => onChange([])}
                className="text-rose-600 font-semibold hover:underline"
              >
                Clear
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
