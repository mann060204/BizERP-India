import React from 'react';

interface SummaryCard {
  label: string;
  value: string | number;
  highlight?: boolean;
}

interface ReportHeaderProps {
  summaryCards?: SummaryCard[];
  filters?: React.ReactNode;
}

export default function ReportHeader({ summaryCards, filters }: ReportHeaderProps) {
  return (
    <div className="w-full flex flex-col gap-3">
      {filters && <div className="flex flex-wrap items-center gap-3">{filters}</div>}
      {summaryCards && summaryCards.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {summaryCards.map((card, i) => (
            <div
              key={i}
              className={`rounded-xl border p-3.5 shadow-sm ${
                card.highlight
                  ? 'bg-indigo-50/40 border-indigo-200 text-indigo-800'
                  : 'bg-white border-slate-200 text-slate-900'
              }`}
            >
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {card.label}
              </div>
              <div
                className={`text-xl font-bold mt-1 ${
                  card.highlight ? 'text-indigo-700' : 'text-slate-900'
                }`}
              >
                {card.value}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
