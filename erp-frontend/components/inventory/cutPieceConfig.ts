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

export interface ShadeDefinition {
  code: string;
  name: string;
  hex: string;
  group: 'neutral' | 'warm' | 'cool';
}

export interface CutPieceUnitSettings {
  cloth: { ft: boolean; in: boolean; cm: boolean };
  area: { ft: boolean; sqft: boolean; sqmtr: boolean };
  track: { in: boolean; mtr: boolean };
  cushion: { ft: boolean; cm: boolean };
}

export const DEFAULT_UNIT_SETTINGS: CutPieceUnitSettings = {
  cloth: { ft: true, in: true, cm: false },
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

export function getGroupConvertedChips(
  item: {
    category?: string;
    dims?: { mtr?: number; wIn?: number; hIn?: number; ft?: number };
    remainingLength?: number;
    initialLength?: number;
    qty?: number;
    unit?: string;
  },
  unitSettings: CutPieceUnitSettings
): { text: string; cls: string }[] {
  const chips: { text: string; cls: string }[] = [];
  const cat = String(item.category || '');
  const d = item.dims || {};
  const baseQty = Number(item.qty ?? item.remainingLength ?? item.initialLength ?? 0);

  if (
    cat === 'Sofa / Curtain Cloth' ||
    cat === 'Curtain Lace / Jhalar' ||
    (!d.wIn && !d.ft && String(item.unit || '').toLowerCase().startsWith('m'))
  ) {
    const mtr = Number(d.mtr || baseQty || 0);
    if (mtr > 0) {
      if (unitSettings.cloth.ft)
        chips.push({ text: `${(mtr * 3.28084).toFixed(2)} Ft`, cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' });
      if (unitSettings.cloth.in)
        chips.push({ text: `${(mtr * 39.3701).toFixed(1)}"`, cls: 'bg-violet-50 text-violet-700 border-violet-200' });
      if (unitSettings.cloth.cm)
        chips.push({ text: `${(mtr * 100).toFixed(0)} cm`, cls: 'bg-slate-100 text-slate-700 border-slate-200' });
    }
  } else if (
    cat === 'Roller / Zebra Blinds' ||
    cat === 'Foam Sheet' ||
    cat === 'Mosquito Net' ||
    cat === 'Rugs / Carpets / Grass'
  ) {
    const wIn = Number(d.wIn || 0);
    const hIn = Number(d.hIn || 0);
    const sqft = wIn && hIn ? (wIn * hIn) / 144 : baseQty;
    if (unitSettings.area.ft && wIn && hIn)
      chips.push({
        text: `${(wIn / 12).toFixed(1)}×${(hIn / 12).toFixed(1)} Ft`,
        cls: 'bg-sky-50 text-sky-700 border-sky-200',
      });
    if (unitSettings.area.sqft && sqft > 0)
      chips.push({ text: `${sqft.toFixed(2)} Sq.Ft`, cls: 'bg-cyan-50 text-cyan-800 border-cyan-200' });
    if (unitSettings.area.sqmtr && sqft > 0)
      chips.push({
        text: `${(sqft * 0.092903).toFixed(2)} Sq.Mtr`,
        cls: 'bg-slate-100 text-slate-700 border-slate-200',
      });
  } else if (cat === 'Curtain Track / Channel') {
    const ft = Number(d.ft || baseQty || 0);
    if (ft > 0) {
      if (unitSettings.track.in)
        chips.push({ text: `${(ft * 12).toFixed(1)}"`, cls: 'bg-amber-50 text-amber-800 border-amber-200' });
      if (unitSettings.track.mtr)
        chips.push({ text: `${(ft * 0.3048).toFixed(2)} Mtr`, cls: 'bg-orange-50 text-orange-800 border-orange-200' });
    }
  } else if (cat === 'Cushion / Pillow & Covers') {
    const wIn = Number(d.wIn || 16);
    const hIn = Number(d.hIn || 16);
    if (unitSettings.cushion.ft)
      chips.push({
        text: `${(wIn / 12).toFixed(2)}×${(hIn / 12).toFixed(2)} Ft`,
        cls: 'bg-pink-50 text-pink-700 border-pink-200',
      });
    if (unitSettings.cushion.cm)
      chips.push({
        text: `${(wIn * 2.54).toFixed(0)}×${(hIn * 2.54).toFixed(0)} cm`,
        cls: 'bg-rose-50 text-rose-700 border-rose-200',
      });
  }
  return chips;
}
