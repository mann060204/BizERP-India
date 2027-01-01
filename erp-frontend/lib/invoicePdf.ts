'use client';

import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  drawJsPdfWatermarkOnAllPages,
  getCachedThemeWatermark,
  prepareThemeWatermarkPng,
} from './pdfWatermark';

const NAVY: [number, number, number] = [30, 58, 138];
const DARK_BORDER: [number, number, number] = [31, 41, 55];
const ICE_BLUE_BG: [number, number, number] = [239, 246, 255];
const MUTED: [number, number, number] = [71, 85, 105];

const fmtNum = (n: any, dec = 2) => Number(n || 0).toFixed(dec);

export function formatWhatsAppPhone(rawMobile?: string): string {
  const digits = String(rawMobile || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits;
}

export function buildInvoiceWhatsAppMessage(invoice: any, business: any, originUrl?: string): string {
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
    const amt = Number(item?.taxableAmount || 0) + Number(item?.cgst || 0) + Number(item?.sgst || 0) + Number(item?.igst || 0) || Number(item?.quantity || 0) * Number(item?.rate || 0);
    return `${idx + 1}. ${name} (${item?.quantity || 0} ${item?.unit || 'Nos'}) - ₹${amt.toFixed(2)}`;
  });
  if (items.length > 5) {
    itemLines.push(`...and ${items.length - 5} more item(s)`);
  }

  const lines: string[] = [
    `Hello *${custName}*,`,
    '',
    `Please find your Invoice details from *${bizName}*:`,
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

  const baseOrigin =
    originUrl ||
    (typeof window !== 'undefined' ? window.location.origin : 'https://bizerp-frontend.vercel.app');
  if (invoice?._id) {
    lines.push('', `View / Download Invoice PDF:`, `${baseOrigin}/print/invoice/${invoice._id}`);
  }

  lines.push('', `Thank you for your business!${bizPhone ? `\nPh: ${bizPhone}` : ''}`);
  return lines.join('\n');
}

export interface GeneratedInvoicePdf {
  blob: Blob;
  file: File;
  filename: string;
  sizeKb: number;
  download: () => void;
}

export async function generateInvoicePdf(invoice: any, business: any): Promise<GeneratedInvoicePdf> {
  const rawLogo = business?.logoDataUrl || business?.logo || '';
  if (rawLogo) {
    await prepareThemeWatermarkPng(rawLogo).catch(() => null);
  }

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 10;
  const contentWidth = pageWidth - margin * 2;

  const isNonGst = invoice?.invoiceType === 'NON-GST';
  const bizName = String(business?.businessName || business?.name || 'JAMCO HOME DECOR').toUpperCase();
  const bizAddrLine1 = String(business?.address?.street || '').toUpperCase();
  const bizAddrLine2 = [
    business?.address?.city?.toUpperCase(),
    business?.address?.state?.toUpperCase(),
    business?.address?.pinCode,
  ]
    .filter(Boolean)
    .join(', ');
  const bizPhone = business?.mobile || business?.phone || '';

  // ── 1. Outer Header Box ──
  doc.setDrawColor(...DARK_BORDER);
  doc.setLineWidth(0.45);
  doc.rect(margin, 10, contentWidth, 26);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...NAVY);
  doc.text(bizName, margin + 3.5, 17, { maxWidth: contentWidth * 0.58 });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...MUTED);
  if (bizAddrLine1) doc.text(bizAddrLine1, margin + 3.5, 22, { maxWidth: contentWidth * 0.58 });
  if (bizAddrLine2) doc.text(bizAddrLine2, margin + 3.5, 26.5, { maxWidth: contentWidth * 0.58 });
  if (bizPhone) {
    doc.setFont('helvetica', 'bold');
    doc.text(`Ph: ${bizPhone}`, margin + 3.5, 31.5);
  }

  // Right Title Block
  const rightX = margin + contentWidth - 3.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(...DARK_BORDER);
  doc.text(isNonGst ? 'RETAIL INVOICE' : 'TAX INVOICE', rightX, 17, { align: 'right' });
  doc.setLineWidth(0.4);
  doc.line(margin + contentWidth * 0.62, 19, rightX, 19);
  doc.setFontSize(7.8);
  doc.setTextColor(...MUTED);
  doc.setFont('helvetica', 'normal');
  doc.text('Original Copy', rightX, 23, { align: 'right' });
  if (business?.gstin) {
    doc.setFont('helvetica', 'bold');
    doc.text(`GSTIN: ${business.gstin}`, rightX, 27.5, { align: 'right' });
  }
  if (business?.pan) {
    doc.text(`PAN: ${business.pan}`, rightX, 32, { align: 'right' });
  }

  // ── 2. Customer & Invoice Meta Grid ──
  const metaY = 36;
  const metaH = 27;
  doc.setDrawColor(...DARK_BORDER);
  doc.rect(margin, metaY, contentWidth, metaH);
  const splitX = margin + contentWidth * 0.52;
  doc.line(splitX, metaY, splitX, metaY + metaH);

  // Left: Billed To
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...NAVY);
  doc.text('Billed To (Customer Detail)', margin + 3, metaY + 4.8);
  doc.setDrawColor(203, 213, 225);
  doc.line(margin + 3, metaY + 6, splitX - 3, metaY + 6);

  doc.setFontSize(7.8);
  doc.setTextColor(15, 23, 42);
  const custName = String(invoice?.customerSnapshot?.name || 'Customer').toUpperCase();
  const custAddr = String(invoice?.customerSnapshot?.address || 'N/A').toUpperCase();
  const custPhone = String(invoice?.customerSnapshot?.mobile || invoice?.contactNo || 'N/A');
  const custGstin = String(invoice?.customerSnapshot?.gstin || 'N/A');

  doc.text(`Name    : ${custName}`, margin + 3, metaY + 10.5, { maxWidth: splitX - margin - 6 });
  doc.setFont('helvetica', 'normal');
  doc.text(`Address : ${custAddr}`, margin + 3, metaY + 15, { maxWidth: splitX - margin - 6 });
  doc.text(`Contact : ${custPhone}`, margin + 3, metaY + 20);
  doc.text(
    isNonGst ? `State   : ${String(invoice?.placeOfSupply || 'N/A').toUpperCase()}` : `GSTIN   : ${custGstin}`,
    margin + 3,
    metaY + 24.5
  );

  // Right: Invoice Meta
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...NAVY);
  doc.text('Invoice Details', splitX + 3, metaY + 4.8);
  doc.line(splitX + 3, metaY + 6, margin + contentWidth - 3, metaY + 6);

  doc.setFontSize(7.8);
  doc.setTextColor(15, 23, 42);
  const invDate = invoice?.invoiceDate ? new Date(invoice.invoiceDate).toLocaleDateString('en-GB') : '-';
  doc.text(`Invoice No.   : ${invoice?.invoiceNumber || '-'}`, splitX + 3, metaY + 10.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`Invoice Date  : ${invDate}`, splitX + 3, metaY + 15);
  doc.text(`Payment Mode  : ${invoice?.paymentMode || 'Cash'}`, splitX + 3, metaY + 19.5);
  doc.text(`Place/Supply  : ${String(invoice?.placeOfSupply || 'N/A').toUpperCase()}`, splitX + 3, metaY + 24);

  // ── 3. Line Items Table ──
  const lineItems: any[] = Array.isArray(invoice?.lineItems) ? invoice.lineItems : [];
  const head = isNonGst
    ? [['Sr', 'Product / Service Description', 'Qty', 'Rate', 'Total']]
    : [['Sr', 'Product / Service Description', 'HSN/SAC', 'Qty', 'Rate', 'Taxable', 'GST', 'Total']];

  const body = lineItems.map((item, idx) => {
    const pName =
      item?.printName || item?.productId?.printName || item?.productName || 'Item';
    const qtyStr = `${item?.quantity || 0} ${item?.unit || 'Nos'}`;
    const rateNum = Number(item?.rate || 0);
    const cgst = Number(item?.cgst || 0);
    const sgst = Number(item?.sgst || 0);
    const igst = Number(item?.igst || 0);
    const taxable = Number(item?.taxableAmount ?? Number(item?.quantity || 0) * rateNum);
    const gstAmt = cgst + sgst + igst;
    const totalAmt = taxable + gstAmt;

    if (isNonGst) {
      return [
        idx + 1,
        String(pName).toUpperCase(),
        qtyStr,
        rateNum.toFixed(2),
        (Number(item?.quantity || 0) * rateNum).toFixed(2),
      ];
    }
    return [
      idx + 1,
      String(pName).toUpperCase(),
      item?.hsnCode || '-',
      qtyStr,
      rateNum.toFixed(2),
      taxable.toFixed(2),
      `${item?.gstRate || 0}% (${gstAmt.toFixed(2)})`,
      totalAmt.toFixed(2),
    ];
  });

  autoTable(doc, {
    startY: metaY + metaH,
    margin: { left: margin, right: margin },
    styles: {
      fontSize: 7.5,
      cellPadding: 2,
      lineColor: DARK_BORDER,
      lineWidth: 0.25,
      textColor: [15, 23, 42],
    },
    headStyles: {
      fillColor: ICE_BLUE_BG,
      textColor: NAVY,
      fontStyle: 'bold',
      fontSize: 7.8,
      lineColor: DARK_BORDER,
      lineWidth: 0.3,
    },
    head,
    body,
    columnStyles: isNonGst
      ? {
          0: { halign: 'center', cellWidth: 10 },
          1: { halign: 'left' },
          2: { halign: 'center', cellWidth: 24 },
          3: { halign: 'right', cellWidth: 24 },
          4: { halign: 'right', cellWidth: 26, fontStyle: 'bold' },
        }
      : {
          0: { halign: 'center', cellWidth: 8 },
          1: { halign: 'left' },
          2: { halign: 'center', cellWidth: 18 },
          3: { halign: 'center', cellWidth: 20 },
          4: { halign: 'right', cellWidth: 20 },
          5: { halign: 'right', cellWidth: 22 },
          6: { halign: 'right', cellWidth: 24 },
          7: { halign: 'right', cellWidth: 24, fontStyle: 'bold' },
        },
  });

  // ── 4. Summary & Bank Footer Box ──
  const afterTableY = ((doc as any).lastAutoTable?.finalY || metaY + metaH + 20) + 2;
  const boxH = 44;
  const footerY = afterTableY + boxH > pageHeight - 16 ? (doc.addPage(), 14) : afterTableY;
  const leftW = contentWidth * 0.6;
  const rightW = contentWidth - leftW;

  doc.setDrawColor(...DARK_BORDER);
  doc.setLineWidth(0.35);
  doc.rect(margin, footerY, leftW, boxH);
  doc.rect(margin + leftW, footerY, rightW, boxH);

  // Left: Bank Details
  doc.setFillColor(...ICE_BLUE_BG);
  doc.rect(margin, footerY, leftW, 6.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(...NAVY);
  doc.text('OUR BANK & PAYMENT DETAILS', margin + 3, footerY + 4.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(15, 23, 42);
  doc.text(`Bank Name : ${business?.bankDetails?.bankName || 'N/A'}`, margin + 3, footerY + 11.5);
  doc.text(`A/C No    : ${business?.bankDetails?.accountNumber || 'N/A'}`, margin + 3, footerY + 16);
  doc.text(`IFSC Code : ${business?.bankDetails?.ifsc || 'N/A'}`, margin + 3, footerY + 20.5);
  doc.text(`UPI ID    : ${business?.bankDetails?.upiId || 'N/A'}`, margin + 3, footerY + 25);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(...NAVY);
  doc.text(`For, ${bizName}`, margin + 3, footerY + 35);
  doc.setFont('helvetica', 'normal');
  doc.text('Authorised Signatory', margin + 3, footerY + 40);

  // Right: Totals Summary
  doc.setFillColor(...ICE_BLUE_BG);
  doc.rect(margin + leftW, footerY, rightW, 6.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(...NAVY);
  doc.text('INVOICE SUMMARY', margin + leftW + 3, footerY + 4.5);

  const rxLabel = margin + leftW + 3;
  const rxVal = margin + contentWidth - 3;
  let ry = footerY + 11.5;
  const addSumLine = (lbl: string, val: string, bold = false, color: [number, number, number] = [15, 23, 42]) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 8.5 : 7.5);
    doc.setTextColor(...color);
    doc.text(lbl, rxLabel, ry);
    doc.text(val, rxVal, ry, { align: 'right' });
    ry += bold ? 5.2 : 4.5;
  };

  addSumLine(
    isNonGst ? 'Subtotal:' : 'Taxable Amount:',
    `Rs. ${fmtNum(isNonGst ? invoice?.subtotal : invoice?.totalTaxableAmount)}`
  );
  if (!isNonGst) {
    addSumLine('Total GST:', `Rs. ${fmtNum(invoice?.totalGST)}`);
  }
  const disc = Number(invoice?.totalDiscount || 0) + Number(invoice?.discountAmount || 0);
  if (disc > 0) addSumLine('Discount:', `-Rs. ${fmtNum(disc)}`, false, [185, 28, 28]);
  addSumLine('Grand Total:', `Rs. ${fmtNum(invoice?.grandTotal)}`, true, NAVY);
  addSumLine('Amount Received:', `Rs. ${fmtNum(invoice?.amountReceived)}`, false, [5, 150, 105]);
  const bal = Number(invoice?.balance ?? Math.max(0, Number(invoice?.grandTotal || 0) - Number(invoice?.amountReceived || 0)));
  addSumLine('Balance Due:', `Rs. ${fmtNum(bal)}`, true, bal > 0.01 ? [185, 28, 28] : [5, 150, 105]);

  // Watermark & Footer note
  const wmAsset =
    getCachedThemeWatermark(rawLogo) ||
    (business?.watermarkDataUrl
      ? {
          dataUrl: business.watermarkDataUrl,
          width: business.watermarkWidth || 200,
          height: business.watermarkHeight || 200,
        }
      : null);
  drawJsPdfWatermarkOnAllPages(doc, wmAsset);

  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(7);
    doc.setTextColor(...MUTED);
    doc.text(`${bizName} • Thank you for your business!`, margin, pageHeight - 5);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, pageHeight - 5, { align: 'right' });
  }

  const safeInvNo = String(invoice?.invoiceNumber || 'Invoice').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const filename = `Invoice_${safeInvNo}.pdf`;
  const blob = doc.output('blob');
  const file = new File([blob], filename, { type: 'application/pdf' });

  return {
    blob,
    file,
    filename,
    sizeKb: Math.max(1, Math.round(blob.size / 1024)),
    download: () => doc.save(filename),
  };
}
