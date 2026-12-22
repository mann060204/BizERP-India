'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Topbar from '../../../../components/layout/Topbar';
import { cuttingOptimizerApi, customersApi, productsApi } from '../../../../lib/erp-api';
import {
  CUTTING_UNIT_OPTIONS,
  CuttingUnit,
  DEFAULT_KERF_MM,
  DEFAULT_REUSABLE_THRESHOLD_MM,
  convertFromMm,
  convertToMm,
  formatMmAsFeetInches,
  formatMmInUnit,
  normalizeCuttingUnit,
  parseMeasurementToMm,
} from '../../../../lib/cuttingUnits';
import {
  ExportColumn,
  exportReportExcel,
  exportReportPDF,
  fmtDate,
} from '../../../../lib/report-export';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  BarChart3,
  Boxes,
  CheckCircle2,
  CheckSquare,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  GitBranch,
  History,
  Loader2,
  PenSquare,
  Plus,
  Printer,
  Recycle,
  RotateCcw,
  Scissors,
  Search,
  Settings2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';

type MainTab = 'optimizer' | 'history' | 'inventory';

interface StockBatchRowUI {
  id: string;
  batchId?: string;
  batchNo: string;
  lengthMm: number;
  rawLengthInput: string;
  availQty: number;
  useQty: number;
  selected: boolean;
  isReusable: boolean;
  pieceId?: string;
  isManual?: boolean;
  unitCost: number;
}

interface CutRowUI {
  id: string;
  label: string;
  rawInput: string;
  unit: CuttingUnit;
  quantity: number;
}

const KERF_PRESETS = [0, 2, 3, 4, 5];

export default function ChannelCuttingOptimizerPage() {
  const [activeTab, setActiveTab] = useState<MainTab>('optimizer');
  const [loadingResources, setLoadingResources] = useState(true);

  // ERP Data
  const [products, setProducts] = useState<any[]>([]);
  const [batches, setBatches] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [wasteRegister, setWasteRegister] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  // Settings
  const [settings, setSettings] = useState<{
    defaultUnit: CuttingUnit;
    defaultPrecision: number;
    defaultKerfMm: number;
    reusableThresholdMm: number;
    quickStockPresets: string[];
    categoryDefaults: any[];
  }>({
    defaultUnit: 'ft',
    defaultPrecision: 2,
    defaultKerfMm: DEFAULT_KERF_MM,
    reusableThresholdMm: DEFAULT_REUSABLE_THRESHOLD_MM,
    quickStockPresets: ['12 ft', '15 ft', '16 ft'],
    categoryDefaults: [],
  });
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [presetsTextDraft, setPresetsTextDraft] = useState('12 ft, 15 ft, 16 ft');

  // Section 1: ERP Item Selection & Customer
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [isManualMode, setIsManualMode] = useState<boolean>(false);
  const [productSearch, setProductSearch] = useState<string>('');
  const [dropdownOpen, setDropdownOpen] = useState<boolean>(false);
  const [productHighlightIdx, setProductHighlightIdx] = useState<number>(0);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [customerName, setCustomerName] = useState<string>('Walk-in Showroom Customer');
  const [customerDropdownOpen, setCustomerDropdownOpen] = useState<boolean>(false);
  const [customerHighlightIdx, setCustomerHighlightIdx] = useState<number>(0);
  const customerDropdownRef = useRef<HTMLDivElement>(null);
  const [jobRefDisplay, setJobRefDisplay] = useState<string>('AUTO (CUT-2026-NEW)');
  const [notes, setNotes] = useState<string>('');

  // Section 2: Measurement & Blade Settings
  const [inputUnit, setInputUnit] = useState<CuttingUnit>('ft');
  const [displayUnit, setDisplayUnit] = useState<CuttingUnit>('ft');
  const [precision, setPrecision] = useState<number>(2);
  const [kerfMm, setKerfMm] = useState<number>(DEFAULT_KERF_MM);
  const [minReusableVal, setMinReusableVal] = useState<number>(3);
  const [minReusableUnit, setMinReusableUnit] = useState<CuttingUnit>('ft');

  const minReusableMm = useMemo(
    () => convertToMm(Math.max(0, minReusableVal || 0), minReusableUnit),
    [minReusableVal, minReusableUnit]
  );

  // Section 3/4: Stock Selection & Cut Requirements
  const [stockRows, setStockRows] = useState<StockBatchRowUI[]>([]);
  const [cutRows, setCutRows] = useState<CutRowUI[]>([
    { id: 'CUT-1', label: 'Cut 1', rawInput: '6', unit: 'ft', quantity: 1 },
    { id: 'CUT-2', label: 'Cut 2', rawInput: '4', unit: 'ft', quantity: 1 },
  ]);

  // Optimization Results (Multi-Plan Branch & Bound)
  const [optimizing, setOptimizing] = useState(false);
  const [optError, setOptError] = useState<string>('');
  const [plans, setPlans] = useState<any[]>([]);
  const [activePlanIdx, setActivePlanIdx] = useState<number>(0);
  const [solverStats, setSolverStats] = useState<{ exact: boolean; nodesExplored: number; elapsedMs: number } | null>(
    null
  );
  const [isManuallyEdited, setIsManuallyEdited] = useState<boolean>(false);
  const [confirmedJob, setConfirmedJob] = useState<any>(null);
  const [savingConfirm, setSavingConfirm] = useState<boolean>(false);

  // Interactive Edit Plan Modal State
  const [showEditPlanModal, setShowEditPlanModal] = useState(false);
  const [draftEditBars, setDraftEditBars] = useState<any[]>([]);
  const [editPlanError, setEditPlanError] = useState('');

  // Confirmation Summary Modal State
  const [showConfirmModal, setShowConfirmModal] = useState(false);

  // History & Analytics State
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [jobsList, setJobsList] = useState<any[]>([]);
  const [reportData, setReportData] = useState<any>(null);
  const [historySearch, setHistorySearch] = useState('');

  const fmtLen = useCallback(
    (mm: number, unitOverride?: CuttingUnit) => formatMmInUnit(mm, unitOverride || displayUnit, precision),
    [displayUnit, precision]
  );

  // Close dropdown on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
      if (customerDropdownRef.current && !customerDropdownRef.current.contains(e.target as Node)) {
        setCustomerDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const populateStockFromProduct = useCallback(
    (prodId: string, allBatches: any[], allProducts: any[]) => {
      const prod = allProducts.find((p) => String(p._id) === String(prodId));
      if (!prod) return;

      const matchingBatches = allBatches.filter(
        (b) => String(b.productId) === String(prodId) && Number(b.currentStock || 0) > 0
      );

      let rows: StockBatchRowUI[] = matchingBatches.map((b) => {
        const lenMm =
          Number(b.lengthMm || 0) > 0
            ? Number(b.lengthMm)
            : Number(b.actualLength || 0) > 0
            ? convertToMm(Number(b.actualLength), 'ft')
            : convertToMm(12, 'ft');
        const avail = Math.max(1, Math.floor(Number(b.availablePieces || b.currentStock || 1)));
        return {
          id: String(b._id),
          batchId: String(b._id),
          batchNo: b.batchNo,
          lengthMm: lenMm,
          rawLengthInput: formatMmInUnit(lenMm, displayUnit, precision),
          availQty: avail,
          useQty: avail,
          selected: true,
          isReusable: Boolean(b.isReusableCuttingPiece),
          pieceId: b.cuttingPieceId || undefined,
          isManual: false,
          unitCost: Number(b.purchaseRate ?? prod.purchasePrice ?? 0),
        };
      });

      // Fallback for unbatched ERP products with active currentStock > 0
      if (rows.length === 0 && Number(prod.currentStock || 0) > 0) {
        const prodGuessLen = parseMeasurementToMm(String(prod.sizeDimension || prod.rollLength || '12 ft'), 'ft');
        const defaultLenMm = prodGuessLen.valid ? prodGuessLen.mm : convertToMm(12, 'ft');
        const avail = Math.max(1, Math.floor(Number(prod.currentStock || 1)));
        rows = [
          {
            id: `UNBATCHED-${prod._id}`,
            batchNo: prod.batchNo || prod.sku || 'UNBATCHED',
            lengthMm: defaultLenMm,
            rawLengthInput: formatMmInUnit(defaultLenMm, displayUnit, precision),
            availQty: avail,
            useQty: avail,
            selected: true,
            isReusable: false,
            isManual: false,
            unitCost: Number(prod.purchasePrice ?? 0),
          },
        ];
      }

      setStockRows(rows);
    },
    [displayUnit, precision]
  );

  const loadAllData = useCallback(
    async (preserveSelection = true) => {
      setLoadingResources(true);
      try {
        let fetchedProds: any[] = [];
        let fetchedBatches: any[] = [];
        let fetchedCustomers: any[] = [];
        let fetchedSettings: any = null;
        let d: any = {};

        try {
          const resRes = await cuttingOptimizerApi.getResources();
          d = resRes?.data || {};
          fetchedProds = d.products || [];
          fetchedBatches = d.batches || [];
          fetchedCustomers = d.customers || [];
          fetchedSettings = d.settings || null;
        } catch {
          // Fallback below loads standard products/customers seamlessly
        }

        if (fetchedProds.length === 0) {
          try {
            const pRes: any = await productsApi.list({ limit: 500 });
            const pList = pRes?.data?.products || [];
            fetchedProds = pList;
            fetchedBatches = pList.flatMap((p: any) =>
              (p.availableBatches || []).map((b: any) => ({
                ...b,
                productId: b.productId || p._id,
                availablePieces: Math.max(1, Math.floor(Number(b.currentStock || 1))),
              }))
            );
          } catch {
            // ignore
          }
        }

        if (fetchedCustomers.length === 0) {
          try {
            const cRes: any = await customersApi.list({ limit: 500 });
            fetchedCustomers = cRes?.data?.customers || cRes?.data || [];
          } catch {
            // ignore
          }
        }

        setProducts(fetchedProds);
        setBatches(fetchedBatches);
        setCustomers(fetchedCustomers);
        if (d.wasteRegister) setWasteRegister(d.wasteRegister);
        if (d.auditLogs) setAuditLogs(d.auditLogs);

        // Fetch history separately so slow history never delays ERP items showing
        cuttingOptimizerApi
          .listJobsAndReport({ search: historySearch.trim() || undefined })
          .then((repRes) => {
            setWasteRegister(repRes?.data?.wasteRegister || d.wasteRegister || []);
            setAuditLogs(repRes?.data?.auditLogs || d.auditLogs || []);
            setJobsList(repRes?.data?.jobs || []);
            setReportData(repRes?.data?.report || null);
          })
          .catch(() => {});

        if (fetchedSettings && !preserveSelection) {
          setSettings(fetchedSettings);
          setInputUnit(normalizeCuttingUnit(fetchedSettings.defaultUnit || 'ft'));
          setDisplayUnit(normalizeCuttingUnit(fetchedSettings.defaultUnit || 'ft'));
          setPrecision(fetchedSettings.defaultPrecision ?? 2);
          setKerfMm(fetchedSettings.defaultKerfMm ?? DEFAULT_KERF_MM);
          const thMm = fetchedSettings.reusableThresholdMm ?? DEFAULT_REUSABLE_THRESHOLD_MM;
          setMinReusableVal(convertFromMm(thMm, 'ft', 2));
          setMinReusableUnit('ft');
          setPresetsTextDraft((fetchedSettings.quickStockPresets || ['12 ft', '15 ft', '16 ft']).join(', '));
        }

        // Auto-select first channel/track product if none chosen yet
        if (!preserveSelection && fetchedProds.length > 0) {
          const preferred =
            fetchedProds.find((p) =>
              /channel|track|rod|pipe|curtain/i.test(`${p.name} ${p.category || ''}`)
            ) || fetchedProds[0];
          if (preferred && !isManualMode) {
            setSelectedProductId(String(preferred._id));
            setProductSearch(`${preferred.name}${preferred.sku ? ` (${preferred.sku})` : ''}`);
            populateStockFromProduct(String(preferred._id), fetchedBatches, fetchedProds);
          }
        } else if (preserveSelection && selectedProductId && !isManualMode) {
          populateStockFromProduct(selectedProductId, fetchedBatches, fetchedProds);
        }
      } catch (err: any) {
        toast.error(err?.response?.data?.message || 'Failed to load ERP cutting resources');
      } finally {
        setLoadingResources(false);
      }
    },
    [historySearch, isManualMode, populateStockFromProduct, selectedProductId]
  );

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const t = new URLSearchParams(window.location.search).get('tab');
      if (t === 'history' || t === 'reports') setActiveTab('history');
      else if (t === 'inventory' || t === 'stock') setActiveTab('inventory');
    }
    loadAllData(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refreshHistoryOnly = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const res = await cuttingOptimizerApi.listJobsAndReport({
        search: historySearch.trim() || undefined,
      });
      setJobsList(res?.data?.jobs || []);
      setWasteRegister(res?.data?.wasteRegister || []);
      setAuditLogs(res?.data?.auditLogs || []);
      setReportData(res?.data?.report || null);
    } catch {
      // ignore
    } finally {
      setLoadingHistory(false);
    }
  }, [historySearch]);

  // Product Search Filter (Name, SKU, HSN/Item Code, Barcode)
  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) =>
      `${p.name || ''} ${p.sku || ''} ${p.hsnCode || ''} ${p.barcode || ''}`.toLowerCase().includes(q)
    );
  }, [products, productSearch]);

  const selectedProduct = useMemo(
    () => products.find((p) => String(p._id) === String(selectedProductId)) || null,
    [products, selectedProductId]
  );

  const handleSelectErpItem = (prod: any) => {
    const pid = String(prod._id);
    setSelectedProductId(pid);
    setIsManualMode(false);
    setProductSearch(`${prod.name}${prod.sku ? ` (${prod.sku})` : ''}`);
    setDropdownOpen(false);
    populateStockFromProduct(pid, batches, products);
    setPlans([]);
    setConfirmedJob(null);
    setOptError('');
  };

  const handleSwitchToManualMode = (customStocks?: StockBatchRowUI[]) => {
    setSelectedProductId('');
    setIsManualMode(true);
    setProductSearch('');
    setDropdownOpen(false);
    setPlans([]);
    setConfirmedJob(null);
    setOptError('');
    if (customStocks) {
      setStockRows(customStocks);
    } else {
      setStockRows([
        {
          id: 'MAN-1',
          batchNo: 'MANUAL-01',
          lengthMm: convertToMm(15, 'ft'),
          rawLengthInput: '15 ft',
          availQty: 2,
          useQty: 2,
          selected: true,
          isReusable: false,
          isManual: true,
          unitCost: 0,
        },
        {
          id: 'MAN-2',
          batchNo: 'MANUAL-02',
          lengthMm: convertToMm(12, 'ft'),
          rawLengthInput: '12 ft',
          availQty: 3,
          useQty: 3,
          selected: true,
          isReusable: false,
          isManual: true,
          unitCost: 0,
        },
      ]);
    }
  };

  const addManualStockRow = (presetRaw?: string) => {
    const lenText = presetRaw || `10 ${displayUnit}`;
    const parsed = parseMeasurementToMm(lenText, displayUnit);
    const lenMm = parsed.valid ? parsed.mm : convertToMm(10, 'ft');
    const idx = stockRows.length + 1;
    setStockRows((prev) => [
      ...prev,
      {
        id: `MAN-${Date.now()}-${idx}`,
        batchNo: `MANUAL-0${idx}`,
        lengthMm: lenMm,
        rawLengthInput: lenText,
        availQty: 5,
        useQty: 1,
        selected: true,
        isReusable: false,
        isManual: true,
        unitCost: 0,
      },
    ]);
  };

  const addCutRow = () => {
    setCutRows((prev) => [
      ...prev,
      {
        id: `CUT-${Date.now()}-${prev.length + 1}`,
        label: `Cut ${prev.length + 1}`,
        rawInput: '4',
        unit: inputUnit,
        quantity: 1,
      },
    ]);
  };

  const totalSelectedStockSummary = useMemo(() => {
    let pieces = 0;
    let totalMm = 0;
    for (const s of stockRows) {
      if (s.selected && s.useQty > 0 && s.lengthMm > 0) {
        pieces += s.useQty;
        totalMm += s.lengthMm * s.useQty;
      }
    }
    return { pieces, totalMm };
  }, [stockRows]);

  const totalRequiredCutsSummary = useMemo(() => {
    let pieces = 0;
    let totalMm = 0;
    for (const c of cutRows) {
      const parsed = parseMeasurementToMm(c.rawInput, c.unit);
      if (parsed.valid && c.quantity > 0) {
        pieces += c.quantity;
        totalMm += parsed.mm * c.quantity;
      }
    }
    return { pieces, totalMm };
  }, [cutRows]);

  const buildStocksAndCutsPayload = useCallback(() => {
    const stocksPayload = stockRows
      .filter((s) => s.selected && s.useQty > 0 && s.lengthMm > 0)
      .map((s) => ({
        id: s.id,
        sourceType: s.isReusable ? 'Remnant' : 'NewStock',
        productId: selectedProductId || undefined,
        productName: selectedProduct?.name || 'Manual Channel',
        batchId: s.batchId || undefined,
        batchNo: s.batchNo,
        cutPieceId: s.isReusable ? s.batchId : undefined,
        pieceId: s.pieceId,
        stockCode: s.batchNo,
        lengthMm: s.lengthMm,
        quantity: s.useQty,
        unitCost: s.unitCost,
      }));

    const cutsPayload = cutRows
      .map((c, idx) => {
        const parsed = parseMeasurementToMm(c.rawInput, c.unit);
        if (!parsed.valid || c.quantity <= 0) return null;
        return {
          id: c.id || `REQ-${idx + 1}`,
          label: c.label?.trim() || `Cut #${idx + 1}`,
          rawInput: `${c.rawInput} ${c.unit}`.trim(),
          lengthMm: parsed.mm,
          quantity: Math.max(1, Math.floor(Number(c.quantity) || 1)),
        };
      })
      .filter(Boolean);

    return { stocksPayload, cutsPayload };
  }, [stockRows, cutRows, selectedProductId, selectedProduct]);

  const runOptimization = async (customStocks?: any[], customCuts?: any[], customKerf?: number, customMinReuseMm?: number) => {
    setOptError('');
    setConfirmedJob(null);
    setJobRefDisplay('AUTO (CUT-2026-NEW)');

    const built = buildStocksAndCutsPayload();
    const stocksPayload = customStocks || built.stocksPayload;
    const cutsPayload = customCuts || built.cutsPayload;

    if (cutsPayload.length === 0) {
      setOptError('Please enter at least one valid customer cut size.');
      return;
    }
    if (stocksPayload.length === 0) {
      setOptError('Please select at least one stock batch/channel with quantity > 0.');
      return;
    }

    setOptimizing(true);
    try {
      const res = await cuttingOptimizerApi.preview({
        productId: selectedProductId || undefined,
        displayUnit,
        kerfMm: customKerf !== undefined ? customKerf : kerfMm,
        reusableThresholdMm: customMinReuseMm !== undefined ? customMinReuseMm : minReusableMm,
        prioritizeRemnants: true,
        multiPlan: true,
        stocks: stocksPayload,
        requirements: cutsPayload,
      });

      const d = res?.data || {};
      const outPlans = Array.isArray(d.plans) && d.plans.length > 0 ? d.plans : [];
      if (outPlans.length === 0) {
        setOptError('No feasible cutting combination found with the selected stock & blade kerf.');
        setPlans([]);
        return;
      }

      setPlans(outPlans);
      setActivePlanIdx(0);
      setSolverStats(d.stats || null);
      setIsManuallyEdited(false);
      toast.success('Best cutting plan generated!');
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'Optimization failed for selected stock & kerf.';
      setOptError(msg);
      setPlans([]);
    } finally {
      setOptimizing(false);
    }
  };

  // Section 16 Acceptance Test Loader (59 ft Stock, 33 ft Cuts, 0 mm Kerf, 3 ft Rule)
  const handleLoadAcceptanceTest = async () => {
    setActiveTab('optimizer');
    setInputUnit('ft');
    setDisplayUnit('ft');
    setKerfMm(0);
    setMinReusableVal(3);
    setMinReusableUnit('ft');
    setCustomerName('JAMCO Acceptance Test Case');
    setIsManualMode(true);
    setSelectedProductId('');
    setProductSearch('');

    const testStocks: StockBatchRowUI[] = [
      {
        id: 'TEST-1',
        batchNo: 'CH-T01',
        lengthMm: convertToMm(15, 'ft'),
        rawLengthInput: '15 ft',
        availQty: 1,
        useQty: 1,
        selected: true,
        isReusable: false,
        isManual: true,
        unitCost: 0,
      },
      {
        id: 'TEST-2',
        batchNo: 'CH-T02',
        lengthMm: convertToMm(12, 'ft'),
        rawLengthInput: '12 ft',
        availQty: 2,
        useQty: 2,
        selected: true,
        isReusable: false,
        isManual: true,
        unitCost: 0,
      },
      {
        id: 'TEST-3',
        batchNo: 'CH-T03',
        lengthMm: convertToMm(10, 'ft'),
        rawLengthInput: '10 ft',
        availQty: 2,
        useQty: 2,
        selected: true,
        isReusable: false,
        isManual: true,
        unitCost: 0,
      },
    ];

    const testCuts: CutRowUI[] = [
      { id: 'TC-1', label: 'Cut 1', rawInput: '8', unit: 'ft', quantity: 1 },
      { id: 'TC-2', label: 'Cut 2', rawInput: '6', unit: 'ft', quantity: 1 },
      { id: 'TC-3', label: 'Cut 3', rawInput: '5.5', unit: 'ft', quantity: 1 },
      { id: 'TC-4', label: 'Cut 4', rawInput: '5', unit: 'ft', quantity: 1 },
      { id: 'TC-5', label: 'Cut 5', rawInput: '4.5', unit: 'ft', quantity: 1 },
      { id: 'TC-6', label: 'Cut 6', rawInput: '4', unit: 'ft', quantity: 1 },
    ];

    setStockRows(testStocks);
    setCutRows(testCuts);

    await runOptimization(
      testStocks.map((s) => ({
        id: s.id,
        sourceType: 'NewStock',
        stockCode: s.batchNo,
        batchNo: s.batchNo,
        lengthMm: s.lengthMm,
        quantity: s.useQty,
      })),
      testCuts.map((c) => ({
        id: c.id,
        label: c.label,
        rawInput: `${c.rawInput} ft`,
        lengthMm: convertToMm(Number(c.rawInput), 'ft'),
        quantity: c.quantity,
      })),
      0,
      convertToMm(3, 'ft')
    );
  };

  // Recalculate active plan on server when user overrides leftover classification or edits bars
  const recalculateActivePlanOnServer = async (updatedStockPlan: any[], markEdited = false) => {
    try {
      const { cutsPayload } = buildStocksAndCutsPayload();
      const res = await cuttingOptimizerApi.recalculate({
        stockPlan: updatedStockPlan,
        kerfMm,
        reusableThresholdMm: minReusableMm,
        totalSelectedStockMm: totalSelectedStockSummary.totalMm,
        totalSelectedPieces: totalSelectedStockSummary.pieces,
        requirements: cutsPayload,
        displayUnit,
      });
      if (res?.success && res?.data?.valid) {
        setPlans((prev) =>
          prev.map((p, idx) =>
            idx === activePlanIdx
              ? {
                  ...p,
                  stockPlan: res.data.stockPlan,
                  summary: res.data.summary,
                  label: markEdited ? 'Custom Edited Plan' : p.label,
                }
              : p
          )
        );
        if (markEdited) setIsManuallyEdited(true);
        return true;
      }
      return false;
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Plan exceeds stock capacity after kerf');
      return false;
    }
  };

  const handleClassifyLeftover = async (pieceIdx: number, status: 'reusable' | 'non-usable') => {
    if (confirmedJob) return;
    const activePlan = plans[activePlanIdx];
    if (!activePlan) return;
    const nextPlan = activePlan.stockPlan.map((b: any) =>
      b.pieceIndex === pieceIdx ? { ...b, manualOverrideStatus: status } : b
    );
    await recalculateActivePlanOnServer(nextPlan);
  };

  const handleBulkClassify = async (status: 'reusable' | 'non-usable') => {
    if (confirmedJob) return;
    const activePlan = plans[activePlanIdx];
    if (!activePlan) return;
    const nextPlan = activePlan.stockPlan.map((b: any) =>
      Number(b.remainingLengthMm || 0) > 0.05 ? { ...b, manualOverrideStatus: status } : b
    );
    await recalculateActivePlanOnServer(nextPlan);
    toast.success(`Marked all leftovers as ${status === 'reusable' ? 'Reusable Stock' : 'Non-Usable Waste'}`);
  };

  // Interactive Edit Plan Modal Handlers
  const openEditPlanModal = () => {
    const activePlan = plans[activePlanIdx];
    if (!activePlan || confirmedJob) return;
    setDraftEditBars(JSON.parse(JSON.stringify(activePlan.stockPlan)));
    setEditPlanError('');
    setShowEditPlanModal(true);
  };

  const moveCutInDraft = (fromIdx: number, cutId: string, toIdx: number) => {
    if (fromIdx === toIdx) return;
    setDraftEditBars((prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      const cIdx = next[fromIdx].assignedCuts.findIndex((c: any) => c.cutId === cutId);
      if (cIdx < 0) return prev;
      const [moved] = next[fromIdx].assignedCuts.splice(cIdx, 1);
      next[toIdx].assignedCuts.push(moved);
      return next;
    });
  };

  const addUnusedChannelToDraft = () => {
    const usedCounts: Record<string, number> = {};
    draftEditBars.forEach((b) => {
      const k = b.batchId || b.stockCode;
      usedCounts[k] = (usedCounts[k] || 0) + 1;
    });
    const avail = stockRows.find((s) => s.selected && (usedCounts[s.batchId || s.batchNo] || 0) < s.useQty);
    if (!avail) {
      setEditPlanError('All selected stock channels are already opened in this plan.');
      return;
    }
    setEditPlanError('');
    setDraftEditBars((prev) => [
      ...prev,
      {
        pieceIndex: prev.length + 1,
        sourceType: avail.isReusable ? 'Remnant' : 'NewStock',
        productId: selectedProductId || undefined,
        productName: selectedProduct?.name || 'Channel',
        batchId: avail.batchId,
        batchNo: avail.batchNo,
        stockCode: avail.batchNo,
        stockLengthMm: avail.lengthMm,
        assignedCuts: [],
      },
    ]);
  };

  const handleApplyEditedPlan = async () => {
    const nonEmpty = draftEditBars.filter((b) => (b.assignedCuts || []).length > 0);
    if (nonEmpty.length === 0) {
      setEditPlanError('Plan must keep at least one channel with cuts.');
      return;
    }
    const ok = await recalculateActivePlanOnServer(nonEmpty, true);
    if (ok) {
      setShowEditPlanModal(false);
      toast.success('Custom cutting plan validated & recalculated');
    } else {
      setEditPlanError('One or more channels exceed physical length after kerf.');
    }
  };

  // Atomic Confirm Cutting
  const executeConfirmCutting = async () => {
    const activePlan = plans[activePlanIdx];
    if (!activePlan || savingConfirm || confirmedJob) return;

    setShowConfirmModal(false);
    setSavingConfirm(true);
    try {
      const { stocksPayload, cutsPayload } = buildStocksAndCutsPayload();
      const res = await cuttingOptimizerApi.createJob({
        customerId: selectedCustomerId || undefined,
        customerName: customerName.trim() || 'Walk-in Showroom Customer',
        productId: !isManualMode && selectedProductId ? selectedProductId : undefined,
        materialName: !isManualMode && selectedProduct ? selectedProduct.name : 'Manual Mode Channel',
        materialCategory: selectedProduct?.category || undefined,
        isManualMode: isManualMode || !selectedProductId,
        inputUnit,
        displayUnit,
        precision,
        kerfMm,
        reusableThresholdMm: minReusableMm,
        prioritizeRemnants: true,
        isManuallyAdjusted: true,
        stocks: stocksPayload,
        requirements: cutsPayload,
        stockPlan: activePlan.stockPlan,
        confirmImmediately: true,
        notes,
      });

      const saved = res?.data;
      setConfirmedJob(saved);
      setJobRefDisplay(saved.jobNumber);
      toast.success(
        saved.isManualMode
          ? `Job ${saved.jobNumber} logged to Cutting History (Manual Mode — ERP stock unchanged).`
          : `Job ${saved.jobNumber} confirmed! ERP batches updated & approved reusable pieces returned to inventory.`
      );
      await loadAllData(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Confirmation transaction failed');
    } finally {
      setSavingConfirm(false);
    }
  };

  const handleSaveSettings = async () => {
    const parsedPresets = presetsTextDraft
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && parseMeasurementToMm(s, displayUnit).valid);

    setSavingSettings(true);
    try {
      const res = await cuttingOptimizerApi.updateSettings({
        ...settings,
        defaultUnit: displayUnit,
        defaultPrecision: precision,
        defaultKerfMm: kerfMm,
        reusableThresholdMm: minReusableMm,
        quickStockPresets: parsedPresets.length > 0 ? parsedPresets : ['12 ft', '15 ft', '16 ft'],
      });
      setSettings(res?.data);
      setShowSettingsModal(false);
      toast.success('Optimizer settings saved');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to save settings');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleExportHistory = (kind: 'excel' | 'pdf') => {
    const rows = jobsList || [];
    if (rows.length === 0) {
      toast.error('No cutting history records to export');
      return;
    }
    const cols: ExportColumn[] = [
      { label: 'Date', getValue: (r) => fmtDate(r.jobDate) },
      { label: 'Job No', getValue: (r) => r.jobNumber },
      { label: 'Customer', getValue: (r) => r.customerName || 'Walk-in' },
      { label: 'ERP Item', getValue: (r) => r.materialName },
      { label: 'Consumed', getValue: (r) => fmtLen(r.summary?.totalStockConsumedMm || 0) },
      { label: 'Customer Cuts', getValue: (r) => fmtLen(r.summary?.totalAssignedCutLengthMm || 0) },
      { label: 'Reusable', getValue: (r) => fmtLen(r.summary?.totalReusableRemnantMm || 0) },
      { label: 'Non-Usable Waste', getValue: (r) => fmtLen(r.summary?.totalScrapMm || 0) },
      { label: 'Blade (mm)', getValue: (r) => `${r.summary?.totalKerfLossMm || 0} mm` },
      { label: 'Status', getValue: (r) => r.status },
    ];
    if (kind === 'excel') {
      exportReportExcel('JAMCO_Cutting_History', 'Cutting History', cols, rows);
    } else {
      exportReportPDF('JAMCO_Cutting_History', 'JAMCO Channel Cutting History Report', `Display Unit: ${displayUnit.toUpperCase()}`, cols, rows);
    }
  };

  const activePlan = plans[activePlanIdx] || null;
  const summary = activePlan?.summary || null;

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <Topbar title="Channel Cutting Optimizer" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-5 space-y-5">
        {/* Top ERP Navigation Strip */}
        <div className="bg-white border border-slate-200 rounded-2xl p-3 shadow-sm flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'optimizer', label: 'Cutting Optimizer', icon: Scissors },
              { id: 'history', label: `History & Reports (${jobsList.length})`, icon: BarChart3 },
              { id: 'inventory', label: 'ERP Stock & Audit', icon: Boxes },
            ].map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(t.id as MainTab);
                    if (t.id === 'history') refreshHistoryOnly();
                  }}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
                    active
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleLoadAcceptanceTest}
              title="Load Section 16 JAMCO Acceptance Test (59 ft Stock / 33 ft Cuts / 0 Kerf)"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-sm"
            >
              <FlaskConical className="w-3.5 h-3.5" /> Load JAMCO Test
            </button>
            <button
              type="button"
              onClick={() => {
                setPresetsTextDraft((settings.quickStockPresets || ['12 ft', '15 ft', '16 ft']).join(', '));
                setShowSettingsModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold"
            >
              <Settings2 className="w-3.5 h-3.5" /> Presets &amp; Save
            </button>
          </div>
        </div>

        {/* ═══════════════════════ VIEW 1: CUTTING OPTIMIZER ═══════════════════════ */}
        {activeTab === 'optimizer' && (
          <div className="space-y-6">
            {/* TOP ROW: 1. ERP Item Selection + 2. Measurement & Kerf Settings */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* 1. ERP Item Selection (Optional) */}
              <section className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 flex flex-col justify-between space-y-4">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2.5">
                      <span className="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-700 font-bold text-xs flex items-center justify-center">
                        1
                      </span>
                      <div>
                        <h2 className="text-sm sm:text-base font-bold text-slate-900">
                          ERP Item Selection <span className="text-xs font-normal text-slate-500">(Optional)</span>
                        </h2>
                        <p className="text-xs text-slate-500">Search by Product Name, SKU, Item Code, or Barcode</p>
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${
                        !isManualMode && selectedProductId
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${
                          !isManualMode && selectedProductId ? 'bg-emerald-500' : 'bg-amber-500'
                        }`}
                      />
                      {!isManualMode && selectedProductId ? 'ERP Live Stock' : 'Manual Mode'}
                    </span>
                  </div>

                  {/* Searchable Product Dropdown (Full Keyboard Support: Type + ArrowDown/Up + Enter + Escape) */}
                  <div className="relative mb-3" ref={dropdownRef}>
                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={productSearch}
                        onFocus={() => {
                          setDropdownOpen(true);
                          setProductHighlightIdx(0);
                        }}
                        onChange={(e) => {
                          setProductSearch(e.target.value);
                          setDropdownOpen(true);
                          setProductHighlightIdx(0);
                        }}
                        onKeyDown={(e) => {
                          if (!dropdownOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
                            e.preventDefault();
                            setDropdownOpen(true);
                            setProductHighlightIdx(0);
                            return;
                          }
                          if (!dropdownOpen) return;
                          if (e.key === 'ArrowDown') {
                            e.preventDefault();
                            setProductHighlightIdx((prev) =>
                              filteredProducts.length === 0 ? 0 : Math.min(prev + 1, filteredProducts.length - 1)
                            );
                          } else if (e.key === 'ArrowUp') {
                            e.preventDefault();
                            setProductHighlightIdx((prev) => Math.max(prev - 1, 0));
                          } else if (e.key === 'Enter' && filteredProducts.length > 0) {
                            e.preventDefault();
                            const chosen = filteredProducts[Math.max(0, productHighlightIdx)] || filteredProducts[0];
                            if (chosen) handleSelectErpItem(chosen);
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            setDropdownOpen(false);
                          }
                        }}
                        placeholder="Search Product Name, SKU, Item Code, or Barcode (↑/↓ & Enter)..."
                        className="w-full pl-10 pr-28 py-2.5 rounded-xl border border-slate-300 bg-slate-50/60 focus:bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 outline-none text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => handleSwitchToManualMode()}
                        className="absolute right-2 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-semibold"
                      >
                        Manual Mode
                      </button>
                    </div>

                    {dropdownOpen && (
                      <div
                        role="listbox"
                        className="absolute z-30 mt-1.5 w-full bg-white rounded-xl border border-slate-200 shadow-xl max-h-64 overflow-y-auto divide-y divide-slate-100"
                      >
                        <div
                          onClick={() => handleSwitchToManualMode()}
                          className="p-3 hover:bg-amber-50 cursor-pointer flex items-center justify-between"
                        >
                          <div>
                            <div className="text-xs font-bold text-amber-800">
                              Switch to Manual Calculation Mode
                            </div>
                            <div className="text-[11px] text-amber-600">
                              Calculate cuts without modifying ERP inventory
                            </div>
                          </div>
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                            Manual
                          </span>
                        </div>

                        {loadingResources ? (
                          <div className="p-4 text-center text-xs text-slate-400">Loading ERP items...</div>
                        ) : filteredProducts.length === 0 ? (
                          <div className="p-4 text-center text-xs text-slate-500">
                            No ERP items match &quot;{productSearch}&quot;
                          </div>
                        ) : (
                          filteredProducts.map((p, idx) => {
                            const prodBatches = batches.filter((b) => String(b.productId) === String(p._id));
                            const totalPcs = prodBatches.reduce(
                              (s, b) => s + Number(b.availablePieces || b.currentStock || 0),
                              0
                            );
                            const totalMm = prodBatches.reduce(
                              (s, b) => s + Number(b.lengthMm || 0) * Number(b.availablePieces || 1),
                              0
                            );
                            const isKbActive = idx === productHighlightIdx;
                            return (
                              <div
                                key={p._id}
                                role="option"
                                aria-selected={isKbActive || String(p._id) === String(selectedProductId)}
                                data-kbd-dd-active={isKbActive ? 'true' : undefined}
                                onMouseEnter={() => setProductHighlightIdx(idx)}
                                onClick={() => handleSelectErpItem(p)}
                                className={`p-3 cursor-pointer flex items-center justify-between gap-2 ${
                                  isKbActive
                                    ? 'bg-indigo-100/80'
                                    : String(p._id) === String(selectedProductId)
                                    ? 'bg-indigo-50'
                                    : 'hover:bg-indigo-50/70'
                                }`}
                              >
                                <div>
                                  <div className="text-xs sm:text-sm font-semibold text-slate-900">{p.name}</div>
                                  <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-2.5 mt-0.5">
                                    <span>SKU: <strong>{p.sku || '-'}</strong></span>
                                    <span>Code: <strong>{p.hsnCode || '-'}</strong></span>
                                    <span>Barcode: <strong>{p.barcode || '-'}</strong></span>
                                  </div>
                                </div>
                                <div className="text-right shrink-0">
                                  <div className="text-xs font-bold text-indigo-700">
                                    {totalPcs > 0 ? `${totalPcs} pcs` : `${p.currentStock} ${p.unit}`}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    {totalMm > 0
                                      ? fmtLen(totalMm)
                                      : prodBatches.length > 0
                                      ? `${prodBatches.length} batches`
                                      : 'Stock item'}
                                  </div>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>

                  {/* Banner */}
                  {loadingResources && products.length === 0 ? (
                    <div className="rounded-xl p-3 bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                      Loading ERP inventory items &amp; batches...
                    </div>
                  ) : !isManualMode && selectedProduct ? (
                    <div className="rounded-xl p-3 bg-indigo-50/70 border border-indigo-100 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-indigo-950">{selectedProduct.name}</div>
                        <div className="text-[11px] text-indigo-700 mt-0.5">
                          SKU: <strong>{selectedProduct.sku || '-'}</strong> • Unit:{' '}
                          <strong>{selectedProduct.unit}</strong> • Barcode:{' '}
                          <strong>{selectedProduct.barcode || '-'}</strong>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs font-extrabold text-indigo-700">
                          {fmtLen(totalSelectedStockSummary.totalMm)}
                        </div>
                        <div className="text-[11px] text-indigo-600">{stockRows.length} active stock row(s)</div>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl p-3 bg-amber-50 border border-amber-200 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
                      <span>
                        <strong>Manual Calculation Mode Active:</strong> No ERP item linked. Confirming cuts logs Cutting History without modifying ERP inventory.
                      </span>
                      {products.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setDropdownOpen(true);
                            setProductSearch('');
                          }}
                          className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 font-semibold hover:bg-amber-100"
                        >
                          Select ERP Item ({products.length})
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-slate-100">
                  <div className="relative" ref={customerDropdownRef}>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Customer / Project Name</label>
                    <input
                      type="text"
                      value={customerName}
                      onFocus={() => {
                        setCustomerDropdownOpen(true);
                        setCustomerHighlightIdx(0);
                      }}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCustomerName(val);
                        setCustomerDropdownOpen(true);
                        setCustomerHighlightIdx(0);
                        const found = customers.find((c) => c.name === val);
                        setSelectedCustomerId(found ? String(found._id) : '');
                      }}
                      onKeyDown={(e) => {
                        const custMatches = customers.filter((c) =>
                          String(c.name || '').toLowerCase().includes(customerName.trim().toLowerCase())
                        );
                        if (!customerDropdownOpen || custMatches.length === 0) return;
                        if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          setCustomerHighlightIdx((p) => Math.min(p + 1, custMatches.length - 1));
                        } else if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          setCustomerHighlightIdx((p) => Math.max(p - 1, 0));
                        } else if (e.key === 'Enter') {
                          const pick = custMatches[customerHighlightIdx];
                          if (pick) {
                            e.preventDefault();
                            setCustomerName(pick.name);
                            setSelectedCustomerId(String(pick._id));
                            setCustomerDropdownOpen(false);
                          }
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          setCustomerDropdownOpen(false);
                        }
                      }}
                      placeholder="Type to search customer by keyboard..."
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-indigo-500 outline-none"
                    />
                    {customerDropdownOpen && customers.length > 0 && (
                      <div
                        role="listbox"
                        className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-lg max-h-44 overflow-y-auto divide-y divide-slate-100"
                      >
                        {customers
                          .filter((c) =>
                            String(c.name || '').toLowerCase().includes(customerName.trim().toLowerCase())
                          )
                          .slice(0, 15)
                          .map((c, idx) => (
                            <div
                              key={c._id}
                              role="option"
                              aria-selected={idx === customerHighlightIdx}
                              data-kbd-dd-active={idx === customerHighlightIdx ? 'true' : undefined}
                              onClick={() => {
                                setCustomerName(c.name);
                                setSelectedCustomerId(String(c._id));
                                setCustomerDropdownOpen(false);
                              }}
                              className={`px-3 py-2 text-xs cursor-pointer ${
                                idx === customerHighlightIdx ? 'bg-indigo-50 font-semibold text-indigo-900' : 'hover:bg-slate-50'
                              }`}
                            >
                              {c.name} {c.phone ? `(${c.phone})` : ''}
                            </div>
                          ))}
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Cutting Job Reference</label>
                    <input
                      type="text"
                      readOnly
                      value={jobRefDisplay}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-100 text-slate-700 text-sm font-mono font-semibold"
                    />
                  </div>
                </div>
              </section>

              {/* 2. Measurement Settings & Blade Kerf */}
              <section className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
                <div className="flex items-center gap-2.5">
                  <span className="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-700 font-bold text-xs flex items-center justify-center">
                    2
                  </span>
                  <div>
                    <h2 className="text-sm sm:text-base font-bold text-slate-900">Measurement &amp; Blade Settings</h2>
                    <p className="text-xs text-slate-500">All calculations execute internally in exact millimeters (mm)</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Default Input Unit</label>
                    <select
                      value={inputUnit}
                      onChange={(e) => setInputUnit(e.target.value as CuttingUnit)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium"
                    >
                      {CUTTING_UNIT_OPTIONS.map((u) => (
                        <option key={u.value} value={u.value}>
                          {u.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Default Display Unit</label>
                    <select
                      value={displayUnit}
                      onChange={(e) => setDisplayUnit(e.target.value as CuttingUnit)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium"
                    >
                      {CUTTING_UNIT_OPTIONS.map((u) => (
                        <option key={u.value} value={u.value}>
                          {u.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Cutting Blade / Kerf Waste (MM) */}
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700">Cutting Blade / Kerf Waste (MM)</label>
                    <div className="flex items-center gap-1">
                      {KERF_PRESETS.map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setKerfMm(k)}
                          className={`px-2 py-0.5 rounded text-[11px] font-bold border ${
                            kerfMm === k
                              ? 'bg-indigo-600 border-indigo-600 text-white'
                              : 'bg-white border-slate-300 text-slate-700 hover:bg-indigo-50'
                          }`}
                        >
                          {k}mm
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      max={25}
                      step={0.5}
                      value={kerfMm}
                      onChange={(e) => setKerfMm(Math.max(0, Number(e.target.value) || 0))}
                      className="w-24 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm font-bold text-slate-900"
                    />
                    <span className="text-xs text-slate-500">mm per blade cut (separate from leftover)</span>
                  </div>
                </div>

                {/* Minimum Reusable Leftover Length */}
                <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200/80 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-blue-900">Minimum Reusable Leftover Length</label>
                    <span className="text-[11px] text-blue-700 font-semibold">Admin Rule</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      step={0.1}
                      value={minReusableVal}
                      onChange={(e) => setMinReusableVal(Math.max(0, Number(e.target.value) || 0))}
                      className="w-24 px-3 py-1.5 rounded-lg border border-blue-300 bg-white text-sm font-bold text-slate-900"
                    />
                    <select
                      value={minReusableUnit}
                      onChange={(e) => setMinReusableUnit(e.target.value as CuttingUnit)}
                      className="px-2.5 py-1.5 rounded-lg border border-blue-300 bg-white text-xs font-semibold text-slate-700"
                    >
                      {CUTTING_UNIT_OPTIONS.map((u) => (
                        <option key={u.value} value={u.value}>
                          {u.shortLabel}
                        </option>
                      ))}
                    </select>
                    <span className="text-[11px] text-slate-600 leading-tight">
                      &gt; threshold = Reusable; ≤ threshold = Non-Usable
                    </span>
                  </div>
                </div>
              </section>
            </div>

            {/* MIDDLE ROW: 3. Available Stock & Batch Selection + 4. Customer Cutting Requirements */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* 3. Available Stock & Batch Selection */}
              <section className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 flex flex-col">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div className="flex items-center gap-2.5">
                    <span className="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-700 font-bold text-xs flex items-center justify-center">
                      3
                    </span>
                    <div>
                      <h2 className="text-sm sm:text-base font-bold text-slate-900">
                        Available Stock &amp; Batch Selection
                      </h2>
                      <p className="text-xs text-slate-500">
                        {!isManualMode && selectedProductId
                          ? 'Live ERP batches fetched (cannot exceed available qty)'
                          : 'Enter custom channel lengths and quantities'}
                      </p>
                    </div>
                  </div>
                  {(isManualMode || !selectedProductId) && (
                    <div className="flex flex-wrap gap-1.5">
                      {(settings.quickStockPresets || ['12 ft', '15 ft', '16 ft']).map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => addManualStockRow(preset)}
                          className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold"
                        >
                          + {preset}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => addManualStockRow()}
                        className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-semibold flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Stock
                      </button>
                    </div>
                  )}
                </div>

                <div className="overflow-x-auto flex-1">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500 bg-slate-50/70">
                        <th className="py-2.5 px-2">Use</th>
                        <th className="py-2.5 px-2">Batch No.</th>
                        <th className="py-2.5 px-2">Length</th>
                        <th className="py-2.5 px-2 text-center">Avail.</th>
                        <th className="py-2.5 px-2 text-center">Select Qty</th>
                        <th className="py-2.5 px-2 text-right">Total Len</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {stockRows.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-xs text-slate-400">
                            {isManualMode || !selectedProductId
                              ? 'No stock rows added. Click "+ Add Stock" or a preset length above.'
                              : 'No active batches with positive stock found for this ERP item. Switch to Manual Mode or add batch stock in Inventory.'}
                          </td>
                        </tr>
                      ) : (
                        stockRows.map((row, idx) => {
                          const rowLen = row.selected ? row.lengthMm * row.useQty : 0;
                          return (
                            <tr key={row.id} className={!row.selected ? 'opacity-50' : ''}>
                              <td className="py-2.5 px-2">
                                <input
                                  type="checkbox"
                                  checked={row.selected}
                                  onChange={(e) =>
                                    setStockRows((prev) =>
                                      prev.map((r, i) => (i === idx ? { ...r, selected: e.target.checked } : r))
                                    )
                                  }
                                  className="w-4 h-4 rounded border-slate-300 text-indigo-600 cursor-pointer"
                                />
                              </td>
                              <td className="py-2.5 px-2">
                                <div className="font-mono font-bold text-xs text-slate-800">{row.batchNo}</div>
                                {row.isReusable ? (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-100 text-blue-700 mt-0.5">
                                    Reusable {row.pieceId ? `(${row.pieceId})` : ''}
                                  </span>
                                ) : row.isManual ? (
                                  <span className="text-[10px] text-amber-600">Manual Entry</span>
                                ) : (
                                  <span className="text-[10px] text-slate-400">Original Batch</span>
                                )}
                              </td>
                              <td className="py-2.5 px-2">
                                {row.isManual || row.lengthMm <= 0 ? (
                                  <input
                                    type="text"
                                    value={row.rawLengthInput}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      const parsed = parseMeasurementToMm(val, displayUnit);
                                      setStockRows((prev) =>
                                        prev.map((r, i) =>
                                          i === idx
                                            ? {
                                                ...r,
                                                rawLengthInput: val,
                                                lengthMm: parsed.valid ? parsed.mm : r.lengthMm,
                                              }
                                            : r
                                        )
                                      );
                                    }}
                                    className="w-24 px-2 py-1 rounded-lg border border-slate-300 text-xs font-bold"
                                  />
                                ) : (
                                  <span className="font-bold text-slate-900">{fmtLen(row.lengthMm)}</span>
                                )}
                              </td>
                              <td className="py-2.5 px-2 text-center">
                                <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-700">
                                  {row.isManual ? '∞' : row.availQty}
                                </span>
                              </td>
                              <td className="py-2.5 px-2 text-center">
                                <div className="inline-flex items-center gap-1">
                                  <input
                                    type="number"
                                    min={0}
                                    max={row.isManual ? undefined : row.availQty}
                                    value={row.useQty}
                                    onChange={(e) => {
                                      let val = parseInt(e.target.value, 10);
                                      if (isNaN(val) || val < 0) val = 0;
                                      if (!row.isManual && val > row.availQty) {
                                        val = row.availQty;
                                        toast.error(`Cannot exceed available ERP stock (${row.availQty} pcs) for ${row.batchNo}`);
                                      }
                                      setStockRows((prev) =>
                                        prev.map((r, i) =>
                                          i === idx ? { ...r, useQty: val, selected: val > 0 } : r
                                        )
                                      );
                                    }}
                                    className="w-16 px-2 py-1 rounded-lg border border-slate-300 text-center text-xs font-bold"
                                  />
                                  {row.isManual && (
                                    <button
                                      type="button"
                                      onClick={() => setStockRows((prev) => prev.filter((_, i) => i !== idx))}
                                      className="p-1 text-slate-400 hover:text-rose-600"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                              <td className="py-2.5 px-2 text-right font-semibold text-xs text-slate-700">
                                {fmtLen(rowLen)}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="text-slate-500">
                    Selected Pieces: <strong className="text-slate-900">{totalSelectedStockSummary.pieces}</strong>
                  </span>
                  <span className="px-3 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold">
                    Total Selected Stock:{' '}
                    <strong className="text-indigo-700">{fmtLen(totalSelectedStockSummary.totalMm)}</strong>
                  </span>
                </div>
              </section>

              {/* 4. Customer Cutting Requirements */}
              <section className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 flex flex-col">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div className="flex items-center gap-2.5">
                    <span className="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-700 font-bold text-xs flex items-center justify-center">
                      4
                    </span>
                    <div>
                      <h2 className="text-sm sm:text-base font-bold text-slate-900">Customer Cutting Requirements</h2>
                      <p className="text-xs text-slate-500">Supports decimals &amp; mixed units (e.g. 5.5 ft, 24 in, 1.8 m)</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setCutRows([]);
                        setPlans([]);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-medium"
                    >
                      Clear
                    </button>
                    <button
                      type="button"
                      onClick={addCutRow}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1 shadow-sm"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Cut
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto flex-1">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500 bg-slate-50/70">
                        <th className="py-2.5 px-2">#</th>
                        <th className="py-2.5 px-2">Cut Length</th>
                        <th className="py-2.5 px-2">Unit</th>
                        <th className="py-2.5 px-2 text-center">Qty</th>
                        <th className="py-2.5 px-2 text-right">Subtotal</th>
                        <th className="py-2.5 px-2 text-center">Del</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {cutRows.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-xs text-slate-400">
                            No cuts entered. Click &quot;+ Add Cut&quot; to begin.
                          </td>
                        </tr>
                      ) : (
                        cutRows.map((cut, idx) => {
                          const parsed = parseMeasurementToMm(cut.rawInput, cut.unit);
                          const subMm = parsed.valid ? parsed.mm * cut.quantity : 0;
                          return (
                            <tr key={cut.id}>
                              <td className="py-2 px-2 text-xs font-semibold text-slate-400">{idx + 1}</td>
                              <td className="py-2 px-2">
                                <input
                                  type="text"
                                  value={cut.rawInput}
                                  onChange={(e) =>
                                    setCutRows((prev) =>
                                      prev.map((c, i) => (i === idx ? { ...c, rawInput: e.target.value } : c))
                                    )
                                  }
                                  className={`w-24 px-2.5 py-1.5 rounded-lg border text-sm font-bold ${
                                    parsed.valid ? 'border-slate-300' : 'border-rose-400 bg-rose-50'
                                  }`}
                                />
                              </td>
                              <td className="py-2 px-2">
                                <select
                                  value={cut.unit}
                                  onChange={(e) =>
                                    setCutRows((prev) =>
                                      prev.map((c, i) =>
                                        i === idx ? { ...c, unit: e.target.value as CuttingUnit } : c
                                      )
                                    )
                                  }
                                  className="px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700"
                                >
                                  {CUTTING_UNIT_OPTIONS.map((u) => (
                                    <option key={u.value} value={u.value}>
                                      {u.shortLabel}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="py-2 px-2 text-center">
                                <input
                                  type="number"
                                  min={1}
                                  value={cut.quantity}
                                  onChange={(e) =>
                                    setCutRows((prev) =>
                                      prev.map((c, i) =>
                                        i === idx
                                          ? { ...c, quantity: Math.max(1, parseInt(e.target.value, 10) || 1) }
                                          : c
                                      )
                                    )
                                  }
                                  className="w-16 px-2 py-1.5 rounded-lg border border-slate-300 text-center text-xs font-bold"
                                />
                              </td>
                              <td className="py-2 px-2 text-right font-semibold text-xs text-emerald-700">
                                {fmtLen(subMm)}
                              </td>
                              <td className="py-2 px-2 text-center">
                                <button
                                  type="button"
                                  onClick={() => setCutRows((prev) => prev.filter((_, i) => i !== idx))}
                                  className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="text-slate-500">
                    Total Cut Pieces: <strong className="text-slate-900">{totalRequiredCutsSummary.pieces}</strong>
                  </span>
                  <span className="px-3 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
                    Total Required Cutting:{' '}
                    <strong className="text-emerald-700">{fmtLen(totalRequiredCutsSummary.totalMm)}</strong>
                  </span>
                </div>
              </section>
            </div>

            {/* PROMINENT OPTIMIZE ACTION BAR */}
            <div className="bg-gradient-to-r from-indigo-900 via-indigo-800 to-slate-900 rounded-2xl p-5 shadow-md text-white flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center text-indigo-200 shrink-0">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold">Exact 1D Cutting Stock Optimization Engine</h3>
                  <p className="text-xs text-indigo-200">
                    Branch-and-Bound solver • Minimizes stock consumed, scrap &amp; opened channels • Kerf-aware
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={optimizing}
                onClick={() => runOptimization()}
                className="w-full sm:w-auto px-6 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm tracking-wide shadow-lg transition-all flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {optimizing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Scissors className="w-4 h-4" />}
                GENERATE BEST CUTTING PLAN
              </button>
            </div>

            {optError && (
              <div className="rounded-2xl bg-red-50 border border-red-200 p-4 text-red-800 text-sm flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-red-900">Optimization Validation Alert</div>
                  <div className="mt-0.5 text-xs text-red-700">{optError}</div>
                </div>
              </div>
            )}

            {/* ═══════════════════════ RESULTS SECTION ═══════════════════════ */}
            {activePlan && summary && (
              <div className="space-y-6">
                {/* Alternative Plans Selector */}
                {plans.length > 1 && (
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <div className="flex items-center gap-2">
                        <GitBranch className="w-4 h-4 text-indigo-600" />
                        <h3 className="text-sm font-bold text-slate-900">Optimization Plan Alternatives</h3>
                        <span className="text-xs text-slate-500">
                          (Compare minimum stock vs. cleanest exact-fit distribution)
                        </span>
                      </div>
                      {solverStats && (
                        <span className="text-[11px] font-mono text-slate-500 bg-slate-100 px-2.5 py-1 rounded-full">
                          {solverStats.exact ? 'Exact Optimal' : 'Best Bounded'} •{' '}
                          {solverStats.nodesExplored.toLocaleString()} states • {solverStats.elapsedMs} ms
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {plans.map((p, idx) => {
                        const active = idx === activePlanIdx;
                        return (
                          <button
                            key={p.planId || idx}
                            type="button"
                            disabled={Boolean(confirmedJob)}
                            onClick={() => setActivePlanIdx(idx)}
                            className={`text-left p-3 rounded-xl border-2 transition-all ${
                              active
                                ? 'border-indigo-600 bg-indigo-50/70 shadow-sm'
                                : 'border-slate-200 bg-white hover:border-indigo-300'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className={`text-xs font-bold ${active ? 'text-indigo-800' : 'text-slate-800'}`}>
                                {isManuallyEdited && active ? 'Custom Edited Plan' : p.label}
                              </span>
                              {active && (
                                <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-indigo-600 text-white">
                                  Active
                                </span>
                              )}
                            </div>
                            <div className="grid grid-cols-3 gap-1 text-[11px] text-slate-600">
                              <div>
                                Stock: <strong className="text-slate-900">{fmtLen(p.summary.totalStockConsumedMm)}</strong>
                              </div>
                              <div>
                                Scrap: <strong className="text-orange-600">{fmtLen(p.summary.totalScrapMm)}</strong>
                              </div>
                              <div>
                                Bars: <strong className="text-slate-900">{p.summary.totalStockPiecesUsed}</strong>
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 8 KPI Summary Cards */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                    <div className="text-[11px] font-semibold uppercase text-slate-500">1. Customer Cutting</div>
                    <div className="text-xl font-extrabold text-emerald-600 mt-1">
                      {fmtLen(summary.totalAssignedCutLengthMm)}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {summary.totalCutsCompleted} cut pieces fulfilled
                    </div>
                  </div>
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                    <div className="text-[11px] font-semibold uppercase text-slate-500">2. Original Stock Used</div>
                    <div className="text-xl font-extrabold text-slate-900 mt-1">
                      {fmtLen(summary.totalStockConsumedMm)}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {summary.totalStockPiecesUsed} channel(s) opened
                    </div>
                  </div>
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                    <div className="text-[11px] font-semibold uppercase text-slate-500">3. Total Blade Waste</div>
                    <div className="text-xl font-extrabold text-slate-700 mt-1">{summary.totalKerfLossMm} mm</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {summary.totalCuttingOperations ?? summary.totalCutsCompleted} cuts @ {kerfMm} mm
                    </div>
                  </div>
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                    <div className="text-[11px] font-semibold uppercase text-slate-500">4. Reusable Pieces</div>
                    <div className="text-xl font-extrabold text-blue-600 mt-1">
                      {summary.reusablePiecesCount ?? 0}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">Approved for stock return</div>
                  </div>
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                    <div className="text-[11px] font-semibold uppercase text-slate-500">5. Reusable Length</div>
                    <div className="text-xl font-extrabold text-blue-600 mt-1">
                      {fmtLen(summary.totalReusableRemnantMm)}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">Saved to ERP inventory</div>
                  </div>
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                    <div className="text-[11px] font-semibold uppercase text-slate-500">6. Non-Usable Pieces</div>
                    <div className="text-xl font-extrabold text-orange-600 mt-1">
                      {summary.nonUsablePiecesCount ?? 0}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">Recorded as scrap</div>
                  </div>
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                    <div className="text-[11px] font-semibold uppercase text-slate-500">7. Non-Usable Waste</div>
                    <div className="text-xl font-extrabold text-orange-600 mt-1">
                      {fmtLen(summary.totalScrapMm)}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Effective Use: {summary.effectiveUtilizationPct}%
                    </div>
                  </div>
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                    <div className="text-[11px] font-semibold uppercase text-slate-500">8. Unused Orig. Stock</div>
                    <div className="text-xl font-extrabold text-indigo-600 mt-1">
                      {fmtLen(summary.unusedStockMm ?? 0)}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">Remains untouched in stock</div>
                  </div>
                </div>

                {/* 5. Final Visual Cutting Layout (Exact Color Legend) */}
                <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-5 pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-2.5">
                      <span className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 font-bold text-xs flex items-center justify-center">
                        5
                      </span>
                      <div>
                        <h2 className="text-base font-bold text-slate-900">Final Visual Cutting Layout</h2>
                        <p className="text-xs text-slate-500">
                          Proportional horizontal bars for showroom &amp; workshop cutting
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs font-medium">
                      <span className="flex items-center gap-1.5">
                        <span className="w-3.5 h-3.5 rounded bg-emerald-500 inline-block" /> Customer Cut
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="w-3.5 h-3.5 rounded bg-blue-500 inline-block" /> Reusable Leftover
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="w-3.5 h-3.5 rounded bg-orange-500 inline-block" /> Non-Usable Waste
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="w-3.5 h-3.5 rounded bg-slate-500 inline-block" /> Blade Kerf
                      </span>
                    </div>
                  </div>

                  <div className="space-y-4">
                    {activePlan.stockPlan.map((bar: any, idx: number) => {
                      const totalMm = Math.max(1, bar.stockLengthMm);
                      const isReuse = bar.leftoverType === 'Reusable Remnant';
                      const isScrap = bar.leftoverType === 'Scrap';
                      return (
                        <div key={bar.pieceIndex} className="p-4 rounded-2xl border border-slate-200 bg-slate-50/50">
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-xs font-extrabold">
                                CHANNEL {idx + 1} – {fmtLen(bar.stockLengthMm)}
                              </span>
                              <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-mono font-bold text-slate-700">
                                Batch: {bar.batchNo || bar.stockCode}
                              </span>
                              {bar.sourceType === 'Remnant' && (
                                <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-bold border border-blue-200">
                                  From Reusable Stock
                                </span>
                              )}
                            </div>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                isReuse
                                  ? 'bg-blue-100 text-blue-800'
                                  : isScrap
                                  ? 'bg-orange-100 text-orange-800'
                                  : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {isReuse
                                ? `Reusable Leftover (${fmtLen(bar.remainingLengthMm)})`
                                : isScrap
                                ? `Non-Usable Waste (${fmtLen(bar.remainingLengthMm)})`
                                : 'Complete (0 Leftover)'}
                            </span>
                          </div>

                          {/* Proportional Horizontal Bar */}
                          <div className="w-full h-12 rounded-xl overflow-hidden flex border-2 border-slate-300 bg-slate-200 shadow-inner">
                            {(bar.assignedCuts || []).map((c: any, cIdx: number) => {
                              const pct = Math.max(2, (c.cutLengthMm / totalMm) * 100);
                              const kerfPct =
                                kerfMm > 0 && cIdx < bar.assignedCuts.length - (bar.remainingLengthMm > 0.05 ? 0 : 1)
                                  ? Math.max(0.4, (kerfMm / totalMm) * 100)
                                  : 0;
                              return (
                                <React.Fragment key={c.cutId}>
                                  <div
                                    style={{ width: `${pct}%` }}
                                    className="h-full bg-emerald-500 border-r border-emerald-700/30 flex flex-col items-center justify-center text-white px-1 overflow-hidden"
                                    title={`Cut #${cIdx + 1}: ${fmtLen(c.cutLengthMm)} (${c.cutLengthMm} mm)`}
                                  >
                                    <span className="font-extrabold text-[11px] sm:text-xs truncate max-w-full">
                                      {fmtLen(c.cutLengthMm)}
                                    </span>
                                    {pct >= 11 && (
                                      <span className="text-[9px] text-emerald-100 uppercase">Cut {cIdx + 1}</span>
                                    )}
                                  </div>
                                  {kerfPct > 0 && (
                                    <div
                                      style={{
                                        width: `${kerfPct}%`,
                                        minWidth: '4px',
                                        background:
                                          'repeating-linear-gradient(-45deg,#475569,#475569 3px,#64748b 3px,#64748b 6px)',
                                      }}
                                      className="h-full shrink-0"
                                      title={`Blade Kerf: ${kerfMm} mm`}
                                    />
                                  )}
                                </React.Fragment>
                              );
                            })}
                            {bar.remainingLengthMm > 0.05 && (
                              <div
                                style={{ width: `${Math.max(2, (bar.remainingLengthMm / totalMm) * 100)}%` }}
                                className={`h-full flex flex-col items-center justify-center text-white px-1 overflow-hidden flex-1 ${
                                  isReuse ? 'bg-blue-500' : 'bg-orange-500'
                                }`}
                                title={`${isReuse ? 'REUSABLE' : 'NON-USABLE'}: ${fmtLen(bar.remainingLengthMm)}`}
                              >
                                <span className="font-extrabold text-[11px] sm:text-xs truncate max-w-full">
                                  {fmtLen(bar.remainingLengthMm)}
                                </span>
                                <span className="text-[9px] text-white/90 uppercase">
                                  {isReuse ? 'REUSABLE' : 'NON-USABLE'}
                                </span>
                              </div>
                            )}
                          </div>

                          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                            <div className="flex flex-wrap items-center gap-1">
                              <span className="font-semibold text-slate-800 mr-1">Cuts:</span>
                              {(bar.assignedCuts || []).map((c: any) => (
                                <span
                                  key={c.cutId}
                                  className="bg-emerald-50 text-emerald-800 border border-emerald-200 rounded px-1.5 py-0.5 font-semibold"
                                >
                                  {fmtLen(c.cutLengthMm)}
                                </span>
                              ))}
                            </div>
                            <div className="flex flex-wrap gap-3 text-[11px]">
                              <span>
                                Used: <strong className="text-slate-900">{fmtLen(bar.totalCutLengthMm)}</strong>
                              </span>
                              <span>
                                Blade Waste: <strong className="text-slate-700">{bar.kerfLossMm} mm</strong>
                              </span>
                              <span>
                                Remaining:{' '}
                                <strong
                                  className={
                                    isReuse ? 'text-blue-700' : isScrap ? 'text-orange-700' : 'text-emerald-700'
                                  }
                                >
                                  {fmtLen(bar.remainingLengthMm)}
                                </strong>
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* 6. Reusable & Non-Usable Waste Management */}
                <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <div className="flex items-center gap-2.5">
                      <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-700 font-bold text-xs flex items-center justify-center">
                        6
                      </span>
                      <div>
                        <h2 className="text-base font-bold text-slate-900">
                          Reusable &amp; Non-Usable Leftover Classification
                        </h2>
                        <p className="text-xs text-slate-500">
                          Default rule: &gt; {fmtLen(minReusableMm)} = Reusable. User has final control before creating batches.
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={Boolean(confirmedJob)}
                        onClick={() => handleBulkClassify('reusable')}
                        className="px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-semibold disabled:opacity-50"
                      >
                        Approve All Reusable
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(confirmedJob)}
                        onClick={() => handleBulkClassify('non-usable')}
                        className="px-3 py-1.5 rounded-lg bg-orange-50 hover:bg-orange-100 text-orange-700 border border-orange-200 text-xs font-semibold disabled:opacity-50"
                      >
                        Mark All Non-Usable
                      </button>
                    </div>
                  </div>

                  {activePlan.stockPlan.filter((b: any) => Number(b.remainingLengthMm || 0) > 0.05).length === 0 ? (
                    <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
                      Zero leftover pieces! Every opened channel is 100% utilized by customer cuts (plus kerf).
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {activePlan.stockPlan
                        .filter((b: any) => Number(b.remainingLengthMm || 0) > 0.05)
                        .map((bar: any) => {
                          const isReuse = bar.leftoverType === 'Reusable Remnant';
                          return (
                            <div
                              key={bar.pieceIndex}
                              className={`p-3.5 rounded-xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
                                isReuse ? 'border-blue-200 bg-blue-50/40' : 'border-orange-200 bg-orange-50/40'
                              }`}
                            >
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs font-extrabold text-slate-900">
                                    Channel {bar.pieceIndex} ({fmtLen(bar.stockLengthMm)})
                                  </span>
                                  <span className="text-xs font-mono text-slate-500">
                                    Batch: {bar.batchNo || bar.stockCode}
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded-md text-xs font-extrabold ${
                                      isReuse ? 'bg-blue-600 text-white' : 'bg-orange-500 text-white'
                                    }`}
                                  >
                                    Leftover: {fmtLen(bar.remainingLengthMm)}
                                  </span>
                                  {bar.manualOverrideStatus && (
                                    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-800 text-white">
                                      Manual Override
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-slate-600 mt-1">
                                  {isReuse
                                    ? 'Will create a new Unique Piece ID (PC-...) & Reusable Batch (RB-...) and return to ERP stock upon confirmation.'
                                    : 'Will NOT create a batch or enter available stock. Will be logged in the Non-Usable Waste Register.'}
                                </p>
                              </div>
                              <div className="flex flex-wrap gap-2 shrink-0">
                                <button
                                  type="button"
                                  disabled={Boolean(confirmedJob)}
                                  onClick={() => handleClassifyLeftover(bar.pieceIndex, 'reusable')}
                                  className={`px-3 py-2 rounded-lg text-xs font-bold transition ${
                                    isReuse
                                      ? 'bg-blue-600 text-white ring-2 ring-blue-300'
                                      : 'bg-white border border-blue-300 text-blue-700 hover:bg-blue-50'
                                  }`}
                                >
                                  APPROVE AS REUSABLE STOCK
                                </button>
                                <button
                                  type="button"
                                  disabled={Boolean(confirmedJob)}
                                  onClick={() => handleClassifyLeftover(bar.pieceIndex, 'non-usable')}
                                  className={`px-3 py-2 rounded-lg text-xs font-bold transition ${
                                    !isReuse
                                      ? 'bg-orange-600 text-white ring-2 ring-orange-300'
                                      : 'bg-white border border-orange-300 text-orange-700 hover:bg-orange-50'
                                  }`}
                                >
                                  MARK AS NON-USABLE WASTE
                                </button>
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  )}
                </section>

                {/* 7. Detailed Cutting Summary Table */}
                <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
                  <div className="flex items-center gap-2.5 mb-3">
                    <span className="w-7 h-7 rounded-lg bg-slate-100 text-slate-700 font-bold text-xs flex items-center justify-center">
                      7
                    </span>
                    <h2 className="text-base font-bold text-slate-900">Detailed Cutting Summary Table</h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500 bg-slate-50">
                          <th className="py-2.5 px-3">Channel</th>
                          <th className="py-2.5 px-3">Batch</th>
                          <th className="py-2.5 px-3">Customer Cuts</th>
                          <th className="py-2.5 px-3 text-right">Blade Waste</th>
                          <th className="py-2.5 px-3 text-right">Leftover</th>
                          <th className="py-2.5 px-3 text-center">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {activePlan.stockPlan.map((bar: any) => {
                          const isReuse = bar.leftoverType === 'Reusable Remnant';
                          const isScrap = bar.leftoverType === 'Scrap';
                          return (
                            <tr key={bar.pieceIndex} className="hover:bg-slate-50">
                              <td className="py-2.5 px-3 font-bold text-slate-900">{fmtLen(bar.stockLengthMm)}</td>
                              <td className="py-2.5 px-3 font-mono text-xs font-semibold text-slate-700">
                                {bar.batchNo || bar.stockCode}
                              </td>
                              <td className="py-2.5 px-3 font-semibold text-emerald-700">
                                {(bar.assignedCuts || [])
                                  .map((c: any) => fmtLen(c.cutLengthMm))
                                  .join(' + ')}
                              </td>
                              <td className="py-2.5 px-3 text-right text-slate-600">{bar.kerfLossMm} mm</td>
                              <td
                                className={`py-2.5 px-3 text-right font-bold ${
                                  isReuse ? 'text-blue-700' : isScrap ? 'text-orange-700' : 'text-slate-500'
                                }`}
                              >
                                {fmtLen(bar.remainingLengthMm)}
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                                    isReuse
                                      ? 'bg-blue-100 text-blue-800'
                                      : isScrap
                                      ? 'bg-orange-100 text-orange-800'
                                      : 'bg-emerald-100 text-emerald-800'
                                  }`}
                                >
                                  {isReuse ? 'Reusable' : isScrap ? 'Non-Usable' : 'Complete'}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>

                {/* 8. Inventory Confirmation & Actions */}
                <section className="bg-white rounded-2xl border-2 border-indigo-200 shadow-md p-5">
                  <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="w-7 h-7 rounded-lg bg-indigo-600 text-white font-bold text-xs flex items-center justify-center">
                          8
                        </span>
                        <h2 className="text-base font-bold text-slate-900">Inventory Confirmation &amp; Actions</h2>
                        {confirmedJob && (
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                            CONFIRMED ({confirmedJob.jobNumber})
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-1">
                        Inventory is NOT deducted until you click <strong>Confirm Cutting</strong>. Approved reusable pieces automatically receive unique Piece IDs and return to ERP stock.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 justify-end">
                      <button
                        type="button"
                        onClick={() => runOptimization()}
                        className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1.5"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Recalculate
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(confirmedJob)}
                        onClick={openEditPlanModal}
                        className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <PenSquare className="w-3.5 h-3.5" /> Edit Cutting Plan
                      </button>
                      {confirmedJob ? (
                        <Link
                          href={`/print/cutting-slip/${confirmedJob._id}`}
                          target="_blank"
                          className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold flex items-center gap-1.5"
                        >
                          <Printer className="w-3.5 h-3.5" /> Print Cutting Slip
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={() => window.print()}
                          className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold flex items-center gap-1.5"
                        >
                          <Printer className="w-3.5 h-3.5" /> Print Layout
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('history');
                          refreshHistoryOnly();
                        }}
                        className="px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-semibold flex items-center gap-1.5"
                      >
                        <History className="w-3.5 h-3.5" /> View History
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPlans([]);
                          setConfirmedJob(null);
                          setOptError('');
                        }}
                        className="px-3.5 py-2 rounded-xl bg-white hover:bg-red-50 text-red-600 border border-red-200 text-xs font-semibold"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={savingConfirm || Boolean(confirmedJob)}
                        onClick={() => setShowConfirmModal(true)}
                        className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold shadow-md flex items-center gap-2 disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        {confirmedJob ? 'Cutting Confirmed' : 'Confirm Cutting'}
                      </button>
                    </div>
                  </div>
                </section>
              </div>
            )}
          </div>
        )}

        {/* ═══════════════════════ VIEW 2: HISTORY & 6 GRAPHICAL REPORTS ═══════════════════════ */}
        {activeTab === 'history' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-extrabold text-slate-900">Cutting History &amp; Analytics Reports</h2>
                <p className="text-xs text-slate-500">
                  Complete audit of confirmed cutting jobs, reusable savings, and non-usable waste register
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Filter Job, Customer, Item..."
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm w-56"
                />
                <button
                  type="button"
                  onClick={refreshHistoryOnly}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold hover:bg-slate-50"
                >
                  Search
                </button>
                <button
                  type="button"
                  onClick={() => handleExportHistory('excel')}
                  className="px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-semibold flex items-center gap-1"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
                </button>
                <button
                  type="button"
                  onClick={() => handleExportHistory('pdf')}
                  className="px-3 py-2 rounded-xl border border-rose-200 bg-rose-50 text-rose-800 text-xs font-semibold flex items-center gap-1"
                >
                  <FileText className="w-3.5 h-3.5" /> PDF
                </button>
              </div>
            </div>

            {/* 6 Graphical Reports Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
                <h3 className="text-xs font-bold uppercase text-slate-600 mb-3">1. Monthly Channel Consumption (ft)</h3>
                <div className="h-52">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={reportData?.monthlySeries || []}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                      <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} />
                      <Tooltip />
                      <Bar dataKey="consumedFt" name="Consumed (ft)" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
                <h3 className="text-xs font-bold uppercase text-slate-600 mb-3">2. Monthly Cutting Waste (ft)</h3>
                <div className="h-52">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={reportData?.monthlySeries || []}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                      <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} />
                      <Tooltip />
                      <Area type="monotone" dataKey="wasteFt" name="Non-Usable Waste (ft)" stroke="#f97316" fill="#ffedd5" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
                <h3 className="text-xs font-bold uppercase text-slate-600 mb-3">3. Reusable Leftover Stock (ft)</h3>
                <div className="h-52">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={reportData?.monthlySeries || []}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                      <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} />
                      <Tooltip />
                      <Bar dataKey="reusableFt" name="Reusable (ft)" fill="#3b82f6" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
                <h3 className="text-xs font-bold uppercase text-slate-600 mb-3">4. Non-Usable Waste Breakdown</h3>
                <div className="h-52">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={reportData?.totalsBreakdown || []}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={45}
                        outerRadius={72}
                      >
                        {['#10b981', '#3b82f6', '#f97316'].map((col, idx) => (
                          <Cell key={idx} fill={col} />
                        ))}
                      </Pie>
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: '10px' }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
                <h3 className="text-xs font-bold uppercase text-slate-600 mb-3">5. Material Saved via Optimization</h3>
                <div className="h-52">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={reportData?.monthlySeries || []}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                      <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} />
                      <Tooltip />
                      <Bar dataKey="savedFt" name="Saved (ft)" fill="#10b981" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
                <h3 className="text-xs font-bold uppercase text-slate-600 mb-3">6. Batch-wise Cutting Volume (ft)</h3>
                <div className="h-52">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={reportData?.batchSeries || []} layout="vertical">
                      <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                      <XAxis type="number" tick={{ fontSize: 10 }} />
                      <YAxis type="category" dataKey="batchNo" width={75} tick={{ fontSize: 10 }} />
                      <Tooltip />
                      <Bar dataKey="consumedFt" name="Volume (ft)" fill="#6366f1" radius={[0, 6, 6, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Cutting Job History Table */}
            <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
              <h3 className="text-base font-bold text-slate-900 mb-3">Cutting Job History</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500 bg-slate-50">
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Job No.</th>
                      <th className="py-2.5 px-3">Customer</th>
                      <th className="py-2.5 px-3">ERP Item</th>
                      <th className="py-2.5 px-3">Batches</th>
                      <th className="py-2.5 px-3 text-right">Consumed</th>
                      <th className="py-2.5 px-3 text-right">Cuts</th>
                      <th className="py-2.5 px-3 text-right">Reusable</th>
                      <th className="py-2.5 px-3 text-right">Non-Usable</th>
                      <th className="py-2.5 px-3 text-right">Blade</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loadingHistory ? (
                      <tr>
                        <td colSpan={11} className="py-6 text-center text-slate-400">
                          Loading cutting history...
                        </td>
                      </tr>
                    ) : jobsList.length === 0 ? (
                      <tr>
                        <td colSpan={11} className="py-6 text-center text-slate-400">
                          No cutting jobs recorded yet.
                        </td>
                      </tr>
                    ) : (
                      jobsList.map((j) => (
                        <tr key={j._id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">{fmtDate(j.jobDate)}</td>
                          <td className="py-2.5 px-3 font-mono font-bold text-indigo-700 whitespace-nowrap">
                            {j.jobNumber}
                          </td>
                          <td className="py-2.5 px-3 font-medium text-slate-800">{j.customerName || 'Walk-in'}</td>
                          <td className="py-2.5 px-3 text-slate-700">
                            {j.materialName}
                            {j.isManualMode && (
                              <span className="ml-1 text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">
                                Manual
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-xs text-slate-600">
                            {Array.from(new Set((j.stockPlan || []).map((b: any) => b.batchNo || b.stockCode))).join(', ')}
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-slate-900">
                            {fmtLen(j.summary?.totalStockConsumedMm || 0)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold text-emerald-700">
                            {fmtLen(j.summary?.totalAssignedCutLengthMm || 0)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold text-blue-600">
                            {fmtLen(j.summary?.totalReusableRemnantMm || 0)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold text-orange-600">
                            {fmtLen(j.summary?.totalScrapMm || 0)}
                          </td>
                          <td className="py-2.5 px-3 text-right text-slate-500">
                            {j.summary?.totalKerfLossMm || 0} mm
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1">
                            <Link
                              href={`/print/cutting-slip/${j._id}`}
                              target="_blank"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-900 text-white text-xs font-semibold"
                            >
                              <Printer className="w-3 h-3" /> Slip
                            </Link>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Non-Usable Waste Register */}
            <section className="bg-white rounded-2xl border border-orange-200 shadow-sm p-5">
              <div className="flex items-center gap-2 mb-3">
                <AlertTriangle className="w-4 h-4 text-orange-500" />
                <h3 className="text-base font-bold text-slate-900">Non-Usable Waste Register</h3>
                <span className="text-xs text-slate-500">(Never added to available ERP stock)</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-orange-100 text-[11px] font-bold uppercase text-orange-700 bg-orange-50/70">
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Job No.</th>
                      <th className="py-2.5 px-3">Product</th>
                      <th className="py-2.5 px-3">Source Batch</th>
                      <th className="py-2.5 px-3 text-right">Waste Length</th>
                      <th className="py-2.5 px-3">Classification</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {wasteRegister.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-slate-400">
                          No non-usable waste recorded.
                        </td>
                      </tr>
                    ) : (
                      wasteRegister.map((w) => (
                        <tr key={w._id} className="hover:bg-orange-50/30">
                          <td className="py-2.5 px-3 text-slate-600">{fmtDate(w.date)}</td>
                          <td className="py-2.5 px-3 font-mono font-bold text-slate-800">{w.jobNumber}</td>
                          <td className="py-2.5 px-3 text-slate-700">{w.productName}</td>
                          <td className="py-2.5 px-3 font-mono text-xs">{w.sourceBatchNo || '-'}</td>
                          <td className="py-2.5 px-3 text-right font-bold text-orange-600">
                            {fmtLen(w.lengthMm)}
                          </td>
                          <td className="py-2.5 px-3 text-xs text-slate-500">{w.reason}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* ═══════════════════════ VIEW 3: ERP STOCK & AUDIT ═══════════════════════ */}
        {activeTab === 'inventory' && (
          <div className="space-y-6">
            <div>
              <h2 className="text-xl font-extrabold text-slate-900">Live ERP Batch Inventory &amp; Audit Log</h2>
              <p className="text-xs text-slate-500">
                Real-time view of original batches, returned reusable pieces, and cutting transaction logs
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {products
                .filter((p) => batches.some((b) => String(b.productId) === String(p._id)))
                .slice(0, 12)
                .map((p) => {
                  const pBatches = batches.filter((b) => String(b.productId) === String(p._id));
                  return (
                    <div key={p._id} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
                      <div className="flex items-start justify-between gap-2 mb-3">
                        <div>
                          <h3 className="text-sm font-bold text-slate-900">{p.name}</h3>
                          <div className="text-[11px] text-slate-500">
                            SKU: {p.sku || '-'} • Unit: {p.unit} • Stock: {p.currentStock} {p.unit}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            handleSelectErpItem(p);
                            setActiveTab('optimizer');
                          }}
                          className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-semibold hover:bg-indigo-100"
                        >
                          Optimize
                        </button>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 text-[10px] uppercase text-slate-500 bg-slate-50">
                              <th className="py-2 px-2">Batch No.</th>
                              <th className="py-2 px-2">Type / Piece ID</th>
                              <th className="py-2 px-2 text-right">Length</th>
                              <th className="py-2 px-2 text-center">Qty / Stock</th>
                              <th className="py-2 px-2">Traceability</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {pBatches.map((b) => (
                              <tr key={b._id}>
                                <td className="py-2 px-2 font-mono font-bold text-slate-800">{b.batchNo}</td>
                                <td className="py-2 px-2">
                                  {b.isReusableCuttingPiece ? (
                                    <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 font-semibold">
                                      {b.cuttingPieceId || 'Reusable'}
                                    </span>
                                  ) : (
                                    <span className="text-slate-500">Original</span>
                                  )}
                                </td>
                                <td className="py-2 px-2 text-right font-bold">
                                  {b.lengthMm > 0 ? fmtLen(b.lengthMm) : '-'}
                                </td>
                                <td className="py-2 px-2 text-center font-bold">{b.currentStock}</td>
                                <td className="py-2 px-2 text-[11px] text-slate-500">
                                  {b.parentBatchNo
                                    ? `From ${b.parentBatchNo} (${b.sourceCuttingJobNo || '-'})`
                                    : 'ERP Batch'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })}
            </div>

            <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
              <h3 className="text-base font-bold text-slate-900 mb-3">Cutting Inventory Audit Log</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500 bg-slate-50">
                      <th className="py-2.5 px-3">Timestamp</th>
                      <th className="py-2.5 px-3">Action</th>
                      <th className="py-2.5 px-3">Job Ref</th>
                      <th className="py-2.5 px-3">Product / Batch</th>
                      <th className="py-2.5 px-3">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {auditLogs.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-slate-400">
                          No cutting stock audit transactions recorded yet.
                        </td>
                      </tr>
                    ) : (
                      auditLogs.map((log) => (
                        <tr key={log._id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-3 font-mono text-xs text-slate-500 whitespace-nowrap">
                            {new Date(log.createdAt).toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800">
                              {log.action}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-mono font-bold text-slate-800">{log.documentNumber}</td>
                          <td className="py-2.5 px-3 text-xs text-slate-700">
                            {log.productId?.name || '-'} ({log.batchId?.batchNo || '-'})
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">{log.notes}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}
      </div>

      {/* ═══════════════════════ EDIT CUTTING PLAN MODAL ═══════════════════════ */}
      {showEditPlanModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[85vh] flex flex-col border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Edit Cutting Plan &amp; Move Cuts</h3>
                <p className="text-xs text-slate-500">
                  Move cuts between channels or open another channel. Lengths &amp; kerf validate automatically.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowEditPlanModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              {draftEditBars.map((bar, bIdx) => (
                <div key={bIdx} className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-slate-900 text-white text-xs font-bold">
                        Channel {bIdx + 1}
                      </span>
                      <span className="text-xs font-bold text-slate-800">
                        {fmtLen(bar.stockLengthMm)} ({bar.batchNo || bar.stockCode})
                      </span>
                    </div>
                    {(bar.assignedCuts || []).length === 0 && (
                      <button
                        type="button"
                        onClick={() => setDraftEditBars((prev) => prev.filter((_, i) => i !== bIdx))}
                        className="text-xs text-rose-600 font-semibold hover:underline"
                      >
                        Remove empty channel
                      </button>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    {(bar.assignedCuts || []).length === 0 ? (
                      <div className="text-xs text-slate-400 italic">No cuts assigned yet.</div>
                    ) : (
                      bar.assignedCuts.map((c: any) => (
                        <div
                          key={c.cutId}
                          className="flex items-center justify-between bg-white px-3 py-2 rounded-lg border border-slate-200 text-xs"
                        >
                          <span className="font-bold text-emerald-700">
                            {fmtLen(c.cutLengthMm)} ({c.label})
                          </span>
                          <div className="flex items-center gap-2">
                            <span className="text-slate-400">Move to:</span>
                            <select
                              value={bIdx}
                              onChange={(e) => moveCutInDraft(bIdx, c.cutId, Number(e.target.value))}
                              className="px-2 py-1 rounded border border-slate-300 bg-slate-50 font-medium"
                            >
                              {draftEditBars.map((tb, tIdx) => (
                                <option key={tIdx} value={tIdx}>
                                  Channel {tIdx + 1} ({fmtLen(tb.stockLengthMm)} - {tb.batchNo || tb.stockCode})
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ))}

              <button
                type="button"
                onClick={addUnusedChannelToDraft}
                className="w-full py-2.5 rounded-xl border-2 border-dashed border-slate-300 hover:border-indigo-400 text-slate-600 hover:text-indigo-700 text-xs font-semibold"
              >
                + Open Unused Available Stock Channel
              </button>

              {editPlanError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-semibold">
                  {editPlanError}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowEditPlanModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleApplyEditedPlan}
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
              >
                Validate &amp; Recalculate Plan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════ CONFIRM CUTTING MODAL ═══════════════════════ */}
      {showConfirmModal && activePlan && summary && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Confirm Cutting &amp; Update ERP Stock</h3>
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 text-sm text-slate-700 space-y-3">
              {isManualMode || !selectedProductId ? (
                <p>
                  You are in <strong>Manual Calculation Mode</strong>. Confirming will record this job in Cutting History without modifying ERP stock.
                </p>
              ) : (
                <>
                  <p>
                    Confirming cutting for <strong>{selectedProduct?.name}</strong> will run an atomic database transaction:
                  </p>
                  <ul className="list-disc pl-5 space-y-1 text-xs">
                    <li>
                      Deduct <strong>{summary.totalStockPiecesUsed}</strong> original channel(s) (
                      {fmtLen(summary.totalStockConsumedMm)}) from selected ERP Batches.
                    </li>
                    <li>
                      Create <strong>{summary.reusablePiecesCount ?? 0}</strong> new Reusable Stock Piece ID(s) &amp;
                      Batches ({fmtLen(summary.totalReusableRemnantMm)}) and return to ERP stock.
                    </li>
                    <li>
                      Record <strong>{summary.nonUsablePiecesCount ?? 0}</strong> Non-Usable Waste piece(s) (
                      {fmtLen(summary.totalScrapMm)}) in Waste Register.
                    </li>
                  </ul>
                </>
              )}
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={executeConfirmCutting}
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <CheckSquare className="w-3.5 h-3.5" /> Confirm &amp; Commit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════ PRESETS & SETTINGS MODAL ═══════════════════════ */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Save Default Settings &amp; Quick Presets</h3>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Quick Manual Stock Presets (e.g. 5&apos;, 8&apos;, 10&apos; or 12 ft, 15 ft, 16 ft)
                </label>
                <input
                  type="text"
                  value={presetsTextDraft}
                  onChange={(e) => setPresetsTextDraft(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <p className="text-slate-500">
                Current Unit ({displayUnit}), Precision ({precision}), Blade Kerf ({kerfMm} mm), and Min Reusable Threshold ({minReusableVal} {minReusableUnit}) will also be saved as defaults.
              </p>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="px-4 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingSettings}
                onClick={handleSaveSettings}
                className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold"
              >
                {savingSettings ? 'Saving...' : 'Save Defaults'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
