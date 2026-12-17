'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Lock } from 'lucide-react';

interface TableScrollBarProps {
  scrollRef: React.RefObject<HTMLDivElement | null>;
  frozenHint?: string;
  className?: string;
}

/**
 * Sticky top horizontal scroll controller for wide tables.
 * Automatically hides itself when the table fits inside its container.
 */
export default function TableScrollBar({
  scrollRef,
  frozenHint,
  className = '',
}: TableScrollBarProps) {
  const [scrollState, setScrollState] = useState({ left: 0, max: 0 });

  const syncMetrics = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const max = Math.max(0, Math.round(el.scrollWidth - el.clientWidth));
    const left = Math.min(max, Math.max(0, Math.round(el.scrollLeft)));
    setScrollState((prev) =>
      prev.left === left && prev.max === max ? prev : { left, max },
    );
  }, [scrollRef]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    syncMetrics();
    const raf = requestAnimationFrame(syncMetrics);

    const onScroll = () => syncMetrics();
    el.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', syncMetrics);

    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => syncMetrics())
        : null;
    if (ro) {
      ro.observe(el);
      if (el.firstElementChild) {
        ro.observe(el.firstElementChild);
      }
    }

    const mo =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => syncMetrics())
        : null;
    if (mo) {
      mo.observe(el, { childList: true, subtree: true });
    }

    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', syncMetrics);
      ro?.disconnect();
      mo?.disconnect();
    };
  }, [scrollRef, syncMetrics]);

  if (scrollState.max <= 4) {
    return null;
  }

  const scrollByAmount = (delta: number) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const scrollToPos = (pos: number) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollLeft = pos;
  };

  const pct = Math.min(100, Math.max(0, Math.round((scrollState.left / scrollState.max) * 100)));

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-slate-50/95 border-b border-slate-200 text-xs print:hidden ${className}`}
    >
      <div className="flex items-center gap-2 text-slate-600">
        {frozenHint && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 font-medium text-[11px]">
            <Lock className="w-3 h-3" />
            {frozenHint}
          </span>
        )}
        <span className="text-[11px] text-slate-500 hidden sm:inline">
          Scroll columns horizontally ({pct}%)
        </span>
      </div>

      <div className="flex items-center gap-1.5 flex-1 sm:flex-initial sm:min-w-[260px] max-w-md justify-end">
        <button
          type="button"
          onClick={() => scrollToPos(0)}
          disabled={scrollState.left <= 0}
          title="Jump to start"
          className="p-1 rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          <ChevronsLeft className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => scrollByAmount(-260)}
          disabled={scrollState.left <= 0}
          title="Scroll left"
          className="inline-flex items-center gap-0.5 px-2 py-1 rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed text-[11px] font-medium transition-colors"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Left</span>
        </button>

        <input
          type="range"
          min={0}
          max={scrollState.max}
          value={scrollState.left}
          onChange={(e) => scrollToPos(Number(e.target.value))}
          aria-label="Horizontal table scroll"
          className="w-full min-w-[90px] max-w-[180px] accent-indigo-600 cursor-pointer h-1.5 bg-slate-200 rounded-lg"
        />

        <button
          type="button"
          onClick={() => scrollByAmount(260)}
          disabled={scrollState.left >= scrollState.max}
          title="Scroll right"
          className="inline-flex items-center gap-0.5 px-2 py-1 rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed text-[11px] font-medium transition-colors"
        >
          <span className="hidden md:inline">Right</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => scrollToPos(scrollState.max)}
          disabled={scrollState.left >= scrollState.max}
          title="Jump to end"
          className="p-1 rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          <ChevronsRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
