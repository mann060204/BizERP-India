import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  CurtainRowComputed,
  CurtainSectionSummary,
  CurtainSettings,
  BLIND_TYPE_OPTIONS,
  BlindsRowComputed,
  BlindsSectionSummary,
  BlindsSettings,
  MattressRowComputed,
} from './estimationCalculator';
import { getCachedBusinessProfile, fmtDate } from './report-export';

export interface EstimationPdfPayload {
  businessName?: string;
  businessPhone?: string;
  businessAddress?: string;
  businessGstin?: string;
  businessPan?: string;
  businessLogo?: string;
  estimateNumber: string;
  estimateDate: string;
  customerName: string;
  customerPhone?: string;
  customerAddress?: string;
  customerGstin?: string;
  curtainRows: CurtainRowComputed[];
  curtainSettings?: CurtainSettings;
  curtainSummary?: CurtainSectionSummary;
  blindsRows: BlindsRowComputed[];
  blindsSettings?: BlindsSettings;
  blindsSummary?: BlindsSectionSummary;
  mattressRows: MattressRowComputed[];
  curtainTotal: number;
  blindsTotal: number;
  mattressTotal: number;
  grandTotal: number;
  notes?: string;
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

export async function exportEstimationPDF(payload: EstimationPdfPayload) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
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
  const logoSrc = await resolveLogoPng(rawLogo);

  // ── 1. Bill-Print Style Header Box ────────────────────────────────────────
  const headerTop = margin;
  const headerHeight = 27;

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
  let metaRightY = headerTop + 14.5;
  if (bizGstin) {
    doc.text(`GSTIN: ${bizGstin}`, rightX, metaRightY, { align: 'right' });
    metaRightY += 3.8;
  }
  if (bizPan) {
    doc.text(`PAN: ${bizPan}`, rightX, metaRightY, { align: 'right' });
    metaRightY += 3.8;
  }
  doc.setFont('helvetica', 'normal');
  doc.text(`Est #: ${payload.estimateNumber || 'DRAFT'}`, rightX, Math.min(metaRightY, headerTop + 22.8), {
    align: 'right',
  });

  // ── 2. Split Meta Strip (Customer Detail + Estimate Details) ──────────────
  const metaTop = headerTop + headerHeight;
  const metaHeight = 20;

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
  doc.text('ESTIMATE DETAILS', splitX + 3.5, metaTop + 5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(...BODY_TEXT);
  const activeMargin =
    payload.curtainSettings?.applyMarginInBackend === false
      ? 0
      : (payload.curtainSettings?.defaultHeightMargin ?? payload.curtainRows[0]?.heightMargin ?? 18);
  const pannaModeLabel = payload.curtainSettings?.pannaMode === 'manual' ? 'Manual' : 'Auto (Width)';

  doc.text(`Estimate No.   : ${payload.estimateNumber || 'DRAFT'}`, splitX + 3.5, metaTop + 9.5);
  doc.text(`Estimate Date  : ${fmtDate(payload.estimateDate)}`, splitX + 3.5, metaTop + 13.5);
  if (payload.curtainRows.length > 0) {
    doc.text(
      `Curtain Rules  : Panna ${pannaModeLabel} • +${activeMargin}" Margin`,
      splitX + 3.5,
      metaTop + 17.5
    );
  }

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

  // ── 3. Section 1: Curtain Estimate ────────────────────────────────────────
  if (payload.curtainRows.length > 0) {
    const totalPanna =
      payload.curtainSummary?.totalPanna ??
      payload.curtainRows.reduce((s, r) => s + r.numberOfPana, 0);
    const totalMtrs =
      payload.curtainSummary?.totalMeters ??
      payload.curtainRows.reduce((s, r) => s + r.totalMeters, 0);
    const totalFabricAmt =
      payload.curtainSummary?.fabricCost ??
      payload.curtainRows.reduce((s, r) => s + r.fabricAmount, 0);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...NAVY);
    doc.text('1. CURTAIN ESTIMATE', margin, y);
    y += 2;

    autoTable(doc, {
      ...billTableBase,
      startY: y,
      head: [['Sr', 'Area / Room', 'Cloth / File & Sr No.', 'Height', 'Width', 'Panna', 'Total Mtrs', 'Rate/m', 'Fabric Amt']],
      body: payload.curtainRows.map((r, i) => [
        String(i + 1),
        r.areaName || `Room ${i + 1}`,
        r.clothInfo || '-',
        `${r.height} ${r.heightUnit}`,
        `${r.width} ${r.widthUnit}`,
        String(r.numberOfPana),
        `${r.totalMeters.toFixed(2)} Mtr`,
        `Rs. ${Number(r.ratePerMeter || 0).toFixed(0)}`,
        fmtCurrency(r.fabricAmount),
      ]),
      foot: [[
        '', 'All Totals', '', '', '',
        `${totalPanna} Panna`,
        `${totalMtrs.toFixed(2)} Mtrs`,
        '',
        fmtCurrency(totalFabricAmt),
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
      const breakdownRows: string[][] = [
        ['1. Total Fabric Cost (Room-Wise Sum)', `Total ${s.totalMeters.toFixed(2)} Mtrs across all rooms`, fmtCurrency(s.fabricCost)],
        ['2. Stitching Cost (Panna-Wise)', `${s.totalPanna} Panna x Rs. ${stitchingRate}/Panna`, fmtCurrency(s.stitchingCost)],
      ];
      if (s.trackCost > 0 || s.trackFeet > 0) {
        breakdownRows.push(['3. Track / Channel', `${s.trackFeet} Ft x Rs. ${s.trackRatePerFt}/Ft`, fmtCurrency(s.trackCost)]);
      }
      if (s.installationCharge > 0 || s.installationWindows > 0) {
        breakdownRows.push([
          '4. Installation Charge (Per Window)',
          `${s.installationWindows} Win x Rs. ${s.installationRatePerWindow}/Window`,
          fmtCurrency(s.installationCharge),
        ]);
      }
      if (s.extraWorkCharge > 0) {
        breakdownRows.push(['5. Extra Work', 'Tie-backs, pelmet, alterations', fmtCurrency(s.extraWorkCharge)]);
      }
      if (s.transportCharge > 0) {
        breakdownRows.push(['6. Transport Charge', 'Site delivery & logistics', fmtCurrency(s.transportCharge)]);
      }

      autoTable(doc, {
        ...billTableBase,
        startY: y,
        head: [['Curtain Section Billing Breakdown', 'Calculation', 'Amount']],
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

  // ── 4. Section 2: Blinds Estimate ─────────────────────────────────────────
  if (payload.blindsRows.length > 0) {
    const blindLabel = (t?: string) =>
      BLIND_TYPE_OPTIONS.find((o) => o.value === t)?.short || 'Roller';

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...NAVY);
    doc.text('2. BLINDS ESTIMATE', margin, y);
    y += 2;

    autoTable(doc, {
      ...billTableBase,
      startY: y,
      head: [['Sr', 'Area / Window', 'Type', 'Cloth / File', 'Height × Width', 'Panna / Mtrs', 'Billable Sq.Ft', 'Rate', 'Amount']],
      body: payload.blindsRows.map((r, i) => {
        const isRoman = r.isRoman || r.blindType === 'roman';
        return [
          String(i + 1),
          r.areaName || `Window ${i + 1}`,
          blindLabel(r.blindType),
          r.clothInfo || '-',
          `${r.height} ${r.heightUnit} × ${r.width} ${r.widthUnit}`,
          isRoman ? `${r.pannaCount || 0}P • ${Number(r.totalMeters || 0).toFixed(2)}m` : '-',
          Number(r.billableSqFt || 0).toFixed(2),
          `Rs. ${Number(r.ratePerSqFt || 0).toFixed(0)}${isRoman ? '/m' : '/sf'}`,
          fmtCurrency(r.totalAmount),
        ];
      }),
      foot: [[
        '', 'Blinds Subtotal', '', '', '',
        payload.blindsSummary?.romanPanna
          ? `${payload.blindsSummary.romanPanna}P • ${payload.blindsSummary.romanMeters.toFixed(2)}m`
          : '',
        (payload.blindsSummary?.totalBillableSqFt ?? payload.blindsRows.reduce((s, r) => s + r.billableSqFt, 0)).toFixed(2),
        '',
        fmtCurrency(payload.blindsSummary?.blindsSubtotal ?? payload.blindsRows.reduce((s, r) => s + r.totalAmount, 0)),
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

    if (payload.blindsSummary) {
      const bs = payload.blindsSummary;
      const minSqFt = payload.blindsSettings?.defaultMinBillableSqFt ?? 12;
      const bRows: string[][] = [];
      if (bs.romanClothAmount > 0 || bs.romanPanna > 0) {
        bRows.push([
          '1. Roman Blinds Cloth Amount',
          `${bs.romanPanna} Panna • ${bs.romanMeters.toFixed(2)} Mtrs`,
          fmtCurrency(bs.romanClothAmount),
        ]);
      }
      if (bs.romanMakingAmount > 0 || bs.romanBillableSqFt > 0) {
        bRows.push([
          '2. Roman Stitching & Channel Mechanism',
          `${bs.romanBillableSqFt.toFixed(2)} Sq.Ft x Rs. ${bs.romanMakingRate}/Sq.Ft`,
          fmtCurrency(bs.romanMakingAmount),
        ]);
      }
      if (bs.otherBlindsAmount > 0 || bs.otherBlindsSqFt > 0) {
        bRows.push([
          '3. Roller / Zebra / Digital / Chip Blinds',
          `${bs.otherBlindsSqFt.toFixed(2)} Billable Sq.Ft (Min ${minSqFt} Sq.Ft)`,
          fmtCurrency(bs.otherBlindsAmount),
        ]);
      }
      if (bs.installationCharge > 0) {
        bRows.push([
          '4. Blinds Installation Charge',
          'Bracket fitting & blind mounting',
          fmtCurrency(bs.installationCharge),
        ]);
      }
      if (bs.extraWorkCharge > 0) {
        bRows.push([
          '5. Extra Work / Transport',
          'Motorization, side channels, delivery',
          fmtCurrency(bs.extraWorkCharge),
        ]);
      }

      if (bRows.length > 0) {
        autoTable(doc, {
          ...billTableBase,
          startY: y,
          head: [['Blinds Section Billing Breakdown', 'Calculation', 'Amount']],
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

  // ── 5. Section 3: Mattress Estimate ───────────────────────────────────────
  if (payload.mattressRows.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...NAVY);
    doc.text('3. MATTRESS ESTIMATE', margin, y);
    y += 2;

    autoTable(doc, {
      ...billTableBase,
      startY: y,
      head: [['Sr', 'Bed Size', 'Height × Width', 'Dip (Depth)', 'Total Sq.Ft', 'Rate/Sq.Ft', 'Amount']],
      body: payload.mattressRows.map((r, i) => [
        String(i + 1),
        r.bedSize || 'Custom',
        `${r.height} ${r.heightUnit} × ${r.width} ${r.widthUnit}`,
        `${r.dip} ${r.dipUnit}`,
        r.totalSqFt.toFixed(2),
        `Rs. ${Number(r.ratePerSqFt || 0).toFixed(0)}`,
        fmtCurrency(r.totalAmount),
      ]),
      foot: [[
        '', 'Mattress Total', '', '',
        payload.mattressRows.reduce((s, r) => s + r.totalSqFt, 0).toFixed(2),
        '',
        fmtCurrency(payload.mattressTotal),
      ]],
      columnStyles: {
        0: { halign: 'center', cellWidth: 8 },
        1: { fontStyle: 'bold' },
        4: { halign: 'right', fontStyle: 'bold' },
        5: { halign: 'right' },
        6: { halign: 'right', fontStyle: 'bold' },
      },
    });
    y = ((doc as any).lastAutoTable?.finalY || y) + 6;
  }

  // ── 6. Bill-Print Split Summary Footer Box ────────────────────────────────
  const summaryBoxHeight = 32;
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
  doc.text(`Rupees ${numberToWords(payload.grandTotal)} Only`, boxX + 2.5, y + 7.5, {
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
    '1. This is a measurement & price estimation sheet, not a GST tax invoice.\n2. Final measurements will be confirmed before fabric cutting.';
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

  const sumLines: [string, number][] = [];
  if (payload.curtainTotal > 0 || payload.curtainRows.length > 0) {
    sumLines.push(['Curtains Section', payload.curtainTotal]);
  }
  if (payload.blindsTotal > 0 || payload.blindsRows.length > 0) {
    sumLines.push(['Blinds Section', payload.blindsTotal]);
  }
  if (payload.mattressTotal > 0 || payload.mattressRows.length > 0) {
    sumLines.push(['Mattress Section', payload.mattressTotal]);
  }

  let sy = y + 10.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...BODY_TEXT);
  sumLines.slice(0, 3).forEach(([label, val]) => {
    doc.text(label, rightBoxX + 2.5, sy);
    doc.setFont('helvetica', 'bold');
    doc.text(fmtCurrency(val), margin + contentWidth - 2.5, sy, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    sy += 4.5;
  });

  // Grand Total Strip at Bottom Right
  const gtY = y + summaryBoxHeight - 8;
  doc.setFillColor(...ICE_BLUE_BG);
  doc.rect(rightBoxX, gtY, rightW, 8, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...NAVY);
  doc.text('GRAND TOTAL', rightBoxX + 2.5, gtY + 5.4);
  doc.text(fmtCurrency(payload.grandTotal), margin + contentWidth - 2.5, gtY + 5.4, {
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

  const safeNum = (payload.estimateNumber || 'estimate').replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`${safeNum}.pdf`);
}

export function buildEstimationWhatsAppUrl(payload: EstimationPdfPayload): string {
  const lines: string[] = [
    `*${payload.businessName || 'Estimate Book'}*`,
    `Estimate #: *${payload.estimateNumber || 'Draft'}* (${payload.estimateDate})`,
    `Customer: *${payload.customerName || 'Customer'}*`,
    '',
  ];

  if (payload.curtainRows.length > 0) {
    lines.push('*Curtain Estimate:*');
    payload.curtainRows.forEach((r, idx) => {
      const clothPart = r.clothInfo ? ` [${r.clothInfo}]` : '';
      lines.push(
        `${idx + 1}. ${r.areaName || 'Room'}${clothPart} (${r.height}${r.heightUnit} × ${r.width}${r.widthUnit}) — ${r.numberOfPana} Panna, ${r.totalMeters.toFixed(2)} Mtr × ₹${r.ratePerMeter} = ₹${r.fabricAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
      );
    });
    if (payload.curtainSummary) {
      const s = payload.curtainSummary;
      lines.push(
        `Fabric (${s.totalMeters.toFixed(2)} Mtrs): ₹${s.fabricCost.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`,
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

  if (payload.blindsRows.length > 0) {
    const blindLabel = (t?: string) =>
      BLIND_TYPE_OPTIONS.find((o) => o.value === t)?.short || 'Roller';
    lines.push('*Blinds Estimate:*');
    payload.blindsRows.forEach((r, idx) => {
      const clothPart = r.clothInfo ? ` [${r.clothInfo}]` : '';
      const isRoman = r.isRoman || r.blindType === 'roman';
      const qtyPart = isRoman
        ? `${r.pannaCount || 0} Panna, ${Number(r.totalMeters || 0).toFixed(2)} Mtr`
        : `${r.billableSqFt.toFixed(2)} Sq.Ft`;
      lines.push(
        `${idx + 1}. ${r.areaName || 'Window'} (${blindLabel(r.blindType)})${clothPart} (${r.height}${r.heightUnit}×${r.width}${r.widthUnit}) — ${qtyPart} = ₹${r.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
      );
    });
    if (payload.blindsSummary) {
      const bs = payload.blindsSummary;
      if (bs.romanMakingAmount > 0) {
        lines.push(`Roman Mechanism (${bs.romanBillableSqFt.toFixed(2)} Sq.Ft): ₹${bs.romanMakingAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`);
      }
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

  if (payload.mattressRows.length > 0) {
    lines.push('*Mattress Estimate:*');
    payload.mattressRows.forEach((r, idx) => {
      lines.push(
        `${idx + 1}. ${r.bedSize} (${r.height}${r.heightUnit}×${r.width}${r.widthUnit}, Dip ${r.dip}${r.dipUnit}) — ${r.totalSqFt.toFixed(2)} Sq.Ft = ₹${r.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
      );
    });
    lines.push(
      `_Mattress Subtotal: ₹${payload.mattressTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}_`,
      ''
    );
  }

  lines.push(`*GRAND TOTAL: ₹${payload.grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}*`);
  const phone = (payload.customerPhone || '').replace(/\D/g, '');
  const text = encodeURIComponent(lines.join('\n'));
  return phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`;
}
