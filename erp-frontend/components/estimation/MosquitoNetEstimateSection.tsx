'use client';

import React, { useState } from 'react';
import {
  MosquitoCatalogEntry,
  MosquitoRowComputed,
  MosquitoRowInput,
  MosquitoSectionExtras,
  MosquitoSectionSummary,
  MosquitoSettings,
  EstimationUnit,
  ESTIMATION_UNITS,
  DEFAULT_MOSQUITO_CATALOG,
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
import toast from 'react-hot-toast';

export type {
  MosquitoSettings,
  MosquitoSectionExtras,
  MosquitoSectionSummary,
};

interface Props {
  rows: MosquitoRowComputed[];
  settings: MosquitoSettings;
  extras: MosquitoSectionExtras;
  summary: MosquitoSectionSummary;
  products?: any[];
  onUpdateSettings: (next: MosquitoSettings) => void;
  onSyncCatalogRate: (catalogEntry: MosquitoCatalogEntry) => void;
  onResetSettings: () => void;
  onUpdateExtras: (patch: Partial<MosquitoSectionExtras>) => void;
  onAddRow: () => void;
  onUpdateRow: (id: string, patch: Partial<MosquitoRowInput>) => void;
  onDeleteRow: (id: string) => void;
  onBulkUnitChange: (unit: EstimationUnit) => void;
}

const fmtINR = (v: number) =>
  `₹${Number(v || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export default function MosquitoNetEstimateSection({
  rows,
  settings,
  extras,
  summary,
  products = [],
  onUpdateSettings,
  onSyncCatalogRate,
  onResetSettings,
  onUpdateExtras,
  onAddRow,
  onUpdateRow,
  onDeleteRow,
  onBulkUnitChange,
}: Props) {
  const [showSettingsDrawer, setShowSettingsDrawer] = useState(false);
  const [customWidthDraft, setCustomWidthDraft] = useState<Record<string, string>>({});
  const [newBrand, setNewBrand] = useState('');
  const [newColour, setNewColour] = useState('');
  const [newRate, setNewRate] = useState('50');
  const [newWidths, setNewWidths] = useState('36, 48, 60, 75');

  const catalog =
    settings.catalog && settings.catalog.length > 0
      ? settings.catalog
      : DEFAULT_MOSQUITO_CATALOG;

  const sideMargin = Number(settings.sideMargin || 0);
  const axisMargin = sideMargin * 2;

  const activeBrands = Array.from(new Set(catalog.map((c) => c.brand.split(' ')[0])));
  const allTickedWidths = Array.from(
    new Set(catalog.flatMap((c) => c.rolls.filter((r) => r.enabled).map((r) => r.width)))
  ).sort((a, b) => a - b);
  const activeRollsBadgeText =
    allTickedWidths.length > 0
      ? `${activeBrands.join(', ')} (${allTickedWidths.map((w) => `${w}"`).join(', ')})`
      : 'None';

  const handleCatalogSelect = (rowId: string, catalogId: string) => {
    const cat = catalog.find((c) => c.id === catalogId);
    if (!cat) {
      onUpdateRow(rowId, { catalogId });
      return;
    }
    onUpdateRow(rowId, {
      catalogId: cat.id,
      brandColour: `${cat.brand} — ${cat.colour}`,
      ratePerSqFt: cat.rate,
    });
  };

  const handleToggleRollWidth = (catIdx: number, rollIdx: number, enabled: boolean) => {
    const nextCatalog = catalog.map((cat, i) =>
      i === catIdx
        ? {
            ...cat,
            rolls: cat.rolls.map((r, ri) => (ri === rollIdx ? { ...r, enabled } : r)),
          }
        : cat
    );
    onUpdateSettings({ ...settings, catalog: nextCatalog });
  };

  const handleAddWidthToCatalog = (catIdx: number, catId: string) => {
    const raw = customWidthDraft[catId] || '';
    const newW = parseFloat(raw);
    if (!newW || newW <= 0) {
      toast.error('Enter a valid roll width in inches');
      return;
    }
    const nextCatalog = catalog.map((cat, i) => {
      if (i !== catIdx) return cat;
      const existing = cat.rolls.find((r) => r.width === newW);
      const nextRolls = existing
        ? cat.rolls.map((r) => (r.width === newW ? { ...r, enabled: true } : r))
        : [...cat.rolls, { width: newW, enabled: true }].sort((a, b) => a.width - b.width);
      return { ...cat, rolls: nextRolls };
    });
    onUpdateSettings({ ...settings, catalog: nextCatalog });
    setCustomWidthDraft((prev) => ({ ...prev, [catId]: '' }));
    toast.success(`Added & ticked ${newW}" roll width`);
  };

  const handleCatalogRateChange = (catIdx: number, rateVal: number) => {
    const nextCatalog = catalog.map((cat, i) =>
      i === catIdx ? { ...cat, rate: Math.max(0, rateVal) } : cat
    );
    const updated = nextCatalog[catIdx];
    onUpdateSettings({ ...settings, catalog: nextCatalog });
    if (updated) onSyncCatalogRate(updated);
  };

  const handleDeleteCatalogEntry = (catIdx: number) => {
    if (catalog.length <= 1) return;
    const removed = catalog[catIdx];
    const nextCatalog = catalog.filter((_, i) => i !== catIdx);
    onUpdateSettings({ ...settings, catalog: nextCatalog });
    if (removed && nextCatalog[0]) {
      const fallback = nextCatalog[0];
      rows.forEach((r) => {
        if (r.catalogId === removed.id) {
          onUpdateRow(r.id, {
            catalogId: fallback.id,
            brandColour: `${fallback.brand} — ${fallback.colour}`,
            ratePerSqFt: fallback.rate,
          });
        }
      });
    }
  };

  const handleAddCatalogEntry = () => {
    const brand = newBrand.trim();
    const colour = newColour.trim();
    if (!brand || !colour) {
      toast.error('Please enter both Brand and Colour');
      return;
    }
    const rate = Math.max(0, parseFloat(newRate) || Number(settings.defaultRatePerSqFt) || 50);
    const parsedWidths = newWidths
      .split(',')
      .map((s) => parseFloat(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0);
    const uniqueWidths = Array.from(
      new Set(parsedWidths.length > 0 ? parsedWidths : [36, 48, 60])
    ).sort((a, b) => a - b);

    const entry: MosquitoCatalogEntry = {
      id: `mosq_${Date.now().toString(36)}`,
      brand,
      colour,
      rate,
      rolls: uniqueWidths.map((w) => ({ width: w, enabled: true })),
    };

    onUpdateSettings({ ...settings, catalog: [...catalog, entry] });
    setNewBrand('');
    setNewColour('');
    toast.success(`Added ${brand} (${colour})`);
  };

  const velcroRateDisplay = Number(
    extras.velcroRatePerMeter ?? settings.velcroRatePerMeter ?? 25
  );
  const stitchRateDisplay = Number(
    extras.stitchingRatePerSqFt ?? settings.stitchingRatePerSqFt ?? 10
  );

  return (
    <section className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 bg-[#f3ead8]/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
            MOSQUITO NET ESTIMATE
          </h3>
          <span className="text-[11px] font-medium text-slate-600 bg-white/80 px-2 py-0.5 rounded-md border border-slate-200">
            4-Side Margin + Nearest Roll Width + Round-Up Sq.Ft
          </span>

          <div className="inline-flex items-center gap-1.5 bg-white px-2 py-1 rounded-lg border border-slate-300">
            <span className="text-[11px] font-medium text-slate-500">Default Unit:</span>
            <select
              aria-label="Mosquito net bulk unit conversion"
              value={settings.defaultUnit}
              onChange={(e) => onBulkUnitChange(e.target.value as EstimationUnit)}
              className="text-[11px] font-bold text-slate-800 bg-transparent focus:outline-none cursor-pointer"
              title="Switch unit for new & existing mosquito net rows"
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
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-50 border border-sky-200 text-sky-900 text-[11px] font-semibold">
            <span className="w-2 h-2 rounded-full bg-sky-500" />
            <span>
              Active Rolls: <strong>{activeRollsBadgeText}</strong>
            </span>
          </div>

          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px] font-semibold">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <span>
              4-Side Margin: <strong>{sideMargin}&quot;+{sideMargin}&quot; H &amp; W</strong>
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowSettingsDrawer(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-orange-50 text-slate-800 hover:text-orange-600 border border-slate-300 text-[11px] font-semibold transition shadow-sm"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-orange-600" />
            <span>Brand, Colour &amp; Roll Settings</span>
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
              <th className="py-2.5 px-2.5 text-left min-w-[140px]">Window / Door</th>
              <th className="py-2.5 px-2.5 text-left min-w-[205px]">
                Brand &amp; Colour
                <span className="block text-[9px] font-normal text-sky-700 normal-case">
                  (Uses Ticked Roll Widths Only)
                </span>
              </th>
              <th className="py-2.5 px-2.5 text-left min-w-[140px]">
                Height
                <span className="block text-[9px] font-normal text-slate-400 normal-case">
                  (+{axisMargin}&quot; top/bottom)
                </span>
              </th>
              <th className="py-2.5 px-2.5 text-left min-w-[140px]">
                Width
                <span className="block text-[9px] font-normal text-slate-400 normal-case">
                  (+{axisMargin}&quot; left/right)
                </span>
              </th>
              <th className="py-2.5 px-2.5 min-w-[155px] text-center">
                Auto Roll Calculation
                <span className="block text-[9px] font-normal text-sky-700 normal-case">
                  (Closest Ticked Panna Roll)
                </span>
              </th>
              <th className="py-2.5 px-2.5 min-w-[125px] text-right">
                Billable Sq.Ft
                <span className="block text-[9px] font-normal text-indigo-600 normal-case">
                  (+ Round Up Whole Sq.Ft)
                </span>
              </th>
              <th className="py-2.5 px-2.5 w-28 text-right">
                Rate / Sq.Ft
                <span className="block text-[9px] font-normal text-slate-400 normal-case">
                  (₹ per Sq.Ft)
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

                  <td className="py-2.5 px-2">
                    <input
                      type="text"
                      disabled={disabled}
                      value={r.windowName}
                      onChange={(e) => onUpdateRow(r.id, { windowName: e.target.value })}
                      placeholder="e.g. Window 1"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white disabled:bg-transparent text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                    />
                  </td>

                  <td className="py-2.5 px-2 min-w-[200px]">
                    <EstimationProductInput
                      value={r.brandColour || ''}
                      disabled={disabled}
                      products={products}
                      catalogItems={catalog.map((cat) => ({
                        id: cat.id,
                        name: `${cat.brand} — ${cat.colour}`,
                        rate: cat.rate,
                        badge: `Rolls: ${cat.rolls
                          .filter((roll) => roll.enabled)
                          .map((roll) => `${roll.width}"`)
                          .join(', ')}`,
                      }))}
                      catalogHeading="Brand & Colour Catalog"
                      productsHeading="From Product Listing"
                      rateUnitLabel="/Sq.Ft"
                      accent="sky"
                      placeholder="Select Brand or Product..."
                      onChangeText={(text) =>
                        onUpdateRow(r.id, { catalogId: '', brandColour: text })
                      }
                      onSelectCatalogItem={(item) => handleCatalogSelect(r.id, item.id)}
                      onSelectProduct={(p, label) =>
                        onUpdateRow(r.id, {
                          catalogId: '',
                          brandColour: label,
                          ...(Number(p.sellingPrice) > 0
                            ? { ratePerSqFt: Number(p.sellingPrice) }
                            : {}),
                        })
                      }
                    />
                    <span className="block text-[10px] text-sky-700 font-medium mt-0.5 pl-0.5">
                      Ticked Rolls: {r.tickedRollsList.map((w) => `${w}"`).join(', ')}
                    </span>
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
                      className="block text-[10px] text-slate-400 mt-0.5 pl-0.5"
                      title={formatConversionPreview(r.height, r.heightUnit)}
                    >
                      {r.heightInches.toFixed(1)}&quot; + {axisMargin}&quot; = {r.effHeight.toFixed(1)}&quot;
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
                      className="block text-[10px] text-slate-400 mt-0.5 pl-0.5"
                      title={formatConversionPreview(r.width, r.widthUnit)}
                    >
                      {r.widthInches.toFixed(1)}&quot; + {axisMargin}&quot; = {r.effWidth.toFixed(1)}&quot;
                    </span>
                  </td>

                  <td className="py-2.5 px-2 text-center">
                    <div className="px-2.5 py-1.5 rounded-lg bg-sky-50/90 border border-sky-200 text-center">
                      <div className="text-xs font-extrabold text-sky-900">
                        {r.calcHeight}&quot; &times; {r.calcWidth}&quot;
                      </div>
                      <div className="text-[10px] font-semibold text-sky-700">
                        Roll: {r.matchedRollWidth}&quot; Panna
                      </div>
                    </div>
                  </td>

                  <td className="py-2.5 px-2 text-right whitespace-nowrap">
                    <div className="text-xs font-extrabold text-indigo-700">
                      {r.billableSqFt.toFixed(2)} Sq.Ft
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Exact: {r.rawSqFt.toFixed(2)} (+Round)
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
                        title="Delete Mosquito Net Row"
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
                  No mosquito net rows added yet. Click &ldquo;+ Add Window / Net Row&rdquo; to begin.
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
              Total Billable Sq.Ft:
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-sky-50 border border-sky-200 text-xs font-extrabold text-sky-800">
              {summary.totalBillableSqFt.toFixed(2)} Sq.Ft
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Net Subtotal:
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-extrabold text-emerald-700">
              {fmtINR(summary.mosquitoSubtotal)}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onAddRow}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition shadow-sm"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Window / Net Row
        </button>
      </div>

      {/* Bottom Rules & Section Billing Breakdown */}
      <div className="p-4 bg-[#f9f6f0] border-t border-slate-200">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left: Auto Roll Width & 4-Side Margin Logic (5 cols) */}
          <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5 text-orange-600" />
                Auto Roll Width &amp; 4-Side Margin Logic
              </h4>
              <button
                type="button"
                onClick={() => setShowSettingsDrawer(true)}
                className="text-[11px] font-semibold text-orange-600 hover:underline"
              >
                Configure Rolls &rarr;
              </button>
            </div>

            <div className="text-[11px] bg-[#faf7f2] border border-slate-200 rounded-lg p-3 space-y-1.5 text-slate-700">
              <div className="font-bold text-slate-900">How Auto Roll Width Works:</div>
              <div>
                1. Adds 4-side margin (<strong>+{sideMargin}&quot;+{sideMargin}&quot; = +{axisMargin}&quot;</strong> to H &amp; W).
              </div>
              <div>
                2. Checks both <code>(H+{axisMargin}&quot;)</code> and <code>(W+{axisMargin}&quot;)</code> against ticked roll widths.
              </div>
              <div>
                3. Snaps whichever side fits closest to a ticked roll width, keeping the other side as running cut length!
              </div>
              <div className="pt-1 border-t border-slate-200 text-[10px] text-sky-900 font-medium">
                58&quot;&times;45&quot; (+2&quot; = 60&quot;&times;47&quot;) &rarr; <strong>60&quot; &times; 48&quot;</strong> ={' '}
                <strong>20.00 Sq.Ft</strong> &bull; 55&quot;&times;65&quot; (+2&quot; = 57&quot;&times;67&quot;) &rarr;{' '}
                <strong>60&quot; &times; 67&quot;</strong> = 27.91 &rarr; <strong>28.00 Sq.Ft</strong>
              </div>
            </div>
          </div>

          {/* Right: Mosquito Net Billing Breakdown (7 cols) */}
          <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
            <div className="bg-[#f3ead8]/70 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
              <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-800">
                Mosquito Net Billing Breakdown
              </h4>
              <span className="text-[10px] font-medium text-slate-500">
                Net Sq.Ft + Velcro + Stitching + Extra Labor
              </span>
            </div>

            <div className="divide-y divide-slate-100 text-xs">
              <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-800">
                    1. Total Mosquito Net Cost (Sq.Ft &times; Rate)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Billable Area: <strong>{summary.totalBillableSqFt.toFixed(2)}</strong> Sq.Ft (Rounded Up)
                  </div>
                </div>
                <div className="font-bold text-slate-900">{fmtINR(summary.mosquitoSubtotal)}</div>
              </div>

              <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-800">
                      2. Velcro Roll / Border Strip (Auto 4-Side Perimeter)
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-900 text-[10px] font-bold uppercase">
                      Auto Mtrs
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    4-Side Perimeter (+{settings.velcroMarginInches}&quot; Safe Margin):{' '}
                    <strong>{summary.totalVelcroMeters.toFixed(2)}</strong> Mtrs &times; ₹{summary.velcroRatePerMeter}/Mtr
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1 text-[11px]">
                    <span className="text-slate-500 font-medium">@ ₹</span>
                    <input
                      type="number"
                      min={0}
                      value={velcroRateDisplay}
                      onChange={(e) => {
                        const rate = Math.max(0, Number(e.target.value) || 0);
                        onUpdateExtras({ velcroRatePerMeter: rate });
                        onUpdateSettings({ ...settings, velcroRatePerMeter: rate });
                      }}
                      className="w-16 px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-right font-bold text-slate-900"
                    />
                    <span className="text-slate-400">/m</span>
                  </div>
                  <div className="font-bold text-slate-900 w-24 text-right">
                    {fmtINR(summary.velcroAmount)}
                  </div>
                </div>
              </div>

              <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-800">
                      3. Stitching Charge (Sq.Ft Wise)
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-900 text-[10px] font-bold uppercase">
                      Auto Sq.Ft
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    <strong>{summary.totalBillableSqFt.toFixed(2)}</strong> Billable Sq.Ft &times; ₹{summary.stitchingRatePerSqFt}/Sq.Ft
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1 text-[11px]">
                    <span className="text-slate-500 font-medium">@ ₹</span>
                    <input
                      type="number"
                      min={0}
                      value={stitchRateDisplay}
                      onChange={(e) => {
                        const rate = Math.max(0, Number(e.target.value) || 0);
                        onUpdateExtras({ stitchingRatePerSqFt: rate });
                        onUpdateSettings({ ...settings, stitchingRatePerSqFt: rate });
                      }}
                      className="w-16 px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-right font-bold text-slate-900"
                    />
                    <span className="text-slate-400">/SqFt</span>
                  </div>
                  <div className="font-bold text-slate-900 w-24 text-right">
                    {fmtINR(summary.stitchingAmount)}
                  </div>
                </div>
              </div>

              <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-800">
                    4. Extra Labor / Window Fitting Charge
                  </div>
                  <div className="text-[11px] text-slate-400">
                    On-site frame pasting, stapling &amp; labor
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-slate-400 font-bold">₹</span>
                  <input
                    type="number"
                    min={0}
                    value={extras.laborCharge}
                    onChange={(e) =>
                      onUpdateExtras({
                        laborCharge:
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
                    Mosquito Net Section Grand Total
                  </div>
                  <div className="text-[10px] text-orange-700">
                    Total Net Cost + Velcro (4-Side Mtrs) + Stitching (Sq.Ft) + Extra Labor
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

      {/* Brand, Colour & Roll Settings Slide-Over Drawer */}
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
                  Mosquito Net Brand, Colour &amp; Rolls
                </h4>
                <p className="text-[11px] text-slate-600">
                  Tick (&#10003;) available roll widths per Brand &amp; Colour for auto-calc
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
              {/* Catalog Variants */}
              <div className="p-3.5 rounded-xl bg-sky-50/70 border border-sky-200 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sky-950">Catalog Variants &amp; Rolls</span>
                  <span className="px-2 py-0.5 rounded bg-sky-200/80 text-sky-950 text-[10px] font-bold">
                    {catalog.length} Variants
                  </span>
                </div>

                <div className="space-y-2.5">
                  {catalog.map((cat, catIdx) => (
                    <div
                      key={cat.id}
                      className="p-3 rounded-lg bg-white border border-sky-200 space-y-2 shadow-sm"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-extrabold text-slate-900">{cat.brand}</span>
                          <span className="ml-1.5 px-1.5 py-0.5 rounded bg-sky-100 text-sky-900 text-[10px] font-bold">
                            {cat.colour}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <div className="flex items-center gap-1">
                            <span className="text-slate-400 font-bold">₹</span>
                            <input
                              type="number"
                              min={0}
                              step="5"
                              value={cat.rate}
                              onChange={(e) =>
                                handleCatalogRateChange(catIdx, Number(e.target.value) || 0)
                              }
                              className="w-16 px-2 py-0.5 rounded border border-sky-200 bg-sky-50/40 text-right font-extrabold text-sky-950"
                            />
                            <span className="text-[10px] text-slate-400">/SqFt</span>
                          </div>
                          {catalog.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleDeleteCatalogEntry(catIdx)}
                              title="Remove Variant"
                              className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {cat.rolls.map((roll, rIdx) => (
                          <label
                            key={`${cat.id}_${roll.width}`}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border cursor-pointer font-bold transition ${
                              roll.enabled
                                ? 'bg-sky-100 border-sky-400 text-sky-950'
                                : 'bg-slate-50 border-slate-200 text-slate-400'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={roll.enabled}
                              onChange={(e) =>
                                handleToggleRollWidth(catIdx, rIdx, e.target.checked)
                              }
                              className="w-3.5 h-3.5 accent-sky-600 rounded cursor-pointer"
                            />
                            <span>{roll.width}&quot;</span>
                          </label>
                        ))}
                        <div className="inline-flex items-center gap-1 ml-0.5">
                          <input
                            type="number"
                            min={12}
                            step="1"
                            placeholder="+Width"
                            value={customWidthDraft[cat.id] || ''}
                            onChange={(e) =>
                              setCustomWidthDraft((prev) => ({
                                ...prev,
                                [cat.id]: e.target.value,
                              }))
                            }
                            className="w-16 px-2 py-1 rounded border border-slate-200 text-center font-bold text-slate-800"
                          />
                          <button
                            type="button"
                            onClick={() => handleAddWidthToCatalog(catIdx, cat.id)}
                            className="px-2 py-1 rounded bg-sky-600 hover:bg-sky-700 text-white font-bold"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Add New Brand / Colour / Roll Width */}
                <div className="p-3 rounded-lg bg-white border border-sky-200 space-y-2">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-sky-900">
                    + Add Brand / Colour / Roll Width
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <input
                      type="text"
                      placeholder="Brand (e.g. Sengobin)"
                      value={newBrand}
                      onChange={(e) => setNewBrand(e.target.value)}
                      className="px-2 py-1.5 rounded border border-slate-200 font-semibold text-slate-800"
                    />
                    <input
                      type="text"
                      placeholder="Colour (e.g. Black)"
                      value={newColour}
                      onChange={(e) => setNewColour(e.target.value)}
                      className="px-2 py-1.5 rounded border border-slate-200 font-semibold text-slate-800"
                    />
                    <input
                      type="number"
                      min={0}
                      step="5"
                      placeholder="Rate ₹/SqFt"
                      value={newRate}
                      onChange={(e) => setNewRate(e.target.value)}
                      className="px-2 py-1.5 rounded border border-slate-200 font-bold text-right text-slate-800"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      placeholder="Widths e.g. 36, 48, 60, 75"
                      value={newWidths}
                      onChange={(e) => setNewWidths(e.target.value)}
                      className="flex-1 px-2 py-1.5 rounded border border-slate-200 font-semibold text-slate-800"
                    />
                    <button
                      type="button"
                      onClick={handleAddCatalogEntry}
                      className="px-3 py-1.5 rounded bg-sky-700 hover:bg-sky-800 text-white font-bold shrink-0"
                    >
                      + Add Variant
                    </button>
                  </div>
                </div>
              </div>

              {/* Margins, Velcro, Stitching & Labor */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                      4-Side Margin / Side (In)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={settings.sideMargin}
                      onChange={(e) =>
                        onUpdateSettings({
                          ...settings,
                          sideMargin: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-300 font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Default Net Rate / SqFt
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="5"
                      value={settings.defaultRatePerSqFt}
                      onChange={(e) =>
                        onUpdateSettings({
                          ...settings,
                          defaultRatePerSqFt: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-300 font-bold text-slate-900"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Velcro Safe Margin (In)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="1"
                      value={settings.velcroMarginInches}
                      onChange={(e) =>
                        onUpdateSettings({
                          ...settings,
                          velcroMarginInches: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-300 font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Velcro Rate / Mtr (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="1"
                      value={settings.velcroRatePerMeter}
                      onChange={(e) => {
                        const rate = Math.max(0, Number(e.target.value) || 0);
                        onUpdateSettings({ ...settings, velcroRatePerMeter: rate });
                        onUpdateExtras({ velcroRatePerMeter: rate });
                      }}
                      className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-300 font-bold text-slate-900"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Stitching Rate / SqFt (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="1"
                      value={settings.stitchingRatePerSqFt}
                      onChange={(e) => {
                        const rate = Math.max(0, Number(e.target.value) || 0);
                        onUpdateSettings({ ...settings, stitchingRatePerSqFt: rate });
                        onUpdateExtras({ stitchingRatePerSqFt: rate });
                      }}
                      className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-300 font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Default Extra Labor (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="50"
                      value={settings.defaultLaborCharge}
                      onChange={(e) => {
                        const rate = Math.max(0, Number(e.target.value) || 0);
                        onUpdateSettings({ ...settings, defaultLaborCharge: rate });
                        onUpdateExtras({ laborCharge: rate });
                      }}
                      className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-300 font-bold text-slate-900"
                    />
                  </div>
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
