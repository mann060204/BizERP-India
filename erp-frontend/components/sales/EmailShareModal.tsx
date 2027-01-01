'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Layers,
  Loader2,
  Mail,
  Send,
  Settings,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  businessApi,
  estimationsApi,
  invoicesApi,
  quotationsApi,
} from '@/lib/erp-api';
import { getCachedBusinessProfile, setCachedBusinessProfile } from '@/lib/report-export';
import {
  GeneratedInvoicePdf,
  SHARE_COPY_TYPES,
  buildInvoiceWhatsAppMessage,
  buildQuotationWhatsAppMessage,
  generateOfficialInvoicePdf,
  generateOfficialQuotationPdf,
} from '@/lib/invoicePdf';
import {
  EstimationPdfPayload,
  buildEstimationWhatsAppMessage,
  generateEstimationPdfDocument,
} from '@/lib/estimationPdf';
import { generateLedgerStatementPdf } from '@/lib/emailPdf';
import { PRINT_BILL_THEMES, PRINT_COLOR_STORAGE_KEY } from '@/lib/printThemes';
import { STAMP_STYLE_OPTIONS } from '@/lib/rubberStamp';
import {
  applyBusinessEmailTemplate,
  blobToBase64,
  buildLedgerWhatsAppMessage,
  buildSalesReturnWhatsAppMessage,
} from '@/lib/whatsappTemplates';

export type EmailShareDocType = 'invoice' | 'quotation' | 'estimation' | 'ledger' | 'salesReturn';

export interface LedgerEmailPayload {
  partyName: string;
  partyLabel?: 'Customer' | 'Supplier';
  email?: string;
  mobile?: string;
  address?: string;
  totalBilled?: number;
  totalSettled?: number;
  balanceText?: string;
  balanceAmount?: number;
  ledgerRows?: any[];
}

interface EmailShareModalProps {
  docType: EmailShareDocType;
  documentSummary: any | null;
  estimationPayload?: EstimationPdfPayload | null;
  ledgerPayload?: LedgerEmailPayload | null;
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

export default function EmailShareModal({
  docType,
  documentSummary,
  estimationPayload,
  ledgerPayload,
  onClose,
}: EmailShareModalProps) {
  const [loading, setLoading] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [sending, setSending] = useState(false);
  const [fullDoc, setFullDoc] = useState<any>(null);
  const [fullBusiness, setFullBusiness] = useState<any>(null);

  const [copyType, setCopyType] = useState<string>('Original Copy');
  const [showDescription, setShowDescription] = useState<boolean>(false);
  const [printColor, setPrintColor] = useState('classic-navy');
  const [stampStyle, setStampStyle] = useState('none');

  const [pdfData, setPdfData] = useState<GeneratedInvoicePdf | null>(null);
  const [attachPdf, setAttachPdf] = useState(true);
  const [toEmail, setToEmail] = useState('');
  const [ccEmail, setCcEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');

  const isOpen = Boolean(
    documentSummary ||
      (docType === 'estimation' && estimationPayload) ||
      (docType === 'ledger' && ledgerPayload)
  );

  // Load full document (with customer email + shareTokens) & latest business profile (with SMTP status + emailMessages)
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
    setAttachPdf(true);

    const cachedBiz: any = getCachedBusinessProfile() || {};
    const initialEmail =
      documentSummary?.customerId?.email ||
      documentSummary?.customerSnapshot?.email ||
      ledgerPayload?.email ||
      '';
    setToEmail(initialEmail);

    const fetchDoc = async () => {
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
      fetchDoc(),
      businessApi.getProfile().catch(() => ({ data: { business: cachedBiz } })),
    ])
      .then(([docRes, bizRes]) => {
        if (cancelled) return;
        const biz = bizRes?.data?.business || cachedBiz || {};
        if (bizRes?.data?.business) setCachedBusinessProfile(bizRes.data.business);

        const resolvedEmail =
          docRes?.customerId?.email ||
          docRes?.customerSnapshot?.email ||
          documentSummary?.customerId?.email ||
          ledgerPayload?.email ||
          '';
        if (resolvedEmail) setToEmail(resolvedEmail);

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
  }, [docType, documentSummary, estimationPayload, ledgerPayload, isOpen]);

  // Build customized Subject, Body, and pure-vector PDF whenever copyType, color, stamp, description, or doc changes
  useEffect(() => {
    if (!isOpen || !fullBusiness) return;

    let cancelled = false;
    setGeneratingPdf(true);

    const bizName = fullBusiness.businessName || fullBusiness.name || 'JAMCO HOME DECOR';
    const bizPhone = fullBusiness.mobile || fullBusiness.phone || '';
    const upiId = fullBusiness.bankDetails?.upiId || '';
    const fmt = (n: number) =>
      `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    const run = async () => {
      if (docType === 'invoice' && fullDoc) {
        const waDraft = buildInvoiceWhatsAppMessage(fullDoc, fullBusiness, undefined, copyType);
        const docNo = fullDoc.invoiceNumber || 'Invoice';
        const grand = Number(fullDoc.grandTotal || 0);
        const rec = Number(fullDoc.amountReceived || 0);
        const bal = Number(fullDoc.balance ?? Math.max(0, grand - rec));
        const dateStr = fullDoc.invoiceDate
          ? new Date(fullDoc.invoiceDate).toLocaleDateString('en-IN')
          : '';
        const linkMatch = waDraft.match(/https?:\/\/\S+/);

        const applied = applyBusinessEmailTemplate({
          docKey: 'invoice',
          business: fullBusiness,
          defaultSubject: `Invoice ${docNo} (${copyType}) from ${bizName}`,
          defaultBody: waDraft,
          vars: {
            customerName: fullDoc.customerSnapshot?.name || 'Customer',
            businessName: bizName,
            docNo,
            docType: 'Invoice',
            date: dateStr,
            amount: fmt(grand),
            received: fmt(rec),
            balance: fmt(bal),
            upiId,
            link: linkMatch ? linkMatch[0] : '',
            phone: bizPhone,
          },
        });
        setSubject(applied.subject);
        setBody(applied.body);

        const pdf = await generateOfficialInvoicePdf(fullDoc, fullBusiness, {
          copyType,
          showDescription,
          printColor,
          stampStyle,
        });
        if (!cancelled) setPdfData(pdf);
      } else if (docType === 'quotation' && fullDoc) {
        const waDraft = buildQuotationWhatsAppMessage(fullDoc, fullBusiness, undefined, copyType);
        const docNo = fullDoc.quotationNumber || 'Quotation';
        const grand = Number(fullDoc.grandTotal || 0);
        const dateStr = fullDoc.quotationDate
          ? new Date(fullDoc.quotationDate).toLocaleDateString('en-IN')
          : '';
        const linkMatch = waDraft.match(/https?:\/\/\S+/);

        const applied = applyBusinessEmailTemplate({
          docKey: 'quotation',
          business: fullBusiness,
          defaultSubject: `Quotation ${docNo} (${copyType}) from ${bizName}`,
          defaultBody: waDraft,
          vars: {
            customerName: fullDoc.customerSnapshot?.name || 'Customer',
            businessName: bizName,
            docNo,
            docType: 'Quotation',
            date: dateStr,
            amount: fmt(grand),
            received: '₹0.00',
            balance: fmt(grand),
            upiId,
            link: linkMatch ? linkMatch[0] : '',
            phone: bizPhone,
          },
        });
        setSubject(applied.subject);
        setBody(applied.body);

        const pdf = await generateOfficialQuotationPdf(fullDoc, fullBusiness, {
          copyType,
          showDescription,
          printColor,
          stampStyle,
        });
        if (!cancelled) setPdfData(pdf);
      } else if (docType === 'estimation' && estimationPayload) {
        const shareUrl = buildEstimationCustomerUrl(fullDoc, copyType, estimationPayload.sectionFilter);
        const payloadWithCopy: EstimationPdfPayload & { shareUrl?: string; copyType?: string; business?: any } = {
          ...estimationPayload,
          copyType,
          shareUrl,
          business: fullBusiness,
        };
        const waDraft = buildEstimationWhatsAppMessage(payloadWithCopy);
        const docNo = estimationPayload.estimateNumber || 'Draft';
        const applied = applyBusinessEmailTemplate({
          docKey: 'estimation',
          business: fullBusiness,
          defaultSubject: `Estimate ${docNo} (${copyType}) from ${bizName}`,
          defaultBody: waDraft,
          vars: {
            customerName: estimationPayload.customerName || 'Customer',
            businessName: bizName,
            docNo,
            docType: 'Estimate',
            date: estimationPayload.estimateDate || '',
            amount: fmt(estimationPayload.grandTotal || 0),
            received: '₹0.00',
            balance: fmt(estimationPayload.grandTotal || 0),
            upiId,
            link: shareUrl,
            phone: bizPhone,
          },
        });
        setSubject(applied.subject);
        setBody(applied.body);

        const pdf = await generateEstimationPdfDocument(payloadWithCopy);
        if (!cancelled) setPdfData(pdf);
      } else if (docType === 'ledger' && ledgerPayload) {
        const waDraft = buildLedgerWhatsAppMessage({
          ...ledgerPayload,
          business: fullBusiness,
        });
        const applied = applyBusinessEmailTemplate({
          docKey: 'ledger',
          business: fullBusiness,
          defaultSubject: `${ledgerPayload.partyLabel || 'Customer'} Ledger Statement — ${ledgerPayload.partyName} (${bizName})`,
          defaultBody: waDraft,
          vars: {
            customerName: ledgerPayload.partyName || 'Customer',
            businessName: bizName,
            docNo: 'Ledger Statement',
            docType: 'Ledger',
            date: new Date().toLocaleDateString('en-IN'),
            amount: ledgerPayload.totalBilled !== undefined ? fmt(ledgerPayload.totalBilled) : '',
            received: ledgerPayload.totalSettled !== undefined ? fmt(ledgerPayload.totalSettled) : '',
            balance: ledgerPayload.balanceText || '',
            upiId,
            phone: bizPhone,
          },
        });
        setSubject(applied.subject);
        setBody(applied.body);

        const pdf = await generateLedgerStatementPdf({
          partyName: ledgerPayload.partyName,
          partyLabel: ledgerPayload.partyLabel,
          mobile: ledgerPayload.mobile,
          address: ledgerPayload.address,
          totalBilled: ledgerPayload.totalBilled,
          totalSettled: ledgerPayload.totalSettled,
          balanceText: ledgerPayload.balanceText,
          ledgerRows: ledgerPayload.ledgerRows,
          business: fullBusiness,
          printColor,
        });
        if (!cancelled) setPdfData(pdf);
      } else if (docType === 'salesReturn' && fullDoc) {
        const waDraft = buildSalesReturnWhatsAppMessage(fullDoc, fullBusiness);
        const docNo = fullDoc.salesReturnNumber || 'Credit Note';
        const grand = Number(fullDoc.grandTotal || 0);
        const applied = applyBusinessEmailTemplate({
          docKey: 'salesReturn',
          business: fullBusiness,
          defaultSubject: `Credit Note ${docNo} from ${bizName}`,
          defaultBody: waDraft,
          vars: {
            customerName: fullDoc.customerSnapshot?.name || 'Customer',
            businessName: bizName,
            docNo,
            docType: 'Credit Note',
            amount: fmt(grand),
            received: fmt(grand),
            balance: '₹0.00',
            phone: bizPhone,
          },
        });
        setSubject(applied.subject);
        setBody(applied.body);
      }
    };

    run()
      .catch((err) => {
        console.error('Email prepare error:', err);
        if (!cancelled) toast.error('Failed to prepare Email PDF preview');
      })
      .finally(() => {
        if (!cancelled) setGeneratingPdf(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    docType,
    fullDoc,
    fullBusiness,
    estimationPayload,
    ledgerPayload,
    copyType,
    showDescription,
    printColor,
    stampStyle,
    isOpen,
  ]);

  if (!isOpen) return null;

  const isSmtpReady = Boolean(
    fullBusiness?.emailSettings?.enabled &&
      fullBusiness?.emailSettings?.user &&
      fullBusiness?.emailSettings?.hasPassword
  );

  const supportsCopyAndTheme = docType === 'invoice' || docType === 'quotation';
  const supportsCopyOnly = docType === 'estimation';

  const docTitle =
    docType === 'invoice'
      ? 'Invoice'
      : docType === 'quotation'
      ? 'Quotation'
      : docType === 'estimation'
      ? 'Estimate'
      : docType === 'ledger'
      ? 'Ledger Statement'
      : 'Credit Note';

  const docNumber =
    docType === 'invoice'
      ? documentSummary?.invoiceNumber || fullDoc?.invoiceNumber || 'Invoice'
      : docType === 'quotation'
      ? documentSummary?.quotationNumber || fullDoc?.quotationNumber || 'Quotation'
      : docType === 'estimation'
      ? documentSummary?.estimateNumber || estimationPayload?.estimateNumber || 'Estimate'
      : docType === 'ledger'
      ? ledgerPayload?.partyName || 'Ledger'
      : documentSummary?.salesReturnNumber || 'Credit Note';

  const handleSendDirect = async () => {
    if (!toEmail.trim()) {
      toast.error('Please enter customer email address');
      return;
    }
    if (!subject.trim()) {
      toast.error('Please enter email subject');
      return;
    }

    setSending(true);
    try {
      let attachmentBase64: string | undefined;
      let attachmentName: string | undefined;

      if (attachPdf && pdfData) {
        attachmentBase64 = await blobToBase64(pdfData.blob);
        attachmentName = pdfData.filename;
      }

      const res = await businessApi.sendDirectEmail({
        to: toEmail.trim(),
        ...(ccEmail.trim() ? { cc: ccEmail.trim() } : {}),
        subject: subject.trim(),
        text: body,
        attachmentName,
        attachmentBase64,
      });

      toast.success(res.data?.message || `Email sent directly to ${toEmail.trim()}!`);
      onClose();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to send email directly');
    } finally {
      setSending(false);
    }
  };

  const handleFallbackMailto = () => {
    if (attachPdf && pdfData) {
      pdfData.download();
    }
    const q = new URLSearchParams();
    q.set('subject', subject);
    q.set('body', body);
    if (ccEmail.trim()) q.set('cc', ccEmail.trim());
    window.open(`mailto:${encodeURIComponent(toEmail.trim())}?${q.toString()}`, '_blank');
  };

  const busy = loading || generatingPdf;

  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl overflow-hidden my-auto">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-indigo-600 to-blue-600 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <Mail className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold leading-tight truncate">
                Send {docTitle} Directly via Email
              </h3>
              <p className="text-[11px] text-indigo-100 mt-0.5 truncate">
                {docNumber} •{' '}
                {isSmtpReady
                  ? `From ${fullBusiness.emailSettings.user} (No Gmail app needed)`
                  : 'SMTP setup required in Settings'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-indigo-100 hover:text-white hover:bg-white/15 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-3.5 max-h-[84vh] overflow-y-auto">
          {!loading && !isSmtpReady && (
            <div className="p-3 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2 text-xs">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold block">Direct Email (SMTP) is not configured yet</span>
                  <span className="text-[11px] text-amber-800">
                    Add your Gmail App Password or Business SMTP in Settings to send emails + PDFs directly from BizERP without opening Gmail.
                  </span>
                </div>
              </div>
              <Link
                href="/dashboard/settings#email-settings"
                onClick={onClose}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold shrink-0"
              >
                <Settings className="w-3 h-3" /> Setup SMTP
              </Link>
            </div>
          )}

          {/* Copy Type, Print Colour Theme & Stamp Controls */}
          {(supportsCopyAndTheme || supportsCopyOnly) && (
            <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                <Layers className="w-3.5 h-3.5 text-indigo-600" />
                PDF Copy &amp; Seal Options
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Copy Type
                  </label>
                  <select
                    value={copyType}
                    onChange={(e) => setCopyType(e.target.value)}
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800"
                  >
                    {SHARE_COPY_TYPES.map((ct) => (
                      <option key={ct} value={ct}>
                        {ct}
                      </option>
                    ))}
                  </select>
                </div>

                {supportsCopyAndTheme && (
                  <>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                        Colour Theme
                      </label>
                      <select
                        value={printColor}
                        onChange={(e) => setPrintColor(e.target.value)}
                        className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800"
                      >
                        {PRINT_BILL_THEMES.map((t) => (
                          <option key={t.key} value={t.key}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                        Rubber Stamp
                      </label>
                      <select
                        value={stampStyle}
                        onChange={(e) => setStampStyle(e.target.value)}
                        className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800"
                      >
                        {STAMP_STYLE_OPTIONS.map((st) => (
                          <option key={st.key} value={st.key}>
                            {st.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                )}
              </div>

              {supportsCopyAndTheme && (
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showDescription}
                    onChange={(e) => setShowDescription(e.target.checked)}
                    className="accent-indigo-600 rounded"
                  />
                  Include item descriptions in attached PDF
                </label>
              )}
            </div>
          )}

          {/* PDF Attachment Card */}
          {docType !== 'salesReturn' && (
            <div className="p-3 rounded-xl border border-indigo-200 bg-indigo-50/60 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-white border border-indigo-200 flex items-center justify-center text-rose-600 shrink-0">
                  {busy ? (
                    <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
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
                      <span>Preparing Vector PDF Attachment...</span>
                    )}
                  </div>
                  <div className="text-[11px] text-indigo-800">
                    {pdfData
                      ? `${pdfData.sizeKb} KB • Will be attached automatically`
                      : `Generating ${docTitle} PDF`}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <label className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={attachPdf}
                    onChange={(e) => setAttachPdf(e.target.checked)}
                    className="accent-indigo-600"
                  />
                  Attach
                </label>
                {pdfData && (
                  <button
                    type="button"
                    onClick={() => pdfData.download()}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-indigo-300 hover:bg-indigo-100 text-indigo-800 text-[11px] font-bold cursor-pointer"
                  >
                    <Download className="w-3 h-3" /> Preview
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Recipient & CC */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                Recipient Email *
              </label>
              <input
                type="email"
                value={toEmail}
                onChange={(e) => setToEmail(e.target.value)}
                placeholder="customer@example.com"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                CC (Optional)
              </label>
              <input
                type="text"
                value={ccEmail}
                onChange={(e) => setCcEmail(e.target.value)}
                placeholder="accounts@yourcompany.com"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
              />
            </div>
          </div>

          {/* Subject */}
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
              Email Subject *
            </label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
            />
          </div>

          {/* Message Body */}
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
              Email Message (Editable)
            </label>
            <textarea
              rows={6}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
            />
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            {!isSmtpReady && (
              <button
                type="button"
                onClick={handleFallbackMailto}
                className="sm:w-auto px-3.5 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open Mail App
              </button>
            )}
            <button
              type="button"
              disabled={busy || sending || !isSmtpReady}
              onClick={handleSendDirect}
              className="flex-1 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 shadow-md shadow-indigo-500/20 disabled:opacity-50 cursor-pointer transition"
            >
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              {sending ? 'Sending Email Directly...' : 'Send Email Directly (With PDF)'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
