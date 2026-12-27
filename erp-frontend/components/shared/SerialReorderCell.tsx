'use client';

import React from 'react';
import { GripVertical, ChevronUp, ChevronDown } from 'lucide-react';

interface SerialReorderCellProps {
  index: number;
  total: number;
  onMoveUp: () => void;
  onMoveDown: () => void;
  className?: string;
}

export default function SerialReorderCell({
  index,
  total,
  onMoveUp,
  onMoveDown,
  className = '',
}: SerialReorderCellProps) {
  return (
    <div className={`flex items-center justify-center gap-0.5 select-none ${className}`}>
      <span
        className="cursor-grab active:cursor-grabbing text-slate-400 hover:text-slate-700 inline-flex items-center"
        title="Drag row to reorder"
      >
        <GripVertical className="w-3 h-3" />
      </span>
      <span className="text-slate-600 font-medium min-w-[14px] text-center">{index + 1}</span>
      <div className="flex flex-col -my-1">
        <button
          type="button"
          disabled={index === 0}
          onClick={(e) => {
            e.stopPropagation();
            onMoveUp();
          }}
          className="text-slate-400 hover:text-blue-600 disabled:opacity-20 disabled:cursor-not-allowed leading-none p-[1px] rounded hover:bg-blue-50 transition"
          title="Move Up"
          aria-label={`Move row ${index + 1} up`}
        >
          <ChevronUp className="w-2.5 h-2.5" />
        </button>
        <button
          type="button"
          disabled={index >= total - 1}
          onClick={(e) => {
            e.stopPropagation();
            onMoveDown();
          }}
          className="text-slate-400 hover:text-blue-600 disabled:opacity-20 disabled:cursor-not-allowed leading-none p-[1px] rounded hover:bg-blue-50 transition"
          title="Move Down"
          aria-label={`Move row ${index + 1} down`}
        >
          <ChevronDown className="w-2.5 h-2.5" />
        </button>
      </div>
    </div>
  );
}
