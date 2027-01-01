'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import Topbar from '../layout/Topbar';
import {
  customersApi,
  invoicesApi,
  quotationsApi,
  estimationsApi,
  accountsApi,
  quotationConversionApi,
  UPI_APP_OPTIONS,
} from '../../lib/erp-api';
import { formatAccountingBalance } from '@/lib/utils';
import { getBillHref } from '../../lib/report-utils';
import { buildLedgerWhatsAppMessage, formatWaPhone } from '../../lib/whatsappTemplates';
import EmailShareModal, { LedgerEmailPayload } from '../sales/EmailShareModal';
import {
  PartyFormState,
  INDIAN_GST_STATES,
  COUNTRY_CODES,
  CUSTOMER_CATEGORIES,
  CUSTOMER_TYPES,
  SALESPERSON_PRESETS,
  PRICE_CATEGORIES,
  GST_TYPES,
  TDS_SECTIONS,
  DOCUMENT_TYPES,
  IFSC_REGEX,
  UDYAM_REGEX,
  createEmptyPartyForm,
  mapPartyToForm,
  buildPartyPayload,
  parseGstinDetails,
  formatUdyamNumber,
  getStateByCode,
  inferPriceCategoryFromCustomerType,
} from '../../lib/partyUtils';
import {
  CustomerMeasurement,
  MeasurementHistorySidebarCard,
  AddMeasurementModal,
  ViewMeasurementModal,
  RoomThumbnailSVG,
} from './CustomerMeasurementCards';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  CreditCard,
  Edit,
  ExternalLink,
  FilePlus,
  FileText,
  History,
  Info,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  Printer,
  Receipt,
  Ruler,
  Save,
  Search,
  ShieldCheck,
  ShoppingCart,
  Trash2,
  UploadCloud,
  User as UserIcon,
  Users,
  Wallet,
  X,
  AlertTriangle,
  Landmark,
} from 'lucide-react';
import toast from 'react-hot-toast';

type TabKey =
  | 'profile'
  | 'address'
  | 'ledger'
  | 'sales'
  | 'quotations'
  | 'payments'
  | 'measurements'
  | 'activity';

interface CustomerManagementWorkspaceProps {
  mode: 'new' | 'edit';
  customerId?: string;
}

const fmtINR = (val: number) => {
  const n = Math.round((Number(val) || 0) * 100) / 100;
  return '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
};

export default function CustomerManagementWorkspace({
  mode,
  customerId = '',
}: CustomerManagementWorkspaceProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isReadOnly = mode === 'edit' && searchParams.get('mode') === 'view';
  const isNew = mode === 'new';

  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<TabKey>('profile');
  const [form, setForm] = useState<PartyFormState>(() => {
    const empty = createEmptyPartyForm('customer');
    return {
      ...empty,
      category: '',
      customerType: '',
      salesperson: '',
      creditLimit: 50000,
    };
  });
  const [initialSnapshot, setInitialSnapshot] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);

  // Live ERP Data
  const [ledger, setLedger] = useState<any[]>([]);
  const [currentBalance, setCurrentBalance] = useState<number>(0);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [quotations, setQuotations] = useState<any[]>([]);
  const [estimations, setEstimations] = useState<any[]>([]);
  const [measurements, setMeasurements] = useState<CustomerMeasurement[]>([]);
  const [savedActivities, setSavedActivities] = useState<any[]>([]);
  const [banks, setBanks] = useState<any[]>([]);
  const [salespeople, setSalespeople] = useState<string[]>(SALESPERSON_PRESETS);

  // Directory Switcher Modal
  const [showDirectoryModal, setShowDirectoryModal] = useState(false);
  const [directoryCustomers, setDirectoryCustomers] = useState<any[]>([]);
  const [directorySearch, setDirectorySearch] = useState('');
  const [loadingDirectory, setLoadingDirectory] = useState(false);

  // Ledger Date Filter & Modals (preserving exact BizERP Ledger functionality)
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paymentForm, setPaymentForm] = useState({
    amount: '',
    paymentMode: 'Cash',
    date: new Date().toISOString().split('T')[0],
    referenceNo: '',
    upiApp: 'Shop QR',
    bankId: '',
    notes: '',
  });
  const [showAdjustmentModal, setShowAdjustmentModal] = useState(false);
  const [adjustmentForm, setAdjustmentForm] = useState({
    type: 'Debit',
    amount: '',
    date: new Date().toISOString().split('T')[0],
    description: '',
  });
  const [showEditLedgerModal, setShowEditLedgerModal] = useState(false);
  const [editLedgerForm, setEditLedgerForm] = useState({
    id: '',
    amount: '',
    date: '',
    description: '',
  });

  // Credit Limit, Measurement & Discard/Delete Modals
  const [showCreditModal, setShowCreditModal] = useState(false);
  const [creditDraft, setCreditDraft] = useState({
    creditLimit: 50000,
    creditDays: 30,
    creditAllowed: true,
  });
  const [showAddMeasurementModal, setShowAddMeasurementModal] = useState(false);
  const [viewingMeasurement, setViewingMeasurement] = useState<CustomerMeasurement | null>(null);
  const [showDiscardModal, setShowDiscardModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [emailLedgerTarget, setEmailLedgerTarget] = useState<LedgerEmailPayload | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [errors, setErrors] = useState<Record<string, boolean>>({});
  const [showStateDropdown, setShowStateDropdown] = useState(false);
  const [stateTypingFilter, setStateTypingFilter] = useState(false);
  const stateWrapperRef = useRef<HTMLDivElement>(null);
  const kycInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleOutsideClick = (ev: MouseEvent) => {
      if (stateWrapperRef.current && !stateWrapperRef.current.contains(ev.target as Node)) {
        setShowStateDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const isDirty = useMemo(() => {
    if (!initialSnapshot) {
      return isNew && Boolean(form.name.trim() || form.mobile.trim() || form.email.trim());
    }
    return JSON.stringify({ form, photo }) !== initialSnapshot;
  }, [form, photo, initialSnapshot, isNew]);

  const refreshLedger = useCallback(async () => {
    if (!customerId || isNew) return;
    try {
      const res = await customersApi.getLedger(customerId);
      setLedger(res.data?.ledger || []);
      setCurrentBalance(Number(res.data?.currentBalance) || 0);
    } catch {
      /* ignore background refresh error */
    }
  }, [customerId, isNew]);

  useEffect(() => {
    // Load bank accounts and salespersons in background
    accountsApi
      .list({ type: 'Bank' })
      .then((res) => setBanks(res.accounts || res.data?.accounts || []))
      .catch(() => {});

    quotationConversionApi
      .report()
      .then((res: any) => {
        const list = res?.data?.filterOptions?.salespersons || [];
        if (Array.isArray(list) && list.length > 0) {
          setSalespeople(Array.from(new Set([...SALESPERSON_PRESETS, ...list.filter(Boolean)])));
        }
      })
      .catch(() => {});

    if (isNew || !customerId) {
      const empty = createEmptyPartyForm('customer');
      const init = {
        ...empty,
        category: '',
        customerType: '',
        salesperson: '',
        creditLimit: 50000,
      };
      setForm(init);
      setInitialSnapshot(JSON.stringify({ form: init, photo: null }));
      setLoading(false);
      return;
    }

    const loadAll = async () => {
      setLoading(true);
      try {
        const { data } = await customersApi.get(customerId);
        const record = data?.customer;
        if (!record) throw new Error('Customer not found');
        const mapped = mapPartyToForm(record, 'customer');
        setForm(mapped);
        setPhoto(record.photo || null);
        setMeasurements(Array.isArray(record.measurements) ? record.measurements : []);
        setSavedActivities(Array.isArray(record.activities) ? record.activities : []);
        setCurrentBalance(Number(record.currentBalance) || 0);
        setCreditDraft({
          creditLimit: Number(record.creditLimit) || 0,
          creditDays: Number(record.creditDays) || 30,
          creditAllowed: Boolean(record.creditAllowed || (record.creditLimit || 0) > 0),
        });
        setInitialSnapshot(JSON.stringify({ form: mapped, photo: record.photo || null }));
      } catch {
        toast.error('Failed to load customer');
        router.push('/dashboard/customers');
        return;
      } finally {
        setLoading(false);
      }
    };

    loadAll();
    refreshLedger();

    invoicesApi
      .list({ customerId, limit: 1000 })
      .then((res) => {
        const all = res.data?.invoices || [];
        setInvoices(
          all.filter((inv: any) => String(inv.customerId?._id || inv.customerId || '') === String(customerId))
        );
      })
      .catch(() => {});

    quotationsApi
      .getAll({ customerId })
      .then((res) => {
        const all = res?.quotations || [];
        setQuotations(
          all.filter((q: any) => String(q.customerId?._id || q.customerId || '') === String(customerId))
        );
      })
      .catch(() => {});

    estimationsApi
      .list({ customerId, limit: 200 })
      .then((res) => {
        const all = res.data?.estimations || [];
        setEstimations(
          all.filter((e: any) => String(e.customerId?._id || e.customerId || '') === String(customerId))
        );
      })
      .catch(() => {});
  }, [customerId, isNew, refreshLedger, router]);

  const openDirectory = async () => {
    setShowDirectoryModal(true);
    setLoadingDirectory(true);
    try {
      const { data } = await customersApi.list({ limit: 100 });
      setDirectoryCustomers(data?.customers || []);
    } catch {
      toast.error('Failed to load customer directory');
    } finally {
      setLoadingDirectory(false);
    }
  };

  const updateField = <K extends keyof PartyFormState>(key: K, value: PartyFormState[K]) => {
    setForm((prev) => {
      const next: PartyFormState = { ...prev, [key]: value };
      if (key === 'customerType') {
        const inferred = inferPriceCategoryFromCustomerType(String(value || ''));
        if (inferred) next.priceCategory = inferred;
      } else if (key === 'category' && prev.priceCategory !== 'Custom') {
        const inferred = inferPriceCategoryFromCustomerType(String(value || ''));
        if (inferred && (inferred === 'Wholesale' || !prev.priceCategory)) {
          next.priceCategory = inferred;
        }
      }
      return next;
    });
    if (key === 'name' || key === 'mobile') {
      setErrors((prev) => ({ ...prev, [key]: false }));
    }
  };

  const handleGstinChange = (raw: string) => {
    const parsed = parseGstinDetails(raw);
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
      toast.success(`Auto-filled State (${parsed.stateCode}) & PAN (${parsed.pan}) from GSTIN`);
    }
  };

  const handleStateSelect = (code: string) => {
    const st = getStateByCode(code);
    setForm((prev) => ({ ...prev, stateCode: st?.code || '', state: st?.name || '' }));
    setStateTypingFilter(false);
    setShowStateDropdown(false);
  };

  const handleStateInputChange = (raw: string) => {
    const q = raw.trim().toLowerCase();
    const exactMatch = INDIAN_GST_STATES.find(
      (s) => s.name.toLowerCase() === q || `${s.code} - ${s.name}`.toLowerCase() === q
    );
    setForm((prev) => ({
      ...prev,
      state: exactMatch ? exactMatch.name : raw,
      stateCode: exactMatch ? exactMatch.code : '',
    }));
    setStateTypingFilter(true);
    if (!showStateDropdown) setShowStateDropdown(true);
  };

  const filteredStates = useMemo(() => {
    if (!stateTypingFilter) return INDIAN_GST_STATES;
    const q = (form.state || '').trim().toLowerCase();
    if (!q) return INDIAN_GST_STATES;
    return INDIAN_GST_STATES.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.code.includes(q) ||
        `${s.code} - ${s.name}`.toLowerCase().includes(q)
    );
  }, [form.state, stateTypingFilter]);

  const handleKycUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error('KYC file must be smaller than 2MB');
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

  const handleSave = async () => {
    if (isReadOnly) return;
    const nameTrim = form.name.trim();
    const mobileTrim = form.mobile.trim();
    if (!nameTrim || !mobileTrim) {
      setErrors({ name: !nameTrim, mobile: !mobileTrim });
      setActiveTab('profile');
      toast.error('Customer Name and Mobile Number are required');
      return;
    }
    if (!/^\d{10}$/.test(mobileTrim)) {
      setErrors({ mobile: true });
      setActiveTab('profile');
      toast.error('Mobile Number must be exactly 10 digits');
      return;
    }

    setSaving(true);
    try {
      const payloadForm: PartyFormState = {
        ...form,
        category: form.category || 'Regular',
        customerType: form.customerType || 'Retailer',
      };
      const payload = buildPartyPayload(payloadForm, photo, 'customer', !isNew);

      if (isNew) {
        const { data } = await customersApi.create(payload);
        const created = data?.customer;
        toast.success(`Customer ${created?.name || nameTrim} created!`);
        if (created?._id) {
          router.push(`/dashboard/customers/${created._id}`);
        } else {
          router.push('/dashboard/customers');
        }
      } else {
        const nowStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
        const nextActivities = [
          { title: 'Profile Updated', meta: `${nowStr} - by Staff`, color: 'gold' },
          ...savedActivities.slice(0, 19),
        ];
        await customersApi.update(customerId, { ...payload, activities: nextActivities });
        setSavedActivities(nextActivities);
        setInitialSnapshot(JSON.stringify({ form: payloadForm, photo }));
        toast.success(`Changes saved for ${nameTrim}`);
        refreshLedger();
      }
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Failed to save customer');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = () => {
    if (isNew || isReadOnly) return;
    const next = form.accountStatus === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
    updateField('accountStatus', next);
    toast(`Status set to ${next === 'ACTIVE' ? 'Active' : 'Inactive'} (Click Save Changes to persist)`, {
      icon: 'ℹ️',
    });
  };

  const handleApplyCreditLimit = async () => {
    const nextLimit = Math.max(0, Number(creditDraft.creditLimit) || 0);
    const nextDays = Math.max(0, Number(creditDraft.creditDays) || 30);
    const nextAllowed = creditDraft.creditAllowed || nextLimit > 0;
    setForm((prev) => ({
      ...prev,
      creditLimit: nextLimit,
      creditDays: nextDays,
      creditAllowed: nextAllowed,
    }));
    if (!isNew && customerId) {
      try {
        await customersApi.update(customerId, {
          creditLimit: nextLimit,
          creditDays: nextDays,
          creditAllowed: nextAllowed,
        });
        toast.success(`Credit limit updated to ${fmtINR(nextLimit)} (${nextDays} Days)`);
      } catch (e: any) {
        toast.error(e.response?.data?.message || 'Failed to update credit limit');
      }
    } else {
      toast.success(`Credit limit staged: ${fmtINR(nextLimit)}`);
    }
    setShowCreditModal(false);
  };

  const handlePaymentSubmit = async () => {
    if (isNew || !customerId) return;
    const amt = Number(paymentForm.amount) || 0;
    if (amt <= 0) return toast.error('Enter a valid payment amount');
    if (['Bank Transfer', 'UPI', 'Cheque', 'NEFT', 'RTGS'].includes(paymentForm.paymentMode) && !paymentForm.bankId) {
      return toast.error('Please select a bank account');
    }
    try {
      await customersApi.recordPayment(customerId, {
        amount: amt,
        paymentMode: paymentForm.paymentMode,
        date: paymentForm.date,
        referenceNo: paymentForm.referenceNo,
        utrNumber: paymentForm.paymentMode === 'UPI' ? paymentForm.referenceNo : undefined,
        upiApp: paymentForm.paymentMode === 'UPI' ? paymentForm.upiApp : undefined,
        bankId: paymentForm.bankId || undefined,
        notes: paymentForm.notes,
      });
      toast.success(`Payment of ${fmtINR(amt)} recorded!`);
      setShowPaymentModal(false);
      setPaymentForm({
        amount: '',
        paymentMode: 'Cash',
        date: new Date().toISOString().split('T')[0],
        referenceNo: '',
        upiApp: 'Shop QR',
        bankId: '',
        notes: '',
      });
      refreshLedger();
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Failed to record payment');
    }
  };

  const handleAdjustmentSubmit = async () => {
    if (isNew || !customerId) return;
    if (!adjustmentForm.amount) return toast.error('Enter amount');
    if (!adjustmentForm.description.trim()) return toast.error('Enter particulars');
    try {
      await customersApi.addAdjustment(customerId, adjustmentForm);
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
      toast.error(e.response?.data?.message || 'Failed to add adjustment');
    }
  };

  const handleEditLedgerSubmit = async () => {
    if (!editLedgerForm.amount) return toast.error('Enter amount');
    try {
      await customersApi.updateLedgerEntry(customerId, editLedgerForm.id, editLedgerForm);
      toast.success('Ledger entry updated');
      setShowEditLedgerModal(false);
      refreshLedger();
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Failed to update ledger entry');
    }
  };

  const handleDeleteLedgerEntry = async (entryId: string) => {
    if (!window.confirm('Delete this ledger entry? This cannot be undone.')) return;
    try {
      await customersApi.deleteLedgerEntry(customerId, entryId);
      toast.success('Ledger entry deleted');
      refreshLedger();
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Failed to delete entry');
    }
  };

  const handleAddMeasurement = async (m: CustomerMeasurement) => {
    if (isNew || !customerId) return;
    const todayStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    const nextMeasurements = [m, ...measurements];
    const nextActivities = [
      { title: 'Measurement Added', meta: `${todayStr} - by Staff`, color: 'blue' },
      ...savedActivities.slice(0, 19),
    ];
    try {
      await customersApi.update(customerId, { measurements: nextMeasurements, activities: nextActivities });
      setMeasurements(nextMeasurements);
      setSavedActivities(nextActivities);
      setShowAddMeasurementModal(false);
      toast.success(`Measurement "${m.title}" saved!`);
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Failed to save measurement');
    }
  };

  const handleDeleteCustomer = async () => {
    setDeleting(true);
    try {
      await customersApi.delete(customerId);
      toast.success('Customer deleted');
      router.push('/dashboard/customers');
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Failed to delete customer');
    } finally {
      setDeleting(false);
    }
  };

  // Financial KPIs computed directly from live BizERP data
  const totalSales = useMemo(
    () => invoices.filter((i) => i.status !== 'cancelled').reduce((s, i) => s + Number(i.grandTotal || 0), 0),
    [invoices]
  );
  const paymentCreditsFromLedger = useMemo(
    () =>
      ledger
        .filter((t) => t.referenceType === 'Payment' && Number(t.credit) > 0)
        .reduce((s, t) => s + Number(t.credit || 0), 0),
    [ledger]
  );
  const totalReceived = useMemo(() => {
    const invRec = invoices
      .filter((i) => i.status !== 'cancelled')
      .reduce((s, i) => s + Number(i.amountReceived || 0), 0);
    return Math.max(invRec, paymentCreditsFromLedger);
  }, [invoices, paymentCreditsFromLedger]);
  const outstandingAmount = isNew ? 0 : Math.max(0, Number(currentBalance) || 0);
  const creditLimitVal = Number(form.creditLimit) || 0;
  const availableCredit = Math.max(0, creditLimitVal - outstandingAmount);
  const pctCollected = totalSales > 0 ? Math.min(100, Math.round((totalReceived / totalSales) * 100)) : 0;
  const pctCreditUsed = creditLimitVal > 0 ? Math.min(100, Math.round((outstandingAmount / creditLimitVal) * 100)) : 0;

  const balanceDisplay = formatAccountingBalance(currentBalance, 'customer');
  const paymentTxns = useMemo(
    () => ledger.filter((t) => t.referenceType === 'Payment' && Number(t.credit) > 0),
    [ledger]
  );

  // Unified Measurement list: custom room measurements + real Estimation Book entries for this customer
  const unifiedMeasurements: CustomerMeasurement[] = useMemo(() => {
    const fromEstimations: CustomerMeasurement[] = estimations.map((est: any) => ({
      id: est.estimateNumber || String(est._id).slice(-6).toUpperCase(),
      title: `Estimation ${est.estimateNumber || ''}`.trim(),
      location: est.customerSnapshot?.address || [form.city, form.state].filter(Boolean).join(', ') || 'Site',
      date: est.estimateDate ? new Date(est.estimateDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—',
      status: est.status === 'converted' ? 'Installed' : 'Measured',
      theme: 'living',
      windows: `${(est.curtains?.length || 0) + (est.blinds?.length || 0) + (est.romanBlinds?.length || 0)} Area(s)`,
      fabric: `Total Est: ${fmtINR(est.grandTotal || 0)}`,
      notes: est.notes || 'Linked from BizERP Estimation Book.',
    }));
    return [...measurements, ...fromEstimations];
  }, [measurements, estimations, form.city, form.state]);

  // Unified Activity Timeline
  const unifiedActivities = useMemo(() => {
    if (isNew) return [];
    const list: Array<{ title: string; meta: string; color: string; ts: number }> = [];
    for (const a of savedActivities) {
      list.push({
        title: a.title,
        meta: a.meta || '',
        color: a.color || 'blue',
        ts: a.createdAt ? new Date(a.createdAt).getTime() : Date.now(),
      });
    }
    for (const t of ledger.slice(0, 8)) {
      const dt = t.date ? new Date(t.date) : new Date();
      const dStr = dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
      if (t.referenceType === 'Payment') {
        list.push({
          title: `Payment Received (${fmtINR(t.credit || 0)})`,
          meta: `${dStr} • ${t.description || 'Ledger Receipt'}`,
          color: 'green',
          ts: dt.getTime(),
        });
      } else if (t.referenceType === 'Invoice') {
        list.push({
          title: `Invoice Billed (${fmtINR(t.debit || 0)})`,
          meta: `${dStr} • ${t.description || ''}`,
          color: 'blue',
          ts: dt.getTime(),
        });
      }
    }
    for (const q of quotations.slice(0, 5)) {
      const dt = new Date(q.quotationDate || q.createdAt || Date.now());
      list.push({
        title: `Quotation ${q.quotationNumber} (${fmtINR(q.grandTotal || 0)})`,
        meta: `${dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })} • ${q.status || 'Active'}`,
        color: 'gold',
        ts: dt.getTime(),
      });
    }
    return list.sort((a, b) => b.ts - a.ts);
  }, [isNew, savedActivities, ledger, quotations]);

  const TABS: Array<{ id: TabKey; label: string; icon: React.ReactNode }> = [
    { id: 'profile', label: 'Profile', icon: <UserIcon className="w-4 h-4" /> },
    { id: 'address', label: 'Address & GST', icon: <MapPin className="w-4 h-4" /> },
    { id: 'ledger', label: 'Account & Ledger', icon: <BookOpen className="w-4 h-4" /> },
    { id: 'sales', label: 'Sales History', icon: <ShoppingCart className="w-4 h-4" /> },
    { id: 'quotations', label: 'Quotations', icon: <FileText className="w-4 h-4" /> },
    { id: 'payments', label: 'Payments', icon: <Wallet className="w-4 h-4" /> },
    { id: 'measurements', label: 'Measurements', icon: <Ruler className="w-4 h-4" /> },
    { id: 'activity', label: 'Activity Log', icon: <History className="w-4 h-4" /> },
  ];

  const gstParsed = parseGstinDetails(form.gstin);
  const shortCode = form.partyCode || (customerId ? customerId.slice(-6).toUpperCase() : 'NEW');
  const displayWhatsapp = form.sameWhatsapp ? form.mobile : (form.whatsappNumber || form.mobile);

  if (loading) {
    return (
      <div className="flex flex-col min-h-screen bg-[#F4F7FC]">
        <Topbar title={isNew ? 'Add New Customer' : 'Customer Edit'} />
        <div className="flex-1 flex items-center justify-center">
          <Loader2 className="w-9 h-9 animate-spin text-[#0E3D8C]" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-screen bg-[#F4F7FC] text-[#0F1D3A]">
      <Topbar
        title={isNew ? 'Add New Customer' : isReadOnly ? `View Customer - ${shortCode}` : `Customer Edit - ${shortCode}`}
      />

      <main className="flex-1 p-4 sm:p-6 space-y-5 max-w-[1600px] w-full mx-auto">
        {/* 1. PAGE ACTION HEADER */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => router.push('/dashboard/customers')}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-white hover:bg-[#F8FAFD] border border-[#CBD5E1] rounded-xl text-sm font-semibold text-[#0F1D3A] shadow-xs transition-all"
            >
              <ArrowLeft className="w-4 h-4 text-[#1E3A5F]" />
              <span>Back to Customer List</span>
            </button>

            <h1 className="text-xl sm:text-[23px] font-bold text-[#0F1D3A] tracking-tight">
              {isNew ? 'Add New Customer' : `Customer Edit - ${shortCode}`}
            </h1>

            {/* Quick Mode / Switcher Bar */}
            <div className="flex items-center bg-[#EEF3FB] p-1 rounded-xl border border-[#D4E0F3]">
              <button
                type="button"
                onClick={() => !isNew && router.push('/dashboard/customers/new')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all flex items-center gap-1 ${
                  isNew ? 'bg-[#0E3D8C] text-white shadow-xs' : 'text-[#334155] hover:text-[#0E3D8C]'
                }`}
              >
                <Plus className="w-3.5 h-3.5" /> New
              </button>
              <button
                type="button"
                onClick={openDirectory}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all flex items-center gap-1 ${
                  !isNew ? 'bg-[#0E3D8C] text-white shadow-xs' : 'text-[#334155] hover:text-[#0E3D8C]'
                }`}
              >
                <Users className="w-3.5 h-3.5" /> Switch Customer
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isNew ? (
              <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-semibold bg-[#DBEAFE] text-[#1D4ED8]">
                <span className="w-4 h-4 rounded-full bg-[#2563EB] text-white flex items-center justify-center">
                  <Plus className="w-2.5 h-2.5" />
                </span>
                New
              </span>
            ) : (
              <button
                type="button"
                disabled={isReadOnly}
                onClick={handleToggleStatus}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-semibold transition-all ${
                  form.accountStatus === 'ACTIVE'
                    ? 'bg-[#CCF5DC] text-[#146C34] hover:brightness-95'
                    : 'bg-[#FEE2E2] text-[#991B1B] hover:brightness-95'
                }`}
                title={isReadOnly ? undefined : 'Click to toggle Active / Inactive status'}
              >
                <span
                  className={`w-4 h-4 rounded-full text-white flex items-center justify-center ${
                    form.accountStatus === 'ACTIVE' ? 'bg-[#198754]' : 'bg-[#DC2626]'
                  }`}
                >
                  {form.accountStatus === 'ACTIVE' ? <Check className="w-2.5 h-2.5" /> : <X className="w-2.5 h-2.5" />}
                </span>
                <span>{form.accountStatus === 'ACTIVE' ? 'Active' : 'Inactive'}</span>
              </button>
            )}

            {!isReadOnly && (
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0E3D8C] hover:bg-[#0A2F6E] text-white rounded-xl text-sm font-semibold shadow-sm transition-all disabled:opacity-60"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>{isNew ? 'Save Customer' : 'Save Changes'}</span>
              </button>
            )}

            {!isNew && !isReadOnly && (
              <button
                type="button"
                onClick={() => setShowDeleteModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-white hover:bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-sm font-semibold transition-all"
                title="Delete Customer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={() => (isDirty ? setShowDiscardModal(true) : router.push('/dashboard/customers'))}
              className="inline-flex items-center justify-center px-5 py-2.5 bg-white hover:bg-[#EEF3FB] border border-[#1E40AF]/60 text-[#0F1D3A] rounded-xl text-sm font-semibold transition-all"
            >
              {isReadOnly ? 'Close' : 'Cancel'}
            </button>
          </div>
        </div>

        {/* 2. CUSTOMER SUMMARY & 4 KPI CARDS STRIP */}
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-12 gap-3.5">
          {/* Summary Profile Card (4 cols) */}
          <div className="sm:col-span-2 xl:col-span-4 bg-white border border-[#DCE4F0] rounded-2xl p-4 shadow-xs flex items-center gap-4">
            <label
              className={`w-16 h-16 rounded-full flex items-center justify-center shrink-0 overflow-hidden border relative group ${
                isNew && !form.name.trim()
                  ? 'bg-[#E6ECF5] border-[#CBD5E1] text-[#94A3B8]'
                  : 'bg-[#C9DFF8] border-[#B3D1F5] text-[#0D397F]'
              } ${!isReadOnly ? 'cursor-pointer' : ''}`}
              title={isReadOnly ? undefined : 'Click to upload customer photo'}
            >
              {photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={photo} alt={form.name || 'Customer'} className="w-full h-full object-cover" />
              ) : (
                <UserIcon className="w-9 h-9" />
              )}
              {!isReadOnly && (
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    if (file.size > 1024 * 1024) {
                      toast.error('Photo must be under 1MB');
                      return;
                    }
                    const reader = new FileReader();
                    reader.onloadend = () => setPhoto(reader.result as string);
                    reader.readAsDataURL(file);
                  }}
                />
              )}
            </label>

            <div className="min-w-0 flex-1">
              <h2 className="text-[19px] font-bold text-[#0F1D3A] truncate">
                {form.name.trim() || 'New Customer Profile'}
              </h2>
              <p className="text-xs font-medium text-[#475569] mt-0.5 truncate">
                {isNew ? `${shortCode} (Pending)` : shortCode} &bull;{' '}
                {form.customerType || form.category
                  ? `${form.customerType || form.category} Customer`
                  : 'Category Not Selected'}
                {form.priceCategory ? ` • ${form.priceCategory} Pricing` : ''}
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-xs font-semibold text-[#1E293B]">
                <span className="inline-flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-[#18243E]" />
                  <span>{form.mobile.trim() || '—'}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-4 h-4 rounded-full bg-[#25D366] text-white flex items-center justify-center text-[9px] font-bold">
                    W
                  </span>
                  <span>{displayWhatsapp.trim() || '—'}</span>
                </span>
              </div>
            </div>
          </div>

          {/* KPI 1: Total Sales */}
          <button
            type="button"
            onClick={() => setActiveTab('sales')}
            className="xl:col-span-2 text-left bg-[#EFF5FF] border border-[#D4E3FC] rounded-2xl p-4 shadow-xs hover:shadow-md transition-all flex flex-col justify-center"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#DBEAFE] text-[#1D63ED] flex items-center justify-center shrink-0">
                <ShoppingCart className="w-4 h-4" />
              </div>
              <span className="text-[13px] font-semibold text-[#1E3A8A]">Total Sales</span>
            </div>
            <div className="text-[22px] font-extrabold text-[#0F265C] mt-2 tracking-tight">
              {isNew ? '₹0.00' : fmtINR(totalSales)}
            </div>
            <div className="text-[11px] font-medium text-[#3B5998] mt-0.5">
              {isNew ? 'No invoices yet' : `${invoices.length} Invoice${invoices.length === 1 ? '' : 's'} • View`}
            </div>
          </button>

          {/* KPI 2: Received */}
          <button
            type="button"
            onClick={() => setActiveTab('payments')}
            className="xl:col-span-2 text-left bg-[#EEFBF3] border border-[#C7EAD4] rounded-2xl p-4 shadow-xs hover:shadow-md transition-all flex flex-col justify-center"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#D1F5DF] text-[#15803D] flex items-center justify-center shrink-0">
                <Wallet className="w-4 h-4" />
              </div>
              <span className="text-[13px] font-semibold text-[#166534]">Received</span>
            </div>
            <div className="text-[22px] font-extrabold text-[#146C34] mt-2 tracking-tight">
              {isNew ? '₹0.00' : fmtINR(totalReceived)}
            </div>
            <div className="text-[11px] font-medium text-[#15803D] mt-0.5">
              {isNew ? '0% Collected' : `${pctCollected}% Collected`}
            </div>
          </button>

          {/* KPI 3: Outstanding / Current Balance */}
          <button
            type="button"
            onClick={() => (!isNew ? setShowPaymentModal(true) : setActiveTab('ledger'))}
            className="xl:col-span-2 text-left bg-[#FDF2F4] border border-[#F8D3DA] rounded-2xl p-4 shadow-xs hover:shadow-md transition-all flex flex-col justify-center"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-[#DF4356] text-white flex items-center justify-center shrink-0 font-bold text-sm">
                ₹
              </div>
              <span className="text-[13px] font-semibold text-[#1E3A8A]">Outstanding</span>
            </div>
            <div className="text-[21px] font-extrabold text-[#9F1D2C] mt-2 tracking-tight truncate">
              {isNew ? '₹0.00' : balanceDisplay.text}
            </div>
            <div className="text-[11px] font-medium text-[#BE123C] mt-0.5">
              {isNew ? 'No dues pending' : outstandingAmount > 0 ? '+ Record Payment' : 'All Cleared'}
            </div>
          </button>

          {/* KPI 4: Credit Limit */}
          <button
            type="button"
            onClick={() => {
              setCreditDraft({
                creditLimit: Number(form.creditLimit) || 50000,
                creditDays: Number(form.creditDays) || 30,
                creditAllowed: Boolean(form.creditAllowed || (form.creditLimit || 0) > 0),
              });
              setShowCreditModal(true);
            }}
            className="xl:col-span-2 text-left bg-[#F4F1FC] border border-[#DFD6F7] rounded-2xl p-4 shadow-xs hover:shadow-md transition-all flex flex-col justify-center group"
          >
            <div className="flex items-center justify-between gap-1">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-[#E4DCFB] text-[#6D28D9] flex items-center justify-center shrink-0">
                  <CreditCard className="w-4 h-4" />
                </div>
                <span className="text-[13px] font-semibold text-[#3B2878]">Credit Limit</span>
              </div>
              <Edit className="w-3.5 h-3.5 text-[#7C3AED] opacity-60 group-hover:opacity-100" />
            </div>
            <div className="text-[22px] font-extrabold text-[#4C1D95] mt-1.5 tracking-tight">
              {creditLimitVal > 0 ? fmtINR(creditLimitVal) : 'Not Set'}
            </div>
            <div className="mt-1">
              <div className="flex items-center justify-between text-[10.5px] font-semibold text-[#5B21B6]">
                <span>Avail: {fmtINR(availableCredit)}</span>
                <span>{pctCreditUsed}%</span>
              </div>
              <div className="w-full h-1.5 bg-[#E4DCFB] rounded-full mt-1 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    pctCreditUsed > 80 ? 'bg-[#DC2626]' : 'bg-[#7C3AED]'
                  }`}
                  style={{ width: `${pctCreditUsed}%` }}
                />
              </div>
            </div>
          </button>
        </section>

        {/* 3. INTERACTIVE 8-TAB NAVIGATION STRIP + CUSTOMER 360° */}
        <div className="bg-white border border-[#D8E2F0] rounded-xl p-1 shadow-xs overflow-x-auto">
          <div className="flex items-center justify-between gap-2 min-w-max">
            <div className="flex items-center divide-x divide-[#E8EEF7]">
              {TABS.map((tab) => {
                const isActive = activeTab === tab.id;
                const isLockedInNew =
                  isNew && ['sales', 'quotations', 'payments', 'measurements', 'activity'].includes(tab.id);
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-4 py-2.5 text-[13.5px] font-semibold flex items-center gap-2 transition-all rounded-lg ${
                      isActive
                        ? 'bg-gradient-to-b from-[#215AC7] to-[#1545A6] text-white shadow-sm'
                        : isLockedInNew
                        ? 'text-[#94A3B8] hover:bg-slate-50'
                        : 'text-[#1E293B] hover:bg-[#EEF3FB] hover:text-[#0E3D8C]'
                    }`}
                  >
                    <span className={isActive ? 'text-white' : isLockedInNew ? 'opacity-60' : 'text-[#192E55]'}>
                      {tab.icon}
                    </span>
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="pl-2 border-l border-[#E8EEF7] pr-0.5 shrink-0">
              {!isNew && customerId ? (
                <Link
                  href={`/dashboard/reports/customers/customer-360?customerId=${customerId}`}
                  className="px-3.5 py-2 text-[13px] font-bold flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#192E55] to-[#1545A6] text-white hover:from-[#1545A6] hover:to-[#0E3D8C] shadow-sm transition-all"
                  title="Open full Customer 360° Analytics, Items Bought & Aging Report"
                >
                  <span className="inline-flex items-center justify-center px-1.5 py-0.5 rounded bg-white/15 text-[10.5px] font-extrabold tracking-tight">
                    360°
                  </span>
                  <span>Customer 360°</span>
                  <ExternalLink className="w-3.5 h-3.5 opacity-85" />
                </Link>
              ) : (
                <span
                  className="px-3.5 py-2 text-[13px] font-semibold flex items-center gap-1.5 rounded-lg bg-slate-100 text-[#94A3B8] cursor-not-allowed"
                  title="Save customer first to open Customer 360° Report"
                >
                  <span className="inline-flex items-center justify-center px-1.5 py-0.5 rounded bg-slate-200/80 text-[10.5px] font-bold">
                    360°
                  </span>
                  <span>Customer 360°</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* 4. MAIN TWO-COLUMN CONTENT GRID */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT MAIN PANEL (8 cols) */}
          <div className="lg:col-span-8 space-y-5">
            {/* ==================== TAB: PROFILE ==================== */}
            {activeTab === 'profile' && (
              <>
                <div className="bg-white border border-[#DCE4F0] rounded-2xl shadow-sm overflow-hidden">
                  <div className="bg-gradient-to-r from-[#DCE8FC] to-[#EBF2FE] px-5 py-3.5 border-b border-[#D2E0F7] flex items-center justify-between">
                    <h3 className="text-[17px] font-bold text-[#0E3D8C] tracking-tight">1. Customer Profile</h3>
                    <span className="text-[11px] font-semibold text-[#1D4ED8] bg-white/80 px-2.5 py-0.5 rounded-full border border-[#BFDBFE]">
                      {isNew ? 'New Customer Registration' : `Code: ${shortCode}`}
                    </span>
                  </div>

                  <div className="p-5 space-y-4">
                    {/* Row 1 */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-[13px] font-semibold text-[#1E293B] mb-1.5">
                          Customer ID <span className="text-[#DC2626]">*</span>
                        </label>
                        <input
                          type="text"
                          disabled={isReadOnly}
                          value={form.partyCode}
                          onChange={(e) => updateField('partyCode', e.target.value)}
                          placeholder="Auto / CUST-001"
                          className="w-full px-3.5 py-2.5 text-sm bg-[#EFF2F7] border border-[#D4DCE8] rounded-lg text-[#475569] font-medium focus:outline-none focus:border-[#1D56C1]"
                        />
                      </div>

                      <div>
                        <label className="block text-[13px] font-semibold text-[#1E293B] mb-1.5">
                          Customer Name <span className="text-[#DC2626]">*</span>
                        </label>
                        <input
                          type="text"
                          disabled={isReadOnly}
                          value={form.name}
                          onChange={(e) => updateField('name', e.target.value)}
                          placeholder="Enter customer full name"
                          className={`w-full px-3.5 py-2.5 text-sm bg-white border rounded-lg text-[#0F1D3A] font-medium placeholder-[#94A3B8] focus:outline-none focus:border-[#1D56C1] ${
                            errors.name ? 'border-[#DC2626] ring-2 ring-red-100' : 'border-[#CBD5E1]'
                          }`}
                        />
                      </div>

                      <div>
                        <label className="block text-[13px] font-semibold text-[#1E293B] mb-1.5">
                          Mobile Number <span className="text-[#DC2626]">*</span>
                        </label>
                        <div className="flex gap-1.5">
                          <span className="px-2.5 py-2.5 text-xs font-semibold bg-[#F8FAFD] border border-[#CBD5E1] rounded-lg text-[#475569]">
                            {form.mobileCode || '+91'}
                          </span>
                          <input
                            type="tel"
                            disabled={isReadOnly}
                            value={form.mobile}
                            onChange={(e) => updateField('mobile', e.target.value.replace(/\D/g, '').slice(0, 10))}
                            placeholder="10-digit mobile"
                            className={`flex-1 min-w-0 px-3.5 py-2.5 text-sm bg-white border rounded-lg text-[#0F1D3A] font-medium placeholder-[#94A3B8] focus:outline-none focus:border-[#1D56C1] ${
                              errors.mobile ? 'border-[#DC2626] ring-2 ring-red-100' : 'border-[#CBD5E1]'
                            }`}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Row 2 */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="text-[13px] font-semibold text-[#1E293B]">WhatsApp Number</label>
                          {!isReadOnly && (
                            <button
                              type="button"
                              onClick={() => {
                                updateField('sameWhatsapp', true);
                                updateField('whatsappNumber', form.mobile);
                                toast.success('Copied Mobile to WhatsApp');
                              }}
                              className="text-[11px] font-semibold text-[#168A45] hover:underline"
                            >
                              Same as Mobile
                            </button>
                          )}
                        </div>
                        <input
                          type="tel"
                          disabled={isReadOnly}
                          value={displayWhatsapp}
                          onChange={(e) => {
                            updateField('sameWhatsapp', false);
                            updateField('whatsappNumber', e.target.value.replace(/\D/g, '').slice(0, 10));
                          }}
                          placeholder="Enter WhatsApp number"
                          className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#CBD5E1] rounded-lg text-[#0F1D3A] font-medium placeholder-[#94A3B8] focus:outline-none focus:border-[#1D56C1]"
                        />
                      </div>

                      <div>
                        <label className="block text-[13px] font-semibold text-[#1E293B] mb-1.5">
                          Alternate Mobile / Contact
                        </label>
                        <input
                          type="tel"
                          disabled={isReadOnly}
                          value={form.contactPersonNumber}
                          onChange={(e) =>
                            updateField('contactPersonNumber', e.target.value.replace(/\D/g, '').slice(0, 10))
                          }
                          placeholder="Enter alternate mobile"
                          className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#CBD5E1] rounded-lg text-[#0F1D3A] font-medium placeholder-[#94A3B8] focus:outline-none focus:border-[#1D56C1]"
                        />
                      </div>

                      <div>
                        <label className="block text-[13px] font-semibold text-[#1E293B] mb-1.5">Email</label>
                        <input
                          type="email"
                          disabled={isReadOnly}
                          value={form.email}
                          onChange={(e) => updateField('email', e.target.value)}
                          placeholder="Enter email address"
                          className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#CBD5E1] rounded-lg text-[#0F1D3A] font-medium placeholder-[#94A3B8] focus:outline-none focus:border-[#1D56C1]"
                        />
                      </div>
                    </div>

                    {/* Row 3 */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-[13px] font-semibold text-[#1E293B] mb-1.5">Customer Type</label>
                        <select
                          disabled={isReadOnly}
                          value={form.customerType || ''}
                          onChange={(e) => updateField('customerType', e.target.value)}
                          className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#CBD5E1] rounded-lg text-[#0F1D3A] font-medium focus:outline-none focus:border-[#1D56C1]"
                        >
                          <option value="">Select Customer Type</option>
                          {CUSTOMER_TYPES.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[13px] font-semibold text-[#1E293B] mb-1.5">Customer Category</label>
                        <select
                          disabled={isReadOnly}
                          value={form.category || ''}
                          onChange={(e) => updateField('category', e.target.value)}
                          className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#CBD5E1] rounded-lg text-[#0F1D3A] font-medium focus:outline-none focus:border-[#1D56C1]"
                        >
                          <option value="">Select Category</option>
                          {CUSTOMER_CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[13px] font-semibold text-[#1E293B] mb-1.5 flex items-center gap-1.5">
                          <span>Assigned Salesperson</span>
                          <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#EEF3FB] text-[#0E3D8C]">
                            CRM
                          </span>
                        </label>
                        <select
                          disabled={isReadOnly}
                          value={form.salesperson || ''}
                          onChange={(e) => updateField('salesperson', e.target.value)}
                          className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#CBD5E1] rounded-lg text-[#0F1D3A] font-medium focus:outline-none focus:border-[#1D56C1]"
                        >
                          <option value="">Select Salesperson</option>
                          {salespeople.map((sp) => (
                            <option key={sp} value={sp}>
                              {sp}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Row 4 */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-[13px] font-semibold text-[#1E293B] mb-1.5">Customer Since</label>
                        <input
                          type="date"
                          disabled={isReadOnly}
                          value={form.customerSince || ''}
                          onChange={(e) => updateField('customerSince', e.target.value)}
                          className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#CBD5E1] rounded-lg text-[#0F1D3A] font-medium focus:outline-none focus:border-[#1D56C1]"
                        />
                      </div>

                      <div>
                        <label className="block text-[13px] font-semibold text-[#1E293B] mb-1.5">Price Tier</label>
                        <select
                          disabled={isReadOnly}
                          value={form.priceCategory}
                          onChange={(e) => updateField('priceCategory', e.target.value)}
                          className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#CBD5E1] rounded-lg text-[#0F1D3A] font-medium focus:outline-none focus:border-[#1D56C1]"
                        >
                          {PRICE_CATEGORIES.map((pc) => (
                            <option key={pc} value={pc}>
                              {pc}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[13px] font-semibold text-[#1E293B] mb-1.5">Opening Balance (₹)</label>
                        <div className="flex gap-1.5">
                          <input
                            type="number"
                            disabled={isReadOnly}
                            value={form.openingBalance === 0 ? '' : form.openingBalance}
                            onChange={(e) => updateField('openingBalance', Math.max(0, parseFloat(e.target.value) || 0))}
                            placeholder="0.00"
                            className="flex-1 min-w-0 px-3 py-2.5 text-sm bg-white border border-[#CBD5E1] rounded-lg text-[#0F1D3A] font-medium focus:outline-none focus:border-[#1D56C1]"
                          />
                          <select
                            disabled={isReadOnly}
                            value={form.balanceType}
                            onChange={(e) => updateField('balanceType', e.target.value as 'Debit' | 'Credit')}
                            className="px-2 py-2.5 text-xs font-bold bg-[#F8FAFD] border border-[#CBD5E1] rounded-lg"
                          >
                            <option value="Debit">Dr</option>
                            <option value="Credit">Cr</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    {/* Row 5: Remarks + Contact Person */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-[13px] font-semibold text-[#1E293B] mb-1.5">Contact Person Name</label>
                        <input
                          type="text"
                          disabled={isReadOnly}
                          value={form.contactPersonName}
                          onChange={(e) => updateField('contactPersonName', e.target.value)}
                          placeholder="Architect / family member"
                          className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#CBD5E1] rounded-lg text-[#0F1D3A] font-medium focus:outline-none focus:border-[#1D56C1]"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-[13px] font-semibold text-[#1E293B] mb-1.5">Remarks</label>
                        <textarea
                          rows={1}
                          disabled={isReadOnly}
                          value={form.remark}
                          onChange={(e) => updateField('remark', e.target.value)}
                          placeholder="Enter customer remarks, fabric preferences, or special notes..."
                          className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#CBD5E1] rounded-lg text-[#0F1D3A] font-medium placeholder-[#94A3B8] focus:outline-none focus:border-[#1D56C1]"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* 2. Quick Actions Card */}
                <div className="bg-white border border-[#DCE4F0] rounded-2xl shadow-sm overflow-hidden">
                  <div className="bg-gradient-to-r from-[#DCE8FC] to-[#EBF2FE] px-5 py-3.5 border-b border-[#D2E0F7] flex items-center justify-between">
                    <h3 className="text-[17px] font-bold text-[#0E3D8C] tracking-tight">2. Quick Actions</h3>
                    {isNew && (
                      <span className="text-[11px] font-medium text-[#475569]">
                        Save customer profile to unlock billing actions
                      </span>
                    )}
                  </div>

                  <div className="p-5">
                    <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3">
                      <button
                        type="button"
                        disabled={isNew}
                        onClick={() => setActiveTab('ledger')}
                        className="flex items-center justify-center gap-2 px-3 py-2.5 bg-white hover:bg-[#EFF5FF] border border-[#CBD5E1] hover:border-[#93C5FD] rounded-xl text-[12.5px] font-semibold text-[#0F1D3A] shadow-2xs transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <BookOpen className="w-4 h-4 text-[#0E3D8C]" />
                        <span>View Ledger</span>
                      </button>

                      <button
                        type="button"
                        disabled={isNew || invoices.length === 0}
                        onClick={() => {
                          if (invoices[0]?._id) window.open(`/print/invoice/${invoices[0]._id}`, '_blank');
                        }}
                        className="flex items-center justify-center gap-2 px-3 py-2.5 bg-white hover:bg-[#EFF5FF] border border-[#CBD5E1] hover:border-[#93C5FD] rounded-xl text-[12.5px] font-semibold text-[#0F1D3A] shadow-2xs transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <Printer className="w-4 h-4 text-[#0E3D8C]" />
                        <span>Print Invoice</span>
                      </button>

                      <button
                        type="button"
                        disabled={isNew}
                        onClick={() => router.push(`/dashboard/quotations/new?customer=${customerId}`)}
                        className="flex items-center justify-center gap-2 px-3 py-2.5 bg-white hover:bg-[#EFF5FF] border border-[#CBD5E1] hover:border-[#93C5FD] rounded-xl text-[12.5px] font-semibold text-[#0F1D3A] shadow-2xs transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <FilePlus className="w-4 h-4 text-[#0E3D8C]" />
                        <span>Add Quotation</span>
                      </button>

                      <button
                        type="button"
                        disabled={isNew}
                        onClick={() => setShowPaymentModal(true)}
                        className="flex items-center justify-center gap-2 px-3 py-2.5 bg-white hover:bg-[#EFF5FF] border border-[#CBD5E1] hover:border-[#93C5FD] rounded-xl text-[12.5px] font-semibold text-[#0F1D3A] shadow-2xs transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <CreditCard className="w-4 h-4 text-[#0E3D8C]" />
                        <span>Add Payment</span>
                      </button>

                      <button
                        type="button"
                        disabled={isNew}
                        onClick={() => setShowAddMeasurementModal(true)}
                        className="col-span-2 sm:col-span-1 flex items-center justify-center gap-2 px-3 py-2.5 bg-white hover:bg-[#EFF5FF] border border-[#CBD5E1] hover:border-[#93C5FD] rounded-xl text-[12.5px] font-semibold text-[#0F1D3A] shadow-2xs transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <Ruler className="w-4 h-4 text-[#0E3D8C]" />
                        <span>New Measurement</span>
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* ==================== TAB: ADDRESS & GST ==================== */}
            {activeTab === 'address' && (
              <div className="space-y-5">
                <div className="bg-white border border-[#DCE4F0] rounded-2xl shadow-sm overflow-hidden">
                  <div className="bg-gradient-to-r from-[#DCE8FC] to-[#EBF2FE] px-5 py-3.5 border-b border-[#D2E0F7] flex items-center justify-between">
                    <h3 className="text-[17px] font-bold text-[#0E3D8C]">Address, GST &amp; Statutory Compliance</h3>
                    {gstParsed.isValid && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                        <ShieldCheck className="w-3.5 h-3.5" /> Valid GSTIN Format
                      </span>
                    )}
                  </div>

                  <div className="p-5 space-y-4">
                    <div>
                      <label className="block text-[13px] font-semibold text-[#1E293B] mb-1.5">Billing Address</label>
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={form.billingAddress}
                        onChange={(e) => updateField('billingAddress', e.target.value)}
                        placeholder="Flat / House No., Society, Area"
                        className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#1D56C1]"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                      <div>
                        <label className="block text-[13px] font-semibold text-[#1E293B] mb-1.5">City</label>
                        <input
                          type="text"
                          disabled={isReadOnly}
                          value={form.city}
                          onChange={(e) => updateField('city', e.target.value)}
                          className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#1D56C1]"
                        />
                      </div>
                      <div ref={stateWrapperRef} className="relative">
                        <label className="block text-[13px] font-semibold text-[#1E293B] mb-1.5">State</label>
                        <div className="relative flex items-center">
                          <input
                            type="text"
                            disabled={isReadOnly}
                            value={form.state || getStateByCode(form.stateCode)?.name || ''}
                            onFocus={() => {
                              if (!isReadOnly) {
                                setStateTypingFilter(false);
                                setShowStateDropdown(true);
                              }
                            }}
                            onChange={(e) => handleStateInputChange(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && showStateDropdown) {
                                e.preventDefault();
                                if (stateTypingFilter && filteredStates.length > 0) {
                                  handleStateSelect(filteredStates[0].code);
                                } else {
                                  setShowStateDropdown(false);
                                }
                              } else if (e.key === 'Escape') {
                                setShowStateDropdown(false);
                              }
                            }}
                            placeholder="Type or select state..."
                            autoComplete="off"
                            className={`w-full pl-3.5 py-2.5 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#1D56C1] ${
                              form.stateCode ? 'pr-16' : 'pr-9'
                            }`}
                          />
                          {form.stateCode && (
                            <span className="absolute right-8 px-1.5 py-0.5 rounded bg-[#EEF3FB] text-[#0E3D8C] text-[10.5px] font-bold pointer-events-none">
                              {form.stateCode}
                            </span>
                          )}
                          {!isReadOnly && (
                            <button
                              type="button"
                              tabIndex={-1}
                              onClick={() => {
                                setStateTypingFilter(false);
                                setShowStateDropdown((v) => !v);
                              }}
                              className="absolute right-2 p-1 text-slate-400 hover:text-[#0E3D8C] rounded"
                              title="Browse GST States"
                            >
                              <ChevronDown className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                        {showStateDropdown && !isReadOnly && (
                          <div className="absolute z-30 left-0 right-0 mt-1 max-h-56 overflow-y-auto bg-white border border-[#CBD5E1] rounded-xl shadow-lg py-1 text-sm">
                            {filteredStates.length === 0 ? (
                              <div className="px-3 py-2 text-xs text-[#64748B]">
                                Using custom state &ldquo;{form.state}&rdquo;
                              </div>
                            ) : (
                              filteredStates.map((s) => {
                                const isSel = form.stateCode === s.code;
                                return (
                                  <button
                                    key={s.code}
                                    type="button"
                                    onMouseDown={(e) => {
                                      e.preventDefault();
                                      handleStateSelect(s.code);
                                    }}
                                    className={`w-full text-left px-3 py-2 flex items-center justify-between hover:bg-[#EEF3FB] transition-colors ${
                                      isSel ? 'bg-[#DCE8FC]/60 text-[#0E3D8C] font-semibold' : 'text-[#1E293B]'
                                    }`}
                                  >
                                    <span>{s.name}</span>
                                    <span className="text-[11px] font-mono text-[#64748B]">{s.code}</span>
                                  </button>
                                );
                              })
                            )}
                          </div>
                        )}
                      </div>
                      <div>
                        <label className="block text-[13px] font-semibold text-[#1E293B] mb-1.5">Pincode</label>
                        <input
                          type="text"
                          disabled={isReadOnly}
                          value={form.pinCode}
                          onChange={(e) => updateField('pinCode', e.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder="395009"
                          className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#1D56C1]"
                        />
                      </div>
                      <div>
                        <label className="block text-[13px] font-semibold text-[#1E293B] mb-1.5">Country</label>
                        <select
                          disabled={isReadOnly}
                          value={form.country}
                          onChange={(e) => {
                            const code = COUNTRY_CODES[e.target.value] || '+91';
                            setForm((p) => ({ ...p, country: e.target.value, mobileCode: code }));
                          }}
                          className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#1D56C1]"
                        >
                          {Object.keys(COUNTRY_CODES).map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-[#E8EEF7]">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-[13px] font-semibold text-[#1E293B]">Site / Installation Address</span>
                        <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#0E3D8C] cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={isReadOnly}
                            checked={form.sameAsBilling}
                            onChange={(e) => updateField('sameAsBilling', e.target.checked)}
                            className="w-4 h-4 accent-[#0E3D8C]"
                          />
                          Same as Billing Address
                        </label>
                      </div>
                      {!form.sameAsBilling && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <input
                            type="text"
                            disabled={isReadOnly}
                            value={form.shippingAddress}
                            onChange={(e) => updateField('shippingAddress', e.target.value)}
                            placeholder="Site address street / society"
                            className="sm:col-span-1 px-3.5 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                          />
                          <input
                            type="text"
                            disabled={isReadOnly}
                            value={form.shippingCity}
                            onChange={(e) => updateField('shippingCity', e.target.value)}
                            placeholder="Site city"
                            className="px-3.5 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                          />
                          <input
                            type="text"
                            disabled={isReadOnly}
                            value={form.shippingPin}
                            onChange={(e) => updateField('shippingPin', e.target.value.replace(/\D/g, '').slice(0, 6))}
                            placeholder="Site pincode"
                            className="px-3.5 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                          />
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 pt-2 border-t border-[#E8EEF7]">
                      <div>
                        <label className="block text-[13px] font-semibold text-[#1E293B] mb-1.5">GST Type</label>
                        <select
                          disabled={isReadOnly}
                          value={form.gstType}
                          onChange={(e) => updateField('gstType', e.target.value)}
                          className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#CBD5E1] rounded-lg"
                        >
                          {GST_TYPES.map((g) => (
                            <option key={g} value={g}>
                              {g}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[13px] font-semibold text-[#1E293B] mb-1.5">GSTIN</label>
                        <input
                          type="text"
                          disabled={isReadOnly}
                          value={form.gstin}
                          onChange={(e) => handleGstinChange(e.target.value)}
                          placeholder="24ABCPS1234F1Z5"
                          className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#CBD5E1] rounded-lg uppercase font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[13px] font-semibold text-[#1E293B] mb-1.5">PAN Number</label>
                        <input
                          type="text"
                          disabled={isReadOnly}
                          value={form.panNo}
                          onChange={(e) => updateField('panNo', e.target.value.toUpperCase().slice(0, 10))}
                          placeholder="ABCPS1234F"
                          className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#CBD5E1] rounded-lg uppercase font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[13px] font-semibold text-[#1E293B] mb-1.5">Trade / Studio Name</label>
                        <input
                          type="text"
                          disabled={isReadOnly}
                          value={form.tradeName}
                          onChange={(e) => updateField('tradeName', e.target.value)}
                          placeholder="Legal / studio name"
                          className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#CBD5E1] rounded-lg"
                        />
                      </div>
                    </div>

                    {/* MSME & TDS */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#E8EEF7]">
                      <div className="p-3.5 rounded-xl bg-[#F8FAFD] border border-[#DCE4F0] space-y-2.5">
                        <label className="inline-flex items-center gap-2 text-xs font-bold text-[#0F1D3A] cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={isReadOnly}
                            checked={form.msmeRegistered}
                            onChange={(e) => updateField('msmeRegistered', e.target.checked)}
                            className="w-4 h-4 accent-[#0E3D8C]"
                          />
                          MSME / Udyam Registered
                        </label>
                        {form.msmeRegistered && (
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="text"
                              disabled={isReadOnly}
                              value={form.udyamNo}
                              onChange={(e) => updateField('udyamNo', formatUdyamNumber(e.target.value))}
                              placeholder="UDYAM-GJ-22-0012345"
                              className="px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg font-mono"
                            />
                            <select
                              disabled={isReadOnly}
                              value={form.msmeCategory}
                              onChange={(e) => updateField('msmeCategory', e.target.value as any)}
                              className="px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg"
                            >
                              <option value="Micro">Micro</option>
                              <option value="Small">Small</option>
                              <option value="Medium">Medium</option>
                            </select>
                          </div>
                        )}
                      </div>

                      <div className="p-3.5 rounded-xl bg-[#F8FAFD] border border-[#DCE4F0] space-y-2.5">
                        <label className="inline-flex items-center gap-2 text-xs font-bold text-[#0F1D3A] cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={isReadOnly}
                            checked={form.tdsApplicable}
                            onChange={(e) => updateField('tdsApplicable', e.target.checked)}
                            className="w-4 h-4 accent-[#0E3D8C]"
                          />
                          TDS Applicable
                        </label>
                        {form.tdsApplicable && (
                          <select
                            disabled={isReadOnly}
                            value={form.tdsSection}
                            onChange={(e) => updateField('tdsSection', e.target.value)}
                            className="w-full px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg"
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
                  </div>
                </div>

                {/* Banking & KYC Card */}
                <div className="bg-white border border-[#DCE4F0] rounded-2xl shadow-sm overflow-hidden">
                  <div className="bg-gradient-to-r from-[#DCE8FC] to-[#EBF2FE] px-5 py-3.5 border-b border-[#D2E0F7] flex items-center gap-2">
                    <Landmark className="w-4 h-4 text-[#0E3D8C]" />
                    <h3 className="text-[16px] font-bold text-[#0E3D8C]">Bank Details &amp; KYC</h3>
                  </div>
                  <div className="p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#1E293B] mb-1">Bank Name</label>
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={form.bankName}
                        onChange={(e) => updateField('bankName', e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#1E293B] mb-1">Account Number</label>
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={form.accountNumber}
                        onChange={(e) => updateField('accountNumber', e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#1E293B] mb-1">
                        IFSC {form.ifsc && IFSC_REGEX.test(form.ifsc) && <span className="text-emerald-600">(Valid)</span>}
                      </label>
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={form.ifsc}
                        onChange={(e) => updateField('ifsc', e.target.value.toUpperCase().slice(0, 11))}
                        className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono uppercase"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#1E293B] mb-1">UPI ID</label>
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={form.upiId}
                        onChange={(e) => updateField('upiId', e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#1E293B] mb-1">KYC Document Type</label>
                      <select
                        disabled={isReadOnly}
                        value={form.documentType}
                        onChange={(e) => updateField('documentType', e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                      >
                        <option value="">Select Document</option>
                        {DOCUMENT_TYPES.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#1E293B] mb-1">KYC Attachment</label>
                      <input ref={kycInputRef} type="file" className="hidden" onChange={handleKycUpload} />
                      <button
                        type="button"
                        disabled={isReadOnly}
                        onClick={() => kycInputRef.current?.click()}
                        className="w-full px-3 py-2 text-xs font-semibold border border-dashed border-[#93C5FD] bg-[#EFF5FF] text-[#0E3D8C] rounded-lg flex items-center justify-center gap-1.5"
                      >
                        <UploadCloud className="w-4 h-4" />
                        {form.kycDocument?.fileName || 'Upload KYC File'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ==================== TAB: ACCOUNT & LEDGER (KEPT FULL BIZERP LEDGER) ==================== */}
            {activeTab === 'ledger' && (
              <div className="bg-white border border-[#DCE4F0] rounded-2xl shadow-sm overflow-hidden">
                <div className="bg-gradient-to-r from-[#DCE8FC] to-[#EBF2FE] px-5 py-3.5 border-b border-[#D2E0F7] flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[17px] font-bold text-[#0E3D8C]">Customer Ledger &amp; Accounts Statement</h3>
                  {!isNew && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowPaymentModal(true)}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-[#15803D] hover:bg-[#166534] text-white text-xs font-semibold rounded-lg transition"
                      >
                        <Plus className="w-3.5 h-3.5" /> Receive Payment
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowAdjustmentModal(true)}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-[#0E3D8C] hover:bg-[#0A2F6E] text-white text-xs font-semibold rounded-lg transition"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Adjustment
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const rawPhone = displayWhatsapp.trim() || form.mobile;
                          const waPhone = formatWaPhone(rawPhone, form.mobileCode);
                          const msg = buildLedgerWhatsAppMessage({
                            partyName: form.name || 'Customer',
                            partyLabel: 'Customer',
                            totalBilled: totalSales,
                            totalSettled: totalReceived,
                            balanceText: balanceDisplay.text,
                            balanceAmount: outstandingAmount,
                          });
                          const waUrl = waPhone
                            ? `https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`
                            : `https://wa.me/?text=${encodeURIComponent(msg)}`;
                          window.open(waUrl, '_blank');
                        }}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-semibold rounded-lg transition"
                      >
                        <MessageCircle className="w-3.5 h-3.5" /> WhatsApp Ledger
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEmailLedgerTarget({
                            partyName: form.name || 'Customer',
                            partyLabel: 'Customer',
                            email: form.email || '',
                            mobile: displayWhatsapp.trim() || form.mobile || '',
                            address: [form.billingAddress, form.city, form.state]
                              .filter(Boolean)
                              .join(', '),
                            totalBilled: totalSales,
                            totalSettled: totalReceived,
                            balanceText: balanceDisplay.text,
                            balanceAmount: outstandingAmount,
                            ledgerRows: ledger,
                          })
                        }
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-[#4F46E5] hover:bg-[#4338CA] text-white text-xs font-semibold rounded-lg transition"
                      >
                        <Mail className="w-3.5 h-3.5" /> Email Ledger
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const query = new URLSearchParams();
                          if (fromDate) query.set('from', fromDate);
                          if (toDate) query.set('to', toDate);
                          window.open(`/print/ledger/customer/${customerId}?${query.toString()}`, '_blank');
                        }}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-[#192E55] hover:bg-[#112242] text-white text-xs font-semibold rounded-lg transition"
                      >
                        <Printer className="w-3.5 h-3.5" /> Print Ledger
                      </button>
                    </div>
                  )}
                </div>

                <div className="p-5 space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-xl bg-[#F4F1FC] border border-[#DFD6F7]">
                      <div className="text-xs font-semibold text-[#5B21B6]">Credit Limit ({form.creditDays || 30}d)</div>
                      <div className="text-lg font-extrabold text-[#4C1D95] mt-1">{fmtINR(creditLimitVal)}</div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#EFF5FF] border border-[#D4E3FC]">
                      <div className="text-xs font-semibold text-[#1E3A8A]">Total Billed</div>
                      <div className="text-lg font-extrabold text-[#0F265C] mt-1">{fmtINR(totalSales)}</div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#EEFBF3] border border-[#C7EAD4]">
                      <div className="text-xs font-semibold text-[#166534]">Total Received</div>
                      <div className="text-lg font-extrabold text-[#146C34] mt-1">{fmtINR(totalReceived)}</div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#FDF2F4] border border-[#F8D3DA]">
                      <div className="text-xs font-semibold text-[#9F1D2C]">Current Balance</div>
                      <div className={`text-lg font-extrabold mt-1 ${balanceDisplay.colorClass}`}>
                        {balanceDisplay.text}
                      </div>
                    </div>
                  </div>

                  {isNew ? (
                    <div className="py-10 text-center text-sm text-[#64748B]">
                      Save the new customer profile to post invoices, receipts, and adjustments into the ledger.
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center gap-3 p-3 bg-[#F8FAFD] border border-[#DCE4F0] rounded-xl">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-[#475569] uppercase">From</span>
                          <input
                            type="date"
                            value={fromDate}
                            onChange={(e) => setFromDate(e.target.value)}
                            className="text-xs px-3 py-1.5 rounded-lg border border-[#CBD5E1] bg-white"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-[#475569] uppercase">To</span>
                          <input
                            type="date"
                            value={toDate}
                            onChange={(e) => setToDate(e.target.value)}
                            className="text-xs px-3 py-1.5 rounded-lg border border-[#CBD5E1] bg-white"
                          />
                        </div>
                      </div>

                      <div className="overflow-x-auto border border-[#DCE4F0] rounded-xl">
                        <table className="w-full text-sm text-left">
                          <thead className="bg-[#192E55] text-white text-xs uppercase">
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
                          <tbody className="divide-y divide-[#E8EEF7]">
                            {(() => {
                              const sortedLedger = [...ledger].sort(
                                (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
                              );
                              const txnsBeforeFrom = fromDate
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
                              let runningBal =
                                txnsBeforeFrom.length > 0 &&
                                txnsBeforeFrom[txnsBeforeFrom.length - 1].closingBalance !== undefined
                                  ? txnsBeforeFrom[txnsBeforeFrom.length - 1].closingBalance
                                  : initialOpening +
                                    txnsBeforeFrom.reduce((acc, t) => acc + (t.debit || 0) - (t.credit || 0), 0);
                              let periodDr = 0;
                              let periodCr = 0;

                              const fmtBalCell = (b: number | undefined) => {
                                if (b === undefined || Math.abs(b) < 0.005) {
                                  return <span className="text-slate-600 font-bold">0.00</span>;
                                }
                                const res = formatAccountingBalance(b, 'customer');
                                return <span className={`font-bold ${res.colorClass}`}>{res.text}</span>;
                              };

                              return (
                                <>
                                  <tr className="bg-[#F8FAFD] font-semibold">
                                    <td className="px-4 py-3" />
                                    <td className="px-4 py-3 text-[#0F1D3A]" colSpan={4}>
                                      Opening Balance
                                    </td>
                                    <td className="px-4 py-3 text-right">{fmtBalCell(runningBal)}</td>
                                    <td />
                                  </tr>
                                  {displayTxns.map((txn, idx) => {
                                    if (txn.closingBalance !== undefined) runningBal = txn.closingBalance;
                                    else runningBal = runningBal + (txn.debit || 0) - (txn.credit || 0);
                                    periodDr += txn.debit || 0;
                                    periodCr += txn.credit || 0;
                                    const vchType =
                                      txn.referenceType === 'Invoice'
                                        ? 'Sales'
                                        : txn.referenceType === 'Payment'
                                        ? 'Receipt'
                                        : txn.referenceType || 'Journal';
                                    const billHref = getBillHref(txn);
                                    return (
                                      <tr
                                        key={txn._id || idx}
                                        className={`hover:bg-[#F8FAFD] transition group/row ${billHref ? 'cursor-pointer' : ''}`}
                                        onClick={() => billHref && router.push(billHref)}
                                      >
                                        <td className="px-4 py-3 text-[#475569] whitespace-nowrap">
                                          {new Date(txn.date).toLocaleDateString('en-IN', {
                                            day: '2-digit',
                                            month: 'short',
                                            year: '2-digit',
                                          })}
                                        </td>
                                        <td className="px-4 py-3 font-medium text-[#0F1D3A]">
                                          {billHref ? (
                                            <Link
                                              href={billHref}
                                              onClick={(e) => e.stopPropagation()}
                                              className="text-[#0E3D8C] hover:underline"
                                            >
                                              {txn.description}
                                            </Link>
                                          ) : (
                                            txn.description
                                          )}
                                        </td>
                                        <td className="px-4 py-3 text-[#475569]">{vchType}</td>
                                        <td className="px-4 py-3 text-right font-semibold text-[#9F1D2C]">
                                          {txn.debit > 0 ? txn.debit.toFixed(2) : ''}
                                        </td>
                                        <td className="px-4 py-3 text-right font-semibold text-[#146C34]">
                                          {txn.credit > 0 ? txn.credit.toFixed(2) : ''}
                                        </td>
                                        <td className="px-4 py-3 text-right">{fmtBalCell(runningBal)}</td>
                                        <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                                          {['Payment', 'Adjustment'].includes(txn.referenceType) && (
                                            <div className="flex justify-end gap-2 opacity-0 group-hover/row:opacity-100 transition-opacity">
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setEditLedgerForm({
                                                    id: txn._id,
                                                    amount: String(txn.debit || txn.credit || ''),
                                                    date: new Date(txn.date).toISOString().split('T')[0],
                                                    description: txn.description || '',
                                                  });
                                                  setShowEditLedgerModal(true);
                                                }}
                                                className="text-blue-600 hover:text-blue-800"
                                              >
                                                <Edit className="w-4 h-4" />
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => handleDeleteLedgerEntry(txn._id)}
                                                className="text-red-500 hover:text-red-700"
                                              >
                                                <Trash2 className="w-4 h-4" />
                                              </button>
                                            </div>
                                          )}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                  <tr className="bg-[#F4F7FC] font-bold border-t-2 border-[#CBD5E1]">
                                    <td className="px-4 py-3.5 text-[#0F1D3A]" colSpan={3}>
                                      Closing Balance
                                    </td>
                                    <td className="px-4 py-3.5 text-right text-[#9F1D2C]">{periodDr.toFixed(2)}</td>
                                    <td className="px-4 py-3.5 text-right text-[#146C34]">{periodCr.toFixed(2)}</td>
                                    <td className="px-4 py-3.5 text-right">{fmtBalCell(runningBal)}</td>
                                    <td />
                                  </tr>
                                </>
                              );
                            })()}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* ==================== TAB: SALES HISTORY ==================== */}
            {activeTab === 'sales' && (
              <div className="bg-white border border-[#DCE4F0] rounded-2xl shadow-sm overflow-hidden">
                <div className="bg-gradient-to-r from-[#DCE8FC] to-[#EBF2FE] px-5 py-3.5 border-b border-[#D2E0F7] flex items-center justify-between">
                  <h3 className="text-[17px] font-bold text-[#0E3D8C]">Sales History ({invoices.length})</h3>
                  {!isNew && (
                    <Link
                      href="/dashboard/sales/new"
                      className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#0E3D8C] text-white hover:bg-[#0A2F6E]"
                    >
                      + New Invoice
                    </Link>
                  )}
                </div>
                <div className="p-5">
                  {invoices.length === 0 ? (
                    <div className="py-10 text-center text-sm text-[#64748B]">No invoices recorded for this customer yet.</div>
                  ) : (
                    <div className="overflow-x-auto border border-[#DCE4F0] rounded-xl">
                      <table className="w-full text-sm text-left">
                        <thead className="bg-[#F4F7FC] text-[#1E3A5F] text-xs uppercase font-bold">
                          <tr>
                            <th className="px-4 py-3">Invoice No</th>
                            <th className="px-4 py-3">Date</th>
                            <th className="px-4 py-3">Items</th>
                            <th className="px-4 py-3 text-right">Amount</th>
                            <th className="px-4 py-3 text-center">Status</th>
                            <th className="px-4 py-3 text-right">Print</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E8EEF7]">
                          {invoices.map((inv) => (
                            <tr
                              key={inv._id}
                              onClick={() => router.push(`/dashboard/sales/${inv._id}/edit`)}
                              className="hover:bg-[#F8FAFD] cursor-pointer"
                            >
                              <td className="px-4 py-3 font-bold text-[#0E3D8C] font-mono">{inv.invoiceNumber}</td>
                              <td className="px-4 py-3 text-[#475569]">
                                {new Date(inv.invoiceDate).toLocaleDateString('en-IN')}
                              </td>
                              <td className="px-4 py-3">{inv.lineItems?.length || 0}</td>
                              <td className="px-4 py-3 text-right font-bold text-[#0F1D3A]">
                                {fmtINR(inv.grandTotal || 0)}
                              </td>
                              <td className="px-4 py-3 text-center">
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase ${
                                    inv.status === 'paid'
                                      ? 'bg-[#CCF5DC] text-[#146C34]'
                                      : inv.status === 'partial'
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-rose-100 text-rose-700'
                                  }`}
                                >
                                  {inv.status}
                                </span>
                              </td>
                              <td
                                className="px-4 py-3 text-right"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  window.open(`/print/invoice/${inv._id}`, '_blank');
                                }}
                              >
                                <button
                                  type="button"
                                  className="p-1.5 rounded-lg hover:bg-[#EFF5FF] text-[#0E3D8C]"
                                  title="Print Invoice"
                                >
                                  <Printer className="w-4 h-4" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ==================== TAB: QUOTATIONS ==================== */}
            {activeTab === 'quotations' && (
              <div className="bg-white border border-[#DCE4F0] rounded-2xl shadow-sm overflow-hidden">
                <div className="bg-gradient-to-r from-[#DCE8FC] to-[#EBF2FE] px-5 py-3.5 border-b border-[#D2E0F7] flex items-center justify-between">
                  <h3 className="text-[17px] font-bold text-[#0E3D8C]">Quotations ({quotations.length})</h3>
                  {!isNew && (
                    <button
                      type="button"
                      onClick={() => router.push(`/dashboard/quotations/new?customer=${customerId}`)}
                      className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#0E3D8C] text-white hover:bg-[#0A2F6E]"
                    >
                      + Add Quotation
                    </button>
                  )}
                </div>
                <div className="p-5">
                  {quotations.length === 0 ? (
                    <div className="py-10 text-center text-sm text-[#64748B]">No quotations created for this customer yet.</div>
                  ) : (
                    <div className="space-y-3">
                      {quotations.map((q) => (
                        <div
                          key={q._id}
                          onClick={() => router.push(`/dashboard/quotations/${q._id}/edit`)}
                          className="p-4 rounded-xl border border-[#DCE4F0] hover:border-[#93C5FD] flex flex-wrap items-center justify-between gap-3 cursor-pointer transition-colors"
                        >
                          <div>
                            <div className="text-sm font-bold text-[#0F1D3A]">
                              {q.quotationNumber} &bull; {q.lineItems?.length || 0} item(s)
                            </div>
                            <div className="text-xs text-[#64748B] mt-0.5">
                              Date: {new Date(q.quotationDate || q.createdAt).toLocaleDateString('en-IN')}
                              {q.soldBy ? ` • Salesperson: ${q.soldBy}` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="text-base font-extrabold text-[#0E3D8C]">{fmtINR(q.grandTotal || 0)}</span>
                            <span className="px-3 py-1 rounded-full text-xs font-semibold bg-[#DBEAFE] text-[#1D4ED8] uppercase">
                              {q.status || 'Active'}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ==================== TAB: PAYMENTS ==================== */}
            {activeTab === 'payments' && (
              <div className="bg-white border border-[#DCE4F0] rounded-2xl shadow-sm overflow-hidden">
                <div className="bg-gradient-to-r from-[#DCE8FC] to-[#EBF2FE] px-5 py-3.5 border-b border-[#D2E0F7] flex items-center justify-between">
                  <h3 className="text-[17px] font-bold text-[#0E3D8C]">Payment History ({paymentTxns.length})</h3>
                  {!isNew && (
                    <button
                      type="button"
                      onClick={() => setShowPaymentModal(true)}
                      className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#15803D] text-white hover:bg-[#166534]"
                    >
                      + Record Payment
                    </button>
                  )}
                </div>
                <div className="p-5">
                  {paymentTxns.length === 0 ? (
                    <div className="py-10 text-center text-sm text-[#64748B]">No payment receipts recorded yet.</div>
                  ) : (
                    <div className="overflow-x-auto border border-[#DCE4F0] rounded-xl">
                      <table className="w-full text-sm text-left">
                        <thead className="bg-[#F4F7FC] text-[#1E3A5F] text-xs uppercase font-bold">
                          <tr>
                            <th className="px-4 py-3">Date</th>
                            <th className="px-4 py-3">Description / Mode</th>
                            <th className="px-4 py-3">Reference</th>
                            <th className="px-4 py-3 text-right">Amount</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E8EEF7]">
                          {paymentTxns.map((txn) => (
                            <tr key={txn._id} className="hover:bg-[#F8FAFD]">
                              <td className="px-4 py-3 text-[#475569] whitespace-nowrap">
                                {new Date(txn.date).toLocaleDateString('en-IN')}
                              </td>
                              <td className="px-4 py-3 font-medium text-[#0F1D3A]">{txn.description}</td>
                              <td className="px-4 py-3 text-xs font-mono text-[#64748B]">{txn.referenceId || '—'}</td>
                              <td className="px-4 py-3 text-right font-extrabold text-[#146C34]">
                                {fmtINR(txn.credit || 0)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ==================== TAB: MEASUREMENTS ==================== */}
            {activeTab === 'measurements' && (
              <div className="bg-white border border-[#DCE4F0] rounded-2xl shadow-sm overflow-hidden">
                <div className="bg-gradient-to-r from-[#DCE8FC] to-[#EBF2FE] px-5 py-3.5 border-b border-[#D2E0F7] flex items-center justify-between">
                  <h3 className="text-[17px] font-bold text-[#0E3D8C]">
                    Room Measurements &amp; Estimations ({unifiedMeasurements.length})
                  </h3>
                  {!isNew && (
                    <button
                      type="button"
                      onClick={() => setShowAddMeasurementModal(true)}
                      className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#192E55] text-white hover:bg-[#112242]"
                    >
                      + Add Measurement
                    </button>
                  )}
                </div>
                <div className="p-5">
                  {unifiedMeasurements.length === 0 ? (
                    <div className="py-10 text-center text-sm text-[#64748B]">
                      {isNew ? 'Save the customer profile first to record room measurements.' : 'No measurements or estimations linked yet.'}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {unifiedMeasurements.map((m, idx) => (
                        <div key={m.id || idx} className="border border-[#DCE4F0] rounded-xl p-4 bg-[#FCFDFE] hover:shadow-sm">
                          <div className="flex gap-3.5">
                            <div className="w-24 h-20 rounded-lg overflow-hidden border border-[#E2E8F0] shrink-0">
                              <RoomThumbnailSVG theme={m.theme} />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-start justify-between gap-2">
                                <h4 className="font-bold text-[#0F1D3A] text-sm truncate">{m.title}</h4>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                                    m.status === 'Installed'
                                      ? 'bg-[#CCF5DC] text-[#146C34]'
                                      : 'bg-[#E0ECFF] text-[#1D4ED8]'
                                  }`}
                                >
                                  {m.status}
                                </span>
                              </div>
                              <p className="text-xs text-[#475569] mt-1">
                                {m.location} &bull; {m.date}
                              </p>
                              <p className="text-xs font-medium text-[#1E293B] mt-1 truncate">{m.windows}</p>
                              <div className="mt-2.5 flex gap-2">
                                <button
                                  type="button"
                                  onClick={() => setViewingMeasurement(m)}
                                  className="px-2.5 py-1 text-xs font-semibold bg-white border border-[#CBD5E1] rounded-lg hover:bg-[#EFF5FF] text-[#0E3D8C]"
                                >
                                  Full Spec Sheet
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ==================== TAB: ACTIVITY LOG ==================== */}
            {activeTab === 'activity' && (
              <div className="bg-white border border-[#DCE4F0] rounded-2xl shadow-sm overflow-hidden">
                <div className="bg-gradient-to-r from-[#DCE8FC] to-[#EBF2FE] px-5 py-3.5 border-b border-[#D2E0F7]">
                  <h3 className="text-[17px] font-bold text-[#0E3D8C]">Complete Activity Audit Log</h3>
                </div>
                <div className="p-5">
                  {unifiedActivities.length === 0 ? (
                    <div className="py-10 text-center text-sm text-[#64748B]">No activity history yet.</div>
                  ) : (
                    <div className="space-y-3">
                      {unifiedActivities.map((a, idx) => (
                        <div key={idx} className="flex items-start gap-3.5 p-3.5 rounded-xl bg-[#F8FAFD] border border-[#E5ECF6]">
                          <span
                            className={`w-3 h-3 rounded-full mt-1 shrink-0 ${
                              a.color === 'green'
                                ? 'bg-[#16A34A]'
                                : a.color === 'gold'
                                ? 'bg-[#D99B26]'
                                : 'bg-[#1D63ED]'
                            }`}
                          />
                          <div>
                            <div className="text-sm font-bold text-[#0F1D3A]">{a.title}</div>
                            <div className="text-xs text-[#64748B] mt-0.5">{a.meta}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* RIGHT SIDEBAR PANEL (4 cols) */}
          <div className="lg:col-span-4 space-y-5">
            <MeasurementHistorySidebarCard
              isNew={isNew}
              measurements={unifiedMeasurements}
              onAddMeasurement={() => setShowAddMeasurementModal(true)}
              onViewMeasurement={(m) => setViewingMeasurement(m)}
              onViewAll={() => setActiveTab('measurements')}
            />

            {/* Recent Activity Card */}
            <div className="bg-white border border-[#DCE4F0] rounded-2xl shadow-sm overflow-hidden">
              <div className="bg-[#192E55] px-5 py-3 flex items-center justify-between">
                <h3 className="text-[15.5px] font-bold text-white tracking-tight">Recent Activity</h3>
                <button
                  type="button"
                  onClick={() => setActiveTab('activity')}
                  className="text-xs font-semibold text-blue-100 hover:text-white underline underline-offset-2"
                >
                  View All &rarr;
                </button>
              </div>
              <div className="p-5">
                {unifiedActivities.length === 0 ? (
                  <div className="py-6 px-4 text-center">
                    <History className="w-9 h-9 text-[#94A3B8] mx-auto mb-2" />
                    <div className="text-sm font-bold text-[#334155]">No recent activity</div>
                    <p className="text-xs text-[#64748B] mt-1">Activity will be logged after customer creation.</p>
                  </div>
                ) : (
                  <div className="relative pl-5 space-y-4">
                    <div className="absolute left-[5px] top-2 bottom-2 w-[1.5px] bg-[#CBD5E1]" />
                    {unifiedActivities.slice(0, 4).map((a, idx) => (
                      <div key={idx} className="relative">
                        <span
                          className={`absolute -left-[20px] top-1 w-3 h-3 rounded-full ring-4 ring-white ${
                            a.color === 'green'
                              ? 'bg-[#16A34A]'
                              : a.color === 'gold'
                              ? 'bg-[#D99B26]'
                              : 'bg-[#1D63ED]'
                          }`}
                        />
                        <div className="text-[13px] font-bold text-[#0F1D3A] leading-snug">{a.title}</div>
                        <div className="text-[11.5px] text-[#64748B] mt-0.5">{a.meta}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* ==================== MODALS ==================== */}
      {showDirectoryModal && (
        <div
          className="fixed inset-0 bg-[#0F1D3A]/55 backdrop-blur-[2px] z-50 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowDirectoryModal(false);
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl border border-[#DCE4F0] w-full max-w-lg overflow-hidden">
            <div className="bg-[#192E55] px-5 py-4 flex items-center justify-between text-white">
              <div>
                <h3 className="font-bold text-base">Customer Directory</h3>
                <p className="text-xs text-blue-200">Select a customer to edit or create a new profile</p>
              </div>
              <button type="button" onClick={() => setShowDirectoryModal(false)} className="text-white/80 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 border-b border-[#E8EEF7]">
              <div className="relative">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={directorySearch}
                  onChange={(e) => setDirectorySearch(e.target.value)}
                  placeholder="Search customer by name, code or mobile..."
                  className="w-full pl-9 pr-3 py-2 text-sm border border-[#CBD5E1] rounded-xl focus:outline-none focus:border-[#1D56C1]"
                />
              </div>
            </div>
            <div className="p-4 max-h-[55vh] overflow-y-auto space-y-2.5">
              {loadingDirectory ? (
                <div className="py-10 flex justify-center">
                  <Loader2 className="w-6 h-6 animate-spin text-[#0E3D8C]" />
                </div>
              ) : (
                directoryCustomers
                  .filter((c) => {
                    const q = directorySearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      String(c.name || '').toLowerCase().includes(q) ||
                      String(c.mobile || '').toLowerCase().includes(q) ||
                      String(c.partyCode || '').toLowerCase().includes(q)
                    );
                  })
                  .map((c) => (
                    <div
                      key={c._id}
                      onClick={() => {
                        setShowDirectoryModal(false);
                        router.push(`/dashboard/customers/${c._id}`);
                      }}
                      className={`p-3 rounded-xl border cursor-pointer flex items-center justify-between gap-3 transition-all ${
                        c._id === customerId ? 'border-[#0E3D8C] bg-[#EFF5FF]' : 'border-[#DCE4F0] hover:bg-[#F8FAFD]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-full bg-[#C9DFF8] text-[#0D397F] font-bold flex items-center justify-center shrink-0">
                          {String(c.name || 'C').charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#0F1D3A] truncate">{c.name}</div>
                          <div className="text-xs text-[#64748B]">
                            {c.partyCode || c._id.slice(-6).toUpperCase()} &bull; {c.mobile || 'No mobile'}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`text-xs font-bold ${
                          formatAccountingBalance(c.currentBalance || 0, 'customer').colorClass
                        }`}
                      >
                        {formatAccountingBalance(c.currentBalance || 0, 'customer').text}
                      </span>
                    </div>
                  ))
              )}
            </div>
            <div className="p-4 border-t border-[#E8EEF7] bg-[#F8FAFD] flex items-center justify-between">
              <button
                type="button"
                onClick={() => setShowDirectoryModal(false)}
                className="px-4 py-2 rounded-xl border border-[#CBD5E1] text-xs font-semibold text-[#334155]"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowDirectoryModal(false);
                  router.push('/dashboard/customers/new');
                }}
                className="px-4 py-2 rounded-xl bg-[#0E3D8C] text-white text-xs font-semibold flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add New Customer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Credit Limit Modal */}
      {showCreditModal && (
        <div
          className="fixed inset-0 bg-[#0F1D3A]/55 backdrop-blur-[2px] z-50 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowCreditModal(false);
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl border border-[#DCE4F0] w-full max-w-md overflow-hidden">
            <div className="bg-[#192E55] px-5 py-4 flex items-center justify-between text-white">
              <h3 className="font-bold text-base">Configure Credit Limit</h3>
              <button type="button" onClick={() => setShowCreditModal(false)} className="text-white/80 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1.5">Approved Credit Limit (₹)</label>
                <input
                  type="number"
                  min={0}
                  step={5000}
                  value={creditDraft.creditLimit}
                  onChange={(e) => setCreditDraft({ ...creditDraft, creditLimit: Math.max(0, Number(e.target.value) || 0) })}
                  className="w-full px-3.5 py-2.5 text-base font-bold border border-[#CBD5E1] rounded-xl text-[#4C1D95]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1.5">Credit Period (Days)</label>
                <select
                  value={creditDraft.creditDays}
                  onChange={(e) => setCreditDraft({ ...creditDraft, creditDays: Number(e.target.value) || 30 })}
                  className="w-full px-3.5 py-2.5 text-sm font-medium border border-[#CBD5E1] rounded-xl"
                >
                  {[0, 7, 15, 30, 45, 60, 90].map((d) => (
                    <option key={d} value={d}>
                      {d} Days
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreditModal(false)}
                  className="px-4 py-2 rounded-xl border border-[#CBD5E1] text-sm font-semibold text-[#334155]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleApplyCreditLimit}
                  className="px-5 py-2 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-sm font-semibold"
                >
                  Apply Limit
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Record Payment Modal (Real BizERP Backend Payment + UPI + Bank Sync) */}
      {showPaymentModal && (
        <div
          className="fixed inset-0 bg-[#0F1D3A]/55 backdrop-blur-[2px] z-50 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowPaymentModal(false);
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl border border-[#DCE4F0] w-full max-w-md overflow-hidden">
            <div className="bg-[#15803D] px-5 py-4 flex items-center justify-between text-white">
              <h3 className="font-bold text-base">Receive Customer Payment</h3>
              <button type="button" onClick={() => setShowPaymentModal(false)} className="text-white/80 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="p-3 rounded-xl bg-[#FDF2F4] border border-[#F8D3DA] flex items-center justify-between text-sm">
                <span className="font-semibold text-[#9F1D2C]">Current Balance</span>
                <span className={`font-extrabold ${balanceDisplay.colorClass}`}>{balanceDisplay.text}</span>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1.5">Amount Received (₹) *</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={paymentForm.amount}
                  onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                  placeholder="0.00"
                  className="w-full px-3.5 py-2.5 text-sm font-bold border border-[#CBD5E1] rounded-xl"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#334155] mb-1.5">Payment Mode</label>
                  <select
                    value={paymentForm.paymentMode}
                    onChange={(e) => setPaymentForm({ ...paymentForm, paymentMode: e.target.value })}
                    className="w-full px-3 py-2.5 text-sm border border-[#CBD5E1] rounded-xl"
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
                  <label className="block text-xs font-bold text-[#334155] mb-1.5">Date</label>
                  <input
                    type="date"
                    value={paymentForm.date}
                    onChange={(e) => setPaymentForm({ ...paymentForm, date: e.target.value })}
                    className="w-full px-3 py-2.5 text-sm border border-[#CBD5E1] rounded-xl"
                  />
                </div>
              </div>

              {paymentForm.paymentMode === 'UPI' && (
                <div>
                  <label className="block text-xs font-bold text-[#334155] mb-1.5">UPI App / Account</label>
                  <select
                    value={paymentForm.upiApp}
                    onChange={(e) => setPaymentForm({ ...paymentForm, upiApp: e.target.value })}
                    className="w-full px-3 py-2.5 text-sm border border-[#CBD5E1] rounded-xl"
                  >
                    {UPI_APP_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {['Bank Transfer', 'UPI', 'Cheque', 'NEFT', 'RTGS'].includes(paymentForm.paymentMode) && (
                <div>
                  <label className="block text-xs font-bold text-[#334155] mb-1.5">Bank Account *</label>
                  <select
                    value={paymentForm.bankId}
                    onChange={(e) => setPaymentForm({ ...paymentForm, bankId: e.target.value })}
                    className="w-full px-3 py-2.5 text-sm border border-[#CBD5E1] rounded-xl"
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

              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1.5">UTR / Reference No.</label>
                <input
                  type="text"
                  value={paymentForm.referenceNo}
                  onChange={(e) => setPaymentForm({ ...paymentForm, referenceNo: e.target.value })}
                  placeholder="Optional UTR / Cheque No."
                  className="w-full px-3 py-2.5 text-sm border border-[#CBD5E1] rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1.5">Narration / Notes</label>
                <textarea
                  rows={2}
                  value={paymentForm.notes}
                  onChange={(e) => setPaymentForm({ ...paymentForm, notes: e.target.value })}
                  placeholder="Enter ledger narration..."
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-xl resize-none"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPaymentModal(false)}
                  className="px-4 py-2 rounded-xl border border-[#CBD5E1] text-sm font-semibold text-[#334155]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handlePaymentSubmit}
                  className="px-5 py-2 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-sm font-semibold"
                >
                  Save Payment
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add Manual Adjustment Modal */}
      {showAdjustmentModal && (
        <div
          className="fixed inset-0 bg-[#0F1D3A]/55 backdrop-blur-[2px] z-50 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowAdjustmentModal(false);
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl border border-[#DCE4F0] w-full max-w-md overflow-hidden">
            <div className="bg-[#0E3D8C] px-5 py-4 flex items-center justify-between text-white">
              <h3 className="font-bold text-base">Add Manual Ledger Adjustment</h3>
              <button type="button" onClick={() => setShowAdjustmentModal(false)} className="text-white/80 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="flex gap-6">
                <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
                  <input
                    type="radio"
                    checked={adjustmentForm.type === 'Debit'}
                    onChange={() => setAdjustmentForm({ ...adjustmentForm, type: 'Debit' })}
                    className="accent-[#0E3D8C]"
                  />
                  Debit (+)
                </label>
                <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
                  <input
                    type="radio"
                    checked={adjustmentForm.type === 'Credit'}
                    onChange={() => setAdjustmentForm({ ...adjustmentForm, type: 'Credit' })}
                    className="accent-[#0E3D8C]"
                  />
                  Credit (-)
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#334155] mb-1">Date</label>
                  <input
                    type="date"
                    value={adjustmentForm.date}
                    onChange={(e) => setAdjustmentForm({ ...adjustmentForm, date: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#334155] mb-1">Amount (₹)</label>
                  <input
                    type="number"
                    value={adjustmentForm.amount}
                    onChange={(e) => setAdjustmentForm({ ...adjustmentForm, amount: e.target.value })}
                    placeholder="0.00"
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1">Particulars / Notes</label>
                <input
                  type="text"
                  value={adjustmentForm.description}
                  onChange={(e) => setAdjustmentForm({ ...adjustmentForm, description: e.target.value })}
                  placeholder="E.g. Discount / Opening Correction"
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAdjustmentModal(false)}
                  className="px-4 py-2 rounded-xl border border-[#CBD5E1] text-sm font-semibold text-[#334155]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleAdjustmentSubmit}
                  className="px-5 py-2 rounded-xl bg-[#0E3D8C] text-white text-sm font-semibold"
                >
                  Save Adjustment
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Ledger Entry Modal */}
      {showEditLedgerModal && (
        <div
          className="fixed inset-0 bg-[#0F1D3A]/55 backdrop-blur-[2px] z-50 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowEditLedgerModal(false);
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl border border-[#DCE4F0] w-full max-w-md overflow-hidden">
            <div className="bg-[#192E55] px-5 py-4 flex items-center justify-between text-white">
              <h3 className="font-bold text-base">Edit Ledger Entry</h3>
              <button type="button" onClick={() => setShowEditLedgerModal(false)} className="text-white/80 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#334155] mb-1">Date</label>
                  <input
                    type="date"
                    value={editLedgerForm.date}
                    onChange={(e) => setEditLedgerForm({ ...editLedgerForm, date: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#334155] mb-1">Amount (₹)</label>
                  <input
                    type="number"
                    value={editLedgerForm.amount}
                    onChange={(e) => setEditLedgerForm({ ...editLedgerForm, amount: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1">Particulars / Notes</label>
                <input
                  type="text"
                  value={editLedgerForm.description}
                  onChange={(e) => setEditLedgerForm({ ...editLedgerForm, description: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowEditLedgerModal(false)}
                  className="px-4 py-2 rounded-xl border border-[#CBD5E1] text-sm font-semibold text-[#334155]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleEditLedgerSubmit}
                  className="px-5 py-2 rounded-xl bg-[#0E3D8C] text-white text-sm font-semibold"
                >
                  Save Changes
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Measurement Modals */}
      {showAddMeasurementModal && (
        <AddMeasurementModal
          defaultLocation={[form.city, form.state].filter(Boolean).join(', ') || 'Surat'}
          onClose={() => setShowAddMeasurementModal(false)}
          onSave={handleAddMeasurement}
        />
      )}
      {viewingMeasurement && (
        <ViewMeasurementModal measurement={viewingMeasurement} onClose={() => setViewingMeasurement(null)} />
      )}

      {/* Discard Confirmation Modal */}
      {showDiscardModal && (
        <div className="fixed inset-0 bg-[#0F1D3A]/55 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-[#DCE4F0] max-w-md w-full p-6">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-full bg-[#FEF3C7] text-[#D97706] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-[#0F1D3A]">Discard Unsaved Changes?</h3>
            </div>
            <p className="text-sm text-[#475569]">
              You have unsaved edits on this customer form. Are you sure you want to leave without saving?
            </p>
            <div className="flex justify-end gap-2.5 mt-6">
              <button
                type="button"
                onClick={() => setShowDiscardModal(false)}
                className="px-4 py-2 rounded-xl border border-[#CBD5E1] text-sm font-semibold text-[#334155]"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={() => router.push('/dashboard/customers')}
                className="px-4 py-2 rounded-xl bg-[#DC2626] text-white text-sm font-semibold"
              >
                Discard Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Customer Modal */}
      {showDeleteModal && (
        <div className="fixed inset-0 bg-[#0F1D3A]/55 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-[#DCE4F0] max-w-md w-full p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900">Delete Customer Account?</h3>
                <p className="text-xs text-slate-500">
                  This will remove <strong>{form.name} (#{shortCode})</strong> from active customers.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteCustomer}
                className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold disabled:opacity-50"
              >
                {deleting ? 'Deleting...' : 'Yes, Delete Account'}
              </button>
            </div>
          </div>
        </div>
      )}

      <EmailShareModal
        docType="ledger"
        documentSummary={null}
        ledgerPayload={emailLedgerTarget}
        onClose={() => setEmailLedgerTarget(null)}
      />
    </div>
  );
}
