'use client';
import { useEffect, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Loader2, Download, Printer } from 'lucide-react';
import toast from 'react-hot-toast';
import PrintColorSelect from '../../../../components/shared/PrintColorSelect';
import { PRINT_COLOR_STORAGE_KEY } from '../../../../lib/printThemes';
import InvoiceA4Document, { getPrintedInvoiceItemName } from '../../../../components/sales/InvoiceA4Document';
import { generateOfficialInvoicePdf } from '../../../../lib/invoicePdf';
import { STAMP_STYLE_OPTIONS } from '../../../../lib/rubberStamp';

// Helper to convert number to words
function numberToWords(num: number): string {
  const a = ['', 'One ', 'Two ', 'Three ', 'Four ', 'Five ', 'Six ', 'Seven ', 'Eight ', 'Nine ', 'Ten ', 'Eleven ', 'Twelve ', 'Thirteen ', 'Fourteen ', 'Fifteen ', 'Sixteen ', 'Seventeen ', 'Eighteen ', 'Nineteen '];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  
  if ((num = num.toString().replace(/[\, ]/g, '') as any) != parseFloat(num as any)) return 'Not a Number';
  let n = parseInt(num as any, 10);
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

export default function PrintableInvoicePage() {
  const { id } = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [invoice, setInvoice] = useState<any>(null);
  const [business, setBusiness] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [copyType, setCopyType] = useState('Original Copy');
  const [printFormat, setPrintFormat] = useState('');
  const [showDescription, setShowDescription] = useState(false);
  const [printColor, setPrintColor] = useState<string>('classic-navy');
  const [stampStyle, setStampStyle] = useState<string>('none');
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [accessMode, setAccessMode] = useState<'customer' | 'staff'>('customer');
  const shareToken = searchParams.get('token') || '';
  const isCustomerView = accessMode !== 'staff';

  const getPrintedName = getPrintedInvoiceItemName;

  useEffect(() => {
    const fetchData = async () => {
      const staffToken = typeof window !== 'undefined' ? localStorage.getItem('erp_token') : null;
      if (!staffToken && !shareToken.trim()) {
        setLoading(false);
        router.replace('/login');
        return;
      }

      try {
        const isDev = process.env.NODE_ENV !== 'production';
        const baseUrl = isDev
          ? `/backend-api/public/invoice/${id}`
          : `https://bizerp-api.vercel.app/api/v1/public/invoice/${id}`;
        const fetchUrl = shareToken.trim()
          ? `${baseUrl}?token=${encodeURIComponent(shareToken.trim())}`
          : baseUrl;

        const headers: Record<string, string> = {};
        if (staffToken && !shareToken.trim()) {
          headers.Authorization = `Bearer ${staffToken}`;
        }

        const res = await fetch(fetchUrl, { headers });
        if (res.status === 401 || res.status === 403) {
          if (staffToken && !shareToken.trim() && typeof window !== 'undefined') {
            localStorage.removeItem('erp_token');
            router.replace('/login');
            return;
          }
          throw new Error('Unauthorized: Valid login or invoice link required.');
        }
        if (!res.ok) throw new Error(`HTTP Error: ${res.status} ${res.statusText}`);

        const data = await res.json();
        const resolvedMode: 'customer' | 'staff' =
          data.accessMode === 'staff' && Boolean(staffToken) && !shareToken.trim()
            ? 'staff'
            : 'customer';
        setAccessMode(resolvedMode);
        setInvoice(data.invoice);
        setBusiness(data.business);
        setShowDescription(Boolean(data.invoice?.printDescription));
        setPrintColor(
          data.business?.printColorTheme ||
            (typeof window !== 'undefined' ? localStorage.getItem(PRINT_COLOR_STORAGE_KEY) : null) ||
            'classic-navy'
        );
        setStampStyle(data.business?.stampStyle || 'none');

        // Auto print / share only in authenticated staff mode
        if (resolvedMode === 'staff') {
          setTimeout(() => {
            if (searchParams.get('action') === 'share') handleSharePdf();
            else if (searchParams.get('action') === 'print' || !searchParams.get('action')) window.print();
          }, 800);
        }
      } catch (e: any) {
        console.error('Fetch error:', e);
        toast.error(`Error: ${e.message}`);
        setInvoice({ __error: e.message });
      } finally {
        setLoading(false);
      }
    };
    if (id) fetchData();
  }, [id, shareToken, router]);

  if (loading) return <div className="flex justify-center items-center h-screen bg-white"><Loader2 className="w-12 h-12 animate-spin text-gray-400" /></div>;
  if (invoice?.__error) return <div className="p-10 text-center text-red-500 font-bold bg-white min-h-screen">Error: {invoice.__error}</div>;
  if (!invoice || !business) return <div className="p-10 text-center text-red-500 font-bold bg-white min-h-screen">Invoice not found</div>;

  
  const handleDownloadPdfOnly = async () => {
    if (!invoice || !business) return;
    setDownloadingPdf(true);
    try {
      const pdf = await generateOfficialInvoicePdf(invoice, business, {
        copyType: isCustomerView ? 'Original Copy' : copyType,
        showDescription: isCustomerView ? Boolean(invoice.printDescription) : showDescription,
        printColor: isCustomerView ? (business.printColorTheme || 'classic-navy') : printColor,
        stampStyle: isCustomerView ? (business.stampStyle || 'none') : stampStyle,
      });
      pdf.download();
      toast.success(`Downloaded ${pdf.filename}`);
    } catch (e) {
      console.error(e);
      toast.error('Failed to download Invoice PDF');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleSharePdf = async () => {
    try {
      if (!invoice || !business) return;

      const pdf = await generateOfficialInvoicePdf(invoice, business, {
        copyType: isCustomerView ? 'Original Copy' : copyType,
        showDescription: isCustomerView ? Boolean(invoice.printDescription) : showDescription,
        printColor: isCustomerView ? (business.printColorTheme || 'classic-navy') : printColor,
        stampStyle: isCustomerView ? (business.stampStyle || 'none') : stampStyle,
      });
      if (navigator.canShare && navigator.canShare({ files: [pdf.file] })) {
        await navigator.share({
          title: `Invoice ${invoice.invoiceNumber}`,
          text: `Hello ${invoice.customerSnapshot?.name}, please find attached your invoice.`,
          files: [pdf.file],
        });
      } else {
        pdf.download();
        toast.success('PDF downloaded. Please attach it to your email/message manually.', { duration: 5000 });
      }
    } catch (e) {
      console.error(e);
      toast.error('Failed to share PDF');
    }
  };

  const template = isCustomerView ? 'A4' : printFormat || business.invoiceTemplate || 'A4';
  const isInterState = invoice.isInterState;

  if (template === 'POS') {
    return (
      <>
      <div className="print:hidden fixed top-0 left-0 right-0 bg-slate-800 text-white p-3 flex justify-between items-center z-50 shadow-md">
        <span className="text-sm font-medium">Invoice {invoice.invoiceNumber}</span>
        
        <div className="flex gap-2 items-center">
          <select value={copyType} onChange={e => setCopyType(e.target.value)} className="text-xs bg-slate-700 border-none rounded px-2 py-1 text-white outline-none">
            <option value="Original Copy">Original Copy</option>
                  <option value="Duplicate Copy">Duplicate Copy</option>
                  <option value="1st Copy">1st Copy</option>
                  <option value="2nd Copy">2nd Copy</option>
                  <option value="Extra Copy">Extra Copy</option>
                </select>
          <select value={printFormat || ''} onChange={e => setPrintFormat(e.target.value)} className="text-xs bg-slate-700 border-none rounded px-2 py-1 text-white outline-none">
            <option value="">Default Format</option>
            <option value="A4">A4</option>
            <option value="POS">Thermal Receipt (POS)</option>
          </select>
          <PrintColorSelect value={printColor} onChange={setPrintColor} />
          <label className="flex items-center gap-1.5 text-xs bg-slate-700 px-2.5 py-1 rounded cursor-pointer select-none">
            <input type="checkbox" checked={showDescription} onChange={e => setShowDescription(e.target.checked)} className="accent-blue-500" />
            Print Description
          </label>
          <button onClick={() => window.print()} className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm font-bold shadow transition">Print</button>
     <button onClick={() => handleSharePdf()} className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-sm font-bold shadow transition">Share PDF</button>
     
        </div>
  
      </div>
      <div className="bg-white min-h-screen text-black print:p-0 p-8 pt-20 font-sans flex justify-center">
        <div id="invoice-print-area" className="w-[80mm] bg-white print:shadow-none shadow-lg print:p-0 p-4 text-[12px] leading-tight font-mono">
          <div className="text-center mb-4">
            {business.logo && <img src={business.logo} alt="Logo" className="w-16 h-16 mx-auto mb-2 object-contain grayscale" />}
            <h1 className="text-xl font-bold uppercase">{business.businessName || business.name}</h1>
            <p>{business.address?.street}</p>
            <p>{business.address?.city}, {business.address?.state} {business.gstin?.length >= 2 && `(${business.gstin.substring(0, 2)})`}</p>
            {business.gstin && <p>GSTIN: {business.gstin}</p>}
            <p>Ph: {business.mobile || business.phone}</p>
          </div>
          
          <div className="border-t border-dashed border-black py-2 mb-2">
            <p className="text-center font-bold pb-1">{copyType}</p>
            <p><strong>Inv No:</strong> {invoice.invoiceNumber}</p>
            <p><strong>Date:</strong> {new Date(invoice.invoiceDate).toLocaleDateString('en-IN')}</p>
            <p><strong>Payment:</strong> {invoice.paymentMode}</p>
            {invoice.txnId && <p><strong>Txn ID:</strong> {invoice.txnId}</p>}
            {invoice.deliveryRemarks && <p><strong>Delivery Note:</strong> {invoice.deliveryRemarks}</p>}
            {invoice.paymentHistory && invoice.paymentHistory.length > 0 && (
              <div className="mt-1 border-t border-dashed border-gray-300 pt-1">
                <strong>Payment Hist:</strong>
                {invoice.paymentHistory.map((p: any, i: number) => (
                   <p key={i} className="pl-2">- {new Date(p.date).toLocaleDateString('en-GB')}: {p.mode}{p.bankId && p.bankId.bankName ? ` (${p.bankId.bankName})` : ''} ₹{p.amount}</p>
                ))}
              </div>
            )}
            <p><strong>Customer:</strong> {invoice.customerSnapshot.name}</p>
            {invoice.customerSnapshot.mobile && <p><strong>Phone:</strong> {invoice.customerSnapshot.mobile}</p>}
          </div>

          <div className="overflow-x-auto w-full">
          <table className="w-full text-left mb-2 border-t border-b border-dashed border-black py-2">
            <thead>
              <tr>
                <th className="py-1">Item</th>
                <th className="py-1 text-right">Qty</th>
                <th className="py-1 text-right">Amt</th>
              </tr>
            </thead>
            <tbody>
              {invoice.lineItems.map((item: any, idx: number) => (
                <tr key={idx}>
                  <td className="py-1 pr-1">
                    <span className="font-bold">{getPrintedName(item)}</span>
                    {showDescription && item.description && <span className="block text-[10px] text-gray-700">{item.description}</span>}
                  </td>
                  <td className="py-1 text-right whitespace-nowrap">{item.quantity} x {item.rate}</td>
                  <td className="py-1 text-right font-bold">{(item.taxableAmount + item.cgst + item.sgst + item.igst).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>

          <div className="space-y-1 mb-4 text-right">
            <p>Subtotal: {invoice.totalTaxableAmount.toFixed(2)}</p>
            {isInterState ? (
              <p>IGST: {invoice.totalIGST.toFixed(2)}</p>
            ) : (
              <>
                <p>CGST: {invoice.totalCGST.toFixed(2)}</p>
                <p>SGST: {invoice.totalSGST.toFixed(2)}</p>
              </>
            )}
            <p className="text-lg font-bold border-t border-dashed border-black pt-1">Total: ₹{invoice.grandTotal.toFixed(2)}</p>
            <p>Paid: {invoice.amountReceived.toFixed(2)}</p>
            <p>Balance: {invoice.balance.toFixed(2)}</p>
          </div>

          <div className="text-center border-t border-dashed border-black pt-4">
            <p className="font-bold">Thank You!</p>
            <p>Visit Again</p>
          </div>


        </div>
      </div>
      </>
    );
  }

  // A4 Template (Matches specific photo layout)
  return (
    <>
      <style dangerouslySetInnerHTML={{__html: `
        @media print {
          @page { size: A4; margin: 0; }
          body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .a4-page { width: 210mm !important; height: 297mm !important; margin: 0 !important; padding: 10mm !important; }
        }
      `}} />
      <div className="print:hidden fixed top-0 left-0 right-0 bg-slate-800 text-white p-3 flex justify-between items-center z-50 shadow-md">
        <span className="text-sm font-medium">
          {business.businessName || business.name || 'BizERP'} — Invoice {invoice.invoiceNumber}
        </span>

        {isCustomerView ? (
          <div className="flex gap-2 items-center">
            <button
              type="button"
              onClick={handleDownloadPdfOnly}
              disabled={downloadingPdf}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-sm font-bold shadow transition disabled:opacity-60"
            >
              {downloadingPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              Download PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm font-bold shadow transition"
            >
              <Printer className="w-4 h-4" />
              Print
            </button>
          </div>
        ) : (
          <div className="flex gap-2 items-center">
            <select value={copyType} onChange={e => setCopyType(e.target.value)} className="text-xs bg-slate-700 border-none rounded px-2 py-1 text-white outline-none">
              <option value="Original Copy">Original Copy</option>
              <option value="Duplicate Copy">Duplicate Copy</option>
              <option value="1st Copy">1st Copy</option>
              <option value="2nd Copy">2nd Copy</option>
              <option value="Extra Copy">Extra Copy</option>
            </select>
            <select value={printFormat || ''} onChange={e => setPrintFormat(e.target.value)} className="text-xs bg-slate-700 border-none rounded px-2 py-1 text-white outline-none">
              <option value="">Default Format</option>
              <option value="A4">A4</option>
              <option value="POS">Thermal Receipt (POS)</option>
            </select>
            <PrintColorSelect value={printColor} onChange={setPrintColor} />
            <select
              value={stampStyle}
              onChange={(e) => setStampStyle(e.target.value)}
              className="text-xs bg-slate-700 border-none rounded px-2 py-1 text-white outline-none max-w-[140px]"
              title="Rubber Stamp Style"
            >
              {STAMP_STYLE_OPTIONS.map((st) => (
                <option key={st.key} value={st.key}>
                  {st.label}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-1.5 text-xs bg-slate-700 px-2.5 py-1 rounded cursor-pointer select-none">
              <input type="checkbox" checked={showDescription} onChange={e => setShowDescription(e.target.checked)} className="accent-blue-500" />
              Print Description
            </label>
            <button onClick={() => window.print()} className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm font-bold shadow transition">Print</button>
            <button onClick={() => handleSharePdf()} className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-sm font-bold shadow transition">Share PDF</button>
          </div>
        )}
      </div>
      <div className="bg-[#525659] min-h-screen text-black print:bg-white print:p-0 p-4 sm:p-8 pt-20 font-sans flex justify-center text-[11px] overflow-x-auto">
        <InvoiceA4Document
          id="invoice-print-area"
          invoice={invoice}
          business={business}
          copyType={isCustomerView ? 'Original Copy' : copyType}
          showDescription={isCustomerView ? Boolean(invoice.printDescription) : showDescription}
          printColor={isCustomerView ? (business.printColorTheme || 'classic-navy') : printColor}
          stampStyle={isCustomerView ? (business.stampStyle || 'none') : stampStyle}
        />
      </div>
    </>
  );
}
