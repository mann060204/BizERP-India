'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEstimationDrawer } from './EstimationContext';
import {
  CurtainRowInput,
  CurtainSectionExtras,
  DEFAULT_ASTER_CATALOG,
  RomanBlindsRowInput,
  RomanBlindsSectionExtras,
  BlindsRowInput,
  BlindsSectionExtras,
  MattressRowInput,
  MattressSectionExtras,
  DEFAULT_MATTRESS_MODELS,
  MosquitoRowInput,
  MosquitoSectionExtras,
  DEFAULT_MOSQUITO_CATALOG,
  calculateCurtainRow,
  calculateCurtainSummary,
  calculateRomanBlindsRow,
  calculateRomanBlindsSummary,
  calculateBlindsRow,
  calculateBlindsSummary,
  calculateMattressRow,
  calculateMattressSummary,
  calculateMosquitoRow,
  calculateMosquitoSummary,
  roundCurrency,
  EstimationUnit,
} from '../../lib/estimationCalculator';
import CurtainEstimateSection, { CurtainSettings } from './CurtainEstimateSection';
import RomanBlindsEstimateSection, { RomanBlindsSettings } from './RomanBlindsEstimateSection';
import BlindsEstimateSection, { BlindsSettings } from './BlindsEstimateSection';
import MattressEstimateSection, { MattressSettings } from './MattressEstimateSection';
import MosquitoNetEstimateSection, { MosquitoSettings } from './MosquitoNetEstimateSection';
import {
  exportEstimationPDF,
  EstimationPdfPayload,
  EstimationSectionFilter,
} from '../../lib/estimationPdf';
import WhatsAppShareModal from '../sales/WhatsAppShareModal';
import EmailShareModal from '../sales/EmailShareModal';
import { setCachedBusinessProfile } from '../../lib/report-export';
import { customersApi, productsApi, businessApi, estimationsApi } from '../../lib/erp-api';
import { getCustomerProductPrice, resolveCustomerPricingProfile } from '../../lib/partyUtils';
import QuickAddCustomerModal from '../modals/QuickAddCustomerModal';
import toast from 'react-hot-toast';
import {
  Calculator, X, Minus, Maximize2, Minimize2, Plus, UserPlus,
  Save, Printer, FileText, MessageCircle, Mail, Download, FolderOpen,
  Trash2, Loader2, ExternalLink, Search, CheckCircle2, Pencil,
} from 'lucide-react';

type ActiveSection = EstimationSectionFilter;

const SECTION_SHORT_LABEL: Record<ActiveSection, string> = {
  all: 'All',
  curtain: 'Curtains',
  roman: 'Roman',
  blinds: 'Blinds',
  mattress: 'Mattress',
  mosquito: 'Mosquito Net',
};

const makeId = () => Math.random().toString(36).slice(2, 10);

const addDaysIso = (dateStr: string, days: number): string => {
  const base = dateStr ? new Date(`${dateStr}T00:00:00`) : new Date();
  if (Number.isNaN(base.getTime())) return '';
  base.setDate(base.getDate() + days);
  return base.toISOString().split('T')[0];
};

const DEFAULT_CURTAIN_SETTINGS: CurtainSettings = {
  editableMargin: true,
  pannaMode: 'auto',
  autoTrackFt: true,
  minTrackFt: 4,
  autoInstallWindows: true,
  applyMarginInBackend: true,
  defaultUnit: 'inch',
  defaultPannoWidth: 48,
  defaultReadyWidthPerPana: 20,
  defaultHeightMargin: 18,
  defaultRatePerMeter: 380,
  defaultAsterRatePerMeter: 110,
  asterCatalog: DEFAULT_ASTER_CATALOG,
  defaultStitchingPerPart: 250,
  defaultTrackRatePerFt: 160,
  defaultInstallationCharge: 250,
};

const DEFAULT_CURTAIN_EXTRAS: CurtainSectionExtras = {
  trackFeet: 28,
  trackRatePerFt: 160,
  installationWindows: 3,
  installationRatePerWindow: 250,
  installationCharge: 750,
  extraWorkCharge: 0,
  transportCharge: 0,
};

const DEFAULT_ROMAN_SETTINGS: RomanBlindsSettings = {
  editableMargin: true,
  defaultUnit: 'inch',
  romanAutoPanna: true,
  romanMarginInches: 12,
  defaultMinBillableSqFt: 12,
  romanMakingRate: 120,
  defaultClothRatePerMeter: 420,
  defaultInstallCharge: 300,
};

const DEFAULT_ROMAN_EXTRAS: RomanBlindsSectionExtras = {
  installationCharge: 300,
  extraWorkCharge: 0,
};

const DEFAULT_BLINDS_SETTINGS: BlindsSettings = {
  editableMargin: true,
  defaultUnit: 'inch',
  defaultMinBillableSqFt: 12,
  defaultRatePerSqFt: 140,
  defaultBlindsInstallCharge: 300,
};

const DEFAULT_BLINDS_EXTRAS: BlindsSectionExtras = {
  installationCharge: 300,
  extraWorkCharge: 0,
};

const DEFAULT_MATTRESS_SETTINGS: MattressSettings = {
  editableMargin: true,
  defaultUnit: 'inch',
  defaultDipUnit: 'inch',
  defaultDip: 6,
  defaultRatePerSqFt: 310,
  defaultTransportCharge: 400,
  models: DEFAULT_MATTRESS_MODELS,
};

const DEFAULT_MATTRESS_EXTRAS: MattressSectionExtras = {
  transportCharge: 400,
  extraWorkCharge: 0,
};

const DEFAULT_MOSQUITO_SETTINGS: MosquitoSettings = {
  defaultUnit: 'inch',
  sideMargin: 1,
  defaultRatePerSqFt: 50,
  velcroMarginInches: 6,
  velcroRatePerMeter: 25,
  stitchingRatePerSqFt: 10,
  defaultLaborCharge: 200,
  catalog: DEFAULT_MOSQUITO_CATALOG,
};

const DEFAULT_MOSQUITO_EXTRAS: MosquitoSectionExtras = {
  velcroRatePerMeter: 25,
  stitchingRatePerSqFt: 10,
  laborCharge: 200,
};

const DRAFT_STORAGE_KEY = 'erp_estimation_book_draft_v1';

export default function EstimationBookDrawer() {
  const router = useRouter();
  const {
    mode,
    editingEstimateId,
    setEditingEstimateId,
    closeDrawer,
    minimizeDrawer,
    toggleExpandDrawer,
    restoreDrawer,
    setLiveSummary,
  } = useEstimationDrawer();

  const [business, setBusiness] = useState<any>(null);
  const [customers, setCustomers] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [customerDropdownOpen, setCustomerDropdownOpen] = useState(false);
  const [showQuickAddCustomer, setShowQuickAddCustomer] = useState(false);
  const [customerToEdit, setCustomerToEdit] = useState<any | null>(null);

  const [savedListOpen, setSavedListOpen] = useState(false);
  const [savedEstimates, setSavedEstimates] = useState<any[]>([]);
  const [savedSearch, setSavedSearch] = useState('');
  const [loadingSaved, setLoadingSaved] = useState(false);

  const [estimateId, setEstimateId] = useState<string | null>(null);
  const [estimateNumber, setEstimateNumber] = useState('');
  const [estimateDate, setEstimateDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [validUntil, setValidUntil] = useState(() => addDaysIso(new Date().toISOString().split('T')[0], 15));
  const [customerId, setCustomerId] = useState<string>('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [customerGstin, setCustomerGstin] = useState('');
  const [notes, setNotes] = useState('');
  const [convertedQuotationId, setConvertedQuotationId] = useState<string | null>(null);
  const [convertedQuotationNumber, setConvertedQuotationNumber] = useState<string>('');
  const [whatsappShareTarget, setWhatsappShareTarget] = useState<{
    doc: any;
    payload: EstimationPdfPayload;
  } | null>(null);
  const [emailShareTarget, setEmailShareTarget] = useState<{
    doc: any;
    payload: EstimationPdfPayload;
  } | null>(null);

  const [activeSection, setActiveSection] = useState<ActiveSection>('all');
  const [curtainSettings, setCurtainSettings] = useState<CurtainSettings>(DEFAULT_CURTAIN_SETTINGS);
  const [curtainExtras, setCurtainExtras] = useState<CurtainSectionExtras>(DEFAULT_CURTAIN_EXTRAS);
  const [romanSettings, setRomanSettings] = useState<RomanBlindsSettings>(DEFAULT_ROMAN_SETTINGS);
  const [romanExtras, setRomanExtras] = useState<RomanBlindsSectionExtras>(DEFAULT_ROMAN_EXTRAS);
  const [blindsSettings, setBlindsSettings] = useState<BlindsSettings>(DEFAULT_BLINDS_SETTINGS);
  const [blindsExtras, setBlindsExtras] = useState<BlindsSectionExtras>(DEFAULT_BLINDS_EXTRAS);
  const [mattressSettings, setMattressSettings] = useState<MattressSettings>(DEFAULT_MATTRESS_SETTINGS);
  const [mattressExtras, setMattressExtras] = useState<MattressSectionExtras>(DEFAULT_MATTRESS_EXTRAS);
  const [mosquitoSettings, setMosquitoSettings] = useState<MosquitoSettings>(DEFAULT_MOSQUITO_SETTINGS);
  const [mosquitoExtras, setMosquitoExtras] = useState<MosquitoSectionExtras>(DEFAULT_MOSQUITO_EXTRAS);

  const [curtainRows, setCurtainRows] = useState<CurtainRowInput[]>(() => [
    {
      id: makeId(),
      areaName: 'Hall (Main)',
      clothInfo: 'File #104 - Sr. 12 (Main)',
      height: 108,
      heightUnit: 'inch',
      width: 110,
      widthUnit: 'inch',
      panna: 6,
      manualPana: 6,
      ratePerMeter: 450,
      asterEnabled: true,
      asterProduct: 'Aster - Heavy Satin Lining',
      asterSrNo: 'A-04',
      asterRatePerMeter: 135,
    },
    {
      id: makeId(),
      areaName: 'Hall (Sheer)',
      clothInfo: 'File #201 - Sr. 05 (Sheer)',
      height: 108,
      heightUnit: 'inch',
      width: 110,
      widthUnit: 'inch',
      panna: 6,
      manualPana: 6,
      ratePerMeter: 320,
      asterEnabled: false,
      asterProduct: 'Aster - Pure Cotton Lining',
      asterSrNo: 'A-01',
      asterRatePerMeter: 110,
    },
    {
      id: makeId(),
      areaName: 'Parents Room',
      clothInfo: 'File #108 - Sr. 19',
      height: 91,
      heightUnit: 'inch',
      width: 91,
      widthUnit: 'inch',
      panna: 5,
      manualPana: 5,
      ratePerMeter: 380,
      asterEnabled: true,
      asterProduct: 'Aster - Pure Cotton Lining',
      asterSrNo: 'A-02',
      asterRatePerMeter: 110,
    },
  ]);

  const [romanRows, setRomanRows] = useState<RomanBlindsRowInput[]>(() => [
    {
      id: makeId(),
      areaName: 'Window 1 (Living)',
      clothInfo: 'File #302 - Sr. 14',
      height: 60,
      heightUnit: 'inch',
      width: 40,
      widthUnit: 'inch',
      manualPanna: 1,
      minBillableSqFt: 12,
      ratePerMeter: 420,
    },
  ]);

  const [blindsRows, setBlindsRows] = useState<BlindsRowInput[]>(() => [
    {
      id: makeId(),
      areaName: 'Window 2 (Study)',
      blindType: 'zebra',
      clothInfo: 'Zebra #Z-09',
      height: 32,
      heightUnit: 'inch',
      width: 32,
      widthUnit: 'inch',
      minBillableSqFt: 12,
      ratePerSqFt: 140,
    },
    {
      id: makeId(),
      areaName: 'Balcony Door',
      blindType: 'roller',
      clothInfo: 'Roller #R-22',
      height: 72,
      heightUnit: 'inch',
      width: 48,
      widthUnit: 'inch',
      minBillableSqFt: 12,
      ratePerSqFt: 115,
    },
  ]);

  const [mattressRows, setMattressRows] = useState<MattressRowInput[]>(() => [
    {
      id: makeId(),
      bedSize: 'Master Bed (72x72)',
      modelId: 'm6_40d_mem',
      modelName: '6" — 95mm 40D Foam + 42mm Memory Foam',
      warranty: '10 Years',
      height: 72,
      heightUnit: 'inch',
      width: 72,
      widthUnit: 'inch',
      dip: 6,
      dipUnit: 'inch',
      ratePerSqFt: 310,
    },
  ]);

  const [mosquitoRows, setMosquitoRows] = useState<MosquitoRowInput[]>(() => [
    {
      id: makeId(),
      windowName: 'Window 1 (58x45)',
      catalogId: 'sg_black',
      brandColour: 'Saint-Gobain (Sengobin) — Black',
      height: 58,
      heightUnit: 'inch',
      width: 45,
      widthUnit: 'inch',
      ratePerSqFt: 55,
    },
    {
      id: makeId(),
      windowName: 'Window 2 (55x65)',
      catalogId: 'tf_grey',
      brandColour: 'Tuflex — Grey',
      height: 55,
      heightUnit: 'inch',
      width: 65,
      widthUnit: 'inch',
      ratePerSqFt: 50,
    },
  ]);

  const [saving, setSaving] = useState(false);
  const [converting, setConverting] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  // Restore draft from localStorage once on mount
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (raw) {
        const d = JSON.parse(raw);
        if (d.estimateId) setEstimateId(d.estimateId);
        if (d.estimateNumber) setEstimateNumber(d.estimateNumber);
        if (d.estimateDate) setEstimateDate(d.estimateDate);
        if (d.validUntil) {
          setValidUntil(d.validUntil);
        } else if (d.estimateDate) {
          setValidUntil(addDaysIso(d.estimateDate, 15));
        }
        if (d.customerId) setCustomerId(d.customerId);
        if (d.customerName) setCustomerName(d.customerName);
        if (d.customerPhone) setCustomerPhone(d.customerPhone);
        if (d.customerAddress) setCustomerAddress(d.customerAddress);
        if (d.customerGstin) setCustomerGstin(d.customerGstin);
        if (d.notes) setNotes(d.notes);
        if (Array.isArray(d.curtainRows)) {
          setCurtainRows(
            d.curtainRows.map((r: any) => ({
              ...r,
              panna: r.panna ?? (r.isManualPana ? r.manualPana : r.numberOfPana) ?? 0,
            }))
          );
        }
        if (Array.isArray(d.romanRows)) {
          setRomanRows(
            d.romanRows.map((r: any) => ({
              ...r,
              ratePerMeter: Number(r.ratePerMeter ?? r.clothRatePerMeter ?? DEFAULT_ROMAN_SETTINGS.defaultClothRatePerMeter),
            }))
          );
        } else if (Array.isArray(d.blindsRows)) {
          const legacyRomans = d.blindsRows
            .filter((r: any) => r.blindType === 'roman')
            .map((r: any) => ({
              id: r.id || makeId(),
              areaName: r.areaName || '',
              clothInfo: r.clothInfo || '',
              height: Number(r.height || 0),
              heightUnit: r.heightUnit || 'inch',
              width: Number(r.width || 0),
              widthUnit: r.widthUnit || 'inch',
              manualPanna: Number(r.manualPanna || 1),
              minBillableSqFt: Number(r.minBillableSqFt || DEFAULT_ROMAN_SETTINGS.defaultMinBillableSqFt),
              ratePerMeter: Number(r.ratePerMeter ?? r.clothRatePerMeter ?? r.ratePerSqFt ?? DEFAULT_ROMAN_SETTINGS.defaultClothRatePerMeter),
            }));
          setRomanRows(legacyRomans);
        }
        if (Array.isArray(d.blindsRows)) {
          setBlindsRows(
            d.blindsRows
              .filter((r: any) => r.blindType !== 'roman')
              .map((r: any) => ({
                ...r,
                blindType: r.blindType || 'roller',
              }))
          );
        }
        if (Array.isArray(d.mattressRows)) setMattressRows(d.mattressRows);
        if (Array.isArray(d.mosquitoRows)) setMosquitoRows(d.mosquitoRows);
        if (d.curtainSettings) {
          setCurtainSettings({
            ...DEFAULT_CURTAIN_SETTINGS,
            ...d.curtainSettings,
            asterCatalog:
              Array.isArray(d.curtainSettings.asterCatalog) && d.curtainSettings.asterCatalog.length > 0
                ? d.curtainSettings.asterCatalog
                : DEFAULT_ASTER_CATALOG,
          });
        }
        if (d.curtainExtras) setCurtainExtras({ ...DEFAULT_CURTAIN_EXTRAS, ...d.curtainExtras });
        if (d.romanSettings) {
          setRomanSettings({ ...DEFAULT_ROMAN_SETTINGS, ...d.romanSettings });
        } else if (d.blindsSettings) {
          setRomanSettings({
            ...DEFAULT_ROMAN_SETTINGS,
            defaultUnit: d.blindsSettings.defaultUnit || 'inch',
            defaultMinBillableSqFt: d.blindsSettings.defaultMinBillableSqFt ?? 12,
            romanAutoPanna: d.blindsSettings.romanAutoPanna ?? true,
            romanMarginInches: d.blindsSettings.romanMarginInches ?? 12,
            romanMakingRate: d.blindsSettings.romanMakingRate ?? 120,
          });
        }
        if (d.romanExtras) setRomanExtras({ ...DEFAULT_ROMAN_EXTRAS, ...d.romanExtras });
        if (d.blindsSettings) setBlindsSettings({ ...DEFAULT_BLINDS_SETTINGS, ...d.blindsSettings });
        if (d.blindsExtras) setBlindsExtras({ ...DEFAULT_BLINDS_EXTRAS, ...d.blindsExtras });
        if (d.mattressSettings) {
          setMattressSettings({
            ...DEFAULT_MATTRESS_SETTINGS,
            ...d.mattressSettings,
            models:
              Array.isArray(d.mattressSettings.models) && d.mattressSettings.models.length > 0
                ? d.mattressSettings.models
                : DEFAULT_MATTRESS_MODELS,
          });
        }
        if (d.mattressExtras) setMattressExtras({ ...DEFAULT_MATTRESS_EXTRAS, ...d.mattressExtras });
        if (d.mosquitoSettings) {
          setMosquitoSettings({
            ...DEFAULT_MOSQUITO_SETTINGS,
            ...d.mosquitoSettings,
            catalog:
              Array.isArray(d.mosquitoSettings.catalog) && d.mosquitoSettings.catalog.length > 0
                ? d.mosquitoSettings.catalog
                : DEFAULT_MOSQUITO_CATALOG,
          });
        }
        if (d.mosquitoExtras) setMosquitoExtras({ ...DEFAULT_MOSQUITO_EXTRAS, ...d.mosquitoExtras });
        if (d.convertedQuotationId) setConvertedQuotationId(d.convertedQuotationId);
        if (d.convertedQuotationNumber) setConvertedQuotationNumber(d.convertedQuotationNumber);
      }
    } catch {}
    setHydrated(true);
  }, []);

  // Load business, customers & next estimate number when opened
  useEffect(() => {
    if (mode === 'closed') return;
    businessApi
      .getProfile()
      .then((res) => {
        const biz = res.data?.business || null;
        setBusiness(biz);
        if (biz) setCachedBusinessProfile(biz);
      })
      .catch(() => {});
    customersApi.list({ limit: 300 }).then((res) => setCustomers(res.data?.customers || [])).catch(() => {});
    productsApi.list({ limit: 500 }).then((res) => setProducts(res.data?.products || [])).catch(() => {});
    if (!estimateId && !estimateNumber) {
      estimationsApi
        .nextNumber()
        .then((res) => {
          if (res.data?.nextEstimateNumber) setEstimateNumber(res.data.nextEstimateNumber);
        })
        .catch(() => {});
    }
  }, [mode, estimateId, estimateNumber]);

  const loadSavedList = useCallback(async (q = '') => {
    setLoadingSaved(true);
    try {
      const res = await estimationsApi.list({ search: q || undefined, limit: 50 });
      setSavedEstimates(res.data?.estimations || []);
    } catch {
      toast.error('Failed to load saved estimates');
    } finally {
      setLoadingSaved(false);
    }
  }, []);

  useEffect(() => {
    if (savedListOpen) loadSavedList(savedSearch);
  }, [savedListOpen, savedSearch, loadSavedList]);

  // Load specific estimate if triggered externally with editingEstimateId
  const hydrateFromEstimate = useCallback((est: any) => {
    if (!est) return;
    setEstimateId(est._id || null);
    setEditingEstimateId(est._id || null);
    setEstimateNumber(est.estimateNumber || '');
    const loadedDate = est.estimateDate ? new Date(est.estimateDate).toISOString().split('T')[0] : new Date().toISOString().split('T')[0];
    setEstimateDate(loadedDate);
    setValidUntil(
      est.validUntil
        ? new Date(est.validUntil).toISOString().split('T')[0]
        : addDaysIso(loadedDate, 15)
    );
    setCustomerId(est.customerId?._id || est.customerId || '');
    setCustomerName(est.customerSnapshot?.name || '');
    setCustomerPhone(est.customerSnapshot?.mobile || '');
    setCustomerAddress(est.customerSnapshot?.address || '');
    setCustomerGstin(est.customerSnapshot?.gstin || '');
    setNotes(est.notes || '');
    setConvertedQuotationId(est.convertedQuotationId || null);
    setConvertedQuotationNumber(est.convertedQuotationNumber || '');

    if (est.curtainSettings) {
      setCurtainSettings({
        ...DEFAULT_CURTAIN_SETTINGS,
        ...est.curtainSettings,
        asterCatalog:
          Array.isArray(est.curtainSettings.asterCatalog) && est.curtainSettings.asterCatalog.length > 0
            ? est.curtainSettings.asterCatalog
            : DEFAULT_ASTER_CATALOG,
      });
    }
    if (est.curtainSummary) {
      setCurtainExtras({
        trackFeet: est.curtainSummary.trackFeet ?? 12,
        trackRatePerFt:
          est.curtainSummary.trackRatePerFt ??
          est.curtainSettings?.defaultTrackRatePerFt ??
          DEFAULT_CURTAIN_EXTRAS.trackRatePerFt,
        installationWindows:
          est.curtainSummary.installationWindows ??
          est.curtainSummary.autoInstallWindowsCount ??
          1,
        installationRatePerWindow:
          est.curtainSummary.installationRatePerWindow ??
          est.curtainSummary.installationCharge ??
          est.curtainSettings?.defaultInstallationCharge ??
          DEFAULT_CURTAIN_EXTRAS.installationRatePerWindow,
        installationCharge:
          est.curtainSummary.installationCharge ??
          est.curtainSettings?.defaultInstallationCharge ??
          DEFAULT_CURTAIN_EXTRAS.installationCharge,
        extraWorkCharge: est.curtainSummary.extraWorkCharge ?? 0,
        transportCharge: est.curtainSummary.transportCharge ?? 0,
      });
    } else {
      setCurtainExtras({
        ...DEFAULT_CURTAIN_EXTRAS,
        trackFeet: 0,
        installationWindows: 0,
        installationRatePerWindow: est.curtainSettings?.defaultInstallationCharge ?? 250,
        installationCharge: 0,
      });
    }
    if (est.romanSettings) {
      setRomanSettings({ ...DEFAULT_ROMAN_SETTINGS, ...est.romanSettings });
    } else if (est.blindsSettings) {
      setRomanSettings({
        ...DEFAULT_ROMAN_SETTINGS,
        defaultUnit: est.blindsSettings.defaultUnit || 'inch',
        defaultMinBillableSqFt: est.blindsSettings.defaultMinBillableSqFt ?? 12,
        romanAutoPanna: est.blindsSettings.romanAutoPanna ?? true,
        romanMarginInches: est.blindsSettings.romanMarginInches ?? 12,
        romanMakingRate: est.blindsSettings.romanMakingRate ?? 120,
      });
    } else {
      setRomanSettings(DEFAULT_ROMAN_SETTINGS);
    }

    if (est.romanSummary) {
      setRomanExtras({
        installationCharge:
          est.romanSummary.installationCharge ??
          est.romanSettings?.defaultInstallCharge ??
          DEFAULT_ROMAN_EXTRAS.installationCharge,
        extraWorkCharge: est.romanSummary.extraWorkCharge ?? 0,
      });
    } else {
      setRomanExtras({
        installationCharge: est.romanSettings?.defaultInstallCharge ?? DEFAULT_ROMAN_EXTRAS.installationCharge,
        extraWorkCharge: 0,
      });
    }

    if (est.blindsSettings) setBlindsSettings({ ...DEFAULT_BLINDS_SETTINGS, ...est.blindsSettings });
    if (est.blindsSummary) {
      setBlindsExtras({
        installationCharge:
          est.blindsSummary.installationCharge ??
          est.blindsSettings?.defaultBlindsInstallCharge ??
          DEFAULT_BLINDS_EXTRAS.installationCharge,
        extraWorkCharge: est.blindsSummary.extraWorkCharge ?? 0,
      });
    } else {
      setBlindsExtras({
        installationCharge: est.blindsSettings?.defaultBlindsInstallCharge ?? 0,
        extraWorkCharge: 0,
      });
    }
    if (est.mattressSettings) {
      setMattressSettings({
        ...DEFAULT_MATTRESS_SETTINGS,
        ...est.mattressSettings,
        models:
          Array.isArray(est.mattressSettings.models) && est.mattressSettings.models.length > 0
            ? est.mattressSettings.models
            : DEFAULT_MATTRESS_MODELS,
      });
    } else {
      setMattressSettings(DEFAULT_MATTRESS_SETTINGS);
    }

    if (est.mattressSummary) {
      setMattressExtras({
        transportCharge:
          est.mattressSummary.transportCharge ??
          est.mattressSettings?.defaultTransportCharge ??
          DEFAULT_MATTRESS_EXTRAS.transportCharge,
        extraWorkCharge: est.mattressSummary.extraWorkCharge ?? 0,
      });
    } else {
      setMattressExtras({
        transportCharge:
          est.mattressSettings?.defaultTransportCharge ?? DEFAULT_MATTRESS_EXTRAS.transportCharge,
        extraWorkCharge: 0,
      });
    }

    if (est.mosquitoSettings) {
      setMosquitoSettings({
        ...DEFAULT_MOSQUITO_SETTINGS,
        ...est.mosquitoSettings,
        catalog:
          Array.isArray(est.mosquitoSettings.catalog) && est.mosquitoSettings.catalog.length > 0
            ? est.mosquitoSettings.catalog
            : DEFAULT_MOSQUITO_CATALOG,
      });
    } else {
      setMosquitoSettings(DEFAULT_MOSQUITO_SETTINGS);
    }

    if (est.mosquitoSummary) {
      setMosquitoExtras({
        velcroRatePerMeter:
          est.mosquitoSummary.velcroRatePerMeter ??
          est.mosquitoSettings?.velcroRatePerMeter ??
          DEFAULT_MOSQUITO_EXTRAS.velcroRatePerMeter,
        stitchingRatePerSqFt:
          est.mosquitoSummary.stitchingRatePerSqFt ??
          est.mosquitoSettings?.stitchingRatePerSqFt ??
          DEFAULT_MOSQUITO_EXTRAS.stitchingRatePerSqFt,
        laborCharge:
          est.mosquitoSummary.laborCharge ??
          est.mosquitoSettings?.defaultLaborCharge ??
          DEFAULT_MOSQUITO_EXTRAS.laborCharge,
      });
    } else {
      setMosquitoExtras({
        velcroRatePerMeter:
          est.mosquitoSettings?.velcroRatePerMeter ?? DEFAULT_MOSQUITO_EXTRAS.velcroRatePerMeter,
        stitchingRatePerSqFt:
          est.mosquitoSettings?.stitchingRatePerSqFt ??
          DEFAULT_MOSQUITO_EXTRAS.stitchingRatePerSqFt,
        laborCharge:
          est.mosquitoSettings?.defaultLaborCharge ?? DEFAULT_MOSQUITO_EXTRAS.laborCharge,
      });
    }

    setCurtainRows(
      (est.curtainItems || []).map((r: any) => ({
        ...r,
        id: r.id || makeId(),
        panna: r.panna ?? (r.isManualPana ? r.manualPana : r.numberOfPana) ?? 0,
      }))
    );
    const hasSeparateRoman = Array.isArray(est.romanItems) && est.romanItems.length > 0;
    const rawBlinds: any[] = est.blindsItems || [];
    if (hasSeparateRoman) {
      setRomanRows(
        est.romanItems.map((r: any) => ({
          ...r,
          id: r.id || makeId(),
          manualPanna: Number(r.manualPanna || 1),
          ratePerMeter: Number(r.ratePerMeter ?? r.clothRatePerMeter ?? r.ratePerSqFt ?? DEFAULT_ROMAN_SETTINGS.defaultClothRatePerMeter),
        }))
      );
      setBlindsRows(
        rawBlinds.map((r: any) => ({
          ...r,
          id: r.id || makeId(),
          blindType: r.blindType === 'roman' ? 'roller' : r.blindType || 'roller',
        }))
      );
    } else {
      setRomanRows(
        rawBlinds
          .filter((r: any) => r.blindType === 'roman')
          .map((r: any) => ({
            id: r.id || makeId(),
            areaName: r.areaName || '',
            clothInfo: r.clothInfo || '',
            height: Number(r.height || 0),
            heightUnit: r.heightUnit || 'inch',
            width: Number(r.width || 0),
            widthUnit: r.widthUnit || 'inch',
            manualPanna: Number(r.manualPanna || 1),
            minBillableSqFt: Number(r.minBillableSqFt || DEFAULT_ROMAN_SETTINGS.defaultMinBillableSqFt),
            ratePerMeter: Number(r.ratePerMeter ?? r.clothRatePerMeter ?? r.ratePerSqFt ?? DEFAULT_ROMAN_SETTINGS.defaultClothRatePerMeter),
          }))
      );
      setBlindsRows(
        rawBlinds
          .filter((r: any) => r.blindType !== 'roman')
          .map((r: any) => ({
            ...r,
            id: r.id || makeId(),
            blindType: r.blindType || 'roller',
          }))
      );
    }
    setMattressRows(
      (est.mattressItems || []).map((r: any) => ({ ...r, id: r.id || makeId() }))
    );
    setMosquitoRows(
      (est.mosquitoItems || []).map((r: any) => ({ ...r, id: r.id || makeId() }))
    );
    setSavedListOpen(false);
  }, [setEditingEstimateId]);

  useEffect(() => {
    if (mode !== 'closed' && editingEstimateId && editingEstimateId !== estimateId) {
      estimationsApi
        .get(editingEstimateId)
        .then((res) => hydrateFromEstimate(res.data?.estimation))
        .catch(() => toast.error('Failed to open saved estimate'));
    }
  }, [mode, editingEstimateId, estimateId, hydrateFromEstimate]);

  // Persist draft automatically
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify({
          estimateId,
          estimateNumber,
          estimateDate,
          validUntil,
          customerId,
          customerName,
          customerPhone,
          customerAddress,
          customerGstin,
          notes,
          curtainRows,
          romanRows,
          blindsRows,
          mattressRows,
          mosquitoRows,
          curtainSettings,
          curtainExtras,
          romanSettings,
          romanExtras,
          blindsSettings,
          blindsExtras,
          mattressSettings,
          mattressExtras,
          mosquitoSettings,
          mosquitoExtras,
          convertedQuotationId,
          convertedQuotationNumber,
        })
      );
    } catch {}
  }, [
    hydrated, estimateId, estimateNumber, estimateDate, validUntil, customerId, customerName,
    customerPhone, customerAddress, customerGstin, notes, curtainRows, romanRows, blindsRows,
    mattressRows, mosquitoRows, curtainSettings, curtainExtras, romanSettings, romanExtras, blindsSettings, blindsExtras, mattressSettings, mattressExtras, mosquitoSettings, mosquitoExtras,
    convertedQuotationId, convertedQuotationNumber,
  ]);

  // Real-time calculated rows & totals (zero intermediate rounding)
  const computedCurtains = useMemo(
    () => curtainRows.map((r) => calculateCurtainRow(r, curtainSettings)),
    [curtainRows, curtainSettings]
  );
  const curtainSummary = useMemo(
    () => calculateCurtainSummary(computedCurtains, curtainSettings, curtainExtras),
    [computedCurtains, curtainSettings, curtainExtras]
  );
  const computedRoman = useMemo(
    () => romanRows.map((r) => calculateRomanBlindsRow(r, romanSettings)),
    [romanRows, romanSettings]
  );
  const romanSummary = useMemo(
    () => calculateRomanBlindsSummary(computedRoman, romanSettings, romanExtras),
    [computedRoman, romanSettings, romanExtras]
  );
  const computedBlinds = useMemo(
    () => blindsRows.map((r) => calculateBlindsRow(r, blindsSettings)),
    [blindsRows, blindsSettings]
  );
  const blindsSummary = useMemo(
    () => calculateBlindsSummary(computedBlinds, blindsExtras),
    [computedBlinds, blindsExtras]
  );
  const computedMattress = useMemo(() => mattressRows.map(calculateMattressRow), [mattressRows]);
  const mattressSummary = useMemo(
    () => calculateMattressSummary(computedMattress, mattressExtras),
    [computedMattress, mattressExtras]
  );
  const computedMosquito = useMemo(
    () => mosquitoRows.map((r) => calculateMosquitoRow(r, mosquitoSettings)),
    [mosquitoRows, mosquitoSettings]
  );
  const mosquitoSummary = useMemo(
    () => calculateMosquitoSummary(computedMosquito, mosquitoSettings, mosquitoExtras),
    [computedMosquito, mosquitoSettings, mosquitoExtras]
  );

  const curtainTotal = curtainSummary.grandSectionTotal;
  const romanTotal = romanSummary.grandSectionTotal;
  const blindsTotal = blindsSummary.grandSectionTotal;
  const mattressTotal = mattressSummary.grandSectionTotal;
  const mosquitoTotal = mosquitoSummary.grandSectionTotal;
  const grandTotal = useMemo(
    () => roundCurrency(curtainTotal + romanTotal + blindsTotal + mattressTotal + mosquitoTotal),
    [curtainTotal, romanTotal, blindsTotal, mattressTotal, mosquitoTotal]
  );

  useEffect(() => {
    setLiveSummary({ customerName: customerName || 'Walk-in Customer', grandTotal });
  }, [customerName, grandTotal, setLiveSummary]);

  const handleResetNew = async () => {
    setEstimateId(null);
    setEditingEstimateId(null);
    const today = new Date().toISOString().split('T')[0];
    setEstimateDate(today);
    setValidUntil(addDaysIso(today, 15));
    setCustomerId('');
    setCustomerName('');
    setCustomerPhone('');
    setCustomerAddress('');
    setCustomerGstin('');
    setNotes('');
    setConvertedQuotationId(null);
    setConvertedQuotationNumber('');
    setCurtainExtras({
      ...DEFAULT_CURTAIN_EXTRAS,
      trackRatePerFt: curtainSettings.defaultTrackRatePerFt,
      installationWindows: 0,
      installationRatePerWindow: curtainSettings.defaultInstallationCharge,
      installationCharge: 0,
    });
    setCurtainRows([
      {
        id: makeId(),
        areaName: '',
        clothInfo: '',
        height: 0,
        heightUnit: curtainSettings.defaultUnit,
        width: 0,
        widthUnit: curtainSettings.defaultUnit,
        panna: 0,
        manualPana: 0,
        ratePerMeter: curtainSettings.defaultRatePerMeter,
        asterEnabled: false,
        asterProduct: curtainSettings.asterCatalog?.[0]?.name || DEFAULT_ASTER_CATALOG[0].name,
        asterSrNo: '',
        asterRatePerMeter: curtainSettings.defaultAsterRatePerMeter ?? 110,
      },
    ]);
    setRomanExtras({
      installationCharge: romanSettings.defaultInstallCharge,
      extraWorkCharge: 0,
    });
    setRomanRows([]);
    setBlindsExtras({
      installationCharge: blindsSettings.defaultBlindsInstallCharge,
      extraWorkCharge: 0,
    });
    setBlindsRows([]);
    setMattressExtras({
      transportCharge: mattressSettings.defaultTransportCharge,
      extraWorkCharge: 0,
    });
    setMattressRows([]);
    setMosquitoExtras({
      velcroRatePerMeter: mosquitoSettings.velcroRatePerMeter,
      stitchingRatePerSqFt: mosquitoSettings.stitchingRatePerSqFt,
      laborCharge: mosquitoSettings.defaultLaborCharge,
    });
    setMosquitoRows([]);
    try {
      const res = await estimationsApi.nextNumber();
      if (res.data?.nextEstimateNumber) setEstimateNumber(res.data.nextEstimateNumber);
    } catch {}
    toast.success('Started a fresh estimate');
  };

  // Filtered customers for autocomplete
  const filteredCustomers = useMemo(() => {
    const q = customerName.trim().toLowerCase();
    if (!q) return customers.slice(0, 12);
    return customers
      .filter(
        (c) =>
          (c.name || '').toLowerCase().includes(q) ||
          (c.mobile || '').includes(q)
      )
      .slice(0, 12);
  }, [customers, customerName]);

  const selectedEstimationCustomer = useMemo(
    () => customers.find((c: any) => String(c._id) === String(customerId)) || null,
    [customers, customerId]
  );

  const customerPricedProducts = useMemo(() => {
    if (!selectedEstimationCustomer) return products;
    return products.map((p: any) => ({
      ...p,
      sellingPrice: getCustomerProductPrice(p, selectedEstimationCustomer),
    }));
  }, [products, selectedEstimationCustomer]);

  const selectCustomer = (c: any) => {
    setCustomerId(c._id);
    setCustomerName(c.name || '');
    setCustomerPhone(c.mobile || c.phoneNo || '');
    const addr = [c.billingAddress?.street, c.billingAddress?.city, c.billingAddress?.state].filter(Boolean).join(', ');
    setCustomerAddress(addr);
    setCustomerGstin(c.gstin || '');
    setCustomerDropdownOpen(false);
  };

  const buildServerPayload = () => ({
    estimateNumber: estimateNumber.trim() || undefined,
    estimateDate,
    validUntil: validUntil || undefined,
    customerId: customerId || undefined,
    customerSnapshot: {
      name: customerName.trim() || 'Walk-in Customer',
      mobile: customerPhone.trim(),
      address: customerAddress.trim(),
      gstin: customerGstin.trim(),
    },
    curtainSettings,
    curtainSummary: {
      ...curtainSummary,
      trackFeet: curtainSettings.autoTrackFt
        ? curtainSummary.trackFeet
        : Number(curtainExtras.trackFeet || 0),
      trackRatePerFt: Number(curtainExtras.trackRatePerFt || 0),
      installationWindows: curtainSettings.autoInstallWindows
        ? curtainSummary.installationWindows
        : Number(curtainExtras.installationWindows || 0),
      installationRatePerWindow: Number(
        curtainExtras.installationRatePerWindow ?? curtainSettings.defaultInstallationCharge ?? 0
      ),
      installationCharge: curtainSummary.installationCharge,
      extraWorkCharge: Number(curtainExtras.extraWorkCharge || 0),
      transportCharge: Number(curtainExtras.transportCharge || 0),
    },
    romanSettings,
    romanSummary: {
      ...romanSummary,
      installationCharge: Number(romanExtras.installationCharge || 0),
      extraWorkCharge: Number(romanExtras.extraWorkCharge || 0),
    },
    blindsSettings,
    blindsSummary: {
      ...blindsSummary,
      installationCharge: Number(blindsExtras.installationCharge || 0),
      extraWorkCharge: Number(blindsExtras.extraWorkCharge || 0),
    },
    mattressSettings,
    mattressSummary: {
      ...mattressSummary,
      transportCharge: Number(mattressExtras.transportCharge || 0),
      extraWorkCharge: Number(mattressExtras.extraWorkCharge || 0),
    },
    mosquitoSettings,
    mosquitoSummary: {
      ...mosquitoSummary,
      velcroRatePerMeter: Number(
        mosquitoExtras.velcroRatePerMeter ?? mosquitoSettings.velcroRatePerMeter
      ),
      stitchingRatePerSqFt: Number(
        mosquitoExtras.stitchingRatePerSqFt ?? mosquitoSettings.stitchingRatePerSqFt
      ),
      laborCharge: Number(mosquitoExtras.laborCharge || 0),
    },
    curtainItems: curtainRows.map((r) => {
      const pannaVal = Number(r.panna ?? r.manualPana ?? 0);
      return {
        ...r,
        clothInfo: r.clothInfo || '',
        height: Number(r.height || 0),
        width: Number(r.width || 0),
        panna: pannaVal,
        isManualPana: curtainSettings.pannaMode === 'manual',
        manualPana: pannaVal,
        heightMargin: curtainSettings.applyMarginInBackend ? curtainSettings.defaultHeightMargin : 0,
        ratePerMeter: Number(
          r.ratePerMeter !== undefined && r.ratePerMeter !== ''
            ? r.ratePerMeter
            : curtainSettings.defaultRatePerMeter
        ),
        stitchingPerPart: curtainSettings.defaultStitchingPerPart,
        asterEnabled: Boolean(r.asterEnabled),
        asterProduct: r.asterProduct || '',
        asterSrNo: r.asterSrNo || '',
        asterRatePerMeter: Number(
          r.asterRatePerMeter !== undefined && r.asterRatePerMeter !== ''
            ? r.asterRatePerMeter
            : curtainSettings.defaultAsterRatePerMeter ?? 110
        ),
      };
    }),
    romanItems: romanRows.map((r) => ({
      ...r,
      clothInfo: r.clothInfo || '',
      height: Number(r.height || 0),
      width: Number(r.width || 0),
      manualPanna: Number(r.manualPanna || 1),
      minBillableSqFt: romanSettings.defaultMinBillableSqFt,
      ratePerMeter: Number(r.ratePerMeter || 0),
    })),
    blindsItems: blindsRows.map((r) => ({
      ...r,
      blindType: r.blindType || 'roller',
      clothInfo: r.clothInfo || '',
      height: Number(r.height || 0),
      width: Number(r.width || 0),
      minBillableSqFt: blindsSettings.defaultMinBillableSqFt,
      ratePerSqFt: Number(r.ratePerSqFt || 0),
    })),
    mattressItems: mattressRows.map((r) => ({
      ...r,
      modelId: r.modelId || '',
      modelName: r.modelName || '',
      warranty: r.warranty || '',
      height: Number(r.height || 0),
      width: Number(r.width || 0),
      dip: Number(r.dip || 0),
      ratePerSqFt: Number(r.ratePerSqFt || 0),
    })),
    mosquitoItems: mosquitoRows.map((r) => ({
      ...r,
      catalogId: r.catalogId || '',
      brandColour: r.brandColour || '',
      height: Number(r.height || 0),
      width: Number(r.width || 0),
      ratePerSqFt: Number(r.ratePerSqFt || 0),
    })),
    notes,
  });

  const hasAnyRows =
    curtainRows.length > 0 ||
    romanRows.length > 0 ||
    blindsRows.length > 0 ||
    mattressRows.length > 0 ||
    mosquitoRows.length > 0;

  const handleSaveEstimate = async (silent = false): Promise<any | null> => {
    if (!hasAnyRows) {
      toast.error('Please add at least one measurement row');
      return null;
    }
    setSaving(true);
    try {
      const payload = buildServerPayload();
      const res = estimateId
        ? await estimationsApi.update(estimateId, payload)
        : await estimationsApi.create(payload);
      const saved = res.data?.estimation;
      if (saved?._id) {
        setEstimateId(saved._id);
        setEditingEstimateId(saved._id);
        if (saved.estimateNumber) setEstimateNumber(saved.estimateNumber);
      }
      if (!silent) toast.success(`Estimate ${saved?.estimateNumber || ''} saved!`);
      return saved;
    } catch (e: any) {
      toast.error(e?.response?.data?.message || 'Failed to save estimate');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAndPrint = async () => {
    if (!hasAnyRows) {
      toast.error('Please add at least one measurement row');
      return;
    }

    // Open blank tab synchronously within the click gesture so browsers don't block the popup after await
    const printWin = window.open('', '_blank');
    if (printWin) {
      try {
        printWin.document.write(
          '<!doctype html><html><head><title>Opening Estimate Sheet...</title></head><body style="font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;color:#334155;font-size:14px;">Saving estimate &amp; preparing print sheet...</body></html>'
        );
        printWin.document.close();
      } catch {}
    }

    const saved = await handleSaveEstimate(true);
    if (saved?._id) {
      const sectionQuery = activeSection !== 'all' ? `?section=${activeSection}` : '';
      const printUrl = `/print/estimation/${saved._id}${sectionQuery}`;
      toast.success(
        activeSection !== 'all'
          ? `Estimate saved — opening ${SECTION_SHORT_LABEL[activeSection]} print view`
          : 'Estimate saved — opening print view'
      );
      if (printWin && !printWin.closed) {
        printWin.location.replace(printUrl);
        printWin.focus();
      } else {
        const retryWin = window.open(printUrl, '_blank');
        if (!retryWin) {
          minimizeDrawer();
          router.push(printUrl);
        }
      }
    } else {
      if (printWin && !printWin.closed) printWin.close();
      await handleDownloadPdf();
    }
  };

  const buildEstimationPdfPayloadObj = (): EstimationPdfPayload => ({
    businessName: business?.businessName || business?.name || 'BizERP',
    businessPhone: business?.mobile || business?.phone,
    businessAddress: [
      business?.address?.street,
      business?.address?.city,
      business?.address?.state,
      business?.address?.pinCode,
    ]
      .filter(Boolean)
      .join(', '),
    businessGstin: business?.gstin,
    businessPan: business?.pan,
    businessLogo: business?.logo,
    estimateNumber: estimateNumber || 'DRAFT',
    estimateDate,
    validUntil,
    status: estimateId ? 'Saved' : 'Draft',
    customerName: customerName || 'Walk-in Customer',
    customerPhone,
    customerAddress,
    customerGstin,
    curtainRows: computedCurtains,
    curtainSettings,
    curtainSummary,
    romanRows: computedRoman,
    romanSettings,
    romanSummary,
    blindsRows: computedBlinds,
    blindsSettings,
    blindsSummary,
    mattressRows: computedMattress,
    mattressSettings,
    mattressSummary,
    mosquitoRows: computedMosquito,
    mosquitoSettings,
    mosquitoSummary,
    curtainTotal,
    romanTotal,
    blindsTotal,
    mattressTotal,
    mosquitoTotal,
    grandTotal,
    sectionFilter: activeSection,
    notes,
  });

  const handleDownloadPdf = async () => {
    await exportEstimationPDF(buildEstimationPdfPayloadObj());
    toast.success('Estimate PDF downloaded');
  };

  const handleWhatsAppShare = async () => {
    if (!hasAnyRows) {
      toast.error('Please add at least one measurement row');
      return;
    }

    let docRecord: any = {
      _id: estimateId,
      estimateNumber: estimateNumber || 'DRAFT',
      customerSnapshot: { name: customerName || 'Walk-in Customer', mobile: customerPhone },
    };

    if (!estimateId) {
      const saved = await handleSaveEstimate(true);
      if (saved?._id) {
        docRecord = saved;
      }
    } else {
      const saved = await handleSaveEstimate(true);
      if (saved?._id) {
        docRecord = saved;
      }
    }

    const payload = {
      ...buildEstimationPdfPayloadObj(),
      estimateNumber: docRecord.estimateNumber || estimateNumber || 'DRAFT',
      status: docRecord._id ? 'Saved' : 'Draft',
    };

    setWhatsappShareTarget({ doc: docRecord, payload });
  };

  const handleEmailShare = async () => {
    if (!hasAnyRows) {
      toast.error('Please add at least one measurement row');
      return;
    }

    const matchedCust = customers.find((c) => c._id === customerId);
    let docRecord: any = {
      _id: estimateId,
      estimateNumber: estimateNumber || 'DRAFT',
      customerSnapshot: {
        name: customerName || 'Walk-in Customer',
        mobile: customerPhone,
        email: matchedCust?.email || '',
      },
    };

    const saved = await handleSaveEstimate(true);
    if (saved?._id) {
      docRecord = {
        ...saved,
        customerSnapshot: {
          ...saved.customerSnapshot,
          email: saved.customerId?.email || matchedCust?.email || '',
        },
      };
    }

    const payload = {
      ...buildEstimationPdfPayloadObj(),
      estimateNumber: docRecord.estimateNumber || estimateNumber || 'DRAFT',
      status: docRecord._id ? 'Saved' : 'Draft',
    };

    setEmailShareTarget({ doc: docRecord, payload });
  };

  const handleConvertToQuotation = async () => {
    if (grandTotal <= 0) {
      toast.error('Please enter valid measurements and rates first');
      return;
    }
    setConverting(true);
    try {
      let targetId = estimateId;
      if (!targetId) {
        const saved = await handleSaveEstimate(true);
        if (!saved?._id) return;
        targetId = saved._id;
      } else {
        await handleSaveEstimate(true);
      }

      const res = await estimationsApi.convertToQuotation(targetId!);
      const q = res.data?.quotation;
      if (q?._id) {
        setConvertedQuotationId(q._id);
        setConvertedQuotationNumber(q.quotationNumber || '');
        if (res.data?.alreadyConverted) {
          toast.success(`Already converted to Quotation ${q.quotationNumber} — opening it`);
        } else {
          toast.success(`Converted to Quotation ${q.quotationNumber}!`);
        }
        minimizeDrawer();
        router.push(`/dashboard/quotations/${q._id}/edit`);
      }
    } catch (e: any) {
      toast.error(e?.response?.data?.message || 'Failed to convert to quotation');
    } finally {
      setConverting(false);
    }
  };

  const handleDeleteSaved = async (id: string, num: string) => {
    if (!confirm(`Delete saved estimate ${num}?`)) return;
    try {
      await estimationsApi.delete(id);
      setSavedEstimates((list) => list.filter((e) => e._id !== id));
      if (estimateId === id) {
        setEstimateId(null);
        setEditingEstimateId(null);
      }
      toast.success('Estimate deleted');
    } catch {
      toast.error('Failed to delete estimate');
    }
  };

  if (mode === 'closed') return null;

  // Minimized floating dock bar
  if (mode === 'minimized') {
    return (
      <div className="fixed bottom-4 right-4 z-50 bg-slate-900 text-white rounded-2xl shadow-2xl border border-slate-700 px-4 py-2.5 flex items-center gap-3 max-w-sm">
        <div className="w-8 h-8 rounded-lg bg-orange-500 flex items-center justify-center shrink-0">
          <Calculator className="w-4 h-4 text-white" />
        </div>
        <div className="min-w-0 flex-1 cursor-pointer" onClick={restoreDrawer}>
          <p className="text-xs font-bold truncate">Estimate Book • {customerName || 'Draft'}</p>
          <p className="text-[11px] text-emerald-300 font-semibold">
            Grand Total: ₹{grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
        </div>
        <button
          type="button"
          onClick={restoreDrawer}
          className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300 hover:text-white"
          title="Restore Estimate Book"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={closeDrawer}
          className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-rose-400"
          title="Close Panel"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Semi-transparent Backdrop keeping existing page visible behind */}
      <div
        className="fixed inset-0 bg-slate-900/25 backdrop-blur-[1px] transition-opacity"
        onClick={minimizeDrawer}
        title="Click to minimize Estimation Book"
      />

      {/* Right-Side Drawer */}
      <aside
        className={`relative z-10 h-full bg-[#f4f6f9] border-l border-slate-300 shadow-2xl flex flex-col transition-all duration-200 ${
          mode === 'expanded'
            ? 'w-full lg:w-[98vw]'
            : 'w-full md:w-[94vw] xl:w-[1220px] max-w-[96vw]'
        }`}
      >
        {/* Top Title Strip */}
        <header className="bg-white border-b border-slate-200 px-5 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-orange-500 to-rose-600 text-white flex items-center justify-center shadow-sm">
              <Calculator className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-extrabold text-slate-900 tracking-tight">Estimate Book</h2>
                {estimateNumber && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 font-mono">
                    {estimateNumber}
                  </span>
                )}
                {convertedQuotationId && (
                  <Link
                    href={`/dashboard/quotations/${convertedQuotationId}/edit`}
                    onClick={minimizeDrawer}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100"
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    Converted: {convertedQuotationNumber || 'Quotation'}
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                )}
              </div>
              <p className="text-[11px] text-slate-500">
                {business?.businessName || business?.name || 'JAMCO HOME DECOR'} • Universal Unit Converter & Auto-Calculation
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <button
                type="button"
                onClick={() => setSavedListOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                <FolderOpen className="w-3.5 h-3.5 text-indigo-600" />
                Saved Estimates
              </button>

              {savedListOpen && (
                <div className="absolute right-0 top-10 z-50 w-96 max-w-[90vw] bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden">
                  <div className="p-3 border-b border-slate-100 bg-slate-50 flex items-center gap-2">
                    <Search className="w-3.5 h-3.5 text-slate-400" />
                    <input
                      type="text"
                      value={savedSearch}
                      onChange={(e) => setSavedSearch(e.target.value)}
                      placeholder="Search estimate #, customer, phone..."
                      className="flex-1 text-xs bg-transparent focus:outline-none"
                    />
                    <button type="button" onClick={() => setSavedListOpen(false)} className="text-slate-400 hover:text-slate-700">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {loadingSaved ? (
                      <div className="py-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-slate-400" /></div>
                    ) : savedEstimates.length === 0 ? (
                      <p className="py-8 text-center text-xs text-slate-400">No saved estimates found</p>
                    ) : (
                      savedEstimates.map((est) => (
                        <div key={est._id} className="p-3 hover:bg-slate-50 flex items-center justify-between gap-2">
                          <div className="min-w-0 flex-1 cursor-pointer" onClick={() => hydrateFromEstimate(est)}>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-bold text-indigo-600">{est.estimateNumber}</span>
                              {est.status === 'Converted' && (
                                <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-700">
                                  Converted
                                </span>
                              )}
                            </div>
                            <p className="text-xs font-semibold text-slate-800 truncate">{est.customerSnapshot?.name || 'Walk-in'}</p>
                            <p className="text-[10px] text-slate-400">
                              {new Date(est.estimateDate).toLocaleDateString('en-IN')} • ₹{Number(est.grandTotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteSaved(est._id, est.estimateNumber)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 rounded"
                            title="Delete Saved Estimate"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleResetNew}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
              title="Start New Estimate"
            >
              <Plus className="w-3.5 h-3.5" /> New
            </button>

            <div className="h-5 w-px bg-slate-200 mx-0.5" />

            <button
              type="button"
              onClick={minimizeDrawer}
              className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
              title="Minimize Panel"
            >
              <Minus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={toggleExpandDrawer}
              className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
              title={mode === 'expanded' ? 'Restore Width' : 'Expand Full Screen'}
            >
              {mode === 'expanded' ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={closeDrawer}
              className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-rose-600 hover:bg-rose-50"
              title="Close Panel"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Customer Info + Section Switcher Bar */}
        <div className="bg-white border-b border-slate-200 px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-3 flex-1 min-w-0">
            {/* Customer Search + Quick Create */}
            <div className="relative flex items-center gap-1">
              <div className="relative">
                <input
                  type="text"
                  value={customerName}
                  onFocus={() => setCustomerDropdownOpen(true)}
                  onChange={(e) => {
                    setCustomerName(e.target.value);
                    setCustomerId('');
                    setCustomerDropdownOpen(true);
                  }}
                  placeholder="Customer Name..."
                  className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-indigo-400 w-44"
                />
                {customerDropdownOpen && filteredCustomers.length > 0 && (
                  <div className="absolute left-0 top-9 z-40 w-64 bg-white border border-slate-200 rounded-xl shadow-xl max-h-56 overflow-y-auto divide-y divide-slate-100">
                    {filteredCustomers.map((c) => (
                      <button
                        key={c._id}
                        type="button"
                        onClick={() => selectCustomer(c)}
                        className="w-full px-3 py-2 text-left hover:bg-indigo-50 flex items-center justify-between text-xs"
                      >
                        <span className="font-semibold text-slate-800 truncate">{c.name}</span>
                        <span className="text-[11px] text-slate-400 ml-2 shrink-0">{c.mobile || ''}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setCustomerToEdit(null);
                  setShowQuickAddCustomer(true);
                }}
                className="p-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition"
                title="Create New Customer"
              >
                <UserPlus className="w-3.5 h-3.5" />
              </button>
              {selectedEstimationCustomer && (
                <button
                  type="button"
                  onClick={() => {
                    setCustomerToEdit(selectedEstimationCustomer);
                    setShowQuickAddCustomer(true);
                  }}
                  className="p-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 transition"
                  title="Edit Customer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              )}
              {selectedEstimationCustomer && (() => {
                const cp = resolveCustomerPricingProfile(selectedEstimationCustomer);
                return (
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${cp.badgeClassName}`}>
                    {cp.badgeLabel}
                  </span>
                );
              })()}
            </div>

            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-slate-400 font-semibold">Phone:</span>
              <input
                type="text"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="98250 12345"
                className="px-2 py-1 border border-slate-200 rounded-lg text-xs font-medium text-slate-800 w-32 focus:outline-none focus:border-indigo-400"
              />
            </div>

            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-slate-400 font-semibold">Date:</span>
              <input
                type="date"
                value={estimateDate}
                onChange={(e) => setEstimateDate(e.target.value)}
                className="px-2 py-1 border border-slate-200 rounded-lg text-xs font-medium text-slate-800 focus:outline-none focus:border-indigo-400"
              />
            </div>

            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-slate-400 font-semibold">Valid Till:</span>
              <input
                type="date"
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
                className="px-2 py-1 border border-slate-200 rounded-lg text-xs font-medium text-slate-800 focus:outline-none focus:border-indigo-400"
                title="Estimation Valid Date"
              />
            </div>

            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-slate-400 font-semibold">Est #:</span>
              <input
                type="text"
                value={estimateNumber}
                onChange={(e) => setEstimateNumber(e.target.value)}
                placeholder="Auto"
                className="px-2 py-1 border border-slate-200 rounded-lg text-xs font-mono font-semibold text-slate-800 w-28 focus:outline-none focus:border-indigo-400"
              />
            </div>
          </div>

          {/* Section Pills */}
          <div className="inline-flex bg-slate-100 rounded-lg p-0.5 border border-slate-200 shrink-0">
            {[
              { id: 'curtain', label: 'Curtain Estimate' },
              { id: 'roman', label: 'Roman Blinds' },
              { id: 'blinds', label: 'Blinds Estimate' },
              { id: 'mattress', label: 'Mattress Estimate' },
              { id: 'mosquito', label: 'Mosquito Net' },
              { id: 'all', label: 'All Sections' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSection(tab.id as ActiveSection)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition ${
                  activeSection === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Main Scrollable Estimation Tables */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {(activeSection === 'all' || activeSection === 'curtain') && (
            <CurtainEstimateSection
              rows={computedCurtains}
              settings={curtainSettings}
              extras={curtainExtras}
              summary={curtainSummary}
              products={customerPricedProducts}
              onUpdateSettings={setCurtainSettings}
              onResetSettings={() => {
                setCurtainSettings(DEFAULT_CURTAIN_SETTINGS);
                setCurtainExtras((prev) => ({
                  ...prev,
                  trackRatePerFt: DEFAULT_CURTAIN_SETTINGS.defaultTrackRatePerFt,
                  installationRatePerWindow: DEFAULT_CURTAIN_SETTINGS.defaultInstallationCharge,
                }));
                toast.success('Curtain settings reset to defaults');
              }}
              onUpdateExtras={(patch) => setCurtainExtras((prev) => ({ ...prev, ...patch }))}
              onBulkUnitChange={(unit: EstimationUnit) => {
                setCurtainSettings((s) => ({ ...s, defaultUnit: unit }));
                setCurtainRows((prev) => prev.map((r) => ({ ...r, heightUnit: unit, widthUnit: unit })));
              }}
              onAddRow={() =>
                setCurtainRows((prev) => [
                  ...prev,
                  {
                    id: makeId(),
                    areaName: `Room ${prev.length + 1}`,
                    clothInfo: '',
                    height: 0,
                    heightUnit: curtainSettings.defaultUnit,
                    width: 0,
                    widthUnit: curtainSettings.defaultUnit,
                    panna: 0,
                    manualPana: 0,
                    ratePerMeter: curtainSettings.defaultRatePerMeter,
                    asterEnabled: false,
                    asterProduct:
                      curtainSettings.asterCatalog?.[0]?.name || DEFAULT_ASTER_CATALOG[0].name,
                    asterSrNo: '',
                    asterRatePerMeter: curtainSettings.defaultAsterRatePerMeter ?? 110,
                  },
                ])
              }
              onUpdateRow={(id, patch) =>
                setCurtainRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)))
              }
              onDeleteRow={(id) => setCurtainRows((prev) => prev.filter((r) => r.id !== id))}
            />
          )}

          {(activeSection === 'all' || activeSection === 'roman') && (
            <RomanBlindsEstimateSection
              rows={computedRoman}
              settings={romanSettings}
              extras={romanExtras}
              summary={romanSummary}
              products={customerPricedProducts}
              onUpdateSettings={setRomanSettings}
              onResetSettings={() => {
                setRomanSettings(DEFAULT_ROMAN_SETTINGS);
                setRomanExtras({
                  installationCharge: DEFAULT_ROMAN_SETTINGS.defaultInstallCharge,
                  extraWorkCharge: 0,
                });
                toast.success('Roman Blinds settings reset to defaults');
              }}
              onUpdateExtras={(patch) => setRomanExtras((prev) => ({ ...prev, ...patch }))}
              onBulkUnitChange={(unit: EstimationUnit) => {
                setRomanSettings((s) => ({ ...s, defaultUnit: unit }));
                setRomanRows((prev) => prev.map((r) => ({ ...r, heightUnit: unit, widthUnit: unit })));
              }}
              onAddRow={() =>
                setRomanRows((prev) => [
                  ...prev,
                  {
                    id: makeId(),
                    areaName: `Window ${prev.length + 1}`,
                    clothInfo: '',
                    height: 0,
                    heightUnit: romanSettings.defaultUnit,
                    width: 0,
                    widthUnit: romanSettings.defaultUnit,
                    manualPanna: 1,
                    minBillableSqFt: romanSettings.defaultMinBillableSqFt,
                    ratePerMeter: romanSettings.defaultClothRatePerMeter,
                  },
                ])
              }
              onUpdateRow={(id, patch) =>
                setRomanRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)))
              }
              onDeleteRow={(id) => setRomanRows((prev) => prev.filter((r) => r.id !== id))}
            />
          )}

          {(activeSection === 'all' || activeSection === 'blinds') && (
            <BlindsEstimateSection
              rows={computedBlinds}
              settings={blindsSettings}
              extras={blindsExtras}
              summary={blindsSummary}
              products={customerPricedProducts}
              onUpdateSettings={setBlindsSettings}
              onResetSettings={() => {
                setBlindsSettings(DEFAULT_BLINDS_SETTINGS);
                setBlindsExtras({
                  installationCharge: DEFAULT_BLINDS_SETTINGS.defaultBlindsInstallCharge,
                  extraWorkCharge: 0,
                });
                toast.success('Blinds settings reset to defaults');
              }}
              onUpdateExtras={(patch) => setBlindsExtras((prev) => ({ ...prev, ...patch }))}
              onBulkUnitChange={(unit: EstimationUnit) => {
                setBlindsSettings((s) => ({ ...s, defaultUnit: unit }));
                setBlindsRows((prev) => prev.map((r) => ({ ...r, heightUnit: unit, widthUnit: unit })));
              }}
              onAddRow={() =>
                setBlindsRows((prev) => [
                  ...prev,
                  {
                    id: makeId(),
                    areaName: `Window ${prev.length + 1}`,
                    blindType: 'roller',
                    clothInfo: '',
                    height: 0,
                    heightUnit: blindsSettings.defaultUnit,
                    width: 0,
                    widthUnit: blindsSettings.defaultUnit,
                    minBillableSqFt: blindsSettings.defaultMinBillableSqFt,
                    ratePerSqFt: blindsSettings.defaultRatePerSqFt,
                  },
                ])
              }
              onUpdateRow={(id, patch) =>
                setBlindsRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)))
              }
              onDeleteRow={(id) => setBlindsRows((prev) => prev.filter((r) => r.id !== id))}
            />
          )}

          {(activeSection === 'all' || activeSection === 'mattress') && (
            <MattressEstimateSection
              rows={computedMattress}
              settings={mattressSettings}
              extras={mattressExtras}
              summary={mattressSummary}
              products={customerPricedProducts}
              onUpdateSettings={setMattressSettings}
              onSyncModelChange={(updatedModel) =>
                setMattressRows((prev) =>
                  prev.map((r) =>
                    r.modelId === updatedModel.id
                      ? {
                          ...r,
                          modelName: updatedModel.name,
                          warranty: updatedModel.warranty,
                          dip: updatedModel.depth,
                          dipUnit: 'inch',
                          ratePerSqFt: updatedModel.rate,
                        }
                      : r
                  )
                )
              }
              onResetSettings={() => {
                setMattressSettings(DEFAULT_MATTRESS_SETTINGS);
                setMattressExtras({
                  transportCharge: DEFAULT_MATTRESS_SETTINGS.defaultTransportCharge,
                  extraWorkCharge: 0,
                });
                toast.success('Mattress settings reset to defaults');
              }}
              onUpdateExtras={(patch) => setMattressExtras((prev) => ({ ...prev, ...patch }))}
              onBulkUnitChange={(unit: EstimationUnit) => {
                setMattressSettings((s) => ({ ...s, defaultUnit: unit }));
                setMattressRows((prev) => prev.map((r) => ({ ...r, heightUnit: unit, widthUnit: unit })));
              }}
              onAddRow={() => {
                const defaultModel =
                  mattressSettings.models?.[0] || DEFAULT_MATTRESS_MODELS[0];
                setMattressRows((prev) => [
                  ...prev,
                  {
                    id: makeId(),
                    bedSize: `Bed ${prev.length + 1}`,
                    modelId: defaultModel.id,
                    modelName: defaultModel.name,
                    warranty: defaultModel.warranty,
                    height: 72,
                    heightUnit: mattressSettings.defaultUnit,
                    width: 72,
                    widthUnit: mattressSettings.defaultUnit,
                    dip: defaultModel.depth,
                    dipUnit: 'inch',
                    ratePerSqFt: defaultModel.rate,
                  },
                ]);
              }}
              onUpdateRow={(id, patch) =>
                setMattressRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)))
              }
              onDeleteRow={(id) => setMattressRows((prev) => prev.filter((r) => r.id !== id))}
            />
          )}

          {(activeSection === 'all' || activeSection === 'mosquito') && (
            <MosquitoNetEstimateSection
              rows={computedMosquito}
              settings={mosquitoSettings}
              extras={mosquitoExtras}
              summary={mosquitoSummary}
              products={customerPricedProducts}
              onUpdateSettings={setMosquitoSettings}
              onSyncCatalogRate={(updatedEntry) =>
                setMosquitoRows((prev) =>
                  prev.map((r) =>
                    r.catalogId === updatedEntry.id
                      ? {
                          ...r,
                          brandColour: `${updatedEntry.brand} — ${updatedEntry.colour}`,
                          ratePerSqFt: updatedEntry.rate,
                        }
                      : r
                  )
                )
              }
              onResetSettings={() => {
                setMosquitoSettings(DEFAULT_MOSQUITO_SETTINGS);
                setMosquitoExtras({
                  velcroRatePerMeter: DEFAULT_MOSQUITO_SETTINGS.velcroRatePerMeter,
                  stitchingRatePerSqFt: DEFAULT_MOSQUITO_SETTINGS.stitchingRatePerSqFt,
                  laborCharge: DEFAULT_MOSQUITO_SETTINGS.defaultLaborCharge,
                });
                toast.success('Mosquito Net settings reset to defaults');
              }}
              onUpdateExtras={(patch) => setMosquitoExtras((prev) => ({ ...prev, ...patch }))}
              onBulkUnitChange={(unit: EstimationUnit) => {
                setMosquitoSettings((s) => ({ ...s, defaultUnit: unit }));
                setMosquitoRows((prev) => prev.map((r) => ({ ...r, heightUnit: unit, widthUnit: unit })));
              }}
              onAddRow={() => {
                const defaultCat =
                  mosquitoSettings.catalog?.[0] || DEFAULT_MOSQUITO_CATALOG[0];
                setMosquitoRows((prev) => [
                  ...prev,
                  {
                    id: makeId(),
                    windowName: `Window ${prev.length + 1}`,
                    catalogId: defaultCat?.id || 'sg_black',
                    brandColour: defaultCat
                      ? `${defaultCat.brand} — ${defaultCat.colour}`
                      : 'Saint-Gobain — Black',
                    height: 0,
                    heightUnit: mosquitoSettings.defaultUnit,
                    width: 0,
                    widthUnit: mosquitoSettings.defaultUnit,
                    ratePerSqFt: defaultCat?.rate ?? mosquitoSettings.defaultRatePerSqFt,
                  },
                ]);
              }}
              onUpdateRow={(id, patch) =>
                setMosquitoRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)))
              }
              onDeleteRow={(id) => setMosquitoRows((prev) => prev.filter((r) => r.id !== id))}
            />
          )}

          {/* Optional Estimate Notes */}
          <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 shadow-sm flex items-center gap-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 shrink-0">Notes:</span>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Site visit remarks, fabric shade preference, installation date..."
              className="flex-1 text-xs text-slate-800 bg-transparent focus:outline-none"
            />
          </div>
        </div>

        {/* Sticky Bottom Summary & Actions Footer */}
        <footer className="bg-white border-t-2 border-slate-200 px-5 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shrink-0 shadow-[0_-4px_12px_rgba(15,23,42,0.04)]">
          {/* Totals Summary */}
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
              <span>
                Curtains (+Aster): <strong className="text-slate-900">₹{curtainTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
              </span>
              <span className="text-slate-300">|</span>
              <span>
                Roman Blinds: <strong className="text-slate-900">₹{romanTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
              </span>
              <span className="text-slate-300">|</span>
              <span>
                Blinds: <strong className="text-slate-900">₹{blindsTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
              </span>
              <span className="text-slate-300">|</span>
              <span>
                Mattress: <strong className="text-slate-900">₹{mattressTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
              </span>
              <span className="text-slate-300">|</span>
              <span>
                Mosquito Net: <strong className="text-slate-900">₹{mosquitoTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
              </span>
            </div>
            <p className="text-lg font-extrabold text-emerald-700 tracking-tight">
              Grand Total: ₹{grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleConvertToQuotation}
              disabled={converting || saving}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-50 transition"
            >
              {converting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5 text-indigo-600" />}
              {convertedQuotationId ? 'Open Quotation' : 'Convert to Quotation'}
            </button>

            <div className="inline-flex rounded-lg overflow-hidden border border-emerald-600 shadow-sm">
              <button
                type="button"
                onClick={handleWhatsAppShare}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition"
                title="Share Estimate on WhatsApp"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                WhatsApp
              </button>
              <button
                type="button"
                onClick={handleEmailShare}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 border-l border-indigo-500 transition"
                title="Send Estimate Directly via Email"
              >
                <Mail className="w-3.5 h-3.5" />
                Email
              </button>
              <button
                type="button"
                onClick={handleDownloadPdf}
                className="inline-flex items-center gap-1 px-2.5 py-2 bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 border-l border-emerald-500 transition"
                title={
                  activeSection !== 'all'
                    ? `Download ${SECTION_SHORT_LABEL[activeSection]} PDF`
                    : 'Download Professional PDF'
                }
              >
                <Download className="w-3.5 h-3.5" />
                {activeSection !== 'all' ? `PDF (${SECTION_SHORT_LABEL[activeSection]})` : 'PDF'}
              </button>
            </div>

            <button
              type="button"
              onClick={handleSaveAndPrint}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-slate-800 text-white text-xs font-bold hover:bg-slate-900 disabled:opacity-50 transition shadow-sm"
            >
              <Printer className="w-3.5 h-3.5" />
              {activeSection !== 'all'
                ? `Save & Print (${SECTION_SHORT_LABEL[activeSection]})`
                : 'Save and Print'}
            </button>

            <button
              type="button"
              onClick={() => handleSaveEstimate(false)}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 disabled:opacity-50 transition shadow-sm"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              Save Estimate
            </button>
          </div>
        </footer>
      </aside>

      {/* Inline Customer Creation / Edit Modal */}
      {showQuickAddCustomer && (
        <QuickAddCustomerModal
          initialData={customerToEdit || { name: customerName, mobile: customerPhone }}
          onClose={() => {
            setShowQuickAddCustomer(false);
            setCustomerToEdit(null);
          }}
          onAdded={(savedCustomer) => {
            if (savedCustomer?._id) {
              setCustomers((prev) =>
                customerToEdit
                  ? prev.map((c) => (c._id === savedCustomer._id ? savedCustomer : c))
                  : [savedCustomer, ...prev]
              );
              selectCustomer(savedCustomer);
            }
            setShowQuickAddCustomer(false);
            setCustomerToEdit(null);
          }}
        />
      )}

      {whatsappShareTarget && (
        <WhatsAppShareModal
          docType="estimation"
          documentSummary={whatsappShareTarget.doc}
          estimationPayload={whatsappShareTarget.payload}
          onClose={() => setWhatsappShareTarget(null)}
        />
      )}

      {emailShareTarget && (
        <EmailShareModal
          docType="estimation"
          documentSummary={emailShareTarget.doc}
          estimationPayload={emailShareTarget.payload}
          onClose={() => setEmailShareTarget(null)}
        />
      )}
    </div>
  );
}
