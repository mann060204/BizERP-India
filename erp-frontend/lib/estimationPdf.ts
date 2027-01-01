import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  CurtainRowComputed,
  CurtainSectionSummary,
  CurtainSettings,
  RomanBlindsRowComputed,
  RomanBlindsSectionSummary,
  RomanBlindsSettings,
  BLIND_TYPE_OPTIONS,
  BlindsRowComputed,
  BlindsSectionSummary,
  BlindsSettings,
  MattressRowComputed,
  MattressSectionSummary,
  MattressSettings,
  MosquitoRowComputed,
  MosquitoSectionSummary,
  MosquitoSettings,
} from './estimationCalculator';
import { getCachedBusinessProfile, fmtDate } from './report-export';
import {
  prepareThemeWatermarkPng,
  drawJsPdfWatermarkOnAllPages,
} from './pdfWatermark';
import { applyBusinessWhatsAppTemplate } from './whatsappTemplates';

export type EstimationSectionFilter =
  | 'all'
  | 'curtain'
  | 'roman'
  | 'blinds'
  | 'mattress'
  | 'mosquito';

const SECTION_FILE_LABELS: Record<EstimationSectionFilter, string> = {
  all: '',
  curtain: 'Curtain Estimate',
  roman: 'Roman Blinds',
  blinds: 'Blinds Estimate',
  mattress: 'Mattress Estimate',
  mosquito: 'Mosquito Net',
};

export function buildEstimationFileTitle(
  customerName?: string,
  estimateNumber?: string,
  sectionFilter: EstimationSectionFilter = 'all'
): string {
  const cleanCust = (customerName || 'Customer').trim().replace(/[<>:"/\\|?*]+/g, '').replace(/\s+/g, ' ');
  const cleanEst = (estimateNumber || 'DRAFT').trim().replace(/[<>:"/\\|?*]+/g, '');
  const secLabel = SECTION_FILE_LABELS[sectionFilter];
  return secLabel
    ? `${cleanCust} - ${cleanEst} - ${secLabel}`
    : `${cleanCust} - ${cleanEst}`;
}

export interface EstimationPdfPayload {
  businessName?: string;
  businessPhone?: string;
  businessAddress?: string;
  businessGstin?: string;
  businessPan?: string;
  businessLogo?: string;
  estimateNumber: string;
  estimateDate: string;
  validUntil?: string;
  status?: string;
  customerName: string;
  customerPhone?: string;
  customerAddress?: string;
  customerGstin?: string;
  curtainRows: CurtainRowComputed[];
  curtainSettings?: CurtainSettings;
  curtainSummary?: CurtainSectionSummary;
  romanRows?: RomanBlindsRowComputed[];
  romanSettings?: RomanBlindsSettings;
  romanSummary?: RomanBlindsSectionSummary;
  blindsRows: BlindsRowComputed[];
  blindsSettings?: BlindsSettings;
  blindsSummary?: BlindsSectionSummary;
  mattressRows: MattressRowComputed[];
  mattressSettings?: MattressSettings;
  mattressSummary?: MattressSectionSummary;
  mosquitoRows?: MosquitoRowComputed[];
  mosquitoSettings?: MosquitoSettings;
  mosquitoSummary?: MosquitoSectionSummary;
  curtainTotal: number;
  romanTotal?: number;
  blindsTotal: number;
  mattressTotal: number;
  mosquitoTotal?: number;
  grandTotal: number;
  sectionFilter?: EstimationSectionFilter;
  notes?: string;
  copyType?: string;
}

export interface GeneratedEstimationPdf {
  blob: Blob;
  file: File;
  filename: string;
  sizeKb: number;
  download: () => void;
}

// Color Palette matching Invoice / Purchase Bill Print & Ledger PDF
const NAVY: [number, number, number] = [30, 58, 138]; // #1E3A8A
const DARK_BORDER: [number, number, number] = [31, 41, 55]; // #1F2937
const ICE_BLUE_BG: [number, number, number] = [239, 246, 255]; // #EFF6FF
const ZEBRA_BG: [number, number, number] = [248, 250, 252]; // #F8FAFC
const BODY_TEXT: [number, number, number] = [17, 24, 39]; // #111827
const MUTED_TEXT: [number, number, number] = [75, 85, 99]; // #4B5563

const fmtCurrency = (v: number) =>
  `Rs. ${Number(v || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

function getInitials(name: string): string {
  const cleaned = String(name || '')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim();
  if (!cleaned) return 'BZ';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function drawMonogramBadge(
  doc: jsPDF,
  x: number,
  y: number,
  size: number,
  initials: string
) {
  doc.setFillColor(...NAVY);
  doc.setDrawColor(...DARK_BORDER);
  doc.setLineWidth(0.45);
  doc.roundedRect(x, y, size, size, 1.8, 1.8, 'FD');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(size >= 14 ? 11 : 9);
  doc.text(initials, x + size / 2, y + size / 2 + 1.3, { align: 'center' });
}

function numberToWords(num: number): string {
  const a = [
    '', 'One ', 'Two ', 'Three ', 'Four ', 'Five ', 'Six ', 'Seven ', 'Eight ', 'Nine ',
    'Ten ', 'Eleven ', 'Twelve ', 'Thirteen ', 'Fourteen ', 'Fifteen ', 'Sixteen ',
    'Seventeen ', 'Eighteen ', 'Nineteen ',
  ];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  let n = Math.round(Number(num || 0));
  if (!Number.isFinite(n) || n <= 0) return 'Zero';

  const convert = (val: number): string => {
    let str = '';
    if (val >= 10000000) {
      str += `${convert(Math.floor(val / 10000000))} Crore `;
      val %= 10000000;
    }
    if (val >= 100000) {
      str += `${convert(Math.floor(val / 100000))} Lakh `;
      val %= 100000;
    }
    if (val >= 1000) {
      str += `${convert(Math.floor(val / 1000))} Thousand `;
      val %= 1000;
    }
    if (val >= 100) {
      str += `${a[Math.floor(val / 100)]}Hundred `;
      val %= 100;
    }
    if (val > 0) {
      if (val < 20) str += a[val];
      else {
        str += `${b[Math.floor(val / 10)]} `;
        if (val % 10 > 0) str += a[val % 10];
      }
    }
    return str.trim();
  };

  return convert(n);
}

async function resolveLogoPng(url?: string): Promise<string | null> {
  if (!url || typeof window === 'undefined') return null;
  if (url.startsWith('data:image/png') || url.startsWith('data:image/jpeg')) return url;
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

export async function generateEstimationPdfDocument(
  payload: EstimationPdfPayload
): Promise<GeneratedEstimationPdf> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 10;
  const contentWidth = pageWidth - margin * 2;

  const cachedBiz = getCachedBusinessProfile();
  const bizName = (
    payload.businessName ||
    cachedBiz?.businessName ||
    cachedBiz?.name ||
    'BIZERP BUSINESS'
  ).toUpperCase();
  const bizAddress = (
    payload.businessAddress ||
    [
      cachedBiz?.address?.street,
      cachedBiz?.address?.city,
      cachedBiz?.address?.state,
      cachedBiz?.address?.pinCode,
    ]
      .filter(Boolean)
      .join(', ')
  ).toUpperCase();
  const bizPhone = payload.businessPhone || cachedBiz?.mobile || cachedBiz?.phone || '';
  const bizGstin = payload.businessGstin || cachedBiz?.gstin || '';
  const bizPan = payload.businessPan || cachedBiz?.pan || '';

  const rawLogo =
    payload.businessLogo ||
    cachedBiz?.logoDataUrl ||
    cachedBiz?.logo ||
    '';
  const [logoSrc, watermarkAsset] = await Promise.all([
    resolveLogoPng(rawLogo),
    prepareThemeWatermarkPng(rawLogo),
  ]);

  // ── 1. Bill-Print Style Header Box ────────────────────────────────────────
  const headerTop = margin;
  const headerHeight = payload.copyType && (bizGstin || bizPan) ? 29 : 27;

  doc.setDrawColor(...DARK_BORDER);
  doc.setLineWidth(0.5);
  doc.setFillColor(255, 255, 255);
  doc.rect(margin, headerTop, contentWidth, headerHeight, 'FD');

  // Business Logo (Left)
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
    drawMonogramBadge(doc, logoX + 1, logoY + 1, logoBox - 2, getInitials(bizName));
  }

  // Business Name & Address
  const bizTextX = logoX + logoBox + 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(...NAVY);
  doc.text(bizName, bizTextX, headerTop + 8.5, { maxWidth: contentWidth * 0.46 });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...MUTED_TEXT);
  if (bizAddress) {
    const addrLines = doc.splitTextToSize(bizAddress, contentWidth * 0.46);
    doc.text(addrLines.slice(0, 2), bizTextX, headerTop + 13.5);
  }
  if (bizPhone) {
    doc.setFont('helvetica', 'bold');
    doc.text(`Ph: ${bizPhone}`, bizTextX, headerTop + 23);
  }

  // Right Block: Bold Estimate Title & Meta
  const rightX = margin + contentWidth - 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.setTextColor(...DARK_BORDER);
  doc.text('ESTIMATE SHEET', rightX, headerTop + 8.5, { align: 'right' });

  doc.setDrawColor(...DARK_BORDER);
  doc.setLineWidth(0.45);
  doc.line(margin + contentWidth * 0.6, headerTop + 10.5, rightX, headerTop + 10.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(...MUTED_TEXT);
  let metaRightY = headerTop + 14.0;
  if (payload.copyType) {
    doc.setFontSize(7.4);
    doc.setTextColor(...BODY_TEXT);
    doc.text(`${payload.copyType}`, rightX, metaRightY, { align: 'right' });
    metaRightY += 3.5;
    doc.setFontSize(7.8);
    doc.setTextColor(...MUTED_TEXT);
  }
  if (bizGstin) {
    doc.text(`GSTIN: ${bizGstin}`, rightX, metaRightY, { align: 'right' });
    metaRightY += 3.5;
  }
  if (bizPan) {
    doc.text(`PAN: ${bizPan}`, rightX, metaRightY, { align: 'right' });
    metaRightY += 3.5;
  }
  doc.setFont('helvetica', 'normal');
  doc.text(`Est #: ${payload.estimateNumber || 'DRAFT'}`, rightX, Math.min(metaRightY, headerTop + headerHeight - 2.2), {
    align: 'right',
  });

  // ── 2. Split Meta Strip (Customer Detail + Estimate Details) ──────────────
  const metaTop = headerTop + headerHeight;
  const metaHeight = 24;

  doc.setDrawColor(...DARK_BORDER);
  doc.setLineWidth(0.45);
  doc.setFillColor(255, 255, 255);
  doc.rect(margin, metaTop, contentWidth, metaHeight, 'FD');

  const splitX = margin + contentWidth * 0.54;
  doc.line(splitX, metaTop, splitX, metaTop + metaHeight);

  // Left Half: Customer Detail + Monogram Badge
  const custName = (payload.customerName || 'Walk-in Customer').trim();
  const pBadgeSize = 10.5;
  const pBadgeX = margin + 3.5;
  const pBadgeY = metaTop + 4.5;
  drawMonogramBadge(doc, pBadgeX, pBadgeY, pBadgeSize, getInitials(custName));

  const pTextX = pBadgeX + pBadgeSize + 3;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...NAVY);
  doc.text('CUSTOMER DETAIL', pTextX, metaTop + 5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...BODY_TEXT);
  doc.text(custName.toUpperCase(), pTextX, metaTop + 9.8, {
    maxWidth: splitX - pTextX - 3,
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(...MUTED_TEXT);
  const contactLine = [
    payload.customerPhone ? `Ph: ${payload.customerPhone}` : '',
    payload.customerGstin ? `GSTIN: ${payload.customerGstin}` : '',
  ]
    .filter(Boolean)
    .join('  •  ');
  if (contactLine) {
    doc.text(contactLine, pTextX, metaTop + 14);
  }
  if (payload.customerAddress) {
    doc.text(payload.customerAddress.toUpperCase(), pTextX, metaTop + 17.8, {
      maxWidth: splitX - pTextX - 3,
    });
  }

  // Right Half: Estimate Details
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...NAVY);
  doc.text('ESTIMATE DETAILS', splitX + 3.5, metaTop + 4.8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(...BODY_TEXT);

  const estBaseDate = payload.estimateDate ? new Date(`${payload.estimateDate}T00:00:00`) : new Date();
  const effectiveValidUntil =
    payload.validUntil ||
    (!Number.isNaN(estBaseDate.getTime())
      ? new Date(estBaseDate.getTime() + 15 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
      : '');

  doc.text(`Estimate No.   : ${payload.estimateNumber || 'DRAFT'}`, splitX + 3.5, metaTop + 9.2);
  doc.text(`Estimate Date  : ${fmtDate(payload.estimateDate)}`, splitX + 3.5, metaTop + 13.1);
  if (effectiveValidUntil) {
    doc.text(`Valid Until    : ${fmtDate(effectiveValidUntil)}`, splitX + 3.5, metaTop + 17.0);
  }
  doc.text(`Status         : ${payload.status || 'Saved'}`, splitX + 3.5, metaTop + 20.9);

  let y = metaTop + metaHeight + 4;

  const billTableBase = {
    theme: 'grid' as const,
    margin: { top: 15, left: margin, right: margin, bottom: 14 },
    showHead: 'everyPage' as const,
    styles: {
      fontSize: 7.5,
      cellPadding: 2,
      textColor: BODY_TEXT,
      lineColor: DARK_BORDER,
      lineWidth: 0.2,
      valign: 'middle' as const,
    },
    headStyles: {
      fillColor: ICE_BLUE_BG,
      textColor: NAVY,
      fontStyle: 'bold' as const,
      fontSize: 7.8,
      lineColor: DARK_BORDER,
      lineWidth: 0.35,
    },
    alternateRowStyles: {
      fillColor: ZEBRA_BG,
    },
    footStyles: {
      fillColor: ICE_BLUE_BG,
      textColor: NAVY,
      fontStyle: 'bold' as const,
      lineColor: DARK_BORDER,
      lineWidth: 0.3,
    },
  };

  const scope: EstimationSectionFilter = payload.sectionFilter || 'all';
  const romanRows = payload.romanRows || [];
  const mosquitoRows = payload.mosquitoRows || [];

  const showCurtain = (scope === 'all' || scope === 'curtain') && payload.curtainRows.length > 0;
  const showRoman = (scope === 'all' || scope === 'roman') && romanRows.length > 0;
  const showBlinds = (scope === 'all' || scope === 'blinds') && payload.blindsRows.length > 0;
  const showMattress = (scope === 'all' || scope === 'mattress') && payload.mattressRows.length > 0;
  const showMosquito = (scope === 'all' || scope === 'mosquito') && mosquitoRows.length > 0;

  let sectionIdx = 1;

  // ── 3. Section: Curtain Estimate ──────────────────────────────────────────
  if (showCurtain) {
    const totalPanna =
      payload.curtainSummary?.totalPanna ??
      payload.curtainRows.reduce((s, r) => s + r.numberOfPana, 0);
    const totalMtrs =
      payload.curtainSummary?.totalMeters ??
      payload.curtainRows.reduce((s, r) => s + r.totalMeters, 0);
    const totalAsterMtrs =
      payload.curtainSummary?.totalAsterMeters ??
      payload.curtainRows.reduce((s, r) => s + (r.asterEnabled ? Number(r.asterMeters ?? r.totalMeters ?? 0) : 0), 0);
    const totalFabricAmt =
      payload.curtainSummary?.fabricCost ??
      payload.curtainRows.reduce((s, r) => s + r.fabricAmount, 0);
    const totalAsterAmt =
      payload.curtainSummary?.asterCost ??
      payload.curtainRows.reduce((s, r) => s + (r.asterEnabled ? Number(r.asterAmount || 0) : 0), 0);
    const hasAster = totalAsterAmt > 0 || totalAsterMtrs > 0;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...NAVY);
    doc.text(`${sectionIdx}. CURTAIN ESTIMATE`, margin, y);
    sectionIdx += 1;
    y += 2;

    const curtainBody: any[] = [];
    payload.curtainRows.forEach((r, i) => {
      const roomName = r.areaName || `Room ${i + 1}`;
      curtainBody.push([
        String(i + 1),
        roomName,
        r.clothInfo || '-',
        `${r.height} ${r.heightUnit}`,
        `${r.width} ${r.widthUnit}`,
        String(r.numberOfPana),
        `${r.totalMeters.toFixed(2)} Mtr`,
        `Rs. ${Number(r.ratePerMeter || 0).toFixed(0)}`,
        fmtCurrency(r.fabricAmount),
      ]);
      if (r.asterEnabled) {
        const asterMtrs = Number(r.asterMeters ?? r.totalMeters ?? 0);
        const asterRate = Number(r.asterRatePerMeter || 0);
        const asterAmt = Number(r.asterAmount || 0);
        const asterLabel = `${r.asterProduct || 'Aster Lining'}${r.asterSrNo ? ` (${r.asterSrNo})` : ''}`;
        curtainBody.push([
          { content: '->', styles: { textColor: [109, 40, 217], halign: 'center' } },
          { content: `Aster (Lining) - ${roomName}`, styles: { textColor: [88, 28, 135], fontStyle: 'bold', fillColor: [250, 245, 255] } },
          { content: asterLabel, styles: { textColor: [88, 28, 135], fillColor: [250, 245, 255] } },
          { content: 'Matched', styles: { textColor: [107, 114, 128], fillColor: [250, 245, 255] } },
          { content: 'Curtain', styles: { textColor: [107, 114, 128], fillColor: [250, 245, 255] } },
          { content: '-', styles: { halign: 'center', fillColor: [250, 245, 255] } },
          { content: `${asterMtrs.toFixed(2)} Mtr`, styles: { halign: 'right', fontStyle: 'bold', textColor: [88, 28, 135], fillColor: [250, 245, 255] } },
          { content: `Rs. ${asterRate.toFixed(0)}`, styles: { halign: 'right', textColor: [88, 28, 135], fillColor: [250, 245, 255] } },
          { content: fmtCurrency(asterAmt), styles: { halign: 'right', fontStyle: 'bold', textColor: [88, 28, 135], fillColor: [250, 245, 255] } },
        ]);
      }
    });

    autoTable(doc, {
      ...billTableBase,
      startY: y,
      head: [['Sr', 'Area / Room', 'Cloth / File & Sr No.', 'Height', 'Width', 'Panna', 'Total Mtrs', 'Rate/Mtr', 'Amount']],
      body: curtainBody,
      foot: [[
        '', hasAster ? 'All Totals (Cloth + Aster)' : 'All Totals', '', '', '',
        `${totalPanna} Panna`,
        hasAster
          ? `${totalMtrs.toFixed(2)} + ${totalAsterMtrs.toFixed(2)} Aster`
          : `${totalMtrs.toFixed(2)} Mtrs`,
        '',
        fmtCurrency(totalFabricAmt + totalAsterAmt),
      ]],
      columnStyles: {
        0: { halign: 'center', cellWidth: 8 },
        1: { fontStyle: 'bold' },
        5: { halign: 'center', fontStyle: 'bold' },
        6: { halign: 'right', fontStyle: 'bold' },
        7: { halign: 'right' },
        8: { halign: 'right', fontStyle: 'bold' },
      },
    });
    y = ((doc as any).lastAutoTable?.finalY || y) + 3;

    if (payload.curtainSummary) {
      const s = payload.curtainSummary;
      const stitchingRate = payload.curtainSettings?.defaultStitchingPerPart ?? 0;
      let stepNo = 1;
      const breakdownRows: string[][] = [
        [`${stepNo++}. Total Fabric Cost (Room-Wise Sum)`, `Total ${s.totalMeters.toFixed(2)} Mtrs across all rooms`, fmtCurrency(s.fabricCost)],
      ];
      if (Number(s.asterCost || 0) > 0 || Number(s.totalAsterMeters || 0) > 0) {
        breakdownRows.push([
          `${stepNo++}. Aster / Lining Cloth Cost (Ticked Windows)`,
          `Matched Aster: ${Number(s.totalAsterMeters || 0).toFixed(2)} Mtrs`,
          fmtCurrency(Number(s.asterCost || 0)),
        ]);
      }
      breakdownRows.push([
        `${stepNo++}. Stitching Cost (Panna-Wise)`,
        `${s.totalPanna} Panna x Rs. ${stitchingRate}/Panna`,
        fmtCurrency(s.stitchingCost),
      ]);
      if (s.trackCost > 0 || s.trackFeet > 0) {
        breakdownRows.push([`${stepNo++}. Track / Channel`, `${s.trackFeet} Ft x Rs. ${s.trackRatePerFt}/Ft`, fmtCurrency(s.trackCost)]);
      }
      if (s.installationCharge > 0 || s.installationWindows > 0) {
        breakdownRows.push([
          `${stepNo++}. Installation Charge (Per Window)`,
          `${s.installationWindows} Win x Rs. ${s.installationRatePerWindow}/Window`,
          fmtCurrency(s.installationCharge),
        ]);
      }
      if (s.extraWorkCharge > 0) {
        breakdownRows.push([`${stepNo++}. Extra Work`, 'Tie-backs, pelmet, alterations', fmtCurrency(s.extraWorkCharge)]);
      }
      if (s.transportCharge > 0) {
        breakdownRows.push([`${stepNo++}. Transport Charge`, 'Site delivery & logistics', fmtCurrency(s.transportCharge)]);
      }

      autoTable(doc, {
        ...billTableBase,
        startY: y,
        head: [['Curtain Billing Breakdown', 'Calculation', 'Amount']],
        body: breakdownRows,
        foot: [['Curtain Section Grand Total', '', fmtCurrency(s.grandSectionTotal)]],
        columnStyles: {
          0: { fontStyle: 'bold' },
          2: { halign: 'right', fontStyle: 'bold' },
        },
      });
      y = ((doc as any).lastAutoTable?.finalY || y) + 6;
    } else {
      y += 4;
    }
  }

  // ── 4A. Section: Roman Blinds Estimate ────────────────────────────────────
  if (showRoman) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...NAVY);
    doc.text(`${sectionIdx}. ROMAN BLINDS ESTIMATE`, margin, y);
    sectionIdx += 1;
    y += 2;

    autoTable(doc, {
      ...billTableBase,
      startY: y,
      head: [['Sr', 'Area / Window', 'Cloth / File', 'Height × Width', 'Panna', 'Total Mtrs', 'Billable Sq.Ft', 'Cloth Rate/m', 'Cloth Amt']],
      body: romanRows.map((r, i) => [
        String(i + 1),
        r.areaName || `Window ${i + 1}`,
        r.clothInfo || '-',
        `${r.height} ${r.heightUnit} × ${r.width} ${r.widthUnit}`,
        String(r.pannaCount || 0),
        Number(r.totalMeters || 0).toFixed(2),
        Number(r.billableSqFt || 0).toFixed(2),
        `Rs. ${Number(r.ratePerMeter || 0).toFixed(0)}`,
        fmtCurrency(r.totalAmount),
      ]),
      foot: [[
        '', 'Roman Cloth Subtotal', '', '',
        String(payload.romanSummary?.totalPanna ?? romanRows.reduce((s, r) => s + (r.pannaCount || 0), 0)),
        (payload.romanSummary?.totalMeters ?? romanRows.reduce((s, r) => s + (r.totalMeters || 0), 0)).toFixed(2),
        (payload.romanSummary?.totalBillableSqFt ?? romanRows.reduce((s, r) => s + (r.billableSqFt || 0), 0)).toFixed(2),
        '',
        fmtCurrency(payload.romanSummary?.clothAmount ?? romanRows.reduce((s, r) => s + r.totalAmount, 0)),
      ]],
      columnStyles: {
        0: { halign: 'center', cellWidth: 8 },
        1: { fontStyle: 'bold' },
        4: { halign: 'center', fontStyle: 'bold' },
        5: { halign: 'right' },
        6: { halign: 'right', fontStyle: 'bold' },
        7: { halign: 'right' },
        8: { halign: 'right', fontStyle: 'bold' },
      },
    });
    y = ((doc as any).lastAutoTable?.finalY || y) + 3;

    if (payload.romanSummary) {
      const rs = payload.romanSummary;
      const rRows: string[][] = [
        [
          '1. Roman Blinds Cloth Amount',
          `${rs.totalPanna} Panna • ${rs.totalMeters.toFixed(2)} Mtrs`,
          fmtCurrency(rs.clothAmount),
        ],
        [
          '2. Roman Stitching & Channel Mechanism',
          `${rs.totalBillableSqFt.toFixed(2)} Sq.Ft x Rs. ${rs.romanMakingRate}/Sq.Ft`,
          fmtCurrency(rs.makingAmount),
        ],
      ];
      if (rs.installationCharge > 0) {
        rRows.push([
          '3. Roman Installation Charge',
          'Bracket fitting & Roman channel mounting',
          fmtCurrency(rs.installationCharge),
        ]);
      }
      if (rs.extraWorkCharge > 0) {
        rRows.push([
          '4. Extra Work / Transport',
          'Motorization, side channels, delivery',
          fmtCurrency(rs.extraWorkCharge),
        ]);
      }

      autoTable(doc, {
        ...billTableBase,
        startY: y,
        head: [['Roman Blinds Billing Breakdown', 'Calculation', 'Amount']],
        body: rRows,
        foot: [['Roman Blinds Grand Total', '', fmtCurrency(rs.grandSectionTotal)]],
        columnStyles: {
          0: { fontStyle: 'bold' },
          2: { halign: 'right', fontStyle: 'bold' },
        },
      });
      y = ((doc as any).lastAutoTable?.finalY || y) + 6;
    } else {
      y += 4;
    }
  }

  // ── 4B. Section: Blinds Estimate (Sq.Ft Only) ─────────────────────────────
  if (showBlinds) {
    const blindLabel = (t?: string) =>
      BLIND_TYPE_OPTIONS.find((o) => o.value === t)?.short || 'Roller';

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...NAVY);
    doc.text(`${sectionIdx}. BLINDS ESTIMATE`, margin, y);
    sectionIdx += 1;
    y += 2;

    autoTable(doc, {
      ...billTableBase,
      startY: y,
      head: [['Sr', 'Area / Window', 'Type', 'Design / File', 'Height × Width', 'Actual Sq.Ft', 'Billable Sq.Ft', 'Rate/Sq.Ft', 'Amount']],
      body: payload.blindsRows.map((r, i) => [
        String(i + 1),
        r.areaName || `Window ${i + 1}`,
        blindLabel(r.blindType),
        r.clothInfo || '-',
        `${r.height} ${r.heightUnit} × ${r.width} ${r.widthUnit}`,
        Number(r.actualSqFt || 0).toFixed(2),
        Number(r.billableSqFt || 0).toFixed(2),
        `Rs. ${Number(r.ratePerSqFt || 0).toFixed(0)}`,
        fmtCurrency(r.totalAmount),
      ]),
      foot: [[
        '', 'Blinds Subtotal', '', '', '', '',
        (payload.blindsSummary?.totalBillableSqFt ?? payload.blindsRows.reduce((s, r) => s + r.billableSqFt, 0)).toFixed(2),
        '',
        fmtCurrency(payload.blindsSummary?.blindsSubtotal ?? payload.blindsRows.reduce((s, r) => s + r.totalAmount, 0)),
      ]],
      columnStyles: {
        0: { halign: 'center', cellWidth: 8 },
        1: { fontStyle: 'bold' },
        5: { halign: 'right' },
        6: { halign: 'right', fontStyle: 'bold' },
        7: { halign: 'right' },
        8: { halign: 'right', fontStyle: 'bold' },
      },
    });
    y = ((doc as any).lastAutoTable?.finalY || y) + 3;

    if (payload.blindsSummary) {
      const bs = payload.blindsSummary;
      const minSqFt = payload.blindsSettings?.defaultMinBillableSqFt ?? 12;
      const bRows: string[][] = [];
      if (bs.blindsSubtotal > 0 || bs.totalBillableSqFt > 0) {
        bRows.push([
          '1. Roller / Zebra / Digital / Chip Blinds',
          `${bs.totalBillableSqFt.toFixed(2)} Billable Sq.Ft (Min ${minSqFt} Sq.Ft)`,
          fmtCurrency(bs.blindsSubtotal),
        ]);
      }
      if (bs.installationCharge > 0) {
        bRows.push([
          '2. Blinds Installation Charge',
          'Bracket fitting & blind mounting',
          fmtCurrency(bs.installationCharge),
        ]);
      }
      if (bs.extraWorkCharge > 0) {
        bRows.push([
          '3. Extra Work / Transport',
          'Motorization, side channels, delivery',
          fmtCurrency(bs.extraWorkCharge),
        ]);
      }

      if (bRows.length > 0) {
        autoTable(doc, {
          ...billTableBase,
          startY: y,
          head: [['Blinds Billing Breakdown', 'Calculation', 'Amount']],
          body: bRows,
          foot: [['Blinds Section Grand Total', '', fmtCurrency(bs.grandSectionTotal)]],
          columnStyles: {
            0: { fontStyle: 'bold' },
            2: { halign: 'right', fontStyle: 'bold' },
          },
        });
        y = ((doc as any).lastAutoTable?.finalY || y) + 6;
      } else {
        y += 3;
      }
    } else {
      y += 4;
    }
  }

  // ── 5. Section: Mattress Estimate ─────────────────────────────────────────
  if (showMattress) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...NAVY);
    doc.text(`${sectionIdx}. MATTRESS ESTIMATE`, margin, y);
    sectionIdx += 1;
    y += 2;

    const totalMatSqFt =
      payload.mattressSummary?.totalBillableSqFt ??
      payload.mattressRows.reduce((s, r) => s + (r.billableSqFt ?? r.totalSqFt ?? 0), 0);
    const matSubtotal =
      payload.mattressSummary?.mattressSubtotal ??
      payload.mattressRows.reduce((s, r) => s + r.totalAmount, 0);

    autoTable(doc, {
      ...billTableBase,
      startY: y,
      head: [['Sr', 'Bed Size', 'Model & Warranty', 'Height × Width', 'Dip', 'Sheet Slab', 'Billable Sq.Ft', 'Rate/Sq.Ft', 'Amount']],
      body: payload.mattressRows.map((r, i) => {
        const modelText = r.modelName
          ? `${r.modelName}${r.warranty ? ` (${r.warranty})` : ''}`
          : '-';
        const slabText =
          r.slabHeightInches && r.slabWidthInches
            ? `${r.slabHeightInches}" × ${r.slabWidthInches}"`
            : '-';
        const sqFt = r.billableSqFt ?? r.totalSqFt ?? 0;
        return [
          String(i + 1),
          r.bedSize || 'Custom',
          modelText,
          `${r.height} ${r.heightUnit} × ${r.width} ${r.widthUnit}`,
          `${r.dip} ${r.dipUnit}`,
          slabText,
          sqFt.toFixed(2),
          `Rs. ${Number(r.ratePerSqFt || 0).toFixed(0)}`,
          fmtCurrency(r.totalAmount),
        ];
      }),
      foot: [[
        '', 'Mattress Subtotal', '', '', '', '',
        totalMatSqFt.toFixed(2),
        '',
        fmtCurrency(matSubtotal),
      ]],
      columnStyles: {
        0: { halign: 'center', cellWidth: 8 },
        1: { fontStyle: 'bold' },
        5: { halign: 'center' },
        6: { halign: 'right', fontStyle: 'bold' },
        7: { halign: 'right' },
        8: { halign: 'right', fontStyle: 'bold' },
      },
    });
    y = ((doc as any).lastAutoTable?.finalY || y) + 3;

    if (payload.mattressSummary) {
      const ms = payload.mattressSummary;
      const mRows: string[][] = [
        [
          '1. Total Mattress Cost (Sq.Ft × Model Rate)',
          `${ms.totalBillableSqFt.toFixed(2)} Billable Sq.Ft across all beds`,
          fmtCurrency(ms.mattressSubtotal),
        ],
      ];
      if (ms.transportCharge > 0) {
        mRows.push([
          '2. Transportation Charge',
          'Mattress delivery & vehicle charge',
          fmtCurrency(ms.transportCharge),
        ]);
      }
      if (ms.extraWorkCharge > 0) {
        mRows.push([
          `${mRows.length + 1}. Pillows / Mattress Protector / Extra`,
          'Optional bedding accessories',
          fmtCurrency(ms.extraWorkCharge),
        ]);
      }

      autoTable(doc, {
        ...billTableBase,
        startY: y,
        head: [['Mattress Billing Breakdown', 'Calculation', 'Amount']],
        body: mRows,
        foot: [['Mattress Section Grand Total', '', fmtCurrency(ms.grandSectionTotal)]],
        columnStyles: {
          0: { fontStyle: 'bold' },
          2: { halign: 'right', fontStyle: 'bold' },
        },
      });
      y = ((doc as any).lastAutoTable?.finalY || y) + 6;
    } else {
      y += 4;
    }
  }

  // ── 5B. Section: Mosquito Net Estimate ────────────────────────────────────
  if (showMosquito) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...NAVY);
    doc.text(`${sectionIdx}. MOSQUITO NET ESTIMATE`, margin, y);
    sectionIdx += 1;
    y += 2;

    const totalMosqSqFt =
      payload.mosquitoSummary?.totalBillableSqFt ??
      mosquitoRows.reduce((s, r) => s + (r.billableSqFt || 0), 0);
    const mosqSubtotal =
      payload.mosquitoSummary?.mosquitoSubtotal ??
      mosquitoRows.reduce((s, r) => s + r.totalAmount, 0);

    autoTable(doc, {
      ...billTableBase,
      startY: y,
      head: [['Sr', 'Window / Door', 'Brand & Colour', 'Height × Width', 'Auto Roll Size', 'Billable Sq.Ft', 'Rate/Sq.Ft', 'Amount']],
      body: mosquitoRows.map((r, i) => [
        String(i + 1),
        r.windowName || `Window ${i + 1}`,
        r.brandColour || '-',
        `${r.height} ${r.heightUnit} × ${r.width} ${r.widthUnit}`,
        `${r.calcHeight}" × ${r.calcWidth}" (Roll ${r.matchedRollWidth}")`,
        Number(r.billableSqFt || 0).toFixed(2),
        `Rs. ${Number(r.ratePerSqFt || 0).toFixed(0)}`,
        fmtCurrency(r.totalAmount),
      ]),
      foot: [[
        '', 'Mosquito Net Subtotal', '', '', '',
        totalMosqSqFt.toFixed(2),
        '',
        fmtCurrency(mosqSubtotal),
      ]],
      columnStyles: {
        0: { halign: 'center', cellWidth: 8 },
        1: { fontStyle: 'bold' },
        4: { halign: 'center' },
        5: { halign: 'right', fontStyle: 'bold' },
        6: { halign: 'right' },
        7: { halign: 'right', fontStyle: 'bold' },
      },
    });
    y = ((doc as any).lastAutoTable?.finalY || y) + 3;

    if (payload.mosquitoSummary) {
      const mqs = payload.mosquitoSummary;
      const mqRows: string[][] = [
        [
          '1. Total Mosquito Net Cost (Sq.Ft × Rate)',
          `${mqs.totalBillableSqFt.toFixed(2)} Billable Sq.Ft`,
          fmtCurrency(mqs.mosquitoSubtotal),
        ],
      ];
      if (mqs.velcroAmount > 0 || mqs.totalVelcroMeters > 0) {
        mqRows.push([
          '2. Velcro Roll / Border Strip (4-Side)',
          `${mqs.totalVelcroMeters.toFixed(2)} Mtrs x Rs. ${mqs.velcroRatePerMeter}/Mtr`,
          fmtCurrency(mqs.velcroAmount),
        ]);
      }
      if (mqs.stitchingAmount > 0) {
        mqRows.push([
          `${mqRows.length + 1}. Stitching Charge (Sq.Ft Wise)`,
          `${mqs.totalBillableSqFt.toFixed(2)} Sq.Ft x Rs. ${mqs.stitchingRatePerSqFt}/Sq.Ft`,
          fmtCurrency(mqs.stitchingAmount),
        ]);
      }
      if (mqs.laborCharge > 0) {
        mqRows.push([
          `${mqRows.length + 1}. Extra Labor / Window Fitting Charge`,
          'Frame pasting, stapling & labor',
          fmtCurrency(mqs.laborCharge),
        ]);
      }

      autoTable(doc, {
        ...billTableBase,
        startY: y,
        head: [['Mosquito Net Billing Breakdown', 'Calculation', 'Amount']],
        body: mqRows,
        foot: [['Mosquito Net Section Grand Total', '', fmtCurrency(mqs.grandSectionTotal)]],
        columnStyles: {
          0: { fontStyle: 'bold' },
          2: { halign: 'right', fontStyle: 'bold' },
        },
      });
      y = ((doc as any).lastAutoTable?.finalY || y) + 6;
    } else {
      y += 4;
    }
  }

  // ── 6. Bill-Print Split Summary Footer Box ────────────────────────────────
  const sumLines: [string, number][] = [];
  if (showCurtain || (scope === 'curtain' && payload.curtainTotal > 0)) {
    sumLines.push(['Curtains Section', payload.curtainTotal]);
  }
  const rTotal = Number(payload.romanTotal || 0);
  if (showRoman || (scope === 'roman' && rTotal > 0)) {
    sumLines.push(['Roman Blinds Section', rTotal]);
  }
  if (showBlinds || (scope === 'blinds' && payload.blindsTotal > 0)) {
    sumLines.push(['Blinds Section', payload.blindsTotal]);
  }
  if (showMattress || (scope === 'mattress' && payload.mattressTotal > 0)) {
    sumLines.push(['Mattress Section', payload.mattressTotal]);
  }
  const mqTotal = Number(payload.mosquitoTotal || 0);
  if (showMosquito || (scope === 'mosquito' && mqTotal > 0)) {
    sumLines.push(['Mosquito Net Section', mqTotal]);
  }

  const effectiveGrandTotal =
    scope === 'all'
      ? payload.grandTotal
      : sumLines.reduce((s, [, v]) => s + Number(v || 0), 0);

  const summaryBoxHeight = Math.max(32, 18 + sumLines.length * 4.5);
  if (y + summaryBoxHeight + 12 > pageHeight) {
    doc.addPage();
    y = 18;
  }

  const leftW = contentWidth * 0.6;
  const rightW = contentWidth - leftW;
  const boxX = margin;
  const rightBoxX = margin + leftW;

  doc.setDrawColor(...DARK_BORDER);
  doc.setLineWidth(0.45);
  doc.setFillColor(255, 255, 255);
  doc.rect(boxX, y, contentWidth, summaryBoxHeight, 'FD');
  doc.line(rightBoxX, y, rightBoxX, y + summaryBoxHeight);

  // Left: Total in Words Header Strip
  doc.setFillColor(...ICE_BLUE_BG);
  doc.rect(boxX, y, leftW, 9, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...NAVY);
  doc.text('ESTIMATE TOTAL IN WORDS:', boxX + 2.5, y + 3.8);
  doc.setFont('helvetica', 'bolditalic');
  doc.setTextColor(...BODY_TEXT);
  doc.text(`Rupees ${numberToWords(effectiveGrandTotal)} Only`, boxX + 2.5, y + 7.5, {
    maxWidth: leftW - 5,
  });

  // Left Bottom: Notes / Declaration
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...NAVY);
  doc.text('NOTES / REMARKS:', boxX + 2.5, y + 13.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(...MUTED_TEXT);
  const notesText =
    payload.notes?.trim() ||
    '1. This is a measurement & price estimation sheet, not a GST tax invoice.\n2. Final site measurements will be confirmed before fabric cutting.';
  const noteLines = doc.splitTextToSize(notesText, leftW - 5);
  doc.text(noteLines.slice(0, 4), boxX + 2.5, y + 17.5);

  // Right: Summary Header Strip
  doc.setFillColor(...ICE_BLUE_BG);
  doc.rect(rightBoxX, y, rightW, 6.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(...NAVY);
  doc.text('SUMMARY', rightBoxX + 2.5, y + 4.4);
  doc.text('AMOUNT', margin + contentWidth - 2.5, y + 4.4, { align: 'right' });

  let sy = y + 10.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...BODY_TEXT);
  sumLines.slice(0, 5).forEach(([label, val]) => {
    doc.text(label, rightBoxX + 2.5, sy);
    doc.setFont('helvetica', 'bold');
    doc.text(fmtCurrency(val), margin + contentWidth - 2.5, sy, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    sy += 4.3;
  });

  // Grand Total Strip at Bottom Right
  const gtY = y + summaryBoxHeight - 8;
  doc.setFillColor(...ICE_BLUE_BG);
  doc.rect(rightBoxX, gtY, rightW, 8, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...NAVY);
  doc.text('GRAND TOTAL', rightBoxX + 2.5, gtY + 5.4);
  doc.text(fmtCurrency(effectiveGrandTotal), margin + contentWidth - 2.5, gtY + 5.4, {
    align: 'right',
  });

  // ── 7. Post-render Continuation Headers & Page X of Y Footers ─────────────
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);

    if (i > 1) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...NAVY);
      doc.text(`${bizName}  —  ESTIMATE SHEET (${payload.estimateNumber || 'DRAFT'})`, margin, 10.5);
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7.5);
      doc.setTextColor(...MUTED_TEXT);
      doc.text(`Continued from Page ${i - 1}`, pageWidth - margin, 10.5, { align: 'right' });
      doc.setDrawColor(...DARK_BORDER);
      doc.setLineWidth(0.3);
      doc.line(margin, 12.2, pageWidth - margin, 12.2);
    }

    const footerY = pageHeight - 6.5;
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.line(margin, footerY - 3.5, pageWidth - margin, footerY - 3.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED_TEXT);
    doc.text(`${bizName}  •  Official BizERP Estimate`, margin, footerY);

    if (i < totalPages) {
      doc.setFont('helvetica', 'bolditalic');
      doc.setFontSize(8);
      doc.setTextColor(...NAVY);
      doc.text('Continued on next page  >>>', pageWidth / 2, footerY, { align: 'center' });
    } else if (totalPages > 1) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(...MUTED_TEXT);
      doc.text('*** End of Estimate ***', pageWidth / 2, footerY, { align: 'center' });
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(...NAVY);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, footerY, { align: 'right' });
  }

  drawJsPdfWatermarkOnAllPages(doc, watermarkAsset);

  const fileTitle = buildEstimationFileTitle(
    payload.customerName,
    payload.estimateNumber,
    scope
  );
  const copySuffix =
    payload.copyType && payload.copyType !== 'Original Copy'
      ? ` - ${payload.copyType}`
      : '';
  const filename = `${fileTitle}${copySuffix}.pdf`;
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

export async function exportEstimationPDF(payload: EstimationPdfPayload): Promise<GeneratedEstimationPdf> {
  const generated = await generateEstimationPdfDocument(payload);
  generated.download();
  return generated;
}

export function buildEstimationWhatsAppMessage(
  payload: EstimationPdfPayload & { shareUrl?: string; copyType?: string; business?: any }
): string {
  const scope: EstimationSectionFilter = payload.sectionFilter || 'all';
  const romanRows = payload.romanRows || [];
  const mosquitoRows = payload.mosquitoRows || [];

  const showCurtain = (scope === 'all' || scope === 'curtain') && payload.curtainRows.length > 0;
  const showRoman = (scope === 'all' || scope === 'roman') && romanRows.length > 0;
  const showBlinds = (scope === 'all' || scope === 'blinds') && payload.blindsRows.length > 0;
  const showMattress = (scope === 'all' || scope === 'mattress') && payload.mattressRows.length > 0;
  const showMosquito = (scope === 'all' || scope === 'mosquito') && mosquitoRows.length > 0;

  const lines: string[] = [
    `*${payload.businessName || 'Estimate Book'}*${payload.copyType ? ` (${payload.copyType})` : ''}`,
    `Estimate #: *${payload.estimateNumber || 'Draft'}* (${payload.estimateDate})`,
    ...(payload.validUntil ? [`Valid Till: *${payload.validUntil}*`] : []),
    `Customer: *${payload.customerName || 'Customer'}*`,
    '',
  ];

  if (showCurtain) {
    lines.push('*Curtain Estimate:*');
    payload.curtainRows.forEach((r, idx) => {
      const clothPart = r.clothInfo ? ` [${r.clothInfo}]` : '';
      lines.push(
        `${idx + 1}. ${r.areaName || 'Room'}${clothPart} (${r.height}${r.heightUnit} × ${r.width}${r.widthUnit}) — ${r.numberOfPana} Panna, ${r.totalMeters.toFixed(2)} Mtr × ₹${r.ratePerMeter} = ₹${r.fabricAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
      );
      if (r.asterEnabled) {
        const aMtrs = Number(r.asterMeters ?? r.totalMeters ?? 0);
        const aRate = Number(r.asterRatePerMeter || 0);
        const aAmt = Number(r.asterAmount || 0);
        const aSr = r.asterSrNo ? ` (${r.asterSrNo})` : '';
        lines.push(
          `   ↳ Aster Lining [${r.asterProduct || 'Lining'}${aSr}]: ${aMtrs.toFixed(2)} Mtr × ₹${aRate} = ₹${aAmt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
        );
      }
    });
    if (payload.curtainSummary) {
      const s = payload.curtainSummary;
      lines.push(
        `Fabric (${s.totalMeters.toFixed(2)} Mtrs): ₹${s.fabricCost.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`,
        ...(Number(s.asterCost || 0) > 0 || Number(s.totalAsterMeters || 0) > 0
          ? [`Aster Lining (${Number(s.totalAsterMeters || 0).toFixed(2)} Mtrs): ₹${Number(s.asterCost || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`]
          : []),
        `Stitching (${s.totalPanna} Panna): ₹${s.stitchingCost.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
      );
      if (s.trackCost > 0) {
        lines.push(`Track/Channel (${s.trackFeet}ft): ₹${s.trackCost.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`);
      }
      if (s.installationCharge > 0) {
        lines.push(
          `Installation (${s.installationWindows} Win × ₹${s.installationRatePerWindow}): ₹${s.installationCharge.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
        );
      }
      if (s.extraWorkCharge > 0) {
        lines.push(`Extra Work: ₹${s.extraWorkCharge.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`);
      }
      if (s.transportCharge > 0) {
        lines.push(`Transport: ₹${s.transportCharge.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`);
      }
    }
    lines.push(
      `_Curtain Section Total: ₹${payload.curtainTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}_`,
      ''
    );
  }

  if (showRoman) {
    lines.push('*Roman Blinds Estimate:*');
    romanRows.forEach((r, idx) => {
      const clothPart = r.clothInfo ? ` [${r.clothInfo}]` : '';
      lines.push(
        `${idx + 1}. ${r.areaName || 'Window'}${clothPart} (${r.height}${r.heightUnit}×${r.width}${r.widthUnit}) — ${r.pannaCount || 0} Panna, ${Number(r.totalMeters || 0).toFixed(2)} Mtr = ₹${r.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
      );
    });
    if (payload.romanSummary) {
      const rs = payload.romanSummary;
      if (rs.makingAmount > 0) {
        lines.push(`Roman Mechanism (${rs.totalBillableSqFt.toFixed(2)} Sq.Ft): ₹${rs.makingAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`);
      }
      if (rs.installationCharge > 0) {
        lines.push(`Roman Installation: ₹${rs.installationCharge.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`);
      }
      if (rs.extraWorkCharge > 0) {
        lines.push(`Roman Extra Work: ₹${rs.extraWorkCharge.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`);
      }
    }
    lines.push(
      `_Roman Blinds Total: ₹${Number(payload.romanTotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}_`,
      ''
    );
  }

  if (showBlinds) {
    const blindLabel = (t?: string) =>
      BLIND_TYPE_OPTIONS.find((o) => o.value === t)?.short || 'Roller';
    lines.push('*Blinds Estimate:*');
    payload.blindsRows.forEach((r, idx) => {
      const clothPart = r.clothInfo ? ` [${r.clothInfo}]` : '';
      lines.push(
        `${idx + 1}. ${r.areaName || 'Window'} (${blindLabel(r.blindType)})${clothPart} (${r.height}${r.heightUnit}×${r.width}${r.widthUnit}) — ${r.billableSqFt.toFixed(2)} Sq.Ft = ₹${r.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
      );
    });
    if (payload.blindsSummary) {
      const bs = payload.blindsSummary;
      if (bs.installationCharge > 0) {
        lines.push(`Blinds Installation: ₹${bs.installationCharge.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`);
      }
      if (bs.extraWorkCharge > 0) {
        lines.push(`Blinds Extra Work: ₹${bs.extraWorkCharge.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`);
      }
    }
    lines.push(
      `_Blinds Section Total: ₹${payload.blindsTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}_`,
      ''
    );
  }

  if (showMattress) {
    lines.push('*Mattress Estimate:*');
    payload.mattressRows.forEach((r, idx) => {
      const modelPart = r.modelName ? ` [${r.modelName}${r.warranty ? `, ${r.warranty}` : ''}]` : '';
      const slabPart =
        r.slabHeightInches && r.slabWidthInches
          ? ` → Sheet ${r.slabHeightInches}"×${r.slabWidthInches}"`
          : '';
      const sqFt = r.billableSqFt ?? r.totalSqFt ?? 0;
      lines.push(
        `${idx + 1}. ${r.bedSize}${modelPart} (${r.height}${r.heightUnit}×${r.width}${r.widthUnit}${slabPart}, Dip ${r.dip}${r.dipUnit}) — ${sqFt.toFixed(2)} Sq.Ft = ₹${r.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
      );
    });
    if (payload.mattressSummary) {
      const ms = payload.mattressSummary;
      if (ms.transportCharge > 0) {
        lines.push(`Transportation: ₹${ms.transportCharge.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`);
      }
      if (ms.extraWorkCharge > 0) {
        lines.push(`Pillows / Protector / Extra: ₹${ms.extraWorkCharge.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`);
      }
    }
    lines.push(
      `_Mattress Section Total: ₹${payload.mattressTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}_`,
      ''
    );
  }

  if (showMosquito) {
    lines.push('*Mosquito Net Estimate:*');
    mosquitoRows.forEach((r, idx) => {
      lines.push(
        `${idx + 1}. ${r.windowName || 'Window'} [${r.brandColour}] (${r.height}${r.heightUnit}×${r.width}${r.widthUnit}, Roll ${r.matchedRollWidth}") — ${r.billableSqFt.toFixed(2)} Sq.Ft = ₹${r.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
      );
    });
    if (payload.mosquitoSummary) {
      const mqs = payload.mosquitoSummary;
      if (mqs.velcroAmount > 0) {
        lines.push(`Velcro (${mqs.totalVelcroMeters.toFixed(2)} Mtr): ₹${mqs.velcroAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`);
      }
      if (mqs.stitchingAmount > 0) {
        lines.push(`Stitching (${mqs.totalBillableSqFt.toFixed(2)} Sq.Ft): ₹${mqs.stitchingAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`);
      }
      if (mqs.laborCharge > 0) {
        lines.push(`Extra Labor / Fitting: ₹${mqs.laborCharge.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`);
      }
    }
    lines.push(
      `_Mosquito Net Total: ₹${Number(payload.mosquitoTotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}_`,
      ''
    );
  }

  const effectiveWaTotal =
    scope === 'all'
      ? payload.grandTotal
      : scope === 'curtain'
      ? payload.curtainTotal
      : scope === 'roman'
      ? Number(payload.romanTotal || 0)
      : scope === 'blinds'
      ? payload.blindsTotal
      : scope === 'mattress'
      ? payload.mattressTotal
      : Number(payload.mosquitoTotal || 0);

  lines.push(`*GRAND TOTAL: ₹${effectiveWaTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}*`);
  if (payload.shareUrl) {
    lines.push('', 'View / Download Estimate PDF:', payload.shareUrl);
  }

  const cachedBiz: any = payload.business || getCachedBusinessProfile() || {};
  const bizName = payload.businessName || cachedBiz.businessName || cachedBiz.name || 'JAMCO HOME DECOR';
  const bizPhone = payload.businessPhone || cachedBiz.mobile || cachedBiz.phone || '';
  const totalStr = `₹${effectiveWaTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;

  return applyBusinessWhatsAppTemplate({
    docKey: 'estimation',
    business: cachedBiz,
    defaultMessage: lines.join('\n'),
    vars: {
      customerName: payload.customerName || 'Customer',
      businessName: bizName,
      docNo: payload.estimateNumber || 'Draft',
      docType: 'Estimate',
      date: payload.estimateDate || '',
      amount: totalStr,
      received: '₹0.00',
      balance: totalStr,
      upiId: cachedBiz.bankDetails?.upiId || '',
      link: payload.shareUrl || '',
      phone: bizPhone,
    },
  });
}

export function buildEstimationWhatsAppUrl(
  payload: EstimationPdfPayload & { shareUrl?: string; copyType?: string; business?: any }
): string {
  const phone = (payload.customerPhone || '').replace(/\D/g, '');
  const text = encodeURIComponent(buildEstimationWhatsAppMessage(payload));
  return phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`;
}
