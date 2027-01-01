'use client';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Loader2, Download, Printer } from 'lucide-react';
import toast from 'react-hot-toast';
import PrintColorSelect from '../../../../components/shared/PrintColorSelect';
import { PRINT_COLOR_STORAGE_KEY } from '../../../../lib/printThemes';
import QuotationA4Document from '../../../../components/sales/QuotationA4Document';
import { generateOfficialQuotationPdf, SHARE_COPY_TYPES } from '../../../../lib/invoicePdf';
import { STAMP_STYLE_OPTIONS } from '../../../../lib/rubberStamp';

export default function PrintableQuotationPage() {
  const { id } = useParams();
  const router = useRouter();
  const [quotation, setQuotation] = useState<any>(null);
  const [business, setBusiness] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [copyType, setCopyType] = useState('Original Copy');
  const [showDescription, setShowDescription] = useState(false);
  const [printColor, setPrintColor] = useState<string>('classic-navy');
  const [stampStyle, setStampStyle] = useState<string>('none');
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  useEffect(() => {
    const fetchData = async () => {
      const token = typeof window !== 'undefined' ? localStorage.getItem('erp_token') : null;
      if (!token) {
        setLoading(false);
        router.replace('/login');
        return;
      }
      try {
        const isDev = process.env.NODE_ENV !== 'production';
        const fetchUrl = isDev
          ? `/backend-api/public/quotation/${id}`
          : `https://bizerp-api.vercel.app/api/v1/public/quotation/${id}`;

        const res = await fetch(fetchUrl, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401 || res.status === 403) {
          localStorage.removeItem('erp_token');
          router.replace('/login');
          return;
        }
        if (!res.ok) throw new Error(`HTTP Error: ${res.status} ${res.statusText}`);

        const data = await res.json();
        setQuotation(data.quotation);
        setBusiness(data.business);
        setShowDescription(Boolean(data.quotation?.printDescription));
        setPrintColor(
          data.business?.printColorTheme ||
            (typeof window !== 'undefined' ? localStorage.getItem(PRINT_COLOR_STORAGE_KEY) : null) ||
            'classic-navy'
        );
        setStampStyle(data.business?.stampStyle || 'none');

        setTimeout(() => window.print(), 800);
      } catch {
        toast.error('Failed to load quotation for printing');
      } finally {
        setLoading(false);
      }
    };
    if (id) fetchData();
  }, [id, router]);

  const handleDownloadPdf = async () => {
    if (!quotation || !business) return;
    setDownloadingPdf(true);
    try {
      const pdf = await generateOfficialQuotationPdf(quotation, business, {
        copyType,
        showDescription,
        printColor,
        stampStyle,
      });
      pdf.download();
      toast.success(`Downloaded ${pdf.filename}`);
    } catch {
      toast.error('Failed to download Quotation PDF');
    } finally {
      setDownloadingPdf(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center h-screen bg-white">
        <Loader2 className="w-12 h-12 animate-spin text-gray-400" />
      </div>
    );
  }
  if (!quotation || !business) {
    return (
      <div className="p-10 text-center text-red-500 font-bold bg-white min-h-screen">
        Quotation not found
      </div>
    );
  }

  return (
    <>
      <style
        dangerouslySetInnerHTML={{
          __html: `
            @media print {
              @page { size: A4; margin: 0; }
              body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
              .a4-page { width: 210mm !important; height: 297mm !important; margin: 0 !important; padding: 10mm !important; }
            }
          `,
        }}
      />
      <div className="print:hidden fixed top-0 left-0 right-0 bg-slate-800 text-white p-3 flex flex-wrap justify-between items-center gap-2 z-50 shadow-md">
        <span className="text-sm font-medium">Quotation {quotation.quotationNumber}</span>
        <div className="flex flex-wrap gap-2 items-center">
          <select
            value={copyType}
            onChange={(e) => setCopyType(e.target.value)}
            className="text-xs bg-slate-700 border-none rounded px-2 py-1 text-white outline-none"
          >
            {SHARE_COPY_TYPES.map((ct) => (
              <option key={ct} value={ct}>
                {ct}
              </option>
            ))}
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
            <input
              type="checkbox"
              checked={showDescription}
              onChange={(e) => setShowDescription(e.target.checked)}
              className="accent-blue-500"
            />
            Print Description
          </label>
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={downloadingPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-sm font-bold shadow transition disabled:opacity-60"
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
      </div>
      <div className="bg-[#525659] min-h-screen text-black print:bg-white print:p-0 p-8 pt-20 font-sans flex justify-center text-[11px] overflow-x-auto">
        <QuotationA4Document
          id="quotation-print-area"
          quotation={quotation}
          business={business}
          copyType={copyType}
          showDescription={showDescription}
          printColor={printColor}
          stampStyle={stampStyle}
        />
      </div>
    </>
  );
}
