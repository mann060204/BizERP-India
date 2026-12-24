'use client';
import { PRINT_BILL_THEMES, PRINT_COLOR_STORAGE_KEY } from '../../lib/printThemes';

export default function PrintColorSelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  return (
    <select
      aria-label="Bill Colour Theme"
      value={value}
      onChange={(e) => {
        const next = e.target.value;
        onChange(next);
        try {
          localStorage.setItem(PRINT_COLOR_STORAGE_KEY, next);
        } catch {}
      }}
      className="text-xs bg-slate-700 border border-slate-600 rounded px-2 py-1 text-white outline-none cursor-pointer"
      title="Select Bill Colour Theme"
    >
      {PRINT_BILL_THEMES.map((t) => (
        <option key={t.key} value={t.key}>
          Colour: {t.label}
        </option>
      ))}
    </select>
  );
}
