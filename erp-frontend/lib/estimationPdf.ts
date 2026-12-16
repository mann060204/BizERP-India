import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  CurtainRowComputed,
  CurtainSectionSummary,
  CurtainSettings,
  BlindsRowComputed,
  MattressRowComputed,
} from './estimationCalculator';

export interface EstimationPdfPayload {
  businessName?: string;
  businessPhone?: string;
  businessAddress?: string;
  estimateNumber: string;
  estimateDate: string;
  customerName: string;
  customerPhone?: string;
  customerAddress?: string;
  curtainRows: CurtainRowComputed[];
  curtainSettings?: CurtainSettings;
  curtainSummary?: CurtainSectionSummary;
  blindsRows: BlindsRowComputed[];
  mattressRows: MattressRowComputed[];
  curtainTotal: number;
  blindsTotal: number;
  mattressTotal: number;
  grandTotal: number;
  notes?: string;
}

const fmtCurrency = (v: number) =>
  `Rs. ${(Number(v || 0)).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function exportEstimationPDF(payload: EstimationPdfPayload) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  let y = 14;

  // Header
  doc.setFontSize(15);
  doc.setFont('helvetica', 'bold');
  doc.text(payload.businessName || 'BizERP Estimate Book', 14, y);
  doc.setFontSize(12);
  doc.text('ESTIMATE / MEASUREMENT SHEET', 196, y, { align: 'right' });
  y += 5;

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(90, 98, 112);
  if (payload.businessAddress || payload.businessPhone) {
    doc.text(
      [payload.businessAddress, payload.businessPhone ? `Ph: ${payload.businessPhone}` : ''].filter(Boolean).join(' • '),
      14,
      y
    );
  }
  doc.text(`Estimate #: ${payload.estimateNumber || 'DRAFT'}  |  Date: ${payload.estimateDate}`, 196, y, {
    align: 'right',
  });
  y += 6;

  // Divider
  doc.setDrawColor(210, 215, 225);
  doc.line(14, y, 196, y);
  y += 5;

  // Customer Details
  doc.setTextColor(25, 30, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(`Customer: ${payload.customerName || 'Walk-in Customer'}`, 14, y);
  if (payload.customerPhone) {
    doc.text(`Phone: ${payload.customerPhone}`, 196, y, { align: 'right' });
  }
  y += 4.5;
  if (payload.customerAddress) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(`Address: ${payload.customerAddress}`, 14, y);
    y += 5;
  } else {
    y += 2;
  }

  // 1. Curtain Section
  if (payload.curtainRows.length > 0) {
    const totalPanna =
      payload.curtainSummary?.totalPanna ??
      payload.curtainRows.reduce((s, r) => s + r.numberOfPana, 0);
    const totalMtrs =
      payload.curtainSummary?.totalMeters ??
      payload.curtainRows.reduce((s, r) => s + r.totalMeters, 0);
    const activeMargin = payload.curtainSettings?.applyMarginInBackend === false
      ? 0
      : (payload.curtainSettings?.defaultHeightMargin ?? payload.curtainRows[0]?.heightMargin ?? 18);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(`1. CURTAIN ESTIMATE (+${activeMargin}" Backend Margin, 0.25m Step)`, 14, y);
    y += 2;

    autoTable(doc, {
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
        fmtCurrency(payload.curtainSummary?.fabricCost ?? payload.curtainRows.reduce((s, r) => s + r.fabricAmount, 0)),
      ]],
      theme: 'grid',
      styles: { fontSize: 7.5, cellPadding: 1.8 },
      headStyles: { fillColor: [30, 41, 59], textColor: 255 },
      footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
      margin: { left: 14, right: 14 },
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
      if (s.installationCharge > 0) {
        breakdownRows.push(['4. Installation Charge', 'Fitting & hardware mounting', fmtCurrency(s.installationCharge)]);
      }
      if (s.extraWorkCharge > 0) {
        breakdownRows.push(['5. Extra Work', 'Tie-backs, pelmet, alterations', fmtCurrency(s.extraWorkCharge)]);
      }
      if (s.transportCharge > 0) {
        breakdownRows.push(['6. Transport Charge', 'Site delivery & logistics', fmtCurrency(s.transportCharge)]);
      }

      autoTable(doc, {
        startY: y,
        head: [['Curtain Section Billing Breakdown', 'Calculation', 'Amount']],
        body: breakdownRows,
        foot: [['Curtain Section Total', '', fmtCurrency(s.grandSectionTotal)]],
        theme: 'grid',
        styles: { fontSize: 7.8, cellPadding: 1.8 },
        headStyles: { fillColor: [71, 85, 105], textColor: 255 },
        footStyles: { fillColor: [255, 247, 237], textColor: [194, 65, 12], fontStyle: 'bold' },
        columnStyles: { 2: { halign: 'right', fontStyle: 'bold' } },
        margin: { left: 14, right: 14 },
      });
      y = ((doc as any).lastAutoTable?.finalY || y) + 7;
    } else {
      y += 4;
    }
  }

  // 2. Blinds Section
  if (payload.blindsRows.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text('2. BLINDS ESTIMATE', 14, y);
    y += 2;

    autoTable(doc, {
      startY: y,
      head: [['Sr', 'Area / Window', 'Height × Width', 'Actual Sq.Ft', 'Min Sq.Ft', 'Billable Sq.Ft', 'Rate/Sq.Ft', 'Amount']],
      body: payload.blindsRows.map((r, i) => [
        String(i + 1),
        r.areaName || `Window ${i + 1}`,
        `${r.height} ${r.heightUnit} × ${r.width} ${r.widthUnit}`,
        r.actualSqFt.toFixed(2),
        String(r.minBillableSqFt),
        r.billableSqFt.toFixed(2),
        Number(r.ratePerSqFt || 0).toFixed(0),
        fmtCurrency(r.totalAmount),
      ]),
      foot: [['', 'Blinds Total', '', '', '', payload.blindsRows.reduce((s, r) => s + r.billableSqFt, 0).toFixed(2), '', fmtCurrency(payload.blindsTotal)]],
      theme: 'grid',
      styles: { fontSize: 7.8, cellPadding: 2 },
      headStyles: { fillColor: [30, 41, 59], textColor: 255 },
      footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
      margin: { left: 14, right: 14 },
    });
    y = ((doc as any).lastAutoTable?.finalY || y) + 7;
  }

  // 3. Mattress Section
  if (payload.mattressRows.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text('3. MATTRESS ESTIMATE', 14, y);
    y += 2;

    autoTable(doc, {
      startY: y,
      head: [['Sr', 'Bed Size', 'Height × Width', 'Dip (Depth)', 'Total Sq.Ft', 'Rate/Sq.Ft', 'Amount']],
      body: payload.mattressRows.map((r, i) => [
        String(i + 1),
        r.bedSize || 'Custom',
        `${r.height} ${r.heightUnit} × ${r.width} ${r.widthUnit}`,
        `${r.dip} ${r.dipUnit}`,
        r.totalSqFt.toFixed(2),
        Number(r.ratePerSqFt || 0).toFixed(0),
        fmtCurrency(r.totalAmount),
      ]),
      foot: [['', 'Mattress Total', '', '', payload.mattressRows.reduce((s, r) => s + r.totalSqFt, 0).toFixed(2), '', fmtCurrency(payload.mattressTotal)]],
      theme: 'grid',
      styles: { fontSize: 7.8, cellPadding: 2 },
      headStyles: { fillColor: [30, 41, 59], textColor: 255 },
      footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
      margin: { left: 14, right: 14 },
    });
    y = ((doc as any).lastAutoTable?.finalY || y) + 7;
  }

  // Grand Summary Box
  if (y > 260) {
    doc.addPage();
    y = 20;
  }
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(14, y, 182, 22, 2, 2, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`Curtains: ${fmtCurrency(payload.curtainTotal)}   |   Blinds: ${fmtCurrency(payload.blindsTotal)}   |   Mattress: ${fmtCurrency(payload.mattressTotal)}`, 18, y + 7.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.setTextColor(15, 118, 110);
  doc.text(`GRAND TOTAL: ${fmtCurrency(payload.grandTotal)}`, 18, y + 16.5);

  if (payload.notes) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(`Notes: ${payload.notes}`, 14, y + 29);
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
      if (s.trackCost > 0) lines.push(`Track/Channel (${s.trackFeet}ft): ₹${s.trackCost.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`);
      if (s.installationCharge > 0) lines.push(`Installation: ₹${s.installationCharge.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`);
      if (s.extraWorkCharge > 0) lines.push(`Extra Work: ₹${s.extraWorkCharge.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`);
      if (s.transportCharge > 0) lines.push(`Transport: ₹${s.transportCharge.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`);
    }
    lines.push(`_Curtain Section Total: ₹${payload.curtainTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}_`, '');
  }

  if (payload.blindsRows.length > 0) {
    lines.push('*Blinds Estimate:*');
    payload.blindsRows.forEach((r, idx) => {
      lines.push(
        `${idx + 1}. ${r.areaName || 'Window'} (${r.height}${r.heightUnit}×${r.width}${r.widthUnit}) — ${r.billableSqFt.toFixed(2)} Sq.Ft = ₹${r.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
      );
    });
    lines.push(`_Blinds Subtotal: ₹${payload.blindsTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}_`, '');
  }

  if (payload.mattressRows.length > 0) {
    lines.push('*Mattress Estimate:*');
    payload.mattressRows.forEach((r, idx) => {
      lines.push(
        `${idx + 1}. ${r.bedSize} (${r.height}${r.heightUnit}×${r.width}${r.widthUnit}, Dip ${r.dip}${r.dipUnit}) — ${r.totalSqFt.toFixed(2)} Sq.Ft = ₹${r.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
      );
    });
    lines.push(`_Mattress Subtotal: ₹${payload.mattressTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}_`, '');
  }

  lines.push(`*GRAND TOTAL: ₹${payload.grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}*`);
  const phone = (payload.customerPhone || '').replace(/\D/g, '');
  const text = encodeURIComponent(lines.join('\n'));
  return phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`;
}
