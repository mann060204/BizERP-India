'use client';

import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { GeneratedInvoicePdf } from './invoicePdf';
import { drawJsPdfWatermarkOnAllPages, prepareThemeWatermarkPng } from './pdfWatermark';
import { getPrintBillTheme } from './printThemes';

function safePdfStr(v: unknown): string {
  return String(v ?? '')
    .replace(/₹/g, 'Rs.')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"');
}

function hexRgb(hex: string, fallback: [number, number, number]): [number, number, number] {
  const clean = String(hex || '').replace('#', '').trim();
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) return [r, g, b];
  }
  return fallback;
}

export async function generateLedgerStatementPdf(params: {
  partyName: string;
  partyLabel?: 'Customer' | 'Supplier';
  mobile?: string;
  address?: string;
  totalBilled?: number;
  totalSettled?: number;
  balanceText?: string;
  ledgerRows?: any[];
  business: any;
  printColor?: string;
}): Promise<GeneratedInvoicePdf> {
  const biz = params.business || {};
  const theme = getPrintBillTheme(params.printColor || biz.printColorTheme || 'classic-navy');
  const headingRgb = hexRgb(theme.heading, [30, 58, 138]);
  const softBgRgb = hexRgb(theme.softBg, [239, 246, 255]);
  const borderRgb = hexRgb(theme.border, [31, 41, 55]);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const bizName = safePdfStr(biz.businessName || biz.name || 'JAMCO HOME DECOR').toUpperCase();

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(...headingRgb);
  doc.text(bizName, 12, 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(55, 65, 81);
  doc.text(`Ph: ${safePdfStr(biz.mobile || biz.phone || '-')}`, 12, 21.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...headingRgb);
  doc.text(`${(params.partyLabel || 'Customer').toUpperCase()} LEDGER STATEMENT`, 198, 16, {
    align: 'right',
  });
  doc.setFontSize(8);
  doc.setTextColor(75, 85, 99);
  doc.text(`Generated: ${new Date().toLocaleDateString('en-GB')}`, 198, 21.5, { align: 'right' });

  doc.setDrawColor(...borderRgb);
  doc.setLineWidth(0.45);
  doc.line(12, 25, 198, 25);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(17, 24, 39);
  doc.text(`${params.partyLabel || 'Party'}: ${safePdfStr(params.partyName).toUpperCase()}`, 12, 31);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(55, 65, 81);
  if (params.mobile) doc.text(`Phone: ${safePdfStr(params.mobile)}`, 12, 36);
  if (params.address) doc.text(`Address: ${safePdfStr(params.address)}`, 12, 40.5, { maxWidth: 110 });

  const fmtAmt = (v?: number) =>
    `Rs. ${Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(`Total Billed: ${fmtAmt(params.totalBilled)}`, 198, 31, { align: 'right' });
  doc.text(`Total Settled: ${fmtAmt(params.totalSettled)}`, 198, 36, { align: 'right' });
  doc.setTextColor(...headingRgb);
  doc.text(`Current Balance: ${safePdfStr(params.balanceText || 'Rs. 0.00')}`, 198, 41, {
    align: 'right',
  });

  const rows = Array.isArray(params.ledgerRows) ? params.ledgerRows : [];
  const body = rows.map((t: any) => [
    t.date ? new Date(t.date).toLocaleDateString('en-GB') : '-',
    safePdfStr(t.referenceNo || t.referenceType || '-'),
    safePdfStr(t.description || t.particulars || t.referenceType || '-'),
    Number(t.debit || 0) > 0 ? Number(t.debit).toFixed(2) : '-',
    Number(t.credit || 0) > 0 ? Number(t.credit).toFixed(2) : '-',
    t.runningBalance !== undefined ? Number(t.runningBalance).toFixed(2) : '-',
  ]);

  if (body.length === 0) {
    body.push(['-', '-', 'Current Balance Summary', '-', '-', safePdfStr(params.balanceText || '-')]);
  }

  autoTable(doc, {
    startY: 46,
    margin: { left: 12, right: 12 },
    head: [['Date', 'Ref No.', 'Particulars', 'Debit', 'Credit', 'Balance']],
    body,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.8,
      textColor: [31, 41, 55],
      lineColor: borderRgb,
      lineWidth: 0.25,
    },
    headStyles: {
      fillColor: softBgRgb,
      textColor: headingRgb,
      fontStyle: 'bold',
    },
    columnStyles: {
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
    },
  });

  const watermark = await prepareThemeWatermarkPng(biz.logo);
  drawJsPdfWatermarkOnAllPages(doc, watermark);

  const safeParty = String(params.partyName || 'Customer').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const filename = `Ledger_${safeParty}.pdf`;
  const blob: Blob = doc.output('blob');
  const file = new File([blob], filename, { type: 'application/pdf' });

  return {
    blob,
    file,
    filename,
    sizeKb: Math.max(1, Math.round(blob.size / 1024)),
    download: () => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
  };
}
