'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  MessageCircle,
  Phone,
  Share2,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { businessApi, invoicesApi } from '@/lib/erp-api';
import { getCachedBusinessProfile, setCachedBusinessProfile } from '@/lib/report-export';
import {
  GeneratedInvoicePdf,
  buildInvoiceWhatsAppMessage,
  formatWhatsAppPhone,
  generateInvoicePdfFromElement,
} from '@/lib/invoicePdf';
import { PRINT_COLOR_STORAGE_KEY } from '@/lib/printThemes';
import InvoiceA4Document from './InvoiceA4Document';

interface WhatsAppInvoiceModalProps {
  invoiceSummary: any | null;
  onClose: () => void;
}

export default function WhatsAppInvoiceModal({ invoiceSummary, onClose }: WhatsAppInvoiceModalProps) {
  const [loading, setLoading] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [fullInvoice, setFullInvoice] = useState<any>(null);
  const [fullBusiness, setFullBusiness] = useState<any>(null);
  const [printColor, setPrintColor] = useState('classic-navy');
  const [pdfData, setPdfData] = useState<GeneratedInvoicePdf | null>(null);
  const [phoneInput, setPhoneInput] = useState('');
  const [message, setMessage] = useState('');
  const [canNativeSharePdf, setCanNativeSharePdf] = useState(false);

  const invoiceDomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!invoiceSummary?._id) {
      setPdfData(null);
      setFullInvoice(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setPdfData(null);
    setFullInvoice(null);

    const cachedBiz = getCachedBusinessProfile();
    setPhoneInput(formatWhatsAppPhone(invoiceSummary.customerSnapshot?.mobile));
    setMessage(buildInvoiceWhatsAppMessage(invoiceSummary, cachedBiz));

    Promise.all([
      invoicesApi.get(invoiceSummary._id).catch(() => ({ data: { invoice: invoiceSummary } })),
      businessApi.getProfile().catch(() => ({ data: { business: cachedBiz } })),
    ])
      .then(([invRes, bizRes]) => {
        if (cancelled) return;
        const inv = invRes?.data?.invoice || invoiceSummary;
        const biz = bizRes?.data?.business || cachedBiz || {};
        if (bizRes?.data?.business) setCachedBusinessProfile(bizRes.data.business);

        const resolvedPhone = formatWhatsAppPhone(
          inv?.customerSnapshot?.mobile || inv?.contactNo || invoiceSummary?.customerSnapshot?.mobile
        );
        if (resolvedPhone) setPhoneInput(resolvedPhone);

        const resolvedColor =
          biz?.printColorTheme ||
          (typeof window !== 'undefined' ? localStorage.getItem(PRINT_COLOR_STORAGE_KEY) : null) ||
          'classic-navy';

        setPrintColor(resolvedColor);
        setFullInvoice(inv);
        setFullBusiness(biz);
        setMessage(buildInvoiceWhatsAppMessage(inv, biz));
      })
      .catch(() => {
        if (!cancelled) toast.error('Could not load full invoice details');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [invoiceSummary]);

  // Render exact InvoiceA4Document off-screen and capture it into PDF once loaded
  useEffect(() => {
    if (!fullInvoice || !fullBusiness) return;
    let cancelled = false;
    setGeneratingPdf(true);

    const timer = setTimeout(async () => {
      try {
        if (!invoiceDomRef.current || cancelled) return;
        const generated = await generateInvoicePdfFromElement(
          invoiceDomRef.current,
          fullInvoice.invoiceNumber || 'Invoice'
        );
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
      } catch (err) {
        console.error('WhatsApp PDF capture failed:', err);
        if (!cancelled) toast.error('Failed to render Invoice PDF preview');
      } finally {
        if (!cancelled) setGeneratingPdf(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [fullInvoice, fullBusiness, printColor]);

  if (!invoiceSummary) return null;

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
        ? `Downloaded ${pdfData.filename} & opened WhatsApp — attach the PDF in chat!`
        : 'Opened WhatsApp with invoice message!',
      { duration: 5000 }
    );
    onClose();
  };

  const handleOpenWhatsAppMessageOnly = () => {
    const baseWa = normalizedPhone
      ? `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(message)}`
      : `https://wa.me/?text=${encodeURIComponent(message)}`;
    window.open(baseWa, '_blank');
    toast.success('Opened WhatsApp with read-only Invoice link');
    onClose();
  };

  const handleNativeShareFile = async () => {
    if (!pdfData) return;
    try {
      await navigator.share({
        title: `Invoice ${invoiceSummary.invoiceNumber}`,
        text: message,
        files: [pdfData.file],
      });
      toast.success('Shared Invoice PDF & message!');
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
      toast.success('Invoice WhatsApp message copied!');
    }
  };

  return (
    <>
      {/* Hidden Off-Screen Exact A4 Invoice Renderer for PDF Export */}
      {fullInvoice && fullBusiness && (
        <div
          aria-hidden="true"
          className="fixed -left-[12000px] top-0 pointer-events-none opacity-100 bg-white z-[-1]"
        >
          <InvoiceA4Document
            ref={invoiceDomRef}
            id="whatsapp-invoice-pdf-area"
            invoice={fullInvoice}
            business={fullBusiness}
            copyType="Original Copy"
            showDescription={Boolean(fullInvoice?.printDescription)}
            printColor={printColor}
          />
        </div>
      )}

      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4">
        <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden">
          {/* Header */}
          <div className="px-5 py-4 bg-gradient-to-r from-emerald-600 to-green-600 text-white flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
                <MessageCircle className="w-5 h-5 text-white" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-extrabold leading-tight">
                  Send Invoice PDF &amp; Message on WhatsApp
                </h3>
                <p className="text-[11px] text-emerald-100 mt-0.5">
                  {invoiceSummary.invoiceNumber} • {invoiceSummary.customerSnapshot?.name || 'Customer'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-emerald-100 hover:text-white hover:bg-white/15 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-5 space-y-4">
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
                      <span>Preparing Official Invoice PDF...</span>
                    )}
                  </div>
                  <div className="text-[11px] text-emerald-800">
                    {pdfData
                      ? `${pdfData.sizeKb} KB • Exact BizERP Invoice Design Ready`
                      : 'Rendering your official invoice layout with logo & QR'}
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
                  WhatsApp Message (Read-Only Customer Link)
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
                Customer link opens a <b>read-only view &amp; PDF download</b> page (no edit/theme controls).
              </p>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
