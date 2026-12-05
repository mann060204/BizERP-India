'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, FileSpreadsheet, Printer, Download, RefreshCw } from 'lucide-react';
import Topbar from '../layout/Topbar';

interface DetailedReportShellProps {
  title: string;
  subtitle?: string;
  badge?: string;
  onExportExcel?: () => void;
  onExportPDF?: () => void;
  onRefresh?: () => void;
  loading?: boolean;
  filters?: React.ReactNode;
  summaryCards?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Shared chrome for detailed interactive reports matching the clean bordered
 * Item Batch / Stock Report UI with Excel export, PDF download, and Print support.
 */
export default function DetailedReportShell({
  title,
  subtitle,
  badge,
  onExportExcel,
  onExportPDF,
  onRefresh,
  loading,
  filters,
  summaryCards,
  children,
}: DetailedReportShellProps) {
  return (
    <div className="flex flex-col min-h-screen bg-[#f4f6f9]">
      <div className="print:hidden">
        <Topbar title={title} />
      </div>

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-5 py-5 space-y-4">
        {/* Header Bar */}
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Link
              href="/dashboard/reports"
              className="print:hidden mt-0.5 p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition"
              title="Back to Reports Center"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold text-slate-900 tracking-tight">{title}</h1>
                {badge && (
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                    {badge}
                  </span>
                )}
              </div>
              {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
            </div>
          </div>

          <div className="print:hidden flex flex-wrap items-center gap-2">
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            )}
            {onExportExcel && (
              <button
                type="button"
                onClick={onExportExcel}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-200 bg-emerald-50/70 text-xs font-bold text-emerald-800 hover:bg-emerald-100 transition shadow-sm"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                Excel
              </button>
            )}
            {onExportPDF && (
              <button
                type="button"
                onClick={onExportPDF}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 transition shadow-sm"
              >
                <Download className="w-4 h-4 text-slate-600" />
                PDF
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-slate-800 text-xs font-bold text-white hover:bg-slate-900 transition shadow-sm"
            >
              <Printer className="w-4 h-4" />
              Print/PDF
            </button>
          </div>
        </div>

        {/* Filter Strip */}
        {filters && (
          <div className="print:hidden bg-white border border-slate-200 rounded-xl px-4 py-3 shadow-sm">
            {filters}
          </div>
        )}

        {/* Summary Cards */}
        {summaryCards && <div>{summaryCards}</div>}

        {/* Content */}
        {children}
      </main>
    </div>
  );
}
