'use client';

import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export interface ExportColumn {
  label: string;
  getValue: (row: any) => string | number;
}

export function fmtINR(val: number | undefined | null): string {
  const n = Number(val || 0);
  const abs = Math.abs(n);
  const s = abs.toLocaleString('en-IN', {
    minimumFractionDigits: abs % 1 !== 0 ? 2 : 0,
    maximumFractionDigits: 2,
  });
  return n < 0 ? `-₹${s}` : `₹${s}`;
}

export function fmtDate(val: string | Date | undefined | null): string {
  if (!val) return '-';
  const d = new Date(val);
  if (isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function getMonthDateRange(): { fromDate: string; toDate: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return {
    fromDate: `${y}-${m}-01`,
    toDate: `${y}-${m}-${d}`,
  };
}

export function exportReportExcel(
  fileName: string,
  sheetName: string,
  columns: ExportColumn[],
  rows: any[],
  footerRow?: (string | number)[]
) {
  const headers = columns.map((c) => c.label);
  const body = rows.map((row) => columns.map((c) => c.getValue(row)));
  const aoa = footerRow ? [headers, ...body, footerRow] : [headers, ...body];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31) || 'Report');
  XLSX.writeFile(wb, `${fileName.replace(/\s+/g, '_')}.xlsx`);
}

export function exportReportPDF(
  fileName: string,
  title: string,
  subtitle: string,
  columns: ExportColumn[],
  rows: any[],
  footerRow?: (string | number)[]
) {
  const doc = new jsPDF('landscape');
  doc.setFontSize(14);
  doc.text(title, 14, 15);
  doc.setFontSize(9);
  doc.setTextColor(100);
  doc.text(subtitle, 14, 21);

  const head = [columns.map((c) => c.label)];
  const body = rows.map((row) =>
    columns.map((c) => String(c.getValue(row) ?? '').replace(/₹/g, 'Rs. '))
  );
  if (footerRow) {
    body.push(footerRow.map((v) => String(v ?? '').replace(/₹/g, 'Rs. ')));
  }

  autoTable(doc, {
    head,
    body,
    startY: 26,
    styles: { fontSize: 8, cellPadding: 2.2 },
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold' },
  });

  doc.save(`${fileName.replace(/\s+/g, '_')}.pdf`);
}
