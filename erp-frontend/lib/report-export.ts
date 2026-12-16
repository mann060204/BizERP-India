'use client';

import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  getCachedThemeWatermark,
  prepareThemeWatermarkPng,
  drawJsPdfWatermarkOnAllPages,
} from './pdfWatermark';

export interface ExportColumn {
  label: string;
  getValue: (row: any) => string | number;
}

export interface PdfPartyInfo {
  kind: 'Customer' | 'Supplier' | 'Party';
  name: string;
  mobile?: string;
  address?: string;
  gstin?: string;
}

export interface PdfExportOptions {
  party?: PdfPartyInfo;
  orientation?: 'landscape' | 'portrait';
}

export interface CachedBusinessProfile {
  name?: string;
  businessName?: string;
  logo?: string;
  logoDataUrl?: string;
  watermarkDataUrl?: string;
  watermarkWidth?: number;
  watermarkHeight?: number;
  gstin?: string;
  pan?: string;
  mobile?: string;
  phone?: string;
  email?: string;
  address?: {
    street?: string;
    city?: string;
    state?: string;
    pinCode?: string;
  };
}

const BIZ_CACHE_KEY = 'bizerp_business_profile_cache_v1';
let memoryBizCache: CachedBusinessProfile | null = null;
let prefetchStarted = false;

async function normalizeLogoToPng(url: string): Promise<string | null> {
  if (!url || typeof window === 'undefined') return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width || 200;
        const h = img.naturalHeight || img.height || 200;
        const maxSide = 260;
        const scale = Math.min(1, maxSide / Math.max(w, h));
        const cw = Math.max(1, Math.round(w * scale));
        const ch = Math.max(1, Math.round(h * scale));
        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, cw, ch);
        ctx.drawImage(img, 0, 0, cw, ch);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export function setCachedBusinessProfile(biz: any) {
  if (!biz || typeof window === 'undefined') return;
  const normalized: CachedBusinessProfile = {
    name: biz.businessName || biz.name || '',
    businessName: biz.businessName || biz.name || '',
    logo: biz.logo || '',
    logoDataUrl:
      typeof biz.logo === 'string' &&
      (biz.logo.startsWith('data:image/png') || biz.logo.startsWith('data:image/jpeg'))
        ? biz.logo
        : undefined,
    gstin: biz.gstin || '',
    pan: biz.pan || '',
    mobile: biz.mobile || biz.phone || '',
    phone: biz.phone || biz.mobile || '',
    email: biz.email || '',
    address: biz.address || {},
  };
  memoryBizCache = normalized;
  try {
    localStorage.setItem(BIZ_CACHE_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore quota errors if logo base64 is huge
  }
  if (normalized.logo) {
    normalizeLogoToPng(normalized.logo).then((dataUrl) => {
      if (dataUrl && memoryBizCache) {
        memoryBizCache = { ...memoryBizCache, logoDataUrl: dataUrl };
        try {
          localStorage.setItem(BIZ_CACHE_KEY, JSON.stringify(memoryBizCache));
        } catch {
          // ignore
        }
      }
    });
    prepareThemeWatermarkPng(normalized.logo).then((wm) => {
      if (wm && memoryBizCache) {
        memoryBizCache = {
          ...memoryBizCache,
          watermarkDataUrl: wm.dataUrl,
          watermarkWidth: wm.width,
          watermarkHeight: wm.height,
        };
        try {
          localStorage.setItem(BIZ_CACHE_KEY, JSON.stringify(memoryBizCache));
        } catch {
          // ignore
        }
      }
    });
  }
}

export function getCachedBusinessProfile(): CachedBusinessProfile | null {
  if (memoryBizCache) return memoryBizCache;
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(BIZ_CACHE_KEY);
    if (raw) {
      memoryBizCache = JSON.parse(raw);
      const rawLogo = memoryBizCache?.logo || memoryBizCache?.logoDataUrl;
      if (rawLogo && !memoryBizCache?.watermarkDataUrl && !getCachedThemeWatermark(rawLogo)) {
        prepareThemeWatermarkPng(rawLogo).then((wm) => {
          if (wm && memoryBizCache) {
            memoryBizCache = {
              ...memoryBizCache,
              watermarkDataUrl: wm.dataUrl,
              watermarkWidth: wm.width,
              watermarkHeight: wm.height,
            };
          }
        });
      }
      return memoryBizCache;
    }
  } catch {
    // ignore
  }
  if (!prefetchStarted) {
    prefetchStarted = true;
    import('./erp-api')
      .then(({ businessApi }) => businessApi.getProfile())
      .then((res) => {
        if (res?.data?.business) setCachedBusinessProfile(res.data.business);
      })
      .catch(() => {});
  }
  return null;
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

function getInitials(name: string): string {
  const cleaned = String(name || '')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim();
  if (!cleaned) return 'BZ';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function detectPartyContext(
  title: string,
  subtitle: string,
  explicit?: PdfPartyInfo
): PdfPartyInfo | null {
  if (explicit?.name) return explicit;
  const sub = String(subtitle || '');
  const ttl = String(title || '');

  const custSub = sub.match(/(?:^|\|\s*)Customer:\s*([^|]+)/i);
  if (custSub?.[1]) {
    return { kind: 'Customer', name: custSub[1].trim() };
  }
  const suppSub = sub.match(/(?:^|\|\s*)Supplier:\s*([^|]+)/i);
  if (suppSub?.[1]) {
    return { kind: 'Supplier', name: suppSub[1].trim() };
  }

  const custTitle = ttl.match(/Customer\s*360°?\s*[—\-:]\s*(.+)/i);
  if (custTitle?.[1]) {
    return { kind: 'Customer', name: custTitle[1].trim() };
  }
  const suppTitle = ttl.match(/Supplier\s*360°?\s*[—\-:]\s*(.+)/i);
  if (suppTitle?.[1]) {
    return { kind: 'Supplier', name: suppTitle[1].trim() };
  }
  return null;
}

function drawMonogramBadge(
  doc: jsPDF,
  x: number,
  y: number,
  size: number,
  initials: string,
  fillRgb: [number, number, number],
  borderRgb: [number, number, number]
) {
  doc.setFillColor(fillRgb[0], fillRgb[1], fillRgb[2]);
  doc.setDrawColor(borderRgb[0], borderRgb[1], borderRgb[2]);
  doc.setLineWidth(0.45);
  doc.roundedRect(x, y, size, size, 1.8, 1.8, 'FD');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(size >= 14 ? 11 : 9);
  doc.text(initials, x + size / 2, y + size / 2 + 1.3, { align: 'center' });
}

function isRightAlignedHeader(label: string): boolean {
  return /(rs\.?|₹|amount|total|balance|paid|pending|due|debit|credit|price|rate|mrp|qty|quantity|stock|value|%|gst|cgst|sgst|igst|margin|discount|loss|days|count)/i.test(
    label
  );
}

function isBoldEntityHeader(label: string): boolean {
  return /(customer|supplier|party|vendor|staff|karigar|salesperson|account|product\s*name|item\s*name)/i.test(
    label
  );
}

// Color Palette matching Invoice / Purchase Bill Print (blue-900 + gray-800 + bg-action-50)
const NAVY: [number, number, number] = [30, 58, 138]; // #1E3A8A (text-blue-900)
const DARK_BORDER: [number, number, number] = [31, 41, 55]; // #1F2937 (border-gray-800)
const ICE_BLUE_BG: [number, number, number] = [239, 246, 255]; // #EFF6FF (bg-action-50)
const ZEBRA_BG: [number, number, number] = [248, 250, 252]; // #F8FAFC
const BODY_TEXT: [number, number, number] = [17, 24, 39]; // #111827
const MUTED_TEXT: [number, number, number] = [75, 85, 99]; // #4B5563

export function exportReportPDF(
  fileName: string,
  title: string,
  subtitle: string,
  columns: ExportColumn[],
  rows: any[],
  footerRow?: (string | number)[],
  options?: PdfExportOptions
) {
  const orientation = options?.orientation || 'landscape';
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 10;
  const contentWidth = pageWidth - margin * 2;

  const biz = getCachedBusinessProfile();
  const bizName = (biz?.businessName || biz?.name || 'BIZERP BUSINESS').toUpperCase();
  const street = biz?.address?.street?.toUpperCase() || '';
  const cityStatePin = [
    biz?.address?.city?.toUpperCase(),
    biz?.address?.state?.toUpperCase(),
    biz?.address?.pinCode,
  ]
    .filter(Boolean)
    .join(', ');
  const phone = biz?.mobile || biz?.phone || '';
  const gstin = biz?.gstin || '';
  const pan = biz?.pan || '';
  const logoSrc = biz?.logoDataUrl || (biz?.logo?.startsWith('data:image/') ? biz.logo : '');

  // ── 1. Bill-Print Style Header Box ────────────────────────────────────────
  const headerTop = margin;
  const headerHeight = 27;

  doc.setDrawColor(...DARK_BORDER);
  doc.setLineWidth(0.5);
  doc.setFillColor(255, 255, 255);
  doc.rect(margin, headerTop, contentWidth, headerHeight, 'FD');

  // Business Logo (Left) — preserve aspect ratio cleanly inside a padded 20x20mm frame
  const logoBox = 20;
  const logoX = margin + 3.5;
  const logoY = headerTop + 3.5;
  let imgRendered = false;
  if (logoSrc) {
    try {
      const fmt =
        logoSrc.includes('image/jpeg') || logoSrc.includes('image/jpg') ? 'JPEG' : 'PNG';
      const props = doc.getImageProperties(logoSrc);
      const natW = props?.width || 100;
      const natH = props?.height || 100;
      const innerMax = logoBox - 1.5;
      const scale = Math.min(innerMax / natW, innerMax / natH);
      const drawW = natW * scale;
      const drawH = natH * scale;
      const drawX = logoX + (logoBox - drawW) / 2;
      const drawY = logoY + (logoBox - drawH) / 2;
      doc.addImage(logoSrc, fmt, drawX, drawY, drawW, drawH, undefined, 'FAST');
      imgRendered = true;
    } catch {
      imgRendered = false;
    }
  }
  if (!imgRendered) {
    drawMonogramBadge(doc, logoX + 1, logoY + 1, logoBox - 2, getInitials(bizName), NAVY, DARK_BORDER);
  }

  // Business Name & Address (Next to Business Logo)
  const bizTextX = logoX + logoBox + 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14.5);
  doc.setTextColor(...NAVY);
  doc.text(bizName, bizTextX, headerTop + 9, { maxWidth: contentWidth * 0.48 });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...MUTED_TEXT);
  if (street) {
    doc.text(street, bizTextX, headerTop + 14, { maxWidth: contentWidth * 0.48 });
  }
  if (cityStatePin) {
    doc.text(cityStatePin, bizTextX, headerTop + 18, { maxWidth: contentWidth * 0.48 });
  }
  if (phone) {
    doc.setFont('helvetica', 'bold');
    doc.text(`Ph: ${phone}`, bizTextX, headerTop + 22.5);
  }

  // Right Block: Bold Report Title & Tax Meta (just like Bill Print)
  const rightX = margin + contentWidth - 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...DARK_BORDER);
  doc.text(String(title || 'REPORT').toUpperCase(), rightX, headerTop + 8.5, {
    align: 'right',
    maxWidth: contentWidth * 0.42,
  });

  doc.setDrawColor(...DARK_BORDER);
  doc.setLineWidth(0.45);
  doc.line(margin + contentWidth * 0.58, headerTop + 10.5, rightX, headerTop + 10.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(...MUTED_TEXT);
  let metaRightY = headerTop + 14.5;
  if (gstin) {
    doc.text(`GSTIN: ${gstin}`, rightX, metaRightY, { align: 'right' });
    metaRightY += 3.8;
  }
  if (pan) {
    doc.text(`PAN: ${pan}`, rightX, metaRightY, { align: 'right' });
    metaRightY += 3.8;
  }
  doc.setFont('helvetica', 'normal');
  doc.text(
    `Generated: ${new Date().toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' })}`,
    rightX,
    Math.min(metaRightY, headerTop + 22.5),
    { align: 'right' }
  );

  // ── 2. Split Meta Strip (Customer/Supplier Emblem Box + Report Details) ──
  const party = detectPartyContext(title, subtitle, options?.party);
  const metaTop = headerTop + headerHeight;
  const metaHeight = 16;

  doc.setDrawColor(...DARK_BORDER);
  doc.setLineWidth(0.45);
  doc.setFillColor(255, 255, 255);
  doc.rect(margin, metaTop, contentWidth, metaHeight, 'FD');

  const splitX = margin + contentWidth * 0.52;
  doc.line(splitX, metaTop, splitX, metaTop + metaHeight);

  // Left Half: Bold Customer or Supplier Logo + Bold Visible Name (identical prominence for both)
  if (party) {
    const pBadgeSize = 10.5;
    const pBadgeX = margin + 3.5;
    const pBadgeY = metaTop + 2.8;
    drawMonogramBadge(
      doc,
      pBadgeX,
      pBadgeY,
      pBadgeSize,
      getInitials(party.name),
      NAVY,
      DARK_BORDER
    );

    const pTextX = pBadgeX + pBadgeSize + 3;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...NAVY);
    const isAllScope = /^all\s+/i.test(party.name.trim());
    doc.text(
      party.kind === 'Customer'
        ? isAllScope
          ? 'CUSTOMER SCOPE'
          : 'CUSTOMER DETAIL'
        : party.kind === 'Supplier'
          ? isAllScope
            ? 'SUPPLIER SCOPE'
            : 'SUPPLIER DETAIL'
          : 'PARTY DETAIL',
      pTextX,
      metaTop + 5.3
    );

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...BODY_TEXT);
    doc.text(party.name.toUpperCase(), pTextX, metaTop + 10.2, {
      maxWidth: splitX - pTextX - 3,
    });

    if (party.mobile || party.gstin) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(...MUTED_TEXT);
      doc.text(
        [party.mobile && `Ph: ${party.mobile}`, party.gstin && `GSTIN: ${party.gstin}`]
          .filter(Boolean)
          .join('  •  '),
        pTextX,
        metaTop + 14.2
      );
    }
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(...NAVY);
    doc.text('REPORT OVERVIEW', margin + 3.5, metaTop + 5.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...BODY_TEXT);
    doc.text(title || 'Summary Report', margin + 3.5, metaTop + 10.5, {
      maxWidth: splitX - margin - 7,
    });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...MUTED_TEXT);
    doc.text(`Total Records: ${rows.length}`, margin + 3.5, metaTop + 14.3);
  }

  // Right Half: Applied Filter / Period / Summary Subtitle
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...NAVY);
  doc.text('REPORT DETAILS & FILTERS', splitX + 3.5, metaTop + 5.3);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...BODY_TEXT);
  const cleanSubtitle = String(subtitle || 'All Records')
    .replace(/₹/g, 'Rs. ')
    .trim();
  const subLines = doc.splitTextToSize(cleanSubtitle, contentWidth - (splitX - margin) - 7);
  doc.text(subLines.slice(0, 2), splitX + 3.5, metaTop + 9.8);

  // ── 3. Clean Bill-Print Styled Data Table ─────────────────────────────────
  const head = [columns.map((c) => c.label)];
  const body = rows.map((row) =>
    columns.map((c) => String(c.getValue(row) ?? '-').replace(/₹/g, 'Rs. '))
  );
  const hasFooterRow = Boolean(footerRow);
  if (footerRow) {
    body.push(footerRow.map((v) => String(v ?? '').replace(/₹/g, 'Rs. ')));
  }

  const columnStyles: Record<number, any> = {};
  columns.forEach((col, idx) => {
    const styles: any = {};
    if (isRightAlignedHeader(col.label)) {
      styles.halign = 'right';
    }
    if (isBoldEntityHeader(col.label)) {
      styles.fontStyle = 'bold';
      styles.textColor = BODY_TEXT;
    }
    columnStyles[idx] = styles;
  });

  const totalBodyRows = body.length;

  autoTable(doc, {
    head,
    body,
    startY: metaTop + metaHeight + 3,
    margin: { top: 15, left: margin, right: margin, bottom: 14 },
    theme: 'grid',
    showHead: 'everyPage',
    styles: {
      fontSize: 7.8,
      cellPadding: 2.3,
      textColor: BODY_TEXT,
      lineColor: DARK_BORDER,
      lineWidth: 0.2,
      valign: 'middle',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: ICE_BLUE_BG,
      textColor: NAVY,
      fontStyle: 'bold',
      fontSize: 8,
      lineColor: DARK_BORDER,
      lineWidth: 0.35,
      halign: 'left',
    },
    alternateRowStyles: {
      fillColor: ZEBRA_BG,
    },
    columnStyles,
    didParseCell: (hookData) => {
      // Right-align numeric headers consistently with right-aligned body columns
      if (hookData.section === 'head') {
        const col = columns[hookData.column.index];
        if (col && isRightAlignedHeader(col.label)) {
          hookData.cell.styles.halign = 'right';
        }
      }
      // Highlight appended totals footer row just like Bill Print Sub-Total bar
      if (
        hasFooterRow &&
        hookData.section === 'body' &&
        hookData.row.index === totalBodyRows - 1
      ) {
        hookData.cell.styles.fillColor = ICE_BLUE_BG;
        hookData.cell.styles.textColor = NAVY;
        hookData.cell.styles.fontStyle = 'bold';
        hookData.cell.styles.lineWidth = 0.3;
      }
    },
  });

  // ── 4. Post-render headers & footers so Page X of Y & Continuation labels are exact ──
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);

    // Top continuation bar on pages 2..totalPages
    if (i > 1) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...NAVY);
      doc.text(
        `${bizName}  —  ${String(title || 'REPORT').toUpperCase()}`,
        margin,
        10.5
      );
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7.5);
      doc.setTextColor(...MUTED_TEXT);
      doc.text(`Continued from Page ${i - 1}`, pageWidth - margin, 10.5, {
        align: 'right',
      });
      doc.setDrawColor(...DARK_BORDER);
      doc.setLineWidth(0.3);
      doc.line(margin, 12.2, pageWidth - margin, 12.2);
    }

    // Bottom footer strip on every page
    const footerY = pageHeight - 6.5;
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.line(margin, footerY - 3.5, pageWidth - margin, footerY - 3.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED_TEXT);
    doc.text(`${bizName}  •  Official BizERP Report`, margin, footerY);

    if (i < totalPages) {
      doc.setFont('helvetica', 'bolditalic');
      doc.setFontSize(8);
      doc.setTextColor(...NAVY);
      doc.text('Continued on next page  >>>', pageWidth / 2, footerY, {
        align: 'center',
      });
    } else if (totalPages > 1) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(...MUTED_TEXT);
      doc.text('*** End of Report ***', pageWidth / 2, footerY, {
        align: 'center',
      });
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(...NAVY);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, footerY, {
      align: 'right',
    });
  }

  const rawLogoForWm = biz?.logo || logoSrc || '';
  const watermarkAsset =
    getCachedThemeWatermark(rawLogoForWm) ||
    getCachedThemeWatermark(logoSrc) ||
    (biz?.watermarkDataUrl
      ? {
          dataUrl: biz.watermarkDataUrl,
          width: biz.watermarkWidth || 200,
          height: biz.watermarkHeight || 200,
        }
      : null);
  drawJsPdfWatermarkOnAllPages(doc, watermarkAsset);

  doc.save(`${fileName.replace(/\s+/g, '_')}.pdf`);
}
