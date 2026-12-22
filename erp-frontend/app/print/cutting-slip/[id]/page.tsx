'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Loader2, Printer, Scissors, CheckSquare, Recycle, AlertTriangle } from 'lucide-react';
import { businessApi, cuttingOptimizerApi } from '../../../../lib/erp-api';
import {
  DEFAULT_KERF_MM,
  DEFAULT_REUSABLE_THRESHOLD_MM,
  formatMmAsFeetInches,
  formatMmInUnit,
} from '../../../../lib/cuttingUnits';
import { fmtDate } from '../../../../lib/report-export';
import PdfWatermark from '../../../../components/shared/PdfWatermark';

export default function PrintableCuttingSlipPage() {
  const params = useParams();
  const id = String(params?.id || '');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>('');
  const [job, setJob] = useState<any>(null);
  const [business, setBusiness] = useState<any>(null);

  useEffect(() => {
    if (!id) return;
    let active = true;
    Promise.all([cuttingOptimizerApi.getJob(id), businessApi.getProfile()])
      .then(([jobRes, bizRes]) => {
        if (!active) return;
        setJob(jobRes?.data || null);
        setBusiness(bizRes?.data?.business || null);
      })
      .catch((err: any) => {
        if (!active) return;
        setError(err?.response?.data?.message || 'Failed to load cutting instruction sheet');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <Loader2 className="w-10 h-10 animate-spin text-slate-400" />
      </div>
    );
  }

  if (error || !job) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 p-6 text-center">
        <AlertTriangle className="w-10 h-10 text-rose-500 mb-2" />
        <h2 className="text-lg font-bold text-slate-900">Unable to load Workshop Cutting Slip</h2>
        <p className="text-sm text-slate-600 mt-1">{error || 'Cutting job not found'}</p>
      </div>
    );
  }

  const unit = job.displayUnit || 'ft';
  const precision = job.precision ?? 2;
  const kerfMm = Number(job.kerfMm ?? DEFAULT_KERF_MM);
  const thresholdMm = Number(job.reusableThresholdMm ?? DEFAULT_REUSABLE_THRESHOLD_MM);
  const fmtLen = (mm: number) => formatMmInUnit(mm, unit, precision);
  const summary = job.summary || {};

  return (
    <div className="min-h-screen bg-slate-100 print:bg-white py-6 print:py-0 px-4 print:px-0">
      {/* Screen Toolbar */}
      <div className="max-w-4xl mx-auto mb-4 flex items-center justify-between bg-white border border-slate-200 rounded-xl px-4 py-3 shadow-sm print:hidden">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <Scissors className="w-4 h-4 text-indigo-600" />
          Workshop Cutting Instruction Slip — {job.jobNumber}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
          >
            <Printer className="w-3.5 h-3.5" /> Print Cutting Slip
          </button>
        </div>
      </div>

      {/* A4 Printable Document */}
      <div className="relative max-w-4xl mx-auto bg-white border border-slate-300 print:border-slate-800 rounded-xl print:rounded-none p-6 sm:p-8 shadow-sm print:shadow-none space-y-5 overflow-hidden">
        <PdfWatermark logo={business?.logo} multiPage />

        {/* Document Header */}
        <div className="relative z-10 border-b-2 border-slate-900 pb-4 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="flex items-start gap-3">
            {business?.logo && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={business.logo}
                alt={business.businessName || 'Logo'}
                className="w-14 h-14 object-contain border border-slate-200 rounded p-1 bg-white"
              />
            )}
            <div>
              <h1 className="text-xl font-black text-slate-900 uppercase tracking-tight">
                {business?.businessName || business?.name || 'BizERP Workshop'}
              </h1>
              <p className="text-xs text-slate-600 mt-0.5">
                {[business?.address?.street, business?.address?.city, business?.address?.state]
                  .filter(Boolean)
                  .join(', ')}
              </p>
              {business?.mobile && (
                <p className="text-xs font-semibold text-slate-700">Ph: {business.mobile}</p>
              )}
            </div>
          </div>

          <div className="sm:text-right">
            <div className="inline-block bg-slate-900 text-white text-xs font-bold uppercase tracking-wider px-3 py-1 rounded">
              WORKSHOP 1D CUTTING SLIP
            </div>
            <div className="text-lg font-black text-slate-900 mt-1">{job.jobNumber}</div>
            <div className="text-xs text-slate-600">
              Date: <strong>{fmtDate(job.jobDate)}</strong> • Status:{' '}
              <strong className="uppercase">{job.status}</strong>
            </div>
          </div>
        </div>

        {/* Order, Customer & Material Specs */}
        <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs">
          <div className="space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Order / Customer Details
            </div>
            <div className="text-sm font-bold text-slate-900">
              {job.customerName || job.customerId?.name || 'Walk-in / Workshop Stock Order'}
            </div>
            {job.customerId?.phone && <div className="text-slate-600">Phone: {job.customerId.phone}</div>}
            {job.referenceNo && (
              <div className="text-slate-700">
                Reference / Bill #: <strong>{job.referenceNo}</strong>
              </div>
            )}
          </div>

          <div className="space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Material &amp; Saw Specifications
            </div>
            <div className="text-sm font-bold text-slate-900">{job.materialName}</div>
            <div className="text-slate-700">
              Display Unit: <strong>{unit}</strong> • Blade Kerf Allowance: <strong>{kerfMm} mm</strong> per cut
            </div>
            <div className="text-slate-700">
              Reusable Remnant Rule: Leftover ≥ <strong>{fmtLen(thresholdMm)}</strong> ({thresholdMm} mm) → Keep in Cut-Piece Rack
            </div>
          </div>
        </div>

        {/* Overall Job Summary Bar */}
        <div className="relative z-10 grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
          <div className="border border-slate-200 rounded-lg p-2 bg-white">
            <div className="text-[10px] uppercase font-bold text-slate-500">Stock Pieces</div>
            <div className="text-base font-black text-slate-900">{summary.totalStockPiecesUsed || 0}</div>
          </div>
          <div className="border border-slate-200 rounded-lg p-2 bg-white">
            <div className="text-[10px] uppercase font-bold text-slate-500">Total Cuts</div>
            <div className="text-base font-black text-slate-900">{summary.totalCutsCompleted || 0}</div>
          </div>
          <div className="border border-slate-200 rounded-lg p-2 bg-white">
            <div className="text-[10px] uppercase font-bold text-slate-500">Kerf Allowance</div>
            <div className="text-base font-black text-slate-900">{summary.totalKerfLossMm || 0} mm</div>
          </div>
          <div className="border border-emerald-200 rounded-lg p-2 bg-emerald-50">
            <div className="text-[10px] uppercase font-bold text-emerald-800">Keep Remnants</div>
            <div className="text-base font-black text-emerald-800">
              {fmtLen(summary.totalReusableRemnantMm || 0)}
            </div>
          </div>
          <div className="border border-slate-200 rounded-lg p-2 bg-white">
            <div className="text-[10px] uppercase font-bold text-slate-500">Utilization</div>
            <div className="text-base font-black text-slate-900">{summary.utilizationPct || 0}%</div>
          </div>
        </div>

        {/* Piece-by-Piece Workshop Cutting Sequence */}
        <div className="relative z-10 space-y-4">
          <h2 className="text-sm font-black uppercase tracking-wide text-slate-900 border-b border-slate-200 pb-1.5">
            Step-by-Step Stock Cutting Instructions
          </h2>

          {(job.stockPlan || []).map((piece: any) => {
            const totalMm = Math.max(1, Number(piece.stockLengthMm || 1));
            const isRem = piece.sourceType === 'Remnant';
            const isKeepLeftover = piece.leftoverType === 'Reusable Remnant';
            return (
              <div
                key={piece.pieceIndex}
                className="border-2 border-slate-800 rounded-lg overflow-hidden break-inside-avoid"
              >
                {/* Piece Header */}
                <div className="bg-slate-900 text-white px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-black text-sm">STOCK PIECE #{piece.pieceIndex}</span>
                    <span className="bg-white/15 px-2 py-0.5 rounded font-semibold">
                      {isRem ? 'EXISTING REMNANT' : 'NEW STOCK'} • {piece.stockCode}
                    </span>
                  </div>
                  <div className="font-bold">
                    Length: {fmtLen(piece.stockLengthMm)} ({formatMmAsFeetInches(piece.stockLengthMm)} / {piece.stockLengthMm} mm)
                  </div>
                </div>

                <div className="p-3.5 space-y-3 bg-white">
                  <div className="text-xs bg-slate-50 border border-slate-200 rounded px-3 py-1.5 text-slate-800">
                    From <strong>{formatMmAsFeetInches(piece.stockLengthMm)}</strong> ({piece.stockCode}) → Cut:{' '}
                    <strong>
                      {(piece.assignedCuts || [])
                        .map((c: any) => `${c.rawInput || fmtLen(c.cutLengthMm)} (${c.label || 'Cut'})`)
                        .join(' + ')}
                    </strong>
                  </div>

                  {/* Simple Cut Map Bar */}
                  <div className="w-full h-6 bg-slate-100 border border-slate-300 rounded overflow-hidden flex text-[10px] font-bold">
                    {(piece.assignedCuts || []).map((c: any, idx: number) => {
                      const pct = Math.max(4, (c.cutLengthMm / totalMm) * 100);
                      return (
                        <div
                          key={c.cutId}
                          style={{ width: `${pct}%` }}
                          className="h-full bg-blue-100 border-r-2 border-slate-800 text-slate-900 flex items-center justify-center px-1 truncate"
                        >
                          #{idx + 1}: {fmtLen(c.cutLengthMm)}
                        </div>
                      );
                    })}
                    {piece.remainingLengthMm > 0 && (
                      <div
                        style={{ width: `${Math.max(4, (piece.remainingLengthMm / totalMm) * 100)}%` }}
                        className={`h-full flex items-center justify-center px-1 truncate ${
                          isKeepLeftover ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-50 text-amber-900'
                        }`}
                      >
                        Left: {fmtLen(piece.remainingLengthMm)}
                      </div>
                    )}
                  </div>

                  {/* Sequence Table */}
                  <table className="w-full text-xs border border-slate-200">
                    <thead className="bg-slate-100 text-slate-700">
                      <tr>
                        <th className="px-2.5 py-1.5 text-left w-10">Done</th>
                        <th className="px-2.5 py-1.5 text-left">Cut Step</th>
                        <th className="px-2.5 py-1.5 text-left">Order Tag / Window</th>
                        <th className="px-2.5 py-1.5 text-right">Cut Size ({unit})</th>
                        <th className="px-2.5 py-1.5 text-right">Feet &amp; Inches</th>
                        <th className="px-2.5 py-1.5 text-right">Exact mm</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {(piece.assignedCuts || []).map((c: any, idx: number) => (
                        <tr key={c.cutId}>
                          <td className="px-2.5 py-1.5 text-slate-400">
                            <CheckSquare className="w-4 h-4" />
                          </td>
                          <td className="px-2.5 py-1.5 font-bold text-slate-900">Cut {idx + 1}</td>
                          <td className="px-2.5 py-1.5 text-slate-700">{c.label || '-'}</td>
                          <td className="px-2.5 py-1.5 text-right font-black text-slate-900">
                            {fmtLen(c.cutLengthMm)}
                          </td>
                          <td className="px-2.5 py-1.5 text-right text-slate-700">
                            {formatMmAsFeetInches(c.cutLengthMm)}
                          </td>
                          <td className="px-2.5 py-1.5 text-right text-slate-600">{c.cutLengthMm} mm</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  {/* Leftover & Instruction Footer */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1 border-t border-slate-100">
                    <div className="text-slate-700">
                      Cuts: <strong>{piece.cutsCount}</strong> • Total Cut:{' '}
                      <strong>{fmtLen(piece.totalCutLengthMm)}</strong> • Blade Kerf:{' '}
                      <strong>{piece.kerfLossMm} mm</strong> ({Math.max(0, piece.cutsCount - 1)} × {kerfMm} mm)
                    </div>
                    <div
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded font-bold ${
                        isKeepLeftover
                          ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                          : piece.leftoverType === 'Scrap'
                          ? 'bg-amber-100 text-amber-900 border border-amber-300'
                          : 'bg-slate-100 text-slate-800'
                      }`}
                    >
                      {isKeepLeftover && <Recycle className="w-3.5 h-3.5" />}
                      Leftover: {fmtLen(piece.remainingLengthMm)} ({piece.remainingLengthMm} mm) —{' '}
                      {isKeepLeftover
                        ? `KEEP AS REUSABLE REMNANT${piece.createdCutPieceCode ? ` (${piece.createdCutPieceCode})` : ''}`
                        : piece.leftoverType === 'Scrap'
                        ? 'SCRAP (Below Threshold)'
                        : 'EXACT FIT (0 Leftover)'}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Notes & Workshop Sign-off */}
        <div className="relative z-10 pt-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <div className="font-bold text-slate-700">Workshop Notes:</div>
            <p className="text-slate-600 mt-0.5">{job.notes || 'Verify piece measurement before each saw cut.'}</p>
          </div>
          <div className="sm:text-right pt-4">
            <div className="inline-block border-t border-slate-400 pt-1 px-6 font-semibold text-slate-700">
              Operator / Karigar Signature
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
