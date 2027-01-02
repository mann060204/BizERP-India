'use client';

import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Filter, RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';

export interface AdvancedInventoryFilterState {
  allSearch: string;
  itemName: string;
  category: string;
  batchNo: string;
  colour: string;
  design: string;
  shadeNo: string;
  supplierName: string;
  widthPanno: string;
  reason: string;
  minMtrs: string;
  maxMtrs: string;
  minPrice: string;
  maxPrice: string;
  karigar: string;
  dateFrom: string;
  dateTo: string;
  wastageType: string;
}

export const DEFAULT_ADVANCED_INVENTORY_FILTERS: AdvancedInventoryFilterState = {
  allSearch: '',
  itemName: '',
  category: 'All',
  batchNo: '',
  colour: 'All',
  design: '',
  shadeNo: '',
  supplierName: 'All',
  widthPanno: 'All',
  reason: 'All',
  minMtrs: '',
  maxMtrs: '',
  minPrice: '',
  maxPrice: '',
  karigar: 'All',
  dateFrom: '',
  dateTo: '',
  wastageType: 'All',
};

export interface AdvancedInventoryFilterOptions {
  categories: string[];
  colours: string[];
  suppliers: string[];
  widths: string[];
  reasons: string[];
  karigars: string[];
}

interface AdvancedInventorySearchProps {
  filters: AdvancedInventoryFilterState;
  setFilters: React.Dispatch<React.SetStateAction<AdvancedInventoryFilterState>>;
  options: AdvancedInventoryFilterOptions;
  totalCount: number;
  filteredCount: number;
  showDateAndTypeFilters?: boolean;
  defaultExpanded?: boolean;
  embedded?: boolean;
  typeOptions?: { value: string; label: string }[];
}

export default function AdvancedInventorySearch({
  filters,
  setFilters,
  options,
  totalCount,
  filteredCount,
  showDateAndTypeFilters = true,
  defaultExpanded = true,
  embedded = false,
  typeOptions,
}: AdvancedInventorySearchProps) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.itemName.trim()) count++;
    if (filters.category !== 'All') count++;
    if (filters.batchNo.trim()) count++;
    if (filters.colour !== 'All') count++;
    if (filters.design.trim()) count++;
    if (filters.shadeNo.trim()) count++;
    if (filters.supplierName !== 'All') count++;
    if (filters.widthPanno !== 'All') count++;
    if (filters.reason !== 'All') count++;
    if (filters.minMtrs !== '' || filters.maxMtrs !== '') count++;
    if (filters.minPrice !== '' || filters.maxPrice !== '') count++;
    if (filters.karigar !== 'All') count++;
    if (filters.dateFrom || filters.dateTo) count++;
    if (filters.wastageType !== 'All') count++;
    return count;
  }, [filters]);

  const handleChange = (key: keyof AdvancedInventoryFilterState, value: string) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  const handleReset = () => {
    setFilters(DEFAULT_ADVANCED_INVENTORY_FILTERS);
  };

  const hasAnyFilter = activeFilterCount > 0 || filters.allSearch.trim() !== '';

  return (
    <div
      className={
        embedded
          ? 'transition-all print:hidden'
          : 'bg-white rounded-xl border border-slate-200/80 shadow-sm p-4 transition-all print:hidden'
      }
    >
      {/* Top Row: Always-Visible Full-Width Universal Search + Controls */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={filters.allSearch}
            onChange={(e) => handleChange('allSearch', e.target.value)}
            placeholder="All Search: Fabric name, batch/lot, category, colour, design, shade, supplier, panno, reason, karigar, price..."
            className="w-full pl-10 pr-9 py-2.5 text-sm bg-slate-50/70 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors placeholder:text-slate-400"
          />
          {filters.allSearch && (
            <button
              type="button"
              onClick={() => handleChange('allSearch', '')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 rounded-full"
              title="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold rounded-lg border transition-colors ${
              isExpanded || activeFilterCount > 0
                ? 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100/70'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Advanced Filters</span>
            {activeFilterCount > 0 && (
              <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 text-[11px] font-bold bg-indigo-600 text-white rounded-full">
                {activeFilterCount}
              </span>
            )}
            {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={handleReset}
            disabled={!hasAnyFilter}
            className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold rounded-lg border transition-colors ${
              hasAnyFilter
                ? 'bg-white text-rose-600 border-rose-200 hover:bg-rose-50'
                : 'bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed'
            }`}
            title="Reset all filters"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset All</span>
          </button>
        </div>
      </div>

      {/* Collapsible 12-Field Advanced Filter Grid */}
      {isExpanded && (
        <div className="mt-4 pt-4 border-t border-slate-100 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6 gap-3">
            {/* 1. Product / Item Name */}
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                1. Product / Item Name
              </label>
              <input
                type="text"
                value={filters.itemName}
                onChange={(e) => handleChange('itemName', e.target.value)}
                placeholder="e.g. Amejiya, Velvet..."
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>

            {/* 2. Category */}
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                2. Category
              </label>
              <select
                value={filters.category}
                onChange={(e) => handleChange('category', e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              >
                <option value="All">All Categories</option>
                {options.categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            {/* 3. Batch / Lot No */}
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                3. Batch / Lot No
              </label>
              <input
                type="text"
                value={filters.batchNo}
                onChange={(e) => handleChange('batchNo', e.target.value)}
                placeholder="e.g. SR NO -3709"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>

            {/* 4. Colour */}
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                4. Colour
              </label>
              <select
                value={filters.colour}
                onChange={(e) => handleChange('colour', e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              >
                <option value="All">All Colours</option>
                {options.colours.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            {/* 5. Design (Name / No) */}
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                5. Design (Name / No)
              </label>
              <input
                type="text"
                value={filters.design}
                onChange={(e) => handleChange('design', e.target.value)}
                placeholder="e.g. Natural Weave"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>

            {/* 6. Shade No */}
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                6. Shade No
              </label>
              <input
                type="text"
                value={filters.shadeNo}
                onChange={(e) => handleChange('shadeNo', e.target.value)}
                placeholder="e.g. SH-01, SH-37"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>

            {/* 7. Supplier Name */}
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                7. Supplier Name
              </label>
              <select
                value={filters.supplierName}
                onChange={(e) => handleChange('supplierName', e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              >
                <option value="All">All Suppliers</option>
                {options.suppliers.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            {/* 8. Width / Panno */}
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                8. Width / Panno
              </label>
              <select
                value={filters.widthPanno}
                onChange={(e) => handleChange('widthPanno', e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              >
                <option value="All">All Widths</option>
                {options.widths.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </div>

            {/* 9. Reason */}
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                9. Reason
              </label>
              <select
                value={filters.reason}
                onChange={(e) => handleChange('reason', e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              >
                <option value="All">All Reasons</option>
                {options.reasons.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            {/* 10. Meters Range */}
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                10. Meters (Min – Max)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={filters.minMtrs}
                  onChange={(e) => handleChange('minMtrs', e.target.value)}
                  placeholder="Min"
                  className="w-1/2 px-2 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
                <span className="text-slate-400 text-xs">–</span>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={filters.maxMtrs}
                  onChange={(e) => handleChange('maxMtrs', e.target.value)}
                  placeholder="Max"
                  className="w-1/2 px-2 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
            </div>

            {/* 11. Rate Range */}
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                11. Rate ₹ (Min – Max)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min="0"
                  value={filters.minPrice}
                  onChange={(e) => handleChange('minPrice', e.target.value)}
                  placeholder="Min ₹"
                  className="w-1/2 px-2 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
                <span className="text-slate-400 text-xs">–</span>
                <input
                  type="number"
                  min="0"
                  value={filters.maxPrice}
                  onChange={(e) => handleChange('maxPrice', e.target.value)}
                  placeholder="Max ₹"
                  className="w-1/2 px-2 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
            </div>

            {/* 12. Karigar / Staff */}
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                12. Karigar / Staff
              </label>
              <select
                value={filters.karigar}
                onChange={(e) => handleChange('karigar', e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              >
                <option value="All">All Staff</option>
                {options.karigars.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Optional Date Range & Wastage Type Strip */}
          {showDateAndTypeFilters && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  From Date
                </label>
                <input
                  type="date"
                  value={filters.dateFrom}
                  onChange={(e) => handleChange('dateFrom', e.target.value)}
                  className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  To Date
                </label>
                <input
                  type="date"
                  value={filters.dateTo}
                  onChange={(e) => handleChange('dateTo', e.target.value)}
                  className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Wastage Type / Status
                </label>
                <select
                  value={filters.wastageType}
                  onChange={(e) => handleChange('wastageType', e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                >
                  {(
                    typeOptions || [
                      { value: 'All', label: 'All Types' },
                      { value: 'Reusable Cut-Piece', label: 'Reusable Cut-Piece' },
                      { value: 'Dead Wastage', label: 'Dead Wastage' },
                    ]
                  ).map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <Filter className="w-3 h-3 text-indigo-500" />
              Showing <strong className="text-slate-800">{filteredCount}</strong> of{' '}
              <strong className="text-slate-800">{totalCount}</strong> records (Combined AND Logic)
            </span>
            {hasAnyFilter && (
              <span className="text-indigo-600 font-medium">
                Charts, KPIs &amp; Exports are live-synced to filtered results
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
