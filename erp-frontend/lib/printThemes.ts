export interface PrintBillTheme {
  key: string;
  label: string;
  desc: string;
  heading: string;
  softBg: string;
  totalBg: string;
  border: string;
  subtleBorder: string;
  swatch: string;
}

export const PRINT_BILL_THEMES: PrintBillTheme[] = [
  {
    key: 'classic-navy',
    label: 'Classic Royal Blue',
    desc: 'Traditional corporate navy & crisp blue tint',
    heading: '#1e3a8a',
    softBg: '#eff6ff',
    totalBg: '#dbeafe',
    border: '#1f2937',
    subtleBorder: '#d1d5db',
    swatch: '#1e3a8a',
  },
  {
    key: 'midnight-gold',
    label: 'New Year Midnight Gold',
    desc: 'Rich burnished gold & warm champagne highlights',
    heading: '#78350f',
    softBg: '#fef3c7',
    totalBg: '#fde68a',
    border: '#78350f',
    subtleBorder: '#e5d5b5',
    swatch: '#b45309',
  },
  {
    key: 'emerald-green',
    label: 'Emerald Forest',
    desc: 'Deep botanical green with fresh mint header fill',
    heading: '#065f46',
    softBg: '#ecfdf5',
    totalBg: '#d1fae5',
    border: '#064e3b',
    subtleBorder: '#a7f3d0',
    swatch: '#047857',
  },
  {
    key: 'ruby-maroon',
    label: 'Royal Crimson',
    desc: 'Executive burgundy headings & soft rose accent',
    heading: '#881337',
    softBg: '#fff1f2',
    totalBg: '#ffe4e6',
    border: '#881337',
    subtleBorder: '#fecdd3',
    swatch: '#be123c',
  },
  {
    key: 'purple-indigo',
    label: 'Imperial Violet',
    desc: 'Deep royal indigo titles with lavender table tint',
    heading: '#4c1d95',
    softBg: '#f5f3ff',
    totalBg: '#ede9fe',
    border: '#4c1d95',
    subtleBorder: '#ddd6fe',
    swatch: '#6d28d9',
  },
  {
    key: 'teal-ocean',
    label: 'Deep Ocean Teal',
    desc: 'Clean architectural teal & aqua summary bar',
    heading: '#115e59',
    softBg: '#f0fdfa',
    totalBg: '#ccfbf1',
    border: '#134e4a',
    subtleBorder: '#99f6e4',
    swatch: '#0f766e',
  },
  {
    key: 'copper-bronze',
    label: 'Warm Terracotta Copper',
    desc: 'Warm sandstone header & burnt sienna border',
    heading: '#9a3412',
    softBg: '#fff7ed',
    totalBg: '#ffedd5',
    border: '#7c2d12',
    subtleBorder: '#fed7aa',
    swatch: '#c2410c',
  },
  {
    key: 'monochrome-black',
    label: 'Classic Black & White',
    desc: 'Sharp monochrome contrast for laser & dot-matrix',
    heading: '#111827',
    softBg: '#f3f4f6',
    totalBg: '#e5e7eb',
    border: '#111827',
    subtleBorder: '#d1d5db',
    swatch: '#111827',
  },
];

export const PRINT_COLOR_STORAGE_KEY = 'erp_print_color_theme';

export function getPrintBillTheme(key?: string | null): PrintBillTheme {
  return PRINT_BILL_THEMES.find((t) => t.key === key) || PRINT_BILL_THEMES[0];
}

export function getPrintBillRootStyle(key?: string | null): Record<string, string> {
  const t = getPrintBillTheme(key);
  return {
    '--pb-heading': t.heading,
    '--pb-soft-bg': t.softBg,
    '--pb-total-bg': t.totalBg,
    '--pb-border': t.border,
    '--pb-subtle-border': t.subtleBorder,
  };
}
