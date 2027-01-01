// @ts-nocheck
'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import Topbar from '../../../components/layout/Topbar';
import { useAppSelector } from '../../../hooks/useRedux';
import { businessApi, dataApi, financialYearApi } from '../../../lib/erp-api';
import { setCachedBusinessProfile } from '../../../lib/report-export';
import { useGlobalShortcuts } from '../../../hooks/useKeyboardNav';
import {
  Loader2,
  Save,
  Building2,
  ShieldCheck,
  FileText,
  Package,
  X,
  Download,
  Upload,
  Trash2,
  AlertTriangle,
  CalendarDays,
  Palette,
  Check,
  SlidersHorizontal,
  Printer,
  Landmark,
  MapPin,
  MessageCircle,
  Mail,
  Send,
  CreditCard,
  Plus,
  Hash,
  Receipt,
  Sparkles,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import toast from 'react-hot-toast';
import DocumentSequencesTab from './components/DocumentSequencesTab';
import { applyTheme, getStoredTheme, type Theme } from '../../../components/ThemeProvider';
import { CardGridSkeleton, ProfileHeaderSkeleton } from '../../../components/ui/Skeleton';
import { PRINT_BILL_THEMES, PRINT_COLOR_STORAGE_KEY } from '../../../lib/printThemes';
import RubberStamp from '../../../components/shared/RubberStamp';
import { STAMP_COLOR_OPTIONS, STAMP_STYLE_OPTIONS } from '../../../lib/rubberStamp';
import { WHATSAPP_PLACEHOLDERS } from '../../../lib/whatsappTemplates';
import {
  applyDateFormat,
  getStoredDateFormat,
  DATE_FORMATS,
  type DateFormat,
} from '../../../lib/utils';

const THEME_CONFIG = [
  {
    key: 'newyear-v3',
    label: 'Official New Year v3 ✨',
    desc: 'Obsidian aurora sidebar · Indigo-Cyan glow',
    sidebar: '#090D1A',
    active: '#4f46e5',
    accent: '#06b6d4',
    bg: '#f4f7ff',
    badge: 'OFFICIAL v3',
  },
  {
    key: 'newyear-gold',
    label: 'New Year Midnight Gold 🥂',
    desc: 'Midnight navy sidebar · Burnished Gold & Emerald contrast',
    sidebar: '#0D1321',
    active: '#B45309',
    accent: '#0F766E',
    bg: '#FAF8F5',
    badge: 'NEW YEAR',
  },
  {
    key: 'emerald-crown',
    label: 'Emerald Crown 🌿',
    desc: 'Deep forest sidebar · Crisp Emerald & Sky contrast',
    sidebar: '#071A15',
    active: '#047857',
    accent: '#0284C7',
    bg: '#F4FAF7',
    badge: 'ALL-SCREEN',
  },
  {
    key: 'royal-sapphire',
    label: 'Royal Sapphire 💎',
    desc: 'Ocean navy sidebar · Sapphire Blue & Teal contrast',
    sidebar: '#0A1628',
    active: '#1D4ED8',
    accent: '#0F766E',
    bg: '#F4F8FF',
    badge: 'ALL-SCREEN',
  },
  {
    key: 'crimson-velvet',
    label: 'Crimson Velvet 🌹',
    desc: 'Burgundy obsidian sidebar · Ruby & Copper contrast',
    sidebar: '#1F0B14',
    active: '#BE123C',
    accent: '#B45309',
    bg: '#FDF7F8',
    badge: 'ALL-SCREEN',
  },
  {
    key: 'sunset-copper',
    label: 'Sunset Copper 🔥',
    desc: 'Espresso slate sidebar · Terracotta Copper & Teal',
    sidebar: '#1B1410',
    active: '#C2410C',
    accent: '#0F766E',
    bg: '#FCF8F4',
    badge: 'ALL-SCREEN',
  },
  {
    key: 'graphite-platinum',
    label: 'Graphite Platinum 🖤',
    desc: 'Carbon obsidian sidebar · Ultra-crisp Studio Paper',
    sidebar: '#111318',
    active: '#334155',
    accent: '#0369A1',
    bg: '#F6F7F9',
    badge: 'PRO',
  },
  {
    key: 'summer',
    label: 'Summer 2026 ☀️',
    desc: 'Charcoal sidebar · Terracotta accent',
    sidebar: '#231F20',
    active: '#BB4430',
    accent: '#7EBDC2',
    bg: '#EFE6DD',
  },
] as const;

const INDIAN_STATES = [
  'Andhra Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
];

const BUSINESS_TYPES = ['Retail', 'Wholesale', 'Service', 'Medical', 'Manufacturing', 'Other'];

const MONTHS = [
  { value: 1, label: 'January' },
  { value: 4, label: 'April (Indian FY Standard)' },
  { value: 7, label: 'July' },
  { value: 10, label: 'October' },
];

type SettingsTab = 'business' | 'preferences' | 'sequences' | 'application';

const INPUT_CLS =
  'w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]/10 text-sm transition';
const LABEL_CLS = 'block text-xs font-semibold text-slate-600 mb-1.5';

export default function SettingsPage() {
  const user = useAppSelector((state) => state.auth?.user);
  const isAdmin = user?.role === 'admin';
  const [form, setForm] = useState<any>(null);
  const [initialSnapshot, setInitialSnapshot] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<SettingsTab>('business');
  const [currentTheme, setCurrentTheme] = useState<Theme>('newyear-v3');
  const [currentDateFormat, setCurrentDateFormat] = useState<DateFormat>('DD/MM/YYYY');

  const [newUnit, setNewUnit] = useState('');
  const [newExpenseCat, setNewExpenseCat] = useState('');
  const [smtpPassword, setSmtpPassword] = useState('');
  const [testEmailTo, setTestEmailTo] = useState('');
  const [testingEmail, setTestingEmail] = useState(false);

  const [exporting, setExporting] = useState(false);
  const [erasing, setErasing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [startingNewYear, setStartingNewYear] = useState(false);
  const [customYearLabel, setCustomYearLabel] = useState('');
  const [showFyModal, setShowFyModal] = useState(false);
  const [fyType, setFyType] = useState<'FUTURE' | 'HISTORICAL'>('FUTURE');
  const [fyConfig, setFyConfig] = useState({
    carryForwardStock: true,
    carryForwardCustomerBalances: true,
    carryForwardSupplierBalances: true,
    carryForwardBankBalances: true,
    lockPreviousFY: true,
    copyCustomers: true,
    copySuppliers: true,
    copyProducts: true,
  });

  useEffect(() => {
    setCurrentTheme(getStoredTheme());
    setCurrentDateFormat(getStoredDateFormat());
  }, []);

  const fetchProfile = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await businessApi.getProfile();
      setForm(data.business);
      setInitialSnapshot(JSON.stringify(data.business));
      if (data.business) setCachedBusinessProfile(data.business);
    } catch {
      toast.error('Failed to load business profile');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  const isDirty = form && initialSnapshot !== '' && JSON.stringify(form) !== initialSnapshot;

  const handleSave = async () => {
    if (!form) return;
    const businessName = form.name || form.businessName;
    if (!businessName?.trim()) {
      toast.error('Business name is required');
      return;
    }
    const prevSnapshot = initialSnapshot;
    const prevForm = form;
    setSaving(true);
    try {
      const payload = {
        name: businessName.trim(),
        ownerName: form.ownerName,
        businessType: form.businessType || 'Retail',
        gstin: form.gstin,
        pan: form.pan,
        email: form.email,
        phone: form.phone || form.mobile,
        logo: form.logo,
        isCompositionScheme: !!form.isCompositionScheme,
        financialYearStart: Number(form.financialYearStart || 4),
        address: {
          street: form.address?.street,
          city: form.address?.city,
          state: form.address?.state,
          pinCode: form.address?.pinCode,
        },
        bankDetails: {
          accountNumber: form.bankDetails?.accountNumber,
          bankName: form.bankDetails?.bankName,
          ifsc: form.bankDetails?.ifsc,
          branch: form.bankDetails?.branch,
          upiId: form.bankDetails?.upiId,
        },
        termsAndConditions: form.termsAndConditions,
        invoiceTemplate: form.invoiceTemplate || 'A4',
        printColorTheme: form.printColorTheme || 'classic-navy',
        stampStyle: form.stampStyle || 'none',
        stampColor: form.stampColor || 'navy',
        whatsappMessages: {
          mode: form.whatsappMessages?.mode === 'replace' ? 'replace' : 'append',
          commonMessage: form.whatsappMessages?.commonMessage || '',
          invoice: form.whatsappMessages?.invoice || '',
          quotation: form.whatsappMessages?.quotation || '',
          estimation: form.whatsappMessages?.estimation || '',
          ledger: form.whatsappMessages?.ledger || '',
          salesReturn: form.whatsappMessages?.salesReturn || '',
        },
        emailSettings: {
          enabled: Boolean(form.emailSettings?.enabled),
          provider: form.emailSettings?.provider || 'gmail',
          host: form.emailSettings?.host || 'smtp.gmail.com',
          port: Number(form.emailSettings?.port) || 465,
          secure:
            form.emailSettings?.secure !== undefined
              ? Boolean(form.emailSettings.secure)
              : Number(form.emailSettings?.port || 465) === 465,
          user: form.emailSettings?.user || '',
          fromName: form.emailSettings?.fromName || '',
          replyTo: form.emailSettings?.replyTo || '',
          ...(smtpPassword.trim() ? { password: smtpPassword.trim() } : {}),
        },
        emailMessages: {
          mode: form.emailMessages?.mode === 'replace' ? 'replace' : 'append',
          commonSubject: form.emailMessages?.commonSubject || '',
          commonMessage: form.emailMessages?.commonMessage || '',
          invoice: form.emailMessages?.invoice || '',
          quotation: form.emailMessages?.quotation || '',
          estimation: form.emailMessages?.estimation || '',
          ledger: form.emailMessages?.ledger || '',
          salesReturn: form.emailMessages?.salesReturn || '',
        },
        invoicePrefix: form.invoicePrefix || 'INV',
        nonGstInvoicePrefix: form.nonGstInvoicePrefix || 'NON-GST',
        quotationPrefix: form.quotationPrefix || 'QTN',
        nonGstQuotationPrefix: form.nonGstQuotationPrefix || 'NON-GST-QTN',
        purchaseOrderPrefix: form.purchaseOrderPrefix || 'PO',
        salesReturnPrefix: form.salesReturnPrefix || 'CRN',
        purchaseReturnPrefix: form.purchaseReturnPrefix || 'DBN',
        productGroups: form.productGroups || [],
        productBrands: form.productBrands || [],
        units: form.units || ['Nos', 'Kg', 'Ltr', 'Box', 'Pcs', 'Mtr'],
        expenseCategories: form.expenseCategories || [],
        inventorySequencing: form.inventorySequencing || 'FIFO',
        defaultInvoiceTaxType: form.defaultInvoiceTaxType || 'ASK',
        defaultQuotationTaxType: form.defaultQuotationTaxType || 'GST',
        defaultPurchaseTaxType: form.defaultPurchaseTaxType || 'GST',
        defaultPrintInvoiceDescription: !!form.defaultPrintInvoiceDescription,
        defaultPrintQuotationDescription: !!form.defaultPrintQuotationDescription,
        defaultPlaceOfSupply: form.defaultPlaceOfSupply || 'Gujarat',
        enableManufacturing: !!form.enableManufacturing,
        enableActualQty: !!form.enableActualQty,
        ...(isAdmin ? { allowNegativeStock: !!form.allowNegativeStock } : {}),
      };
      // Optimistically clear dirty pill & update cached profile immediately
      setInitialSnapshot(JSON.stringify(form));
      setCachedBusinessProfile(form);
      const res = await businessApi.updateProfile(payload);
      const updated = res.data?.business || form;
      setForm(updated);
      setSmtpPassword('');
      setInitialSnapshot(JSON.stringify(updated));
      setCachedBusinessProfile(updated);
      toast.success('Settings saved successfully');
    } catch (e: any) {
      setForm(prevForm);
      setInitialSnapshot(prevSnapshot);
      toast.error(e.response?.data?.message || 'Failed to update settings');
    } finally {
      setSaving(false);
    }
  };

  const handleTestEmail = async () => {
    setTestingEmail(true);
    try {
      const res = await businessApi.testEmail({
        to: testEmailTo.trim() || form?.emailSettings?.user || form?.email || '',
        emailSettings: {
          ...(form?.emailSettings || {}),
          ...(smtpPassword.trim() ? { password: smtpPassword.trim() } : {}),
        },
      });
      toast.success(res.data?.message || 'Test email sent successfully!');
    } catch (e: any) {
      toast.error(e?.response?.data?.message || 'Failed to send test email');
    } finally {
      setTestingEmail(false);
    }
  };

  useGlobalShortcuts({
    onSave: () => {
      if ((activeTab === 'business' || activeTab === 'preferences') && !showFyModal) {
        handleSave();
      }
    },
  });

  const handleExportData = async () => {
    setExporting(true);
    try {
      const data = await dataApi.export();
      const blob = new Blob([data.encryptedBackup], { type: 'application/octet-stream' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const safeFyLabel = form?.financialYearLabel
        ? form.financialYearLabel.replace(/[^a-zA-Z0-9_-]/g, '_')
        : 'FY';
      a.download = `bizerp_backup_${safeFyLabel}_${new Date().toISOString().split('T')[0]}.erp`;
      a.click();
      window.URL.revokeObjectURL(url);
      toast.success('Encrypted backup downloaded as .erp file!');
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Failed to export data');
    } finally {
      setExporting(false);
    }
  };

  const handleEraseData = async () => {
    const confirmText = prompt(
      'WARNING: This will permanently delete ALL invoices, customers, inventory, and ledgers! Your business profile and login will remain. Type "ERASE" to confirm:'
    );
    if (confirmText !== 'ERASE') {
      if (confirmText) toast.error('Confirmation text did not match. Aborted.');
      return;
    }
    setErasing(true);
    try {
      await dataApi.erase();
      toast.success('All business data erased successfully.');
      setTimeout(() => window.location.reload(), 2000);
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Failed to erase data');
      setErasing(false);
    }
  };

  const handleImportData = async (e: any) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.endsWith('.erp')) {
      toast.error('Please upload a valid .erp backup file.');
      e.target.value = '';
      return;
    }

    if (
      !confirm(
        'WARNING: Restoring from a backup will permanently overwrite and erase ALL current data. Do you want to proceed?'
      )
    ) {
      e.target.value = '';
      return;
    }

    setImporting(true);
    try {
      const reader = new FileReader();
      reader.onload = async (event) => {
        try {
          const encryptedBackup = event.target?.result as string;
          await dataApi.import({ encryptedBackup });
          toast.success('Data restored successfully!');
          setTimeout(() => window.location.reload(), 2000);
        } catch (err: any) {
          toast.error(err.response?.data?.message || 'Invalid backup file format');
          setImporting(false);
        }
      };
      reader.readAsText(file);
    } catch {
      toast.error('Failed to read file');
      setImporting(false);
    }
  };

  const handleStartNewYear = async () => {
    if (fyType === 'HISTORICAL' && !customYearLabel.trim()) {
      toast.error('Custom Year Label is required when adding a Past Financial Year.');
      return;
    }
    setStartingNewYear(true);
    try {
      const payload = {
        customYearLabel,
        ...fyConfig,
        isHistorical: fyType === 'HISTORICAL',
      };
      const res = await financialYearApi.startNewYear(payload);
      toast.success(res.message || 'Financial year created successfully!');
      if (res.token) {
        localStorage.setItem('erp_token', res.token);
      }
      setTimeout(() => window.location.reload(), 2000);
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Failed to start new year');
      setStartingNewYear(false);
    }
  };

  const addUnit = () => {
    const val = newUnit.trim();
    if (!val) return;
    const current: string[] = form.units || [];
    if (current.some((u) => u.toLowerCase() === val.toLowerCase())) {
      toast.error('Unit already exists');
      return;
    }
    setForm({ ...form, units: [...current, val] });
    setNewUnit('');
  };

  const removeUnit = (u: string) => {
    const current: string[] = form.units || [];
    if (current.length <= 1) {
      toast.error('Keep at least one unit');
      return;
    }
    setForm({ ...form, units: current.filter((x) => x !== u) });
  };

  const addExpenseCategory = () => {
    const val = newExpenseCat.trim();
    if (!val) return;
    const current: string[] = form.expenseCategories || [];
    if (current.some((c) => c.toLowerCase() === val.toLowerCase())) {
      toast.error('Category already exists');
      return;
    }
    setForm({ ...form, expenseCategories: [...current, val] });
    setNewExpenseCat('');
  };

  const removeExpenseCategory = (cat: string) => {
    const current: string[] = form.expenseCategories || [];
    setForm({ ...form, expenseCategories: current.filter((x) => x !== cat) });
  };

  if (loading) {
    return (
      <div className="flex flex-col min-h-screen bg-[#F4F6F9]">
        <Topbar title="Settings" />
        <main className="flex-1 p-3 sm:p-6 space-y-5 max-w-6xl mx-auto w-full">
          <ProfileHeaderSkeleton />
          <CardGridSkeleton count={6} />
        </main>
      </div>
    );
  }
  if (!form) return null;

  const displayBizName = form.name || form.businessName || 'My Business';
  const tabs: { key: SettingsTab; label: string; icon: any; desc: string }[] = [
    { key: 'business', label: 'Business Profile', icon: Building2, desc: 'Logo, Tax, Bank & Prefixes' },
    { key: 'preferences', label: 'Preferences', icon: SlidersHorizontal, desc: 'Tax, Print, Stock & Units' },
    { key: 'sequences', label: 'Document Sequences', icon: Hash, desc: 'Numbering & Series' },
    { key: 'application', label: 'Application Settings', icon: Palette, desc: 'Theme, Date, Backup & FY' },
  ];

  return (
    <div className="flex flex-col min-h-screen bg-[#F4F6F9]">
      <Topbar title="Settings" />

      <main className="flex-1 p-3 sm:p-6 space-y-5 max-w-6xl mx-auto w-full">
        {/* Top Hero Header Card */}
        <div className="bg-white rounded-2xl border border-slate-200/90 px-4 sm:px-5 py-4 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
              {form.logo ? (
                <img src={form.logo} alt={displayBizName} width={48} height={48} className="w-full h-full object-contain bg-white" />
              ) : (
                <Building2 className="w-6 h-6 text-slate-500" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl font-bold text-slate-900 truncate">
                  {displayBizName}
                </h2>
                {form.financialYearLabel && (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                    {form.financialYearLabel}
                  </span>
                )}
                {form.gstin && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    GSTIN: {form.gstin}
                  </span>
                )}
              </div>
              <p className="text-slate-500 text-xs sm:text-sm mt-0.5">
                Configure company profile, billing &amp; print defaults, numbering sequences, themes, and backups
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {isDirty && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                Unsaved Changes
              </span>
            )}
            <Link
              href="/dashboard/settings/payment-modes"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition"
            >
              <CreditCard className="w-3.5 h-3.5 text-indigo-600" />
              Payment Modes
              <ExternalLink className="w-3 h-3 text-slate-400" />
            </Link>
            {(activeTab === 'business' || activeTab === 'preferences') && (
              <>
                <button
                  type="button"
                  onClick={fetchProfile}
                  disabled={saving}
                  className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 transition"
                  title="Reload saved settings"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-primary text-white hover:bg-primary-hover font-semibold text-sm transition flex items-center gap-2 shadow-sm disabled:opacity-60"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  Save Changes
                </button>
              </>
            )}
          </div>
        </div>

        {/* Clean Pill Tab Strip */}
        <div className="bg-white rounded-2xl border border-slate-200 p-1.5 shadow-sm grid grid-cols-2 lg:grid-cols-4 gap-1.5">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-3 px-4 py-2.5 rounded-xl text-left transition-all ${
                  active
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                    active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-bold truncate">{tab.label}</div>
                  <div
                    className={`text-[10.5px] truncate ${
                      active ? 'text-white/80' : 'text-slate-400'
                    }`}
                  >
                    {tab.desc}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* ─── TAB 1: BUSINESS PROFILE ────────────────────────────────────── */}
        {activeTab === 'business' ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
            {/* Left Column */}
            <div className="space-y-5">
              {/* Card 1: Company Identity & Tax Registration */}
              <section className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-5">
                <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
                  <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                    <Building2 className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">Company Identity &amp; Tax</h3>
                    <p className="text-[11px] text-slate-500">Printed on Invoices, Quotations, Ledgers &amp; PDF Reports</p>
                  </div>
                </div>

                {/* Logo Upload Row */}
                <div className="flex items-center gap-4 p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/80">
                  <div className="w-20 h-20 rounded-full bg-white border-2 border-slate-200 flex items-center justify-center overflow-hidden relative group shrink-0 shadow-sm">
                    {form.logo ? (
                      <img src={form.logo} alt="Logo" width={80} height={80} className="w-full h-full object-contain bg-white" />
                    ) : (
                      <Building2 className="w-8 h-8 text-slate-400" />
                    )}
                    <label className="absolute inset-0 bg-slate-900/55 text-white flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 transition cursor-pointer">
                      <Upload className="w-4 h-4 mb-0.5" />
                      <span className="text-[10px] font-semibold">Upload</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            const reader = new FileReader();
                            reader.onloadend = () => setForm({ ...form, logo: reader.result as string });
                            reader.readAsDataURL(file);
                          }
                        }}
                      />
                    </label>
                  </div>
                  <div className="space-y-1.5 min-w-0">
                    <p className="text-xs font-bold text-slate-800">Business Logo</p>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      Square PNG or JPG works cleanly for A4 Bill Print, Watermarks &amp; Report PDFs.
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer transition">
                        <Upload className="w-3 h-3" /> Change Logo
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              const reader = new FileReader();
                              reader.onloadend = () => setForm({ ...form, logo: reader.result as string });
                              reader.readAsDataURL(file);
                            }
                          }}
                        />
                      </label>
                      {form.logo && (
                        <button
                          type="button"
                          onClick={() => setForm({ ...form, logo: null })}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-rose-600 hover:bg-rose-50 transition"
                        >
                          Remove Logo
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className={LABEL_CLS}>
                      Business Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      value={form.name || form.businessName || ''}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      className={`${INPUT_CLS} font-semibold`}
                      placeholder="Enter registered business name"
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLS}>Owner / Proprietor Name</label>
                    <input
                      value={form.ownerName || ''}
                      onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
                      className={INPUT_CLS}
                      placeholder="Authorized signatory name"
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLS}>Business Type</label>
                    <select
                      value={form.businessType || 'Retail'}
                      onChange={(e) => setForm({ ...form, businessType: e.target.value })}
                      className={INPUT_CLS}
                    >
                      {BUSINESS_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className={LABEL_CLS}>GSTIN</label>
                    <input
                      value={form.gstin || ''}
                      onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
                      className={`${INPUT_CLS} font-mono uppercase`}
                      placeholder="24AAAAA0000A1Z5"
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLS}>PAN Number</label>
                    <input
                      value={form.pan || ''}
                      onChange={(e) => setForm({ ...form, pan: e.target.value.toUpperCase() })}
                      className={`${INPUT_CLS} font-mono uppercase`}
                      placeholder="AAAAA0000A"
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLS}>Email Address</label>
                    <input
                      value={form.email || ''}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      type="email"
                      className={INPUT_CLS}
                      placeholder="business@example.com"
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLS}>Phone / Mobile</label>
                    <input
                      value={form.phone || form.mobile || ''}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      className={INPUT_CLS}
                      placeholder="9876543210"
                    />
                  </div>
                </div>

                <div>
                  <label className={LABEL_CLS}>Bill Print Colour Theme</label>
                  <p className="text-[11px] text-slate-500 mb-2">
                    Applies to printed &amp; PDF Sales Invoices, Quotations, Purchase Bills, Purchase Orders &amp; Estimate Sheets.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {PRINT_BILL_THEMES.map((pt) => {
                      const activeTheme = (form.printColorTheme || 'classic-navy') === pt.key;
                      return (
                        <button
                          key={pt.key}
                          type="button"
                          onClick={() => {
                            setForm({ ...form, printColorTheme: pt.key });
                            try {
                              localStorage.setItem(PRINT_COLOR_STORAGE_KEY, pt.key);
                            } catch {}
                          }}
                          className={`p-2.5 rounded-xl border text-left transition flex flex-col gap-2 ${
                            activeTheme
                              ? 'border-primary bg-primary/5 ring-2 ring-primary/15'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="w-full h-9 rounded-lg border overflow-hidden flex flex-col" style={{ borderColor: pt.border }}>
                            <div className="h-3 px-1.5 flex items-center justify-between" style={{ backgroundColor: pt.softBg, borderBottom: `1px solid ${pt.border}` }}>
                              <span className="w-8 h-1.5 rounded-sm" style={{ backgroundColor: pt.heading }} />
                              <span className="w-4 h-1 rounded-sm" style={{ backgroundColor: pt.swatch }} />
                            </div>
                            <div className="flex-1 bg-white px-1.5 py-1 flex items-center justify-between">
                              <span className="w-10 h-1 rounded-sm bg-slate-200" />
                              <span className="w-6 h-2 rounded-sm" style={{ backgroundColor: pt.totalBg, border: `1px solid ${pt.border}` }} />
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="min-w-0">
                              <div className="text-[11px] font-bold text-slate-900 truncate">{pt.label}</div>
                              <div className="text-[10px] text-slate-500 truncate">{pt.desc}</div>
                            </div>
                            <span className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/15" style={{ backgroundColor: pt.swatch }} />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <label className={LABEL_CLS}>Authorised Signatory Rubber Stamp / Seal</label>
                      <p className="text-[11px] text-slate-500">
                        Printed &amp; embedded above &ldquo;Authorised Signatory&rdquo; on Sales Invoices and Quotations (A4 &amp; PDFs).
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] font-bold uppercase text-slate-500 mr-1">Ink:</span>
                      {STAMP_COLOR_OPTIONS.map((sc) => {
                        const activeColor = (form.stampColor || 'navy') === sc.key;
                        return (
                          <button
                            key={sc.key}
                            type="button"
                            onClick={() => setForm({ ...form, stampColor: sc.key })}
                            title={sc.label}
                            className={`px-2 py-1 rounded-lg border text-[10px] font-bold flex items-center gap-1.5 transition ${
                              activeColor
                                ? 'border-primary bg-primary/10 text-primary ring-1 ring-primary/20'
                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-full border border-black/15"
                              style={{
                                background:
                                  sc.hex ||
                                  'linear-gradient(135deg, #1e3a8a 0%, #78350f 50%, #065f46 100%)',
                              }}
                            />
                            {sc.label.replace(' Ink', '')}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                    {STAMP_STYLE_OPTIONS.map((st) => {
                      const activeStamp = (form.stampStyle || 'none') === st.key;
                      return (
                        <button
                          key={st.key}
                          type="button"
                          onClick={() => setForm({ ...form, stampStyle: st.key })}
                          className={`p-2.5 rounded-xl border text-left transition flex flex-col items-center justify-between gap-2 ${
                            activeStamp
                              ? 'border-primary bg-primary/5 ring-2 ring-primary/15'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="w-full h-20 rounded-lg border border-slate-200 bg-white flex items-center justify-center overflow-hidden">
                            {st.key === 'none' ? (
                              <span className="text-[10px] font-semibold text-slate-400">
                                Plain Text Only
                              </span>
                            ) : (
                              <RubberStamp
                                business={form}
                                stampStyle={st.key}
                                stampColor={form.stampColor || 'navy'}
                                printColor={form.printColorTheme || 'classic-navy'}
                              />
                            )}
                          </div>
                          <div className="w-full text-center">
                            <div className="text-[11px] font-bold text-slate-900 leading-tight">
                              {st.label}
                            </div>
                            <div className="text-[10px] text-slate-500 leading-tight mt-0.5 line-clamp-2">
                              {st.desc}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer transition">
                  <div>
                    <span className="text-xs font-bold text-slate-800 block">
                      GST Composition Scheme Dealer
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Enable if business is registered under GST Composition Scheme
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setForm({ ...form, isCompositionScheme: !form.isCompositionScheme })
                    }
                    className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
                      form.isCompositionScheme ? 'bg-primary' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                        form.isCompositionScheme ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </label>
              </section>

              {/* Card 2: Registered Address */}
              <section className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-4">
                <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
                  <div className="w-8 h-8 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center">
                    <MapPin className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">Registered Address</h3>
                    <p className="text-[11px] text-slate-500">Used on GST headers, E-Way bills &amp; PDF exports</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className={LABEL_CLS}>Street Address</label>
                    <input
                      value={form.address?.street || ''}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          address: { ...form.address, street: e.target.value },
                        })
                      }
                      className={INPUT_CLS}
                      placeholder="Shop / Building / Street details"
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>City</label>
                    <input
                      value={form.address?.city || ''}
                      onChange={(e) =>
                        setForm({ ...form, address: { ...form.address, city: e.target.value } })
                      }
                      className={INPUT_CLS}
                      placeholder="Surat"
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>State</label>
                    <input
                      list="bizerp-indian-states"
                      value={form.address?.state || ''}
                      onChange={(e) =>
                        setForm({ ...form, address: { ...form.address, state: e.target.value } })
                      }
                      className={INPUT_CLS}
                      placeholder="Gujarat"
                    />
                    <datalist id="bizerp-indian-states">
                      {INDIAN_STATES.map((s) => (
                        <option key={s} value={s} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className={LABEL_CLS}>PIN Code</label>
                    <input
                      value={form.address?.pinCode || ''}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          address: { ...form.address, pinCode: e.target.value },
                        })
                      }
                      className={`${INPUT_CLS} font-mono`}
                      placeholder="395009"
                    />
                  </div>
                </div>
              </section>
            </div>

            {/* Right Column */}
            <div className="space-y-5">
              {/* Card 3: Bank Account & UPI Details */}
              <section className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-4">
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                      <Landmark className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-bold text-slate-900 text-sm">Bank &amp; UPI Details</h3>
                      <p className="text-[11px] text-slate-500">Printed in invoice footer for customer payments</p>
                    </div>
                  </div>
                  <Link
                    href="/dashboard/settings/payment-modes"
                    className="text-xs font-semibold text-indigo-600 hover:underline whitespace-nowrap"
                  >
                    Manage Modes →
                  </Link>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className={LABEL_CLS}>Bank Name</label>
                    <input
                      value={form.bankDetails?.bankName || ''}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          bankDetails: { ...form.bankDetails, bankName: e.target.value },
                        })
                      }
                      className={INPUT_CLS}
                      placeholder="e.g. State Bank of India"
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Account Number</label>
                    <input
                      value={form.bankDetails?.accountNumber || ''}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          bankDetails: { ...form.bankDetails, accountNumber: e.target.value },
                        })
                      }
                      className={`${INPUT_CLS} font-mono`}
                      placeholder="Account number"
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>IFSC Code</label>
                    <input
                      value={form.bankDetails?.ifsc || ''}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          bankDetails: {
                            ...form.bankDetails,
                            ifsc: e.target.value.toUpperCase(),
                          },
                        })
                      }
                      className={`${INPUT_CLS} font-mono uppercase`}
                      placeholder="SBIN0005098"
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Branch</label>
                    <input
                      value={form.bankDetails?.branch || ''}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          bankDetails: { ...form.bankDetails, branch: e.target.value },
                        })
                      }
                      className={INPUT_CLS}
                      placeholder="Branch address"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={LABEL_CLS}>UPI ID (Shown as QR on Invoice)</label>
                    <input
                      value={form.bankDetails?.upiId || ''}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          bankDetails: { ...form.bankDetails, upiId: e.target.value },
                        })
                      }
                      className={`${INPUT_CLS} font-mono`}
                      placeholder="merchant@okicici"
                    />
                  </div>
                </div>
              </section>

              {/* Card 4: Quick Numbering Prefixes */}
              <section className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-4">
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
                      <FileText className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-bold text-slate-900 text-sm">Document Prefixes</h3>
                      <p className="text-[11px] text-slate-500">Short prefixes for quick vouchers (advanced formats in Sequences tab)</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('sequences')}
                    className="text-xs font-semibold text-indigo-600 hover:underline whitespace-nowrap"
                  >
                    Sequences →
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
                  <div>
                    <label className={LABEL_CLS}>GST Invoice</label>
                    <input
                      value={form.invoicePrefix || ''}
                      onChange={(e) =>
                        setForm({ ...form, invoicePrefix: e.target.value.toUpperCase() })
                      }
                      className={`${INPUT_CLS} font-mono uppercase`}
                      placeholder="INV"
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Non-GST Invoice</label>
                    <input
                      value={form.nonGstInvoicePrefix || ''}
                      onChange={(e) =>
                        setForm({ ...form, nonGstInvoicePrefix: e.target.value.toUpperCase() })
                      }
                      className={`${INPUT_CLS} font-mono uppercase`}
                      placeholder="NON-GST"
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Purchase Order</label>
                    <input
                      value={form.purchaseOrderPrefix || ''}
                      onChange={(e) =>
                        setForm({ ...form, purchaseOrderPrefix: e.target.value.toUpperCase() })
                      }
                      className={`${INPUT_CLS} font-mono uppercase`}
                      placeholder="PO"
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>GST Quotation</label>
                    <input
                      value={form.quotationPrefix || ''}
                      onChange={(e) =>
                        setForm({ ...form, quotationPrefix: e.target.value.toUpperCase() })
                      }
                      className={`${INPUT_CLS} font-mono uppercase`}
                      placeholder="QTN"
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Non-GST Quote</label>
                    <input
                      value={form.nonGstQuotationPrefix || ''}
                      onChange={(e) =>
                        setForm({ ...form, nonGstQuotationPrefix: e.target.value.toUpperCase() })
                      }
                      className={`${INPUT_CLS} font-mono uppercase`}
                      placeholder="NON-GST-QTN"
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Credit / Debit Note</label>
                    <div className="flex gap-1.5">
                      <input
                        value={form.salesReturnPrefix || ''}
                        onChange={(e) =>
                          setForm({ ...form, salesReturnPrefix: e.target.value.toUpperCase() })
                        }
                        className={`${INPUT_CLS} font-mono uppercase px-2`}
                        placeholder="CRN"
                        title="Sales Return Prefix"
                      />
                      <input
                        value={form.purchaseReturnPrefix || ''}
                        onChange={(e) =>
                          setForm({ ...form, purchaseReturnPrefix: e.target.value.toUpperCase() })
                        }
                        className={`${INPUT_CLS} font-mono uppercase px-2`}
                        placeholder="DBN"
                        title="Purchase Return Prefix"
                      />
                    </div>
                  </div>
                </div>
              </section>

              {/* Card 5: Live Bill Print Header Preview */}
              <section className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-3">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                    Live Bill Print Header Preview
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-900 border border-blue-200">
                    {form.invoiceTemplate || 'A4'}
                  </span>
                </div>
                <div className="border-2 border-slate-800 p-3 rounded-lg bg-white text-[11px] flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {form.logo ? (
                      <img
                        src={form.logo}
                        alt="Logo preview"
                        className="w-12 h-12 object-contain shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-lg bg-blue-900 text-white font-bold flex items-center justify-center shrink-0">
                        {displayBizName.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="font-black text-blue-900 text-sm uppercase truncate">
                        {displayBizName}
                      </div>
                      <div className="text-[10px] text-slate-600 truncate">
                        {[form.address?.street, form.address?.city, form.address?.state, form.address?.pinCode]
                          .filter(Boolean)
                          .join(', ') || 'Add address in Registered Address'}
                      </div>
                      <div className="text-[10px] font-semibold text-slate-700">
                        Ph: {form.phone || form.mobile || '—'}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-black text-slate-800 text-xs border-b border-slate-800 pb-0.5">
                      TAX INVOICE
                    </div>
                    {form.gstin && (
                      <div className="text-[9.5px] font-bold text-slate-700 mt-1">
                        GSTIN: {form.gstin}
                      </div>
                    )}
                    {form.pan && (
                      <div className="text-[9.5px] font-bold text-slate-700">PAN: {form.pan}</div>
                    )}
                  </div>
                </div>
              </section>

              {/* Card 6: Custom WhatsApp Messages */}
              <section className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                      <MessageCircle className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-bold text-slate-900 text-sm">Custom WhatsApp Messages</h3>
                      <p className="text-[11px] text-slate-500">
                        Sent automatically when sharing Invoices, Quotations, Estimates, Ledgers &amp; Returns
                      </p>
                    </div>
                  </div>
                  <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() =>
                        setForm({
                          ...form,
                          whatsappMessages: { ...(form.whatsappMessages || {}), mode: 'append' },
                        })
                      }
                      className={`px-2.5 py-1 rounded-md transition ${
                        (form.whatsappMessages?.mode || 'append') === 'append'
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Add With Bill Summary
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setForm({
                          ...form,
                          whatsappMessages: { ...(form.whatsappMessages || {}), mode: 'replace' },
                        })
                      }
                      className={`px-2.5 py-1 rounded-md transition ${
                        form.whatsappMessages?.mode === 'replace'
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Replace Full Message
                    </button>
                  </div>
                </div>

                {/* Clickable Placeholder Chips */}
                <div className="flex flex-wrap items-center gap-1.5 bg-slate-50 border border-slate-200/80 rounded-xl p-2.5">
                  <span className="text-[10px] font-bold uppercase text-slate-500 mr-1">
                    Click to copy tag:
                  </span>
                  {WHATSAPP_PLACEHOLDERS.map((tag) => (
                    <button
                      key={tag.key}
                      type="button"
                      title={tag.label}
                      onClick={() => {
                        if (typeof navigator !== 'undefined' && navigator.clipboard) {
                          navigator.clipboard.writeText(tag.key);
                          toast.success(`Copied ${tag.key} (${tag.label})`);
                        }
                      }}
                      className="px-2 py-0.5 rounded-md bg-white border border-slate-200 hover:border-emerald-400 hover:text-emerald-700 text-[10.5px] font-mono font-semibold text-slate-700 transition cursor-pointer"
                    >
                      {tag.key}
                    </button>
                  ))}
                </div>

                <div>
                  <label className={LABEL_CLS}>
                    Common Message for All Customers (Invoice, Quotation, Estimate, Ledger, Returns)
                  </label>
                  <textarea
                    rows={2}
                    value={form.whatsappMessages?.commonMessage || ''}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        whatsappMessages: {
                          ...(form.whatsappMessages || {}),
                          commonMessage: e.target.value,
                        },
                      })
                    }
                    className={`${INPUT_CLS} text-xs leading-relaxed`}
                    placeholder="e.g. Thank you for choosing {businessName}! For support call {phone}. Kindly pay via UPI: {upiId}"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={LABEL_CLS}>Sales Invoice Message (Optional)</label>
                    <textarea
                      rows={2}
                      value={form.whatsappMessages?.invoice || ''}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          whatsappMessages: {
                            ...(form.whatsappMessages || {}),
                            invoice: e.target.value,
                          },
                        })
                      }
                      className={`${INPUT_CLS} text-xs`}
                      placeholder="Custom note or full template for Invoices..."
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Quotation Message (Optional)</label>
                    <textarea
                      rows={2}
                      value={form.whatsappMessages?.quotation || ''}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          whatsappMessages: {
                            ...(form.whatsappMessages || {}),
                            quotation: e.target.value,
                          },
                        })
                      }
                      className={`${INPUT_CLS} text-xs`}
                      placeholder="e.g. Quote valid for 15 days. Confirm early for timely dispatch."
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Estimation Book Message (Optional)</label>
                    <textarea
                      rows={2}
                      value={form.whatsappMessages?.estimation || ''}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          whatsappMessages: {
                            ...(form.whatsappMessages || {}),
                            estimation: e.target.value,
                          },
                        })
                      }
                      className={`${INPUT_CLS} text-xs`}
                      placeholder="Custom note when sending Measurement Estimates..."
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Customer Ledger / Payment Message (Optional)</label>
                    <textarea
                      rows={2}
                      value={form.whatsappMessages?.ledger || ''}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          whatsappMessages: {
                            ...(form.whatsappMessages || {}),
                            ledger: e.target.value,
                          },
                        })
                      }
                      className={`${INPUT_CLS} text-xs`}
                      placeholder="e.g. Kindly review your ledger balance ({balance}) & settle at the earliest."
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={LABEL_CLS}>Credit Note / Sales Return Message (Optional)</label>
                    <textarea
                      rows={2}
                      value={form.whatsappMessages?.salesReturn || ''}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          whatsappMessages: {
                            ...(form.whatsappMessages || {}),
                            salesReturn: e.target.value,
                          },
                        })
                      }
                      className={`${INPUT_CLS} text-xs`}
                      placeholder="Custom note when sending Credit Notes / Sales Returns..."
                    />
                  </div>
                </div>
              </section>

              {/* Card 7: Direct Email (SMTP) & Custom Email Messages */}
              <section id="email-settings" className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                      <Mail className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-bold text-slate-900 text-sm">Direct Email (SMTP) &amp; Custom Email Messages</h3>
                      <p className="text-[11px] text-slate-500">
                        Send Invoices, Quotations, Estimates &amp; Ledgers with PDF directly from BizERP without opening Gmail
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        emailSettings: {
                          ...(form.emailSettings || {}),
                          enabled: !form.emailSettings?.enabled,
                        },
                      })
                    }
                    className={`px-3 py-1 rounded-full text-xs font-bold border transition ${
                      form.emailSettings?.enabled
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                        : 'bg-slate-100 border-slate-200 text-slate-600'
                    }`}
                  >
                    {form.emailSettings?.enabled ? 'Direct Email: ON' : 'Direct Email: OFF'}
                  </button>
                </div>

                {/* SMTP Provider Quick Presets */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase text-slate-500 mr-1">Provider Preset:</span>
                  {[
                    { key: 'gmail', label: 'Gmail (App Password)', host: 'smtp.gmail.com', port: 465, secure: true },
                    { key: 'outlook', label: 'Outlook / Microsoft 365', host: 'smtp.office365.com', port: 587, secure: false },
                    { key: 'zoho', label: 'Zoho Mail', host: 'smtp.zoho.in', port: 465, secure: true },
                    { key: 'custom', label: 'Custom SMTP', host: form.emailSettings?.host || '', port: Number(form.emailSettings?.port || 587), secure: Boolean(form.emailSettings?.secure) },
                  ].map((p) => {
                    const active = (form.emailSettings?.provider || 'gmail') === p.key;
                    return (
                      <button
                        key={p.key}
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            emailSettings: {
                              ...(form.emailSettings || {}),
                              enabled: true,
                              provider: p.key,
                              host: p.host,
                              port: p.port,
                              secure: p.secure,
                            },
                          })
                        }
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition ${
                          active
                            ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>

                {(form.emailSettings?.provider || 'gmail') === 'gmail' && (
                  <p className="text-[11px] bg-blue-50 border border-blue-200 text-blue-800 rounded-xl px-3 py-2">
                    For Gmail: turn on <b>2-Step Verification</b> in your Google Account → generate a 16-character <b>App Password</b> → paste it below (your password is encrypted safely).
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className={LABEL_CLS}>SMTP Host</label>
                    <input
                      value={form.emailSettings?.host || ''}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          emailSettings: { ...(form.emailSettings || {}), host: e.target.value },
                        })
                      }
                      className={`${INPUT_CLS} font-mono text-xs`}
                      placeholder="smtp.gmail.com"
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Port &amp; SSL</label>
                    <div className="flex gap-1.5 items-center">
                      <input
                        type="number"
                        value={form.emailSettings?.port ?? 465}
                        onChange={(e) => {
                          const p = Number(e.target.value) || 465;
                          setForm({
                            ...form,
                            emailSettings: { ...(form.emailSettings || {}), port: p, secure: p === 465 },
                          });
                        }}
                        className={`${INPUT_CLS} font-mono text-xs`}
                      />
                      <label className="text-[11px] font-bold text-slate-600 flex items-center gap-1 shrink-0 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.emailSettings?.secure !== undefined ? Boolean(form.emailSettings.secure) : true}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              emailSettings: { ...(form.emailSettings || {}), secure: e.target.checked },
                            })
                          }
                          className="accent-indigo-600"
                        />
                        SSL
                      </label>
                    </div>
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Sender Email Address</label>
                    <input
                      type="email"
                      value={form.emailSettings?.user || ''}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          emailSettings: { ...(form.emailSettings || {}), user: e.target.value },
                        })
                      }
                      className={`${INPUT_CLS} text-xs`}
                      placeholder="yourbusiness@gmail.com"
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>
                      App Password / SMTP Password{' '}
                      {form.emailSettings?.hasPassword && (
                        <span className="text-emerald-600 font-bold">(Saved)</span>
                      )}
                    </label>
                    <input
                      type="password"
                      value={smtpPassword}
                      onChange={(e) => setSmtpPassword(e.target.value)}
                      className={`${INPUT_CLS} font-mono text-xs`}
                      placeholder={
                        form.emailSettings?.hasPassword
                          ? '•••• •••• •••• •••• (leave blank to keep)'
                          : '16-char Gmail App Password'
                      }
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Sender Display Name</label>
                    <input
                      value={form.emailSettings?.fromName || ''}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          emailSettings: { ...(form.emailSettings || {}), fromName: e.target.value },
                        })
                      }
                      className={`${INPUT_CLS} text-xs`}
                      placeholder={displayBizName}
                    />
                  </div>
                </div>

                {/* Inline Test Connection Bar */}
                <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                  <input
                    type="email"
                    value={testEmailTo}
                    onChange={(e) => setTestEmailTo(e.target.value)}
                    placeholder={`Test recipient (default: ${form.emailSettings?.user || form.email || 'your email'})`}
                    className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-indigo-500"
                  />
                  <button
                    type="button"
                    disabled={testingEmail}
                    onClick={handleTestEmail}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50 shrink-0"
                  >
                    {testingEmail ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    Send Test Email
                  </button>
                </div>

                {/* Custom Email Subject & Message Templates */}
                <div className="pt-2 border-t border-slate-100 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">
                      Custom Email Subject &amp; Messages (All Customers)
                    </span>
                    <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-bold">
                      <button
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            emailMessages: { ...(form.emailMessages || {}), mode: 'append' },
                          })
                        }
                        className={`px-2.5 py-1 rounded-md transition ${
                          (form.emailMessages?.mode || 'append') === 'append'
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Add With Bill Summary
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            emailMessages: { ...(form.emailMessages || {}), mode: 'replace' },
                          })
                        }
                        className={`px-2.5 py-1 rounded-md transition ${
                          form.emailMessages?.mode === 'replace'
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Replace Full Email
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className={LABEL_CLS}>Custom Email Subject (Optional — supports tags like {'{docNo}'})</label>
                    <input
                      value={form.emailMessages?.commonSubject || ''}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          emailMessages: { ...(form.emailMessages || {}), commonSubject: e.target.value },
                        })
                      }
                      className={`${INPUT_CLS} text-xs`}
                      placeholder="e.g. {docType} {docNo} from {businessName} — {amount}"
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLS}>
                      Common Email Message for All Customers (Invoice, Quotation, Estimate, Ledger, Returns)
                    </label>
                    <textarea
                      rows={2}
                      value={form.emailMessages?.commonMessage || ''}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          emailMessages: { ...(form.emailMessages || {}), commonMessage: e.target.value },
                        })
                      }
                      className={`${INPUT_CLS} text-xs`}
                      placeholder="e.g. Please find attached your PDF copy from {businessName}. For any query call {phone}."
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={LABEL_CLS}>Invoice Email Message (Optional)</label>
                      <textarea
                        rows={2}
                        value={form.emailMessages?.invoice || ''}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            emailMessages: { ...(form.emailMessages || {}), invoice: e.target.value },
                          })
                        }
                        className={`${INPUT_CLS} text-xs`}
                        placeholder="Custom message for Invoice emails..."
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Quotation Email Message (Optional)</label>
                      <textarea
                        rows={2}
                        value={form.emailMessages?.quotation || ''}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            emailMessages: { ...(form.emailMessages || {}), quotation: e.target.value },
                          })
                        }
                        className={`${INPUT_CLS} text-xs`}
                        placeholder="Custom message for Quotation emails..."
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Estimation Email Message (Optional)</label>
                      <textarea
                        rows={2}
                        value={form.emailMessages?.estimation || ''}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            emailMessages: { ...(form.emailMessages || {}), estimation: e.target.value },
                          })
                        }
                        className={`${INPUT_CLS} text-xs`}
                        placeholder="Custom message for Estimation emails..."
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Customer Ledger Email Message (Optional)</label>
                      <textarea
                        rows={2}
                        value={form.emailMessages?.ledger || ''}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            emailMessages: { ...(form.emailMessages || {}), ledger: e.target.value },
                          })
                        }
                        className={`${INPUT_CLS} text-xs`}
                        placeholder="Custom message for Ledger Statement emails..."
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className={LABEL_CLS}>Credit Note / Sales Return Email Message (Optional)</label>
                      <textarea
                        rows={2}
                        value={form.emailMessages?.salesReturn || ''}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            emailMessages: { ...(form.emailMessages || {}), salesReturn: e.target.value },
                          })
                        }
                        className={`${INPUT_CLS} text-xs`}
                        placeholder="Custom message for Credit Note emails..."
                      />
                    </div>
                  </div>
                </div>
              </section>
            </div>
          </div>
        ) : activeTab === 'preferences' ? (
          /* ─── TAB 2: PREFERENCES ──────────────────────────────────────── */
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
            {/* Default Document Tax Types */}
            <section className="bg-white rounded-2xl p-5 border border-slate-200 space-y-4 shadow-sm">
              <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
                <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <SlidersHorizontal className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Default Tax &amp; Region Preferences</h3>
                  <p className="text-[11px] text-slate-500">
                    Choose GST vs Non-GST defaults, Place of Supply &amp; FY Start Month
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={LABEL_CLS}>Default Sales Invoice Type</label>
                  <select
                    value={form.defaultInvoiceTaxType || 'ASK'}
                    onChange={(e) =>
                      setForm({ ...form, defaultInvoiceTaxType: e.target.value })
                    }
                    className={INPUT_CLS}
                  >
                    <option value="ASK">Ask Every Time</option>
                    <option value="GST">GST Invoice (Default)</option>
                    <option value="NON-GST">Non-GST Invoice (Bill of Supply)</option>
                  </select>
                </div>

                <div>
                  <label className={LABEL_CLS}>Default Quotation Type</label>
                  <select
                    value={form.defaultQuotationTaxType || 'GST'}
                    onChange={(e) =>
                      setForm({ ...form, defaultQuotationTaxType: e.target.value })
                    }
                    className={INPUT_CLS}
                  >
                    <option value="GST">GST Quotation (Default)</option>
                    <option value="NON-GST">Non-GST Quotation</option>
                    <option value="ASK">Ask Every Time</option>
                  </select>
                </div>

                <div>
                  <label className={LABEL_CLS}>Default Purchase Bill Type</label>
                  <select
                    value={form.defaultPurchaseTaxType || 'GST'}
                    onChange={(e) =>
                      setForm({ ...form, defaultPurchaseTaxType: e.target.value })
                    }
                    className={INPUT_CLS}
                  >
                    <option value="GST">GST Purchase Bill (Default)</option>
                    <option value="Non-GST">Non-GST Purchase Bill</option>
                    <option value="ASK">Ask Every Time</option>
                  </select>
                </div>

                <div>
                  <label className={LABEL_CLS}>Default Place of Supply (State)</label>
                  <select
                    value={form.defaultPlaceOfSupply || 'Gujarat'}
                    onChange={(e) =>
                      setForm({ ...form, defaultPlaceOfSupply: e.target.value })
                    }
                    className={INPUT_CLS}
                  >
                    {INDIAN_STATES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className={LABEL_CLS}>Financial Year Start Month</label>
                  <select
                    value={Number(form.financialYearStart || 4)}
                    onChange={(e) =>
                      setForm({ ...form, financialYearStart: Number(e.target.value) })
                    }
                    className={INPUT_CLS}
                  >
                    {MONTHS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </section>

            {/* Print & Display Preferences */}
            <section className="bg-white rounded-2xl p-5 border border-slate-200 space-y-4 shadow-sm">
              <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
                <div className="w-8 h-8 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center">
                  <Printer className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">
                    Print &amp; Description Preferences
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Control print paper format, item descriptions &amp; default terms
                  </p>
                </div>
              </div>

              <div className="space-y-3.5">
                <div>
                  <label className={LABEL_CLS}>Default Invoice Print Template</label>
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      { id: 'A4', title: 'A4 Standard Format', sub: 'Full GST / Non-GST Sheet' },
                      { id: 'POS', title: 'Thermal Receipt (POS)', sub: '80mm Roll Receipt' },
                    ].map((tpl) => {
                      const selected = (form.invoiceTemplate || 'A4') === tpl.id;
                      return (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => setForm({ ...form, invoiceTemplate: tpl.id })}
                          className={`p-3 rounded-xl border text-left transition ${
                            selected
                              ? 'border-primary bg-primary/5 ring-2 ring-primary/15'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="text-xs font-bold text-slate-900">{tpl.title}</div>
                          <div className="text-[10.5px] text-slate-500 mt-0.5">{tpl.sub}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className={LABEL_CLS}>Bill Print Colour Theme</label>
                  <p className="text-[11px] text-slate-500 mb-2">
                    Applies to printed &amp; PDF Sales Invoices, Quotations, Purchase Bills, Purchase Orders &amp; Estimate Sheets.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {PRINT_BILL_THEMES.map((pt) => {
                      const activeTheme = (form.printColorTheme || 'classic-navy') === pt.key;
                      return (
                        <button
                          key={pt.key}
                          type="button"
                          onClick={() => {
                            setForm({ ...form, printColorTheme: pt.key });
                            try {
                              localStorage.setItem(PRINT_COLOR_STORAGE_KEY, pt.key);
                            } catch {}
                          }}
                          className={`p-2.5 rounded-xl border text-left transition flex flex-col gap-2 ${
                            activeTheme
                              ? 'border-primary bg-primary/5 ring-2 ring-primary/15'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="w-full h-9 rounded-lg border overflow-hidden flex flex-col" style={{ borderColor: pt.border }}>
                            <div className="h-3 px-1.5 flex items-center justify-between" style={{ backgroundColor: pt.softBg, borderBottom: `1px solid ${pt.border}` }}>
                              <span className="w-8 h-1.5 rounded-sm" style={{ backgroundColor: pt.heading }} />
                              <span className="w-4 h-1 rounded-sm" style={{ backgroundColor: pt.swatch }} />
                            </div>
                            <div className="flex-1 bg-white px-1.5 py-1 flex items-center justify-between">
                              <span className="w-10 h-1 rounded-sm bg-slate-200" />
                              <span className="w-6 h-2 rounded-sm" style={{ backgroundColor: pt.totalBg, border: `1px solid ${pt.border}` }} />
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="min-w-0">
                              <div className="text-[11px] font-bold text-slate-900 truncate">{pt.label}</div>
                              <div className="text-[10px] text-slate-500 truncate">{pt.desc}</div>
                            </div>
                            <span className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/15" style={{ backgroundColor: pt.swatch }} />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer transition">
                  <div>
                    <span className="text-xs sm:text-sm font-semibold text-slate-800 block">
                      Print Description in Invoices (Default)
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Pre-check &quot;Print Description&quot; on new invoices; toggleable per invoice
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        defaultPrintInvoiceDescription: !form.defaultPrintInvoiceDescription,
                      })
                    }
                    className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
                      form.defaultPrintInvoiceDescription ? 'bg-primary' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                        form.defaultPrintInvoiceDescription ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </label>

                <div>
                  <label className={LABEL_CLS}>Bill Print Colour Theme</label>
                  <p className="text-[11px] text-slate-500 mb-2">
                    Applies to printed &amp; PDF Sales Invoices, Quotations, Purchase Bills, Purchase Orders &amp; Estimate Sheets.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {PRINT_BILL_THEMES.map((pt) => {
                      const activeTheme = (form.printColorTheme || 'classic-navy') === pt.key;
                      return (
                        <button
                          key={pt.key}
                          type="button"
                          onClick={() => {
                            setForm({ ...form, printColorTheme: pt.key });
                            try {
                              localStorage.setItem(PRINT_COLOR_STORAGE_KEY, pt.key);
                            } catch {}
                          }}
                          className={`p-2.5 rounded-xl border text-left transition flex flex-col gap-2 ${
                            activeTheme
                              ? 'border-primary bg-primary/5 ring-2 ring-primary/15'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="w-full h-9 rounded-lg border overflow-hidden flex flex-col" style={{ borderColor: pt.border }}>
                            <div className="h-3 px-1.5 flex items-center justify-between" style={{ backgroundColor: pt.softBg, borderBottom: `1px solid ${pt.border}` }}>
                              <span className="w-8 h-1.5 rounded-sm" style={{ backgroundColor: pt.heading }} />
                              <span className="w-4 h-1 rounded-sm" style={{ backgroundColor: pt.swatch }} />
                            </div>
                            <div className="flex-1 bg-white px-1.5 py-1 flex items-center justify-between">
                              <span className="w-10 h-1 rounded-sm bg-slate-200" />
                              <span className="w-6 h-2 rounded-sm" style={{ backgroundColor: pt.totalBg, border: `1px solid ${pt.border}` }} />
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="min-w-0">
                              <div className="text-[11px] font-bold text-slate-900 truncate">{pt.label}</div>
                              <div className="text-[10px] text-slate-500 truncate">{pt.desc}</div>
                            </div>
                            <span className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/15" style={{ backgroundColor: pt.swatch }} />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer transition">
                  <div>
                    <span className="text-xs sm:text-sm font-semibold text-slate-800 block">
                      Print Description in Quotations (Default)
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Pre-check &quot;Print Description&quot; on new quotations; toggleable per quote
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        defaultPrintQuotationDescription: !form.defaultPrintQuotationDescription,
                      })
                    }
                    className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
                      form.defaultPrintQuotationDescription ? 'bg-primary' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                        form.defaultPrintQuotationDescription ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </label>

                <div>
                  <label className={LABEL_CLS}>Default Terms &amp; Conditions</label>
                  <textarea
                    value={form.termsAndConditions || ''}
                    onChange={(e) => setForm({ ...form, termsAndConditions: e.target.value })}
                    placeholder="Enter default terms printed on invoices and quotations..."
                    className="w-full h-24 resize-none px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-900 focus:outline-none focus:border-[var(--primary)] text-sm transition"
                  />
                </div>

                <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-100 text-xs text-indigo-900">
                  <p className="font-semibold">Item Print Name Rule</p>
                  <p className="text-[11px] text-indigo-800/80 mt-0.5 leading-relaxed">
                    When printing an Invoice or Quotation, if a Product has a <strong>Print Name</strong> saved, the Print Name is printed automatically; otherwise the Product Name is shown.
                  </p>
                </div>
              </div>
            </section>

            {/* Inventory & Workflow Toggles */}
            <section className="bg-white rounded-2xl p-5 border border-slate-200 space-y-4 shadow-sm">
              <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
                <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <Package className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Inventory &amp; Workflow Controls</h3>
                  <p className="text-[11px] text-slate-500">
                    Batch consumption sequence, dual-qty &amp; manufacturing module flags
                  </p>
                </div>
              </div>

              <div className="space-y-3.5">
                <div>
                  <label className={LABEL_CLS}>Batch Delivery Algorithm</label>
                  <select
                    value={form.inventorySequencing || 'FIFO'}
                    onChange={(e) => setForm({ ...form, inventorySequencing: e.target.value })}
                    className={INPUT_CLS}
                  >
                    <option value="FIFO">FIFO (First In, First Out)</option>
                    <option value="FEFO">FEFO (First Expiring, First Out)</option>
                    <option value="LIFO">LIFO (Last In, First Out)</option>
                  </select>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Determines default batch sequence when auto-assigning batches in invoices and production.
                  </p>
                </div>

                <div>
                  <label className={LABEL_CLS}>Bill Print Colour Theme</label>
                  <p className="text-[11px] text-slate-500 mb-2">
                    Applies to printed &amp; PDF Sales Invoices, Quotations, Purchase Bills, Purchase Orders &amp; Estimate Sheets.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {PRINT_BILL_THEMES.map((pt) => {
                      const activeTheme = (form.printColorTheme || 'classic-navy') === pt.key;
                      return (
                        <button
                          key={pt.key}
                          type="button"
                          onClick={() => {
                            setForm({ ...form, printColorTheme: pt.key });
                            try {
                              localStorage.setItem(PRINT_COLOR_STORAGE_KEY, pt.key);
                            } catch {}
                          }}
                          className={`p-2.5 rounded-xl border text-left transition flex flex-col gap-2 ${
                            activeTheme
                              ? 'border-primary bg-primary/5 ring-2 ring-primary/15'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="w-full h-9 rounded-lg border overflow-hidden flex flex-col" style={{ borderColor: pt.border }}>
                            <div className="h-3 px-1.5 flex items-center justify-between" style={{ backgroundColor: pt.softBg, borderBottom: `1px solid ${pt.border}` }}>
                              <span className="w-8 h-1.5 rounded-sm" style={{ backgroundColor: pt.heading }} />
                              <span className="w-4 h-1 rounded-sm" style={{ backgroundColor: pt.swatch }} />
                            </div>
                            <div className="flex-1 bg-white px-1.5 py-1 flex items-center justify-between">
                              <span className="w-10 h-1 rounded-sm bg-slate-200" />
                              <span className="w-6 h-2 rounded-sm" style={{ backgroundColor: pt.totalBg, border: `1px solid ${pt.border}` }} />
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="min-w-0">
                              <div className="text-[11px] font-bold text-slate-900 truncate">{pt.label}</div>
                              <div className="text-[10px] text-slate-500 truncate">{pt.desc}</div>
                            </div>
                            <span className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/15" style={{ backgroundColor: pt.swatch }} />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer transition">
                  <div>
                    <span className="text-xs sm:text-sm font-semibold text-slate-800 block">
                      Enable Actual &amp; Billed Qty
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Show separate Actual Qty and Billed Qty columns on invoices &amp; purchase bills
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, enableActualQty: !form.enableActualQty })}
                    className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
                      form.enableActualQty ? 'bg-primary' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                        form.enableActualQty ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </label>

                <div>
                  <label className={LABEL_CLS}>Bill Print Colour Theme</label>
                  <p className="text-[11px] text-slate-500 mb-2">
                    Applies to printed &amp; PDF Sales Invoices, Quotations, Purchase Bills, Purchase Orders &amp; Estimate Sheets.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {PRINT_BILL_THEMES.map((pt) => {
                      const activeTheme = (form.printColorTheme || 'classic-navy') === pt.key;
                      return (
                        <button
                          key={pt.key}
                          type="button"
                          onClick={() => {
                            setForm({ ...form, printColorTheme: pt.key });
                            try {
                              localStorage.setItem(PRINT_COLOR_STORAGE_KEY, pt.key);
                            } catch {}
                          }}
                          className={`p-2.5 rounded-xl border text-left transition flex flex-col gap-2 ${
                            activeTheme
                              ? 'border-primary bg-primary/5 ring-2 ring-primary/15'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="w-full h-9 rounded-lg border overflow-hidden flex flex-col" style={{ borderColor: pt.border }}>
                            <div className="h-3 px-1.5 flex items-center justify-between" style={{ backgroundColor: pt.softBg, borderBottom: `1px solid ${pt.border}` }}>
                              <span className="w-8 h-1.5 rounded-sm" style={{ backgroundColor: pt.heading }} />
                              <span className="w-4 h-1 rounded-sm" style={{ backgroundColor: pt.swatch }} />
                            </div>
                            <div className="flex-1 bg-white px-1.5 py-1 flex items-center justify-between">
                              <span className="w-10 h-1 rounded-sm bg-slate-200" />
                              <span className="w-6 h-2 rounded-sm" style={{ backgroundColor: pt.totalBg, border: `1px solid ${pt.border}` }} />
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="min-w-0">
                              <div className="text-[11px] font-bold text-slate-900 truncate">{pt.label}</div>
                              <div className="text-[10px] text-slate-500 truncate">{pt.desc}</div>
                            </div>
                            <span className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/15" style={{ backgroundColor: pt.swatch }} />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer transition">
                  <div>
                    <span className="text-xs sm:text-sm font-semibold text-slate-800 block">
                      Enable Manufacturing Module
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Enable BOM, Batch Manufacturing &amp; Production Orders
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setForm({ ...form, enableManufacturing: !form.enableManufacturing })
                    }
                    className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
                      form.enableManufacturing ? 'bg-primary' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                        form.enableManufacturing ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </label>

                {isAdmin && (
                  <label className="flex items-center justify-between p-3 rounded-xl border border-rose-200 bg-rose-50/40 hover:bg-rose-50 cursor-pointer transition">
                    <div>
                      <span className="text-xs sm:text-sm font-semibold text-slate-800 block">
                        Allow Negative Stock <span className="ml-1 text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-rose-100 text-rose-700">Admin Only</span>
                      </span>
                      <span className="text-[11px] text-slate-500">
                        OFF by default. When disabled, Stock Out, Sales &amp; Cutting strictly block exceeding available batch stock.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setForm({ ...form, allowNegativeStock: !form.allowNegativeStock })
                      }
                      className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
                        form.allowNegativeStock ? 'bg-rose-600' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                          form.allowNegativeStock ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </label>
                )}
              </div>
            </section>

            {/* NEW: Measurement Units & Expense Categories Manager */}
            <section className="bg-white rounded-2xl p-5 border border-slate-200 space-y-4 shadow-sm">
              <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
                <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
                  <Receipt className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Units &amp; Expense Categories</h3>
                  <p className="text-[11px] text-slate-500">
                    Manage dropdown options used across Items Master and Expenses (click Save Changes to persist)
                  </p>
                </div>
              </div>

              {/* Custom Measurement Units */}
              <div>
                <label className={LABEL_CLS}>Measurement Units ({(form.units || []).length})</label>
                <div className="flex flex-wrap gap-1.5 mb-2.5">
                  {(form.units || []).map((u: string) => (
                    <span
                      key={u}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700"
                    >
                      {u}
                      <button
                        type="button"
                        onClick={() => removeUnit(u)}
                        className="text-slate-400 hover:text-rose-600"
                        title={`Remove ${u}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    value={newUnit}
                    onChange={(e) => setNewUnit(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addUnit())}
                    placeholder="Add unit (e.g. Mtr, Roll, Panna)"
                    className={INPUT_CLS}
                  />
                  <button
                    type="button"
                    onClick={addUnit}
                    className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition shrink-0 inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add
                  </button>
                </div>
              </div>

              {/* Custom Expense Categories */}
              <div className="pt-2 border-t border-slate-100">
                <label className={LABEL_CLS}>
                  Expense Categories ({(form.expenseCategories || []).length})
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2.5">
                  {(form.expenseCategories || []).map((c: string) => (
                    <span
                      key={c}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-50/70 border border-indigo-200 text-xs font-semibold text-indigo-800"
                    >
                      {c}
                      <button
                        type="button"
                        onClick={() => removeExpenseCategory(c)}
                        className="text-indigo-400 hover:text-rose-600"
                        title={`Remove ${c}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    value={newExpenseCat}
                    onChange={(e) => setNewExpenseCat(e.target.value)}
                    onKeyDown={(e) =>
                      e.key === 'Enter' && (e.preventDefault(), addExpenseCategory())
                    }
                    placeholder="Add expense category (e.g. Stitching, Transport)"
                    className={INPUT_CLS}
                  />
                  <button
                    type="button"
                    onClick={addExpenseCategory}
                    className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition shrink-0 inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add
                  </button>
                </div>
              </div>
            </section>
          </div>
        ) : activeTab === 'sequences' ? (
          /* ─── TAB 3: DOCUMENT SEQUENCES ───────────────────────────────── */
          <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm">
            <DocumentSequencesTab initialSequences={form.documentSequences} />
          </div>
        ) : (
          /* ─── TAB 4: APPLICATION SETTINGS ─────────────────────────────── */
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
            {/* Theme Picker */}
            <section className="bg-white rounded-2xl p-5 border border-slate-200 space-y-4 shadow-sm lg:col-span-2">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                <Palette className="w-5 h-5" style={{ color: 'var(--primary)' }} />
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Theme &amp; Appearance</h3>
                  <p className="text-[11px] text-slate-500">
                    Click any theme to apply it instantly across the entire application. Saved automatically.
                  </p>
                </div>
                <span
                  className="ml-auto text-[10px] px-2.5 py-0.5 rounded-full font-bold text-white"
                  style={{ background: 'var(--primary)' }}
                >
                  LIVE
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {THEME_CONFIG.map((theme) => (
                  <button
                    key={theme.key}
                    type="button"
                    onClick={() => {
                      applyTheme(theme.key as Theme);
                      setCurrentTheme(theme.key as Theme);
                      toast.success(`${theme.label} theme applied!`);
                    }}
                    className="relative rounded-xl overflow-hidden border-2 transition-all hover:scale-[1.01] hover:shadow-lg text-left group"
                    style={{
                      borderColor: currentTheme === theme.key ? theme.active : '#e2e8f0',
                      boxShadow:
                        currentTheme === theme.key ? `0 0 0 3px ${theme.active}26` : undefined,
                    }}
                  >
                    <div className="flex h-20">
                      <div className="w-12 flex flex-col p-1.5 gap-1" style={{ background: theme.sidebar }}>
                        <div className="w-full h-3 rounded" style={{ background: theme.active, opacity: 0.9 }} />
                        {[1, 2, 3].map((i) => (
                          <div
                            key={i}
                            className="w-full h-2 rounded"
                            style={{ background: 'rgba(255,255,255,0.15)' }}
                          />
                        ))}
                      </div>
                      <div className="flex-1 p-2.5" style={{ background: theme.bg }}>
                        <div className="w-full h-2 rounded mb-1.5" style={{ background: theme.active, opacity: 0.8 }} />
                        <div className="w-3/4 h-1.5 rounded mb-1 bg-slate-200" />
                        <div className="w-1/2 h-1.5 rounded bg-slate-200" />
                        <div className="flex gap-1.5 mt-2">
                          <div
                            className="h-5 flex-1 rounded"
                            style={{
                              background: theme.active + '20',
                              border: `1px solid ${theme.active}40`,
                            }}
                          >
                            <div className="h-1.5 w-3/4 rounded m-1" style={{ background: theme.active }} />
                          </div>
                          <div className="h-5 flex-1 rounded bg-slate-100 border border-slate-200" />
                        </div>
                      </div>
                    </div>
                    <div className="px-3.5 py-2.5 border-t border-slate-100 flex items-center justify-between gap-2 bg-white">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="text-xs font-bold text-slate-800 truncate">{theme.label}</p>
                          {'badge' in theme && theme.badge && (
                            <span className="text-[9px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 shrink-0">
                              {theme.badge}
                            </span>
                          )}
                        </div>
                        <p className="text-[10.5px] text-slate-400 truncate">{theme.desc}</p>
                      </div>
                      {currentTheme === theme.key && (
                        <div
                          className="w-5 h-5 rounded-full flex items-center justify-center text-white shrink-0"
                          style={{ background: theme.active }}
                        >
                          <Check style={{ width: '10px', height: '10px' }} />
                        </div>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </section>

            {/* Regional & Date Format */}
            <section className="bg-white rounded-2xl p-5 border border-slate-200 space-y-4 shadow-sm">
              <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
                <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center">
                  <CalendarDays className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Regional Settings</h3>
                  <p className="text-[11px] text-slate-500">Applied instantly to tables &amp; documents</p>
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label className={LABEL_CLS}>Date Format</label>
                  <select
                    value={currentDateFormat}
                    onChange={(e) => {
                      const fmt = e.target.value as DateFormat;
                      setCurrentDateFormat(fmt);
                      applyDateFormat(fmt);
                      toast.success('Date format updated');
                    }}
                    className={INPUT_CLS}
                  >
                    {DATE_FORMATS.map((fmt) => (
                      <option key={fmt} value={fmt}>
                        {fmt}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                  <span className="text-slate-500 font-medium">Today Preview:</span>
                  <span className="font-mono font-bold text-slate-900">
                    {(() => {
                      const d = new Date();
                      const dd = String(d.getDate()).padStart(2, '0');
                      const mm = String(d.getMonth() + 1).padStart(2, '0');
                      const yyyy = d.getFullYear();
                      if (currentDateFormat === 'MM/DD/YYYY') return `${mm}/${dd}/${yyyy}`;
                      if (currentDateFormat === 'YYYY-MM-DD') return `${yyyy}-${mm}-${dd}`;
                      return `${dd}/${mm}/${yyyy}`;
                    })()}
                  </span>
                </div>
              </div>

              {/* Financial Year Management Card */}
              <div className="pt-4 border-t border-slate-100 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CalendarDays className="w-4 h-4 text-purple-600" />
                    <h4 className="font-bold text-slate-900 text-sm">Financial Year Management</h4>
                  </div>
                  {form?.financialYearLabel && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                      Active: {form.financialYearLabel}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Close the current financial year and start a new one, carrying forward closing stock, party, and bank balances.
                </p>
                <button
                  type="button"
                  onClick={() => setShowFyModal(true)}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-purple-50 border border-purple-200 rounded-xl hover:bg-purple-100 transition text-sm font-bold text-purple-700"
                >
                  <CalendarDays className="w-4 h-4" />
                  Start New Financial Year Setup
                </button>
              </div>
            </section>

            {/* Data Management & Backup */}
            <section className="bg-white rounded-2xl p-5 border border-rose-100 space-y-4 shadow-sm">
              <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
                <div className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Data Management &amp; Backup</h3>
                  <p className="text-[11px] text-slate-500">AES-256 encrypted full database backups</p>
                </div>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">
                Manage your entire business database. Backups are{' '}
                <strong>AES-256 encrypted</strong> and saved as{' '}
                <code className="bg-slate-100 px-1 rounded">.erp</code> files — only this system can restore them.
              </p>

              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={handleExportData}
                  disabled={exporting || erasing || importing}
                  className="w-full flex items-center justify-between px-4 py-3 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition text-sm font-semibold text-slate-700 disabled:opacity-50"
                >
                  <span className="flex items-center gap-2">
                    {exporting ? (
                      <Loader2 className="w-4 h-4 text-blue-500 animate-spin" />
                    ) : (
                      <Download className="w-4 h-4 text-blue-500" />
                    )}
                    Download Full Backup ({form?.financialYearLabel || 'Current FY'})
                  </span>
                  <span className="text-[10px] text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                    .ERP Encrypted File
                  </span>
                </button>

                <label
                  className={`w-full flex items-center justify-between px-4 py-3 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition text-sm font-semibold text-slate-700 ${
                    importing || erasing || exporting
                      ? 'opacity-50 cursor-not-allowed'
                      : 'cursor-pointer'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    {importing ? (
                      <Loader2 className="w-4 h-4 text-emerald-500 animate-spin" />
                    ) : (
                      <Upload className="w-4 h-4 text-emerald-500" />
                    )}
                    Restore from Backup
                  </span>
                  <span className="text-[10px] text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                    Upload .erp
                  </span>
                  <input
                    type="file"
                    accept=".erp"
                    className="hidden"
                    disabled={importing || erasing || exporting}
                    onChange={handleImportData}
                  />
                </label>

                <div className="mt-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={handleEraseData}
                    disabled={erasing || importing || exporting}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-red-50 border border-red-200 rounded-xl hover:bg-red-100 transition text-sm font-bold text-red-600 disabled:opacity-50"
                  >
                    {erasing ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Trash2 className="w-4 h-4" />
                    )}
                    Erase All Business Data
                  </button>
                  <p className="text-[10px] text-red-500 text-center mt-1.5 flex items-center justify-center gap-1">
                    <AlertTriangle className="w-3 h-3" /> Danger Zone: This action cannot be undone.
                  </p>
                </div>
              </div>
            </section>
          </div>
        )}
      </main>

      {/* FY Transition Modal (Preserved) */}
      {showFyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-purple-50/50">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-purple-100 flex items-center justify-center">
                  <CalendarDays className="w-5 h-5 text-purple-600" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-lg">Financial Year Setup</h3>
                  <p className="text-xs text-slate-500">Configure your financial year</p>
                </div>
              </div>
              <button
                onClick={() => setShowFyModal(false)}
                className="text-slate-400 hover:text-slate-600 hover:bg-slate-100 p-2 rounded-full transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto">
              <div className="space-y-5">
                <div className="flex p-1 bg-slate-100 rounded-xl">
                  <button
                    onClick={() => setFyType('FUTURE')}
                    className={`flex-1 py-2 text-sm font-semibold rounded-lg transition ${
                      fyType === 'FUTURE'
                        ? 'bg-white text-purple-700 shadow-sm'
                        : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    New FY (Forward)
                  </button>
                  <button
                    onClick={() => setFyType('HISTORICAL')}
                    className={`flex-1 py-2 text-sm font-semibold rounded-lg transition ${
                      fyType === 'HISTORICAL'
                        ? 'bg-white text-purple-700 shadow-sm'
                        : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    Past FY (Historical)
                  </button>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                    Custom Year Label{' '}
                    {fyType === 'HISTORICAL' ? (
                      <span className="text-red-500">*</span>
                    ) : (
                      <span className="font-normal text-slate-400">(Optional)</span>
                    )}
                  </label>
                  <input
                    value={customYearLabel}
                    onChange={(e) => setCustomYearLabel(e.target.value)}
                    placeholder={
                      fyType === 'HISTORICAL'
                        ? 'e.g. FY 2022-23'
                        : `e.g. FY ${new Date().getFullYear()}-${(new Date().getFullYear() + 1)
                            .toString()
                            .slice(2)}`
                    }
                    className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-200 text-sm transition"
                  />
                  {fyType === 'HISTORICAL' && (
                    <p className="text-xs text-slate-500 mt-1.5">
                      You must specify the label for a historical year.
                    </p>
                  )}
                </div>

                {fyType === 'FUTURE' && (
                  <>
                    <div className="space-y-3 pt-2">
                      <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                        Carry Forward Options
                      </h4>
                      <div>
                  <label className={LABEL_CLS}>Bill Print Colour Theme</label>
                  <p className="text-[11px] text-slate-500 mb-2">
                    Applies to printed &amp; PDF Sales Invoices, Quotations, Purchase Bills, Purchase Orders &amp; Estimate Sheets.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {PRINT_BILL_THEMES.map((pt) => {
                      const activeTheme = (form.printColorTheme || 'classic-navy') === pt.key;
                      return (
                        <button
                          key={pt.key}
                          type="button"
                          onClick={() => {
                            setForm({ ...form, printColorTheme: pt.key });
                            try {
                              localStorage.setItem(PRINT_COLOR_STORAGE_KEY, pt.key);
                            } catch {}
                          }}
                          className={`p-2.5 rounded-xl border text-left transition flex flex-col gap-2 ${
                            activeTheme
                              ? 'border-primary bg-primary/5 ring-2 ring-primary/15'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="w-full h-9 rounded-lg border overflow-hidden flex flex-col" style={{ borderColor: pt.border }}>
                            <div className="h-3 px-1.5 flex items-center justify-between" style={{ backgroundColor: pt.softBg, borderBottom: `1px solid ${pt.border}` }}>
                              <span className="w-8 h-1.5 rounded-sm" style={{ backgroundColor: pt.heading }} />
                              <span className="w-4 h-1 rounded-sm" style={{ backgroundColor: pt.swatch }} />
                            </div>
                            <div className="flex-1 bg-white px-1.5 py-1 flex items-center justify-between">
                              <span className="w-10 h-1 rounded-sm bg-slate-200" />
                              <span className="w-6 h-2 rounded-sm" style={{ backgroundColor: pt.totalBg, border: `1px solid ${pt.border}` }} />
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="min-w-0">
                              <div className="text-[11px] font-bold text-slate-900 truncate">{pt.label}</div>
                              <div className="text-[10px] text-slate-500 truncate">{pt.desc}</div>
                            </div>
                            <span className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/15" style={{ backgroundColor: pt.swatch }} />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer transition">
                        <span className="text-sm font-semibold text-slate-700">Carry Forward Stock</span>
                        <input
                          type="checkbox"
                          checked={fyConfig.carryForwardStock}
                          onChange={(e) =>
                            setFyConfig((prev) => ({
                              ...prev,
                              carryForwardStock: e.target.checked,
                            }))
                          }
                          className="w-4 h-4 text-purple-600 rounded"
                        />
                      </label>
                      <div>
                  <label className={LABEL_CLS}>Bill Print Colour Theme</label>
                  <p className="text-[11px] text-slate-500 mb-2">
                    Applies to printed &amp; PDF Sales Invoices, Quotations, Purchase Bills, Purchase Orders &amp; Estimate Sheets.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {PRINT_BILL_THEMES.map((pt) => {
                      const activeTheme = (form.printColorTheme || 'classic-navy') === pt.key;
                      return (
                        <button
                          key={pt.key}
                          type="button"
                          onClick={() => {
                            setForm({ ...form, printColorTheme: pt.key });
                            try {
                              localStorage.setItem(PRINT_COLOR_STORAGE_KEY, pt.key);
                            } catch {}
                          }}
                          className={`p-2.5 rounded-xl border text-left transition flex flex-col gap-2 ${
                            activeTheme
                              ? 'border-primary bg-primary/5 ring-2 ring-primary/15'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="w-full h-9 rounded-lg border overflow-hidden flex flex-col" style={{ borderColor: pt.border }}>
                            <div className="h-3 px-1.5 flex items-center justify-between" style={{ backgroundColor: pt.softBg, borderBottom: `1px solid ${pt.border}` }}>
                              <span className="w-8 h-1.5 rounded-sm" style={{ backgroundColor: pt.heading }} />
                              <span className="w-4 h-1 rounded-sm" style={{ backgroundColor: pt.swatch }} />
                            </div>
                            <div className="flex-1 bg-white px-1.5 py-1 flex items-center justify-between">
                              <span className="w-10 h-1 rounded-sm bg-slate-200" />
                              <span className="w-6 h-2 rounded-sm" style={{ backgroundColor: pt.totalBg, border: `1px solid ${pt.border}` }} />
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="min-w-0">
                              <div className="text-[11px] font-bold text-slate-900 truncate">{pt.label}</div>
                              <div className="text-[10px] text-slate-500 truncate">{pt.desc}</div>
                            </div>
                            <span className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/15" style={{ backgroundColor: pt.swatch }} />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer transition">
                        <span className="text-sm font-semibold text-slate-700">
                          Carry Forward Customer Balances
                        </span>
                        <input
                          type="checkbox"
                          checked={fyConfig.carryForwardCustomerBalances}
                          onChange={(e) =>
                            setFyConfig((prev) => ({
                              ...prev,
                              carryForwardCustomerBalances: e.target.checked,
                            }))
                          }
                          className="w-4 h-4 text-purple-600 rounded"
                        />
                      </label>
                      <div>
                  <label className={LABEL_CLS}>Bill Print Colour Theme</label>
                  <p className="text-[11px] text-slate-500 mb-2">
                    Applies to printed &amp; PDF Sales Invoices, Quotations, Purchase Bills, Purchase Orders &amp; Estimate Sheets.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {PRINT_BILL_THEMES.map((pt) => {
                      const activeTheme = (form.printColorTheme || 'classic-navy') === pt.key;
                      return (
                        <button
                          key={pt.key}
                          type="button"
                          onClick={() => {
                            setForm({ ...form, printColorTheme: pt.key });
                            try {
                              localStorage.setItem(PRINT_COLOR_STORAGE_KEY, pt.key);
                            } catch {}
                          }}
                          className={`p-2.5 rounded-xl border text-left transition flex flex-col gap-2 ${
                            activeTheme
                              ? 'border-primary bg-primary/5 ring-2 ring-primary/15'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="w-full h-9 rounded-lg border overflow-hidden flex flex-col" style={{ borderColor: pt.border }}>
                            <div className="h-3 px-1.5 flex items-center justify-between" style={{ backgroundColor: pt.softBg, borderBottom: `1px solid ${pt.border}` }}>
                              <span className="w-8 h-1.5 rounded-sm" style={{ backgroundColor: pt.heading }} />
                              <span className="w-4 h-1 rounded-sm" style={{ backgroundColor: pt.swatch }} />
                            </div>
                            <div className="flex-1 bg-white px-1.5 py-1 flex items-center justify-between">
                              <span className="w-10 h-1 rounded-sm bg-slate-200" />
                              <span className="w-6 h-2 rounded-sm" style={{ backgroundColor: pt.totalBg, border: `1px solid ${pt.border}` }} />
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="min-w-0">
                              <div className="text-[11px] font-bold text-slate-900 truncate">{pt.label}</div>
                              <div className="text-[10px] text-slate-500 truncate">{pt.desc}</div>
                            </div>
                            <span className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/15" style={{ backgroundColor: pt.swatch }} />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer transition">
                        <span className="text-sm font-semibold text-slate-700">
                          Carry Forward Supplier Balances
                        </span>
                        <input
                          type="checkbox"
                          checked={fyConfig.carryForwardSupplierBalances}
                          onChange={(e) =>
                            setFyConfig((prev) => ({
                              ...prev,
                              carryForwardSupplierBalances: e.target.checked,
                            }))
                          }
                          className="w-4 h-4 text-purple-600 rounded"
                        />
                      </label>
                      <div>
                  <label className={LABEL_CLS}>Bill Print Colour Theme</label>
                  <p className="text-[11px] text-slate-500 mb-2">
                    Applies to printed &amp; PDF Sales Invoices, Quotations, Purchase Bills, Purchase Orders &amp; Estimate Sheets.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {PRINT_BILL_THEMES.map((pt) => {
                      const activeTheme = (form.printColorTheme || 'classic-navy') === pt.key;
                      return (
                        <button
                          key={pt.key}
                          type="button"
                          onClick={() => {
                            setForm({ ...form, printColorTheme: pt.key });
                            try {
                              localStorage.setItem(PRINT_COLOR_STORAGE_KEY, pt.key);
                            } catch {}
                          }}
                          className={`p-2.5 rounded-xl border text-left transition flex flex-col gap-2 ${
                            activeTheme
                              ? 'border-primary bg-primary/5 ring-2 ring-primary/15'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="w-full h-9 rounded-lg border overflow-hidden flex flex-col" style={{ borderColor: pt.border }}>
                            <div className="h-3 px-1.5 flex items-center justify-between" style={{ backgroundColor: pt.softBg, borderBottom: `1px solid ${pt.border}` }}>
                              <span className="w-8 h-1.5 rounded-sm" style={{ backgroundColor: pt.heading }} />
                              <span className="w-4 h-1 rounded-sm" style={{ backgroundColor: pt.swatch }} />
                            </div>
                            <div className="flex-1 bg-white px-1.5 py-1 flex items-center justify-between">
                              <span className="w-10 h-1 rounded-sm bg-slate-200" />
                              <span className="w-6 h-2 rounded-sm" style={{ backgroundColor: pt.totalBg, border: `1px solid ${pt.border}` }} />
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="min-w-0">
                              <div className="text-[11px] font-bold text-slate-900 truncate">{pt.label}</div>
                              <div className="text-[10px] text-slate-500 truncate">{pt.desc}</div>
                            </div>
                            <span className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/15" style={{ backgroundColor: pt.swatch }} />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer transition">
                        <span className="text-sm font-semibold text-slate-700">
                          Carry Forward Cash &amp; Bank Balances
                        </span>
                        <input
                          type="checkbox"
                          checked={fyConfig.carryForwardBankBalances}
                          onChange={(e) =>
                            setFyConfig((prev) => ({
                              ...prev,
                              carryForwardBankBalances: e.target.checked,
                            }))
                          }
                          className="w-4 h-4 text-purple-600 rounded"
                        />
                      </label>
                    </div>

                    <div className="space-y-3 pt-2 border-t border-slate-100">
                      <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                        Security
                      </h4>
                      <label className="flex items-center justify-between p-3 rounded-xl border border-amber-200 bg-amber-50 cursor-pointer transition">
                        <div>
                          <span className="text-sm font-semibold text-amber-900 block">
                            Lock Previous Financial Year
                          </span>
                          <span className="text-xs text-amber-700">
                            Prevents edits to old transactions
                          </span>
                        </div>
                        <input
                          type="checkbox"
                          checked={fyConfig.lockPreviousFY}
                          onChange={(e) =>
                            setFyConfig((prev) => ({
                              ...prev,
                              lockPreviousFY: e.target.checked,
                            }))
                          }
                          className="w-4 h-4 text-amber-600 rounded focus:ring-amber-500"
                        />
                      </label>
                    </div>
                  </>
                )}

                {fyType === 'HISTORICAL' && (
                  <div className="space-y-3 pt-2">
                    <div className="p-3 mb-4 rounded-xl border border-blue-200 bg-blue-50 text-blue-800 text-sm">
                      When adding a past financial year, stock and balances are{' '}
                      <strong>not</strong> carried backward from your current data. You will start with zero balances for the past year.
                    </div>
                    <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                      Copy Master Data (Without Balances)
                    </h4>
                    <div>
                  <label className={LABEL_CLS}>Bill Print Colour Theme</label>
                  <p className="text-[11px] text-slate-500 mb-2">
                    Applies to printed &amp; PDF Sales Invoices, Quotations, Purchase Bills, Purchase Orders &amp; Estimate Sheets.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {PRINT_BILL_THEMES.map((pt) => {
                      const activeTheme = (form.printColorTheme || 'classic-navy') === pt.key;
                      return (
                        <button
                          key={pt.key}
                          type="button"
                          onClick={() => {
                            setForm({ ...form, printColorTheme: pt.key });
                            try {
                              localStorage.setItem(PRINT_COLOR_STORAGE_KEY, pt.key);
                            } catch {}
                          }}
                          className={`p-2.5 rounded-xl border text-left transition flex flex-col gap-2 ${
                            activeTheme
                              ? 'border-primary bg-primary/5 ring-2 ring-primary/15'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="w-full h-9 rounded-lg border overflow-hidden flex flex-col" style={{ borderColor: pt.border }}>
                            <div className="h-3 px-1.5 flex items-center justify-between" style={{ backgroundColor: pt.softBg, borderBottom: `1px solid ${pt.border}` }}>
                              <span className="w-8 h-1.5 rounded-sm" style={{ backgroundColor: pt.heading }} />
                              <span className="w-4 h-1 rounded-sm" style={{ backgroundColor: pt.swatch }} />
                            </div>
                            <div className="flex-1 bg-white px-1.5 py-1 flex items-center justify-between">
                              <span className="w-10 h-1 rounded-sm bg-slate-200" />
                              <span className="w-6 h-2 rounded-sm" style={{ backgroundColor: pt.totalBg, border: `1px solid ${pt.border}` }} />
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="min-w-0">
                              <div className="text-[11px] font-bold text-slate-900 truncate">{pt.label}</div>
                              <div className="text-[10px] text-slate-500 truncate">{pt.desc}</div>
                            </div>
                            <span className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/15" style={{ backgroundColor: pt.swatch }} />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer transition">
                      <span className="text-sm font-semibold text-slate-700">Copy Customers</span>
                      <input
                        type="checkbox"
                        checked={fyConfig.copyCustomers}
                        onChange={(e) =>
                          setFyConfig((prev) => ({ ...prev, copyCustomers: e.target.checked }))
                        }
                        className="w-4 h-4 text-purple-600 rounded"
                      />
                    </label>
                    <div>
                  <label className={LABEL_CLS}>Bill Print Colour Theme</label>
                  <p className="text-[11px] text-slate-500 mb-2">
                    Applies to printed &amp; PDF Sales Invoices, Quotations, Purchase Bills, Purchase Orders &amp; Estimate Sheets.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {PRINT_BILL_THEMES.map((pt) => {
                      const activeTheme = (form.printColorTheme || 'classic-navy') === pt.key;
                      return (
                        <button
                          key={pt.key}
                          type="button"
                          onClick={() => {
                            setForm({ ...form, printColorTheme: pt.key });
                            try {
                              localStorage.setItem(PRINT_COLOR_STORAGE_KEY, pt.key);
                            } catch {}
                          }}
                          className={`p-2.5 rounded-xl border text-left transition flex flex-col gap-2 ${
                            activeTheme
                              ? 'border-primary bg-primary/5 ring-2 ring-primary/15'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="w-full h-9 rounded-lg border overflow-hidden flex flex-col" style={{ borderColor: pt.border }}>
                            <div className="h-3 px-1.5 flex items-center justify-between" style={{ backgroundColor: pt.softBg, borderBottom: `1px solid ${pt.border}` }}>
                              <span className="w-8 h-1.5 rounded-sm" style={{ backgroundColor: pt.heading }} />
                              <span className="w-4 h-1 rounded-sm" style={{ backgroundColor: pt.swatch }} />
                            </div>
                            <div className="flex-1 bg-white px-1.5 py-1 flex items-center justify-between">
                              <span className="w-10 h-1 rounded-sm bg-slate-200" />
                              <span className="w-6 h-2 rounded-sm" style={{ backgroundColor: pt.totalBg, border: `1px solid ${pt.border}` }} />
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="min-w-0">
                              <div className="text-[11px] font-bold text-slate-900 truncate">{pt.label}</div>
                              <div className="text-[10px] text-slate-500 truncate">{pt.desc}</div>
                            </div>
                            <span className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/15" style={{ backgroundColor: pt.swatch }} />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer transition">
                      <span className="text-sm font-semibold text-slate-700">Copy Suppliers</span>
                      <input
                        type="checkbox"
                        checked={fyConfig.copySuppliers}
                        onChange={(e) =>
                          setFyConfig((prev) => ({ ...prev, copySuppliers: e.target.checked }))
                        }
                        className="w-4 h-4 text-purple-600 rounded"
                      />
                    </label>
                    <div>
                  <label className={LABEL_CLS}>Bill Print Colour Theme</label>
                  <p className="text-[11px] text-slate-500 mb-2">
                    Applies to printed &amp; PDF Sales Invoices, Quotations, Purchase Bills, Purchase Orders &amp; Estimate Sheets.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {PRINT_BILL_THEMES.map((pt) => {
                      const activeTheme = (form.printColorTheme || 'classic-navy') === pt.key;
                      return (
                        <button
                          key={pt.key}
                          type="button"
                          onClick={() => {
                            setForm({ ...form, printColorTheme: pt.key });
                            try {
                              localStorage.setItem(PRINT_COLOR_STORAGE_KEY, pt.key);
                            } catch {}
                          }}
                          className={`p-2.5 rounded-xl border text-left transition flex flex-col gap-2 ${
                            activeTheme
                              ? 'border-primary bg-primary/5 ring-2 ring-primary/15'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="w-full h-9 rounded-lg border overflow-hidden flex flex-col" style={{ borderColor: pt.border }}>
                            <div className="h-3 px-1.5 flex items-center justify-between" style={{ backgroundColor: pt.softBg, borderBottom: `1px solid ${pt.border}` }}>
                              <span className="w-8 h-1.5 rounded-sm" style={{ backgroundColor: pt.heading }} />
                              <span className="w-4 h-1 rounded-sm" style={{ backgroundColor: pt.swatch }} />
                            </div>
                            <div className="flex-1 bg-white px-1.5 py-1 flex items-center justify-between">
                              <span className="w-10 h-1 rounded-sm bg-slate-200" />
                              <span className="w-6 h-2 rounded-sm" style={{ backgroundColor: pt.totalBg, border: `1px solid ${pt.border}` }} />
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="min-w-0">
                              <div className="text-[11px] font-bold text-slate-900 truncate">{pt.label}</div>
                              <div className="text-[10px] text-slate-500 truncate">{pt.desc}</div>
                            </div>
                            <span className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/15" style={{ backgroundColor: pt.swatch }} />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer transition">
                      <span className="text-sm font-semibold text-slate-700">Copy Products</span>
                      <input
                        type="checkbox"
                        checked={fyConfig.copyProducts}
                        onChange={(e) =>
                          setFyConfig((prev) => ({ ...prev, copyProducts: e.target.checked }))
                        }
                        className="w-4 h-4 text-purple-600 rounded"
                      />
                    </label>
                  </div>
                )}
              </div>
            </div>

            <div className="p-5 border-t border-slate-100 bg-slate-50 flex gap-3">
              <button
                onClick={() => setShowFyModal(false)}
                className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 font-semibold text-sm hover:bg-white transition"
              >
                Cancel
              </button>
              <button
                onClick={handleStartNewYear}
                disabled={startingNewYear}
                className="flex-1 px-4 py-2.5 rounded-xl bg-purple-600 text-white font-semibold text-sm hover:bg-purple-700 transition flex items-center justify-center gap-2 shadow-lg shadow-purple-200"
              >
                {startingNewYear ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Check className="w-4 h-4" />
                )}{' '}
                Create Year
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
