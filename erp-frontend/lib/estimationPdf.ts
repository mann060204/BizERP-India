import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  CurtainRowComputed,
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
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text('1. CURTAIN ESTIMATE', 14, y);
    y += 2;

    autoTable(doc, {
      startY: y,
      head: [[
        'Sr', 'Area / Room', 'H × W', 'Panno', 'Ready', 'Pana', 'Margin', 'Cut Ht', 'Mtrs', 'Rate/m', 'Stitching', 'Amount',
      ]],
      body: payload.curtainRows.map((r, i) => [
        String(i + 1),
        r.areaName || `Room ${i + 1}`,
        `${r.height} ${r.heightUnit} × ${r.width} ${r.widthUnit}`,
        `${r.pannoWidth}"`,
        `${r.readyWidthPerPana}"`,
        String(r.numberOfPana),
        `+${r.heightMargin}"`,
        `${r.cutHeightMeters.toFixed(4)}m`,
        r.totalMeters.toFixed(2),
        Number(r.ratePerMeter || 0).toFixed(0),
        fmtCurrency(r.stitchingAmount),
        fmtCurrency(r.totalAmount),
      ]),
      foot: [[
        '', 'Curtain Total', '', '', '', '', '', '',
        payload.curtainRows.reduce((s, r) => s + r.totalMeters, 0).toFixed(2),
        '', '',
        fmtCurrency(payload.curtainTotal),
      ]],
      theme: 'grid',
      styles: { fontSize: 7.5, cellPadding: 1.8 },
      headStyles: { fillColor: [30, 41, 59], textColor: 255 },
      footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
      margin: { left: 14, right: 14 },
    });
    y = ((doc as any).lastAutoTable?.finalY || y) + 7;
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
      lines.push(
        `${idx + 1}. ${r.areaName || 'Room'} (${r.height}${r.heightUnit}×${r.width}${r.widthUnit}) — ${r.numberOfPana} Pana, ${r.totalMeters.toFixed(2)} m = ₹${r.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
      );
    });
    lines.push(`_Curtain Subtotal: ₹${payload.curtainTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}_`, '');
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
