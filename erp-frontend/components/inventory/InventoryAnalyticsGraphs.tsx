'use client';

import React, { useMemo, useState } from 'react';
import { BarChart3, ChevronDown, ChevronUp } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { fmtDate, fmtINR } from '@/lib/report-export';

export interface InventoryAnalyticsRow {
  date: string;
  category?: string;
  colour?: string;
  widthPanno?: string;
  supplierName?: string;
  issuedQty: number;
  billedQty: number;
  wastageQty: number;
  purchaseRate: number;
  wastageLossValue: number;
  wastageType: string;
  reason: string;
}

const CHART_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#6366f1', '#ec4899', '#14b8a6'];

export default function InventoryAnalyticsGraphs({
  data,
  defaultOpen = true,
  mode = 'wastage',
}: {
  data: InventoryAnalyticsRow[];
  defaultOpen?: boolean;
  mode?: 'wastage' | 'cutpiece';
}) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [groupBy, setGroupBy] = useState<'category' | 'colour' | 'widthPanno'>('category');
  const [pieMode, setPieMode] = useState<'reason' | 'supplier'>('reason');

  // Graph 1: Meters & Stock Value grouped by Category / Colour / Panno
  const barChartData = useMemo(() => {
    const map: Record<string, { name: string; meters: number; value: number }> = {};
    data.forEach((row) => {
      const rawVal = row[groupBy];
      const key = String(rawVal || '').trim() || 'Other';
      if (!map[key]) {
        map[key] = { name: key, meters: 0, value: 0 };
      }
      map[key].meters = Number((map[key].meters + Number(row.issuedQty || 0)).toFixed(2));
      map[key].value = Math.round(map[key].value + Number(row.issuedQty || 0) * Number(row.purchaseRate || 0));
    });
    return Object.values(map).sort((a, b) => b.meters - a.meters);
  }, [data, groupBy]);

  // Graph 2: Date-wise Billed vs Reusable Cut-Piece vs Dead Wastage
  const stackedData = useMemo(() => {
    const map: Record<
      string,
      {
        date: string;
        sortDate: string;
        Billed: number;
        'Reusable Cut-Piece': number;
        'Dead Wastage': number;
      }
    > = {};
    data.forEach((row) => {
      const sortDate = row.date ? new Date(row.date).toISOString().slice(0, 10) : '';
      const key = fmtDate(row.date);
      if (!map[key]) {
        map[key] = {
          date: key,
          sortDate,
          Billed: 0,
          'Reusable Cut-Piece': 0,
          'Dead Wastage': 0,
        };
      }
      map[key].Billed = Number((map[key].Billed + Number(row.billedQty || 0)).toFixed(2));
      if (row.wastageType === 'Reusable Cut-Piece') {
        map[key]['Reusable Cut-Piece'] = Number(
          (map[key]['Reusable Cut-Piece'] + Number(row.wastageQty || 0)).toFixed(2)
        );
      } else {
        map[key]['Dead Wastage'] = Number((map[key]['Dead Wastage'] + Number(row.wastageQty || 0)).toFixed(2));
      }
    });
    return Object.values(map).sort((a, b) => a.sortDate.localeCompare(b.sortDate));
  }, [data]);

  // Graph 3: Donut Chart — Wastage Loss (₹) by Reason OR Issued Share (Mtr) by Supplier
  const pieData = useMemo(() => {
    const map: Record<string, number> = {};
    data.forEach((row) => {
      if (pieMode === 'reason') {
        const key = String(row.reason || 'Other');
        const lossVal = Number(row.wastageLossValue ?? Number(row.wastageQty || 0) * Number(row.purchaseRate || 0));
        map[key] = (map[key] || 0) + lossVal;
      } else {
        const key = String(row.supplierName || '').trim() || 'Unassigned Supplier';
        map[key] = (map[key] || 0) + Number(row.issuedQty || 0);
      }
    });
    return Object.entries(map)
      .map(([name, value]) => ({ name, value: Number(value.toFixed(2)) }))
      .filter((item) => item.value > 0)
      .sort((a, b) => b.value - a.value);
  }, [data, pieMode]);

  return (
    <div className="bg-white rounded-xl border border-slate-200/80 shadow-sm overflow-hidden">
      {/* Collapsible Header */}
      <div
        onClick={() => setIsOpen((prev) => !prev)}
        className="px-4 py-3 flex items-center justify-between cursor-pointer hover:bg-slate-50/80 transition-colors select-none"
      >
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-800">Analytics &amp; Graphs</h2>
            <p className="text-[11px] text-slate-500">
              Live visual breakdown synced with active search &amp; filters ({data.length} records)
            </p>
          </div>
        </div>
        <button
          type="button"
          className="print:hidden inline-flex items-center gap-1 text-xs font-semibold text-slate-600 px-2.5 py-1 rounded-md hover:bg-slate-100"
        >
          {isOpen ? 'Hide Charts' : 'Show Charts'}
          {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>

      {isOpen && (
        <div className="p-4 pt-2 border-t border-slate-100">
          {data.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-400">
              No matching records to plot. Adjust or reset your filters to view analytics.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* GRAPH 1: Meters & Stock Value by Category / Colour / Width */}
              <div className="border border-slate-100 rounded-xl p-3.5 bg-slate-50/40 flex flex-col">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <h3 className="text-xs font-bold text-slate-800">
                      {mode === 'cutpiece' ? 'Qty & Value Breakdown' : 'Meters & Value Breakdown'}
                    </h3>
                    <p className="text-[10px] text-slate-500">
                      {mode === 'cutpiece' ? 'Qty (Units) & Stock Value (₹)' : 'Issued Mtrs & Stock Value (₹)'}
                    </p>
                  </div>
                  <div className="inline-flex rounded-lg bg-slate-200/70 p-0.5 text-[10px] font-semibold">
                    {[
                      { id: 'category', label: 'Category' },
                      { id: 'colour', label: 'Colour' },
                      { id: 'widthPanno', label: 'Panno' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setGroupBy(opt.id as 'category' | 'colour' | 'widthPanno')}
                        className={`px-2 py-1 rounded-md transition-colors ${
                          groupBy === opt.id
                            ? 'bg-white text-indigo-700 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={barChartData} margin={{ top: 5, right: 5, left: -15, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748b' }} />
                      <YAxis yAxisId="left" tick={{ fontSize: 10, fill: '#64748b' }} />
                      <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 10, fill: '#10b981' }} hide />
                      <Tooltip
                        contentStyle={{
                          fontSize: '11px',
                          borderRadius: '8px',
                          border: '1px solid #e2e8f0',
                        }}
                        formatter={(val: any, name: any) =>
                          name === 'Stock Value (₹)' ? [fmtINR(val), name] : [`${val} Mtr`, name]
                        }
                      />
                      <Legend wrapperStyle={{ fontSize: '10px' }} />
                      <Bar yAxisId="left" dataKey="meters" name="Issued (Mtr)" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                      <Bar
                        yAxisId="right"
                        dataKey="value"
                        name="Stock Value (₹)"
                        fill="#10b981"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* GRAPH 2: Date-wise Billed vs Reusable Cut-Piece vs Dead Wastage */}
              <div className="border border-slate-100 rounded-xl p-3.5 bg-slate-50/40 flex flex-col">
                <div className="mb-3">
                  <h3 className="text-xs font-bold text-slate-800">Fabric Utilization Efficiency</h3>
                  <p className="text-[10px] text-slate-500">
                    Date-wise Billed vs. Reusable Cut-Piece vs. Dead Wastage (Mtr)
                  </p>
                </div>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={stackedData} margin={{ top: 5, right: 5, left: -15, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="date" tick={{ fontSize: 9, fill: '#64748b' }} />
                      <YAxis tick={{ fontSize: 10, fill: '#64748b' }} />
                      <Tooltip
                        contentStyle={{
                          fontSize: '11px',
                          borderRadius: '8px',
                          border: '1px solid #e2e8f0',
                        }}
                        formatter={(val: any) => `${val} Mtr`}
                      />
                      <Legend wrapperStyle={{ fontSize: '10px' }} />
                      <Bar dataKey="Billed" stackId="a" fill="#3b82f6" radius={[0, 0, 0, 0]} />
                      <Bar dataKey="Reusable Cut-Piece" stackId="a" fill="#10b981" />
                      <Bar dataKey="Dead Wastage" stackId="a" fill="#ef4444" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* GRAPH 3: Donut Chart — Loss by Reason OR Share by Supplier */}
              <div className="border border-slate-100 rounded-xl p-3.5 bg-slate-50/40 flex flex-col">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <h3 className="text-xs font-bold text-slate-800">
                      {pieMode === 'reason' ? 'Wastage Loss (₹) by Reason' : 'Issued Share (Mtr) by Supplier'}
                    </h3>
                    <p className="text-[10px] text-slate-500">
                      {pieMode === 'reason' ? 'Financial impact breakdown' : 'Supplier fabric volume'}
                    </p>
                  </div>
                  <div className="inline-flex rounded-lg bg-slate-200/70 p-0.5 text-[10px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setPieMode('reason')}
                      className={`px-2 py-1 rounded-md transition-colors ${
                        pieMode === 'reason'
                          ? 'bg-white text-indigo-700 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Reason
                    </button>
                    <button
                      type="button"
                      onClick={() => setPieMode('supplier')}
                      className={`px-2 py-1 rounded-md transition-colors ${
                        pieMode === 'supplier'
                          ? 'bg-white text-indigo-700 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Supplier
                    </button>
                  </div>
                </div>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={pieData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="46%"
                        innerRadius={42}
                        outerRadius={68}
                        paddingAngle={3}
                      >
                        {pieData.map((entry, idx) => (
                          <Cell key={entry.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          fontSize: '11px',
                          borderRadius: '8px',
                          border: '1px solid #e2e8f0',
                        }}
                        formatter={(val: any) => (pieMode === 'reason' ? fmtINR(val) : `${val} Mtr`)}
                      />
                      <Legend wrapperStyle={{ fontSize: '10px' }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
