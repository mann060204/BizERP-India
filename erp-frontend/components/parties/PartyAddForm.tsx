'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Topbar from '../layout/Topbar';
import PartyAvatarCard from './PartyAvatarCard';
import { customersApi, suppliersApi } from '../../lib/erp-api';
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
  computePartyProgress,
  getSamplePartyForm,
  inferPriceCategoryFromCustomerType,
} from '../../lib/partyUtils';
import {
  Sparkles,
  MapPin,
  ShieldCheck,
  Landmark,
  FileText,
  Wand2,
  Award,
  Info,
  AlertTriangle,
  UploadCloud,
  Save,
  RotateCcw,
  ChevronRight,
  X,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import toast from 'react-hot-toast';

interface PartyAddFormProps {
  entityType: PartyEntityType;
  mode?: 'page' | 'modal';
  partyToEdit?: any;
  onClose?: () => void;
  onSaved?: (party: any) => void;
}

export default function PartyAddForm({
  entityType,
  mode = 'page',
  partyToEdit,
  onClose,
  onSaved,
}: PartyAddFormProps) {
  const router = useRouter();
  const isSupplier = entityType === 'supplier';
  const labelSingular = isSupplier ? 'Supplier' : 'Customer';
  const labelPlural = isSupplier ? 'Suppliers' : 'Customers';
  const listRoute = isSupplier ? '/dashboard/suppliers' : '/dashboard/customers';

  const [form, setForm] = useState<PartyFormState>(() =>
    partyToEdit ? mapPartyToForm(partyToEdit, entityType) : createEmptyPartyForm(entityType),
  );
  const [photo, setPhoto] = useState<string | null>(partyToEdit?.photo || null);
  const [viewMode, setViewMode] = useState<'tabbed' | 'full'>('tabbed');
  const [activeTab, setActiveTab] = useState<number>(0);
  const [saving, setSaving] = useState(false);
  const [panAutoFilled, setPanAutoFilled] = useState(false);
  const [gstinVerified, setGstinVerified] = useState(false);
  const [udyamVerified, setUdyamVerified] = useState(false);
  const [errors, setErrors] = useState<Record<string, boolean>>({});
  const kycInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (partyToEdit) {
      setForm(mapPartyToForm(partyToEdit, entityType));
      setPhoto(partyToEdit.photo || null);
    }
  }, [partyToEdit, entityType]);

  const categories = isSupplier ? SUPPLIER_CATEGORIES : CUSTOMER_CATEGORIES;
  const gstParsed = parseGstinDetails(form.gstin);
  const progressPct = computePartyProgress(form);
  const ifscValid = form.ifsc.trim().length > 0 && IFSC_REGEX.test(form.ifsc.trim());
  const udyamValid = form.udyamNo.trim().length > 0 && UDYAM_REGEX.test(form.udyamNo.trim());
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
    if (errors[key as string]) {
      setErrors((prev) => ({ ...prev, [key as string]: false }));
    }
  };

  const handleStateSelect = (stateCode: string) => {
    const st = getStateByCode(stateCode);
    setForm((prev) => ({
      ...prev,
      stateCode: st?.code || '',
      state: st?.name || '',
    }));
    if (errors.state) setErrors((prev) => ({ ...prev, state: false }));
  };

  const handleCountryChange = (val: string) => {
    const code = COUNTRY_CODES[val] || '';
    setForm((prev) => ({
      ...prev,
      country: val,
      ...(code ? { mobileCode: code, contactPersonCode: code } : {}),
    }));
  };

  const handleGstinInput = (raw: string) => {
    const parsed = parseGstinDetails(raw);
    setGstinVerified(false);
    setForm((prev) => {
      const next: PartyFormState = { ...prev, gstin: parsed.cleaned };
      if (parsed.isValid) {
        if (parsed.stateCode && parsed.stateName) {
          next.stateCode = parsed.stateCode;
          next.state = parsed.stateName;
        }
        if (parsed.pan) {
          next.panNo = parsed.pan;
        }
        if (next.gstType === 'Unregistered') {
          next.gstType = 'Regular';
        }
      }
      return next;
    });
    if (parsed.isValid && parsed.pan) {
      setPanAutoFilled(true);
      toast.success(
        `Smart Auto-Fill: State ${parsed.stateCode ? `(${parsed.stateCode} - ${parsed.stateName})` : ''} & PAN (${parsed.pan}) extracted!`,
      );
    }
  };

  const handleVerifyGstin = () => {
    if (!gstParsed.isValid) {
      toast.error('Please enter a valid 15-character GSTIN first.');
      return;
    }
    setGstinVerified(true);
    toast.success(`GSTIN ${form.gstin} format verified (${gstParsed.stateCode} - ${gstParsed.stateName}).`);
  };

  const handleVerifyUdyam = () => {
    if (!udyamValid) {
      toast.error('Enter a valid UDYAM No. in format UDYAM-XX-00-0000000.');
      return;
    }
    setUdyamVerified(true);
    toast.success(`MSME Registration ${form.udyamNo} verified.`);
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

  const handleFillSample = () => {
    const sample = getSamplePartyForm(entityType);
    setForm(sample);
    setPanAutoFilled(true);
    setGstinVerified(false);
    setUdyamVerified(false);
    setErrors({});
    toast.success(`Sample Indian ${labelSingular} details populated!`);
  };

  const handleReset = () => {
    setForm(partyToEdit ? mapPartyToForm(partyToEdit, entityType) : createEmptyPartyForm(entityType));
    setPhoto(partyToEdit?.photo || null);
    setPanAutoFilled(false);
    setGstinVerified(false);
    setUdyamVerified(false);
    setErrors({});
    toast('Form reset to default.');
  };

  const validateAndSave = async (addAnother = false) => {
    const nextErrors: Record<string, boolean> = {};
    if (!form.name.trim()) nextErrors.name = true;
    if (!/^\d{10}$/.test(form.mobile.trim())) nextErrors.mobile = true;
    if (!form.billingAddress.trim()) nextErrors.billingAddress = true;
    if (!form.state.trim()) nextErrors.state = true;

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      if (viewMode === 'tabbed') setActiveTab(0);
      toast.error('Please fill all required fields highlighted in red.');
      return;
    }

    if (form.contactPersonNumber.trim() && !/^\d{10}$/.test(form.contactPersonNumber.trim())) {
      if (viewMode === 'tabbed') setActiveTab(0);
      toast.error('Contact Person No. must be exactly 10 digits.');
      return;
    }

    setSaving(true);
    try {
      const payload = buildPartyPayload(form, photo, entityType, Boolean(partyToEdit?._id));
      const api = isSupplier ? suppliersApi : customersApi;

      let savedRecord: any;
      if (partyToEdit?._id) {
        const { data } = await api.update(partyToEdit._id, payload);
        savedRecord = data.supplier || data.Supplier || data.customer || data;
        toast.success(`${labelSingular} updated successfully!`);
      } else {
        const { data } = await api.create(payload);
        savedRecord = data.supplier || data.Supplier || data.customer || data;
        toast.success(`${labelSingular} saved successfully!`);
      }

      if (onSaved) {
        onSaved(savedRecord);
        return;
      }

      if (addAnother) {
        setForm(createEmptyPartyForm(entityType));
        setPhoto(null);
        setPanAutoFilled(false);
        setGstinVerified(false);
        setUdyamVerified(false);
        setActiveTab(0);
        return;
      }

      router.push(listRoute);
    } catch (e: any) {
      toast.error(e.response?.data?.message || `Failed to save ${labelSingular.toLowerCase()}`);
    } finally {
      setSaving(false);
    }
  };

  const tabItems = [
    { id: 0, label: '1. Basic & Address', icon: MapPin },
    { id: 1, label: '2. Tax, GST & MSME', icon: ShieldCheck, badge: 'Smart' },
    { id: 2, label: '3. Account, Credit & Bank', icon: Landmark },
    { id: 3, label: '4. KYC & Other Details', icon: FileText },
  ];

  const isSectionVisible = (idx: number) => viewMode === 'full' || activeTab === idx;

  const formBody = (
    <div className="space-y-5">
      {/* Top Utility Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <span>{labelPlural}</span>
          <ChevronRight className="w-3.5 h-3.5" />
          <span className="text-slate-800 font-semibold">
            {partyToEdit?._id ? `Edit ${labelSingular}` : `Add New ${labelSingular}`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!partyToEdit?._id && (
            <button
              type="button"
              onClick={handleFillSample}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-semibold transition shadow-2xs"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-600" />
              Fill Sample Indian {labelSingular}
            </button>
          )}

          <div className="inline-flex items-center p-1 rounded-xl bg-slate-200/70 border border-slate-200">
            <button
              type="button"
              onClick={() => setViewMode('tabbed')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                viewMode === 'tabbed'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tabbed View
            </button>
            <button
              type="button"
              onClick={() => setViewMode('full')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                viewMode === 'full'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Full Page View
            </button>
          </div>
        </div>
      </div>

      {/* Party Identity Header Card */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row gap-5 items-start lg:items-center">
          <PartyAvatarCard entityType={entityType} photo={photo} onChange={setPhoto} variant="compact" />

          <div className="flex-1 w-full grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {labelSingular} / Legal Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => updateField('name', e.target.value)}
                placeholder={isSupplier ? 'e.g. Shree Laxmi Fabrics Pvt. Ltd.' : 'e.g. Anand Decor Studio'}
                className={`w-full px-3 py-2 rounded-xl border text-sm focus:outline-none focus:ring-2 transition ${
                  errors.name
                    ? 'border-red-500 ring-2 ring-red-100'
                    : 'border-slate-300 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A]'
                }`}
              />
              {errors.name && <p className="text-[11px] text-red-600 mt-1">{labelSingular} name is required.</p>}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Trade / Brand Name</label>
              <input
                type="text"
                value={form.tradeName}
                onChange={(e) => updateField('tradeName', e.target.value)}
                placeholder={isSupplier ? 'e.g. Laxmi Home Textiles' : 'e.g. Anand Furnishings'}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A] transition"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">{labelSingular} Category</label>
              <select
                value={form.category}
                onChange={(e) => updateField('category', e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A] transition"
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
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A] transition"
                >
                  {CUSTOMER_TYPES.map((ct) => (
                    <option key={ct} value={ct}>
                      {ct}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex items-end justify-between gap-3">
              <div className="flex-1">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">{labelSingular} Code</label>
                <input
                  type="text"
                  value={form.partyCode}
                  onChange={(e) => updateField('partyCode', e.target.value.toUpperCase())}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 font-mono text-xs font-semibold focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>
              <div className="pb-1">
                <label className="block text-[11px] font-semibold text-slate-500 mb-1 text-center">Active</label>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.accountStatus === 'ACTIVE'}
                    onChange={(e) => updateField('accountStatus', e.target.checked ? 'ACTIVE' : 'DISABLED')}
                    className="sr-only peer"
                  />
                  <div className="w-10 h-5 bg-slate-200 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600" />
                </label>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Tab Navigation */}
      {viewMode === 'tabbed' && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {tabItems.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition ${
                  active
                    ? 'bg-[#1E3A8A] text-white shadow-xs'
                    : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
                {tab.badge && (
                  <span
                    className={`px-1.5 py-0.5 text-[10px] rounded-md font-bold ${
                      active ? 'bg-amber-300 text-amber-950' : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* SECTION 1: BASIC & ADDRESS */}
      {isSectionVisible(0) && (
        <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-6">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-[#1E3A8A]/10 text-[#1E3A8A] flex items-center justify-center text-xs font-bold">
                1
              </span>
              Basic Contact & Address Details
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Primary contact person, communication channels, and billing/{isSupplier ? 'godown' : 'shipping'} locations.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Contact Person Name</label>
              <input
                type="text"
                value={form.contactPersonName}
                onChange={(e) => updateField('contactPersonName', e.target.value)}
                placeholder="e.g. Rajeshbhai Patel"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A]"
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
                  className="w-14 text-center px-2 rounded-l-xl border border-r-0 border-slate-300 bg-slate-50 text-slate-700 text-xs font-semibold focus:outline-none"
                />
                <input
                  type="tel"
                  maxLength={10}
                  value={form.mobile}
                  onChange={(e) => updateField('mobile', e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="9825012345"
                  className={`w-full px-3 py-2 rounded-r-xl border text-sm font-mono focus:outline-none focus:ring-2 ${
                    errors.mobile
                      ? 'border-red-500 ring-2 ring-red-100'
                      : 'border-slate-300 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A]'
                  }`}
                />
              </div>
              <div className="flex items-center justify-between mt-1.5">
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.sameWhatsapp}
                    onChange={(e) => updateField('sameWhatsapp', e.target.checked)}
                    className="rounded border-slate-300 text-emerald-600"
                  />
                  <span>Same on WhatsApp</span>
                </label>
              </div>
              {errors.mobile && (
                <p className="text-[11px] text-red-600 mt-1">Valid 10-digit mobile number is required.</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Person No. / Alternate Phone
              </label>
              <div className="flex gap-1.5">
                <input
                  type="tel"
                  maxLength={10}
                  value={form.contactPersonNumber}
                  onChange={(e) =>
                    updateField('contactPersonNumber', e.target.value.replace(/\D/g, '').slice(0, 10))
                  }
                  placeholder="10-digit person no."
                  className="w-1/2 px-2.5 py-2 rounded-xl border border-slate-300 text-xs font-mono focus:outline-none focus:border-[#1E3A8A]"
                />
                <input
                  type="tel"
                  value={form.phoneNo}
                  onChange={(e) => updateField('phoneNo', e.target.value)}
                  placeholder="Landline"
                  className="w-1/2 px-2.5 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email ID</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => updateField('email', e.target.value)}
                placeholder="accounts@business.in"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A]"
              />
            </div>
          </div>

          {/* Billing Address */}
          <div className="pt-2 border-t border-slate-100">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">Billing Address</h3>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="lg:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Street / Building / Address <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={2}
                  value={form.billingAddress}
                  onChange={(e) => updateField('billingAddress', e.target.value)}
                  placeholder="Shop / Plot No., Building Name, Area, Landmark..."
                  className={`w-full px-3 py-2 rounded-xl border text-sm focus:outline-none focus:ring-2 ${
                    errors.billingAddress
                      ? 'border-red-500 ring-2 ring-red-100'
                      : 'border-slate-300 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A]'
                  }`}
                />
                {errors.billingAddress && (
                  <p className="text-[11px] text-red-600 mt-1">Billing address is required.</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">City</label>
                <input
                  type="text"
                  value={form.city}
                  onChange={(e) => updateField('city', e.target.value)}
                  placeholder="e.g. Surat"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    State <span className="text-red-500">*</span>
                  </label>
                  <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-[#1E3A8A] text-[11px] font-bold border border-indigo-100">
                    Code: {form.stateCode || getStateByName(form.state)?.code || '--'}
                  </span>
                </div>
                <select
                  value={form.stateCode || getStateByName(form.state)?.code || ''}
                  onChange={(e) => handleStateSelect(e.target.value)}
                  className={`w-full px-3 py-2 rounded-xl border text-sm bg-white focus:outline-none focus:ring-2 ${
                    errors.state
                      ? 'border-red-500 ring-2 ring-red-100'
                      : 'border-slate-300 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A]'
                  }`}
                >
                  <option value="">Select State</option>
                  {INDIAN_GST_STATES.map((st) => (
                    <option key={st.code} value={st.code}>
                      {st.code} - {st.name}
                    </option>
                  ))}
                </select>
                {errors.state && <p className="text-[11px] text-red-600 mt-1">Please select a state.</p>}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">PIN Code</label>
                  <input
                    type="text"
                    maxLength={6}
                    value={form.pinCode}
                    onChange={(e) => updateField('pinCode', e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="395002"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:border-[#1E3A8A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Country</label>
                  <input
                    type="text"
                    value={form.country}
                    onChange={(e) => handleCountryChange(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-sm text-slate-700"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Shipping / Godown Address */}
          <div className="pt-3 border-t border-slate-100">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                {isSupplier ? 'Shipping / Godown Address' : 'Shipping / Delivery Address'}
              </h3>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#1E3A8A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.sameAsBilling}
                  onChange={(e) => updateField('sameAsBilling', e.target.checked)}
                  className="rounded border-slate-300 text-[#1E3A8A]"
                />
                <span>Same as Billing Address</span>
              </label>
            </div>
            {!form.sameAsBilling && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-3">
                  <textarea
                    rows={2}
                    value={form.shippingAddress}
                    onChange={(e) => updateField('shippingAddress', e.target.value)}
                    placeholder={isSupplier ? 'Godown / Dispatch Warehouse Address...' : 'Delivery / Site Address...'}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#1E3A8A]"
                  />
                </div>
                <div>
                  <input
                    type="text"
                    value={form.shippingCity}
                    onChange={(e) => updateField('shippingCity', e.target.value)}
                    placeholder="City"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#1E3A8A]"
                  />
                </div>
                <div>
                  <input
                    type="text"
                    maxLength={6}
                    value={form.shippingPin}
                    onChange={(e) => updateField('shippingPin', e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="PIN Code"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:border-[#1E3A8A]"
                  />
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* SECTION 2: TAX, GST & MSME COMPLIANCE */}
      {isSectionVisible(1) && (
        <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-[#1E3A8A]/10 text-[#1E3A8A] flex items-center justify-center text-xs font-bold">
                  2
                </span>
                Tax, GST & MSME Compliance
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Entering a valid 15-digit GSTIN automatically extracts State Code, State, and PAN No.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold self-start sm:self-auto">
              <Wand2 className="w-3.5 h-3.5" /> Smart Indian Tax Auto-Fill
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">GST Registration Type</label>
              <select
                value={form.gstType}
                onChange={(e) => updateField('gstType', e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:border-[#1E3A8A]"
              >
                {GST_TYPES.map((gt) => (
                  <option key={gt} value={gt}>
                    {gt}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-slate-700">GSTIN / GST No. (15 Characters)</label>
                {form.gstin.length > 0 && (
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                      gstinVerified || gstParsed.isValid
                        ? 'text-emerald-700 bg-emerald-50'
                        : 'text-amber-700 bg-amber-50'
                    }`}
                  >
                    {gstinVerified
                      ? '✓ GSTIN Verified'
                      : gstParsed.isValid
                        ? 'Valid Format'
                        : `${form.gstin.length}/15 chars`}
                  </span>
                )}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={15}
                  disabled={form.gstType === 'Unregistered' || form.gstType === 'Overseas'}
                  value={form.gstin}
                  onChange={(e) => handleGstinInput(e.target.value)}
                  placeholder={
                    form.gstType === 'Unregistered' || form.gstType === 'Overseas'
                      ? 'Optional / Switch GST Type to Regular'
                      : 'e.g. 24AAFCJ1234K1Z5'
                  }
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono uppercase tracking-wider focus:outline-none focus:border-[#1E3A8A] disabled:bg-slate-100"
                />
                <button
                  type="button"
                  onClick={handleVerifyGstin}
                  className="px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-[#1E3A8A] border border-indigo-200 text-xs font-semibold transition whitespace-nowrap"
                >
                  Verify GSTIN
                </button>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">Format: 2-digit State Code + 10-char PAN + 1Z5</p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">GST State Code</label>
              <select
                value={form.stateCode || getStateByName(form.state)?.code || ''}
                onChange={(e) => handleStateSelect(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-slate-50 font-medium focus:outline-none focus:border-[#1E3A8A]"
              >
                <option value="">Select State Code</option>
                {INDIAN_GST_STATES.map((st) => (
                  <option key={st.code} value={st.code}>
                    {st.code} - {st.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-slate-700">PAN No. (10 Characters)</label>
                {panAutoFilled && (
                  <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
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
                placeholder="e.g. AAFCJ1234K"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono uppercase tracking-wider focus:outline-none focus:border-[#1E3A8A]"
              />
              <p className="text-[11px] text-slate-400 mt-1">5 Letters + 4 Digits + 1 Letter</p>
            </div>

            <div className="lg:col-span-3 bg-slate-50 rounded-xl border border-slate-200 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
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
                    Track TDS deduction on {isSupplier ? 'supplier purchase bills' : 'customer receipts'}
                  </div>
                </div>
              </div>
              {form.tdsApplicable && (
                <div className="sm:w-72">
                  <select
                    value={form.tdsSection}
                    onChange={(e) => updateField('tdsSection', e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white font-medium"
                  >
                    {TDS_SECTIONS.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>

          {/* MSME / UDYAM BOX */}
          <div className="rounded-2xl bg-amber-50/60 border border-amber-200/90 p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                  <Award className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">MSME / UDYAM Registration</h3>
                  <p className="text-xs text-slate-600">
                    Required for Income Tax Section 43B(h) timely payment compliance.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 bg-white px-3 py-1.5 rounded-xl border border-amber-200 self-start sm:self-auto">
                <span className="text-xs font-semibold text-slate-700">MSME Registered?</span>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.msmeRegistered}
                    onChange={(e) => updateField('msmeRegistered', e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-10 h-5 bg-slate-300 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-amber-600" />
                </label>
              </div>
            </div>

            {form.msmeRegistered && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-amber-200/70">
                <div className="md:col-span-2">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-slate-800">UDYAM Registration No.</label>
                    {form.udyamNo.trim().length > 0 && (
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                          udyamVerified || udyamValid
                            ? 'text-emerald-700 bg-emerald-50'
                            : 'text-amber-700 bg-amber-100'
                        }`}
                      >
                        {udyamVerified ? '✓ UDYAM Verified' : udyamValid ? 'Valid Format' : 'Incomplete'}
                      </span>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      maxLength={19}
                      value={form.udyamNo}
                      onChange={(e) => {
                        setUdyamVerified(false);
                        updateField('udyamNo', formatUdyamNumber(e.target.value));
                      }}
                      placeholder="UDYAM-GJ-22-0012345"
                      className="flex-1 px-3 py-2 rounded-xl border border-amber-300 bg-white text-sm font-mono uppercase tracking-wider focus:outline-none focus:border-amber-600"
                    />
                    <button
                      type="button"
                      onClick={handleVerifyUdyam}
                      className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition whitespace-nowrap shadow-2xs"
                    >
                      Verify Udyam
                    </button>
                  </div>
                  <p className="text-[11px] text-amber-800/80 mt-1">
                    Official Format: UDYAM-XX-00-0000000 (Auto-formatted as you type)
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1.5">Enterprise Category</label>
                  <select
                    value={form.msmeCategory}
                    onChange={(e) => updateField('msmeCategory', e.target.value as 'Micro' | 'Small' | 'Medium')}
                    className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-sm font-medium focus:outline-none focus:border-amber-600"
                  >
                    <option value="Micro">Micro Enterprise</option>
                    <option value="Small">Small Enterprise</option>
                    <option value="Medium">Medium Enterprise</option>
                  </select>
                </div>

                {(form.msmeCategory === 'Micro' || form.msmeCategory === 'Small') && (
                  <div className="md:col-span-3 flex items-start gap-2.5 p-3 rounded-xl bg-amber-100/90 border border-amber-300 text-amber-950 text-xs">
                    <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold">MSME Section 43B(h) Applicable:</span> Payment to Micro & Small
                      enterprises is due within <strong>45 days</strong> (with written agreement) or{' '}
                      <strong>15 days</strong> (without agreement) to claim Income Tax deduction in the same financial year.
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* SECTION 3: ACCOUNT, CREDIT TERMS & BANK DETAILS */}
      {isSectionVisible(2) && (
        <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-6">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-[#1E3A8A]/10 text-[#1E3A8A] flex items-center justify-center text-xs font-bold">
                3
              </span>
              Account, Credit Terms & Bank Details
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Ledger opening balance, credit limits, and NEFT/RTGS/UPI banking details.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Ledger & Pricing</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-2">Balance Type</label>
                  <div className="flex items-center gap-4">
                    <label className="inline-flex items-center gap-1.5 text-sm cursor-pointer">
                      <input
                        type="radio"
                        name="addBalType"
                        checked={form.balanceType === 'Credit'}
                        onChange={() => updateField('balanceType', 'Credit')}
                        className="text-[#1E3A8A]"
                      />
                      <span>Credit {isSupplier ? '(Payable)' : ''}</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-sm cursor-pointer">
                      <input
                        type="radio"
                        name="addBalType"
                        checked={form.balanceType === 'Debit'}
                        onChange={() => updateField('balanceType', 'Debit')}
                        className="text-[#1E3A8A]"
                      />
                      <span>Debit {!isSupplier ? '(Receivable)' : ''}</span>
                    </label>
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
                      className="w-full px-3 py-2 rounded-r-xl border border-slate-300 bg-white text-sm font-mono focus:outline-none focus:border-[#1E3A8A]"
                    />
                  </div>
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
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Credit & Payment Terms</h3>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <span>Credit Allowed</span>
                  <input
                    type="checkbox"
                    checked={form.creditAllowed}
                    onChange={(e) => updateField('creditAllowed', e.target.checked)}
                    className="rounded border-slate-300 text-[#1E3A8A]"
                  />
                </label>
              </div>

              <div className={`grid grid-cols-1 sm:grid-cols-2 gap-4 ${!form.creditAllowed ? 'opacity-50' : ''}`}>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Credit Limit</label>
                  <div className="flex">
                    <span className="inline-flex items-center px-3 rounded-l-xl border border-r-0 border-slate-300 bg-slate-200 text-slate-700 text-xs font-bold">
                      ₹
                    </span>
                    <input
                      type="number"
                      min={0}
                      disabled={!form.creditAllowed}
                      value={form.creditLimit === 0 ? '' : form.creditLimit}
                      onChange={(e) => updateField('creditLimit', parseFloat(e.target.value) || 0)}
                      placeholder="e.g. 500000"
                      className="w-full px-3 py-2 rounded-r-xl border border-slate-300 bg-white text-sm font-mono focus:outline-none disabled:bg-slate-100"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Payment Terms / Credit Days
                  </label>
                  <select
                    disabled={!form.creditAllowed}
                    value={form.creditDays}
                    onChange={(e) => updateField('creditDays', parseInt(e.target.value, 10) || 0)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm disabled:bg-slate-100"
                  >
                    {CREDIT_DAYS_OPTIONS.map((d) => (
                      <option key={d} value={d}>
                        {d === 0 ? 'Immediate / Cash' : `${d} Days`}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {showMsme43bhWarning && (
                <div className="flex items-start gap-2 p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>Section 43B(h) Warning:</strong> Credit period ({form.creditDays} days) exceeds 45 days for
                    an MSME {form.msmeCategory} party.
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Bank & UPI Details */}
          <div className="pt-2 border-t border-slate-100">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
              Bank & UPI Details (NEFT / RTGS / IMPS)
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Account Holder Name</label>
                <input
                  type="text"
                  value={form.accountHolderName}
                  onChange={(e) => updateField('accountHolderName', e.target.value)}
                  placeholder="As per bank records"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Bank Name</label>
                <input
                  type="text"
                  value={form.bankName}
                  onChange={(e) => updateField('bankName', e.target.value)}
                  placeholder="e.g. HDFC Bank"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Account Number</label>
                <input
                  type="text"
                  value={form.accountNumber}
                  onChange={(e) => updateField('accountNumber', e.target.value.replace(/\D/g, ''))}
                  placeholder="e.g. 50200012345678"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-slate-700">IFSC Code (11 Chars)</label>
                  {form.ifsc.length > 0 && (
                    <span
                      className={`text-[11px] font-semibold ${
                        ifscValid ? 'text-emerald-700' : 'text-amber-600'
                      }`}
                    >
                      {ifscValid ? '✓ Valid IFSC' : 'Invalid Format'}
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  maxLength={11}
                  value={form.ifsc}
                  onChange={(e) =>
                    updateField('ifsc', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11))
                  }
                  placeholder="e.g. HDFC0000123"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono uppercase focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Branch Name</label>
                <input
                  type="text"
                  value={form.branchName}
                  onChange={(e) => updateField('branchName', e.target.value)}
                  placeholder="e.g. Ring Road, Surat"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">UPI ID</label>
                <input
                  type="text"
                  value={form.upiId}
                  onChange={(e) => updateField('upiId', e.target.value)}
                  placeholder="e.g. party@hdfcbank"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>
            </div>
          </div>
        </section>
      )}

      {/* SECTION 4: KYC & OTHER DETAILS */}
      {isSectionVisible(3) && (
        <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-6">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-[#1E3A8A]/10 text-[#1E3A8A] flex items-center justify-center text-xs font-bold">
                4
              </span>
              KYC Documents, Important Dates & Notes
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Identity verification records, relationship dates, and internal remarks.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Identity / KYC Document</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                    placeholder="Enter document number"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#1E3A8A]"
                  />
                </div>
              </div>

              <input
                ref={kycInputRef}
                type="file"
                accept=".pdf,image/*"
                className="hidden"
                onChange={handleKycUpload}
              />
              <div
                onClick={() => kycInputRef.current?.click()}
                className="border-2 border-dashed border-slate-300 hover:border-[#1E3A8A]/50 hover:bg-slate-50 rounded-xl p-5 text-center cursor-pointer transition"
              >
                <UploadCloud className="w-7 h-7 text-slate-400 mx-auto mb-1.5" />
                <div className="text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5">
                  {form.kycDocument?.fileName ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span>Attached: {form.kycDocument.fileName}</span>
                    </>
                  ) : (
                    'Click to upload KYC / GST / Udyam Certificate'
                  )}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">PDF, JPG, PNG (Max 2MB)</div>
              </div>
            </div>

            <div className="space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Important Dates & Internal Notes
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-semibold text-slate-700">Date of Birth</label>
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.dobApplicable}
                        onChange={(e) => updateField('dobApplicable', e.target.checked)}
                        className="rounded border-slate-300 text-[#1E3A8A]"
                      />
                      Applicable
                    </label>
                  </div>
                  <input
                    type="date"
                    disabled={!form.dobApplicable}
                    value={form.dob}
                    onChange={(e) => updateField('dob', e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs disabled:bg-slate-100 disabled:text-slate-400"
                  />
                </div>

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-semibold text-slate-700">Anniversary</label>
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.anniversaryApplicable}
                        onChange={(e) => updateField('anniversaryApplicable', e.target.checked)}
                        className="rounded border-slate-300 text-[#1E3A8A]"
                      />
                      Applicable
                    </label>
                  </div>
                  <input
                    type="date"
                    disabled={!form.anniversaryApplicable}
                    value={form.anniversary}
                    onChange={(e) => updateField('anniversary', e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs disabled:bg-slate-100 disabled:text-slate-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Internal Remarks / Notes</label>
                <textarea
                  rows={3}
                  value={form.remark}
                  onChange={(e) => updateField('remark', e.target.value)}
                  placeholder="Delivery preferences, transport name, quality notes, broker details..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );

  const footerBar = (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
      <div className="flex items-center gap-3 w-full sm:w-auto">
        <div className="w-32 sm:w-44 h-2 bg-slate-200 rounded-full overflow-hidden">
          <div
            className="h-full bg-emerald-600 rounded-full transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <div className="text-xs text-slate-600 font-medium whitespace-nowrap">
          <span className="font-bold text-slate-900">{progressPct}%</span> complete
          <span className="hidden md:inline text-slate-400"> • 4 required fields</span>
        </div>
      </div>

      <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs sm:text-sm font-semibold transition"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset
        </button>
        {mode === 'modal' && onClose && (
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs sm:text-sm font-semibold transition"
          >
            Cancel
          </button>
        )}
        {mode === 'page' && !partyToEdit?._id && (
          <button
            type="button"
            disabled={saving}
            onClick={() => validateAndSave(true)}
            className="px-3.5 py-2 rounded-xl border border-[#1E3A8A] text-[#1E3A8A] hover:bg-indigo-50 text-xs sm:text-sm font-semibold transition disabled:opacity-50"
          >
            Save & Add Another
          </button>
        )}
        <button
          type="button"
          disabled={saving}
          onClick={() => validateAndSave(false)}
          className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#1E3A8A] hover:bg-[#1D4ED8] text-white text-xs sm:text-sm font-semibold shadow-sm transition disabled:opacity-50"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          {partyToEdit?._id ? `Update ${labelSingular}` : `Save ${labelSingular}`}
        </button>
      </div>
    </div>
  );

  if (mode === 'modal') {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/50 backdrop-blur-sm">
        <div className="bg-[#F6F7F9] border border-slate-200 rounded-2xl w-full max-w-6xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-white shrink-0">
            <div>
              <h3 className="text-slate-900 font-bold text-base sm:text-lg">
                {partyToEdit?._id ? `Edit ${labelSingular}` : `${labelSingular} Information`}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Indian GSTIN smart auto-fill, MSME UDYAM, Banking & KYC profile
              </p>
            </div>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 hover:text-slate-900 transition"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-4 sm:p-5">{formBody}</div>

          <div className="bg-white/95 border-t border-slate-200 px-5 py-3 shrink-0">{footerBar}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-screen bg-[#F6F7F9] text-slate-900 font-sans">
      <Topbar title={`${labelSingular} Information`} />
      <main className="flex-1 p-4 lg:p-6 max-w-7xl w-full mx-auto pb-28">{formBody}</main>
      <footer className="sticky bottom-0 z-20 bg-white/95 backdrop-blur-md border-t border-slate-200 px-4 lg:px-6 py-3">
        <div className="max-w-7xl mx-auto">{footerBar}</div>
      </footer>
    </div>
  );
}
