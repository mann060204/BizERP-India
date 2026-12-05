'use client';

import React, { useState } from 'react';
import {
  MattressRowComputed,
  MattressRowInput,
  EstimationUnit,
  ESTIMATION_UNITS,
  MATTRESS_BED_PRESETS,
  formatConversionPreview,
} from '../../lib/estimationCalculator';
import { SlidersHorizontal, Plus, Trash2, Edit3, Check, ChevronDown } from 'lucide-react';

export interface MattressSettings {
  editableMargin: boolean;
  defaultUnit: EstimationUnit;
  defaultDipUnit: EstimationUnit;
  defaultDip: number;
  defaultRatePerSqFt: number;
}

interface Props {
  rows: MattressRowComputed[];
  settings: MattressSettings;
  onUpdateSettings: (next: MattressSettings) => void;
  onApplySettingsToAll: (settings: MattressSettings) => void;
  onAddRow: () => void;
  onUpdateRow: (id: string, patch: Partial<MattressRowInput>) => void;
  onDeleteRow: (id: string) => void;
  onBulkUnitChange: (unit: EstimationUnit) => void;
}

const BED_SIZE_OPTIONS = ['King', 'Queen', 'Single', 'Custom'];

export default function MattressEstimateSection({
  rows,
  settings,
  onUpdateSettings,
  onApplySettingsToAll,
  onAddRow,
  onUpdateRow,
  onDeleteRow,
  onBulkUnitChange,
}: Props) {
  const [showSettingsPopover, setShowSettingsPopover] = useState(false);

  const sectionTotal = rows.reduce((s, r) => s + r.totalAmount, 0);
  const totalSqFtAll = rows.reduce((s, r) => s + r.totalSqFt, 0);

  const handleBedSizeSelect = (id: string, val: string) => {
    const preset = MATTRESS_BED_PRESETS[val];
    if (preset) {
      onUpdateRow(id, {
        bedSize: val,
        height: preset.height,
        width: preset.width,
        heightUnit: preset.unit,
        widthUnit: preset.unit,
      });
    } else {
      onUpdateRow(id, { bedSize: val });
    }
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-visible">
      {/* Header */}
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 rounded-t-xl flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
            MATTRESS ESTIMATE
          </h3>

          <select
            aria-label="Mattress bulk unit conversion"
            value={settings.defaultUnit}
            onChange={(e) => onBulkUnitChange(e.target.value as EstimationUnit)}
            className="px-2 py-1 text-[11px] font-semibold bg-white border border-slate-300 rounded-md text-slate-700 focus:outline-none focus:border-amber-400"
          >
            {ESTIMATION_UNITS.map((u) => (
              <option key={u.value} value={u.value}>
                Unit: {u.short}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3 relative">
          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={settings.editableMargin}
              onChange={(e) => onUpdateSettings({ ...settings, editableMargin: e.target.checked })}
              className="accent-indigo-600 w-3.5 h-3.5 rounded"
            />
            Editable Margin
          </label>

          <button
            type="button"
            onClick={() => setShowSettingsPopover((v) => !v)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold bg-white border border-slate-300 rounded-md text-slate-700 hover:bg-slate-100 transition"
          >
            <SlidersHorizontal className="w-3 h-3 text-indigo-600" />
            Unit / Stitching
            <ChevronDown className="w-3 h-3 text-slate-400" />
          </button>

          {showSettingsPopover && (
            <div className="absolute right-0 top-9 z-40 w-72 bg-white border border-slate-200 rounded-xl shadow-xl p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Default Mattress Settings
                </span>
                <button
                  type="button"
                  onClick={() => setShowSettingsPopover(false)}
                  className="text-xs text-slate-400 hover:text-slate-700 font-semibold"
                >
                  Close
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 mb-1">Default Dip / Depth</label>
                  <input
                    type="number"
                    min={0}
                    value={settings.defaultDip}
                    onChange={(e) => onUpdateSettings({ ...settings, defaultDip: Math.max(0, Number(e.target.value) || 0) })}
                    className="w-full px-2 py-1.5 border border-slate-200 rounded-md text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 mb-1">Default Rate / Sq.Ft (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={settings.defaultRatePerSqFt}
                    onChange={(e) => onUpdateSettings({ ...settings, defaultRatePerSqFt: Math.max(0, Number(e.target.value) || 0) })}
                    className="w-full px-2 py-1.5 border border-slate-200 rounded-md text-xs"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onApplySettingsToAll(settings);
                  setShowSettingsPopover(false);
                }}
                className="w-full py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 transition"
              >
                Apply Defaults to All Mattress Rows
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-slate-50/80 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-600">
              <th className="px-2 py-2 text-center w-9">Sr.</th>
              <th className="px-2 py-2 text-left min-w-[140px]">Bed Size</th>
              <th className="px-2 py-2 text-center min-w-[125px] bg-amber-50/70 border-x border-amber-200">Height</th>
              <th className="px-2 py-2 text-center min-w-[125px] bg-amber-50/70 border-r border-amber-200">Width</th>
              <th className="px-2 py-2 text-center min-w-[120px]">Dip (Depth)</th>
              <th className="px-2 py-2 text-right min-w-[90px]">Total Sq.Ft</th>
              <th className="px-2 py-2 text-right min-w-[85px]">Rate / Sq.Ft</th>
              <th className="px-2 py-2 text-right min-w-[95px]">Total Amt.</th>
              <th className="px-2 py-2 text-center w-16">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r, idx) => {
              const disabled = !!r.isLocked;
              return (
                <tr key={r.id} className={`hover:bg-slate-50/60 transition ${disabled ? 'bg-slate-50/40' : ''}`}>
                  <td className="px-2 py-2 text-center font-semibold text-slate-500">{idx + 1}</td>

                  {/* Bed Size (preset + custom name editable) */}
                  <td className="px-2 py-2">
                    <div className="flex items-center gap-1">
                      <select
                        disabled={disabled}
                        value={BED_SIZE_OPTIONS.includes(r.bedSize) ? r.bedSize : 'Custom'}
                        onChange={(e) => handleBedSizeSelect(r.id, e.target.value)}
                        className="px-1.5 py-1 text-xs border border-slate-200 rounded bg-white disabled:bg-transparent font-medium text-slate-900"
                      >
                        {BED_SIZE_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                      {(!BED_SIZE_OPTIONS.includes(r.bedSize) || r.bedSize === 'Custom') && (
                        <input
                          type="text"
                          disabled={disabled}
                          value={r.bedSize === 'Custom' ? '' : r.bedSize}
                          onChange={(e) => onUpdateRow(r.id, { bedSize: e.target.value || 'Custom' })}
                          placeholder="Custom name..."
                          className="w-24 px-1.5 py-1 text-xs border border-slate-200 rounded bg-white"
                        />
                      )}
                    </div>
                  </td>

                  <td className="px-1.5 py-2 bg-amber-50/30 border-x border-amber-100">
                    <div className="flex items-center justify-center gap-1">
                      <input
                        type="number"
                        min={0}
                        step="any"
                        disabled={disabled}
                        value={r.height}
                        onChange={(e) => onUpdateRow(r.id, { height: e.target.value === '' ? '' : Math.max(0, Number(e.target.value)) })}
                        className="w-16 px-1.5 py-1 text-xs font-semibold text-center border border-slate-300 rounded bg-white disabled:bg-transparent"
                      />
                      <select
                        disabled={disabled}
                        value={r.heightUnit}
                        onChange={(e) => onUpdateRow(r.id, { heightUnit: e.target.value as EstimationUnit })}
                        className="px-1 py-1 text-[11px] border border-slate-300 rounded bg-white disabled:bg-transparent text-slate-700"
                      >
                        {ESTIMATION_UNITS.map((u) => (
                          <option key={u.value} value={u.value}>{u.short}</option>
                        ))}
                      </select>
                    </div>
                    <p className="text-[9px] text-slate-400 text-center mt-0.5 truncate" title={formatConversionPreview(r.height, r.heightUnit)}>
                      {r.heightFeet.toFixed(2)} ft
                    </p>
                  </td>

                  <td className="px-1.5 py-2 bg-amber-50/30 border-r border-amber-100">
                    <div className="flex items-center justify-center gap-1">
                      <input
                        type="number"
                        min={0}
                        step="any"
                        disabled={disabled}
                        value={r.width}
                        onChange={(e) => onUpdateRow(r.id, { width: e.target.value === '' ? '' : Math.max(0, Number(e.target.value)) })}
                        className="w-16 px-1.5 py-1 text-xs font-semibold text-center border border-slate-300 rounded bg-white disabled:bg-transparent"
                      />
                      <select
                        disabled={disabled}
                        value={r.widthUnit}
                        onChange={(e) => onUpdateRow(r.id, { widthUnit: e.target.value as EstimationUnit })}
                        className="px-1 py-1 text-[11px] border border-slate-300 rounded bg-white disabled:bg-transparent text-slate-700"
                      >
                        {ESTIMATION_UNITS.map((u) => (
                          <option key={u.value} value={u.value}>{u.short}</option>
                        ))}
                      </select>
                    </div>
                    <p className="text-[9px] text-slate-400 text-center mt-0.5 truncate" title={formatConversionPreview(r.width, r.widthUnit)}>
                      {r.widthFeet.toFixed(2)} ft
                    </p>
                  </td>

                  <td className="px-1.5 py-2">
                    <div className="flex items-center justify-center gap-1">
                      <input
                        type="number"
                        min={0}
                        step="any"
                        disabled={disabled || !settings.editableMargin}
                        value={r.dip}
                        onChange={(e) => onUpdateRow(r.id, { dip: e.target.value === '' ? '' : Math.max(0, Number(e.target.value)) })}
                        className="w-14 px-1.5 py-1 text-xs font-semibold text-center border border-slate-200 rounded bg-white disabled:bg-slate-100"
                      />
                      <select
                        disabled={disabled || !settings.editableMargin}
                        value={r.dipUnit}
                        onChange={(e) => onUpdateRow(r.id, { dipUnit: e.target.value as EstimationUnit })}
                        className="px-1 py-1 text-[11px] border border-slate-200 rounded bg-white disabled:bg-slate-100 text-slate-700"
                      >
                        {ESTIMATION_UNITS.map((u) => (
                          <option key={u.value} value={u.value}>{u.short}</option>
                        ))}
                      </select>
                    </div>
                  </td>

                  <td className="px-2 py-2 text-right font-semibold text-slate-900 whitespace-nowrap">
                    {r.totalSqFt.toFixed(2)} Sq.Ft
                  </td>

                  <td className="px-1.5 py-2 text-right">
                    <input
                      type="number"
                      min={0}
                      step="any"
                      disabled={disabled}
                      value={r.ratePerSqFt}
                      onChange={(e) => onUpdateRow(r.id, { ratePerSqFt: e.target.value === '' ? '' : Math.max(0, Number(e.target.value)) })}
                      className="w-16 px-1.5 py-1 text-xs text-right border border-slate-200 rounded bg-white disabled:bg-transparent font-medium"
                    />
                  </td>

                  <td className="px-2 py-2 text-right font-bold text-slate-900 whitespace-nowrap">
                    ₹{r.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>

                  <td className="px-2 py-2 text-center">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onUpdateRow(r.id, { isLocked: !r.isLocked })}
                        className={`p-1 rounded hover:bg-slate-100 ${r.isLocked ? 'text-indigo-600' : 'text-emerald-600'}`}
                        title={r.isLocked ? 'Edit Row' : 'Done Editing'}
                      >
                        {r.isLocked ? <Edit3 className="w-3.5 h-3.5" /> : <Check className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteRow(r.id)}
                        className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50"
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
                <td colSpan={9} className="px-4 py-6 text-center text-slate-400 text-xs">
                  No mattress rows added yet. Click &ldquo;+ Add Row&rdquo; to begin.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Footer Strip */}
      <div className="px-4 py-2 bg-slate-50/70 border-t border-slate-200 rounded-b-xl flex items-center justify-between text-xs">
        <div className="text-slate-500">
          Total Mattress Area: <strong className="text-slate-800">{totalSqFtAll.toFixed(2)} Sq.Ft</strong> • Section Total:{' '}
          <strong className="text-slate-900">₹{sectionTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
        </div>
        <button
          type="button"
          onClick={onAddRow}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold text-slate-800 hover:bg-slate-200/70 transition"
        >
          <Plus className="w-3.5 h-3.5" /> Add Row
        </button>
      </div>
    </section>
  );
}
