'use client';

import React from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { fmtINR } from '../../lib/report-export';

export interface MinimalSeries {
  key: string;
  label: string;
  color?: string;
}

interface MinimalChartCardProps {
  title: string;
  data: any[];
  xKey: string;
  series: MinimalSeries[];
  type?: 'bar' | 'area';
  height?: number;
  isCurrency?: boolean;
}

const MinimalTooltip = ({ active, payload, label, isCurrency }: any) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-lg text-xs">
      <p className="font-bold text-slate-900 mb-1 truncate max-w-[200px]">{String(label ?? '')}</p>
      {payload.map((entry: any, i: number) => (
        <div key={i} className="flex items-center justify-between gap-4 text-slate-700">
          <span className="flex items-center gap-1.5">
            <span
              className="w-2 h-2 rounded-full inline-block"
              style={{ backgroundColor: entry.color || '#4f46e5' }}
            />
            {entry.name}
          </span>
          <span className="font-bold text-slate-900">
            {isCurrency
              ? fmtINR(Number(entry.value || 0))
              : Number(entry.value || 0).toLocaleString('en-IN')}
          </span>
        </div>
      ))}
    </div>
  );
};

/**
 * Clean, minimal chart card with subtle gridlines and muted palette (`print:hidden`).
 */
export default function MinimalChartCard({
  title,
  data,
  xKey,
  series,
  type = 'bar',
  height = 210,
  isCurrency = true,
}: MinimalChartCardProps) {
  if (!data || data.length === 0 || series.length === 0) return null;

  const formatAxis = (v: number) => {
    if (!isCurrency) return String(v);
    if (Math.abs(v) >= 100000) return `₹${(v / 100000).toFixed(1)}L`;
    if (Math.abs(v) >= 1000) return `₹${(v / 1000).toFixed(0)}k`;
    return `₹${v}`;
  };

  return (
    <div className="print:hidden bg-white border border-slate-200 rounded-xl px-4 py-3 shadow-sm">
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">{title}</h3>
        <div className="flex items-center gap-3 text-[11px] text-slate-500">
          {series.map((s) => (
            <span key={s.key} className="inline-flex items-center gap-1.5 font-medium">
              <span
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: s.color || '#4f46e5' }}
              />
              {s.label}
            </span>
          ))}
        </div>
      </div>

      <ResponsiveContainer width="100%" height={height}>
        {type === 'area' ? (
          <AreaChart data={data} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
            <defs>
              {series.map((s, idx) => (
                <linearGradient key={s.key} id={`minGrad_${idx}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={s.color || '#4f46e5'} stopOpacity={0.18} />
                  <stop offset="95%" stopColor={s.color || '#4f46e5'} stopOpacity={0} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
            <XAxis
              dataKey={xKey}
              tick={{ fontSize: 10, fill: '#64748b' }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tick={{ fontSize: 10, fill: '#64748b' }}
              axisLine={false}
              tickLine={false}
              tickFormatter={formatAxis}
              width={52}
            />
            <Tooltip content={<MinimalTooltip isCurrency={isCurrency} />} />
            {series.map((s, idx) => (
              <Area
                key={s.key}
                type="monotone"
                dataKey={s.key}
                name={s.label}
                stroke={s.color || '#4f46e5'}
                strokeWidth={2}
                fillOpacity={1}
                fill={`url(#minGrad_${idx})`}
              />
            ))}
          </AreaChart>
        ) : (
          <BarChart data={data} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
            <XAxis
              dataKey={xKey}
              tick={{ fontSize: 10, fill: '#64748b' }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tick={{ fontSize: 10, fill: '#64748b' }}
              axisLine={false}
              tickLine={false}
              tickFormatter={formatAxis}
              width={52}
            />
            <Tooltip content={<MinimalTooltip isCurrency={isCurrency} />} />
            {series.map((s, idx) => (
              <Bar
                key={s.key}
                dataKey={s.key}
                name={s.label}
                fill={s.color || (idx === 0 ? '#4f46e5' : '#10b981')}
                radius={[4, 4, 0, 0]}
                maxBarSize={32}
              />
            ))}
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}
