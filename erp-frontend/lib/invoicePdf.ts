'use client';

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
  if (invoice?._id && invoice?.shareToken) {
    lines.push(
      '',
      `View / Download Invoice PDF:`,
      `${baseOrigin}/view/invoice/${invoice._id}?token=${encodeURIComponent(invoice.shareToken)}`
    );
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

/**
 * Generates an exact PDF replica of the rendered official BizERP A4 Invoice element
 * via html2pdf.js (matching /print/invoice/[id] styling, theme, watermark & UPI QR).
 */
export async function generateInvoicePdfFromElement(
  element: HTMLElement,
  invoiceNumber: string
): Promise<GeneratedInvoicePdf> {
  const imgs = Array.from(element.querySelectorAll('img'));
  await Promise.all(
    imgs.map(
      (img) =>
        img.complete ||
        new Promise<void>((resolve) => {
          const done = () => resolve();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
          setTimeout(done, 1500);
        })
    )
  );

  const html2pdf = (await import('html2pdf.js')).default;
  const safeInvNo = String(invoiceNumber || 'Invoice').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const filename = `Invoice_${safeInvNo}.pdf`;

  const opt = {
    margin: 0,
    filename,
    image: { type: 'jpeg' as const, quality: 0.98 },
    html2canvas: { scale: 2, useCORS: true, allowTaint: true, logging: false },
    jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' as const },
  };

  const blob: Blob = await html2pdf().set(opt).from(element).outputPdf('blob');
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
