'use client';

import React, { useState } from 'react';
import {
  CurtainRowComputed,
  CurtainRowInput,
  CurtainSectionExtras,
  CurtainSectionSummary,
  CurtainSettings,
  EstimationUnit,
  ESTIMATION_UNITS,
  formatConversionPreview,
  toInches,
} from '../../lib/estimationCalculator';
import {
  SlidersHorizontal,
  Plus,
  Trash2,
  Edit3,
  Check,
  ChevronDown,
  Info,
  X,
} from 'lucide-react';

export type { CurtainSettings, CurtainSectionExtras, CurtainSectionSummary };

interface Props {
  rows: CurtainRowComputed[];
  settings: CurtainSettings;
  extras: CurtainSectionExtras;
  summary: CurtainSectionSummary;
  onUpdateSettings: (next: CurtainSettings) => void;
  onResetSettings: () => void;
  onUpdateExtras: (patch: Partial<CurtainSectionExtras>) => void;
  onAddRow: () => void;
  onUpdateRow: (id: string, patch: Partial<CurtainRowInput>) => void;
  onDeleteRow: (id: string) => void;
  onBulkUnitChange: (unit: EstimationUnit) => void;
}

const fmtINR = (v: number) =>
  `₹${Number(v || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export default function CurtainEstimateSection({
  rows,
  settings,
  extras,
  summary,
  onUpdateSettings,
  onResetSettings,
  onUpdateExtras,
  onAddRow,
  onUpdateRow,
  onDeleteRow,
  onBulkUnitChange,
}: Props) {
  const [showSettingsDrawer, setShowSettingsDrawer] = useState(false);

  const activeMargin = settings.applyMarginInBackend
    ? Math.max(0, Number(settings.defaultHeightMargin || 0))
    : 0;

  return (
    <section className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
      {/* Section Header */}
      <div className="px-4 py-3 bg-[#f3ead8]/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
            CURTAIN ESTIMATE
          </h3>
          <span className="text-[11px] font-medium text-slate-600 bg-white/80 px-2 py-0.5 rounded-md border border-slate-200">
            Simplified Auto-Formula
          </span>

          <div className="inline-flex items-center gap-1.5 bg-white px-2 py-1 rounded-lg border border-slate-300">
            <span className="text-[11px] font-medium text-slate-500">Default Unit:</span>
            <select
              aria-label="Curtain bulk unit conversion"
              value={settings.defaultUnit}
              onChange={(e) => onBulkUnitChange(e.target.value as EstimationUnit)}
              className="text-[11px] font-bold text-slate-800 bg-transparent focus:outline-none cursor-pointer"
              title="Switch unit for new & existing curtain rows"
            >
              {ESTIMATION_UNITS.map((u) => (
                <option key={u.value} value={u.value}>
                  {u.short}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
              settings.applyMarginInBackend
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-slate-100 border-slate-200 text-slate-600'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                settings.applyMarginInBackend ? 'bg-emerald-500' : 'bg-slate-400'
              }`}
            />
            <span>
              Backend Margin:{' '}
              <strong>
                {settings.applyMarginInBackend ? `+${activeMargin} in` : 'Off (0 in)'}
              </strong>
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowSettingsDrawer(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-orange-50 text-slate-800 hover:text-orange-600 border border-slate-300 text-[11px] font-semibold transition shadow-sm"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-orange-600" />
            <span>Unit / Stitching &amp; Track Settings</span>
            <ChevronDown className="w-3 h-3 text-slate-400" />
          </button>
        </div>
      </div>

      {/* Simplified Curtain Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-slate-50/90 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-600">
              <th className="py-2.5 px-3 w-11 text-center">Sr.</th>
              <th className="py-2.5 px-3 text-left min-w-[165px]">Area / Room</th>
              <th className="py-2.5 px-3 text-left min-w-[175px]">
                Height
                <span className="block text-[9px] font-normal text-slate-400 normal-case">
                  (+{activeMargin}&quot; margin in backend)
                </span>
              </th>
              <th className="py-2.5 px-3 text-left min-w-[160px]">
                Width
                <span className="block text-[9px] font-normal text-slate-400 normal-case">
                  (Reference size)
                </span>
              </th>
              <th className="py-2.5 px-3 w-32 text-center">
                Panna
                <span className="block text-[9px] font-normal text-orange-600 normal-case">
                  (Manual Panels)
                </span>
              </th>
              <th className="py-2.5 px-3 w-40 text-right">
                Total Mtrs
                <span className="block text-[9px] font-normal text-orange-600 normal-case">
                  Round Up (+0.25 m step)
                </span>
              </th>
              <th className="py-2.5 px-3 w-20 text-center">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r, idx) => {
              const disabled = !!r.isLocked;
              const widthFeet = toInches(r.width, r.widthUnit) / 12;

              return (
                <tr
                  key={r.id}
                  className={`hover:bg-slate-50/60 transition ${disabled ? 'bg-slate-50/40' : ''}`}
                >
                  <td className="py-2.5 px-3 text-center font-bold text-slate-500">{idx + 1}</td>

                  {/* Area / Room */}
                  <td className="py-2.5 px-3">
                    <input
                      type="text"
                      disabled={disabled}
                      value={r.areaName}
                      onChange={(e) => onUpdateRow(r.id, { areaName: e.target.value })}
                      placeholder="Living Room"
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white disabled:bg-transparent disabled:border-transparent font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
                    />
                  </td>

                  {/* Height + Unit */}
                  <td className="py-2.5 px-3">
                    <div className="flex items-center rounded-lg border border-slate-200 bg-white overflow-hidden focus-within:ring-2 focus-within:ring-orange-500/30 focus-within:border-orange-500">
                      <input
                        type="number"
                        min={0}
                        step="any"
                        disabled={disabled}
                        value={r.height}
                        onChange={(e) =>
                          onUpdateRow(r.id, {
                            height: e.target.value === '' ? '' : Math.max(0, Number(e.target.value)),
                          })
                        }
                        className="w-20 px-2 py-1.5 text-xs font-bold text-slate-900 bg-transparent focus:outline-none"
                      />
                      <select
                        disabled={disabled}
                        value={r.heightUnit}
                        onChange={(e) =>
                          onUpdateRow(r.id, { heightUnit: e.target.value as EstimationUnit })
                        }
                        className="bg-slate-50 border-l border-slate-200 px-2 py-1.5 text-[11px] font-semibold text-slate-700 focus:outline-none cursor-pointer"
                      >
                        {ESTIMATION_UNITS.map((u) => (
                          <option key={u.value} value={u.value}>
                            {u.short}
                          </option>
                        ))}
                      </select>
                    </div>
                    <p
                      className="text-[10px] text-slate-400 mt-1 truncate"
                      title={formatConversionPreview(r.height, r.heightUnit)}
                    >
                      {Number(r.height || 0) > 0
                        ? `${r.heightInches.toFixed(1)}" + ${activeMargin}" = ${r.effectiveHeightInches.toFixed(1)}" (${r.metersPerPanna.toFixed(2)}m/panna)`
                        : 'Enter height'}
                    </p>
                  </td>

                  {/* Width + Unit */}
                  <td className="py-2.5 px-3">
                    <div className="flex items-center rounded-lg border border-slate-200 bg-white overflow-hidden focus-within:ring-2 focus-within:ring-orange-500/30 focus-within:border-orange-500">
                      <input
                        type="number"
                        min={0}
                        step="any"
                        disabled={disabled}
                        value={r.width}
                        onChange={(e) =>
                          onUpdateRow(r.id, {
                            width: e.target.value === '' ? '' : Math.max(0, Number(e.target.value)),
                          })
                        }
                        className="w-20 px-2 py-1.5 text-xs font-bold text-slate-900 bg-transparent focus:outline-none"
                      />
                      <select
                        disabled={disabled}
                        value={r.widthUnit}
                        onChange={(e) =>
                          onUpdateRow(r.id, { widthUnit: e.target.value as EstimationUnit })
                        }
                        className="bg-slate-50 border-l border-slate-200 px-2 py-1.5 text-[11px] font-semibold text-slate-700 focus:outline-none cursor-pointer"
                      >
                        {ESTIMATION_UNITS.map((u) => (
                          <option key={u.value} value={u.value}>
                            {u.short}
                          </option>
                        ))}
                      </select>
                    </div>
                    <p
                      className="text-[10px] text-slate-400 mt-1 truncate"
                      title={formatConversionPreview(r.width, r.widthUnit)}
                    >
                      {widthFeet.toFixed(2)} ft
                    </p>
                  </td>

                  {/* Manual Panna */}
                  <td className="py-2.5 px-3 text-center">
                    <input
                      type="number"
                      min={0}
                      step={1}
                      disabled={disabled}
                      value={r.panna}
                      onChange={(e) => {
                        const nextPanna =
                          e.target.value === ''
                            ? 0
                            : Math.max(0, Math.round(Number(e.target.value) || 0));
                        onUpdateRow(r.id, {
                          panna: nextPanna,
                          isManualPana: true,
                          manualPana: nextPanna,
                        });
                      }}
                      className="w-20 mx-auto px-2.5 py-1.5 rounded-lg bg-orange-50/70 border border-orange-200 text-xs font-extrabold text-center text-orange-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500 disabled:opacity-70"
                    />
                  </td>

                  {/* Total Mtrs (Rounded up to 0.25 step) */}
                  <td className="py-2.5 px-3 text-right">
                    <span
                      title={`Exact raw: ${r.rawTotalMeters.toFixed(2)} Mtr (rounded up to 0.25m step)`}
                      className="inline-block px-2.5 py-1 rounded-lg bg-slate-100 text-xs font-extrabold text-slate-900 whitespace-nowrap"
                    >
                      {r.totalMeters.toFixed(2)} Mtr
                    </span>
                    <div className="text-[10px] text-slate-400 mt-1">
                      {r.rawTotalMeters > 0
                        ? `Exact: ${r.rawTotalMeters.toFixed(2)}m → +0.25 step`
                        : '0.00m'}
                    </div>
                  </td>

                  {/* Actions */}
                  <td className="py-2.5 px-3 text-center">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onUpdateRow(r.id, { isLocked: !r.isLocked })}
                        className={`p-1.5 rounded-lg hover:bg-slate-100 ${
                          r.isLocked ? 'text-indigo-600' : 'text-emerald-600'
                        }`}
                        title={r.isLocked ? 'Edit Row' : 'Done Editing'}
                      >
                        {r.isLocked ? (
                          <Edit3 className="w-3.5 h-3.5" />
                        ) : (
                          <Check className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteRow(r.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                        title="Delete Row"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-slate-400 text-xs">
                  No curtain rows added yet. Click &ldquo;+ Add Row&rdquo; to begin.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Table Totals Footer Row */}
      <div className="bg-slate-50/80 border-t border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              All Total Panna:
            </span>
            <span className="px-2.5 py-0.5 rounded-md bg-orange-50 border border-orange-200 text-xs font-extrabold text-orange-600">
              {summary.totalPanna} Panna
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              All Total Fabric:
            </span>
            <span className="px-2.5 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-xs font-extrabold text-indigo-700">
              {summary.totalMeters.toFixed(2)} Mtrs
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onAddRow}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition shadow-sm"
        >
          <Plus className="w-3.5 h-3.5" /> Add Row
        </button>
      </div>

      {/* Section Summary & Billing Breakdown */}
      <div className="p-4 bg-[#f8fafc] border-t border-slate-200">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left: Active Rate & Backend Parameters (5 cols) */}
          <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5 text-orange-600" />
                Active Rate &amp; Backend Parameters
              </h4>
              <button
                type="button"
                onClick={() => setShowSettingsDrawer(true)}
                className="text-[11px] font-semibold text-orange-600 hover:underline"
              >
                Edit All &rarr;
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
                <span className="text-[11px] text-slate-500 block">Backend Margin</span>
                <span className="text-xs font-bold text-slate-900">
                  {settings.applyMarginInBackend ? `+${activeMargin} inches` : '0 inches (Off)'}
                </span>
                <span className="text-[10px] text-emerald-700 block mt-0.5">
                  Added before mtr conversion
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
                <span className="text-[11px] text-slate-500 block">Fabric Rate</span>
                <span className="text-xs font-bold text-slate-900">
                  ₹{settings.defaultRatePerMeter} / Mtr
                </span>
                <span className="text-[10px] text-slate-500 block mt-0.5">
                  Applied to Total Mtrs
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
                <span className="text-[11px] text-slate-500 block">Stitching Rate</span>
                <span className="text-xs font-bold text-slate-900">
                  ₹{settings.defaultStitchingPerPart} / Panna
                </span>
                <span className="text-[10px] text-slate-500 block mt-0.5">
                  Applied to Total Panna
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
                <span className="text-[11px] text-slate-500 block">Track / Channel Rate</span>
                <span className="text-xs font-bold text-slate-900">
                  ₹{summary.trackRatePerFt} / Ft
                </span>
                <span className="text-[10px] text-slate-500 block mt-0.5">
                  Editable Ft &times; Rate
                </span>
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-slate-900 text-slate-200 text-[11px] font-mono space-y-0.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-sans font-semibold">
                Backend Row Formula (0.25m Round Up):
              </div>
              <div className="text-sky-300">
                rawMtrs = ((Height_in + {activeMargin}&quot;) &times; 0.0254) &times; Panna
              </div>
              <div className="text-emerald-400 font-semibold">
                totalMtrs = Math.ceil(rawMtrs * 4) / 4
              </div>
            </div>
          </div>

          {/* Right: Curtain Section Billing Breakdown (7 cols) */}
          <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
            <div className="bg-[#f3ead8]/60 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
              <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-800">
                Curtain Section Billing Breakdown
              </h4>
              <span className="text-[10px] font-medium text-slate-500">
                Auto-Calculated + Editable Extras
              </span>
            </div>

            <div className="divide-y divide-slate-100 text-xs">
              {/* 1. Fabric Cost */}
              <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-800">1. Fabric Cost</div>
                  <div className="text-[11px] text-slate-500">
                    <strong className="text-slate-700">{summary.totalMeters.toFixed(2)}</strong> Mtrs
                    &times; ₹{settings.defaultRatePerMeter}/Mtr
                  </div>
                </div>
                <div className="font-bold text-slate-900">{fmtINR(summary.fabricCost)}</div>
              </div>

              {/* 2. Stitching Cost */}
              <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-800">
                    2. Stitching Cost (Panna-Wise)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    <strong className="text-slate-700">{summary.totalPanna}</strong> Panna &times; ₹
                    {settings.defaultStitchingPerPart}/Panna
                  </div>
                </div>
                <div className="font-bold text-slate-900">{fmtINR(summary.stitchingCost)}</div>
              </div>

              {/* 3. Track / Channel */}
              <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-slate-50/50">
                <div className="space-y-1">
                  <div className="font-semibold text-slate-800">3. Track / Channel</div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        step="0.5"
                        value={extras.trackFeet}
                        onChange={(e) =>
                          onUpdateExtras({
                            trackFeet:
                              e.target.value === '' ? '' : Math.max(0, Number(e.target.value)),
                          })
                        }
                        className="w-16 px-2 py-1 rounded-md border border-slate-300 bg-white font-bold text-slate-900 text-center focus:outline-none focus:border-orange-500"
                      />
                      <span className="text-slate-600 font-medium">ft</span>
                    </div>
                    <span className="text-slate-400">&times;</span>
                    <div className="flex items-center gap-1">
                      <span className="text-slate-500">₹</span>
                      <input
                        type="number"
                        min={0}
                        value={extras.trackRatePerFt}
                        onChange={(e) => {
                          const nextRate =
                            e.target.value === '' ? '' : Math.max(0, Number(e.target.value));
                          onUpdateExtras({ trackRatePerFt: nextRate });
                          onUpdateSettings({
                            ...settings,
                            defaultTrackRatePerFt: Number(nextRate || 0),
                          });
                        }}
                        className="w-20 px-2 py-1 rounded-md border border-slate-300 bg-white font-bold text-slate-900 text-center focus:outline-none focus:border-orange-500"
                      />
                      <span className="text-slate-600 font-medium">/ft</span>
                    </div>
                  </div>
                </div>
                <div className="font-bold text-slate-900">{fmtINR(summary.trackCost)}</div>
              </div>

              {/* 4. Installation Charge */}
              <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-slate-800">4. Installation Charge</div>
                  <div className="text-[11px] text-slate-400">Fitting &amp; hardware mounting</div>
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-xs font-bold text-slate-400">₹</span>
                  <input
                    type="number"
                    min={0}
                    value={extras.installationCharge}
                    onChange={(e) =>
                      onUpdateExtras({
                        installationCharge:
                          e.target.value === '' ? '' : Math.max(0, Number(e.target.value)),
                      })
                    }
                    className="w-24 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-right font-bold text-slate-900 focus:outline-none focus:border-orange-500"
                  />
                </div>
              </div>

              {/* 5. Extra Work */}
              <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-slate-800">5. Extra Work</div>
                  <div className="text-[11px] text-slate-400">
                    Tie-backs, pelmet, alterations, etc.
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-xs font-bold text-slate-400">₹</span>
                  <input
                    type="number"
                    min={0}
                    value={extras.extraWorkCharge}
                    onChange={(e) =>
                      onUpdateExtras({
                        extraWorkCharge:
                          e.target.value === '' ? '' : Math.max(0, Number(e.target.value)),
                      })
                    }
                    className="w-24 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-right font-bold text-slate-900 focus:outline-none focus:border-orange-500"
                  />
                </div>
              </div>

              {/* 6. Transport Charge */}
              <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-slate-800">6. Transport Charge</div>
                  <div className="text-[11px] text-slate-400">Site delivery &amp; logistics</div>
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-xs font-bold text-slate-400">₹</span>
                  <input
                    type="number"
                    min={0}
                    value={extras.transportCharge}
                    onChange={(e) =>
                      onUpdateExtras({
                        transportCharge:
                          e.target.value === '' ? '' : Math.max(0, Number(e.target.value)),
                      })
                    }
                    className="w-24 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-right font-bold text-slate-900 focus:outline-none focus:border-orange-500"
                  />
                </div>
              </div>

              {/* Curtain Section Grand Total */}
              <div className="px-4 py-3 bg-gradient-to-r from-orange-50 to-amber-50 flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-orange-900">
                    Curtain Section Grand Total
                  </div>
                  <div className="text-[10px] text-orange-700">
                    {rows.length === 0
                      ? 'Add at least one curtain row to calculate section charges'
                      : 'Fabric + Stitching + Track + Installation + Extras'}
                  </div>
                </div>
                <div className="text-lg font-black text-orange-600">
                  {fmtINR(summary.grandSectionTotal)}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Settings Slide-Over Drawer ("Unit / Stitching & Track Settings") */}
      {showSettingsDrawer && (
        <div className="fixed inset-0 z-[60] flex justify-end">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={() => setShowSettingsDrawer(false)}
          />
          <div className="relative z-10 h-full w-full max-w-md bg-white shadow-2xl flex flex-col border-l border-slate-200">
            {/* Drawer Header */}
            <div className="px-5 py-4 bg-[#f3ead8] border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Unit / Stitching &amp; Track Settings
                </h3>
                <p className="text-xs text-slate-600">
                  Configure backend margin &amp; default section rates
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSettingsDrawer(false)}
                className="p-1.5 rounded-lg bg-white/80 hover:bg-white text-slate-600 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* Toggle Backend Margin */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <label
                      htmlFor="toggleBackendMargin"
                      className="text-xs font-bold text-slate-900 cursor-pointer"
                    >
                      Apply Backend Margin
                    </label>
                    <p className="text-[11px] text-slate-500">
                      Automatically adds margin inches to Height before converting to meters
                    </p>
                  </div>
                  <input
                    id="toggleBackendMargin"
                    type="checkbox"
                    checked={settings.applyMarginInBackend}
                    onChange={(e) =>
                      onUpdateSettings({
                        ...settings,
                        applyMarginInBackend: e.target.checked,
                      })
                    }
                    className="w-4 h-4 accent-orange-600 rounded cursor-pointer"
                  />
                </div>

                <div className={settings.applyMarginInBackend ? '' : 'opacity-50'}>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Default Fabric Margin (Inches)
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      min={0}
                      step={1}
                      disabled={!settings.applyMarginInBackend}
                      value={settings.defaultHeightMargin}
                      onChange={(e) =>
                        onUpdateSettings({
                          ...settings,
                          defaultHeightMargin: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs font-bold text-slate-900 focus:outline-none focus:border-orange-500 disabled:bg-slate-100"
                    />
                    <span className="absolute right-3 top-2 text-[11px] font-semibold text-slate-400">
                      inches
                    </span>
                  </div>
                </div>
              </div>

              {/* Fabric Rate */}
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Default Fabric Rate (₹ / Mtr)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2 text-xs font-bold text-slate-400">₹</span>
                  <input
                    type="number"
                    min={0}
                    value={settings.defaultRatePerMeter}
                    onChange={(e) =>
                      onUpdateSettings({
                        ...settings,
                        defaultRatePerMeter: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full pl-7 pr-14 py-2 rounded-lg bg-slate-50 border border-slate-300 text-xs font-bold text-slate-900 focus:bg-white focus:outline-none focus:border-orange-500"
                  />
                  <span className="absolute right-3 top-2 text-[11px] font-medium text-slate-400">
                    / Mtr
                  </span>
                </div>
              </div>

              {/* Stitching Rate */}
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Default Stitching Rate (₹ / Panna)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2 text-xs font-bold text-slate-400">₹</span>
                  <input
                    type="number"
                    min={0}
                    value={settings.defaultStitchingPerPart}
                    onChange={(e) =>
                      onUpdateSettings({
                        ...settings,
                        defaultStitchingPerPart: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full pl-7 pr-16 py-2 rounded-lg bg-slate-50 border border-slate-300 text-xs font-bold text-slate-900 focus:bg-white focus:outline-none focus:border-orange-500"
                  />
                  <span className="absolute right-3 top-2 text-[11px] font-medium text-slate-400">
                    / Panna
                  </span>
                </div>
              </div>

              {/* Track / Channel Rate */}
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Track / Channel Rate (₹ / Ft)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2 text-xs font-bold text-slate-400">₹</span>
                  <input
                    type="number"
                    min={0}
                    value={settings.defaultTrackRatePerFt}
                    onChange={(e) => {
                      const nextRate = Math.max(0, Number(e.target.value) || 0);
                      onUpdateSettings({
                        ...settings,
                        defaultTrackRatePerFt: nextRate,
                      });
                      onUpdateExtras({ trackRatePerFt: nextRate });
                    }}
                    className="w-full pl-7 pr-12 py-2 rounded-lg bg-slate-50 border border-slate-300 text-xs font-bold text-slate-900 focus:bg-white focus:outline-none focus:border-orange-500"
                  />
                  <span className="absolute right-3 top-2 text-[11px] font-medium text-slate-400">
                    / Ft
                  </span>
                </div>
              </div>

              {/* Default Installation Charge */}
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Default Installation Charge (₹)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2 text-xs font-bold text-slate-400">₹</span>
                  <input
                    type="number"
                    min={0}
                    value={settings.defaultInstallationCharge}
                    onChange={(e) => {
                      const nextCharge = Math.max(0, Number(e.target.value) || 0);
                      onUpdateSettings({
                        ...settings,
                        defaultInstallationCharge: nextCharge,
                      });
                      onUpdateExtras({ installationCharge: nextCharge });
                    }}
                    className="w-full pl-7 pr-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-xs font-bold text-slate-900 focus:bg-white focus:outline-none focus:border-orange-500"
                  />
                </div>
              </div>
            </div>

            {/* Drawer Footer */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onResetSettings}
                className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Reset Defaults
              </button>
              <button
                type="button"
                onClick={() => setShowSettingsDrawer(false)}
                className="px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold shadow-sm"
              >
                Apply &amp; Close
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
