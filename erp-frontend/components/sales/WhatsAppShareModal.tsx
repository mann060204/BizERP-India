'use client';

import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Layers,
  Loader2,
  MessageCircle,
  Phone,
  Share2,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { businessApi, estimationsApi, invoicesApi, quotationsApi } from '@/lib/erp-api';
import { getCachedBusinessProfile, setCachedBusinessProfile } from '@/lib/report-export';
import {
  GeneratedInvoicePdf,
  SHARE_COPY_TYPES,
  buildInvoiceWhatsAppMessage,
  buildQuotationWhatsAppMessage,
  formatWhatsAppPhone,
  generateOfficialInvoicePdf,
  generateOfficialQuotationPdf,
} from '@/lib/invoicePdf';
import {
  EstimationPdfPayload,
  buildEstimationWhatsAppMessage,
  generateEstimationPdfDocument,
} from '@/lib/estimationPdf';
import { PRINT_BILL_THEMES, PRINT_COLOR_STORAGE_KEY } from '@/lib/printThemes';
import { STAMP_STYLE_OPTIONS } from '@/lib/rubberStamp';

export type WhatsAppShareDocType = 'invoice' | 'quotation' | 'estimation';

interface WhatsAppShareModalProps {
  docType: WhatsAppShareDocType;
  documentSummary: any | null;
  estimationPayload?: EstimationPdfPayload | null;
  onClose: () => void;
}

function buildEstimationCustomerUrl(docRecord: any, copyType: string, section?: string): string {
  if (typeof window === 'undefined' || !docRecord?._id) return '';
  const token =
    docRecord?.shareTokens?.[copyType] ||
    (copyType === 'Original Copy' ? docRecord?.shareToken : '') ||
    '';
  if (!token) return '';
  const secParam = section && section !== 'all' ? `&section=${encodeURIComponent(section)}` : '';
  return `${window.location.origin}/view/estimation/${docRecord._id}?token=${encodeURIComponent(
    token
  )}&copy=${encodeURIComponent(copyType)}${secParam}`;
}

export default function WhatsAppShareModal({
  docType,
  documentSummary,
  estimationPayload,
  onClose,
}: WhatsAppShareModalProps) {
  const [loading, setLoading] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [fullDoc, setFullDoc] = useState<any>(null);
  const [fullBusiness, setFullBusiness] = useState<any>(null);
  const [copyType, setCopyType] = useState<string>('Original Copy');
  const [showDescription, setShowDescription] = useState<boolean>(false);
  const [printColor, setPrintColor] = useState('classic-navy');
  const [stampStyle, setStampStyle] = useState('none');
  const [pdfData, setPdfData] = useState<GeneratedInvoicePdf | null>(null);
  const [phoneInput, setPhoneInput] = useState('');
  const [message, setMessage] = useState('');
  const [canNativeSharePdf, setCanNativeSharePdf] = useState(false);

  const isOpen = Boolean(documentSummary || (docType === 'estimation' && estimationPayload));

  // Initial load of full document + business profile + shareTokens
  useEffect(() => {
    if (!isOpen) {
      setPdfData(null);
      setFullDoc(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setPdfData(null);
    setCopyType('Original Copy');

    const cachedBiz: any = getCachedBusinessProfile() || {};
    const initialColor =
      cachedBiz?.printColorTheme ||
      (typeof window !== 'undefined' ? localStorage.getItem(PRINT_COLOR_STORAGE_KEY) : null) ||
      'classic-navy';
    setPrintColor(initialColor);

    const initialPhone = formatWhatsAppPhone(
      documentSummary?.customerSnapshot?.mobile ||
        documentSummary?.contactNo ||
        estimationPayload?.customerPhone
    );
    setPhoneInput(initialPhone);

    const fetchDocPromise = async () => {
      if (docType === 'invoice' && documentSummary?._id) {
        const res = await invoicesApi
          .get(documentSummary._id)
          .catch(() => ({ data: { invoice: documentSummary } }));
        return res?.data?.invoice || documentSummary;
      }
      if (docType === 'quotation' && documentSummary?._id) {
        const res = await quotationsApi
          .getById(documentSummary._id)
          .catch(() => ({ quotation: documentSummary }));
        return res?.quotation || documentSummary;
      }
      if (docType === 'estimation' && documentSummary?._id) {
        const res = await estimationsApi
          .get(documentSummary._id)
          .catch(() => ({ data: { estimation: documentSummary } }));
        return res?.data?.estimation || documentSummary;
      }
      return documentSummary || {};
    };

    Promise.all([
      fetchDocPromise(),
      businessApi.getProfile().catch(() => ({ data: { business: cachedBiz } })),
    ])
      .then(([docRes, bizRes]) => {
        if (cancelled) return;
        const biz = bizRes?.data?.business || cachedBiz || {};
        if (bizRes?.data?.business) setCachedBusinessProfile(bizRes.data.business);

        const resolvedPhone = formatWhatsAppPhone(
          docRes?.customerSnapshot?.mobile ||
            docRes?.contactNo ||
            documentSummary?.customerSnapshot?.mobile ||
            estimationPayload?.customerPhone
        );
        if (resolvedPhone) setPhoneInput(resolvedPhone);

        const resolvedColor =
          biz?.printColorTheme ||
          (typeof window !== 'undefined' ? localStorage.getItem(PRINT_COLOR_STORAGE_KEY) : null) ||
          'classic-navy';

        setPrintColor(resolvedColor);
        setStampStyle(biz?.stampStyle || 'none');
        setShowDescription(Boolean(docRes?.printDescription));
        setFullDoc(docRes);
        setFullBusiness(biz);
      })
      .catch(() => {
        if (!cancelled) toast.error(`Could not load full ${docType} details`);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [docType, documentSummary, estimationPayload, isOpen]);

  // Regenerate WhatsApp message and pure-vector A4 PDF whenever copyType, color, description, or doc updates
  useEffect(() => {
    if (!isOpen || !fullBusiness) return;
    if (docType !== 'estimation' && !fullDoc) return;
    if (docType === 'estimation' && !estimationPayload) return;

    let cancelled = false;
    setGeneratingPdf(true);

    if (docType === 'invoice' && fullDoc) {
      setMessage(buildInvoiceWhatsAppMessage(fullDoc, fullBusiness, undefined, copyType));
      generateOfficialInvoicePdf(fullDoc, fullBusiness, {
        copyType,
        showDescription,
        printColor,
        stampStyle,
      })
        .then((generated) => {
          if (cancelled) return;
          setPdfData(generated);
          try {
            setCanNativeSharePdf(
              typeof navigator !== 'undefined' &&
                typeof navigator.canShare === 'function' &&
                navigator.canShare({ files: [generated.file] })
            );
          } catch {
            setCanNativeSharePdf(false);
          }
        })
        .catch((err) => {
          console.error('Invoice PDF generation failed:', err);
          if (!cancelled) toast.error('Failed to generate Invoice PDF');
        })
        .finally(() => {
          if (!cancelled) setGeneratingPdf(false);
        });
    } else if (docType === 'quotation' && fullDoc) {
      setMessage(buildQuotationWhatsAppMessage(fullDoc, fullBusiness, undefined, copyType));
      generateOfficialQuotationPdf(fullDoc, fullBusiness, {
        copyType,
        showDescription,
        printColor,
        stampStyle,
      })
        .then((generated) => {
          if (cancelled) return;
          setPdfData(generated);
          try {
            setCanNativeSharePdf(
              typeof navigator !== 'undefined' &&
                typeof navigator.canShare === 'function' &&
                navigator.canShare({ files: [generated.file] })
            );
          } catch {
            setCanNativeSharePdf(false);
          }
        })
        .catch((err) => {
          console.error('Quotation PDF generation failed:', err);
          if (!cancelled) toast.error('Failed to generate Quotation PDF');
        })
        .finally(() => {
          if (!cancelled) setGeneratingPdf(false);
        });
    } else if (docType === 'estimation' && estimationPayload) {
      const shareUrl = buildEstimationCustomerUrl(fullDoc, copyType, estimationPayload.sectionFilter);
      const payloadWithCopy: EstimationPdfPayload & { shareUrl?: string; copyType?: string; business?: any } = {
        ...estimationPayload,
        copyType,
        shareUrl,
        business: fullBusiness,
      };
      setMessage(buildEstimationWhatsAppMessage(payloadWithCopy));
      generateEstimationPdfDocument(payloadWithCopy)
        .then((generated) => {
          if (cancelled) return;
          setPdfData(generated);
          try {
            setCanNativeSharePdf(
              typeof navigator !== 'undefined' &&
                typeof navigator.canShare === 'function' &&
                navigator.canShare({ files: [generated.file] })
            );
          } catch {
            setCanNativeSharePdf(false);
          }
        })
        .catch((err) => {
          console.error('Estimation PDF generation failed:', err);
          if (!cancelled) toast.error('Failed to generate Estimate PDF');
        })
        .finally(() => {
          if (!cancelled) setGeneratingPdf(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [docType, fullDoc, fullBusiness, estimationPayload, copyType, showDescription, printColor, stampStyle, isOpen]);

  if (!isOpen) return null;

  const docTitle =
    docType === 'invoice' ? 'Invoice' : docType === 'quotation' ? 'Quotation' : 'Estimate';
  const docNumber =
    docType === 'invoice'
      ? documentSummary?.invoiceNumber || fullDoc?.invoiceNumber || 'Invoice'
      : docType === 'quotation'
      ? documentSummary?.quotationNumber || fullDoc?.quotationNumber || 'Quotation'
      : documentSummary?.estimateNumber || estimationPayload?.estimateNumber || 'Estimate';
  const custDisplayName =
    documentSummary?.customerSnapshot?.name ||
    fullDoc?.customerSnapshot?.name ||
    estimationPayload?.customerName ||
    'Customer';

  const normalizedPhone = formatWhatsAppPhone(phoneInput);
  const busy = loading || generatingPdf;

  const handleDownloadPdfAndOpenWhatsApp = () => {
    if (pdfData) {
      pdfData.download();
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(message).catch(() => {});
    }
    const baseWa = normalizedPhone
      ? `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(message)}`
      : `https://wa.me/?text=${encodeURIComponent(message)}`;
    window.open(baseWa, '_blank');
    toast.success(
      pdfData
        ? `Downloaded ${pdfData.filename} (${copyType}) & opened WhatsApp — attach the PDF in chat!`
        : `Opened WhatsApp with ${docTitle.toLowerCase()} message!`,
      { duration: 5000 }
    );
    onClose();
  };

  const handleOpenWhatsAppMessageOnly = () => {
    const baseWa = normalizedPhone
      ? `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(message)}`
      : `https://wa.me/?text=${encodeURIComponent(message)}`;
    window.open(baseWa, '_blank');
    toast.success(`Opened WhatsApp with read-only ${docTitle} link (${copyType})`);
    onClose();
  };

  const handleNativeShareFile = async () => {
    if (!pdfData) return;
    try {
      await navigator.share({
        title: `${docTitle} ${docNumber} (${copyType})`,
        text: message,
        files: [pdfData.file],
      });
      toast.success(`Shared ${docTitle} PDF & message!`);
      onClose();
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        handleDownloadPdfAndOpenWhatsApp();
      }
    }
  };

  const handleCopyMessage = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(message);
      toast.success(`${docTitle} WhatsApp message copied!`);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden my-auto">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-emerald-600 to-green-600 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold leading-tight truncate">
                Send {docTitle} PDF &amp; Message on WhatsApp
              </h3>
              <p className="text-[11px] text-emerald-100 mt-0.5 truncate">
                {docNumber} • {custDisplayName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-emerald-100 hover:text-white hover:bg-white/15 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-3.5 max-h-[82vh] overflow-y-auto">
          {/* Staff Copy & Print Option Controls */}
          <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600">
              <Layers className="w-3.5 h-3.5 text-emerald-600" />
              Copy Type &amp; Formatting (Staff Selection)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Document Copy
                </label>
                <select
                  value={copyType}
                  onChange={(e) => setCopyType(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                >
                  {SHARE_COPY_TYPES.map((ct) => (
                    <option key={ct} value={ct}>
                      {ct}
                    </option>
                  ))}
                </select>
              </div>

              {docType !== 'estimation' && (
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Print Colour Theme
                  </label>
                  <select
                    value={printColor}
                    onChange={(e) => setPrintColor(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                  >
                    {PRINT_BILL_THEMES.map((t) => (
                      <option key={t.key} value={t.key}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {docType !== 'estimation' && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showDescription}
                    onChange={(e) => setShowDescription(e.target.checked)}
                    className="accent-emerald-600 rounded"
                  />
                  Include item descriptions
                </label>

                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase text-slate-500">Stamp:</span>
                  <select
                    value={stampStyle}
                    onChange={(e) => setStampStyle(e.target.value)}
                    className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-[11px] font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                  >
                    {STAMP_STYLE_OPTIONS.map((st) => (
                      <option key={st.key} value={st.key}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>

          {/* Generated PDF Attachment Status Card */}
          <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/70 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-white border border-emerald-200 flex items-center justify-center text-rose-600 shrink-0">
                {busy ? (
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                ) : (
                  <FileText className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-slate-900 truncate flex items-center gap-1.5">
                  {pdfData ? (
                    <>
                      <span>{pdfData.filename}</span>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    </>
                  ) : (
                    <span>Preparing Official Vector {docTitle} PDF...</span>
                  )}
                </div>
                <div className="text-[11px] text-emerald-800">
                  {pdfData
                    ? `${pdfData.sizeKb} KB • ${copyType} • Print-Grade Vector PDF Ready`
                    : `Rendering ${copyType} with logo & formatting`}
                </div>
              </div>
            </div>
            {pdfData && (
              <button
                type="button"
                onClick={() => {
                  pdfData.download();
                  toast.success(`Downloaded ${pdfData.filename}`);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-emerald-300 hover:bg-emerald-100 text-emerald-800 text-xs font-bold shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Save PDF
              </button>
            )}
          </div>

          {/* Customer Phone Number */}
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
              Customer WhatsApp Number
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="e.g. 919428394412 (auto-adds 91 for 10-digit numbers)"
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm font-mono font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
              />
            </div>
          </div>

          {/* Editable WhatsApp Message */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                WhatsApp Message (Signed Read-Only Customer Link)
              </label>
              <button
                type="button"
                onClick={handleCopyMessage}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:underline cursor-pointer"
              >
                <Copy className="w-3 h-3" /> Copy Text
              </button>
            </div>
            <textarea
              rows={7}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
            />
          </div>

          {/* Action Buttons */}
          <div className="space-y-2 pt-1">
            {canNativeSharePdf && pdfData && (
              <button
                type="button"
                onClick={handleNativeShareFile}
                className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-sm cursor-pointer transition"
              >
                <Share2 className="w-4 h-4" />
                Share PDF File &amp; Message Directly (App Sheet)
              </button>
            )}

            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={handleOpenWhatsAppMessageOnly}
                className="sm:w-auto px-4 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Send Link Only
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleDownloadPdfAndOpenWhatsApp}
                className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 shadow-md shadow-emerald-500/20 disabled:opacity-60 cursor-pointer transition"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <MessageCircle className="w-4 h-4" />}
                Download PDF &amp; Open WhatsApp
              </button>
            </div>
            <p className="text-[11px] text-slate-500 text-center">
              Customer link is cryptographically signed for <b>{copyType}</b> (read-only view &amp; PDF download).
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
