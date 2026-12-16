'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AsterCatalogItem,
  CurtainPannaMode,
  CurtainRowComputed,
  CurtainRowInput,
  CurtainSectionExtras,
  CurtainSectionSummary,
  CurtainSettings,
  DEFAULT_ASTER_CATALOG,
  EstimationUnit,
  ESTIMATION_UNITS,
  formatConversionPreview,
  formatPannaSplit,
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

function AsterProductInput({
  value,
  disabled,
  catalog,
  onChangeProduct,
}: {
  value: string;
  disabled?: boolean;
  catalog: AsterCatalogItem[];
  onChangeProduct: (name: string, rate?: number) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [isFiltering, setIsFiltering] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const openMenu = () => {
    if (disabled || !wrapRef.current) return;
    const rect = wrapRef.current.getBoundingClientRect();
    const estHeight = Math.min(220, catalog.length * 40 + 36);
    const openUp = rect.bottom + estHeight > window.innerHeight && rect.top > estHeight;
    setMenuPos({
      top: openUp ? rect.top - estHeight - 4 : rect.bottom + 4,
      left: rect.left,
      width: Math.max(rect.width, 260),
    });
    setIsFiltering(false);
    setIsOpen(true);
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleClose = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleScroll = (e: Event) => {
      if (wrapRef.current && e.target instanceof Node && wrapRef.current.contains(e.target)) {
        return;
      }
      setIsOpen(false);
    };
    document.addEventListener('mousedown', handleClose);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleScroll);
    return () => {
      document.removeEventListener('mousedown', handleClose);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleScroll);
    };
  }, [isOpen]);

  const trimmed = value.trim().toLowerCase();
  const visibleItems = isFiltering && trimmed
    ? catalog.filter((item) => item.name.toLowerCase().includes(trimmed))
    : catalog;

  return (
    <div ref={wrapRef} className="relative flex-1 min-w-[165px]">
      <input
        type="text"
        disabled={disabled}
        value={value}
        placeholder="Select or search Aster..."
        onFocus={openMenu}
        onClick={openMenu}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setIsOpen(false);
        }}
        onChange={(e) => {
          const val = e.target.value;
          setIsFiltering(true);
          if (!isOpen) openMenu();
          const exactMatch = catalog.find(
            (item) => item.name.toLowerCase() === val.trim().toLowerCase()
          );
          onChangeProduct(val, exactMatch?.rate);
        }}
        className="w-full pl-2.5 pr-7 py-1 rounded-lg border border-purple-300 bg-white text-xs font-bold text-purple-950 focus:outline-none focus:ring-2 focus:ring-purple-500/30 disabled:bg-transparent disabled:border-transparent"
      />
      {!disabled && (
        <button
          type="button"
          tabIndex={-1}
          onMouseDown={(e) => {
            e.preventDefault();
            if (isOpen) setIsOpen(false);
            else openMenu();
          }}
          title="Show all Aster options"
          className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 text-purple-500 hover:text-purple-800"
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </button>
      )}

      {isOpen && menuPos && (
        <div
          style={{ top: menuPos.top, left: menuPos.left, width: menuPos.width }}
          className="fixed z-[80] bg-white rounded-xl border border-purple-200 shadow-xl py-1 max-h-56 overflow-y-auto"
        >
          <div className="px-2.5 py-1 border-b border-purple-100 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-purple-600">
            <span>Aster / Lining Catalog ({visibleItems.length})</span>
            {isFiltering && trimmed && (
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  setIsFiltering(false);
                }}
                className="text-purple-700 hover:underline normal-case"
              >
                Show all
              </button>
            )}
          </div>
          {visibleItems.length > 0 ? (
            visibleItems.map((item) => {
              const isSelected = item.name.toLowerCase() === trimmed;
              return (
                <button
                  key={item.id || item.name}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onChangeProduct(item.name, item.rate);
                    setIsOpen(false);
                  }}
                  className={`w-full px-2.5 py-1.5 text-left flex items-center justify-between gap-2 text-xs transition ${
                    isSelected
                      ? 'bg-purple-50 text-purple-950 font-bold'
                      : 'text-slate-800 hover:bg-purple-50/60 font-medium'
                  }`}
                >
                  <span className="truncate">{item.name}</span>
                  <span className="shrink-0 px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 text-[10px] font-bold">
                    ₹{item.rate}/Mtr
                  </span>
                </button>
              );
            })
          ) : (
            <div className="px-2.5 py-2 text-[11px] text-slate-500">
              Custom lining: <strong className="text-purple-900">{value}</strong>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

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
  const [newAsterName, setNewAsterName] = useState('');
  const [newAsterRate, setNewAsterRate] = useState('120');

  const asterCatalog: AsterCatalogItem[] =
    settings.asterCatalog && settings.asterCatalog.length > 0
      ? settings.asterCatalog
      : DEFAULT_ASTER_CATALOG;

  const activeMargin = settings.applyMarginInBackend
    ? Math.max(0, Number(settings.defaultHeightMargin || 0))
    : 0;
  const isAutoPanna = settings.pannaMode === 'auto';

  const handlePannaModeChange = (mode: CurtainPannaMode) => {
    onUpdateSettings({ ...settings, pannaMode: mode });
  };

  const handleAddAsterCatalogItem = () => {
    const cleanName = newAsterName.trim();
    if (!cleanName) return;
    const rateVal = Math.max(0, Number(newAsterRate) || 0);
    const nextItem: AsterCatalogItem = {
      id: `ac_${Date.now()}`,
      name: cleanName,
      rate: rateVal,
    };
    onUpdateSettings({
      ...settings,
      asterCatalog: [...asterCatalog, nextItem],
    });
    setNewAsterName('');
    setNewAsterRate('120');
  };

  const handleUpdateAsterCatalogItem = (idx: number, patch: Partial<AsterCatalogItem>) => {
    const next = asterCatalog.map((item, i) => (i === idx ? { ...item, ...patch } : item));
    onUpdateSettings({ ...settings, asterCatalog: next });
  };

  const handleDeleteAsterCatalogItem = (idx: number) => {
    if (asterCatalog.length <= 1) return;
    onUpdateSettings({
      ...settings,
      asterCatalog: asterCatalog.filter((_, i) => i !== idx),
    });
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
      {/* Section Header */}
      <div className="px-4 py-3 bg-[#f3ead8]/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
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
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-orange-50 border border-orange-200 text-orange-800 text-[11px] font-semibold">
            <span className="w-2 h-2 rounded-full bg-orange-600" />
            <span>
              Panna Mode:{' '}
              <strong>{isAutoPanna ? 'Automatic (Width)' : 'Manual Entry'}</strong>
            </span>
          </div>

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
            <span>Cloth, Aster &amp; Track Settings</span>
            <ChevronDown className="w-3 h-3 text-slate-400" />
          </button>
        </div>
      </div>

      {/* Curtain Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-[#faf6ef] border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-600">
              <th className="py-2.5 px-2.5 w-10 text-center">Sr.</th>
              <th className="py-2.5 px-2.5 text-left min-w-[140px]">Area / Room</th>
              <th className="py-2.5 px-2.5 text-left min-w-[235px]">
                Cloth / File &amp; Sr No.
                <span className="block text-[9px] font-normal text-slate-400 normal-case">
                  (Main / Sheer, File &amp; Design #)
                </span>
              </th>
              <th className="py-2.5 px-2.5 text-left min-w-[145px]">
                Height
                <span className="block text-[9px] font-normal text-slate-400 normal-case">
                  (+{activeMargin}&quot; margin in backend)
                </span>
              </th>
              <th className="py-2.5 px-2.5 text-left min-w-[145px]">
                Width
                <span className="block text-[9px] font-normal text-slate-400 normal-case">
                  (Counts Auto Panna &amp; Track)
                </span>
              </th>
              <th className="py-2.5 px-2.5 w-28 text-center">
                Panna
                <span className="block text-[9px] font-normal text-orange-600 normal-case">
                  {isAutoPanna ? '(Auto from Width)' : '(Manual Count)'}
                </span>
              </th>
              <th className="py-2.5 px-2.5 w-20 text-center">
                Aster
                <span className="block text-[9px] font-normal text-purple-600 normal-case">
                  (Lining &#10003;)
                </span>
              </th>
              <th className="py-2.5 px-2.5 w-28 text-right">
                Total Mtrs
                <span className="block text-[9px] font-normal text-orange-600 normal-case">
                  Round Up (+0.25m)
                </span>
              </th>
              <th className="py-2.5 px-2.5 w-28 text-right">
                Rate / Mtr
                <span className="block text-[9px] font-normal text-slate-400 normal-case">
                  (₹ / Mtr)
                </span>
              </th>
              <th className="py-2.5 px-2.5 w-28 text-right">
                Fabric Amt
                <span className="block text-[9px] font-normal text-slate-400 normal-case">
                  (Mtrs &times; Rate)
                </span>
              </th>
              <th className="py-2.5 px-2.5 w-16 text-center">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r, idx) => {
              const disabled = !!r.isLocked;
              const roomLabel = r.areaName?.trim() || `Room ${idx + 1}`;

              return (
                <React.Fragment key={r.id}>
                  <tr
                    className={`hover:bg-[#fdfaf5] transition-colors ${
                      disabled ? 'bg-slate-50/40' : ''
                    }`}
                  >
                  <td className="py-2.5 px-2.5 text-center font-bold text-slate-500">
                    {idx + 1}
                  </td>

                  {/* Area / Room */}
                  <td className="py-2.5 px-2.5">
                    <input
                      type="text"
                      disabled={disabled}
                      value={r.areaName}
                      onChange={(e) => onUpdateRow(r.id, { areaName: e.target.value })}
                      placeholder="e.g. Hall, Bedroom"
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white disabled:bg-transparent disabled:border-transparent font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
                    />
                  </td>

                  {/* Cloth / File & Sr No. */}
                  <td className="py-2.5 px-2.5">
                    <input
                      type="text"
                      disabled={disabled}
                      value={r.clothInfo || ''}
                      onChange={(e) => onUpdateRow(r.id, { clothInfo: e.target.value })}
                      placeholder="File # / Sr. No. / Cloth"
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white disabled:bg-transparent disabled:border-transparent font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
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
                      {r.heightInches.toFixed(1)}&quot; (+{activeMargin}&quot; margin)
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
                      {r.widthInches.toFixed(1)}&quot; (Track: {r.roundedTrackFt} ft)
                    </p>
                  </td>

                  {/* Panna (Auto from Width OR Manual Entry) */}
                  <td className="py-2.5 px-2.5 text-center">
                    {isAutoPanna ? (
                      <div className="px-2 py-1 rounded-lg bg-orange-50/80 border border-orange-200 text-center">
                        <div className="text-xs font-extrabold text-orange-600">
                          {r.numberOfPana} Panna
                        </div>
                        <div className="text-[10px] font-semibold text-slate-500">
                          {formatPannaSplit(r.numberOfPana)}
                        </div>
                      </div>
                    ) : (
                      <input
                        type="number"
                        min={0}
                        step="0.5"
                        disabled={disabled}
                        value={r.panna}
                        onChange={(e) => {
                          const nextPanna =
                            e.target.value === ''
                              ? ''
                              : Math.max(0, Number(e.target.value) || 0);
                          onUpdateRow(r.id, {
                            panna: nextPanna,
                            isManualPana: true,
                            manualPana: nextPanna,
                          });
                        }}
                        className="w-20 mx-auto block px-2 py-1.5 rounded-lg border border-orange-200 bg-orange-50/60 focus:bg-white text-center text-xs font-extrabold text-orange-600 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500 disabled:opacity-70"
                      />
                    )}
                  </td>

                  {/* Aster (Lining) Checkbox */}
                  <td className="py-2.5 px-2.5 text-center">
                    <label className="inline-flex flex-col items-center gap-0.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        disabled={disabled}
                        checked={!!r.asterEnabled}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          const fallbackProd = asterCatalog[0];
                          onUpdateRow(r.id, {
                            asterEnabled: checked,
                            asterProduct: r.asterProduct || fallbackProd?.name || 'Aster - Pure Cotton Lining',
                            asterRatePerMeter:
                              r.asterRatePerMeter !== undefined && r.asterRatePerMeter !== ''
                                ? r.asterRatePerMeter
                                : settings.defaultAsterRatePerMeter ?? fallbackProd?.rate ?? 110,
                          });
                        }}
                        className="w-4 h-4 accent-purple-600 rounded cursor-pointer disabled:opacity-60"
                      />
                      <span
                        className={`text-[10px] font-bold ${
                          r.asterEnabled ? 'text-purple-700' : 'text-slate-400'
                        }`}
                      >
                        {r.asterEnabled ? 'Yes' : 'No'}
                      </span>
                    </label>
                  </td>

                  {/* Total Mtrs */}
                  <td className="py-2.5 px-2.5 text-right">
                    <div
                      title={`Exact raw: ${r.rawTotalMeters.toFixed(2)} Mtr (rounded up to 0.25m step)`}
                      className="text-xs font-extrabold text-slate-900 whitespace-nowrap"
                    >
                      {r.totalMeters.toFixed(2)} Mtr
                    </div>
                    <div className="text-[10px] font-medium text-slate-400">
                      {r.rawTotalMeters > 0
                        ? `Exact: ${r.rawTotalMeters.toFixed(2)}m`
                        : '—'}
                    </div>
                  </td>

                  {/* Room-Wise Rate / Mtr */}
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
                        value={r.ratePerMeter}
                        onChange={(e) =>
                          onUpdateRow(r.id, {
                            ratePerMeter:
                              e.target.value === '' ? '' : Math.max(0, Number(e.target.value)),
                          })
                        }
                        className="w-full pl-5 pr-2 py-1.5 rounded-lg border border-slate-200 bg-white disabled:bg-transparent text-right text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
                      />
                    </div>
                  </td>

                  {/* Row Fabric Amount */}
                  <td className="py-2.5 px-2.5 text-right">
                    <div className="text-xs font-extrabold text-emerald-700 whitespace-nowrap">
                      {fmtINR(r.fabricAmount)}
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
                        title="Delete Row"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
                {r.asterEnabled && (
                  <tr className="bg-purple-50/60 border-b border-purple-200/80">
                    <td className="py-2 px-2.5 text-center text-xs font-extrabold text-purple-600">
                      &#8627;
                    </td>
                    <td className="py-2 px-2.5">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-100 text-purple-900 text-[11px] font-bold">
                        Aster (Lining) &bull; {roomLabel}
                      </span>
                    </td>
                    <td className="py-2 px-2.5">
                      <div className="flex items-center gap-1.5">
                        <AsterProductInput
                          value={r.asterProduct || ''}
                          disabled={disabled}
                          catalog={asterCatalog}
                          onChangeProduct={(name, rate) =>
                            onUpdateRow(r.id, {
                              asterProduct: name,
                              ...(rate !== undefined ? { asterRatePerMeter: rate } : {}),
                            })
                          }
                        />
                        <input
                          type="text"
                          disabled={disabled}
                          value={r.asterSrNo || ''}
                          placeholder="Sr. No."
                          onChange={(e) => onUpdateRow(r.id, { asterSrNo: e.target.value })}
                          className="w-16 shrink-0 px-2 py-1 rounded-lg border border-purple-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-purple-400/30 disabled:bg-transparent disabled:border-transparent"
                        />
                      </div>
                    </td>
                    <td colSpan={4} className="py-2 px-2.5 text-[11px] text-purple-800 font-medium">
                      Auto-matched to <strong>{roomLabel}</strong> curtain length (
                      {r.totalMeters.toFixed(2)} Mtrs)
                    </td>
                    <td className="py-2 px-2.5 text-right">
                      <div className="text-xs font-extrabold text-purple-900 whitespace-nowrap">
                        {r.asterMeters.toFixed(2)} Mtr
                      </div>
                    </td>
                    <td className="py-2 px-2.5 text-right">
                      <div className="relative inline-block w-24">
                        <span className="absolute left-2 top-1 text-[11px] font-bold text-purple-400">
                          ₹
                        </span>
                        <input
                          type="number"
                          min={0}
                          step="5"
                          disabled={disabled}
                          value={r.asterRatePerMeter}
                          onChange={(e) =>
                            onUpdateRow(r.id, {
                              asterRatePerMeter:
                                e.target.value === '' ? '' : Math.max(0, Number(e.target.value)),
                            })
                          }
                          className="w-full pl-5 pr-2 py-1 rounded-lg border border-purple-300 bg-white text-right text-xs font-bold text-purple-950 focus:outline-none focus:ring-2 focus:ring-purple-500/30 disabled:bg-transparent"
                        />
                      </div>
                    </td>
                    <td className="py-2 px-2.5 text-right">
                      <div className="text-xs font-extrabold text-purple-900 whitespace-nowrap">
                        {fmtINR(r.asterAmount)}
                      </div>
                    </td>
                    <td className="py-2 px-2.5 text-center">
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => onUpdateRow(r.id, { asterEnabled: false })}
                        title="Remove Aster"
                        className="p-1 rounded-lg text-purple-500 hover:text-rose-600 hover:bg-rose-50 transition text-sm font-bold leading-none disabled:opacity-40"
                      >
                        &times;
                      </button>
                    </td>
                  </tr>
                )}
              </React.Fragment>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={11} className="px-4 py-6 text-center text-slate-400 text-xs">
                  No curtain rows added yet. Click &ldquo;+ Add Row&rdquo; to begin.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Table Totals Footer Row */}
      <div className="bg-slate-50/80 border-t border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 sm:gap-5">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              All Total Panna:
            </span>
            <span className="px-2.5 py-0.5 rounded-md bg-orange-50 border border-orange-200 text-xs font-extrabold text-orange-600">
              {summary.totalPanna} Panna
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              All Total Fabric:
            </span>
            <span className="px-2.5 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-xs font-extrabold text-indigo-700">
              {summary.totalMeters.toFixed(2)} Mtrs
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Aster Lining:
            </span>
            <span className="px-2.5 py-0.5 rounded-md bg-purple-50 border border-purple-200 text-xs font-extrabold text-purple-800">
              {summary.totalAsterMeters.toFixed(2)} Mtrs
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Cloth + Aster Amt:
            </span>
            <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-xs font-extrabold text-emerald-700">
              {fmtINR(summary.fabricCost + summary.asterCost)}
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
                <span className="text-[11px] text-slate-500 block">Panna Calculation</span>
                <span className="text-xs font-bold text-slate-900">
                  {isAutoPanna ? 'Automatic (Width)' : 'Manual Entry'}
                </span>
                <span className="text-[10px] text-orange-600 block mt-0.5">
                  {isAutoPanna
                    ? '18" → 1P, 60" → 3P, 120" → 6P'
                    : 'Editable count per room'}
                </span>
              </div>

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
                <span className="text-[11px] text-slate-500 block">Default Fabric / Aster</span>
                <span className="text-xs font-bold text-slate-900">
                  ₹{settings.defaultRatePerMeter} / ₹{settings.defaultAsterRatePerMeter ?? 110} / Mtr
                </span>
                <span className="text-[10px] text-purple-700 block mt-0.5">
                  Aster matches room mtrs
                </span>
              </div>

              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
                <span className="text-[11px] text-slate-500 block">Stitching, Track &amp; Install</span>
                <span className="text-xs font-bold text-slate-900">
                  ₹{settings.defaultStitchingPerPart}/P &bull; ₹{summary.trackRatePerFt}/Ft &bull; ₹{summary.installationRatePerWindow}/Win
                </span>
                <span className="text-[10px] text-slate-500 block mt-0.5">
                  {settings.autoTrackFt
                    ? `Track: Min ${settings.minTrackFt}ft + Round Up`
                    : 'Track: Manual Ft'}
                  {' • '}
                  {settings.autoInstallWindows ? 'Auto Windows' : 'Manual Windows'}
                </span>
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
              {/* 1. Total Fabric Cost (Room-Wise Sum) */}
              <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-800">
                    1. Total Fabric Cost (Room-Wise Sum)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Total <strong className="text-slate-700">{summary.totalMeters.toFixed(2)}</strong> Mtrs across all rooms
                  </div>
                </div>
                <div className="font-bold text-slate-900">{fmtINR(summary.fabricCost)}</div>
              </div>

              {/* 2. Aster / Lining Cloth Cost (Ticked Windows) */}
              <div className="px-4 py-2.5 flex items-center justify-between gap-2 bg-purple-50/40">
                <div>
                  <div className="font-semibold text-purple-950">
                    2. Aster / Lining Cloth Cost (Ticked Windows)
                  </div>
                  <div className="text-[11px] text-purple-700">
                    Matched Aster: <strong className="text-purple-900">{summary.totalAsterMeters.toFixed(2)}</strong> Mtrs (Room-Wise Rate)
                  </div>
                </div>
                <div className="font-bold text-purple-900">{fmtINR(summary.asterCost)}</div>
              </div>

              {/* 3. Stitching Cost */}
              <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-800">
                    3. Stitching Cost (Panna-Wise)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    <strong className="text-slate-700">{summary.totalPanna}</strong> Panna &times; ₹
                    {settings.defaultStitchingPerPart}/Panna
                  </div>
                </div>
                <div className="font-bold text-slate-900">{fmtINR(summary.stitchingCost)}</div>
              </div>

              {/* 4. Track / Channel */}
              <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-slate-50/50">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-800">4. Track / Channel</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        settings.autoTrackFt
                          ? 'bg-orange-100 text-orange-800'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {settings.autoTrackFt
                        ? `Auto (Width/12, Min ${settings.minTrackFt}ft, +Round)`
                        : 'Manual Ft'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        step="1"
                        value={settings.autoTrackFt ? summary.autoTrackFt : extras.trackFeet}
                        onChange={(e) => {
                          const nextFt =
                            e.target.value === '' ? '' : Math.max(0, Number(e.target.value));
                          if (settings.autoTrackFt) {
                            onUpdateSettings({ ...settings, autoTrackFt: false });
                          }
                          onUpdateExtras({ trackFeet: nextFt });
                        }}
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
                  <div className="text-[11px] text-slate-500">
                    {settings.autoTrackFt
                      ? summary.autoTrackParts.length > 0
                        ? `Row-wise track: ${summary.autoTrackParts.map((p) => `${p}ft`).join(' + ')} = ${summary.autoTrackFt} ft`
                        : 'Enter row width to auto-count track ft'
                      : 'Manual track feet entered (enable Auto in Settings)'}
                  </div>
                </div>
                <div className="font-bold text-slate-900">{fmtINR(summary.trackCost)}</div>
              </div>

              {/* 4. Installation Charge (Per Window) */}
              <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-slate-50/30">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-800">
                      5. Installation Charge (Per Window)
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        settings.autoInstallWindows
                          ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {settings.autoInstallWindows ? 'Auto (Row Count)' : 'Manual Windows'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        step="1"
                        value={
                          settings.autoInstallWindows
                            ? summary.autoInstallWindowsCount
                            : extras.installationWindows
                        }
                        onChange={(e) => {
                          const nextWin =
                            e.target.value === '' ? '' : Math.max(0, Number(e.target.value));
                          if (settings.autoInstallWindows) {
                            onUpdateSettings({ ...settings, autoInstallWindows: false });
                          }
                          onUpdateExtras({ installationWindows: nextWin });
                        }}
                        className="w-16 px-2 py-1 rounded-md border border-slate-300 bg-white font-bold text-slate-900 text-center focus:outline-none focus:border-orange-500"
                      />
                      <span className="text-slate-600 font-medium">win</span>
                    </div>
                    <span className="text-slate-400">&times;</span>
                    <div className="flex items-center gap-1">
                      <span className="text-slate-500">₹</span>
                      <input
                        type="number"
                        min={0}
                        value={extras.installationRatePerWindow}
                        onChange={(e) => {
                          const nextRate =
                            e.target.value === '' ? '' : Math.max(0, Number(e.target.value));
                          onUpdateExtras({ installationRatePerWindow: nextRate });
                          onUpdateSettings({
                            ...settings,
                            defaultInstallationCharge: Number(nextRate || 0),
                          });
                        }}
                        className="w-20 px-2 py-1 rounded-md border border-slate-300 bg-white font-bold text-slate-900 text-center focus:outline-none focus:border-orange-500"
                      />
                      <span className="text-slate-600 font-medium">/window</span>
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {settings.autoInstallWindows
                      ? `Auto-counted from ${summary.autoInstallWindowsCount} active row(s) — edit count if layers share a window`
                      : 'Manual window count entered (enable Auto in Settings)'}
                  </div>
                </div>
                <div className="font-bold text-slate-900">{fmtINR(summary.installationCharge)}</div>
              </div>

              {/* 6. Extra Work */}
              <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-slate-800">6. Extra Work</div>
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

              {/* 7. Transport Charge */}
              <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-slate-800">7. Transport Charge</div>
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
                      : 'Main Cloth + Aster + Stitching + Track + Installation + Extras'}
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
                  Configure backend margin, panna mode &amp; section rates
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
              {/* Panna Calculation Mode Selector */}
              <div className="p-4 rounded-xl bg-orange-50/70 border border-orange-200 space-y-2.5">
                <div>
                  <label className="text-xs font-bold text-slate-900 block">
                    Panna Calculation Mode
                  </label>
                  <p className="text-[11px] text-slate-600">
                    Choose whether Panna counts automatically from Width or is entered manually per room
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-1.5 bg-white p-1 rounded-lg border border-orange-200">
                  <button
                    type="button"
                    onClick={() => handlePannaModeChange('auto')}
                    className={`py-1.5 px-2.5 rounded-md text-xs font-bold transition ${
                      isAutoPanna
                        ? 'bg-orange-600 text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Automatic (Width)
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePannaModeChange('manual')}
                    className={`py-1.5 px-2.5 rounded-md text-xs font-bold transition ${
                      !isAutoPanna
                        ? 'bg-orange-600 text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Manual Entry
                  </button>
                </div>

                <div
                  className={`text-[11px] text-slate-700 bg-white/90 rounded-lg p-2.5 border border-orange-200/70 space-y-0.5 transition-opacity ${
                    isAutoPanna ? '' : 'opacity-50'
                  }`}
                >
                  <div className="font-bold text-orange-900">
                    Width &rarr; Panna Slab Rules (in Inches):
                  </div>
                  <div>&bull; Up to 24&quot; (e.g. 18&quot;): <strong>1 Panna</strong></div>
                  <div>&bull; 24&quot;+ to 42&quot; (e.g. 36&quot;): <strong>2 Panna</strong> (1.5 &rarr; 2)</div>
                  <div>&bull; 42&quot;+ to 60&quot;: <strong>3 Panna</strong> (1.5 + 1.5)</div>
                  <div>&bull; 60&quot;+ to 80&quot;: <strong>4 Panna</strong> (2 + 2)</div>
                  <div>&bull; 80&quot;+ to 100&quot;: <strong>5 Panna</strong> (2.5 + 2.5)</div>
                  <div>&bull; 100&quot;+ to 120&quot;: <strong>6 Panna</strong> (3 + 3) &bull; +1P per 20&quot; above</div>
                </div>
              </div>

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

              {/* Default Fabric Rate, Aster Rate & Stitching Rate */}
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Default Fabric Rate
                  </label>
                  <div className="relative">
                    <span className="absolute left-2.5 top-2 text-xs font-bold text-slate-400">₹</span>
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
                      className="w-full pl-6 pr-9 py-2 rounded-lg bg-slate-50 border border-slate-300 text-xs font-bold text-slate-900 focus:bg-white focus:outline-none focus:border-orange-500"
                    />
                    <span className="absolute right-2 top-2 text-[10px] font-medium text-slate-400">
                      /Mtr
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-purple-700 mb-1">
                    Default Aster Rate
                  </label>
                  <div className="relative">
                    <span className="absolute left-2.5 top-2 text-xs font-bold text-purple-400">₹</span>
                    <input
                      type="number"
                      min={0}
                      value={settings.defaultAsterRatePerMeter ?? 110}
                      onChange={(e) =>
                        onUpdateSettings({
                          ...settings,
                          defaultAsterRatePerMeter: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full pl-6 pr-9 py-2 rounded-lg bg-purple-50/50 border border-purple-300 text-xs font-bold text-purple-950 focus:bg-white focus:outline-none focus:border-purple-500"
                    />
                    <span className="absolute right-2 top-2 text-[10px] font-medium text-purple-400">
                      /Mtr
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Stitching Rate
                  </label>
                  <div className="relative">
                    <span className="absolute left-2.5 top-2 text-xs font-bold text-slate-400">₹</span>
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
                      className="w-full pl-6 pr-11 py-2 rounded-lg bg-slate-50 border border-slate-300 text-xs font-bold text-slate-900 focus:bg-white focus:outline-none focus:border-orange-500"
                    />
                    <span className="absolute right-1.5 top-2 text-[10px] font-medium text-slate-400">
                      /Panna
                    </span>
                  </div>
                </div>
              </div>

              {/* Aster / Lining Product Catalog */}
              <div className="p-3.5 rounded-xl bg-purple-50/60 border border-purple-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-purple-950">
                    Aster / Lining Product Catalog (₹ / Mtr)
                  </span>
                  <span className="text-[10px] font-semibold text-purple-700">
                    Searchable in Aster rows
                  </span>
                </div>

                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {asterCatalog.map((item, idx) => (
                    <div key={item.id || idx} className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={item.name}
                        onChange={(e) =>
                          handleUpdateAsterCatalogItem(idx, { name: e.target.value })
                        }
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-purple-200 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:border-purple-500"
                      />
                      <div className="relative w-20 shrink-0">
                        <span className="absolute left-2 top-1.5 text-[11px] font-bold text-purple-400">
                          ₹
                        </span>
                        <input
                          type="number"
                          min={0}
                          step={5}
                          value={item.rate}
                          onChange={(e) =>
                            handleUpdateAsterCatalogItem(idx, {
                              rate: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-full pl-5 pr-2 py-1.5 rounded-lg border border-purple-200 bg-white text-right text-xs font-bold text-purple-950 focus:outline-none focus:border-purple-500"
                        />
                      </div>
                      {asterCatalog.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteAsterCatalogItem(idx)}
                          title="Remove Aster Item"
                          className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <div className="flex items-center gap-1.5 pt-1 border-t border-purple-200/70">
                  <input
                    type="text"
                    value={newAsterName}
                    onChange={(e) => setNewAsterName(e.target.value)}
                    placeholder="e.g. Aster - Thermal Blackout"
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-purple-200 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:border-purple-500"
                  />
                  <input
                    type="number"
                    min={0}
                    step={5}
                    value={newAsterRate}
                    onChange={(e) => setNewAsterRate(e.target.value)}
                    className="w-20 px-2 py-1.5 rounded-lg border border-purple-200 bg-white text-right text-xs font-bold text-purple-950 focus:outline-none focus:border-purple-500"
                  />
                  <button
                    type="button"
                    onClick={handleAddAsterCatalogItem}
                    className="px-2.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shrink-0"
                  >
                    + Add
                  </button>
                </div>
              </div>

              {/* Auto-Count Track Ft from Width */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <label
                      htmlFor="toggleAutoTrack"
                      className="text-xs font-bold text-slate-900 cursor-pointer"
                    >
                      Auto-Count Track Ft from Width
                    </label>
                    <p className="text-[11px] text-slate-500">
                      Width &divide; 12&quot;, Min {settings.minTrackFt} ft per row, rounded UP (+)
                    </p>
                  </div>
                  <input
                    id="toggleAutoTrack"
                    type="checkbox"
                    checked={settings.autoTrackFt}
                    onChange={(e) =>
                      onUpdateSettings({
                        ...settings,
                        autoTrackFt: e.target.checked,
                      })
                    }
                    className="w-4 h-4 accent-orange-600 rounded cursor-pointer"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Track Rate (₹ / Ft)
                    </label>
                    <div className="relative">
                      <span className="absolute left-2.5 top-2 text-xs font-bold text-slate-400">
                        ₹
                      </span>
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
                        className="w-full pl-6 pr-9 py-2 rounded-lg bg-white border border-slate-300 text-xs font-bold text-slate-900 focus:outline-none focus:border-orange-500"
                      />
                      <span className="absolute right-2.5 top-2 text-[11px] font-medium text-slate-400">
                        /Ft
                      </span>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Min Track / Row (Ft)
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        min={1}
                        step="0.5"
                        disabled={!settings.autoTrackFt}
                        value={settings.minTrackFt}
                        onChange={(e) =>
                          onUpdateSettings({
                            ...settings,
                            minTrackFt: Math.max(1, Number(e.target.value) || 4),
                          })
                        }
                        className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs font-bold text-slate-900 focus:outline-none focus:border-orange-500 disabled:bg-slate-100"
                      />
                      <span className="absolute right-2.5 top-2 text-[11px] font-medium text-slate-400">
                        ft
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Installation Charge (Per Window) */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <label
                      htmlFor="toggleAutoInstallWindows"
                      className="text-xs font-bold text-slate-900 cursor-pointer"
                    >
                      Auto-Count Windows from Rows
                    </label>
                    <p className="text-[11px] text-slate-500">
                      Calculates installation charge per window automatically from curtain rows
                    </p>
                  </div>
                  <input
                    id="toggleAutoInstallWindows"
                    type="checkbox"
                    checked={settings.autoInstallWindows}
                    onChange={(e) =>
                      onUpdateSettings({
                        ...settings,
                        autoInstallWindows: e.target.checked,
                      })
                    }
                    className="w-4 h-4 accent-orange-600 rounded cursor-pointer"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Installation Rate (₹ / Window)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-2 text-xs font-bold text-slate-400">₹</span>
                    <input
                      type="number"
                      min={0}
                      value={settings.defaultInstallationCharge}
                      onChange={(e) => {
                        const nextRate = Math.max(0, Number(e.target.value) || 0);
                        onUpdateSettings({
                          ...settings,
                          defaultInstallationCharge: nextRate,
                        });
                        onUpdateExtras({ installationRatePerWindow: nextRate });
                      }}
                      className="w-full pl-7 pr-16 py-2 rounded-lg bg-white border border-slate-300 text-xs font-bold text-slate-900 focus:outline-none focus:border-orange-500"
                    />
                    <span className="absolute right-3 top-2 text-[11px] font-medium text-slate-400">
                      / Window
                    </span>
                  </div>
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
