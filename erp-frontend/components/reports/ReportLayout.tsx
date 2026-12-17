'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import Link from 'next/link';
import { Search, FileText, Loader2, BarChart2 } from 'lucide-react';
import toast from 'react-hot-toast';
import DetailedReportShell from './DetailedReportShell';
import MinimalChartCard from './MinimalChartCard';
import TableScrollBar from '../shared/TableScrollBar';
import { getBillHref, getPartyHref } from '../../lib/report-utils';
import { exportReportExcel, exportReportPDF, ExportColumn } from '../../lib/report-export';

interface Column {
  key: string;
  label: string;
  format?: (val: any, row?: any) => any;
  renderCell?: (val: any, row?: any) => any;
  align?: 'left' | 'center' | 'right';
  disableTotal?: boolean;
}

type ReportCategory =
  | 'Accounts'
  | 'Inventory'
  | 'Sales'
  | 'Customers'
  | 'Purchases'
  | 'Suppliers'
  | 'Expenses'
  | 'GSTR'
  | 'Analytics'
  | 'Management';

export interface ReportFilterField {
  key: string;
  label: string;
  placeholder?: string;
}

export const BATCH_REPORT_FILTERS: ReportFilterField[] = [
  { key: 'batchNo', label: 'Batch No.', placeholder: 'Batch...' },
  { key: 'shadeNo', label: 'Shade / Dye Lot', placeholder: 'Shade lot...' },
  { key: 'designNo', label: 'Design No.', placeholder: 'D.No...' },
  { key: 'shadeCode', label: 'Colour / Shade', placeholder: 'Colour...' },
  { key: 'rack', label: 'Rack', placeholder: 'Rack...' },
  { key: 'location', label: 'Location', placeholder: 'Location...' },
];

export function createRackLocationColumn(
  rackKey = 'rack',
  locKey = 'location',
  label = 'Rack / Location',
) {
  const formatRackLocation = (_val: any, row: any) => {
    const rack = String(row?.[rackKey] ?? '').trim();
    const loc = String(row?.[locKey] ?? '').trim();
    const cleanRack = rack && rack !== '-' && rack !== '—' ? rack : '';
    const cleanLoc = loc && loc !== '-' && loc !== '—' ? loc : '';
    if (cleanRack && cleanLoc) return `${cleanRack} / ${cleanLoc}`;
    return cleanRack || cleanLoc || '-';
  };

  return {
    key: rackKey,
    label,
    format: formatRackLocation,
    renderCell: (_val: any, row: any) => {
      const rack = String(row?.[rackKey] ?? '').trim();
      const loc = String(row?.[locKey] ?? '').trim();
      const cleanRack = rack && rack !== '-' && rack !== '—' ? rack : '';
      const cleanLoc = loc && loc !== '-' && loc !== '—' ? loc : '';
      if (!cleanRack && !cleanLoc) {
        return <span className="text-slate-400">—</span>;
      }
      if (cleanRack && cleanLoc) {
        return (
          <div className="leading-tight">
            <div className="font-medium text-slate-800">{cleanRack}</div>
            <div className="text-[11px] text-slate-500">{cleanLoc}</div>
          </div>
        );
      }
      return <span className="text-slate-800">{cleanRack || cleanLoc}</span>;
    },
  };
}

interface ReportLayoutProps {
  title: string;
  subtitle: string;
  columns: Column[];
  fetchData: () => Promise<any[]>;
  category?: ReportCategory;
  extraHeader?: React.ReactNode;
  filterFields?: ReportFilterField[];
}

const DATE_CANDIDATE_KEYS = [
  'date',
  'invoiceDate',
  'billDate',
  'paymentDate',
  'returnDate',
  'lastPurchaseDate',
  'lastSoldDate',
  'dueDate',
  'expiryDate',
  'createdAt',
];

function extractPlainText(col: Column, row: any): string | number {
  const raw = row?.[col.key];
  if (col.format) {
    try {
      const out = col.format(raw, row);
      if (typeof out === 'string' || typeof out === 'number') return out;
    } catch {
      // Fallback to raw
    }
  }
  return raw ?? '';
}

function getRowDate(row: any): Date | null {
  if (!row || typeof row !== 'object') return null;
  for (const key of DATE_CANDIDATE_KEYS) {
    if (row[key]) {
      const d = new Date(row[key]);
      if (!isNaN(d.getTime())) return d;
    }
  }
  return null;
}

/**
 * Unified report layout rendering all legacy reports inside `DetailedReportShell`
 * with From/To date filters, search, Excel/PDF/Print export, clickable links,
 * automatic totals footer, and a toggleable minimal chart.
 */
export default function ReportLayout({
  title,
  subtitle,
  columns,
  fetchData,
  category = 'Accounts',
  extraHeader,
  filterFields,
}: ReportLayoutProps) {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [fieldFilters, setFieldFilters] = useState<Record<string, string>>({});
  const [showChart, setShowChart] = useState(false);

  const tableScrollRef = useRef<HTMLDivElement>(null);
  const fetchRef = useRef(fetchData);
  fetchRef.current = fetchData;

  const loadData = () => {
    setLoading(true);
    setError(null);
    fetchRef
      .current()
      .then((res) => {
        if (Array.isArray(res)) {
          setData(res);
        } else if (res && typeof res === 'object') {
          const r: any = res;
          setData(r.data || r.items || r.rows || []);
        } else {
          setData([]);
        }
        setLoading(false);
      })
      .catch((err) => {
        setError(err?.response?.data?.message || err?.message || 'Failed to load report data');
        setData([]);
        setLoading(false);
      });
  };

  useEffect(() => {
    loadData();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const fieldSuggestions = useMemo(() => {
    const map: Record<string, string[]> = {};
    if (!filterFields?.length) return map;
    for (const f of filterFields) {
      const vals = Array.from(
        new Set(
          data
            .map((r) => String(r?.[f.key] ?? '').trim())
            .filter((v) => v && v !== '-')
        )
      ).sort((a, b) => a.localeCompare(b));
      map[f.key] = vals.slice(0, 100);
    }
    return map;
  }, [data, filterFields]);

  const filteredData = useMemo(() => {
    const q = search.trim().toLowerCase();
    const fromBound = fromDate ? new Date(`${fromDate}T00:00:00`) : null;
    const toBound = toDate ? new Date(`${toDate}T23:59:59.999`) : null;
    const activeFieldFilters = Object.entries(fieldFilters).filter(([, v]) => v.trim() !== '');

    return data.filter((item) => {
      if (fromBound || toBound) {
        const d = getRowDate(item);
        if (d) {
          if (fromBound && d < fromBound) return false;
          if (toBound && d > toBound) return false;
        }
      }

      for (const [k, fv] of activeFieldFilters) {
        const cellVal = String(item?.[k] ?? '').toLowerCase();
        if (!cellVal.includes(fv.trim().toLowerCase())) return false;
      }

      if (!q) return true;
      return columns.some((col) => {
        const val = item[col.key];
        if (val !== null && val !== undefined && String(val).toLowerCase().includes(q)) return true;
        if (col.format) {
          try {
            const formatted = col.format(val, item);
            if (typeof formatted === 'string' && formatted.toLowerCase().includes(q)) return true;
          } catch {
            // Ignore format errors during search
          }
        }
        return false;
      });
    });
  }, [data, columns, search, fromDate, toDate, fieldFilters]);

  // Identify chartable label + numeric metric columns for optional minimal chart
  const chartMeta = useMemo(() => {
    if (filteredData.length < 2) return null;
    const labelCol =
      columns.find((c) => typeof filteredData[0]?.[c.key] === 'string') || columns[0];
    const numericCols = columns.filter(
      (c) =>
        c.key !== labelCol?.key &&
        !c.disableTotal &&
        filteredData.some((r) => typeof r[c.key] === 'number' && !isNaN(r[c.key]))
    );
    if (!labelCol || numericCols.length === 0) return null;

    const topSeries = numericCols.slice(0, 2).map((c, idx) => ({
      key: c.key,
      label: c.label,
      color: idx === 0 ? '#4f46e5' : '#10b981',
    }));

    const chartRows = filteredData.slice(0, 10).map((r) => ({
      ...r,
      __label: String(extractPlainText(labelCol, r)).slice(0, 18),
    }));

    return { chartRows, topSeries };
  }, [filteredData, columns]);

  const buildExportCols = (): ExportColumn[] =>
    columns.map((c) => ({
      label: c.label,
      getValue: (row: any) => extractPlainText(c, row),
    }));

  const buildFooterRow = (): (string | number)[] =>
    columns.map((col, i) => {
      if (col.align === 'right' && !col.disableTotal) {
        const sum = filteredData.reduce(
          (acc, row) => acc + (typeof row[col.key] === 'number' ? row[col.key] : 0),
          0
        );
        return sum !== 0 ? Number(sum.toFixed(2)) : '';
      }
      return i === 0 ? `Total (${filteredData.length})` : '';
    });

  const handleExcel = () => {
    if (!filteredData.length) {
      toast.error('No records to export');
      return;
    }
    exportReportExcel(title, title, buildExportCols(), filteredData, buildFooterRow());
  };

  const handlePDF = () => {
    if (!filteredData.length) {
      toast.error('No records to export');
      return;
    }
    exportReportPDF(title, title, subtitle, buildExportCols(), filteredData, buildFooterRow());
  };

  return (
    <DetailedReportShell
      title={title}
      subtitle={subtitle}
      badge={`${category} Report`}
      onExportExcel={handleExcel}
      onExportPDF={handlePDF}
      onRefresh={loadData}
      loading={loading}
      summaryCards={extraHeader}
      filters={
        <div className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">From Date</label>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">To Date</label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div className={chartMeta ? 'md:col-span-6' : 'md:col-span-8'}>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Search</label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search any column in this report..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            {chartMeta && (
              <div className="md:col-span-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowChart((v) => !v)}
                  className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold border transition ${
                    showChart
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <BarChart2 className="w-3.5 h-3.5" />
                  {showChart ? 'Hide Graph' : 'Show Graph'}
                </button>
              </div>
            )}
          </div>

          {filterFields && filterFields.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2 pt-2 border-t border-slate-100 items-end">
              {filterFields.map((f) => {
                const listId = `rf-${f.key}`;
                return (
                  <div key={f.key}>
                    <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
                      {f.label}
                    </label>
                    <input
                      list={listId}
                      type="text"
                      value={fieldFilters[f.key] || ''}
                      onChange={(e) =>
                        setFieldFilters((prev) => ({ ...prev, [f.key]: e.target.value }))
                      }
                      placeholder={f.placeholder || `Filter ${f.label}...`}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-900 bg-white focus:outline-none focus:border-indigo-500"
                    />
                    <datalist id={listId}>
                      {(fieldSuggestions[f.key] || []).map((opt) => (
                        <option key={opt} value={opt} />
                      ))}
                    </datalist>
                  </div>
                );
              })}
              {Object.values(fieldFilters).some((v) => v.trim() !== '') && (
                <div>
                  <button
                    type="button"
                    onClick={() => setFieldFilters({})}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700"
                  >
                    Clear Filters
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        {showChart && chartMeta && (
          <MinimalChartCard
            title={`${title} — Top ${chartMeta.chartRows.length}`}
            data={chartMeta.chartRows}
            xKey="__label"
            series={chartMeta.topSeries}
            isCurrency={false}
          />
        )}

        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center text-slate-500">
              <Loader2 className="w-7 h-7 animate-spin text-indigo-600 mb-2" />
              <span className="text-xs font-medium">Loading report data...</span>
            </div>
          ) : error ? (
            <div className="p-14 text-center">
              <FileText className="w-10 h-10 text-red-300 mx-auto mb-3" />
              <p className="text-sm font-semibold text-red-600">Error loading report</p>
              <p className="text-xs text-slate-500 mt-1">{error}</p>
              <button
                type="button"
                onClick={loadData}
                className="mt-3 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
              >
                Retry
              </button>
            </div>
          ) : filteredData.length === 0 ? (
            <div className="p-14 text-center">
              <FileText className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <p className="text-sm font-semibold text-slate-700">No records found</p>
              <p className="text-xs text-slate-500 mt-1">
                {search || fromDate || toDate
                  ? 'Try clearing your search or date filters.'
                  : 'No data has been recorded for this report yet.'}
              </p>
            </div>
          ) : (
            <div>
              {columns.length >= 6 && (
                <TableScrollBar
                  scrollRef={tableScrollRef}
                  frozenHint={`${columns[0]?.label || 'First column'} frozen`}
                />
              )}
              <div ref={tableScrollRef} className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                      {columns.map((col, i) => {
                        const isStickyFirst = columns.length >= 6 && i === 0;
                        return (
                          <th
                            key={i}
                            className={`px-3 py-2.5 border-r last:border-r-0 border-slate-200 whitespace-nowrap ${
                              isStickyFirst
                                ? 'md:sticky md:left-0 z-30 bg-slate-50 md:shadow-[3px_0_6px_-2px_rgba(15,23,42,0.08)]'
                                : ''
                            } ${
                              col.align === 'right'
                                ? 'text-right'
                                : col.align === 'center'
                                  ? 'text-center'
                                  : ''
                            }`}
                          >
                            {col.label}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredData.map((row, i) => (
                      <tr key={i} className="group hover:bg-slate-50 transition-colors">
                        {columns.map((col, j) => {
                          const isStickyFirst = columns.length >= 6 && j === 0;
                          const content = col.renderCell
                            ? col.renderCell(row[col.key], row)
                            : col.format
                              ? col.format(row[col.key], row)
                              : (row[col.key] ?? '—');
                          const billHref = getBillHref(row, col.key);
                          const partyHref = !billHref ? getPartyHref(row, col.key, category) : null;
                          const hasVisibleText =
                            row[col.key] !== null &&
                            row[col.key] !== undefined &&
                            String(row[col.key]).trim() !== '' &&
                            String(row[col.key]).trim() !== '-' &&
                            String(row[col.key]).trim() !== '—';
                          return (
                            <td
                              key={j}
                              className={`px-3 py-2 border-r last:border-r-0 border-slate-200 ${
                                isStickyFirst
                                  ? 'md:sticky md:left-0 z-20 bg-white group-hover:bg-slate-50 md:shadow-[3px_0_6px_-2px_rgba(15,23,42,0.08)]'
                                  : ''
                              } ${
                                col.align === 'right'
                                  ? 'text-right'
                                  : col.align === 'center'
                                    ? 'text-center'
                                    : ''
                              }`}
                            >
                              {billHref && hasVisibleText ? (
                                <Link
                                  href={billHref}
                                  className="font-mono font-semibold text-indigo-700 hover:underline"
                                  title="Open Bill"
                                >
                                  {content}
                                </Link>
                              ) : partyHref && hasVisibleText ? (
                                <Link
                                  href={partyHref}
                                  className="font-semibold text-blue-700 hover:underline"
                                  title="Open 360° Report"
                                >
                                  {content}
                                </Link>
                              ) : (
                                content
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
                      {columns.map((col, i) => {
                        const isStickyFirst = columns.length >= 6 && i === 0;
                        const stickyClass = isStickyFirst
                          ? 'md:sticky md:left-0 z-20 bg-slate-100 md:shadow-[3px_0_6px_-2px_rgba(15,23,42,0.08)]'
                          : '';
                        if (col.align === 'right' && !col.disableTotal) {
                          const sum = filteredData.reduce((acc, row) => {
                            const val = row[col.key];
                            return acc + (typeof val === 'number' ? val : 0);
                          }, 0);
                          return (
                            <td
                              key={i}
                              className={`px-3 py-2.5 border-r last:border-r-0 border-slate-200 text-right ${stickyClass}`}
                            >
                              {sum !== 0 ? (col.format ? col.format(sum, {}) : sum.toFixed(2)) : ''}
                            </td>
                          );
                        }
                        return (
                          <td
                            key={i}
                            className={`px-3 py-2.5 border-r last:border-r-0 border-slate-200 ${stickyClass} ${
                              col.align === 'right'
                                ? 'text-right'
                                : col.align === 'center'
                                  ? 'text-center'
                                  : ''
                            }`}
                          >
                            {i === 0 ? `Total (${filteredData.length} records)` : ''}
                          </td>
                        );
                      })}
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </DetailedReportShell>
  );
}
