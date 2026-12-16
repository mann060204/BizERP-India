'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Package, Sparkles } from 'lucide-react';

export interface EstimationCatalogOption {
  id: string;
  name: string;
  rate?: number;
  badge?: string;
  raw?: any;
}

export function formatProductClothLabel(p: any): string {
  if (!p) return '';
  const baseName = String(p.printName || p.name || '').trim();
  const baseLower = baseName.toLowerCase();

  const filePart = String(p.catalogueName || '').trim();
  const designPart = String(p.designNo || '').trim();
  const shadePart = String(p.shadeCode || '').trim();

  const prefix = filePart && !baseLower.includes(filePart.toLowerCase()) ? filePart : '';
  const extras: string[] = [];
  if (designPart && !baseLower.includes(designPart.toLowerCase())) extras.push(designPart);
  if (shadePart && !baseLower.includes(shadePart.toLowerCase())) extras.push(shadePart);

  let label = prefix ? `${prefix} - ${baseName}` : baseName;
  if (extras.length > 0) {
    label = `${label} (${extras.join(' / ')})`;
  }
  return label;
}

export function formatProductSrTag(p: any): string {
  if (!p) return '';
  return String(p.designNo || p.shadeCode || p.sku || '').trim();
}

const ACCENT_CLASSES: Record<
  'orange' | 'purple' | 'teal' | 'sky' | 'indigo',
  {
    input: string;
    icon: string;
    border: string;
    header: string;
    activeRow: string;
    hoverRow: string;
    ratePill: string;
  }
> = {
  orange: {
    input: 'border-slate-200 text-slate-800 focus:ring-orange-500/30 focus:border-orange-500',
    icon: 'text-slate-400 hover:text-orange-600',
    border: 'border-orange-200',
    header: 'text-orange-700 border-orange-100',
    activeRow: 'bg-orange-50 text-orange-950 font-bold',
    hoverRow: 'hover:bg-orange-50/60',
    ratePill: 'bg-orange-100 text-orange-800',
  },
  purple: {
    input: 'border-purple-300 text-purple-950 font-bold focus:ring-purple-500/30 focus:border-purple-500',
    icon: 'text-purple-500 hover:text-purple-800',
    border: 'border-purple-200',
    header: 'text-purple-700 border-purple-100',
    activeRow: 'bg-purple-50 text-purple-950 font-bold',
    hoverRow: 'hover:bg-purple-50/60',
    ratePill: 'bg-purple-100 text-purple-800',
  },
  teal: {
    input: 'border-teal-200 bg-teal-50/40 text-teal-950 font-bold focus:ring-teal-500/30 focus:border-teal-500',
    icon: 'text-teal-600 hover:text-teal-900',
    border: 'border-teal-200',
    header: 'text-teal-700 border-teal-100',
    activeRow: 'bg-teal-50 text-teal-950 font-bold',
    hoverRow: 'hover:bg-teal-50/60',
    ratePill: 'bg-teal-100 text-teal-800',
  },
  sky: {
    input: 'border-sky-200 bg-sky-50/40 text-sky-950 font-bold focus:ring-sky-500/30 focus:border-sky-500',
    icon: 'text-sky-600 hover:text-sky-900',
    border: 'border-sky-200',
    header: 'text-sky-700 border-sky-100',
    activeRow: 'bg-sky-50 text-sky-950 font-bold',
    hoverRow: 'hover:bg-sky-50/60',
    ratePill: 'bg-sky-100 text-sky-800',
  },
  indigo: {
    input: 'border-slate-200 text-slate-800 focus:ring-indigo-500/30 focus:border-indigo-500',
    icon: 'text-slate-400 hover:text-indigo-600',
    border: 'border-indigo-200',
    header: 'text-indigo-700 border-indigo-100',
    activeRow: 'bg-indigo-50 text-indigo-950 font-bold',
    hoverRow: 'hover:bg-indigo-50/60',
    ratePill: 'bg-indigo-100 text-indigo-800',
  },
};

interface Props {
  value: string;
  disabled?: boolean;
  products?: any[];
  catalogItems?: EstimationCatalogOption[];
  catalogHeading?: string;
  productsHeading?: string;
  rateUnitLabel?: string;
  accent?: 'orange' | 'purple' | 'teal' | 'sky' | 'indigo';
  placeholder?: string;
  inputClassName?: string;
  onChangeText: (text: string) => void;
  onSelectCatalogItem?: (item: EstimationCatalogOption) => void;
  onSelectProduct: (product: any, formattedLabel: string) => void;
}

export default function EstimationProductInput({
  value,
  disabled,
  products = [],
  catalogItems = [],
  catalogHeading = 'Section Catalog',
  productsHeading = 'Product Listing',
  rateUnitLabel = '',
  accent = 'orange',
  placeholder = 'Search cloth, file # or product...',
  inputClassName = '',
  onChangeText,
  onSelectCatalogItem,
  onSelectProduct,
}: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const [isFiltering, setIsFiltering] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const theme = ACCENT_CLASSES[accent];

  const openMenu = () => {
    if (disabled || !wrapRef.current) return;
    const rect = wrapRef.current.getBoundingClientRect();
    const approxRows = Math.min(8, catalogItems.length + products.length);
    const estHeight = Math.min(280, Math.max(120, approxRows * 42 + 48));
    const openUp = rect.bottom + estHeight > window.innerHeight && rect.top > estHeight;
    const width = Math.min(360, Math.max(rect.width, 280));
    const clampedLeft = Math.min(rect.left, Math.max(8, window.innerWidth - width - 12));
    setMenuPos({
      top: openUp ? rect.top - estHeight - 4 : rect.bottom + 4,
      left: clampedLeft,
      width,
    });
    setIsFiltering(false);
    setIsOpen(true);
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent) => {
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
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleScroll);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleScroll);
    };
  }, [isOpen]);

  const query = value.trim().toLowerCase();

  const visibleCatalog = useMemo(() => {
    if (!isFiltering || !query) return catalogItems;
    return catalogItems.filter(
      (item) =>
        item.name.toLowerCase().includes(query) ||
        (item.badge && item.badge.toLowerCase().includes(query))
    );
  }, [catalogItems, isFiltering, query]);

  const visibleProducts = useMemo(() => {
    if (!Array.isArray(products) || products.length === 0) return [];
    if (!isFiltering || !query) return products.slice(0, 60);
    return products
      .filter((p) => {
        const fields = [
          p.name,
          p.printName,
          p.sku,
          p.catalogueName,
          p.designNo,
          p.shadeCode,
          p.brand,
          p.category,
          p.group,
          p.materialType,
          p.batchNo,
        ];
        return fields.some((f) => f && String(f).toLowerCase().includes(query));
      })
      .slice(0, 60);
  }, [products, isFiltering, query]);

  return (
    <div ref={wrapRef} className="relative w-full">
      <input
        type="text"
        disabled={disabled}
        value={value}
        placeholder={placeholder}
        onFocus={openMenu}
        onClick={openMenu}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setIsOpen(false);
        }}
        onChange={(e) => {
          const next = e.target.value;
          setIsFiltering(true);
          if (!isOpen) openMenu();
          onChangeText(next);
          if (onSelectCatalogItem) {
            const exact = catalogItems.find(
              (c) => c.name.toLowerCase() === next.trim().toLowerCase()
            );
            if (exact) onSelectCatalogItem(exact);
          }
        }}
        className={`w-full pl-2.5 pr-7 py-1.5 text-xs border rounded-lg bg-white disabled:bg-transparent disabled:border-transparent font-medium focus:outline-none focus:ring-2 ${theme.input} ${inputClassName}`}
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
          title="Select from list or search Product Listing"
          className={`absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 transition ${theme.icon}`}
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </button>
      )}

      {isOpen && menuPos && (
        <div
          style={{ top: menuPos.top, left: menuPos.left, width: menuPos.width }}
          className={`fixed z-[80] bg-white rounded-xl border ${theme.border} shadow-xl py-1 max-h-72 overflow-y-auto`}
        >
          {isFiltering && query && (
            <div className="px-2.5 py-1 border-b border-slate-100 flex items-center justify-between text-[10px] text-slate-500">
              <span>Filtering by &ldquo;{value.trim()}&rdquo;</span>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  setIsFiltering(false);
                }}
                className="font-bold text-indigo-600 hover:underline"
              >
                Show all
              </button>
            </div>
          )}

          {visibleCatalog.length > 0 && (
            <div>
              <div
                className={`px-2.5 py-1 border-b flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider bg-slate-50/80 ${theme.header}`}
              >
                <Sparkles className="w-3 h-3" />
                <span>
                  {catalogHeading} ({visibleCatalog.length})
                </span>
              </div>
              {visibleCatalog.map((item) => {
                const isSelected = item.name.toLowerCase() === query;
                return (
                  <button
                    key={item.id || item.name}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      if (onSelectCatalogItem) onSelectCatalogItem(item);
                      setIsOpen(false);
                    }}
                    className={`w-full px-2.5 py-1.5 text-left flex items-center justify-between gap-2 text-xs transition border-b border-slate-50 last:border-0 ${
                      isSelected ? theme.activeRow : `text-slate-800 ${theme.hoverRow} font-medium`
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate">{item.name}</div>
                      {item.badge && (
                        <div className="text-[10px] text-slate-400 font-medium truncate">
                          {item.badge}
                        </div>
                      )}
                    </div>
                    {item.rate !== undefined && (
                      <span
                        className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-bold ${theme.ratePill}`}
                      >
                        ₹{item.rate}
                        {rateUnitLabel}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          <div>
            <div
              className={`px-2.5 py-1 border-b flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider bg-slate-50/80 ${theme.header}`}
            >
              <Package className="w-3 h-3" />
              <span>
                {productsHeading} ({visibleProducts.length}
                {products.length > 60 && !isFiltering ? '+' : ''})
              </span>
            </div>

            {visibleProducts.length > 0 ? (
              visibleProducts.map((p) => {
                const formatted = formatProductClothLabel(p);
                const isSelected = formatted.toLowerCase() === query || String(p.name || '').toLowerCase() === query;
                const price = Number(p.sellingPrice || 0);
                const metaParts = [
                  p.catalogueName ? `File: ${p.catalogueName}` : '',
                  p.designNo ? `Design: ${p.designNo}` : '',
                  p.shadeCode ? `Shade: ${p.shadeCode}` : '',
                  p.sku ? `SKU: ${p.sku}` : '',
                  p.brand ? p.brand : '',
                  p.category ? p.category : '',
                ].filter(Boolean);

                return (
                  <button
                    key={p._id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onSelectProduct(p, formatted);
                      setIsOpen(false);
                    }}
                    className={`w-full px-2.5 py-1.5 text-left flex items-start justify-between gap-2 text-xs transition border-b border-slate-50 last:border-0 ${
                      isSelected ? theme.activeRow : `text-slate-800 ${theme.hoverRow}`
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">{p.name}</div>
                      <div className="text-[10px] text-slate-500 truncate">
                        {metaParts.length > 0 ? metaParts.join(' • ') : 'Inventory Product'}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <span className="inline-block px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold">
                        ₹{price}
                        {p.unit ? `/${p.unit}` : rateUnitLabel}
                      </span>
                      {Number(p.currentStock || 0) > 0 && (
                        <div className="text-[9px] text-slate-400 mt-0.5">
                          Stk: {p.currentStock} {p.unit || ''}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })
            ) : (
              <div className="px-2.5 py-2 text-[11px] text-slate-400">
                {products.length === 0
                  ? 'No products found in Product Listing yet — you can still type freely.'
                  : `No matching products for "${value.trim()}". Your typed text will be kept.`}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
