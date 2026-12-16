'use client';

import React, { useState } from 'react';
import {
  BLIND_TYPE_OPTIONS,
  BlindType,
  BlindsRowComputed,
  BlindsRowInput,
  BlindsSectionExtras,
  BlindsSectionSummary,
  BlindsSettings,
  EstimationUnit,
  ESTIMATION_UNITS,
  formatConversionPreview,
} from '../../lib/estimationCalculator';
import EstimationProductInput from './EstimationProductInput';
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

export type { BlindsSettings, BlindsSectionExtras, BlindsSectionSummary };

interface Props {
  rows: BlindsRowComputed[];
  settings: BlindsSettings;
  extras: BlindsSectionExtras;
  summary: BlindsSectionSummary;
  products?: any[];
  onUpdateSettings: (next: BlindsSettings) => void;
  onResetSettings: () => void;
  onUpdateExtras: (patch: Partial<BlindsSectionExtras>) => void;
  onAddRow: () => void;
  onUpdateRow: (id: string, patch: Partial<BlindsRowInput>) => void;
  onDeleteRow: (id: string) => void;
  onBulkUnitChange: (unit: EstimationUnit) => void;
}

const fmtINR = (v: number) =>
  `₹${Number(v || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export default function BlindsEstimateSection({
  rows,
  settings,
  extras,
  summary,
  products = [],
  onUpdateSettings,
  onResetSettings,
  onUpdateExtras,
  onAddRow,
  onUpdateRow,
  onDeleteRow,
  onBulkUnitChange,
}: Props) {
  const [showSettingsDrawer, setShowSettingsDrawer] = useState(false);

  return (
    <section className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 bg-[#f3ead8]/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
            BLINDS ESTIMATE
          </h3>
          <span className="text-[11px] font-medium text-slate-600 bg-white/80 px-2 py-0.5 rounded-md border border-slate-200">
            Roller / Zebra / Digital / Chip (Sq.Ft)
          </span>

          <div className="inline-flex items-center gap-1.5 bg-white px-2 py-1 rounded-lg border border-slate-300">
            <span className="text-[11px] font-medium text-slate-500">Default Unit:</span>
            <select
              aria-label="Blinds bulk unit conversion"
              value={settings.defaultUnit}
              onChange={(e) => onBulkUnitChange(e.target.value as EstimationUnit)}
              className="text-[11px] font-bold text-slate-800 bg-transparent focus:outline-none cursor-pointer"
              title="Switch unit for new & existing blinds rows"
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
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 text-[11px] font-semibold">
            <span className="w-2 h-2 rounded-full bg-indigo-500" />
            <span>
              Min Blinds Area: <strong>{settings.defaultMinBillableSqFt} Sq.Ft</strong>
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowSettingsDrawer(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-orange-50 text-slate-800 hover:text-orange-600 border border-slate-300 text-[11px] font-semibold transition shadow-sm"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-orange-600" />
            <span>Blinds Settings</span>
            <ChevronDown className="w-3 h-3 text-slate-400" />
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-[#faf6ef] border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-600">
              <th className="py-2.5 px-2.5 w-10 text-center">Sr.</th>
              <th className="py-2.5 px-2.5 text-left min-w-[140px]">Area / Window</th>
              <th className="py-2.5 px-2.5 text-left min-w-[165px]">Blind Type</th>
              <th className="py-2.5 px-2.5 text-left min-w-[150px]">
                Catalog / Shade No.
                <span className="block text-[9px] font-normal text-slate-400 normal-case">
                  (File &amp; Shade Code)
                </span>
              </th>
              <th className="py-2.5 px-2.5 text-left min-w-[140px]">Height</th>
              <th className="py-2.5 px-2.5 text-left min-w-[140px]">Width</th>
              <th className="py-2.5 px-2.5 min-w-[125px] text-right">
                Billable Sq.Ft
                <span className="block text-[9px] font-normal text-indigo-600 normal-case">
                  (Min {settings.defaultMinBillableSqFt} Sq.Ft)
                </span>
              </th>
              <th className="py-2.5 px-2.5 w-28 text-right">
                Rate / Sq.Ft
                <span className="block text-[9px] font-normal text-slate-400 normal-case">
                  (₹ / Sq.Ft)
                </span>
              </th>
              <th className="py-2.5 px-2.5 w-28 text-right">
                Total Amt
                <span className="block text-[9px] font-normal text-slate-400 normal-case">
                  (Sq.Ft &times; Rate)
                </span>
              </th>
              <th className="py-2.5 px-2.5 w-16 text-center">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r, idx) => {
              const disabled = !!r.isLocked;
              return (
                <tr
                  key={r.id}
                  className={`hover:bg-[#fdfaf5] transition-colors ${
                    disabled ? 'bg-slate-50/40' : ''
                  }`}
                >
                  <td className="py-2.5 px-2.5 text-center font-bold text-slate-500">
                    {idx + 1}
                  </td>

                  {/* Area / Window */}
                  <td className="py-2.5 px-2.5">
                    <input
                      type="text"
                      disabled={disabled}
                      value={r.areaName}
                      onChange={(e) => onUpdateRow(r.id, { areaName: e.target.value })}
                      placeholder="Window Name"
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white disabled:bg-transparent disabled:border-transparent font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
                    />
                  </td>

                  {/* Blind Type */}
                  <td className="py-2.5 px-2.5">
                    <select
                      disabled={disabled}
                      value={r.blindType}
                      onChange={(e) =>
                        onUpdateRow(r.id, { blindType: e.target.value as BlindType })
                      }
                      className="w-full px-2 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50/60 text-indigo-950 text-[11px] font-bold focus:outline-none cursor-pointer disabled:opacity-75"
                    >
                      {BLIND_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </td>

                  {/* Catalog / Shade No. */}
                  <td className="py-2.5 px-2.5 min-w-[190px]">
                    <EstimationProductInput
                      value={r.clothInfo || ''}
                      disabled={disabled}
                      products={products}
                      rateUnitLabel="/Sq.Ft"
                      accent="indigo"
                      placeholder="Search catalog / shade or type..."
                      onChangeText={(text) => onUpdateRow(r.id, { clothInfo: text })}
                      onSelectProduct={(p, label) =>
                        onUpdateRow(r.id, {
                          clothInfo: label,
                          ...(Number(p.sellingPrice) > 0
                            ? { ratePerSqFt: Number(p.sellingPrice) }
                            : {}),
                        })
                      }
                    />
                  </td>

                  {/* Height + Unit */}
                  <td className="py-2.5 px-2.5">
                    <div className="flex items-center rounded-lg border border-slate-200 bg-white overflow-hidden focus-within:ring-2 focus-within:ring-orange-500/30 focus-within:border-orange-500">
                      <input
                        type="number"
                        min={0}
                        step="0.5"
                        disabled={disabled}
                        value={r.height}
                        onChange={(e) =>
                          onUpdateRow(r.id, {
                            height:
                              e.target.value === '' ? '' : Math.max(0, Number(e.target.value)),
                          })
                        }
                        className="w-16 px-2 py-1.5 text-xs font-bold text-slate-900 bg-transparent focus:outline-none"
                      />
                      <select
                        disabled={disabled}
                        value={r.heightUnit}
                        onChange={(e) =>
                          onUpdateRow(r.id, { heightUnit: e.target.value as EstimationUnit })
                        }
                        className="bg-slate-50 border-l border-slate-200 px-1.5 py-1.5 text-[11px] font-semibold text-slate-700 focus:outline-none cursor-pointer"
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
                      {r.heightInches.toFixed(1)}&quot; ({r.heightFeet.toFixed(2)} ft)
                    </p>
                  </td>

                  {/* Width + Unit */}
                  <td className="py-2.5 px-2.5">
                    <div className="flex items-center rounded-lg border border-slate-200 bg-white overflow-hidden focus-within:ring-2 focus-within:ring-orange-500/30 focus-within:border-orange-500">
                      <input
                        type="number"
                        min={0}
                        step="0.5"
                        disabled={disabled}
                        value={r.width}
                        onChange={(e) =>
                          onUpdateRow(r.id, {
                            width:
                              e.target.value === '' ? '' : Math.max(0, Number(e.target.value)),
                          })
                        }
                        className="w-16 px-2 py-1.5 text-xs font-bold text-slate-900 bg-transparent focus:outline-none"
                      />
                      <select
                        disabled={disabled}
                        value={r.widthUnit}
                        onChange={(e) =>
                          onUpdateRow(r.id, { widthUnit: e.target.value as EstimationUnit })
                        }
                        className="bg-slate-50 border-l border-slate-200 px-1.5 py-1.5 text-[11px] font-semibold text-slate-700 focus:outline-none cursor-pointer"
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
                      {r.widthInches.toFixed(1)}&quot; ({r.widthFeet.toFixed(2)} ft)
                    </p>
                  </td>

                  {/* Billable Sq.Ft */}
                  <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                    <div className="text-xs font-extrabold text-indigo-700">
                      {r.billableSqFt.toFixed(2)} Sq.Ft
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Actual: {r.actualSqFt.toFixed(2)} Sq.Ft
                    </div>
                  </td>

                  {/* Rate */}
                  <td className="py-2.5 px-2.5 text-right">
                    <div className="relative inline-block w-24">
                      <span className="absolute left-2 top-1.5 text-[11px] font-bold text-slate-400">
                        ₹
                      </span>
                      <input
                        type="number"
                        min={0}
                        step="5"
                        disabled={disabled}
                        value={r.ratePerSqFt}
                        onChange={(e) =>
                          onUpdateRow(r.id, {
                            ratePerSqFt:
                              e.target.value === '' ? '' : Math.max(0, Number(e.target.value)),
                          })
                        }
                        className="w-full pl-5 pr-2 py-1.5 rounded-lg border border-slate-200 bg-white disabled:bg-transparent text-right text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
                      />
                    </div>
                    <span className="block text-[9px] text-slate-400 mt-0.5">per Sq.Ft</span>
                  </td>

                  {/* Total Amt */}
                  <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                    <div className="text-xs font-extrabold text-emerald-700">
                      {fmtINR(r.totalAmount)}
                    </div>
                  </td>

                  {/* Actions */}
                  <td className="py-2.5 px-2.5 text-center">
                    <div className="inline-flex items-center gap-0.5">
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
                        title="Delete Blind Row"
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
                <td colSpan={10} className="px-4 py-6 text-center text-slate-400 text-xs">
                  No blinds rows added yet. Click &ldquo;+ Add Blind Row&rdquo; to begin.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Footer Summary Bar */}
      <div className="bg-slate-50/80 border-t border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 sm:gap-5">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Billable Area:
            </span>
            <span className="px-2.5 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-xs font-extrabold text-indigo-700">
              {summary.totalBillableSqFt.toFixed(2)} Sq.Ft
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Blinds Subtotal:
            </span>
            <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-xs font-extrabold text-emerald-700">
              {fmtINR(summary.blindsSubtotal)}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onAddRow}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition shadow-sm"
        >
          <Plus className="w-3.5 h-3.5" /> Add Blind Row
        </button>
      </div>

      {/* Blinds Section Billing Breakdown */}
      <div className="p-4 bg-[#f8fafc] border-t border-slate-200">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left: Active Blinds Rules (5 cols) */}
          <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5 text-orange-600" />
                Blinds Backend Rules
              </h4>
              <button
                type="button"
                onClick={() => setShowSettingsDrawer(true)}
                className="text-[11px] font-semibold text-orange-600 hover:underline"
              >
                Edit Settings &rarr;
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
                <span className="text-[11px] text-slate-500 block">Supported Types</span>
                <span className="text-xs font-bold text-slate-900">Roller / Zebra</span>
                <span className="text-[10px] text-indigo-700 block mt-0.5">
                  Digital &amp; Chip / Chick
                </span>
              </div>

              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
                <span className="text-[11px] text-slate-500 block">Min Billable Area</span>
                <span className="text-xs font-bold text-slate-900">
                  Min {settings.defaultMinBillableSqFt} Sq.Ft
                </span>
                <span className="text-[10px] text-slate-500 block mt-0.5">
                  (H &times; W) &divide; 144 Sq.Ft
                </span>
              </div>

              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
                <span className="text-[11px] text-slate-500 block">Default Rate</span>
                <span className="text-xs font-bold text-slate-900">
                  ₹{settings.defaultRatePerSqFt} / Sq.Ft
                </span>
                <span className="text-[10px] text-slate-500 block mt-0.5">
                  Editable row-wise in table
                </span>
              </div>

              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
                <span className="text-[11px] text-slate-500 block">Default Install</span>
                <span className="text-xs font-bold text-slate-900">
                  ₹{settings.defaultBlindsInstallCharge}
                </span>
                <span className="text-[10px] text-slate-500 block mt-0.5">
                  Bracket fitting &amp; mounting
                </span>
              </div>
            </div>
          </div>

          {/* Right: Blinds Section Billing Breakdown (7 cols) */}
          <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
            <div className="bg-[#f3ead8]/60 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
              <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-800">
                Blinds Section Billing Breakdown
              </h4>
              <span className="text-[10px] font-medium text-slate-500">
                Sq.Ft Blinds + Installation + Extras
              </span>
            </div>

            <div className="divide-y divide-slate-100 text-xs">
              {/* 1. Roller / Zebra / Digital / Chip Blinds */}
              <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-800">
                    1. Roller / Zebra / Digital / Chip Blinds
                  </div>
                  <div className="text-[11px] text-slate-500">
                    <strong className="text-slate-700">
                      {summary.totalBillableSqFt.toFixed(2)}
                    </strong>{' '}
                    Billable Sq.Ft (Min {settings.defaultMinBillableSqFt} Sq.Ft/blind)
                  </div>
                </div>
                <div className="font-bold text-slate-900">{fmtINR(summary.blindsSubtotal)}</div>
              </div>

              {/* 2. Blinds Installation Charge */}
              <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-slate-800">
                    2. Blinds Installation Charge
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Bracket fitting &amp; blind mounting
                  </div>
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

              {/* 3. Extra Work / Transport */}
              <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-slate-800">
                    3. Extra Work / Transport
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Motorization, side channels, delivery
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

              {/* Blinds Section Grand Total */}
              <div className="px-4 py-3 bg-gradient-to-r from-orange-50 to-amber-50 flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-orange-900">
                    Blinds Section Grand Total
                  </div>
                  <div className="text-[10px] text-orange-700">
                    {rows.length === 0
                      ? 'Add at least one blind row to calculate section charges'
                      : 'Sq.Ft Blinds + Installation + Extras'}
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

      {/* Blinds Settings Slide-Over Drawer */}
      {showSettingsDrawer && (
        <div className="fixed inset-0 z-[60] flex justify-end">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={() => setShowSettingsDrawer(false)}
          />
          <div className="relative z-10 h-full w-full max-w-md bg-white shadow-2xl flex flex-col border-l border-slate-200">
            <div className="px-5 py-4 bg-[#f3ead8] border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Blinds Settings
                </h3>
                <p className="text-xs text-slate-600">
                  Configure Minimum Sq.Ft &amp; default Sq.Ft rates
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

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Min Blinds Area
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      min={1}
                      step={1}
                      value={settings.defaultMinBillableSqFt}
                      onChange={(e) =>
                        onUpdateSettings({
                          ...settings,
                          defaultMinBillableSqFt: Math.max(1, Number(e.target.value) || 12),
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-xs font-bold text-slate-900 focus:bg-white focus:outline-none focus:border-orange-500"
                    />
                    <span className="absolute right-3 top-2 text-[11px] font-medium text-slate-400">
                      Sq.Ft
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Default Sq.Ft Rate
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-2 text-xs font-bold text-slate-400">
                      ₹
                    </span>
                    <input
                      type="number"
                      min={0}
                      value={settings.defaultRatePerSqFt}
                      onChange={(e) =>
                        onUpdateSettings({
                          ...settings,
                          defaultRatePerSqFt: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full pl-7 pr-12 py-2 rounded-lg bg-slate-50 border border-slate-300 text-xs font-bold text-slate-900 focus:bg-white focus:outline-none focus:border-orange-500"
                    />
                    <span className="absolute right-2.5 top-2 text-[10px] font-medium text-slate-400">
                      /SqFt
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Blinds Install Charge (₹)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2 text-xs font-bold text-slate-400">
                    ₹
                  </span>
                  <input
                    type="number"
                    min={0}
                    value={settings.defaultBlindsInstallCharge}
                    onChange={(e) => {
                      const nextCharge = Math.max(0, Number(e.target.value) || 0);
                      onUpdateSettings({
                        ...settings,
                        defaultBlindsInstallCharge: nextCharge,
                      });
                      onUpdateExtras({ installationCharge: nextCharge });
                    }}
                    className="w-full pl-7 pr-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-xs font-bold text-slate-900 focus:bg-white focus:outline-none focus:border-orange-500"
                  />
                </div>
              </div>
            </div>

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
