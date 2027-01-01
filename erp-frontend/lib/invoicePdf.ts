'use client';

import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { drawJsPdfWatermarkOnAllPages, prepareThemeWatermarkPng } from './pdfWatermark';
import { getPrintBillTheme } from './printThemes';
import { normalizeStampStyle, renderRubberStampPng } from './rubberStamp';
import { applyBusinessWhatsAppTemplate } from './whatsappTemplates';

export const SHARE_COPY_TYPES = [
  'Original Copy',
  'Duplicate Copy',
  '1st Copy',
  '2nd Copy',
  'Extra Copy',
] as const;

export type ShareCopyType = (typeof SHARE_COPY_TYPES)[number];
export type ShareDocKind = 'invoice' | 'quotation';

export function formatWhatsAppPhone(rawMobile?: string): string {
  const digits = String(rawMobile || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits;
}

function buildCopyLink(
  kind: ShareDocKind,
  docRecord: any,
  originUrl?: string,
  copyType: string = 'Original Copy'
): string {
  const baseOrigin =
    originUrl ||
    (typeof window !== 'undefined' ? window.location.origin : 'https://bizerp-frontend.vercel.app');
  const token =
    docRecord?.shareTokens?.[copyType] ||
    (copyType === 'Original Copy' ? docRecord?.shareToken : '') ||
    '';
  if (!docRecord?._id || !token) return '';
  return `${baseOrigin}/view/${kind}/${docRecord._id}?token=${encodeURIComponent(token)}&copy=${encodeURIComponent(
    copyType
  )}`;
}

export function buildInvoiceWhatsAppMessage(
  invoice: any,
  business: any,
  originUrl?: string,
  copyType: string = 'Original Copy'
): string {
  const bizName = business?.businessName || business?.name || 'JAMCO HOME DECOR';
  const bizPhone = business?.mobile || business?.phone || '';
  const custName = invoice?.customerSnapshot?.name || 'Customer';
  const invNo = invoice?.invoiceNumber || 'Invoice';
  const invDate = invoice?.invoiceDate
    ? new Date(invoice.invoiceDate).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
    : '';

  const grandTotal = Number(invoice?.grandTotal || 0);
  const received = Number(invoice?.amountReceived || 0);
  const balance = Number(invoice?.balance ?? Math.max(0, grandTotal - received));
  const statusLabel =
    invoice?.status === 'paid' || balance <= 0.01
      ? 'PAID'
      : invoice?.status === 'partial'
      ? 'PARTIAL'
      : 'UNPAID';

  const items: any[] = Array.isArray(invoice?.lineItems) ? invoice.lineItems : [];
  const itemLines = items.slice(0, 5).map((item, idx) => {
    const name = item?.printName || item?.productId?.printName || item?.productName || 'Item';
    const amt =
      Number(item?.taxableAmount || 0) + Number(item?.cgst || 0) + Number(item?.sgst || 0) + Number(item?.igst || 0) ||
      Number(item?.quantity || 0) * Number(item?.rate || 0);
    return `${idx + 1}. ${name} (${item?.quantity || 0} ${item?.unit || 'Nos'}) - ₹${amt.toFixed(2)}`;
  });
  if (items.length > 5) {
    itemLines.push(`...and ${items.length - 5} more item(s)`);
  }

  const lines: string[] = [
    `Hello *${custName}*,`,
    '',
    `Please find your Invoice details (${copyType}) from *${bizName}*:`,
    `• *Invoice No:* ${invNo}`,
    ...(invDate ? [`• *Date:* ${invDate}`] : []),
    `• *Total Amount:* ₹${grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
    `• *Received:* ₹${received.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
    `• *Balance Due:* ₹${balance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (${statusLabel})`,
  ];

  if (itemLines.length > 0) {
    lines.push('', '*Items Summary:*', ...itemLines);
  }

  const upiId = business?.bankDetails?.upiId;
  if (balance > 0.01 && upiId) {
    lines.push('', `*UPI Payment ID:* ${upiId}`);
  }

  const viewUrl = buildCopyLink('invoice', invoice, originUrl, copyType);
  if (viewUrl) {
    lines.push('', `View / Download Invoice PDF:`, viewUrl);
  }

  lines.push('', `Thank you for your business!${bizPhone ? `\nPh: ${bizPhone}` : ''}`);
  const defaultMessage = lines.join('\n');
  const fmtCurrency = (n: number) =>
    `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return applyBusinessWhatsAppTemplate({
    docKey: 'invoice',
    business,
    defaultMessage,
    vars: {
      customerName: custName,
      businessName: bizName,
      docNo: invNo,
      docType: 'Invoice',
      date: invDate,
      amount: fmtCurrency(grandTotal),
      received: fmtCurrency(received),
      balance: fmtCurrency(balance),
      status: statusLabel,
      upiId: upiId || '',
      link: viewUrl || '',
      phone: bizPhone,
    },
  });
}

export function buildQuotationWhatsAppMessage(
  quotation: any,
  business: any,
  originUrl?: string,
  copyType: string = 'Original Copy'
): string {
  const bizName = business?.businessName || business?.name || 'JAMCO HOME DECOR';
  const bizPhone = business?.mobile || business?.phone || '';
  const custName = quotation?.customerSnapshot?.name || 'Customer';
  const qNo = quotation?.quotationNumber || 'Quotation';
  const qDate = quotation?.quotationDate
    ? new Date(quotation.quotationDate).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
    : '';
  const validTill = quotation?.dueDate
    ? new Date(quotation.dueDate).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
    : '';
  const grandTotal = Number(quotation?.grandTotal || 0);

  const items: any[] = Array.isArray(quotation?.lineItems) ? quotation.lineItems : [];
  const itemLines = items.slice(0, 5).map((item, idx) => {
    const name = item?.printName || item?.productId?.printName || item?.productName || 'Item';
    const amt =
      Number(item?.taxableAmount || 0) + Number(item?.cgst || 0) + Number(item?.sgst || 0) + Number(item?.igst || 0) ||
      Number(item?.quantity || 0) * Number(item?.rate || 0);
    return `${idx + 1}. ${name} (${item?.quantity || 0} ${item?.unit || 'Nos'}) - ₹${amt.toFixed(2)}`;
  });
  if (items.length > 5) {
    itemLines.push(`...and ${items.length - 5} more item(s)`);
  }

  const lines: string[] = [
    `Hello *${custName}*,`,
    '',
    `Please find your Quotation / Estimate details (${copyType}) from *${bizName}*:`,
    `• *Quotation No:* ${qNo}`,
    ...(qDate ? [`• *Date:* ${qDate}`] : []),
    ...(validTill ? [`• *Valid Till:* ${validTill}`] : []),
    `• *Estimated Total:* ₹${grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
  ];

  if (itemLines.length > 0) {
    lines.push('', '*Items Summary:*', ...itemLines);
  }

  const viewUrl = buildCopyLink('quotation', quotation, originUrl, copyType);
  if (viewUrl) {
    lines.push('', `View / Download Quotation PDF:`, viewUrl);
  }

  lines.push('', `Thank you for your business!${bizPhone ? `\nPh: ${bizPhone}` : ''}`);
  const defaultMessage = lines.join('\n');
  const fmtCurrency = (n: number) =>
    `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return applyBusinessWhatsAppTemplate({
    docKey: 'quotation',
    business,
    defaultMessage,
    vars: {
      customerName: custName,
      businessName: bizName,
      docNo: qNo,
      docType: 'Quotation',
      date: qDate,
      amount: fmtCurrency(grandTotal),
      received: '₹0.00',
      balance: fmtCurrency(grandTotal),
      upiId: business?.bankDetails?.upiId || '',
      link: viewUrl || '',
      phone: bizPhone,
    },
  });
}

export interface GeneratedInvoicePdf {
  blob: Blob;
  file: File;
  filename: string;
  sizeKb: number;
  download: () => void;
}

export interface InvoicePdfOptions {
  copyType?: string;
  showDescription?: boolean;
  printColor?: string;
  stampStyle?: string;
  stampColor?: string;
}

type RgbTuple = [number, number, number];

function hexToRgb(hex: string, fallback: RgbTuple): RgbTuple {
  const clean = String(hex || '').replace('#', '').trim();
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return [r, g, b];
    }
  }
  return fallback;
}

function pdfSafeText(val: unknown): string {
  return String(val ?? '')
    .replace(/₹/g, 'Rs.')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"');
}

function getItemTitle(item: any): string {
  const pName =
    typeof item?.printName === 'string' && item.printName.trim()
      ? item.printName.trim()
      : typeof item?.productId?.printName === 'string' && item.productId.printName.trim()
      ? item.productId.printName.trim()
      : '';
  return pName || item?.productName || '';
}

function numberToWords(num: number): string {
  const a = [
    '', 'One ', 'Two ', 'Three ', 'Four ', 'Five ', 'Six ', 'Seven ', 'Eight ', 'Nine ',
    'Ten ', 'Eleven ', 'Twelve ', 'Thirteen ', 'Fourteen ', 'Fifteen ', 'Sixteen ',
    'Seventeen ', 'Eighteen ', 'Nineteen ',
  ];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const parsed = Number(String(num).replace(/[, ]/g, ''));
  if (!Number.isFinite(parsed)) return 'Not a Number';
  let n = Math.trunc(parsed);
  if (n === 0) return 'Zero';

  let str = '';
  if (n > 9999999) {
    str += numberToWords(Math.floor(n / 10000000)) + 'Crore ';
    n %= 10000000;
  }
  if (n > 99999) {
    str += numberToWords(Math.floor(n / 100000)) + 'Lakh ';
    n %= 100000;
  }
  if (n > 999) {
    str += numberToWords(Math.floor(n / 1000)) + 'Thousand ';
    n %= 1000;
  }
  if (n > 99) {
    str += a[Math.floor(n / 100)] + 'Hundred ';
    n %= 100;
  }
  if (n > 0) {
    if (n < 20) str += a[n];
    else {
      str += b[Math.floor(n / 10)] + ' ';
      if (n % 10 > 0) str += a[n % 10];
    }
  }
  return str.trim();
}

interface LoadedPngAsset {
  dataUrl: string;
  width: number;
  height: number;
}

async function loadImageAsPng(url?: string, timeoutMs = 2500): Promise<LoadedPngAsset | null> {
  if (!url || typeof window === 'undefined') return null;
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val: LoadedPngAsset | null) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };

    const timer = setTimeout(() => finish(null), timeoutMs);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      clearTimeout(timer);
      try {
        const natW = img.naturalWidth || img.width || 100;
        const natH = img.naturalHeight || img.height || 100;
        const maxDim = 480;
        const scale = Math.min(1, maxDim / Math.max(natW, natH));
        const cw = Math.max(1, Math.round(natW * scale));
        const ch = Math.max(1, Math.round(natH * scale));
        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (!ctx) return finish(null);
        ctx.clearRect(0, 0, cw, ch);
        ctx.drawImage(img, 0, 0, cw, ch);
        finish({ dataUrl: canvas.toDataURL('image/png'), width: cw, height: ch });
      } catch {
        finish(null);
      }
    };
    img.onerror = () => {
      clearTimeout(timer);
      finish(null);
    };
    img.src = url;
  });
}

/**
 * Generates a print-grade pure-vector A4 PDF matching the exact BizERP Invoice or Quotation layout,
 * color theme, logo, UPI QR code (invoice), vertical column borders, and centered watermark.
 */
export async function generateOfficialDocumentPdf(
  docKind: ShareDocKind,
  docRecord: any,
  business: any,
  options: InvoicePdfOptions = {}
): Promise<GeneratedInvoicePdf> {
  const isQuotation = docKind === 'quotation';
  const invoice = docRecord;
  const copyType = options.copyType || 'Original Copy';
  const showDescription =
    options.showDescription !== undefined ? options.showDescription : Boolean(invoice?.printDescription);
  const theme = getPrintBillTheme(options.printColor || business?.printColorTheme || 'classic-navy');

  const headingRgb = hexToRgb(theme.heading, [30, 58, 138]);
  const softBgRgb = hexToRgb(theme.softBg, [239, 246, 255]);
  const totalBgRgb = hexToRgb(theme.totalBg, [219, 234, 254]);
  const borderRgb = hexToRgb(theme.border, [31, 41, 55]);
  const subtleBorderRgb = hexToRgb(theme.subtleBorder, [209, 213, 219]);
  const darkTextRgb: RgbTuple = [31, 41, 55];
  const mutedTextRgb: RgbTuple = [75, 85, 99];

  const isInterState = Boolean(invoice?.isInterState);
  const typeVal = isQuotation ? invoice?.quotationType : invoice?.invoiceType;
  const isNonGst = typeVal?.toUpperCase() === 'NON-GST' || typeVal === 'Bill of Supply';

  const lineItems: any[] = Array.isArray(invoice?.lineItems) ? invoice.lineItems : [];
  const totalTaxable = Number(invoice?.totalTaxableAmount || 0);
  const totalGst = Number(invoice?.totalGST || 0);
  const totalCgst = Number(invoice?.totalCGST || 0);
  const totalSgst = Number(invoice?.totalSGST || 0);
  const totalIgst = Number(invoice?.totalIGST || 0);
  const subtotal = Number(invoice?.subtotal || 0);
  const totalDiscount = Number(invoice?.totalDiscount || 0) + Number(invoice?.discountAmount || 0);
  const shippingCharge = Number(invoice?.shippingCharge || 0);
  const grandTotal = Number(invoice?.grandTotal || 0);
  const roundOffVal =
    invoice?.roundOff !== undefined
      ? Number(invoice.roundOff)
      : grandTotal - (totalTaxable + totalGst + shippingCharge - Number(invoice?.discountAmount || 0));

  const upiId = business?.bankDetails?.upiId;
  const qrUrl =
    !isQuotation && upiId
      ? `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(
          `upi://pay?pa=${upiId}&pn=${business?.ownerName || business?.businessName || ''}&am=${grandTotal.toFixed(
            2
          )}&cu=INR`
        )}`
      : undefined;

  const effectivePrintColor = options.printColor || business?.printColorTheme || 'classic-navy';
  const effectiveStampStyle = normalizeStampStyle(options.stampStyle ?? business?.stampStyle);
  const effectiveStampColor = options.stampColor ?? business?.stampColor ?? 'navy';

  const [logoAsset, qrAsset, watermarkAsset] = await Promise.all([
    loadImageAsPng(business?.logo),
    loadImageAsPng(qrUrl),
    prepareThemeWatermarkPng(business?.logo),
  ]);

  const stampAsset = await renderRubberStampPng({
    business,
    stampStyle: effectiveStampStyle,
    stampColor: effectiveStampColor,
    printColor: effectivePrintColor,
    logoDataUrl: logoAsset?.dataUrl || null,
  });

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageW = 210;
  const x0 = 10;
  const xEnd = 200;
  const contentW = xEnd - x0; // 190mm
  const yTop = 10;
  const yBottom = 285; // 2mm space below for tagline at 289.5

  const drawOuterFrame = () => {
    doc.setDrawColor(...borderRgb);
    doc.setLineWidth(0.45);
    doc.rect(x0, yTop, contentW, yBottom - yTop);
  };

  drawOuterFrame();

  // ── 1. HEADER SECTION ──
  const pad = 2.5;
  const logoBox = 18;
  const hasLogo = Boolean(logoAsset);
  const bizTextX = hasLogo ? x0 + pad + logoBox + 3 : x0 + pad;
  const titleStr = isQuotation
    ? 'QUOTATION / ESTIMATE'
    : isNonGst
    ? 'RETAIL INVOICE'
    : 'TAX INVOICE';

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isQuotation ? 12.5 : 14);
  const titleW = doc.getTextWidth(titleStr);
  const bizMaxW = Math.max(55, xEnd - pad - titleW - 8 - bizTextX);

  const bizName = pdfSafeText(business?.businessName || business?.name || 'BIZERP').toUpperCase();
  const street = pdfSafeText(business?.address?.street || '').toUpperCase();
  const stateCode =
    business?.gstin && business.gstin.length >= 2 ? ` (${business.gstin.substring(0, 2)})` : '';
  const cityLine = pdfSafeText(
    `${business?.address?.city || ''}, ${business?.address?.state || ''}${stateCode} ${
      business?.address?.pinCode || ''
    }`
  )
    .replace(/^,\s*/, '')
    .trim()
    .toUpperCase();
  const phoneLine = `Ph: ${pdfSafeText(business?.mobile || business?.phone || '')}`;

  doc.setFontSize(14.5);
  const bizNameLines: string[] = doc.splitTextToSize(bizName, bizMaxW);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  const streetLines: string[] = street ? doc.splitTextToSize(street, bizMaxW) : [];
  const cityLines: string[] = cityLine ? doc.splitTextToSize(cityLine, bizMaxW) : [];

  const leftHeaderH =
    pad +
    bizNameLines.length * 5.2 +
    streetLines.length * 3.3 +
    cityLines.length * 3.3 +
    4.5 +
    pad;
  const rightHeaderH =
    pad + 6 + 4 + (business?.gstin ? 4 : 0) + (business?.pan ? 4 : 0) + pad;
  const headerH = Math.max(hasLogo ? logoBox + pad * 2 : 22, leftHeaderH, rightHeaderH);
  const headerBottomY = yTop + headerH;

  if (logoAsset) {
    const scale = Math.min(logoBox / logoAsset.width, logoBox / logoAsset.height);
    const drawW = logoAsset.width * scale;
    const drawH = logoAsset.height * scale;
    const lx = x0 + pad + (logoBox - drawW) / 2;
    const ly = yTop + (headerH - drawH) / 2;
    try {
      doc.addImage(logoAsset.dataUrl, 'PNG', lx, ly, drawW, drawH, 'inv_logo', 'FAST');
    } catch {
      // ignore invalid image
    }
  }

  let cy = yTop + pad + 4.4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14.5);
  doc.setTextColor(...headingRgb);
  bizNameLines.forEach((line) => {
    doc.text(line, bizTextX, cy);
    cy += 5.2;
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(55, 65, 81);
  streetLines.forEach((line) => {
    doc.text(line, bizTextX, cy);
    cy += 3.3;
  });
  cityLines.forEach((line) => {
    doc.text(line, bizTextX, cy);
    cy += 3.3;
  });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(phoneLine, bizTextX, cy + 0.8);

  // Right header block
  let ry = yTop + pad + 4.6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isQuotation ? 12.2 : 13.5);
  doc.setTextColor(...headingRgb);
  doc.text(titleStr, xEnd - pad, ry, { align: 'right' });
  doc.setDrawColor(...borderRgb);
  doc.setLineWidth(0.45);
  doc.line(xEnd - pad - titleW, ry + 1.2, xEnd - pad, ry + 1.2);
  ry += 5.2;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(17, 24, 39);
  doc.text(
    isQuotation ? `${pdfSafeText(copyType)} • Not a Tax Invoice` : pdfSafeText(copyType),
    xEnd - pad,
    ry,
    { align: 'right' }
  );
  ry += 4.2;

  doc.setFontSize(8);
  doc.setTextColor(55, 65, 81);
  if (business?.gstin && (!isQuotation || !isNonGst)) {
    doc.text(`GSTIN: ${pdfSafeText(business.gstin)}`, xEnd - pad, ry, { align: 'right' });
    ry += 3.8;
  }
  if (business?.pan) {
    doc.text(`PAN: ${pdfSafeText(business.pan)}`, xEnd - pad, ry, { align: 'right' });
  }

  doc.setDrawColor(...borderRgb);
  doc.setLineWidth(0.45);
  doc.line(x0, headerBottomY, xEnd, headerBottomY);

  // ── 2. META INFO GRID (50 / 50 SPLIT) ──
  const xMid = x0 + contentW / 2; // 105
  const drawMetaRows = (
    startX: number,
    colW: number,
    labelW: number,
    heading: string,
    rows: Array<{ label: string; value: string }>
  ): number => {
    let my = headerBottomY + 4.3;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(...headingRgb);
    doc.text(heading, startX + pad, my);

    doc.setDrawColor(...subtleBorderRgb);
    doc.setLineWidth(0.2);
    doc.line(startX + pad, my + 1.2, startX + colW - pad, my + 1.2);
    my += 4.5;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.3);
    doc.setTextColor(...darkTextRgb);
    const valX = startX + pad + labelW;
    const valW = colW - pad * 2 - labelW;

    rows.forEach((row) => {
      doc.text(row.label, startX + pad, my);
      const wrapped: string[] = doc.splitTextToSize(`: ${pdfSafeText(row.value)}`, valW);
      wrapped.forEach((wLine, wIdx) => {
        doc.text(wLine, valX, my + wIdx * 3.3);
      });
      my += Math.max(1, wrapped.length) * 3.4 + 0.3;
    });
    return my + 1;
  };

  const custStateCode =
    invoice?.customerSnapshot?.gstin && invoice.customerSnapshot.gstin.length >= 2
      ? ` (${invoice.customerSnapshot.gstin.substring(0, 2)})`
      : '';
  const billToRows: Array<{ label: string; value: string }> = [
    { label: 'Name', value: String(invoice?.customerSnapshot?.name || '').toUpperCase() },
    { label: 'Address', value: String(invoice?.customerSnapshot?.address || 'N/A').toUpperCase() },
    ...(invoice?.shippingAddress
      ? [{ label: 'Shipped To', value: String(invoice.shippingAddress).toUpperCase() }]
      : []),
    {
      label: 'Contact',
      value: invoice?.customerSnapshot?.mobile || invoice?.contactNo || 'N/A',
    },
    ...(!isNonGst ? [{ label: 'GSTIN', value: invoice?.customerSnapshot?.gstin || 'N/A' }] : []),
    { label: 'State', value: `${String(invoice?.placeOfSupply || 'N/A').toUpperCase()}${custStateCode}` },
  ];

  const docDateRaw = isQuotation ? invoice?.quotationDate : invoice?.invoiceDate;
  const invDateStr = docDateRaw ? new Date(docDateRaw).toLocaleDateString('en-GB') : '';
  const validTillStr =
    isQuotation && invoice?.dueDate ? new Date(invoice.dueDate).toLocaleDateString('en-GB') : '';
  const payHistStr =
    !isQuotation && Array.isArray(invoice?.paymentHistory) && invoice.paymentHistory.length > 0
      ? invoice.paymentHistory
          .map(
            (p: any) =>
              `${new Date(p.date).toLocaleDateString('en-GB')} - ${p.mode}${
                p.bankId?.bankName ? ` (${p.bankId.bankName})` : ''
              } - Rs.${p.amount}`
          )
          .join('\n  ')
      : '';

  const invDetailRows: Array<{ label: string; value: string }> = isQuotation
    ? [
        { label: 'Quotation No.', value: invoice?.quotationNumber || '' },
        { label: 'Quotation Date', value: invDateStr },
        ...(validTillStr ? [{ label: 'Valid Till', value: validTillStr }] : []),
        { label: 'Payment Mode', value: invoice?.paymentMode || 'N/A' },
        ...(invoice?.deliveryTerms ? [{ label: 'Transport', value: invoice.deliveryTerms }] : []),
      ]
    : [
        { label: 'Invoice No.', value: invoice?.invoiceNumber || '' },
        { label: 'Invoice Date', value: invDateStr },
        { label: 'Payment Mode', value: invoice?.paymentMode || '' },
        { label: 'Reverse Charge', value: invoice?.isReverseCharge ? 'YES' : 'NO' },
        { label: 'Transport', value: invoice?.deliveryTerms || 'N/A' },
        ...(invoice?.txnId ? [{ label: 'Transaction ID', value: invoice.txnId }] : []),
        ...(invoice?.deliveryRemarks ? [{ label: 'Delivery Note', value: invoice.deliveryRemarks }] : []),
        ...(payHistStr ? [{ label: 'Payment Hist.', value: payHistStr }] : []),
      ];

  const leftMetaEnd = drawMetaRows(
    x0,
    contentW / 2,
    17,
    isQuotation ? 'Customer Detail' : 'Billed To (Customer Detail)',
    billToRows
  );
  const rightMetaEnd = drawMetaRows(
    xMid,
    contentW / 2,
    24,
    isQuotation ? 'Quotation Details' : 'Invoice Details',
    invDetailRows
  );
  const metaBottomY = Math.max(leftMetaEnd, rightMetaEnd);

  doc.setDrawColor(...borderRgb);
  doc.setLineWidth(0.45);
  doc.line(xMid, headerBottomY, xMid, metaBottomY);
  doc.line(x0, metaBottomY, xEnd, metaBottomY);

  // ── 3. PRE-MEASURE FOOTER HEIGHT ──
  const leftFooterW = contentW * 0.65; // 123.5mm
  const rightFooterW = contentW - leftFooterW; // 66.5mm
  const xFooterSplit = x0 + leftFooterW;

  const wordsText = `Rupees ${numberToWords(Math.round(grandTotal))} Only`.toUpperCase();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  const wordsLines: string[] = doc.splitTextToSize(wordsText, leftFooterW - 42);
  const wordsBarH = Math.max(6.2, wordsLines.length * 3.3 + 2.6);

  const bankColW = leftFooterW * 0.7;
  const bankH = 26;

  const tAndC = pdfSafeText(
    invoice?.termsAndConditions ||
      business?.termsAndConditions ||
      '1. Any complaint regarding goods should be made within 24 hrs from the Receipt.\n2. Interest will be charged @ 18% p.a. on invoice amount including GST amount.\n3. Goods once sold will not be taken back.'
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.4);
  const tcLines: string[] = doc.splitTextToSize(tAndC, leftFooterW - 5);
  const tcH = Math.max(16, 6 + tcLines.length * 2.8 + 2);
  const leftFooterTotalH = wordsBarH + bankH + tcH;

  const summaryRows: Array<{ label: string; value: string; isRed?: boolean }> = [
    {
      label: isNonGst ? 'Subtotal :' : 'Taxable Amount :',
      value: (isNonGst ? subtotal : totalTaxable).toFixed(2),
    },
    ...(isNonGst
      ? []
      : isInterState
      ? [{ label: 'IGST Amt :', value: totalIgst.toFixed(2) }]
      : [
          { label: 'CGST Amt :', value: totalCgst.toFixed(2) },
          { label: 'SGST Amt :', value: totalSgst.toFixed(2) },
        ]),
    { label: 'Discount :', value: `-${totalDiscount.toFixed(2)}`, isRed: true },
    { label: 'Shipping / Freight :', value: shippingCharge.toFixed(2) },
    { label: 'Round off :', value: roundOffVal.toFixed(2) },
  ];

  const summaryHeaderH = 5.5;
  const summaryRowH = 4.6;
  const totalAmountBarH = 6.5;
  const signatoryMinH = stampAsset ? 23 : 16;
  const rightFooterTotalH =
    summaryHeaderH + summaryRows.length * summaryRowH + totalAmountBarH + signatoryMinH;

  const footerH = Math.max(52, leftFooterTotalH, rightFooterTotalH);
  const footerTopAnchorY = yBottom - footerH;

  // ── 4. ITEMS TABLE (autoTable with exact column percentages) ──
  const totalQtySum = lineItems.reduce((s: number, i: any) => s + Number(i.quantity || 0), 0);

  const colWidths = isNonGst
    ? [7.6, 114, 22.8, 22.8, 22.8] // 4%, 60%, 12%, 12%, 12%
    : [7.6, 60.8, 19, 15.2, 19, 22.8, 11.4, 11.4, 22.8]; // 4%, 32%, 10%, 8%, 10%, 12%, 6%, 6%, 12%

  const head: any[] = isNonGst
    ? [[
        { content: 'Sr', styles: { halign: 'center' } },
        { content: 'Product / Service Description', styles: { halign: 'left' } },
        { content: 'Qty', styles: { halign: 'center' } },
        { content: 'Rate', styles: { halign: 'center' } },
        { content: 'Total', styles: { halign: 'center' } },
      ]]
    : [
        [
          { content: 'Sr', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
          { content: 'Product / Service Description', rowSpan: 2, styles: { halign: 'left', valign: 'middle' } },
          { content: 'HSN/SAC', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
          { content: 'Qty', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
          { content: 'Rate', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
          { content: 'Taxable', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
          { content: 'GST', colSpan: 2, styles: { halign: 'center', valign: 'middle' } },
          { content: 'Total', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
        ],
        [
          { content: '%', styles: { halign: 'center', valign: 'middle' } },
          { content: 'Amt', styles: { halign: 'center', valign: 'middle' } },
        ],
      ];

  const bodyRows: any[] = lineItems.map((item: any, idx: number) => {
    const title = pdfSafeText(getItemTitle(item)).toUpperCase();
    const desc =
      showDescription && item?.description ? `\n${pdfSafeText(item.description).toUpperCase()}` : '';
    const itemCell = `${title}${desc}`;
    const qtyStr = `${item?.quantity ?? 0} ${pdfSafeText(item?.unit || '')}`.trim();
    const rateStr = Number(item?.rate || 0).toFixed(3);
    const taxable = Number(item?.taxableAmount || 0);
    const taxAmt = Number(item?.cgst || 0) + Number(item?.sgst || 0) + Number(item?.igst || 0);
    const totalAmt = isNonGst
      ? Number(item?.quantity || 0) * Number(item?.rate || 0)
      : taxable + taxAmt;

    if (isNonGst) {
      return [idx + 1, itemCell, qtyStr, rateStr, totalAmt.toFixed(2)];
    }
    return [
      idx + 1,
      itemCell,
      pdfSafeText(item?.hsnCode || '-'),
      qtyStr,
      rateStr,
      taxable.toFixed(2),
      `${Number(item?.gstRate || 0)}%`,
      taxAmt.toFixed(2),
      totalAmt.toFixed(2),
    ];
  });

  // Sub-Total row
  const subTotalStyle = {
    fillColor: softBgRgb,
    textColor: headingRgb,
    fontStyle: 'bold' as const,
  };

  if (isNonGst) {
    bodyRows.push([
      { content: '', styles: subTotalStyle },
      { content: 'Sub-Total:', styles: { ...subTotalStyle, halign: 'right' } },
      { content: String(totalQtySum), styles: { ...subTotalStyle, halign: 'center' } },
      { content: '', styles: subTotalStyle },
      { content: subtotal.toFixed(2), styles: { ...subTotalStyle, halign: 'right' } },
    ]);
  } else {
    bodyRows.push([
      { content: '', styles: subTotalStyle },
      { content: 'Sub-Total:', styles: { ...subTotalStyle, halign: 'right' } },
      { content: '', styles: subTotalStyle },
      { content: String(totalQtySum), styles: { ...subTotalStyle, halign: 'center' } },
      { content: '', styles: subTotalStyle },
      { content: totalTaxable.toFixed(2), styles: { ...subTotalStyle, halign: 'right' } },
      { content: '', styles: subTotalStyle },
      { content: totalGst.toFixed(2), styles: { ...subTotalStyle, halign: 'right' } },
      { content: (totalTaxable + totalGst).toFixed(2), styles: { ...subTotalStyle, halign: 'right' } },
    ]);
  }

  const columnStyles: Record<number, any> = {};
  colWidths.forEach((w, idx) => {
    columnStyles[idx] = { cellWidth: w };
  });
  if (isNonGst) {
    columnStyles[0].halign = 'center';
    columnStyles[1].halign = 'left';
    columnStyles[2].halign = 'center';
    columnStyles[3].halign = 'right';
    columnStyles[4].halign = 'right';
  } else {
    columnStyles[0].halign = 'center';
    columnStyles[1].halign = 'left';
    columnStyles[2].halign = 'center';
    columnStyles[3].halign = 'center';
    columnStyles[4].halign = 'right';
    columnStyles[5].halign = 'right';
    columnStyles[6].halign = 'center';
    columnStyles[7].halign = 'right';
    columnStyles[8].halign = 'right';
  }

  autoTable(doc, {
    startY: metaBottomY,
    margin: { top: yTop, left: x0, right: pageW - xEnd, bottom: 297 - yBottom + 2 },
    head,
    body: bodyRows,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.4,
      fontStyle: 'bold',
      textColor: darkTextRgb,
      lineColor: borderRgb,
      lineWidth: 0.35,
      cellPadding: { top: 1.5, bottom: 1.5, left: 1.5, right: 1.5 },
      valign: 'top',
    },
    headStyles: {
      fillColor: softBgRgb,
      textColor: headingRgb,
      fontStyle: 'bold',
      fontSize: 7.5,
      lineColor: borderRgb,
      lineWidth: 0.4,
    },
    alternateRowStyles: { fillColor: [255, 255, 255] },
    columnStyles,
    didDrawPage: () => {
      drawOuterFrame();
    },
  });

  let tableFinalY = Number((doc as any).lastAutoTable?.finalY || metaBottomY);

  // Check if footer fits on current page; otherwise add a continuation page cleanly
  if (tableFinalY > footerTopAnchorY) {
    doc.addPage();
    drawOuterFrame();
    tableFinalY = yTop;
  }

  // Draw crisp vertical column dividers down to footerTopAnchorY (tall-box aesthetic)
  if (tableFinalY < footerTopAnchorY) {
    doc.setDrawColor(...borderRgb);
    doc.setLineWidth(0.35);
    let runX = x0;
    for (let i = 0; i < colWidths.length - 1; i++) {
      runX += colWidths[i];
      doc.line(runX, tableFinalY, runX, footerTopAnchorY);
    }
  }

  // ── 5. FOOTER BOX (65% LEFT / 35% RIGHT) ──
  const fy = footerTopAnchorY;
  doc.setDrawColor(...borderRgb);
  doc.setLineWidth(0.45);
  doc.line(x0, fy, xEnd, fy);
  doc.line(xFooterSplit, fy, xFooterSplit, yBottom);

  // Left Footer - Words bar
  doc.setFillColor(...softBgRgb);
  doc.rect(x0, fy, leftFooterW, wordsBarH, 'F');
  doc.setDrawColor(...borderRgb);
  doc.setLineWidth(0.4);
  doc.line(x0, fy + wordsBarH, xFooterSplit, fy + wordsBarH);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(...headingRgb);
  doc.text(isQuotation ? 'Quotation Total in Words:' : 'Invoice Total in Words:', x0 + 2, fy + 4);
  doc.setFont('helvetica', 'bolditalic');
  doc.text(wordsLines, xFooterSplit - 2, fy + 4, { align: 'right' });

  // Left Footer - Bank Details & UPI QR
  const bankTopY = fy + wordsBarH;
  const actualTcH = Math.max(16, tcH);
  const actualBankH = yBottom - bankTopY - actualTcH;
  const xBankSplit = x0 + bankColW;

  doc.setDrawColor(...borderRgb);
  doc.setLineWidth(0.4);
  doc.line(xBankSplit, bankTopY, xBankSplit, bankTopY + actualBankH);
  doc.line(x0, bankTopY + actualBankH, xFooterSplit, bankTopY + actualBankH);

  let by = bankTopY + 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.3);
  doc.setTextColor(...headingRgb);
  doc.text('OUR BANK DETAILS', x0 + 2, by);
  doc.setDrawColor(...subtleBorderRgb);
  doc.setLineWidth(0.2);
  doc.line(x0 + 2, by + 1, xBankSplit - 2, by + 1);
  by += 4.3;

  const bankRows = [
    ['Bank Name', business?.bankDetails?.bankName || 'N/A'],
    ['A/C Number', business?.bankDetails?.accountNumber || 'N/A'],
    ['IFSC Code', business?.bankDetails?.ifsc || 'N/A'],
    ['Branch', business?.bankDetails?.branch || 'N/A'],
    ['UPI ID', upiId || 'N/A'],
  ];
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(...darkTextRgb);
  bankRows.forEach(([lbl, val]) => {
    doc.text(lbl, x0 + 2, by);
    doc.text(`: ${pdfSafeText(val)}`, x0 + 22, by);
    by += 3.6;
  });

  // UPI QR Box
  if (upiId && qrAsset) {
    const qrAreaW = xFooterSplit - xBankSplit;
    const qrSize = Math.min(18, actualBankH - 6);
    const qx = xBankSplit + (qrAreaW - qrSize) / 2;
    const qy = bankTopY + Math.max(1.5, (actualBankH - qrSize - 4) / 2);
    try {
      doc.addImage(qrAsset.dataUrl, 'PNG', qx, qy, qrSize, qrSize, 'inv_qr', 'FAST');
    } catch {
      // ignore invalid QR image
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(...headingRgb);
    doc.text('Pay using UPI', xBankSplit + qrAreaW / 2, qy + qrSize + 3, { align: 'center' });
  }

  // Left Footer - T&C
  const tcTopY = bankTopY + actualBankH;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(...headingRgb);
  doc.text('TERMS & CONDITIONS / DECLARATION:', x0 + 2, tcTopY + 3.8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.3);
  doc.setTextColor(55, 65, 81);
  doc.text(tcLines, x0 + 2, tcTopY + 7.2);

  // Right Footer - Summary
  doc.setFillColor(...softBgRgb);
  doc.rect(xFooterSplit, fy, rightFooterW, summaryHeaderH, 'F');
  doc.setDrawColor(...borderRgb);
  doc.setLineWidth(0.45);
  doc.line(xFooterSplit, fy + summaryHeaderH, xEnd, fy + summaryHeaderH);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  doc.setTextColor(...headingRgb);
  doc.text('SUMMARY', xFooterSplit + 2, fy + 3.9);
  doc.text('AMOUNT', xEnd - 2, fy + 3.9, { align: 'right' });

  let sy = fy + summaryHeaderH;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  summaryRows.forEach((row, idx) => {
    const isLastSummary = idx === summaryRows.length - 1;
    doc.setTextColor(...darkTextRgb);
    doc.text(row.label, xFooterSplit + 2, sy + 3.3);
    if (row.isRed) {
      doc.setTextColor(220, 38, 38);
    } else {
      doc.setTextColor(...darkTextRgb);
    }
    doc.text(row.value, xEnd - 2, sy + 3.3, { align: 'right' });

    sy += summaryRowH;
    doc.setDrawColor(...(isLastSummary ? borderRgb : subtleBorderRgb));
    doc.setLineWidth(isLastSummary ? 0.45 : 0.2);
    doc.line(xFooterSplit, sy, xEnd, sy);
  });

  // Total Amount Highlight Row
  doc.setFillColor(...totalBgRgb);
  doc.rect(xFooterSplit, sy, rightFooterW, totalAmountBarH, 'F');
  doc.setDrawColor(...borderRgb);
  doc.setLineWidth(0.45);
  doc.line(xFooterSplit, sy + totalAmountBarH, xEnd, sy + totalAmountBarH);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(...headingRgb);
  doc.text('Total Amount :', xFooterSplit + 2, sy + 4.4);
  doc.text(grandTotal.toFixed(2), xEnd - 2, sy + 4.4, { align: 'right' });

  // Authorised Signatory + Optional Rubber Stamp
  const sigTopY = sy + totalAmountBarH;
  const sigMidX = xFooterSplit + rightFooterW / 2;
  const forLineY = sigTopY + 4;
  const authLabelY = yBottom - 2.2;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(...headingRgb);
  doc.text(`FOR, ${bizName}`, sigMidX, Math.min(authLabelY - (stampAsset ? 19 : 6), forLineY), {
    align: 'center',
    maxWidth: rightFooterW - 4,
  });

  if (stampAsset) {
    const availH = Math.max(12, authLabelY - forLineY - 3.5);
    const maxW = stampAsset.aspectRatio > 1.2 ? Math.min(34, rightFooterW - 10) : Math.min(20, availH);
    const drawH = Math.min(availH, maxW / stampAsset.aspectRatio);
    const drawW = drawH * stampAsset.aspectRatio;
    const stampX = sigMidX - drawW / 2;
    const stampY = forLineY + 1 + Math.max(0, (availH - drawH) / 2);
    try {
      doc.addImage(stampAsset.dataUrl, 'PNG', stampX, stampY, drawW, drawH, 'inv_stamp', 'FAST');
    } catch {
      // ignore invalid stamp image
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(107, 114, 128);
  doc.text('Authorised Signatory', sigMidX, authLabelY, { align: 'center' });

  // Redraw crisp outer frame on top of fills so edges stay solid
  drawOuterFrame();
  doc.setDrawColor(...borderRgb);
  doc.setLineWidth(0.45);
  doc.line(xFooterSplit, fy, xFooterSplit, yBottom);

  // ── 6. CENTERED THEME WATERMARK & FOOTER TAGLINE ON EVERY PAGE ──
  drawJsPdfWatermarkOnAllPages(doc, watermarkAsset);

  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.3);
    doc.setTextColor(...mutedTextRgb);
    doc.text(
      isQuotation
        ? 'This is a computer generated quotation - not a tax invoice.'
        : 'Thank You For Business With Us! | This is a computer generated invoice.',
      pageW / 2,
      289.5,
      { align: 'center' }
    );
  }

  const rawNum = isQuotation
    ? invoice?.quotationNumber || 'Quotation'
    : invoice?.invoiceNumber || 'Invoice';
  const safeInvNo = String(rawNum).replace(/[^a-zA-Z0-9_-]+/g, '_');
  const copySuffix =
    copyType && copyType !== 'Original Copy'
      ? `_${String(copyType).replace(/[^a-zA-Z0-9_-]+/g, '_')}`
      : '';
  const prefix = isQuotation ? 'Quotation' : 'Invoice';
  const filename = `${prefix}_${safeInvNo}${copySuffix}.pdf`;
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

export async function generateOfficialInvoicePdf(
  invoice: any,
  business: any,
  options: InvoicePdfOptions = {}
): Promise<GeneratedInvoicePdf> {
  return generateOfficialDocumentPdf('invoice', invoice, business, options);
}

export async function generateOfficialQuotationPdf(
  quotation: any,
  business: any,
  options: InvoicePdfOptions = {}
): Promise<GeneratedInvoicePdf> {
  return generateOfficialDocumentPdf('quotation', quotation, business, options);
}
