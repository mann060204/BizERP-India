'use client';

import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { Download, Loader2, Printer, ShieldAlert } from 'lucide-react';
import toast from 'react-hot-toast';
import QuotationA4Document from '../../../../components/sales/QuotationA4Document';
import { generateOfficialQuotationPdf } from '../../../../lib/invoicePdf';

export default function CustomerQuotationViewPage() {
  const { id } = useParams();
  const searchParams = useSearchParams();
  const shareToken = searchParams.get('token') || '';
  const copyParam = searchParams.get('copy') || 'Original Copy';

  const [quotation, setQuotation] = useState<any>(null);
  const [business, setBusiness] = useState<any>(null);
  const [resolvedCopyType, setResolvedCopyType] = useState<string>('Original Copy');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  useEffect(() => {
    const fetchCustomerQuotation = async () => {
      if (!id || !shareToken.trim()) {
        setErrorMsg('Invalid or unauthorized quotation link. Please request a valid link from the seller.');
        setLoading(false);
        return;
      }

      try {
        const isDev = process.env.NODE_ENV !== 'production';
        const baseUrl = isDev
          ? `/backend-api/public/quotation/${id}`
          : `https://bizerp-api.vercel.app/api/v1/public/quotation/${id}`;
        const fetchUrl = `${baseUrl}?token=${encodeURIComponent(shareToken.trim())}&copy=${encodeURIComponent(
          copyParam
        )}`;

        const res = await fetch(fetchUrl);
        if (!res.ok) {
          if (res.status === 401 || res.status === 403) {
            throw new Error('Unauthorized or expired quotation link.');
          }
          if (res.status === 404) {
            throw new Error('Quotation not found.');
          }
          throw new Error(`Unable to load quotation (${res.status}).`);
        }

        const data = await res.json();
        setQuotation(data.quotation);
        setBusiness(data.business);
        setResolvedCopyType(data.copyType || 'Original Copy');
      } catch (e: any) {
        setErrorMsg(e?.message || 'Unable to verify quotation link.');
      } finally {
        setLoading(false);
      }
    };

    fetchCustomerQuotation();
  }, [id, shareToken, copyParam]);

  const handleDownloadPdf = async () => {
    if (!quotation || !business) return;
    setDownloadingPdf(true);
    try {
      const pdf = await generateOfficialQuotationPdf(quotation, business, {
        copyType: resolvedCopyType,
        showDescription: Boolean(quotation.printDescription),
        printColor: business.printColorTheme || 'classic-navy',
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
      <div className="flex justify-center items-center h-screen bg-slate-50">
        <Loader2 className="w-10 h-10 animate-spin text-slate-500" />
      </div>
    );
  }

  if (errorMsg || !quotation || !business) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl shadow-lg p-8 text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-full bg-rose-50 text-rose-600 flex items-center justify-center">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">Access Restricted</h1>
          <p className="text-sm text-slate-600">
            {errorMsg || 'This quotation link is invalid or unauthorized.'}
          </p>
        </div>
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

      <div className="print:hidden fixed top-0 left-0 right-0 bg-slate-900 text-white px-4 py-3 flex flex-wrap justify-between items-center gap-2 z-50 shadow-md">
        <span className="text-sm font-semibold truncate">
          {business.businessName || business.name || 'Quotation'} — {quotation.quotationNumber}
        </span>

        <div className="flex gap-2 items-center">
          <button
            type="button"
            onClick={handleDownloadPdf}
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
      </div>

      <div className="bg-[#525659] min-h-screen text-black print:bg-white print:p-0 p-4 sm:p-8 pt-20 font-sans flex justify-center text-[11px] overflow-x-auto">
        <QuotationA4Document
          id="quotation-print-area"
          quotation={quotation}
          business={business}
          copyType={resolvedCopyType}
          showDescription={Boolean(quotation.printDescription)}
          printColor={business.printColorTheme || 'classic-navy'}
        />
      </div>
    </>
  );
}
