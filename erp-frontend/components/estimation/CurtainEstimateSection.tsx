'use client';

import React, { useState } from 'react';
import {
  CurtainRowComputed,
  CurtainRowInput,
  EstimationUnit,
  ESTIMATION_UNITS,
  formatConversionPreview,
} from '../../lib/estimationCalculator';
import { SlidersHorizontal, Plus, Trash2, Edit3, Check, RotateCcw, ChevronDown } from 'lucide-react';

export interface CurtainSettings {
  editableMargin: boolean;
  defaultUnit: EstimationUnit;
  defaultPannoWidth: number;
  defaultReadyWidthPerPana: number;
  defaultHeightMargin: number;
  defaultRatePerMeter: number;
  defaultStitchingPerPart: number;
}

interface Props {
  rows: CurtainRowComputed[];
  settings: CurtainSettings;
  onUpdateSettings: (next: CurtainSettings) => void;
  onApplySettingsToAll: (settings: CurtainSettings) => void;
  onAddRow: () => void;
  onUpdateRow: (id: string, patch: Partial<CurtainRowInput>) => void;
  onDeleteRow: (id: string) => void;
  onBulkUnitChange: (unit: EstimationUnit) => void;
}

const PANNO_PRESETS = [44, 48, 54, 58, 60, 110];
const READY_PRESETS = [18, 20, 21, 22, 24];
const MARGIN_PRESETS = [0, 6, 8, 10, 12, 14, 16];

export default function CurtainEstimateSection({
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
  const totalMetersAll = rows.reduce((s, r) => s + r.totalMeters, 0);

  return (
    <section className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-visible">
      {/* Section Header */}
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 rounded-t-xl flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
            CURTAIN ESTIMATE <span className="font-semibold text-slate-500 normal-case">(Auto Formula)</span>
          </h3>

          <select
            aria-label="Curtain bulk unit conversion"
            value={settings.defaultUnit}
            onChange={(e) => onBulkUnitChange(e.target.value as EstimationUnit)}
            className="px-2 py-1 text-[11px] font-semibold bg-white border border-slate-300 rounded-md text-slate-700 focus:outline-none focus:border-amber-400"
            title="Switch unit for new & existing curtain rows"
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
            <div className="absolute right-0 top-9 z-40 w-80 bg-white border border-slate-200 rounded-xl shadow-xl p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Default Curtain Settings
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
                  <label className="block text-[10px] font-semibold text-slate-500 mb-1">Default Panno (in)</label>
                  <input
                    type="number"
                    min={1}
                    value={settings.defaultPannoWidth}
                    onChange={(e) => onUpdateSettings({ ...settings, defaultPannoWidth: Math.max(1, Number(e.target.value) || 48) })}
                    className="w-full px-2 py-1.5 border border-slate-200 rounded-md text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 mb-1">Ready Width / Pana (in)</label>
                  <input
                    type="number"
                    min={1}
                    value={settings.defaultReadyWidthPerPana}
                    onChange={(e) => onUpdateSettings({ ...settings, defaultReadyWidthPerPana: Math.max(1, Number(e.target.value) || 20) })}
                    className="w-full px-2 py-1.5 border border-slate-200 rounded-md text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 mb-1">Height Margin (in)</label>
                  <input
                    type="number"
                    min={0}
                    value={settings.defaultHeightMargin}
                    onChange={(e) => onUpdateSettings({ ...settings, defaultHeightMargin: Math.max(0, Number(e.target.value) || 0) })}
                    className="w-full px-2 py-1.5 border border-slate-200 rounded-md text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 mb-1">Default Rate / Mtr (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={settings.defaultRatePerMeter}
                    onChange={(e) => onUpdateSettings({ ...settings, defaultRatePerMeter: Math.max(0, Number(e.target.value) || 0) })}
                    className="w-full px-2 py-1.5 border border-slate-200 rounded-md text-xs"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-[10px] font-semibold text-slate-500 mb-1">Default Stitching / Part (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={settings.defaultStitchingPerPart}
                    onChange={(e) => onUpdateSettings({ ...settings, defaultStitchingPerPart: Math.max(0, Number(e.target.value) || 0) })}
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
                Apply Defaults to All Curtain Rows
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
              <th className="px-2 py-2 text-left min-w-[125px]">Area / Room</th>
              <th className="px-2 py-2 text-center min-w-[120px] bg-amber-50/70 border-x border-amber-200">Height</th>
              <th className="px-2 py-2 text-center min-w-[120px] bg-amber-50/70 border-r border-amber-200">Width</th>
              <th className="px-2 py-2 text-center min-w-[78px]">Panno Width</th>
              <th className="px-2 py-2 text-center min-w-[82px] bg-amber-50/70 border-x border-amber-200">Ready / Pana</th>
              <th className="px-2 py-2 text-center min-w-[78px]">Pana / Parts</th>
              <th className="px-2 py-2 text-center min-w-[78px]">Margin (in)</th>
              <th className="px-2 py-2 text-right min-w-[74px]">Cut Ht (m)</th>
              <th className="px-2 py-2 text-right min-w-[76px]">Total Mtrs</th>
              <th className="px-2 py-2 text-right min-w-[78px]">Rate / Mtr</th>
              <th className="px-2 py-2 text-right min-w-[115px]">Stitching / Part</th>
              <th className="px-2 py-2 text-right min-w-[92px]">Total Amt.</th>
              <th className="px-2 py-2 text-center w-16">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r, idx) => {
              const disabled = !!r.isLocked;
              return (
                <tr key={r.id} className={`hover:bg-slate-50/60 transition ${disabled ? 'bg-slate-50/40' : ''}`}>
                  <td className="px-2 py-2 text-center font-semibold text-slate-500">{idx + 1}</td>

                  {/* Area Name */}
                  <td className="px-2 py-2">
                    <input
                      type="text"
                      disabled={disabled}
                      value={r.areaName}
                      onChange={(e) => onUpdateRow(r.id, { areaName: e.target.value })}
                      placeholder="Living Room"
                      className="w-full px-2 py-1 text-xs border border-slate-200 rounded bg-white disabled:bg-transparent disabled:border-transparent font-medium text-slate-900 focus:outline-none focus:border-indigo-400"
                    />
                  </td>

                  {/* Height + Unit */}
                  <td className="px-1.5 py-2 bg-amber-50/30 border-x border-amber-100">
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        step="any"
                        disabled={disabled}
                        value={r.height}
                        onChange={(e) => onUpdateRow(r.id, { height: e.target.value === '' ? '' : Math.max(0, Number(e.target.value)) })}
                        className="w-16 px-1.5 py-1 text-xs font-semibold text-center border border-slate-300 rounded bg-white disabled:bg-transparent focus:outline-none focus:border-amber-500"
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
                      {r.heightInches.toFixed(1)}&quot;
                    </p>
                  </td>

                  {/* Width + Unit */}
                  <td className="px-1.5 py-2 bg-amber-50/30 border-r border-amber-100">
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        step="any"
                        disabled={disabled}
                        value={r.width}
                        onChange={(e) => onUpdateRow(r.id, { width: e.target.value === '' ? '' : Math.max(0, Number(e.target.value)) })}
                        className="w-16 px-1.5 py-1 text-xs font-semibold text-center border border-slate-300 rounded bg-white disabled:bg-transparent focus:outline-none focus:border-amber-500"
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
                      {r.widthInches.toFixed(1)}&quot;
                    </p>
                  </td>

                  {/* Panno Width */}
                  <td className="px-1.5 py-2 text-center">
                    <input
                      type="number"
                      min={1}
                      step="any"
                      list={`panno-opts-${r.id}`}
                      disabled={disabled}
                      value={r.pannoWidth}
                      onChange={(e) => onUpdateRow(r.id, { pannoWidth: Math.max(1, Number(e.target.value) || 48) })}
                      className="w-14 px-1.5 py-1 text-xs text-center border border-slate-200 rounded bg-white disabled:bg-transparent"
                    />
                    <datalist id={`panno-opts-${r.id}`}>
                      {PANNO_PRESETS.map((p) => <option key={p} value={p} />)}
                    </datalist>
                  </td>

                  {/* Ready Width / Pana */}
                  <td className="px-1.5 py-2 text-center bg-amber-50/30 border-x border-amber-100">
                    <input
                      type="number"
                      min={1}
                      step="any"
                      list={`ready-opts-${r.id}`}
                      disabled={disabled || !settings.editableMargin}
                      value={r.readyWidthPerPana}
                      onChange={(e) => onUpdateRow(r.id, { readyWidthPerPana: Math.max(1, Number(e.target.value) || 20) })}
                      className="w-14 px-1.5 py-1 text-xs font-semibold text-center border border-slate-300 rounded bg-white disabled:bg-slate-100"
                    />
                    <datalist id={`ready-opts-${r.id}`}>
                      {READY_PRESETS.map((p) => <option key={p} value={p} />)}
                    </datalist>
                  </td>

                  {/* Number of Pana (auto + manual override) */}
                  <td className="px-1.5 py-2 text-center">
                    <div className="inline-flex items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        step={1}
                        disabled={disabled}
                        value={r.isManualPana ? (r.manualPana ?? r.numberOfPana) : r.numberOfPana}
                        onChange={(e) =>
                          onUpdateRow(r.id, {
                            isManualPana: true,
                            manualPana: Math.max(0, Math.round(Number(e.target.value) || 0)),
                          })
                        }
                        className={`w-12 px-1 py-1 text-xs font-bold text-center border rounded ${
                          r.isManualPana
                            ? 'border-indigo-400 bg-indigo-50 text-indigo-800'
                            : 'border-slate-200 bg-white text-slate-900'
                        }`}
                        title={r.isManualPana ? `Manual override (Auto: ${r.autoPana})` : `Auto = CEIL(${r.widthInches.toFixed(1)} / ${r.readyWidthPerPana})`}
                      />
                      {r.isManualPana && !disabled && (
                        <button
                          type="button"
                          onClick={() => onUpdateRow(r.id, { isManualPana: false, manualPana: undefined })}
                          className="text-slate-400 hover:text-indigo-600"
                          title={`Reset to Auto (${r.autoPana} Pana)`}
                        >
                          <RotateCcw className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </td>

                  {/* Height Margin */}
                  <td className="px-1.5 py-2 text-center">
                    <input
                      type="number"
                      min={0}
                      step="any"
                      list={`margin-opts-${r.id}`}
                      disabled={disabled || !settings.editableMargin}
                      value={r.heightMargin}
                      onChange={(e) => onUpdateRow(r.id, { heightMargin: Math.max(0, Number(e.target.value) || 0) })}
                      className="w-14 px-1.5 py-1 text-xs text-center border border-slate-200 rounded bg-white disabled:bg-slate-100"
                    />
                    <datalist id={`margin-opts-${r.id}`}>
                      {MARGIN_PRESETS.map((p) => <option key={p} value={p} />)}
                    </datalist>
                  </td>

                  {/* Cut Height */}
                  <td className="px-2 py-2 text-right font-mono text-[11px] text-slate-600">
                    {r.cutHeightMeters.toFixed(4)}m
                  </td>

                  {/* Total Meters */}
                  <td className="px-2 py-2 text-right font-semibold text-slate-900 whitespace-nowrap">
                    {r.totalMeters.toFixed(2)} Mtr
                  </td>

                  {/* Rate / Mtr */}
                  <td className="px-1.5 py-2 text-right">
                    <input
                      type="number"
                      min={0}
                      step="any"
                      disabled={disabled}
                      value={r.ratePerMeter}
                      onChange={(e) => onUpdateRow(r.id, { ratePerMeter: e.target.value === '' ? '' : Math.max(0, Number(e.target.value)) })}
                      className="w-16 px-1.5 py-1 text-xs text-right border border-slate-200 rounded bg-white disabled:bg-transparent font-medium"
                    />
                  </td>

                  {/* Stitching / Part */}
                  <td className="px-1.5 py-2 text-right">
                    <div className="flex flex-col items-end">
                      <input
                        type="number"
                        min={0}
                        step="any"
                        disabled={disabled || !settings.editableMargin}
                        value={r.stitchingPerPart}
                        onChange={(e) => onUpdateRow(r.id, { stitchingPerPart: e.target.value === '' ? '' : Math.max(0, Number(e.target.value)) })}
                        className="w-16 px-1.5 py-1 text-xs text-right border border-slate-200 rounded bg-white disabled:bg-slate-100 font-medium"
                      />
                      <span className="text-[9px] text-slate-400 mt-0.5">
                        (×{r.numberOfPana}=₹{r.stitchingAmount.toLocaleString('en-IN')})
                      </span>
                    </div>
                  </td>

                  {/* Total Amount */}
                  <td className="px-2 py-2 text-right font-bold text-slate-900 whitespace-nowrap">
                    ₹{r.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>

                  {/* Actions */}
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
                <td colSpan={14} className="px-4 py-6 text-center text-slate-400 text-xs">
                  No curtain rows added yet. Click &ldquo;+ Add Row&rdquo; to begin.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Footer Strip */}
      <div className="px-4 py-2 bg-slate-50/70 border-t border-slate-200 rounded-b-xl flex items-center justify-between text-xs">
        <div className="text-slate-500">
          Total Fabric: <strong className="text-slate-800">{totalMetersAll.toFixed(2)} Mtrs</strong> • Section Total:{' '}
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
