export const CUT_PIECE_CATEGORIES = [
  'Sofa / Curtain Cloth',
  'Roller / Zebra Blinds',
  'Curtain Track / Channel',
  'Rugs / Carpets / Grass',
  'Curtain Lace / Jhalar',
  'Foam Sheet',
  'Mosquito Net',
  'Cushion / Pillow & Covers',
] as const;

export type CutPieceCategory = (typeof CUT_PIECE_CATEGORIES)[number];

/**
 * Maps arbitrary ERP product category names (e.g. "CURTAIN MATIRIAL", "CURTAIN CLOTH",
 * "FABRICS", "BLINDS", "CHANNEL") onto one of the 8 Cut-Piece calculator categories so
 * the dimension/quantity fields always render reliably.
 */
export function normalizeCutPieceCategory(rawCategory?: string, unit?: string): CutPieceCategory {
  const c = String(rawCategory || '').trim();
  if ((CUT_PIECE_CATEGORIES as readonly string[]).includes(c)) {
    return c as CutPieceCategory;
  }
  const low = c.toLowerCase();
  const uLow = String(unit || '').toLowerCase();
  if (/blind|zebra|roller/.test(low)) return 'Roller / Zebra Blinds';
  if (/track|channel|rod/.test(low)) return 'Curtain Track / Channel';
  if (/rug|carpet|grass|runner/.test(low)) return 'Rugs / Carpets / Grass';
  if (/lace|jhalar|tassel|tape/.test(low)) return 'Curtain Lace / Jhalar';
  if (/foam/.test(low)) return 'Foam Sheet';
  if (/net|mesh|mosquito/.test(low)) return 'Mosquito Net';
  if (/cushion|pillow|bolster|filler/.test(low)) return 'Cushion / Pillow & Covers';
  if (uLow.includes('sq') || uLow.includes('ft2')) return 'Roller / Zebra Blinds';
  if (uLow.includes('r.ft') || uLow === 'feet' || uLow === 'ft') return 'Curtain Track / Channel';
  if (uLow === 'pcs' || uLow === 'pieces' || uLow === 'nos') return 'Cushion / Pillow & Covers';
  return 'Sofa / Curtain Cloth';
}

export interface ShadeDefinition {
  code: string;
  name: string;
  hex: string;
  group: 'neutral' | 'warm' | 'cool';
}

export type CutPieceConvertUnits = Record<string, boolean>;

export interface CutPieceUnitSettings {
  cloth: { in: boolean; ft: boolean; mtr: boolean; sqft: boolean; cm?: boolean };
  area: { ft: boolean; sqft: boolean; sqmtr: boolean };
  track: { in: boolean; mtr: boolean };
  cushion: { ft: boolean; cm: boolean };
}

export const DEFAULT_UNIT_SETTINGS: CutPieceUnitSettings = {
  cloth: { in: true, ft: true, mtr: true, sqft: true, cm: false },
  area: { ft: true, sqft: true, sqmtr: false },
  track: { in: true, mtr: true },
  cushion: { ft: true, cm: true },
};

export const DEFAULT_SHADE_CARD: ShadeDefinition[] = [
  // 1. Neutrals & Lights
  { code: 'SH-01', name: 'Velvet Charcoal', hex: '#374151', group: 'neutral' },
  { code: 'SH-02', name: 'Warm Ivory', hex: '#f5f0e1', group: 'neutral' },
  { code: 'SH-09', name: 'Sand Beige', hex: '#d6c6b2', group: 'neutral' },
  { code: 'SH-14', name: 'Slate Grey', hex: '#64748b', group: 'neutral' },
  { code: 'SH-15', name: 'Silver Mist', hex: '#cbd5e1', group: 'neutral' },
  { code: 'SH-19', name: 'Pure White', hex: '#ffffff', group: 'neutral' },
  { code: 'SH-20', name: 'Jet Black', hex: '#111827', group: 'neutral' },
  { code: 'SH-24', name: 'Warm Taupe', hex: '#a89f91', group: 'neutral' },
  { code: 'SH-29', name: 'Soft Cream', hex: '#fef9e7', group: 'neutral' },
  // 2. Warm & Earthy
  { code: 'SH-03', name: 'Mustard Gold', hex: '#d4af37', group: 'warm' },
  { code: 'SH-05', name: 'Terracotta Rust', hex: '#b85042', group: 'warm' },
  { code: 'SH-08', name: 'Blush Pink', hex: '#e8b4b8', group: 'warm' },
  { code: 'SH-10', name: 'Coffee Brown', hex: '#4a3525', group: 'warm' },
  { code: 'SH-12', name: 'Burnt Ochre', hex: '#ca8a04', group: 'warm' },
  { code: 'SH-13', name: 'Wine Maroon', hex: '#7f1d1d', group: 'warm' },
  { code: 'SH-21', name: 'Coral Peach', hex: '#fb923c', group: 'warm' },
  { code: 'SH-23', name: 'Copper Bronze', hex: '#9a5b32', group: 'warm' },
  { code: 'SH-28', name: 'Rust Red', hex: '#dc2626', group: 'warm' },
  // 3. Cool & Rich
  { code: 'SH-04', name: 'Deep Teal', hex: '#0d7377', group: 'cool' },
  { code: 'SH-06', name: 'Sage Green', hex: '#8fa998', group: 'cool' },
  { code: 'SH-07', name: 'Navy Blue', hex: '#1e3a5f', group: 'cool' },
  { code: 'SH-11', name: 'Emerald Velvet', hex: '#047857', group: 'cool' },
  { code: 'SH-16', name: 'Sky Blue', hex: '#7dd3fc', group: 'cool' },
  { code: 'SH-17', name: 'Lavender Dusk', hex: '#a78bfa', group: 'cool' },
  { code: 'SH-18', name: 'Olive Moss', hex: '#556b2f', group: 'cool' },
  { code: 'SH-22', name: 'Turquoise Blue', hex: '#06b6d4', group: 'cool' },
  { code: 'SH-25', name: 'Royal Purple', hex: '#6b21a8', group: 'cool' },
  { code: 'SH-26', name: 'Mint Pastel', hex: '#a7f3d0', group: 'cool' },
];

export function resolveShade(code: string | undefined, shadeCard: ShadeDefinition[]): ShadeDefinition {
  const clean = String(code || '').trim();
  if (!clean) return shadeCard[0] || DEFAULT_SHADE_CARD[0];
  return (
    shadeCard.find((s) => s.code.toLowerCase() === clean.toLowerCase()) || {
      code: clean,
      name: clean,
      hex: '#64748b',
      group: 'neutral',
    }
  );
}

export function getConvertUnitGroupKey(category?: string): keyof CutPieceUnitSettings {
  const cat = normalizeCutPieceCategory(category);
  if (cat === 'Sofa / Curtain Cloth' || cat === 'Curtain Lace / Jhalar') return 'cloth';
  if (
    cat === 'Roller / Zebra Blinds' ||
    cat === 'Foam Sheet' ||
    cat === 'Mosquito Net' ||
    cat === 'Rugs / Carpets / Grass'
  ) {
    return 'area';
  }
  if (cat === 'Curtain Track / Channel') return 'track';
  return 'cushion';
}

export function getConvertUnitOptionsForCategory(category?: string): { key: string; label: string }[] {
  const g = getConvertUnitGroupKey(category);
  if (g === 'cloth') {
    return [
      { key: 'in', label: 'Inches (")' },
      { key: 'ft', label: 'Feet (Ft)' },
      { key: 'mtr', label: 'Meters (Mtr)' },
      { key: 'sqft', label: 'Area (Sq.Ft)' },
    ];
  }
  if (g === 'area') {
    return [
      { key: 'ft', label: 'Feet (W × H Ft)' },
      { key: 'sqft', label: 'Area (Sq.Ft)' },
      { key: 'sqmtr', label: 'Area (Sq.Mtr)' },
    ];
  }
  if (g === 'track') {
    return [
      { key: 'in', label: 'Inches (")' },
      { key: 'mtr', label: 'Meters (Mtr)' },
    ];
  }
  return [
    { key: 'ft', label: 'Size in Feet (Ft)' },
    { key: 'cm', label: 'Size in Cm' },
  ];
}

export function getGroupConvertedChips(
  item: {
    category?: string;
    sizeDisplay?: string;
    dims?: { mtr?: number; wIn?: number; hIn?: number; origW?: number; origWUnit?: string; origWIn?: number; remWIn?: number; lenIn?: number; ft?: number; remW?: number; remWUnit?: string; remLen?: number; lengthUnit?: string };
    remainingLength?: number;
    initialLength?: number;
    qty?: number;
    unit?: string;
    convertUnits?: CutPieceConvertUnits;
  },
  unitSettings: CutPieceUnitSettings,
  overridePrefs?: CutPieceConvertUnits | null
): { text: string; cls: string }[] {
  const chips: { text: string; cls: string }[] = [];
  const cat = normalizeCutPieceCategory(item.category, item.unit);
  const d = item.dims || {};
  const baseQty = Number(item.qty ?? item.remainingLength ?? item.initialLength ?? 0);
  const custom = overridePrefs || item.convertUnits;

  if (
    cat === 'Sofa / Curtain Cloth' ||
    cat === 'Curtain Lace / Jhalar' ||
    (!d.wIn && !d.ft && String(item.unit || '').toLowerCase().startsWith('m'))
  ) {
    const p = { ...unitSettings.cloth, ...(custom || {}) } as Record<string, boolean | undefined>;
    const rollMatch = String(item.sizeDisplay || '').match(/\((\d+(?:\.\d+)?)\s*"?\s*Roll\)/i);
    const fallbackOrigWIn = d.origWIn
      ? Number(d.origWIn)
      : d.origW
      ? clothDimToInches(Number(d.origW), (d.origWUnit as ClothDimUnit) || 'Inch')
      : rollMatch
      ? parseFloat(rollMatch[1])
      : 0;
    const wIn = Number(
      d.wIn ||
        d.remWIn ||
        (d.remW ? clothDimToInches(Number(d.remW), (d.remWUnit as ClothDimUnit) || 'Inch') : 0) ||
        fallbackOrigWIn
    );
    const mtrFallback = Number(d.mtr || baseQty || 0);
    const hIn = Number(
      d.hIn ||
        d.lenIn ||
        (d.remLen ? clothDimToInches(Number(d.remLen), (d.lengthUnit as ClothDimUnit) || 'Mtr') : 0) ||
        (mtrFallback > 0 ? mtrFallback * 39.3700787 : 0)
    );
    if (wIn > 0 && hIn > 0) {
      if (p.in) {
        chips.push({
          text: `${formatInchShort(wIn)} × ${formatInchShort(hIn)}`,
          cls: 'bg-violet-50 text-violet-800 border-violet-200',
        });
      }
      if (p.ft) {
        chips.push({
          text: `${(wIn / 12).toFixed(2)} Ft × ${(hIn / 12).toFixed(2)} Ft`,
          cls: 'bg-indigo-50 text-indigo-800 border-indigo-200',
        });
      }
      if (p.mtr) {
        chips.push({
          text: `${(wIn / 39.3700787).toFixed(2)} Mtr × ${(hIn / 39.3700787).toFixed(2)} Mtr`,
          cls: 'bg-sky-50 text-sky-800 border-sky-200',
        });
      }
      if (p.sqft) {
        chips.push({
          text: `${((wIn * hIn) / 144).toFixed(2)} Sq.Ft`,
          cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
        });
      }
      if (p.cm) {
        chips.push({
          text: `${(wIn * 2.54).toFixed(0)} × ${(hIn * 2.54).toFixed(0)} cm`,
          cls: 'bg-slate-100 text-slate-700 border-slate-200',
        });
      }
    } else {
      const mtr = Number(d.mtr || baseQty || 0);
      if (mtr > 0) {
        if (p.ft)
          chips.push({ text: `${(mtr * 3.28084).toFixed(2)} Ft`, cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' });
        if (p.in)
          chips.push({ text: `${(mtr * 39.3701).toFixed(1)}"`, cls: 'bg-violet-50 text-violet-700 border-violet-200' });
        if (p.mtr)
          chips.push({ text: `${mtr.toFixed(2)} Mtr`, cls: 'bg-sky-50 text-sky-700 border-sky-200' });
        if (p.cm)
          chips.push({ text: `${(mtr * 100).toFixed(0)} cm`, cls: 'bg-slate-100 text-slate-700 border-slate-200' });
      }
    }
  } else if (
    cat === 'Roller / Zebra Blinds' ||
    cat === 'Foam Sheet' ||
    cat === 'Mosquito Net' ||
    cat === 'Rugs / Carpets / Grass'
  ) {
    const p = (custom || unitSettings.area) as Record<string, boolean | undefined>;
    const wIn = Number(d.wIn || 0);
    const hIn = Number(d.hIn || 0);
    const sqft = wIn && hIn ? (wIn * hIn) / 144 : baseQty;
    if (p.ft && wIn && hIn)
      chips.push({
        text: `${(wIn / 12).toFixed(2)} Ft × ${(hIn / 12).toFixed(2)} Ft`,
        cls: 'bg-sky-50 text-sky-700 border-sky-200',
      });
    if (p.sqft && sqft > 0)
      chips.push({ text: `${sqft.toFixed(2)} Sq.Ft`, cls: 'bg-cyan-50 text-cyan-800 border-cyan-200' });
    if (p.sqmtr && sqft > 0)
      chips.push({
        text: `${(sqft * 0.092903).toFixed(2)} Sq.Mtr`,
        cls: 'bg-slate-100 text-slate-700 border-slate-200',
      });
  } else if (cat === 'Curtain Track / Channel') {
    const p = (custom || unitSettings.track) as Record<string, boolean | undefined>;
    const ft = Number(d.ft || baseQty || 0);
    if (ft > 0) {
      if (p.in)
        chips.push({ text: `${(ft * 12).toFixed(1)}"`, cls: 'bg-amber-50 text-amber-800 border-amber-200' });
      if (p.mtr)
        chips.push({ text: `${(ft * 0.3048).toFixed(2)} Mtr`, cls: 'bg-orange-50 text-orange-800 border-orange-200' });
    }
  } else if (cat === 'Cushion / Pillow & Covers') {
    const p = (custom || unitSettings.cushion) as Record<string, boolean | undefined>;
    const wIn = Number(d.wIn || 16);
    const hIn = Number(d.hIn || 16);
    if (p.ft)
      chips.push({
        text: `${(wIn / 12).toFixed(2)}×${(hIn / 12).toFixed(2)} Ft`,
        cls: 'bg-pink-50 text-pink-700 border-pink-200',
      });
    if (p.cm)
      chips.push({
        text: `${(wIn * 2.54).toFixed(0)}×${(hIn * 2.54).toFixed(0)} cm`,
        cls: 'bg-rose-50 text-rose-700 border-rose-200',
      });
  }
  return chips;
}

export type ClothDimUnit = 'Inch' | 'Ft' | 'Cm' | 'Mtr';
export type ClothRateUnit = '/Mtr' | '/Ft' | '/Sq.Ft' | '/In' | '/Cm';

export const CLOTH_DIM_UNITS: ClothDimUnit[] = ['Inch', 'Ft', 'Cm', 'Mtr'];
export const CLOTH_RATE_UNITS: ClothRateUnit[] = ['/Mtr', '/Ft', '/Sq.Ft', '/In', '/Cm'];

export function clothDimToInches(value: number, unit: ClothDimUnit): number {
  const v = Number.isFinite(value) ? value : 0;
  if (unit === 'Inch') return v;
  if (unit === 'Ft') return v * 12;
  if (unit === 'Cm') return v / 2.54;
  return v / 0.0254; // Mtr -> Inch
}

export function clothDimToMeters(value: number, unit: ClothDimUnit): number {
  return clothDimToInches(value, unit) * 0.0254;
}

export function formatClothUnitNumber(value: number, unit: ClothDimUnit): string {
  const clean = Number.isFinite(value) ? value : 0;
  const numStr =
    Math.abs(clean - Math.round(clean)) < 0.01
      ? String(Math.round(clean))
      : String(Number(clean.toFixed(2)));
  if (unit === 'Inch') return `${numStr}"`;
  return `${numStr} ${unit}`;
}

export function formatInchShort(inches: number): string {
  const v = Number.isFinite(inches) ? inches : 0;
  const numStr =
    Math.abs(v - Math.round(v)) < 0.05
      ? String(Math.round(v))
      : Number(v.toFixed(1)).toString();
  return `${numStr}"`;
}

export interface CutPieceWidthHeightInfo {
  widthMain: string;
  widthSub: string;
  heightMain: string;
  heightSub: string;
  origRollTag: string;
}

/**
 * Extracts explicit Width and Height/Length labels for the Cut-Piece table columns
 * across all 8 Home Decor categories and legacy records.
 */
export function getCutPieceWidthHeightInfo(item: {
  category?: string;
  sizeDisplay?: string;
  dims?: any;
  remainingLength?: number;
  initialLength?: number;
  qty?: number;
  unit?: string;
}): CutPieceWidthHeightInfo {
  const cat = normalizeCutPieceCategory(item.category, item.unit);
  const d = item.dims || {};
  const remQty = Number(item.qty ?? item.remainingLength ?? item.initialLength ?? 0);
  const sizeStr = String(item.sizeDisplay || '');

  const origRollMatch = sizeStr.match(/\(([^)]*Roll)\)/i);
  const origRollTag = d.origW
    ? `(${formatClothUnitNumber(Number(d.origW), (d.origWUnit as ClothDimUnit) || 'Inch')} Roll)`
    : origRollMatch
    ? `(${origRollMatch[1]})`
    : '';

  if (cat === 'Sofa / Curtain Cloth') {
    const hasRemW = Number(d.remW || 0) > 0 || Number(d.wIn || 0) > 0;
    const widthMain =
      Number(d.remW || 0) > 0
        ? formatClothUnitNumber(Number(d.remW), (d.remWUnit as ClothDimUnit) || 'Inch')
        : Number(d.wIn || 0) > 0
        ? formatInchShort(Number(d.wIn))
        : d.origW
        ? formatClothUnitNumber(Number(d.origW), (d.origWUnit as ClothDimUnit) || 'Inch')
        : origRollMatch
        ? origRollMatch[1].replace(/\s*Roll$/i, '')
        : '—';

    const widthSub =
      hasRemW && origRollTag
        ? `Orig: ${origRollTag.replace(/[()]/g, '')}`
        : Number(d.wIn || 0) > 0
        ? `${(Number(d.wIn) / 12).toFixed(2)} Ft`
        : !hasRemW && widthMain !== '—'
        ? 'Full Panno'
        : '';

    const lenIn = Number(d.hIn || 0);
    const heightMain =
      Number(d.remLen || 0) > 0 && d.lengthUnit
        ? formatClothUnitNumber(Number(d.remLen), d.lengthUnit as ClothDimUnit)
        : lenIn > 0
        ? formatInchShort(lenIn)
        : `${Number(d.mtr || remQty || 0).toFixed(2)} Mtr`;

    const heightSub =
      lenIn > 0
        ? `${(lenIn / 12).toFixed(2)} Ft • ${(lenIn * 0.0254).toFixed(2)} Mtr`
        : Number(d.mtr || remQty || 0) > 0
        ? `${(Number(d.mtr || remQty) * 3.28084).toFixed(2)} Ft`
        : '';

    return { widthMain, widthSub, heightMain, heightSub, origRollTag };
  }

  if (cat === 'Roller / Zebra Blinds' || cat === 'Mosquito Net') {
    const wIn = Number(d.wIn || 0);
    const hIn = Number(d.hIn || 0);
    return {
      widthMain: wIn > 0 ? formatInchShort(wIn) : '—',
      widthSub: wIn > 0 ? `${(wIn / 12).toFixed(2)} Ft` : '',
      heightMain: hIn > 0 ? formatInchShort(hIn) : '—',
      heightSub: hIn > 0 ? `${(hIn / 12).toFixed(2)} Ft` : '',
      origRollTag,
    };
  }

  if (cat === 'Foam Sheet') {
    const lIn = Number(d.wIn || 0);
    const wIn = Number(d.hIn || 0);
    return {
      widthMain: wIn > 0 ? formatInchShort(wIn) : '—',
      widthSub: wIn > 0 ? `${(wIn / 12).toFixed(2)} Ft` : '',
      heightMain: lIn > 0 ? formatInchShort(lIn) : '—',
      heightSub: lIn > 0 ? `${(lIn / 12).toFixed(2)} Ft` : '',
      origRollTag,
    };
  }

  if (cat === 'Rugs / Carpets / Grass') {
    const wIn = Number(d.wIn || 0);
    const hIn = Number(d.hIn || 0);
    return {
      widthMain: wIn > 0 ? `${(wIn / 12).toFixed(1)} Ft` : '—',
      widthSub: wIn > 0 ? formatInchShort(wIn) : '',
      heightMain: hIn > 0 ? `${(hIn / 12).toFixed(1)} Ft` : '—',
      heightSub: hIn > 0 ? formatInchShort(hIn) : '',
      origRollTag,
    };
  }

  if (cat === 'Curtain Track / Channel') {
    const ft = Number(d.ft || remQty || 0);
    return {
      widthMain: '—',
      widthSub: 'Track / Rod',
      heightMain: ft > 0 ? `${ft.toFixed(2)} Ft` : '—',
      heightSub: ft > 0 ? `${(ft * 12).toFixed(1)}" • ${(ft * 0.3048).toFixed(2)} Mtr` : '',
      origRollTag,
    };
  }

  if (cat === 'Curtain Lace / Jhalar') {
    const wMatch = sizeStr.match(/\(([^)]*W)\)/i);
    const mtr = Number(d.mtr || remQty || 0);
    return {
      widthMain: wMatch ? wMatch[1].replace(/\s*W$/i, '') : '—',
      widthSub: 'Lace Width',
      heightMain: mtr > 0 ? `${mtr.toFixed(2)} Mtr` : '—',
      heightSub: mtr > 0 ? `${(mtr * 3.28084).toFixed(2)} Ft` : '',
      origRollTag,
    };
  }

  // Cushion / Pillow & Covers
  const wIn = Number(d.wIn || 0);
  const hIn = Number(d.hIn || 0);
  return {
    widthMain: wIn > 0 ? formatInchShort(wIn) : '—',
    widthSub: wIn > 0 ? `${(wIn / 12).toFixed(2)} Ft` : '',
    heightMain: hIn > 0 ? formatInchShort(hIn) : remQty > 0 ? `${remQty} Pcs` : '—',
    heightSub: hIn > 0 ? `${(hIn / 12).toFixed(2)} Ft` : '',
    origRollTag,
  };
}

export interface AlignedDimBlock {
  label: string;
  val: string;
}

/**
 * Returns aligned uppercase dimension blocks (WIDTH, LENGTH, HEIGHT, DEPTH, SIZE)
 * stacked directly above each measurement value, matching the customer specification.
 */
export function getAlignedDimensionBlocks(item: {
  category?: string;
  sizeDisplay?: string;
  dims?: any;
  remainingLength?: number;
  initialLength?: number;
  qty?: number;
  unit?: string;
}): AlignedDimBlock[] {
  const cat = normalizeCutPieceCategory(item.category, item.unit);
  const d = item.dims || {};
  const remQty = Number(item.qty ?? item.remainingLength ?? item.initialLength ?? 0);
  const raw = String(item.sizeDisplay || (remQty > 0 ? `${remQty.toFixed(item.unit === 'Pcs' ? 0 : 2)} ${item.unit || ''}` : '')).trim();
  const blocks: AlignedDimBlock[] = [];

  const pushDim = (label: string, val?: string) => {
    if (val && String(val).trim()) blocks.push({ label, val: String(val).trim() });
  };

  if (cat === 'Foam Sheet') {
    const parts = raw.split(/\s*[×x]\s*/i);
    pushDim('LENGTH', parts[0]);
    pushDim('WIDTH', parts[1]);
    pushDim('DEPTH', parts[2]);
  } else if (cat === 'Sofa / Curtain Cloth') {
    const rollMatch = raw.match(/\(([^)]*Roll)\)/i);
    const cleanMain = raw.replace(/\s*\([^)]*Roll\)/i, '').trim();
    const parts = cleanMain.split(/\s*[×x]\s*/i);
    if (parts.length >= 2) {
      pushDim('WIDTH', parts[0]);
      pushDim('LENGTH', parts[1]);
    } else {
      const fallbackWidth =
        Number(d.remW || 0) > 0
          ? formatClothUnitNumber(Number(d.remW), (d.remWUnit as ClothDimUnit) || 'Inch')
          : Number(d.wIn || d.remWIn || 0) > 0
          ? formatInchShort(Number(d.wIn || d.remWIn))
          : Number(d.origW || 0) > 0
          ? formatClothUnitNumber(Number(d.origW), (d.origWUnit as ClothDimUnit) || 'Inch')
          : rollMatch
          ? rollMatch[1].replace(/\s*Roll$/i, '').trim()
          : '';
      if (fallbackWidth) pushDim('WIDTH', fallbackWidth);
      pushDim('LENGTH', cleanMain || raw);
    }
  } else if (cat === 'Roller / Zebra Blinds' || cat === 'Mosquito Net') {
    const parts = raw.split(/\s*[×x]\s*/i);
    if (parts.length >= 2) {
      pushDim('WIDTH', parts[0]);
      pushDim('HEIGHT', parts[1]);
    } else {
      pushDim('WIDTH', raw);
    }
  } else if (cat === 'Rugs / Carpets / Grass') {
    const mainPart = raw.split('(')[0].trim();
    const parts = mainPart.split(/\s*[×x]\s*/i);
    if (parts.length >= 2) {
      pushDim('WIDTH', parts[0]);
      pushDim('LENGTH', parts[1]);
    } else {
      pushDim('SIZE', raw);
    }
  } else if (cat === 'Curtain Track / Channel') {
    pushDim('LENGTH', raw);
  } else if (cat === 'Curtain Lace / Jhalar') {
    const m = raw.match(/^([^(]+)\(([^)]+)\)/);
    if (m) {
      pushDim('LENGTH', m[1].trim());
      pushDim('WIDTH', m[2].replace(/\s*W$/i, '').trim());
    } else {
      pushDim('LENGTH', raw);
    }
  } else if (cat === 'Cushion / Pillow & Covers') {
    const mainPart = raw.split('(')[0].trim();
    const parts = mainPart.split(/\s*[×x]\s*/i);
    if (parts.length >= 2) {
      pushDim('WIDTH', parts[0]);
      pushDim('HEIGHT', parts[1]);
    } else {
      pushDim('SIZE', mainPart || raw);
    }
  } else {
    pushDim('SIZE', raw);
  }

  return blocks.length > 0 ? blocks : [{ label: 'SIZE', val: raw || '—' }];
}


