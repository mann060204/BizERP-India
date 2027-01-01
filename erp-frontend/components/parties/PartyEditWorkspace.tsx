'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import Topbar from '../layout/Topbar';
import PartyAvatarCard from './PartyAvatarCard';
import {
  customersApi,
  suppliersApi,
  invoicesApi,
  purchasesApi,
  purchaseOrdersApi,
  quotationsApi,
  accountsApi,
} from '../../lib/erp-api';
import { formatAccountingBalance } from '@/lib/utils';
import { getBillHref } from '../../lib/report-utils';
import { buildLedgerWhatsAppMessage, formatWaPhone } from '../../lib/whatsappTemplates';
import EmailShareModal, { LedgerEmailPayload } from '../sales/EmailShareModal';
import {
  PartyEntityType,
  PartyFormState,
  INDIAN_GST_STATES,
  COUNTRY_CODES,
  SUPPLIER_CATEGORIES,
  CUSTOMER_CATEGORIES,
  CUSTOMER_TYPES,
  PRICE_CATEGORIES,
  GST_TYPES,
  TDS_SECTIONS,
  DOCUMENT_TYPES,
  CREDIT_DAYS_OPTIONS,
  IFSC_REGEX,
  UDYAM_REGEX,
  createEmptyPartyForm,
  mapPartyToForm,
  buildPartyPayload,
  parseGstinDetails,
  formatUdyamNumber,
  getStateByName,
  getStateByCode,
  inferPriceCategoryFromCustomerType,
} from '../../lib/partyUtils';
import {
  MapPin,
  Sparkles,
  Save,
  Building2,
  ShieldCheck,
  Wand2,
  Award,
  Info,
  AlertTriangle,
  Landmark,
  Wallet,
  CreditCard,
  Radar,
  MessageCircle,
  Mail,
  Trash2,
  Plus,
  Edit,
  X,
  Loader2,
  FileText,
  Receipt,
  ClipboardList,
  BellRing,
  UploadCloud,
  CheckCircle2,
} from 'lucide-react';
import toast from 'react-hot-toast';

interface PartyEditWorkspaceProps {
  entityType: PartyEntityType;
  partyId: string;
}

export default function PartyEditWorkspace({ entityType, partyId }: PartyEditWorkspaceProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isReadOnly = searchParams.get('mode') === 'view';

  const isSupplier = entityType === 'supplier';
  const labelSingular = isSupplier ? 'Supplier' : 'Customer';
  const listRoute = isSupplier ? '/dashboard/suppliers' : '/dashboard/customers';
  const api = isSupplier ? suppliersApi : customersApi;

  const tabs = isSupplier
    ? ['Profile', 'Accounts', 'Payment History', 'Purchase Bills', 'Purchase Orders', 'Cheque / Cash Alerts']
    : ['Profile', 'Accounts', 'Payment History', 'Invoices', 'Quotations', 'Cheque / Cash Alerts'];

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState('Profile');
  const [photo, setPhoto] = useState<string | null>(null);
  const [form, setForm] = useState<PartyFormState>(() => createEmptyPartyForm(entityType));
  const [panAutoFilled, setPanAutoFilled] = useState(false);
  const [gstinVerified, setGstinVerified] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const kycInputRef = useRef<HTMLInputElement>(null);

  // Ledger & Transaction state
  const [ledger, setLedger] = useState<any[]>([]);
  const [currentBalance, setCurrentBalance] = useState<number>(0);
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [banks, setBanks] = useState<any[]>([]);
  const [bills, setBills] = useState<any[]>([]);
  const [ordersOrQuotes, setOrdersOrQuotes] = useState<any[]>([]);

  // Modals
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paymentForm, setPaymentForm] = useState({
    amount: '',
    mode: 'Cash',
    date: new Date().toISOString().split('T')[0],
    referenceNo: '',
    notes: '',
    bankId: '',
  });
  const [showAdjustmentModal, setShowAdjustmentModal] = useState(false);
  const [adjustmentForm, setAdjustmentForm] = useState({
    type: 'Debit',
    amount: '',
    date: new Date().toISOString().split('T')[0],
    description: '',
  });
  const [showEditModal, setShowEditModal] = useState(false);
  const [editForm, setEditForm] = useState({ id: '', amount: '', date: '', description: '' });

  const refreshLedger = useCallback(async () => {
    if (!partyId) return;
    try {
      const res = await api.getLedger(partyId);
      setLedger(res.data.ledger || []);
      setCurrentBalance(res.data.currentBalance || 0);
    } catch {
      // ignore background refresh error
    }
  }, [api, partyId]);

  useEffect(() => {
    if (!partyId) return;
    const loadAll = async () => {
      try {
        const { data } = await api.get(partyId);
        const record = isSupplier ? data.supplier : data.customer;
        if (!record) throw new Error('Record not found');
        setForm(mapPartyToForm(record, entityType));
        if (record.photo) setPhoto(record.photo);
      } catch {
        toast.error(`Failed to load ${labelSingular.toLowerCase()}`);
        router.push(listRoute);
        return;
      } finally {
        setLoading(false);
      }
    };

    loadAll();
    refreshLedger();

    accountsApi
      .list({ type: 'Bank' })
      .then((res) => setBanks(res.accounts || res.data?.accounts || []))
      .catch(() => {});

    if (isSupplier) {
      purchasesApi
        .list()
        .then((res) => {
          const filtered = (res.data?.purchases || []).filter(
            (b: any) => b.supplierId === partyId || b.supplierId?._id === partyId,
          );
          setBills(filtered);
        })
        .catch(() => {});
      purchaseOrdersApi
        .list()
        .then((res) => {
          const list = res?.purchaseOrders || res?.orders || [];
          setOrdersOrQuotes(
            list.filter((po: any) => po.supplierId === partyId || po.supplierId?._id === partyId),
          );
        })
        .catch(() => {});
    } else {
      invoicesApi
        .list()
        .then((res) => {
          const filtered = (res.data?.invoices || []).filter(
            (inv: any) => inv.customerId === partyId || inv.customerId?._id === partyId,
          );
          setBills(filtered);
        })
        .catch(() => {});
      quotationsApi
        .getAll()
        .then((res) => {
          const list = res?.quotations || [];
          setOrdersOrQuotes(
            list.filter((q: any) => q.customerId === partyId || q.customerId?._id === partyId),
          );
        })
        .catch(() => {});
    }
  }, [partyId, entityType, isSupplier, labelSingular, listRoute, router, api, refreshLedger]);

  const categories = isSupplier ? SUPPLIER_CATEGORIES : CUSTOMER_CATEGORIES;
  const shortId = form.partyCode || partyId?.slice(-6).toUpperCase() || 'NEW';
  const initials =
    form.name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('') || (isSupplier ? 'SP' : 'CU');
  const balanceDisplay = formatAccountingBalance(currentBalance, entityType);
  const [emailPartyTarget, setEmailPartyTarget] = useState<LedgerEmailPayload | null>(null);
  const gstParsed = parseGstinDetails(form.gstin);
  const activeStateCode = form.stateCode || getStateByName(form.state)?.code || '';
  const activeStateObj = getStateByCode(activeStateCode);
  const showMsme43bhWarning =
    form.msmeRegistered &&
    (form.msmeCategory === 'Micro' || form.msmeCategory === 'Small') &&
    form.creditAllowed &&
    Number(form.creditDays) > 45;

  const updateField = <K extends keyof PartyFormState>(key: K, value: PartyFormState[K]) => {
    setForm((prev) => {
      const next: PartyFormState = { ...prev, [key]: value };
      if (!isSupplier && key === 'customerType') {
        const inferred = inferPriceCategoryFromCustomerType(String(value || ''));
        if (inferred) next.priceCategory = inferred;
      } else if (!isSupplier && key === 'category' && prev.priceCategory !== 'Custom') {
        const inferred = inferPriceCategoryFromCustomerType(String(value || ''));
        if (inferred && (inferred === 'Wholesale' || !prev.priceCategory)) {
          next.priceCategory = inferred;
        }
      }
      return next;
    });
  };

  const handleStateSelect = (code: string) => {
    const st = getStateByCode(code);
    setForm((prev) => ({
      ...prev,
      stateCode: st?.code || '',
      state: st?.name || '',
    }));
  };

  const handleCountryChange = (val: string) => {
    const code = COUNTRY_CODES[val] || '';
    setForm((prev) => ({
      ...prev,
      country: val,
      ...(code ? { mobileCode: code, contactPersonCode: code } : {}),
    }));
  };

  const handleGstinChange = (raw: string) => {
    const parsed = parseGstinDetails(raw);
    setGstinVerified(false);
    setForm((prev) => {
      const next: PartyFormState = { ...prev, gstin: parsed.cleaned };
      if (parsed.isValid) {
        if (parsed.stateCode && parsed.stateName) {
          next.stateCode = parsed.stateCode;
          next.state = parsed.stateName;
        }
        if (parsed.pan) next.panNo = parsed.pan;
        next.gstType = 'Regular';
      }
      return next;
    });
    if (parsed.isValid && parsed.pan) {
      setPanAutoFilled(true);
      toast.success(`Auto-filled State (${parsed.stateCode}) & PAN (${parsed.pan}) from GSTIN!`);
    }
  };

  const checkGstinStatus = () => {
    if (!gstParsed.isValid) {
      toast.error('Enter a valid 15-character GSTIN first.');
      return;
    }
    setGstinVerified(true);
    toast.success(`GSTIN ${form.gstin} format verified (${gstParsed.stateCode} - ${gstParsed.stateName}).`);
  };

  const verifyIfsc = () => {
    const code = form.ifsc.trim();
    if (!IFSC_REGEX.test(code)) {
      toast.error('Enter a valid 11-character IFSC code (e.g. HDFC0000123).');
      return;
    }
    toast.success(`IFSC ${code} format verified.`);
  };

  const handleKycUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error('KYC file must be smaller than 2MB.');
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      updateField('kycDocument', {
        fileName: file.name,
        mimeType: file.type,
        dataUrl: reader.result as string,
      });
      toast.success(`Attached ${file.name}`);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const fillSampleGstMsme = () => {
    handleGstinChange('24AAFCB1234K1Z5');
    setForm((prev) => ({
      ...prev,
      tradeName: prev.tradeName || (isSupplier ? 'Bhagyalaxmi Fabrics & Decor' : 'Anand Decor Studio'),
      contactPersonName: prev.contactPersonName || 'Rameshbhai Patel',
      email: prev.email || 'accounts@business.in',
      pinCode: prev.pinCode || '395009',
      msmeRegistered: true,
      udyamNo: 'UDYAM-GJ-22-0045891',
      msmeCategory: 'Small',
      tdsApplicable: true,
      tdsSection: '194Q',
      bankName: prev.bankName || 'HDFC Bank',
      accountHolderName: prev.accountHolderName || prev.name,
      accountNumber: prev.accountNumber || '50200078451290',
      ifsc: prev.ifsc || 'HDFC0000067',
      upiId: prev.upiId || 'accounts@hdfcbank',
      creditAllowed: true,
      creditLimit: prev.creditLimit || 300000,
      creditDays: 60,
    }));
    toast.success('Sample GST, MSME & Bank fields populated!');
  };

  const handleToggleAccountStatus = async () => {
    const nextStatus = form.accountStatus === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
    updateField('accountStatus', nextStatus);
    try {
      await api.update(partyId, { accountStatus: nextStatus });
      toast.success(
        `${labelSingular} account ${nextStatus === 'ACTIVE' ? 'activated' : 'disabled'}.`,
      );
    } catch {
      toast.error('Failed to update account status');
    }
  };

  const handleSave = async () => {
    if (!form.name.trim()) {
      toast.error('Full Name is required');
      return;
    }
    if (!form.mobile.trim()) {
      toast.error('Mobile No. is required');
      return;
    }
    if (!/^\d{10}$/.test(form.mobile.trim())) {
      toast.error('Mobile No. must be exactly 10 digits');
      return;
    }
    if (form.contactPersonNumber.trim() && !/^\d{10}$/.test(form.contactPersonNumber.trim())) {
      toast.error('Contact Person No. must be exactly 10 digits');
      return;
    }
    setSaving(true);
    try {
      const payload = buildPartyPayload(form, photo, entityType, true);
      await api.update(partyId, payload);
      toast.success(`${labelSingular} updated successfully!`);
      router.push(listRoute);
    } catch (e: any) {
      toast.error(e.response?.data?.message || `Failed to update ${labelSingular.toLowerCase()}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteConfirm = async () => {
    setDeleting(true);
    try {
      await api.delete(partyId);
      toast.success(`${labelSingular} deleted`);
      setShowDeleteModal(false);
      router.push(listRoute);
    } catch (e: any) {
      toast.error(e.response?.data?.message || `Failed to delete ${labelSingular.toLowerCase()}`);
    } finally {
      setDeleting(false);
    }
  };

  const handlePaymentSubmit = async () => {
    if (!paymentForm.amount) return toast.error('Enter amount');
    if (['Bank Transfer', 'UPI', 'Cheque', 'NEFT', 'RTGS'].includes(paymentForm.mode) && !paymentForm.bankId) {
      return toast.error('Please select a bank account');
    }
    try {
      await api.recordPayment(partyId, paymentForm);
      toast.success('Payment recorded');
      setShowPaymentModal(false);
      setPaymentForm({
        amount: '',
        mode: 'Cash',
        date: new Date().toISOString().split('T')[0],
        referenceNo: '',
        notes: '',
        bankId: '',
      });
      refreshLedger();
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Error recording payment');
    }
  };

  const handleAdjustmentSubmit = async () => {
    if (!adjustmentForm.amount) return toast.error('Enter amount');
    if (!adjustmentForm.description) return toast.error('Enter description');
    try {
      await api.addAdjustment(partyId, adjustmentForm);
      toast.success('Adjustment added');
      setShowAdjustmentModal(false);
      setAdjustmentForm({
        type: 'Debit',
        amount: '',
        date: new Date().toISOString().split('T')[0],
        description: '',
      });
      refreshLedger();
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Error adding adjustment');
    }
  };

  const handleEditSubmit = async () => {
    if (!editForm.amount) return toast.error('Enter amount');
    try {
      await api.updateLedgerEntry(partyId, editForm.id, editForm);
      toast.success('Entry updated');
      setShowEditModal(false);
      refreshLedger();
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Error updating entry');
    }
  };

  const handleDeleteEntry = async (entryId: string) => {
    if (!window.confirm('Are you sure you want to delete this entry? This action cannot be undone.')) return;
    try {
      await api.deleteLedgerEntry(partyId, entryId);
      toast.success('Entry deleted');
      refreshLedger();
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Error deleting entry');
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col min-h-screen bg-[#F8FAFC] text-slate-900">
        <Topbar title={isReadOnly ? `View ${labelSingular}` : `Edit ${labelSingular}`} />
        <div className="flex-1 flex items-center justify-center">
          <Loader2 className="w-10 h-10 animate-spin text-[#1E3A8A]" />
        </div>
      </div>
    );
  }

  const paymentTxns = ledger.filter((txn: any) =>
    isSupplier
      ? txn.referenceType === 'Payment' && txn.debit > 0
      : txn.referenceType === 'Payment' && txn.credit > 0,
  );
  const unpaidAlerts = bills.filter((b: any) => {
    const bal = isSupplier ? (b.balance ?? b.grandTotal - (b.amountPaid || 0)) : (b.balance ?? b.grandTotal - (b.amountReceived || 0));
    return Number(bal) > 0.5 && b.status !== 'cancelled';
  });

  return (
    <div className="flex flex-col min-h-screen bg-[#F8FAFC] text-slate-900 font-sans">
      <Topbar title={isReadOnly ? `View ${labelSingular}` : `Edit ${labelSingular}`} />

      <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto space-y-5">
        {/* ==================== PAGE HERO BAR ==================== */}
        <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 sm:p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-indigo-50 border border-indigo-100 text-[#1E3A8A] flex items-center justify-center font-extrabold text-base shrink-0">
              {initials}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight">
                  {form.name || `UNNAMED ${labelSingular.toUpperCase()}`}
                </h1>
                <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 font-mono text-xs font-bold">
                  #{shortId}
                </span>
                {form.accountStatus === 'ACTIVE' ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    ACTIVE
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-700 text-[11px] font-bold">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                    DISABLED
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  {[form.city, form.state].filter(Boolean).join(', ') || 'Location not set'}
                </span>
                <span className="text-slate-300">•</span>
                <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                  Account Balance:{' '}
                  <span className={`px-2 py-0.5 rounded-md bg-slate-100 font-mono ${balanceDisplay.colorClass}`}>
                    {balanceDisplay.text}
                  </span>
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!isReadOnly && (
              <button
                type="button"
                onClick={fillSampleGstMsme}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-semibold transition"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                Fill Sample GST & MSME
              </button>
            )}
            <button
              type="button"
              onClick={() => router.push(listRoute)}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold transition"
            >
              {isReadOnly ? 'Back' : 'Cancel'}
            </button>
            {!isReadOnly && (
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#1E3A8A] hover:bg-[#1D4ED8] text-white text-xs sm:text-sm font-semibold shadow-sm transition disabled:opacity-50"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Save Changes
              </button>
            )}
          </div>
        </section>

        {/* ==================== SUB-NAVIGATION TABS ==================== */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-slate-200">
          {tabs.map((tab) => {
            const active = activeTab === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={`px-4 py-2.5 rounded-t-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition ${
                  active
                    ? 'bg-white text-[#1E3A8A] border border-b-0 border-slate-200 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800 hover:bg-white/60'
                }`}
              >
                {tab}
              </button>
            );
          })}
        </div>

        {/* ==================== TAB 1: PROFILE (2-COLUMN BENTO GRID) ==================== */}
        {activeTab === 'Profile' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* LEFT STICKY SUMMARY CARD */}
            <div className="lg:col-span-4 xl:col-span-3 lg:sticky lg:top-20 space-y-4">
              <PartyAvatarCard
                entityType={entityType}
                photo={photo}
                onChange={setPhoto}
                variant="card"
                disabled={isReadOnly}
              />

              {/* Account Information */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-400">Account Information</div>
                <div className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                    <span className="text-slate-500">{labelSingular} ID</span>
                    <span className="font-mono font-bold text-slate-900">{shortId}</span>
                  </div>
                  <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                    <span className="text-slate-500">Account Balance</span>
                    <span className={`font-mono font-bold ${balanceDisplay.colorClass}`}>{balanceDisplay.text}</span>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-slate-500">Account Status</span>
                    <button
                      type="button"
                      disabled={isReadOnly}
                      onClick={handleToggleAccountStatus}
                      className={`px-2.5 py-1 rounded-lg border font-bold text-[11px] transition ${
                        form.accountStatus === 'ACTIVE'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-amber-50 text-amber-700 border-amber-200'
                      }`}
                    >
                      {form.accountStatus}
                    </button>
                  </div>
                </div>
              </div>

              {/* Quick Account Actions */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-400">Quick Account Actions</div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      router.push(
                        isSupplier ? `/dashboard/purchases/new?supplier=${partyId}` : `/dashboard/sales/new?customer=${partyId}`,
                      )
                    }
                    className="px-2.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-[11px] font-semibold transition text-center"
                  >
                    {isSupplier ? 'New Purchase Bill' : 'New Invoice'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      router.push(
                        isSupplier
                          ? `/dashboard/purchases/orders/new?supplier=${partyId}`
                          : `/dashboard/quotations/new?customer=${partyId}`,
                      )
                    }
                    className="px-2.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-[11px] font-semibold transition text-center"
                  >
                    {isSupplier ? 'New Purchase Order' : 'New Quotation'}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    router.push(
                      isSupplier
                        ? `/dashboard/reports/suppliers/supplier-360?supplierId=${partyId}`
                        : `/dashboard/reports/customers/customer-360?customerId=${partyId}`,
                    )
                  }
                  className="w-full py-2.5 px-3 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-[#1E3A8A] border border-indigo-200 text-xs font-bold flex items-center justify-center gap-1.5 transition"
                >
                  <Radar className="w-4 h-4" />
                  Open {labelSingular} 360° Report
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (form.mobile) {
                        const waPhone = formatWaPhone(form.mobile, form.mobileCode);
                        const msg = buildLedgerWhatsAppMessage({
                          partyName: form.name || labelSingular,
                          partyLabel: isSupplier ? 'Supplier' : 'Customer',
                        });
                        window.open(`https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`, '_blank');
                      } else {
                        toast.error('Add mobile number first');
                      }
                    }}
                    className="px-2.5 py-2 rounded-xl border border-slate-200 hover:bg-emerald-50 hover:text-emerald-700 text-slate-700 text-[11px] font-semibold transition flex items-center justify-center gap-1"
                  >
                    <MessageCircle className="w-3.5 h-3.5" /> SMS / WA
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setEmailPartyTarget({
                        partyName: form.name || labelSingular,
                        partyLabel: isSupplier ? 'Supplier' : 'Customer',
                        email: form.email || '',
                        mobile: form.mobile || '',
                        balanceText: balanceDisplay.text,
                        balanceAmount: Math.abs(Number(currentBalance || 0)),
                        ledgerRows: ledger,
                      })
                    }
                    className="px-2.5 py-2 rounded-xl border border-slate-200 hover:bg-blue-50 hover:text-blue-700 text-slate-700 text-[11px] font-semibold transition flex items-center justify-center gap-1"
                  >
                    <Mail className="w-3.5 h-3.5" /> Send Email
                  </button>
                </div>

                {!isReadOnly && (
                  <div className="pt-3 mt-2 border-t border-slate-100 space-y-2">
                    <button
                      type="button"
                      onClick={handleToggleAccountStatus}
                      className="w-full py-2 rounded-xl border border-amber-300 bg-amber-50/50 hover:bg-amber-50 text-amber-800 text-xs font-semibold transition"
                    >
                      {form.accountStatus === 'ACTIVE' ? 'Disable A/c' : 'Activate A/c'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowDeleteModal(true)}
                      className="w-full py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete Account
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT MAIN BENTO CARDS */}
            <div className={`lg:col-span-8 xl:col-span-9 space-y-5 ${isReadOnly ? 'pointer-events-none opacity-85' : ''}`}>
              {/* CARD A: PARTY & CONTACT DETAILS */}
              <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-5">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-indigo-50 text-[#1E3A8A] flex items-center justify-center">
                      <Building2 className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="text-sm sm:text-base font-bold text-slate-900">{labelSingular} & Contact Details</h2>
                      <p className="text-xs text-slate-500">
                        Primary identity, contact numbers, and billing/{isSupplier ? 'dispatch' : 'shipping'} addresses.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  <div className="xl:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Full Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={form.name}
                      onChange={(e) => updateField('name', e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Trade Name</label>
                    <input
                      type="text"
                      value={form.tradeName}
                      onChange={(e) => updateField('tradeName', e.target.value)}
                      placeholder="Brand / Shop Name"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#1E3A8A]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Mobile No. <span className="text-red-500">*</span>
                    </label>
                    <div className="flex">
                      <input
                        type="text"
                        value={form.mobileCode}
                        onChange={(e) => updateField('mobileCode', e.target.value)}
                        className="w-14 text-center px-2 rounded-l-xl border border-r-0 border-slate-300 bg-slate-50 text-slate-600 text-xs font-semibold"
                      />
                      <input
                        type="tel"
                        maxLength={10}
                        value={form.mobile}
                        onChange={(e) => updateField('mobile', e.target.value.replace(/\D/g, '').slice(0, 10))}
                        className="w-full px-3 py-2 rounded-r-xl border border-slate-300 text-sm font-mono focus:outline-none focus:border-[#1E3A8A]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Contact Person</label>
                    <input
                      type="text"
                      value={form.contactPersonName}
                      onChange={(e) => updateField('contactPersonName', e.target.value)}
                      placeholder="Person Name"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#1E3A8A]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Person No.</label>
                    <div className="flex">
                      <input
                        type="text"
                        value={form.contactPersonCode}
                        onChange={(e) => updateField('contactPersonCode', e.target.value)}
                        className="w-14 text-center px-2 rounded-l-xl border border-r-0 border-slate-300 bg-slate-50 text-slate-600 text-xs font-semibold"
                      />
                      <input
                        type="tel"
                        maxLength={10}
                        value={form.contactPersonNumber}
                        onChange={(e) =>
                          updateField('contactPersonNumber', e.target.value.replace(/\D/g, '').slice(0, 10))
                        }
                        placeholder="10-digit number"
                        className="w-full px-3 py-2 rounded-r-xl border border-slate-300 text-sm font-mono focus:outline-none focus:border-[#1E3A8A]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Phone No. (Landline)</label>
                    <input
                      type="tel"
                      value={form.phoneNo}
                      onChange={(e) => updateField('phoneNo', e.target.value)}
                      placeholder="e.g. 0261-2456789"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#1E3A8A]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email ID</label>
                    <input
                      type="email"
                      value={form.email}
                      onChange={(e) => updateField('email', e.target.value)}
                      placeholder="accounts@business.in"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#1E3A8A]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">{labelSingular} Category</label>
                    <select
                      value={form.category}
                      onChange={(e) => updateField('category', e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:border-[#1E3A8A]"
                    >
                      {categories.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                  {!isSupplier && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">Customer Type</label>
                      <select
                        value={form.customerType || 'Retailer'}
                        onChange={(e) => updateField('customerType', e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:border-[#1E3A8A]"
                      >
                        {CUSTOMER_TYPES.map((ct) => (
                          <option key={ct} value={ct}>
                            {ct}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <div className="pt-4 border-t border-slate-100 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                    <div className="md:col-span-2 xl:col-span-4">
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">Billing Address</label>
                      <textarea
                        rows={2}
                        value={form.billingAddress}
                        onChange={(e) => updateField('billingAddress', e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#1E3A8A]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">City</label>
                      <input
                        type="text"
                        value={form.city}
                        onChange={(e) => updateField('city', e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#1E3A8A]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">State</label>
                      <select
                        value={activeStateCode}
                        onChange={(e) => handleStateSelect(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:border-[#1E3A8A]"
                      >
                        <option value="">{form.state ? form.state : 'Select State'}</option>
                        {INDIAN_GST_STATES.map((st) => (
                          <option key={st.code} value={st.code}>
                            {st.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">PIN Code</label>
                      <input
                        type="text"
                        maxLength={6}
                        value={form.pinCode}
                        onChange={(e) => updateField('pinCode', e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="395009"
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:border-[#1E3A8A]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">Country</label>
                      <input
                        type="text"
                        value={form.country}
                        onChange={(e) => handleCountryChange(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-600"
                      />
                    </div>
                  </div>

                  <div className="pt-2">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#1E3A8A] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.sameAsBilling}
                        onChange={(e) => updateField('sameAsBilling', e.target.checked)}
                        className="rounded border-slate-300 text-[#1E3A8A]"
                      />
                      <span>
                        {isSupplier ? 'Dispatch / Warehouse Address same as Billing' : 'Shipping Address same as Billing'}
                      </span>
                    </label>
                    {!form.sameAsBilling && (
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-3">
                        <div className="md:col-span-3">
                          <textarea
                            rows={2}
                            value={form.shippingAddress}
                            onChange={(e) => updateField('shippingAddress', e.target.value)}
                            placeholder={
                              isSupplier ? 'Enter Godown / Dispatch Warehouse Address...' : 'Enter Shipping Address...'
                            }
                            className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#1E3A8A]"
                          />
                        </div>
                        <input
                          type="text"
                          value={form.shippingCity}
                          onChange={(e) => updateField('shippingCity', e.target.value)}
                          placeholder="City"
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                        />
                        <input
                          type="text"
                          maxLength={6}
                          value={form.shippingPin}
                          onChange={(e) => updateField('shippingPin', e.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder="PIN Code"
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-mono"
                        />
                      </div>
                    )}
                  </div>
                </div>
              </section>

              {/* CARD B: TAX, GST & MSME / UDYAM COMPLIANCE */}
              <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                      <ShieldCheck className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="text-sm sm:text-base font-bold text-slate-900">Tax, GST & MSME / UDYAM Compliance</h2>
                      <p className="text-xs text-slate-500">Auto-extracts State Code, State & PAN from valid 15-character GSTIN.</p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-50 text-[#1E3A8A] border border-indigo-100 text-[11px] font-bold self-start sm:self-auto">
                    <Wand2 className="w-3.5 h-3.5" /> Smart Auto-Fill Active
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                  <div className="md:col-span-2">
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-semibold text-slate-700">GSTIN (15 Characters)</label>
                      {form.gstin.length > 0 && (
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                            gstinVerified || gstParsed.isValid
                              ? 'text-emerald-700 bg-emerald-50'
                              : 'text-amber-700 bg-amber-50'
                          }`}
                        >
                          {gstinVerified
                            ? '✓ GSTIN Verified'
                            : gstParsed.isValid
                              ? '✓ Valid GSTIN'
                              : `${form.gstin.length}/15 chars`}
                        </span>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={15}
                        value={form.gstin}
                        onChange={(e) => handleGstinChange(e.target.value)}
                        placeholder="e.g. 24AAFCB1234K1Z5"
                        className="flex-1 px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-mono uppercase tracking-wider focus:outline-none focus:border-[#1E3A8A]"
                      />
                      <button
                        type="button"
                        onClick={checkGstinStatus}
                        className="px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-[#1E3A8A] border border-indigo-200 text-xs font-bold whitespace-nowrap transition"
                      >
                        Check GSTIN/UIN Status
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">State Code</label>
                    <input
                      type="text"
                      readOnly
                      value={activeStateObj ? `${activeStateObj.code} - ${activeStateObj.name}` : '--'}
                      className="w-full px-3.5 py-2 rounded-xl border border-indigo-200 bg-indigo-50/50 text-[#1E3A8A] font-mono text-xs font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">GST Type</label>
                    <select
                      value={form.gstType}
                      onChange={(e) => updateField('gstType', e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                    >
                      {GST_TYPES.map((gt) => (
                        <option key={gt} value={gt}>
                          {gt}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-semibold text-slate-700">PAN No.</label>
                      {panAutoFilled && (
                        <span className="text-[10px] font-bold bg-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded">
                          Auto-filled
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      maxLength={10}
                      value={form.panNo}
                      onChange={(e) => {
                        setPanAutoFilled(false);
                        updateField('panNo', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10));
                      }}
                      placeholder="10-char PAN"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-mono uppercase tracking-wider focus:outline-none focus:border-[#1E3A8A]"
                    />
                  </div>

                  <div className="md:col-span-3 bg-slate-50 rounded-xl border border-slate-200 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.tdsApplicable}
                          onChange={(e) => updateField('tdsApplicable', e.target.checked)}
                          className="sr-only peer"
                        />
                        <div className="w-10 h-5 bg-slate-300 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#1E3A8A]" />
                      </label>
                      <div>
                        <div className="text-xs font-bold text-slate-800">TDS Applicable</div>
                        <div className="text-[11px] text-slate-500">
                          Enable automatic TDS tracking on {isSupplier ? 'purchase bills' : 'receipts'}
                        </div>
                      </div>
                    </div>
                    {form.tdsApplicable && (
                      <select
                        value={form.tdsSection}
                        onChange={(e) => updateField('tdsSection', e.target.value)}
                        className="sm:w-64 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
                      >
                        {TDS_SECTIONS.map((s) => (
                          <option key={s.value} value={s.value}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>

                {/* MSME / UDYAM Sub-Card */}
                <div className="rounded-2xl bg-amber-50/70 border border-amber-200 p-4 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <Award className="w-5 h-5 text-amber-700" />
                      <div>
                        <h3 className="text-xs sm:text-sm font-bold text-slate-900">MSME / UDYAM Registration</h3>
                        <p className="text-[11px] text-slate-600">Track Section 43B(h) 45-day payment compliance.</p>
                      </div>
                    </div>
                    <label className="inline-flex items-center gap-2 bg-white px-3 py-1.5 rounded-xl border border-amber-200 cursor-pointer self-start sm:self-auto">
                      <span className="text-xs font-semibold text-slate-700">MSME Registered</span>
                      <input
                        type="checkbox"
                        checked={form.msmeRegistered}
                        onChange={(e) => updateField('msmeRegistered', e.target.checked)}
                        className="rounded border-amber-400 text-amber-600"
                      />
                    </label>
                  </div>

                  {form.msmeRegistered && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-amber-200/70">
                      <div className="md:col-span-2">
                        <label className="block text-xs font-semibold text-slate-800 mb-1.5">UDYAM Registration No.</label>
                        <input
                          type="text"
                          maxLength={19}
                          value={form.udyamNo}
                          onChange={(e) => updateField('udyamNo', formatUdyamNumber(e.target.value))}
                          placeholder="UDYAM-GJ-22-0012345"
                          className="w-full px-3.5 py-2 rounded-xl border border-amber-300 bg-white text-sm font-mono uppercase tracking-wider focus:outline-none focus:border-amber-600"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-800 mb-1.5">Enterprise Type</label>
                        <select
                          value={form.msmeCategory}
                          onChange={(e) =>
                            updateField('msmeCategory', e.target.value as 'Micro' | 'Small' | 'Medium')
                          }
                          className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-sm font-medium"
                        >
                          <option value="Micro">Micro</option>
                          <option value="Small">Small</option>
                          <option value="Medium">Medium</option>
                        </select>
                      </div>
                      <div
                        className={`md:col-span-3 flex items-start gap-2.5 p-3 rounded-xl border text-xs transition-all ${
                          showMsme43bhWarning
                            ? 'bg-amber-100 border-amber-400 text-amber-950'
                            : 'bg-indigo-50 border-indigo-200 text-indigo-950'
                        }`}
                      >
                        <Info className="w-4 h-4 text-[#1E3A8A] shrink-0 mt-0.5" />
                        <div>
                          {showMsme43bhWarning ? (
                            <>
                              <strong>Section 43B(h) Warning:</strong> Credit Days ({form.creditDays} days) exceeds the
                              45-day statutory limit for {form.msmeCategory} MSME enterprises.
                            </>
                          ) : (
                            <>
                              <strong>Section 43B(h) Info:</strong> Payment to Micro & Small MSME enterprises must be
                              settled within 45 days (written agreement) or 15 days (no agreement).
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </section>

              {/* CARD C: BANK & PAYOUT DETAILS */}
              <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-4">
                <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
                  <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
                    <Landmark className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm sm:text-base font-bold text-slate-900">Bank & Payout Details</h2>
                    <p className="text-xs text-slate-500">
                      NEFT / RTGS / IMPS and UPI details for {labelSingular.toLowerCase()} settlements.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Bank Name</label>
                    <input
                      type="text"
                      value={form.bankName}
                      onChange={(e) => updateField('bankName', e.target.value)}
                      placeholder="e.g. HDFC Bank"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Account Holder Name</label>
                    <input
                      type="text"
                      value={form.accountHolderName}
                      onChange={(e) => updateField('accountHolderName', e.target.value)}
                      placeholder="As per bank passbook"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Account Number</label>
                    <input
                      type="text"
                      value={form.accountNumber}
                      onChange={(e) => updateField('accountNumber', e.target.value.replace(/\D/g, ''))}
                      placeholder="Enter A/c No."
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-semibold text-slate-700">IFSC Code</label>
                      <button
                        type="button"
                        onClick={verifyIfsc}
                        className="text-[11px] font-bold text-[#1E3A8A] hover:underline"
                      >
                        Verify IFSC
                      </button>
                    </div>
                    <input
                      type="text"
                      maxLength={11}
                      value={form.ifsc}
                      onChange={(e) =>
                        updateField('ifsc', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11))
                      }
                      placeholder="e.g. HDFC0000123"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-mono uppercase"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Branch Name</label>
                    <input
                      type="text"
                      value={form.branchName}
                      onChange={(e) => updateField('branchName', e.target.value)}
                      placeholder="e.g. Ring Road, Surat"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">UPI ID</label>
                    <input
                      type="text"
                      value={form.upiId}
                      onChange={(e) => updateField('upiId', e.target.value)}
                      placeholder="e.g. business@okhdfcbank"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                </div>
              </section>

              {/* CARD D: ACCOUNT, CREDIT & PRICING DETAILS */}
              <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-4">
                <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
                  <div className="w-8 h-8 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center">
                    <Wallet className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm sm:text-base font-bold text-slate-900">Account, Credit & Pricing Details</h2>
                    <p className="text-xs text-slate-500">Opening balance, credit controls, and price tier.</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Account Type</label>
                    <div className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 border border-slate-200">
                      {(['Debit', 'Credit'] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => updateField('balanceType', t)}
                          className={`py-1.5 rounded-lg text-xs transition ${
                            form.balanceType === t
                              ? 'font-bold bg-white text-[#1E3A8A] shadow-2xs'
                              : 'font-semibold text-slate-600'
                          }`}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Opening Balance</label>
                    <div className="flex">
                      <span className="inline-flex items-center px-3 rounded-l-xl border border-r-0 border-slate-300 bg-[#1E3A8A] text-white text-xs font-bold">
                        ₹
                      </span>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={form.openingBalance === 0 ? '' : form.openingBalance}
                        onChange={(e) => updateField('openingBalance', parseFloat(e.target.value) || 0)}
                        placeholder="0.00"
                        className="w-full px-3 py-2 rounded-r-xl border border-slate-300 text-sm font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Price Category</label>
                    <select
                      value={form.priceCategory}
                      onChange={(e) => updateField('priceCategory', e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                    >
                      {PRICE_CATEGORIES.map((pc) => (
                        <option key={pc} value={pc}>
                          {pc}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Credit Allowed</label>
                    <div className="flex items-center gap-4 pt-1.5">
                      <label className="inline-flex items-center gap-1.5 text-sm cursor-pointer">
                        <input
                          type="radio"
                          name="editCreditAllowed"
                          checked={form.creditAllowed}
                          onChange={() => updateField('creditAllowed', true)}
                          className="text-[#1E3A8A]"
                        />{' '}
                        Yes
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-sm cursor-pointer">
                        <input
                          type="radio"
                          name="editCreditAllowed"
                          checked={!form.creditAllowed}
                          onChange={() => updateField('creditAllowed', false)}
                          className="text-[#1E3A8A]"
                        />{' '}
                        No
                      </label>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Credit Limit</label>
                    <div className="flex">
                      <span className="inline-flex items-center px-3 rounded-l-xl border border-r-0 border-slate-300 bg-slate-100 text-slate-600 text-xs font-bold">
                        ₹
                      </span>
                      <input
                        type="number"
                        min={0}
                        disabled={!form.creditAllowed}
                        value={form.creditLimit === 0 ? '' : form.creditLimit}
                        onChange={(e) => updateField('creditLimit', parseFloat(e.target.value) || 0)}
                        placeholder="0.00"
                        className="w-full px-3 py-2 rounded-r-xl border border-slate-300 text-sm font-mono disabled:bg-slate-50 disabled:text-slate-400"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Credit Days</label>
                    <select
                      disabled={!form.creditAllowed}
                      value={CREDIT_DAYS_OPTIONS.includes(form.creditDays) ? form.creditDays : 30}
                      onChange={(e) => updateField('creditDays', parseInt(e.target.value, 10) || 0)}
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono disabled:bg-slate-50 disabled:text-slate-400"
                    >
                      {CREDIT_DAYS_OPTIONS.map((d) => (
                        <option key={d} value={d}>
                          {d === 0 ? '0 (Immediate)' : `${d} Days`}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </section>

              {/* CARD E: IDENTITY, ANNIVERSARY & REMARKS */}
              <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-4">
                <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
                  <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
                    <CreditCard className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm sm:text-base font-bold text-slate-900">Identity, Anniversary & Remarks</h2>
                    <p className="text-xs text-slate-500">KYC documents, relationship dates, and internal notes.</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Document Type</label>
                    <select
                      value={form.documentType}
                      onChange={(e) => updateField('documentType', e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                    >
                      <option value="">Select Document</option>
                      {DOCUMENT_TYPES.map((dt) => (
                        <option key={dt} value={dt}>
                          {dt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Document No.</label>
                    <input
                      type="text"
                      value={form.documentNo}
                      onChange={(e) => updateField('documentNo', e.target.value)}
                      placeholder="Enter Document Number"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <input
                      ref={kycInputRef}
                      type="file"
                      accept=".pdf,image/*"
                      className="hidden"
                      onChange={handleKycUpload}
                    />
                    <div
                      onClick={() => kycInputRef.current?.click()}
                      className="border border-dashed border-slate-300 hover:border-[#1E3A8A]/50 hover:bg-slate-50 rounded-xl p-3 flex items-center justify-between gap-3 cursor-pointer transition"
                    >
                      <div className="flex items-center gap-2.5 text-xs">
                        {form.kycDocument?.fileName ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : (
                          <UploadCloud className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        <span className="font-medium text-slate-700">
                          {form.kycDocument?.fileName
                            ? `Attached KYC: ${form.kycDocument.fileName}`
                            : 'Upload KYC / GST / Udyam Certificate (PDF, JPG, PNG max 2MB)'}
                        </span>
                      </div>
                      {form.kycDocument?.dataUrl && (
                        <a
                          href={form.kycDocument.dataUrl}
                          download={form.kycDocument.fileName || 'kyc-document'}
                          onClick={(e) => e.stopPropagation()}
                          className="text-xs font-semibold text-[#1E3A8A] hover:underline shrink-0"
                        >
                          Download
                        </a>
                      )}
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-semibold text-slate-700">Date of Birth</label>
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.dobApplicable}
                          onChange={(e) => updateField('dobApplicable', e.target.checked)}
                          className="rounded border-slate-300 text-[#1E3A8A]"
                        />{' '}
                        Applicable
                      </label>
                    </div>
                    <input
                      type="date"
                      disabled={!form.dobApplicable}
                      value={form.dob}
                      onChange={(e) => updateField('dob', e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs disabled:bg-slate-100 disabled:text-slate-400"
                    />
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-semibold text-slate-700">Anniversary</label>
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.anniversaryApplicable}
                          onChange={(e) => updateField('anniversaryApplicable', e.target.checked)}
                          className="rounded border-slate-300 text-[#1E3A8A]"
                        />{' '}
                        Applicable
                      </label>
                    </div>
                    <input
                      type="date"
                      disabled={!form.anniversaryApplicable}
                      value={form.anniversary}
                      onChange={(e) => updateField('anniversary', e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs disabled:bg-slate-100 disabled:text-slate-400"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Remark / Internal Note</label>
                    <textarea
                      rows={3}
                      value={form.remark}
                      onChange={(e) => updateField('remark', e.target.value)}
                      placeholder="Add internal notes, transport preferences, quality remarks..."
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                </div>
              </section>
            </div>
          </div>
        )}

        {/* ==================== TAB 2: ACCOUNTS ==================== */}
        {activeTab === 'Accounts' && (
          <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-bold text-slate-900 text-base">
                {labelSingular} Ledger & Accounts Statement
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowPaymentModal(true)}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl transition"
                >
                  <Plus className="w-3.5 h-3.5" /> {isSupplier ? 'Record Payout' : 'Receive Payment'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAdjustmentModal(true)}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 bg-[#1E3A8A] hover:bg-[#1D4ED8] text-white text-xs font-semibold rounded-xl transition"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Adjustment
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const query = new URLSearchParams();
                    if (fromDate) query.set('from', fromDate);
                    if (toDate) query.set('to', toDate);
                    window.open(`/print/ledger/${entityType}/${partyId}?${query.toString()}`, '_blank');
                  }}
                  className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold rounded-xl transition"
                >
                  Print Ledger
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-xs text-slate-500">Current Balance</div>
                <div className={`text-xl font-extrabold mt-1 ${balanceDisplay.colorClass}`}>{balanceDisplay.text}</div>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-xs text-slate-500">{isSupplier ? 'Total Purchased' : 'Total Billed'}</div>
                <div className="text-xl font-extrabold text-slate-900 mt-1">
                  ₹{bills.reduce((acc, b) => acc + (b.grandTotal || 0), 0).toFixed(2)}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-xs text-slate-500">{isSupplier ? 'Total Paid' : 'Total Received'}</div>
                <div className="text-xl font-extrabold text-emerald-600 mt-1">
                  ₹
                  {bills
                    .reduce((acc, b) => acc + ((isSupplier ? b.amountPaid : b.amountReceived) || 0), 0)
                    .toFixed(2)}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 p-3 bg-slate-50 border border-slate-200 rounded-xl">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-600 uppercase">From</span>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 bg-white"
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-600 uppercase">To</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 bg-white"
                />
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-900 text-white text-xs uppercase">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Particulars</th>
                    <th className="px-4 py-3">Vch Type</th>
                    <th className="px-4 py-3 text-right">Debit</th>
                    <th className="px-4 py-3 text-right">Credit</th>
                    <th className="px-4 py-3 text-right">Balance</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(() => {
                    const sortedLedger = [...ledger].sort(
                      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
                    );
                    const txnsBeforeFromDate = fromDate
                      ? sortedLedger.filter((t) => new Date(t.date) < new Date(fromDate))
                      : [];
                    const displayTxns = sortedLedger.filter((t) => {
                      if (fromDate && new Date(t.date) < new Date(fromDate)) return false;
                      if (toDate && new Date(t.date) > new Date(toDate)) return false;
                      return true;
                    });
                    const initialOpening =
                      form.balanceType === 'Credit'
                        ? -Math.abs(form.openingBalance)
                        : Math.abs(form.openingBalance);
                    const priorTxns = txnsBeforeFromDate.sort(
                      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
                    );
                    let currentBal =
                      priorTxns.length > 0 && priorTxns[priorTxns.length - 1].closingBalance !== undefined
                        ? priorTxns[priorTxns.length - 1].closingBalance
                        : initialOpening +
                          txnsBeforeFromDate.reduce((acc, t) => acc + (t.debit || 0) - (t.credit || 0), 0);
                    let periodDr = 0;
                    let periodCr = 0;

                    const formatBal = (b: number | undefined) => {
                      if (b === undefined || b === 0) return <span className="text-slate-600 font-bold">0.00</span>;
                      const res = formatAccountingBalance(b, entityType);
                      return <span className={`font-bold ${res.colorClass}`}>{res.text}</span>;
                    };

                    return (
                      <>
                        <tr className="bg-slate-50/80 font-semibold">
                          <td className="px-4 py-3 text-slate-600" />
                          <td className="px-4 py-3 text-slate-900" colSpan={4}>
                            Opening Balance
                          </td>
                          <td className="px-4 py-3 text-right">{formatBal(currentBal)}</td>
                          <td />
                        </tr>
                        {displayTxns.map((txn, idx) => {
                          if (txn.closingBalance !== undefined) currentBal = txn.closingBalance;
                          else currentBal = currentBal + (txn.debit || 0) - (txn.credit || 0);
                          periodDr += txn.debit || 0;
                          periodCr += txn.credit || 0;

                          let vchType = txn.referenceType || 'Journal';
                          if (txn.referenceType === 'Purchase Bill') vchType = 'Purchases';
                          else if (txn.referenceType === 'Invoice') vchType = 'Sales';
                          else if (txn.referenceType === 'Payment') vchType = 'Receipt';

                          const billHref = getBillHref(txn);
                          return (
                            <tr
                              key={txn._id || idx}
                              className={`hover:bg-slate-50 transition group/row ${billHref ? 'cursor-pointer' : ''}`}
                              onClick={() => billHref && router.push(billHref)}
                            >
                              <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                                {new Date(txn.date).toLocaleDateString('en-IN', {
                                  day: '2-digit',
                                  month: 'short',
                                  year: '2-digit',
                                })}
                              </td>
                              <td className="px-4 py-3 text-slate-900">
                                {billHref ? (
                                  <Link
                                    href={billHref}
                                    onClick={(e) => e.stopPropagation()}
                                    className="text-indigo-600 hover:underline font-medium"
                                  >
                                    {txn.description}
                                  </Link>
                                ) : (
                                  txn.description
                                )}
                              </td>
                              <td className="px-4 py-3 text-slate-600">{vchType}</td>
                              <td className="px-4 py-3 text-right text-slate-600">
                                {txn.debit > 0 ? txn.debit.toFixed(2) : ''}
                              </td>
                              <td className="px-4 py-3 text-right text-slate-600">
                                {txn.credit > 0 ? txn.credit.toFixed(2) : ''}
                              </td>
                              <td className="px-4 py-3 text-right">{formatBal(currentBal)}</td>
                              <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                                {['Payment', 'Adjustment'].includes(txn.referenceType) && (
                                  <div className="flex justify-end gap-2 opacity-0 group-hover/row:opacity-100 transition-opacity">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditForm({
                                          id: txn._id,
                                          amount: (txn.debit || txn.credit).toString(),
                                          date: new Date(txn.date).toISOString().split('T')[0],
                                          description: txn.description,
                                        });
                                        setShowEditModal(true);
                                      }}
                                      className="text-blue-500 hover:text-blue-700"
                                      title="Edit"
                                    >
                                      <Edit className="w-4 h-4" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteEntry(txn._id)}
                                      className="text-red-500 hover:text-red-700"
                                      title="Delete"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                        <tr className="bg-slate-50/80 font-bold border-t-2 border-slate-200">
                          <td className="px-4 py-3.5 text-slate-800" colSpan={3}>
                            Closing Balance
                          </td>
                          <td className="px-4 py-3.5 text-right">{periodDr.toFixed(2)}</td>
                          <td className="px-4 py-3.5 text-right">{periodCr.toFixed(2)}</td>
                          <td className="px-4 py-3.5 text-right">{formatBal(currentBal)}</td>
                          <td />
                        </tr>
                      </>
                    );
                  })()}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ==================== TAB 3: PAYMENT HISTORY ==================== */}
        {activeTab === 'Payment History' && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-slate-900">Payment History</h3>
              <button
                type="button"
                onClick={() => setShowPaymentModal(true)}
                className="flex items-center gap-1.5 px-3.5 py-1.5 bg-[#1E3A8A] text-white text-xs font-semibold rounded-xl"
              >
                <Plus className="w-3.5 h-3.5" /> Record Payment
              </button>
            </div>
            {paymentTxns.length > 0 ? (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                    <tr>
                      <th className="px-4 py-3 border-b border-slate-200">Date</th>
                      <th className="px-4 py-3 border-b border-slate-200">Description</th>
                      <th className="px-4 py-3 border-b border-slate-200">Ref / Txn ID</th>
                      <th className="px-4 py-3 border-b border-slate-200 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {paymentTxns.map((txn: any) => (
                      <tr key={txn._id} className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          {new Date(txn.date).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: '2-digit',
                          })}
                        </td>
                        <td className="px-4 py-3 text-slate-800">{txn.description}</td>
                        <td className="px-4 py-3 text-blue-600 font-mono">{txn.referenceId || '—'}</td>
                        <td className="px-4 py-3 text-right font-bold text-emerald-600">
                          ₹{((isSupplier ? txn.debit : txn.credit) || 0).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="py-12 text-center">
                <Receipt className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                <h3 className="font-bold text-slate-800">No Payment History</h3>
                <p className="text-xs text-slate-500 mt-1">
                  NEFT, RTGS, UPI, and Cash settlements for this {labelSingular.toLowerCase()} will appear here.
                </p>
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 4: PURCHASE BILLS / INVOICES ==================== */}
        {(activeTab === 'Purchase Bills' || activeTab === 'Invoices') && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6">
            <h3 className="font-bold text-slate-900 mb-4">
              {isSupplier ? 'Supplier Purchase Bills' : 'Customer Invoices'}
            </h3>
            {bills.length > 0 ? (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                    <tr>
                      <th className="px-4 py-3 border-b border-slate-200">
                        {isSupplier ? 'Purchase Bill No' : 'Invoice No'}
                      </th>
                      <th className="px-4 py-3 border-b border-slate-200">Date</th>
                      <th className="px-4 py-3 border-b border-slate-200">Items</th>
                      <th className="px-4 py-3 border-b border-slate-200">Status</th>
                      <th className="px-4 py-3 border-b border-slate-200 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {bills.map((bill: any) => {
                      const href = isSupplier
                        ? `/dashboard/purchases/${bill._id}/edit`
                        : `/dashboard/sales/${bill._id}/edit`;
                      return (
                        <tr key={bill._id} className="hover:bg-slate-50 cursor-pointer" onClick={() => router.push(href)}>
                          <td className="px-4 py-3 font-mono">
                            <Link
                              href={href}
                              onClick={(e) => e.stopPropagation()}
                              className="text-blue-600 hover:underline font-semibold"
                            >
                              {isSupplier ? bill.billNumber : bill.invoiceNumber}
                            </Link>
                          </td>
                          <td className="px-4 py-3">
                            {new Date(isSupplier ? bill.billDate : bill.invoiceDate).toLocaleDateString('en-IN')}
                          </td>
                          <td className="px-4 py-3">{bill.lineItems?.length || 0}</td>
                          <td className="px-4 py-3">
                            <span
                              className={`px-2 py-1 text-[10px] rounded-full font-bold uppercase ${
                                bill.status === 'paid'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : bill.status === 'partial'
                                    ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                    : 'bg-red-50 text-red-700 border border-red-200'
                              }`}
                            >
                              {bill.status === 'received' ? 'unpaid' : bill.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-bold text-slate-900">
                            ₹{bill.grandTotal?.toFixed(2) || '0.00'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="py-12 text-center">
                <FileText className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                <h3 className="font-bold text-slate-800">
                  No {isSupplier ? 'Purchase Bills' : 'Invoices'} Found
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Transactions recorded for {form.name} will show here.
                </p>
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 5: PURCHASE ORDERS / QUOTATIONS ==================== */}
        {(activeTab === 'Purchase Orders' || activeTab === 'Quotations') && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-slate-900">
                {isSupplier ? 'Purchase Orders' : 'Quotations'}
              </h3>
              <button
                type="button"
                onClick={() =>
                  router.push(
                    isSupplier
                      ? `/dashboard/purchases/orders/new?supplier=${partyId}`
                      : `/dashboard/quotations/new?customer=${partyId}`,
                  )
                }
                className="px-3.5 py-1.5 rounded-xl bg-[#1E3A8A] text-white text-xs font-semibold"
              >
                + {isSupplier ? 'Create Purchase Order' : 'Create Quotation'}
              </button>
            </div>
            {ordersOrQuotes.length > 0 ? (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                    <tr>
                      <th className="px-4 py-3 border-b border-slate-200">Number</th>
                      <th className="px-4 py-3 border-b border-slate-200">Date</th>
                      <th className="px-4 py-3 border-b border-slate-200">Status</th>
                      <th className="px-4 py-3 border-b border-slate-200 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {ordersOrQuotes.map((doc: any) => {
                      const href = isSupplier
                        ? `/dashboard/purchases/orders/${doc._id}/edit`
                        : `/dashboard/quotations/${doc._id}/edit`;
                      return (
                        <tr key={doc._id} className="hover:bg-slate-50 cursor-pointer" onClick={() => router.push(href)}>
                          <td className="px-4 py-3 font-mono font-semibold text-blue-600">
                            {isSupplier ? doc.orderNumber : doc.quotationNumber}
                          </td>
                          <td className="px-4 py-3">
                            {new Date(isSupplier ? doc.orderDate || doc.createdAt : doc.quotationDate || doc.createdAt).toLocaleDateString('en-IN')}
                          </td>
                          <td className="px-4 py-3 uppercase text-xs font-semibold text-slate-700">{doc.status}</td>
                          <td className="px-4 py-3 text-right font-bold">₹{(doc.grandTotal || 0).toFixed(2)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="py-12 text-center">
                <ClipboardList className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                <h3 className="font-bold text-slate-800">
                  No {isSupplier ? 'Purchase Orders' : 'Quotations'}
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Create a new {isSupplier ? 'PO' : 'quotation'} for {form.name} to track it here.
                </p>
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 6: CHEQUE / CASH ALERTS ==================== */}
        {activeTab === 'Cheque / Cash Alerts' && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <h3 className="font-bold text-slate-900">Pending Payables / Receivables & Compliance Alerts</h3>
            {showMsme43bhWarning && (
              <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <strong>MSME Section 43B(h) Compliance Alert:</strong> {form.name} is registered as{' '}
                  <strong>{form.msmeCategory}</strong> ({form.udyamNo || 'UDYAM'}) with Credit Days set to{' '}
                  <strong>{form.creditDays} days</strong> (&gt; 45-day statutory limit).
                </div>
              </div>
            )}
            {unpaidAlerts.length > 0 ? (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                    <tr>
                      <th className="px-4 py-3 border-b border-slate-200">Document No</th>
                      <th className="px-4 py-3 border-b border-slate-200">Due Date</th>
                      <th className="px-4 py-3 border-b border-slate-200 text-right">Pending Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {unpaidAlerts.map((b: any) => {
                      const bal = isSupplier
                        ? (b.balance ?? b.grandTotal - (b.amountPaid || 0))
                        : (b.balance ?? b.grandTotal - (b.amountReceived || 0));
                      return (
                        <tr key={b._id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 font-mono font-semibold text-blue-600">
                            {isSupplier ? b.billNumber : b.invoiceNumber}
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            {b.dueDate ? new Date(b.dueDate).toLocaleDateString('en-IN') : 'Immediate'}
                          </td>
                          <td className="px-4 py-3 text-right font-bold text-rose-600">₹{Number(bal).toFixed(2)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              !showMsme43bhWarning && (
                <div className="py-10 text-center">
                  <BellRing className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                  <h3 className="font-bold text-slate-800">No Cheque / Cash Alerts</h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Pending due bills, post-dated cheques, and MSME 43B(h) due alerts will show here.
                  </p>
                </div>
              )
            )}
          </div>
        )}
      </main>

      {/* ==================== DELETE CONFIRMATION MODAL ==================== */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900">Delete {labelSingular} Account?</h3>
                <p className="text-xs text-slate-500">
                  This will remove <strong>{form.name} (#{shortId})</strong> from active {labelSingular.toLowerCase()}s.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteConfirm}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                {deleting ? 'Deleting...' : 'Yes, Delete Account'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Payment Modal */}
      {showPaymentModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                {isSupplier ? 'Record Payment' : 'Receive Payment'}
              </h2>
              <button
                type="button"
                onClick={() => setShowPaymentModal(false)}
                className="p-2 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="erp-label">Amount (₹)</label>
                <input
                  type="number"
                  value={paymentForm.amount}
                  onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                  className="erp-input w-full"
                  placeholder="0.00"
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="erp-label">Payment Mode</label>
                  <select
                    value={paymentForm.mode}
                    onChange={(e) => setPaymentForm({ ...paymentForm, mode: e.target.value })}
                    className="erp-input w-full"
                  >
                    <option>Cash</option>
                    <option>UPI</option>
                    <option>Bank Transfer</option>
                    <option>Cheque</option>
                    <option>NEFT</option>
                    <option>RTGS</option>
                  </select>
                </div>
                <div>
                  <label className="erp-label">Date</label>
                  <input
                    type="date"
                    value={paymentForm.date}
                    onChange={(e) => setPaymentForm({ ...paymentForm, date: e.target.value })}
                    className="erp-input w-full"
                  />
                </div>
                {['Bank Transfer', 'UPI', 'Cheque', 'NEFT', 'RTGS'].includes(paymentForm.mode) && (
                  <div className="col-span-1 md:col-span-2">
                    <label className="erp-label">
                      Select Bank Account <span className="text-red-500">*</span>
                    </label>
                    <select
                      value={paymentForm.bankId}
                      onChange={(e) => setPaymentForm({ ...paymentForm, bankId: e.target.value })}
                      className="erp-input w-full"
                    >
                      <option value="">-- Select Bank --</option>
                      {banks.map((b) => (
                        <option key={b._id} value={b._id}>
                          {b.name} {b.accountNumber ? `(${b.accountNumber})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
              <div>
                <label className="erp-label">Reference No. (Cheque / UTR)</label>
                <input
                  type="text"
                  value={paymentForm.referenceNo}
                  onChange={(e) => setPaymentForm({ ...paymentForm, referenceNo: e.target.value })}
                  className="erp-input w-full"
                  placeholder="Optional"
                />
              </div>
              <div>
                <label className="erp-label">Narration / Notes</label>
                <textarea
                  value={paymentForm.notes}
                  onChange={(e) => setPaymentForm({ ...paymentForm, notes: e.target.value })}
                  className="erp-input w-full h-20 resize-none"
                  placeholder="Enter ledger narration..."
                />
              </div>
            </div>
            <div className="p-6 bg-slate-50 border-t border-slate-100 flex justify-end gap-3 rounded-b-2xl">
              <button
                type="button"
                onClick={() => setShowPaymentModal(false)}
                className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-200 rounded-lg transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handlePaymentSubmit}
                className="px-4 py-2 text-sm font-medium text-white bg-[#1E3A8A] hover:bg-[#1D4ED8] rounded-lg transition shadow-sm"
              >
                Record Payment
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Adjustment Modal */}
      {showAdjustmentModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Add Manual Adjustment</h2>
              <button
                type="button"
                onClick={() => setShowAdjustmentModal(false)}
                className="p-2 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-slate-700">Type</label>
                <div className="flex gap-4 items-center h-[42px]">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      checked={adjustmentForm.type === 'Debit'}
                      onChange={() => setAdjustmentForm({ ...adjustmentForm, type: 'Debit' })}
                      className="accent-blue-600 w-4 h-4"
                    />{' '}
                    Debit (+)
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      checked={adjustmentForm.type === 'Credit'}
                      onChange={() => setAdjustmentForm({ ...adjustmentForm, type: 'Credit' })}
                      className="accent-blue-600 w-4 h-4"
                    />{' '}
                    Credit (-)
                  </label>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-slate-700">Date</label>
                  <input
                    type="date"
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm"
                    value={adjustmentForm.date}
                    onChange={(e) => setAdjustmentForm({ ...adjustmentForm, date: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-slate-700">Amount</label>
                  <input
                    type="number"
                    placeholder="0.00"
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm"
                    value={adjustmentForm.amount}
                    onChange={(e) => setAdjustmentForm({ ...adjustmentForm, amount: e.target.value })}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-slate-700">Particulars / Notes</label>
                <input
                  placeholder="E.g., Opening Balance Correction"
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm"
                  value={adjustmentForm.description}
                  onChange={(e) => setAdjustmentForm({ ...adjustmentForm, description: e.target.value })}
                />
              </div>
            </div>
            <div className="p-6 bg-slate-50 border-t border-slate-100 flex justify-end gap-3 rounded-b-2xl">
              <button
                type="button"
                onClick={() => setShowAdjustmentModal(false)}
                className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-200 rounded-lg transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleAdjustmentSubmit}
                className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition shadow-sm"
              >
                Save Adjustment
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Ledger Entry Modal */}
      {showEditModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Edit Ledger Entry</h2>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="p-2 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-slate-700">Date</label>
                  <input
                    type="date"
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm"
                    value={editForm.date}
                    onChange={(e) => setEditForm({ ...editForm, date: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-slate-700">Amount</label>
                  <input
                    type="number"
                    placeholder="0.00"
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm"
                    value={editForm.amount}
                    onChange={(e) => setEditForm({ ...editForm, amount: e.target.value })}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-slate-700">Particulars / Notes</label>
                <input
                  placeholder="Description"
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm"
                  value={editForm.description}
                  onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                />
              </div>
            </div>
            <div className="p-6 bg-slate-50 border-t border-slate-100 flex justify-end gap-3 rounded-b-2xl">
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-200 rounded-lg transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleEditSubmit}
                className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition shadow-sm"
              >
                Save Changes
              </button>
            </div>
          </div>

      <EmailShareModal
        docType="ledger"
        documentSummary={null}
        ledgerPayload={emailPartyTarget}
        onClose={() => setEmailPartyTarget(null)}
      />
        </div>
      )}
    </div>
  );
}
