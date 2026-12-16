'use client';

import React, { useState } from 'react';
import {
  MattressModelConfig,
  MattressRowComputed,
  MattressRowInput,
  MattressSectionExtras,
  MattressSectionSummary,
  MattressSettings,
  EstimationUnit,
  ESTIMATION_UNITS,
  DEFAULT_MATTRESS_MODELS,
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
  Shield,
  X,
} from 'lucide-react';

export type {
  MattressSettings,
  MattressSectionExtras,
  MattressSectionSummary,
};

interface Props {
  rows: MattressRowComputed[];
  settings: MattressSettings;
  extras: MattressSectionExtras;
  summary: MattressSectionSummary;
  products?: any[];
  onUpdateSettings: (next: MattressSettings) => void;
  onSyncModelChange: (model: MattressModelConfig) => void;
  onResetSettings: () => void;
  onUpdateExtras: (patch: Partial<MattressSectionExtras>) => void;
  onAddRow: () => void;
  onUpdateRow: (id: string, patch: Partial<MattressRowInput>) => void;
  onDeleteRow: (id: string) => void;
  onBulkUnitChange: (unit: EstimationUnit) => void;
}

const fmtINR = (v: number) =>
  `₹${Number(v || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export default function MattressEstimateSection({
  rows,
  settings,
  extras,
  summary,
  products = [],
  onUpdateSettings,
  onSyncModelChange,
  onResetSettings,
  onUpdateExtras,
  onAddRow,
  onUpdateRow,
  onDeleteRow,
  onBulkUnitChange,
}: Props) {
  const [showSettingsDrawer, setShowSettingsDrawer] = useState(false);

  const models =
    settings.models && settings.models.length > 0
      ? settings.models
      : DEFAULT_MATTRESS_MODELS;

  const handleModelSelect = (rowId: string, modelId: string) => {
    const selected = models.find((m) => m.id === modelId);
    if (!selected) {
      onUpdateRow(rowId, { modelId });
      return;
    }
    onUpdateRow(rowId, {
      modelId: selected.id,
      modelName: selected.name,
      warranty: selected.warranty || '5 Years',
      dip: selected.depth,
      dipUnit: 'inch',
      ratePerSqFt: selected.rate,
    });
  };

  const handleModelSettingUpdate = (
    idx: number,
    patch: Partial<MattressModelConfig>
  ) => {
    const nextModels = models.map((m, i) => (i === idx ? { ...m, ...patch } : m));
    const updated = nextModels[idx];
    onUpdateSettings({ ...settings, models: nextModels });
    if (updated) {
      onSyncModelChange(updated);
    }
  };

  const handleAddModel = () => {
    const newModel: MattressModelConfig = {
      id: `m_custom_${Date.now().toString(36)}`,
      name: '6" — Custom Foam Model',
      depth: 6,
      rate: 250,
      warranty: '7 Years',
    };
    onUpdateSettings({ ...settings, models: [...models, newModel] });
  };

  const handleDeleteModel = (idx: number) => {
    if (models.length <= 1) return;
    const removed = models[idx];
    const nextModels = models.filter((_, i) => i !== idx);
    onUpdateSettings({ ...settings, models: nextModels });
    if (removed && nextModels[0]) {
      const fallback = nextModels[0];
      rows.forEach((r) => {
        if (r.modelId === removed.id) {
          onUpdateRow(r.id, {
            modelId: fallback.id,
            modelName: fallback.name,
            warranty: fallback.warranty || '5 Years',
            dip: fallback.depth,
            ratePerSqFt: fallback.rate,
          });
        }
      });
    }
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 bg-[#f3ead8]/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
            MATTRESS ESTIMATE
          </h3>
          <span className="text-[11px] font-medium text-slate-600 bg-white/80 px-2 py-0.5 rounded-md border border-slate-200">
            Standard Foam Sheet Slab Rounding + Model-Wise Rate
          </span>

          <div className="inline-flex items-center gap-1.5 bg-white px-2 py-1 rounded-lg border border-slate-300">
            <span className="text-[11px] font-medium text-slate-500">Default Unit:</span>
            <select
              aria-label="Mattress bulk unit conversion"
              value={settings.defaultUnit}
              onChange={(e) => onBulkUnitChange(e.target.value as EstimationUnit)}
              className="text-[11px] font-bold text-slate-800 bg-transparent focus:outline-none cursor-pointer"
              title="Switch unit for new & existing mattress rows"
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
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-teal-50 border border-teal-200 text-teal-900 text-[11px] font-semibold">
            <span className="w-2 h-2 rounded-full bg-teal-500" />
            <span>
              Sheet Slabs: <strong>36&quot; / 48&quot; / 60&quot; / 72&quot; / 78&quot;</strong>
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowSettingsDrawer(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-orange-50 text-slate-800 hover:text-orange-600 border border-slate-300 text-[11px] font-semibold transition shadow-sm"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-orange-600" />
            <span>Mattress Model &amp; Rates</span>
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
              <th className="py-2.5 px-2.5 text-left min-w-[145px]">Bed Size / Room</th>
              <th className="py-2.5 px-2.5 text-left min-w-[230px]">
                Mattress Model &amp; Spec
                <span className="block text-[9px] font-normal text-slate-400 normal-case">
                  (4&quot;, 6&quot;, 8&quot; Foam Spec &amp; Warranty)
                </span>
              </th>
              <th className="py-2.5 px-2.5 text-left min-w-[140px]">
                Height (Length)
                <span className="block text-[9px] font-normal text-slate-400 normal-case">
                  (Auto-rounds to sheet slab)
                </span>
              </th>
              <th className="py-2.5 px-2.5 text-left min-w-[140px]">
                Width
                <span className="block text-[9px] font-normal text-slate-400 normal-case">
                  (Auto-rounds to sheet slab)
                </span>
              </th>
              <th className="py-2.5 px-2.5 w-28 text-center">
                Dip (Depth)
                <span className="block text-[9px] font-normal text-slate-400 normal-case">
                  (Thickness)
                </span>
              </th>
              <th className="py-2.5 px-2.5 min-w-[135px] text-right">
                Billable Sq.Ft
                <span className="block text-[9px] font-normal text-teal-700 normal-case">
                  (Sheet Slab H &times; W &divide; 144)
                </span>
              </th>
              <th className="py-2.5 px-2.5 w-28 text-right">
                Rate / Sq.Ft
                <span className="block text-[9px] font-normal text-slate-400 normal-case">
                  (Model Rate ₹)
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
              const matchedModel = models.find((m) => m.id === r.modelId);
              const displayWarranty = r.warranty || matchedModel?.warranty || '';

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

                  <td className="py-2.5 px-2">
                    <input
                      type="text"
                      disabled={disabled}
                      value={r.bedSize}
                      onChange={(e) => onUpdateRow(r.id, { bedSize: e.target.value })}
                      placeholder="e.g. Master Bed (72x72)"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white disabled:bg-transparent text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                    />
                  </td>

                  <td className="py-2.5 px-2">
                    <EstimationProductInput
                      value={r.modelName || matchedModel?.name || ''}
                      disabled={disabled}
                      products={products}
                      catalogItems={models.map((mod) => ({
                        id: mod.id,
                        name: mod.name,
                        rate: mod.rate,
                        badge: mod.warranty ? `Warranty: ${mod.warranty}` : '5 Years',
                      }))}
                      catalogHeading="Mattress Models"
                      productsHeading="From Product Listing"
                      rateUnitLabel="/Sq.Ft"
                      accent="teal"
                      placeholder="Select Mattress Model or Product..."
                      onChangeText={(text) =>
                        onUpdateRow(r.id, { modelId: '', modelName: text })
                      }
                      onSelectCatalogItem={(item) => handleModelSelect(r.id, item.id)}
                      onSelectProduct={(p, label) => {
                        const warrantyText =
                          String(p.materialType || p.brand || p.category || '').trim();
                        onUpdateRow(r.id, {
                          modelId: '',
                          modelName: label,
                          ...(warrantyText ? { warranty: warrantyText } : {}),
                          ...(Number(p.sellingPrice) > 0
                            ? { ratePerSqFt: Number(p.sellingPrice) }
                            : {}),
                        });
                      }}
                    />
                    {displayWarranty && (
                      <div className="mt-1 flex items-center gap-1 pl-0.5">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-800">
                          <Shield className="w-2.5 h-2.5 text-amber-600" />
                          Warranty: {displayWarranty}
                        </span>
                      </div>
                    )}
                  </td>

                  <td className="py-2.5 px-2">
                    <div className="flex items-center gap-1">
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
                        className="w-16 px-2 py-1.5 rounded-lg border border-slate-200 bg-white disabled:bg-transparent text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
                      />
                      <select
                        disabled={disabled}
                        value={r.heightUnit}
                        onChange={(e) =>
                          onUpdateRow(r.id, { heightUnit: e.target.value as EstimationUnit })
                        }
                        className="px-1.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 disabled:bg-transparent text-[11px] font-semibold text-slate-700 cursor-pointer"
                      >
                        {ESTIMATION_UNITS.map((u) => (
                          <option key={u.value} value={u.value}>
                            {u.short}
                          </option>
                        ))}
                      </select>
                    </div>
                    <span
                      className={`block text-[10px] mt-0.5 pl-0.5 ${
                        r.isSnapped ? 'text-teal-700 font-semibold' : 'text-slate-400'
                      }`}
                      title={formatConversionPreview(r.height, r.heightUnit)}
                    >
                      {r.heightInches.toFixed(1)}&quot; &rarr; Sheet: {r.slabHeightInches}&quot;
                    </span>
                  </td>

                  <td className="py-2.5 px-2">
                    <div className="flex items-center gap-1">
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
                        className="w-16 px-2 py-1.5 rounded-lg border border-slate-200 bg-white disabled:bg-transparent text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
                      />
                      <select
                        disabled={disabled}
                        value={r.widthUnit}
                        onChange={(e) =>
                          onUpdateRow(r.id, { widthUnit: e.target.value as EstimationUnit })
                        }
                        className="px-1.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 disabled:bg-transparent text-[11px] font-semibold text-slate-700 cursor-pointer"
                      >
                        {ESTIMATION_UNITS.map((u) => (
                          <option key={u.value} value={u.value}>
                            {u.short}
                          </option>
                        ))}
                      </select>
                    </div>
                    <span
                      className={`block text-[10px] mt-0.5 pl-0.5 ${
                        r.isSnapped ? 'text-teal-700 font-semibold' : 'text-slate-400'
                      }`}
                      title={formatConversionPreview(r.width, r.widthUnit)}
                    >
                      {r.widthInches.toFixed(1)}&quot; &rarr; Sheet: {r.slabWidthInches}&quot;
                    </span>
                  </td>

                  <td className="py-2.5 px-2">
                    <div className="flex items-center justify-center gap-1">
                      <input
                        type="number"
                        min={0}
                        step="any"
                        disabled={disabled || !settings.editableMargin}
                        value={r.dip}
                        onChange={(e) =>
                          onUpdateRow(r.id, {
                            dip: e.target.value === '' ? '' : Math.max(0, Number(e.target.value)),
                          })
                        }
                        className="w-14 px-1.5 py-1.5 text-xs font-semibold text-center border border-slate-200 rounded-lg bg-white disabled:bg-slate-100"
                      />
                      <select
                        disabled={disabled || !settings.editableMargin}
                        value={r.dipUnit}
                        onChange={(e) =>
                          onUpdateRow(r.id, { dipUnit: e.target.value as EstimationUnit })
                        }
                        className="px-1 py-1.5 text-[11px] border border-slate-200 rounded-lg bg-slate-50 disabled:bg-slate-100 text-slate-700"
                      >
                        {ESTIMATION_UNITS.map((u) => (
                          <option key={u.value} value={u.value}>
                            {u.short}
                          </option>
                        ))}
                      </select>
                    </div>
                  </td>

                  <td className="py-2.5 px-2 text-right whitespace-nowrap">
                    <div className="text-xs font-extrabold text-teal-800">
                      {r.billableSqFt.toFixed(2)} Sq.Ft
                    </div>
                    <div className="text-[10px] text-slate-500">
                      Sheet: {r.slabHeightInches}&quot; &times; {r.slabWidthInches}&quot;
                    </div>
                  </td>

                  <td className="py-2.5 px-2 text-right">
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
                        className="w-full pl-5 pr-2 py-1.5 rounded-lg border border-slate-200 bg-white disabled:bg-transparent text-right text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
                      />
                    </div>
                    <span className="block text-[9px] text-slate-400 mt-0.5">per Sq.Ft</span>
                  </td>

                  <td className="py-2.5 px-2 text-right font-extrabold text-emerald-700 whitespace-nowrap">
                    {fmtINR(r.totalAmount)}
                  </td>

                  <td className="py-2.5 px-2 text-center">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onUpdateRow(r.id, { isLocked: !r.isLocked })}
                        className={`p-1 rounded hover:bg-slate-100 ${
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
                        className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        title="Delete Mattress Row"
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
                  No mattress rows added yet. Click &ldquo;+ Add Mattress Row&rdquo; to begin.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Footer Summary Strip */}
      <div className="bg-[#fcfaf6] border-t-2 border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Total Mattress Area:
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-teal-50 border border-teal-200 text-xs font-extrabold text-teal-800">
              {summary.totalBillableSqFt.toFixed(2)} Sq.Ft
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Mattress Subtotal:
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-extrabold text-emerald-700">
              {fmtINR(summary.mattressSubtotal)}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onAddRow}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition shadow-sm"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Mattress Row
        </button>
      </div>

      {/* Bottom Rules & Section Billing Breakdown */}
      <div className="p-4 bg-[#f9f6f0] border-t border-slate-200">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left: Slab Rules & Active Models (5 cols) */}
          <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5 text-orange-600" />
                Foam Sheet Slab Calculation Rules
              </h4>
              <button
                type="button"
                onClick={() => setShowSettingsDrawer(true)}
                className="text-[11px] font-semibold text-orange-600 hover:underline"
              >
                Manage Models &rarr;
              </button>
            </div>

            <div className="text-[11px] bg-[#faf7f2] border border-slate-200 rounded-lg p-2.5 space-y-1 text-slate-700">
              <div className="font-bold text-slate-900">Standard Sheet Size Rounding (H &times; W):</div>
              <div>
                &bull; <strong>Up to 36&quot;:</strong> 36&quot; &bull;{' '}
                <strong>36&quot;+ to 48&quot;:</strong> 48&quot; &bull;{' '}
                <strong>48&quot;+ to 60&quot;:</strong> 60&quot;
              </div>
              <div>
                &bull; <strong>60&quot;+ to 72&quot;:</strong> 72&quot; &bull;{' '}
                <strong>72&quot;+ to 78&quot;:</strong> 78&quot; &bull;{' '}
                <strong>78&quot;+ to 84&quot;:</strong> 84&quot;
              </div>
              <div className="pt-1 border-t border-slate-200 text-[10px] text-teal-800 font-medium">
                72&times;72 = 36 Sq.Ft &bull; 73&times;72 &rarr; 78&times;72 = 39.00 Sq.Ft &bull; 48&times;58 &rarr; 48&times;60 = 20.00 Sq.Ft
              </div>
            </div>

            <div className="space-y-1.5 text-[11px] max-h-40 overflow-y-auto pr-0.5">
              {models.map((mod) => (
                <div
                  key={mod.id}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-teal-50/60 border border-teal-100 gap-2"
                >
                  <span className="font-semibold text-slate-800 truncate">{mod.name}</span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="px-1.5 py-0.5 rounded bg-amber-100/80 text-amber-900 text-[10px] font-bold">
                      {mod.warranty || '5 Yrs'}
                    </span>
                    <span className="font-extrabold text-teal-800">₹{mod.rate}/Sq.Ft</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Right: Mattress Section Billing Breakdown (7 cols) */}
          <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
            <div className="bg-[#f3ead8]/70 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
              <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-800">
                Mattress Section Billing Breakdown
              </h4>
              <span className="text-[10px] font-medium text-slate-500">
                Sheet Sq.Ft &times; Model Rate + Transport
              </span>
            </div>

            <div className="divide-y divide-slate-100 text-xs">
              <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-800">
                    1. Total Mattress Cost (Sq.Ft &times; Model Rate)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Billable Area: <strong>{summary.totalBillableSqFt.toFixed(2)}</strong> Sq.Ft across all beds
                  </div>
                </div>
                <div className="font-bold text-slate-900">{fmtINR(summary.mattressSubtotal)}</div>
              </div>

              <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-800">2. Transportation Charge</div>
                  <div className="text-[11px] text-slate-400">
                    Mattress delivery &amp; tempo / vehicle charge
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-slate-400 font-bold">₹</span>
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
                    className="w-24 px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-right font-bold text-slate-900"
                  />
                </div>
              </div>

              <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-800">
                    3. Pillows / Mattress Protector / Extra
                  </div>
                  <div className="text-[11px] text-slate-400">Optional bedding accessories</div>
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-slate-400 font-bold">₹</span>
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
                    className="w-24 px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-right font-bold text-slate-900"
                  />
                </div>
              </div>

              <div className="px-4 py-3 bg-gradient-to-r from-orange-50 to-amber-50 flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-orange-950">
                    Mattress Section Grand Total
                  </div>
                  <div className="text-[10px] text-orange-700">
                    Total Sq.Ft Amount + Transportation + Extras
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

      {/* Mattress Model & Rate Settings Slide-Over Drawer */}
      {showSettingsDrawer && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-[1px]"
            onClick={() => setShowSettingsDrawer(false)}
          />
          <div className="relative z-10 w-full max-w-md bg-white h-full shadow-2xl flex flex-col border-l border-slate-200">
            <div className="px-5 py-4 bg-[#f3ead8] border-b border-slate-200 flex items-center justify-between">
              <div>
                <h4 className="text-sm font-extrabold text-slate-900">
                  Mattress Model-Wise Rates &amp; Warranty
                </h4>
                <p className="text-[11px] text-slate-600">
                  Configure 4&quot;, 6&quot;, 8&quot; foam specs, warranty &amp; per-Sq.Ft rate
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSettingsDrawer(false)}
                className="p-1.5 rounded-lg bg-white/80 hover:bg-white text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              <div className="p-3.5 rounded-xl bg-teal-50/70 border border-teal-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-teal-950">Foam Models</span>
                  <span className="px-2 py-0.5 rounded bg-teal-200/70 text-teal-950 text-[10px] font-bold">
                    {models.length} Models
                  </span>
                </div>

                <div className="space-y-2">
                  {models.map((mod, idx) => (
                    <div
                      key={mod.id}
                      className="p-2.5 rounded-lg bg-white border border-teal-200 flex items-start gap-2"
                    >
                      <div className="flex-1 space-y-1.5">
                        <input
                          type="text"
                          value={mod.name}
                          onChange={(e) =>
                            handleModelSettingUpdate(idx, { name: e.target.value })
                          }
                          placeholder='Model Name (e.g. 6" 40D + Memory)'
                          className="w-full px-2.5 py-1 rounded border border-slate-200 text-xs font-bold text-slate-800 focus:outline-none focus:ring-1 focus:ring-orange-500"
                        />
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <div className="flex items-center gap-1">
                            <span className="text-slate-500">Depth:</span>
                            <input
                              type="number"
                              min={1}
                              max={16}
                              step="0.5"
                              value={mod.depth}
                              onChange={(e) =>
                                handleModelSettingUpdate(idx, {
                                  depth: Math.max(1, Number(e.target.value) || 4),
                                })
                              }
                              className="w-12 px-1.5 py-0.5 rounded border border-slate-200 text-center font-bold text-slate-800"
                            />
                            <span className="text-slate-400">in</span>
                          </div>
                          <div className="flex items-center gap-1">
                            <span className="text-slate-500">Rate:</span>
                            <span className="text-slate-400 font-bold">₹</span>
                            <input
                              type="number"
                              min={0}
                              step="5"
                              value={mod.rate}
                              onChange={(e) =>
                                handleModelSettingUpdate(idx, {
                                  rate: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="w-16 px-1.5 py-0.5 rounded border border-teal-300 bg-teal-50/40 text-right font-extrabold text-teal-900"
                            />
                          </div>
                          <div className="flex items-center gap-1">
                            <span className="text-slate-500">Warranty:</span>
                            <input
                              type="text"
                              value={mod.warranty}
                              onChange={(e) =>
                                handleModelSettingUpdate(idx, { warranty: e.target.value })
                              }
                              placeholder="e.g. 10 Years"
                              className="w-20 px-1.5 py-0.5 rounded border border-amber-300 bg-amber-50/50 text-center font-bold text-amber-900"
                            />
                          </div>
                        </div>
                      </div>
                      {models.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteModel(idx)}
                          title="Remove Model"
                          className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleAddModel}
                  className="w-full py-2 px-3 rounded-lg bg-white hover:bg-teal-100/60 border border-teal-300 text-xs font-bold text-teal-900 flex items-center justify-center gap-1.5 transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add New Mattress Model
                </button>
              </div>

              <div className="space-y-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Default Mattress Transport Charge (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={settings.defaultTransportCharge}
                    onChange={(e) =>
                      onUpdateSettings({
                        ...settings,
                        defaultTransportCharge: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 font-bold text-slate-900"
                  />
                </div>

                <div className="flex items-center justify-between pt-1">
                  <label
                    htmlFor="mattressEditableDipToggle"
                    className="font-bold text-slate-800 cursor-pointer"
                  >
                    Allow Manual Dip / Depth Edit
                  </label>
                  <input
                    id="mattressEditableDipToggle"
                    type="checkbox"
                    checked={settings.editableMargin}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, editableMargin: e.target.checked })
                    }
                    className="w-4 h-4 accent-orange-600 rounded cursor-pointer"
                  />
                </div>
              </div>
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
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
