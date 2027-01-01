'use client';

import { getCachedBusinessProfile } from './report-export';

export type WhatsAppTemplateDocKey =
  | 'invoice'
  | 'quotation'
  | 'estimation'
  | 'ledger'
  | 'salesReturn';

export interface BusinessWhatsAppMessages {
  mode?: 'append' | 'replace';
  commonMessage?: string;
  invoice?: string;
  quotation?: string;
  estimation?: string;
  ledger?: string;
  salesReturn?: string;
}

export interface BusinessEmailMessages extends BusinessWhatsAppMessages {
  commonSubject?: string;
}

export interface WhatsAppPlaceholderVars {
  customerName?: string;
  businessName?: string;
  docNo?: string;
  docType?: string;
  date?: string;
  amount?: string;
  received?: string;
  balance?: string;
  status?: string;
  upiId?: string;
  link?: string;
  phone?: string;
}

export const WHATSAPP_PLACEHOLDERS = [
  { key: '{customerName}', label: 'Customer Name' },
  { key: '{businessName}', label: 'Business Name' },
  { key: '{docNo}', label: 'Bill / Doc No.' },
  { key: '{date}', label: 'Date' },
  { key: '{amount}', label: 'Total Amount' },
  { key: '{received}', label: 'Received Amt' },
  { key: '{balance}', label: 'Balance / Due' },
  { key: '{upiId}', label: 'UPI ID' },
  { key: '{link}', label: 'View / PDF Link' },
  { key: '{phone}', label: 'Business Phone' },
] as const;

export function formatWaPhone(rawMobile?: string, countryCode?: string): string {
  const digits = String(rawMobile || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) {
    const code = String(countryCode || '91').replace(/\D/g, '') || '91';
    return `${code}${digits}`;
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return `91${digits.slice(1)}`;
  }
  return digits;
}

export function interpolateWhatsAppPlaceholders(
  template: string | undefined | null,
  vars: WhatsAppPlaceholderVars
): string {
  if (!template) return '';
  const map: Record<string, string> = {
    customerName: vars.customerName || 'Customer',
    businessName: vars.businessName || '',
    docNo: vars.docNo || '',
    docType: vars.docType || '',
    date: vars.date || '',
    amount: vars.amount || '',
    received: vars.received || '',
    balance: vars.balance || '',
    status: vars.status || '',
    upiId: vars.upiId || '',
    link: vars.link || '',
    phone: vars.phone || '',
  };

  return String(template).replace(/\{\{?\s*([a-zA-Z0-9_]+)\s*\}?\}/g, (full, key) =>
    Object.prototype.hasOwnProperty.call(map, key) ? map[key] : full
  );
}

function applyCustomMessageTemplate(params: {
  docKey: WhatsAppTemplateDocKey;
  cfg: BusinessWhatsAppMessages;
  defaultMessage: string;
  vars: WhatsAppPlaceholderVars;
}): string {
  const mode = params.cfg.mode === 'replace' ? 'replace' : 'append';
  const docCustom = interpolateWhatsAppPlaceholders(params.cfg[params.docKey], params.vars).trim();
  const commonCustom = interpolateWhatsAppPlaceholders(params.cfg.commonMessage, params.vars).trim();

  if (!docCustom && !commonCustom) {
    return params.defaultMessage;
  }

  if (mode === 'replace') {
    const primary = docCustom || commonCustom;
    const secondary = docCustom && commonCustom ? `\n\n${commonCustom}` : '';
    let result = `${primary}${secondary}`.trim();
    if (params.vars.link && !result.includes(params.vars.link)) {
      result += `\n\nView / Download PDF:\n${params.vars.link}`;
    }
    return result;
  }

  const customParts = [docCustom, commonCustom].filter(Boolean).join('\n');
  const marker = '\n\nThank you for your business!';
  const idx = params.defaultMessage.lastIndexOf(marker);
  if (idx !== -1) {
    return (
      params.defaultMessage.slice(0, idx) +
      `\n\n${customParts}` +
      params.defaultMessage.slice(idx)
    );
  }
  return `${params.defaultMessage}\n\n${customParts}`;
}

/**
 * Applies business-level custom WhatsApp messages (common across all documents + per-doc override)
 * either in Smart Add-On mode ('append') or Full Custom Template mode ('replace').
 */
export function applyBusinessWhatsAppTemplate(params: {
  docKey: WhatsAppTemplateDocKey;
  business?: any;
  defaultMessage: string;
  vars: WhatsAppPlaceholderVars;
}): string {
  const cached: any = getCachedBusinessProfile() || {};
  const cfg: BusinessWhatsAppMessages =
    params.business?.whatsappMessages || cached?.whatsappMessages || {};
  return applyCustomMessageTemplate({ ...params, cfg });
}

export function stripWhatsAppMarkdown(text: string): string {
  return String(text || '').replace(/\*([^*\n]+)\*/g, '$1');
}

/**
 * Applies business-level custom Email subject & body templates cleanly across all document types.
 */
export function applyBusinessEmailTemplate(params: {
  docKey: WhatsAppTemplateDocKey;
  business?: any;
  defaultSubject: string;
  defaultBody: string;
  vars: WhatsAppPlaceholderVars;
}): { subject: string; body: string } {
  const cached: any = getCachedBusinessProfile() || {};
  const cfg: BusinessEmailMessages =
    params.business?.emailMessages || cached?.emailMessages || {};

  const cleanDefaultBody = stripWhatsAppMarkdown(params.defaultBody);
  const customSubj = interpolateWhatsAppPlaceholders(cfg.commonSubject, params.vars).trim();
  const subject = customSubj || params.defaultSubject;

  const body = applyCustomMessageTemplate({
    docKey: params.docKey,
    cfg,
    defaultMessage: cleanDefaultBody,
    vars: params.vars,
  });

  return { subject, body };
}

export async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = String(reader.result || '');
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Failed to read PDF attachment'));
    reader.readAsDataURL(blob);
  });
}

export function buildLedgerWhatsAppMessage(params: {
  partyName: string;
  partyLabel?: 'Customer' | 'Supplier';
  totalBilled?: number;
  totalSettled?: number;
  balanceText?: string;
  balanceAmount?: number;
  business?: any;
}): string {
  const cached: any = getCachedBusinessProfile() || {};
  const biz = params.business || cached || {};
  const bizName = biz.businessName || biz.name || 'JAMCO HOME DECOR';
  const bizPhone = biz.mobile || biz.phone || '';
  const upiId = biz.bankDetails?.upiId || '';
  const custName = params.partyName || params.partyLabel || 'Customer';
  const fmt = (n?: number) =>
    `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const hasNumbers =
    params.totalBilled !== undefined ||
    params.totalSettled !== undefined ||
    params.balanceText !== undefined;

  const lines: string[] = [
    `Hello *${custName}*,`,
    '',
    hasNumbers
      ? `Please find your Ledger / Account Summary from *${bizName}*:`
      : `Greetings from *${bizName}*!`,
  ];

  if (params.totalBilled !== undefined) {
    lines.push(`• *Total Billed:* ${fmt(params.totalBilled)}`);
  }
  if (params.totalSettled !== undefined) {
    lines.push(`• *Total Paid / Received:* ${fmt(params.totalSettled)}`);
  }
  if (params.balanceText) {
    lines.push(`• *Current Balance:* ${params.balanceText}`);
  }
  if ((params.balanceAmount || 0) > 0.01 && upiId) {
    lines.push('', `*UPI Payment ID:* ${upiId}`);
  }
  lines.push('', `Thank you for your business!${bizPhone ? `\nPh: ${bizPhone}` : ''}`);

  const defaultMessage = lines.join('\n');
  return applyBusinessWhatsAppTemplate({
    docKey: 'ledger',
    business: biz,
    defaultMessage,
    vars: {
      customerName: custName,
      businessName: bizName,
      docNo: 'Ledger Statement',
      docType: 'Ledger',
      date: new Date().toLocaleDateString('en-IN'),
      amount: params.totalBilled !== undefined ? fmt(params.totalBilled) : '',
      received: params.totalSettled !== undefined ? fmt(params.totalSettled) : '',
      balance: params.balanceText || '',
      upiId,
      phone: bizPhone,
    },
  });
}

export function buildSalesReturnWhatsAppMessage(salesReturn: any, business?: any): string {
  const cached: any = getCachedBusinessProfile() || {};
  const biz = business || cached || {};
  const bizName = biz.businessName || biz.name || 'JAMCO HOME DECOR';
  const bizPhone = biz.mobile || biz.phone || '';
  const custName = salesReturn?.customerSnapshot?.name || 'Customer';
  const docNo = salesReturn?.salesReturnNumber || 'Credit Note';
  const dateStr = salesReturn?.returnDate
    ? new Date(salesReturn.returnDate).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
    : '';
  const amtStr = `₹${Number(salesReturn?.grandTotal || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

  const defaultMessage = [
    `Hello *${custName}*,`,
    '',
    `Please find your Credit Note / Sales Return details from *${bizName}*:`,
    `• *Credit Note No:* ${docNo}`,
    ...(dateStr ? [`• *Date:* ${dateStr}`] : []),
    `• *Amount:* ${amtStr}`,
    '',
    `Thank you for your business!${bizPhone ? `\nPh: ${bizPhone}` : ''}`,
  ].join('\n');

  return applyBusinessWhatsAppTemplate({
    docKey: 'salesReturn',
    business: biz,
    defaultMessage,
    vars: {
      customerName: custName,
      businessName: bizName,
      docNo,
      docType: 'Credit Note',
      date: dateStr,
      amount: amtStr,
      received: amtStr,
      balance: '₹0.00',
      phone: bizPhone,
    },
  });
}
