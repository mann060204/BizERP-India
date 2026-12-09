'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import Topbar from '../../../../../components/layout/Topbar';
import { quotationConversionApi } from '../../../../../lib/erp-api';
import { exportReportExcel, exportReportPDF, fmtINR, fmtDate, ExportColumn } from '../../../../../lib/report-export';
import {
  TrendingUp,
  FileText,
  CheckCircle2,
  Clock,
  XCircle,
  FileSpreadsheet,
  Printer,
  RotateCcw,
  Loader2,
  Percent,
  CalendarPlus,
} from 'lucide-react';
import toast from 'react-hot-toast';

type ViewMode = 'salesperson' | 'monthly' | 'datewise' | 'customer' | 'lost' | 'detail';

const MONTHS = [
  { val: '1', label: 'January' },
  { val: '2', label: 'February' },
  { val: '3', label: 'March' },
  { val: '4', label: 'April' },
  { val: '5', label: 'May' },
  { val: '6', label: 'June' },
  { val: '7', label: 'July' },
  { val: '8', label: 'August' },
  { val: '9', label: 'September' },
  { val: '10', label: 'October' },
  { val: '11', label: 'November' },
  { val: '12', label: 'December' },
];

export default function QuotationConversionReportPage() {
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<ViewMode>('salesperson');
  const [summary, setSummary] = useState<any>({
    totalCount: 0,
    totalValue: 0,
    convertedCount: 0,
    convertedValue: 0,
    pendingCount: 0,
    pendingValue: 0,
    lostCount: 0,
    lostValue: 0,
    ratio: '0:0',
    countConversionPct: 0,
    valueConversionPct: 0,
    avgClosingDays: 0,
  });
  const [salespersonRows, setSalespersonRows] = useState<any[]>([]);
  const [monthlyRows, setMonthlyRows] = useState<any[]>([]);
  const [datewiseRows, setDatewiseRows] = useState<any[]>([]);
  const [customerRows, setCustomerRows] = useState<any[]>([]);
  const [lostReasonRows, setLostReasonRows] = useState<any[]>([]);
  const [quotations, setQuotations] = useState<any[]>([]);
  const [filterOptions, setFilterOptions] = useState<{
    salespersons: string[];
    customers: { _id: string; name: string }[];
    lostReasons: string[];
  }>({ salespersons: [], customers: [], lostReasons: [] });

  // Filters
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [month, setMonth] = useState('');
  const [year, setYear] = useState('');
  const [salesperson, setSalesperson] = useState('ALL');
  const [customerId, setCustomerId] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [lostReason, setLostReason] = useState('ALL');

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await quotationConversionApi.report({
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        month: month || undefined,
        year: year || undefined,
        salesperson: salesperson !== 'ALL' ? salesperson : undefined,
        customerId: customerId !== 'ALL' ? customerId : undefined,
        status: status !== 'ALL' ? status : undefined,
        lostReason: lostReason !== 'ALL' ? lostReason : undefined,
      });
      setSummary(res.summary || {});
      setSalespersonRows(res.salespersonRows || []);
      setMonthlyRows(res.monthlyRows || []);
      setDatewiseRows(res.datewiseRows || []);
      setCustomerRows(res.customerRows || []);
      setLostReasonRows(res.lostReasonRows || []);
      setQuotations(res.quotations || []);
      if (res.filterOptions) setFilterOptions(res.filterOptions);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to load quotation conversion report');
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, month, year, salesperson, customerId, status, lostReason]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const handleScheduleFollowUp = async (qId: string, qNo: string) => {
    const defaultDate = new Date(Date.now() + 2 * 86_400_000).toISOString().split('T')[0];
    const picked = window.prompt(`Schedule follow-up date (YYYY-MM-DD) for ${qNo}:`, defaultDate);
    if (!picked) return;
    try {
      await quotationConversionApi.scheduleFollowUp(qId, { followUpDate: picked });
      toast.success(`Follow-up reminder scheduled for ${picked}`);
      await loadReport();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to schedule follow-up');
    }
  };

  const activeGroupRows =
    view === 'salesperson'
      ? salespersonRows
      : view === 'monthly'
      ? monthlyRows
      : view === 'datewise'
      ? datewiseRows
      : customerRows;

  const groupExportCols: ExportColumn[] = [
    { label: view === 'salesperson' ? 'Salesperson' : view === 'monthly' ? 'Month' : view === 'datewise' ? 'Date' : 'Customer', getValue: (r) => r.label },
    { label: 'Total Quotations', getValue: (r) => `${r.totalCount} (Rs.${r.totalValue})` },
    { label: 'Converted Bills', getValue: (r) => `${r.convertedCount} (Rs.${r.convertedValue})` },
    { label: 'Pending', getValue: (r) => r.pendingCount },
    { label: 'Lost', getValue: (r) => r.lostCount },
    { label: 'Ratio', getValue: (r) => r.ratio },
    { label: 'Count %', getValue: (r) => `${r.countConversionPct}%` },
    { label: 'Value %', getValue: (r) => `${r.valueConversionPct}%` },
    { label: 'Avg Days', getValue: (r) => r.avgClosingDays },
  ];

  const detailExportCols: ExportColumn[] = [
    { label: 'Quotation #', getValue: (r) => r.quotationNumber },
    { label: 'Date', getValue: (r) => fmtDate(r.quotationDate) },
    { label: 'Customer', getValue: (r) => r.customerSnapshot?.name || '-' },
    { label: 'Salesperson', getValue: (r) => r.salespersonName || '-' },
    { label: 'Amount (Rs)', getValue: (r) => Number(r.grandTotal || 0).toFixed(2) },
    { label: 'Status', getValue: (r) => r.status },
    { label: 'Linked Invoice', getValue: (r) => r.convertedInvoiceNumber || '-' },
    { label: 'Lost Reason', getValue: (r) => r.lostReason || '-' },
  ];

  const handleExcel = () => {
    if (view === 'detail') {
      exportReportExcel('Quotation_Conversion_Detail', 'Quotations', detailExportCols, quotations);
    } else if (view === 'lost') {
      exportReportExcel(
        'Lost_Quotation_Analysis',
        'Lost Reasons',
        [
          { label: 'Lost Reason', getValue: (r) => r.reason },
          { label: 'Count', getValue: (r) => r.count },
          { label: 'Value (Rs)', getValue: (r) => r.value },
          { label: 'Share %', getValue: (r) => `${r.sharePct}%` },
        ],
        lostReasonRows
      );
    } else {
      exportReportExcel(`Quotation_Conversion_${view}`, 'Conversion', groupExportCols, activeGroupRows);
    }
  };

  const handlePDF = () => {
    const subtitle = `Ratio: ${summary.ratio} | Count Conv: ${summary.countConversionPct}% | Value Conv: ${summary.valueConversionPct}%`;
    if (view === 'detail') {
      exportReportPDF('Quotation_Conversion_Report', 'Quotation Conversion Report (Detail)', subtitle, detailExportCols, quotations);
    } else if (view === 'lost') {
      exportReportPDF(
        'Lost_Quotation_Analysis',
        'Lost Quotation Reason Analysis',
        subtitle,
        [
          { label: 'Lost Reason', getValue: (r) => r.reason },
          { label: 'Lost Quotations', getValue: (r) => r.count },
          { label: 'Lost Value (Rs)', getValue: (r) => r.value },
          { label: 'Share %', getValue: (r) => `${r.sharePct}%` },
        ],
        lostReasonRows
      );
    } else {
      exportReportPDF('Quotation_Conversion_Report', 'Quotation to Sales Bill Conversion Report', subtitle, groupExportCols, activeGroupRows);
    }
  };

  return (
    <div className="flex flex-col min-h-screen bg-slate-50">
      <Topbar title="Quotation Conversion Report" />

      <main className="flex-1 max-w-[1440px] mx-auto w-full p-5 space-y-5 print:p-0">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                <TrendingUp className="w-5 h-5" />
              </span>
              Quotation to Sales Bill Conversion Report
            </h2>
            <p className="text-slate-500 text-sm mt-1">
              Track conversion ratios, salesperson performance, pending follow-ups &amp; lost quotation reasons.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <Link
              href="/dashboard/reminders"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100 text-xs font-bold"
            >
              <Clock className="w-4 h-4" /> Pending Follow-Ups
            </Link>
            <button type="button" onClick={handleExcel} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold">
              <FileSpreadsheet className="w-4 h-4" /> Excel
            </button>
            <button type="button" onClick={handlePDF} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold">
              <FileText className="w-4 h-4" /> PDF
            </button>
            <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold">
              <Printer className="w-4 h-4" /> Print
            </button>
          </div>
        </div>

        {/* 5 Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          <div className="glass rounded-2xl p-4 border border-slate-200">
            <div className="flex items-center justify-between text-slate-500 text-[11px] font-bold uppercase">
              <span>Total Quotations</span>
              <FileText className="w-4 h-4 text-slate-600" />
            </div>
            <p className="text-2xl font-extrabold text-slate-900 mt-1">{summary.totalCount || 0}</p>
            <p className="text-xs font-semibold text-slate-600 mt-0.5">{fmtINR(summary.totalValue)}</p>
          </div>

          <div className="glass rounded-2xl p-4 border border-emerald-200 bg-emerald-50/40">
            <div className="flex items-center justify-between text-emerald-700 text-[11px] font-bold uppercase">
              <span>Converted to Bill</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            </div>
            <p className="text-2xl font-extrabold text-emerald-700 mt-1">{summary.convertedCount || 0}</p>
            <p className="text-xs font-semibold text-emerald-700 mt-0.5">{fmtINR(summary.convertedValue)}</p>
          </div>

          <div className="glass rounded-2xl p-4 border border-amber-200 bg-amber-50/40">
            <div className="flex items-center justify-between text-amber-800 text-[11px] font-bold uppercase">
              <span>Pending Follow-up</span>
              <Clock className="w-4 h-4 text-amber-600" />
            </div>
            <p className="text-2xl font-extrabold text-amber-800 mt-1">{summary.pendingCount || 0}</p>
            <p className="text-xs font-semibold text-amber-800 mt-0.5">{fmtINR(summary.pendingValue)}</p>
          </div>

          <div className="glass rounded-2xl p-4 border border-rose-200 bg-rose-50/40">
            <div className="flex items-center justify-between text-rose-700 text-[11px] font-bold uppercase">
              <span>Lost / Cancelled</span>
              <XCircle className="w-4 h-4 text-rose-600" />
            </div>
            <p className="text-2xl font-extrabold text-rose-700 mt-1">{summary.lostCount || 0}</p>
            <p className="text-xs font-semibold text-rose-700 mt-0.5">{fmtINR(summary.lostValue)}</p>
          </div>

          <div className="glass rounded-2xl p-4 border border-indigo-200 bg-indigo-50/50">
            <div className="flex items-center justify-between text-indigo-700 text-[11px] font-bold uppercase">
              <span>Overall Conversion</span>
              <Percent className="w-4 h-4 text-indigo-600" />
            </div>
            <p className="text-2xl font-extrabold text-indigo-900 mt-1">Ratio {summary.ratio || '0:0'}</p>
            <p className="text-xs font-bold text-indigo-700 mt-0.5">
              Count: {summary.countConversionPct || 0}% • Value: {summary.valueConversionPct || 0}%
            </p>
          </div>
        </div>

        {/* View Switch Tabs */}
        <div className="flex flex-wrap gap-2 print:hidden">
          {[
            { key: 'salesperson', label: 'Salesperson-wise' },
            { key: 'monthly', label: 'Monthly' },
            { key: 'datewise', label: 'Date-wise' },
            { key: 'customer', label: 'Customer-wise' },
            { key: 'lost', label: `Lost Reason Analysis (${lostReasonRows.length})` },
            { key: 'detail', label: `All Quotations (${quotations.length})` },
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setView(t.key as ViewMode)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
                view === t.key
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Filters */}
        <div className="glass rounded-2xl p-4 border border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-8 gap-3 items-end print:hidden">
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">From Date</label>
            <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="erp-input w-full rounded-lg py-1.5" />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">To Date</label>
            <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="erp-input w-full rounded-lg py-1.5" />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Month</label>
            <select value={month} onChange={(e) => setMonth(e.target.value)} className="erp-input w-full rounded-lg py-1.5">
              <option value="">All Months</option>
              {MONTHS.map((m) => <option key={m.val} value={m.val}>{m.label}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Year</label>
            <input type="number" placeholder="e.g. 2026" value={year} onChange={(e) => setYear(e.target.value)} className="erp-input w-full rounded-lg py-1.5" />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Salesperson</label>
            <select value={salesperson} onChange={(e) => setSalesperson(e.target.value)} className="erp-input w-full rounded-lg py-1.5">
              <option value="ALL">All Salespersons</option>
              {filterOptions.salespersons.map((sp) => <option key={sp} value={sp}>{sp}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Customer</label>
            <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} className="erp-input w-full rounded-lg py-1.5">
              <option value="ALL">All Customers</option>
              {filterOptions.customers.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Status</label>
            <select value={status} onChange={(e) => setStatus(e.target.value)} className="erp-input w-full rounded-lg py-1.5">
              <option value="ALL">All Statuses</option>
              <option value="CONVERTED_ALL">Converted</option>
              <option value="PENDING_ALL">Pending Follow-up</option>
              <option value="LOST_ALL">Lost / Cancelled</option>
              <option value="Draft">Draft</option>
              <option value="Sent">Sent</option>
              <option value="Accepted">Accepted</option>
            </select>
          </div>
          <div className="flex gap-1.5 items-end">
            <div className="flex-1">
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Lost Reason</label>
              <select value={lostReason} onChange={(e) => setLostReason(e.target.value)} className="erp-input w-full rounded-lg py-1.5">
                <option value="ALL">All Reasons</option>
                {filterOptions.lostReasons.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
            <button
              type="button"
              onClick={() => {
                setDateFrom('');
                setDateTo('');
                setMonth('');
                setYear('');
                setSalesperson('ALL');
                setCustomerId('ALL');
                setStatus('ALL');
                setLostReason('ALL');
              }}
              className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600"
              title="Reset Filters"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Table Section */}
        <div className="glass rounded-2xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            {loading ? (
              <div className="p-12 text-center text-slate-400">
                <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2" /> Loading quotation metrics...
              </div>
            ) : view === 'lost' ? (
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="bg-slate-100/80 border-b border-slate-200 text-[11px] uppercase text-slate-600 font-bold">
                    <th className="px-4 py-3">Lost / Cancelled Reason</th>
                    <th className="px-4 py-3 text-center">Quotations Lost</th>
                    <th className="px-4 py-3 text-right">Lost Value (₹)</th>
                    <th className="px-4 py-3 text-right">Share of Lost (%)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {lostReasonRows.length === 0 ? (
                    <tr><td colSpan={4} className="p-12 text-center text-slate-400">No lost or cancelled quotations found.</td></tr>
                  ) : lostReasonRows.map((r) => (
                    <tr key={r.reason} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-bold text-slate-900">{r.reason}</td>
                      <td className="px-4 py-3 text-center font-semibold text-rose-700">{r.count}</td>
                      <td className="px-4 py-3 text-right font-bold">{fmtINR(r.value)}</td>
                      <td className="px-4 py-3 text-right font-semibold">{r.sharePct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : view === 'detail' ? (
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="bg-slate-100/80 border-b border-slate-200 text-[11px] uppercase text-slate-600 font-bold">
                    <th className="px-4 py-3">Quotation #</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Salesperson</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3 text-center">Status</th>
                    <th className="px-4 py-3">Linked Invoice / Lost Reason</th>
                    <th className="px-4 py-3 text-center print:hidden">Follow-up</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {quotations.length === 0 ? (
                    <tr><td colSpan={8} className="p-12 text-center text-slate-400">No quotations match the selected filters.</td></tr>
                  ) : quotations.map((q) => (
                    <tr key={q._id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono font-bold text-indigo-700">
                        <Link href={`/dashboard/quotations/${q._id}/edit`} className="hover:underline">{q.quotationNumber}</Link>
                      </td>
                      <td className="px-4 py-3">{fmtDate(q.quotationDate)}</td>
                      <td className="px-4 py-3 font-medium text-slate-900">{q.customerSnapshot?.name || '-'}</td>
                      <td className="px-4 py-3">{q.salespersonName}</td>
                      <td className="px-4 py-3 text-right font-bold">{fmtINR(q.grandTotal)}</td>
                      <td className="px-4 py-3 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          ['Converted', 'Invoiced'].includes(q.status)
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : ['Rejected', 'Cancelled'].includes(q.status)
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}>
                          {q.status}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {q.convertedInvoiceId ? (
                          <Link href={`/dashboard/sales/${q.convertedInvoiceId}/edit`} className="font-mono font-bold text-emerald-700 hover:underline">
                            {q.convertedInvoiceNumber || 'View Invoice'}
                          </Link>
                        ) : q.lostReason ? (
                          <span className="text-rose-700 font-semibold">{q.lostReason}{q.lostRemarks ? ` — ${q.lostRemarks}` : ''}</span>
                        ) : (
                          <span className="text-slate-400">{q.pendingDays > 0 ? `${q.pendingDays}d pending` : '-'}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center print:hidden">
                        {!['Converted', 'Invoiced', 'Rejected', 'Cancelled'].includes(q.status) && (
                          <button
                            type="button"
                            onClick={() => handleScheduleFollowUp(q._id, q.quotationNumber)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-bold"
                          >
                            <CalendarPlus className="w-3 h-3" /> {q.followUpDate ? fmtDate(q.followUpDate) : 'Schedule'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="bg-slate-100/80 border-b border-slate-200 text-[11px] uppercase text-slate-600 font-bold">
                    <th className="px-4 py-3">
                      {view === 'salesperson' ? 'Salesperson (Sold By)' : view === 'monthly' ? 'Month' : view === 'datewise' ? 'Date' : 'Customer'}
                    </th>
                    <th className="px-4 py-3 text-right">Total Quotations</th>
                    <th className="px-4 py-3 text-right">Converted Bills</th>
                    <th className="px-4 py-3 text-center">Pending</th>
                    <th className="px-4 py-3 text-center">Lost</th>
                    <th className="px-4 py-3 text-center">Ratio</th>
                    <th className="px-4 py-3 text-right">Count Conv %</th>
                    <th className="px-4 py-3 text-right">Value Conv %</th>
                    <th className="px-4 py-3 text-right">Avg Closing Days</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {activeGroupRows.length === 0 ? (
                    <tr><td colSpan={9} className="p-12 text-center text-slate-400">No quotation data available.</td></tr>
                  ) : activeGroupRows.map((row) => (
                    <tr key={row.label} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-bold text-slate-900">{row.label}</td>
                      <td className="px-4 py-3 text-right">
                        <span className="font-bold text-slate-900">{row.totalCount}</span>{' '}
                        <span className="text-slate-500">({fmtINR(row.totalValue)})</span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span className="font-bold text-emerald-700">{row.convertedCount}</span>{' '}
                        <span className="text-emerald-700/80">({fmtINR(row.convertedValue)})</span>
                      </td>
                      <td className="px-4 py-3 text-center font-semibold text-amber-700">{row.pendingCount}</td>
                      <td className="px-4 py-3 text-center font-semibold text-rose-700">{row.lostCount}</td>
                      <td className="px-4 py-3 text-center font-mono font-bold text-indigo-700">{row.ratio}</td>
                      <td className="px-4 py-3 text-right font-bold text-indigo-700">{row.countConversionPct}%</td>
                      <td className="px-4 py-3 text-right font-bold text-emerald-700">{row.valueConversionPct}%</td>
                      <td className="px-4 py-3 text-right">{row.avgClosingDays}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
