'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Topbar from '../../../../components/layout/Topbar';
import { cuttingOptimizerApi } from '../../../../lib/erp-api';
import {
  CUTTING_UNIT_OPTIONS,
  CuttingUnit,
  DEFAULT_KERF_MM,
  DEFAULT_REUSABLE_THRESHOLD_MM,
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
  AlertTriangle,
  BarChart3,
  Boxes,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Loader2,
  Pencil,
  Plus,
  Printer,
  Recycle,
  RefreshCw,
  Ruler,
  Save,
  Scissors,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';

type MainTab = 'planner' | 'stock' | 'reports';
type ReportView = 'jobs' | 'order-wise' | 'stock-wise';

interface StockRowUI {
  id: string;
  sourceType: 'Remnant' | 'NewStock';
  cuttingStockId?: string;
  productId?: string;
  productName: string;
  batchId?: string;
  batchNo?: string;
  cutPieceId?: string;
  stockCode: string;
  rawInput: string;
  unit?: CuttingUnit;
  quantity: number;
  unitCost: number;
}

interface CutRowUI {
  id: string;
  label: string;
  rawInput: string;
  unit?: CuttingUnit;
  quantity: number;
}

// Sober architectural steel & slate palette for cut segments
const SOBER_CUT_COLORS = [
  '#1e293b', // slate-800
  '#334155', // slate-700
  '#1e40af', // blue-800
  '#3b82f6', // blue-500
  '#0f766e', // teal-700
  '#475569', // slate-600
  '#0369a1', // sky-700
  '#4b5563', // gray-600
];

export default function CuttingOptimizerPage() {
  const [activeTab, setActiveTab] = useState<MainTab>('planner');
  const [reportView, setReportView] = useState<ReportView>('jobs');
  const [loadingResources, setLoadingResources] = useState(true);

  // Master data & dedicated 1D CuttingStock records (zero Fabric Wastage pollution)
  const [products, setProducts] = useState<any[]>([]);
  const [batches, setBatches] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [cuttingStockList, setCuttingStockList] = useState<any[]>([]);
  const [stockSummary, setStockSummary] = useState<any>(null);
  const hasSeededPlannerRef = React.useRef(false);
  const [savingPlannerStock, setSavingPlannerStock] = useState(false);

  // Unit & Category Settings
  const [settings, setSettings] = useState<{
    defaultUnit: CuttingUnit;
    defaultPrecision: number;
    defaultKerfMm: number;
    reusableThresholdMm: number;
    quickStockPresets: string[];
    categoryDefaults: Array<{
      category: string;
      defaultUnit: CuttingUnit;
      precision: number;
      defaultKerfMm: number;
      reusableThresholdMm: number;
    }>;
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
  const [settingsDraft, setSettingsDraft] = useState(settings);
  const [presetsTextDraft, setPresetsTextDraft] = useState('12 ft, 15 ft, 16 ft');

  // Planner State
  const [jobDate, setJobDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [materialName, setMaterialName] = useState<string>('M-Track Curtain Channel');
  const [materialCategory, setMaterialCategory] = useState<string>('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [customerName, setCustomerName] = useState<string>('');
  const [referenceNo, setReferenceNo] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  const [displayUnit, setDisplayUnit] = useState<CuttingUnit>('ft');
  const [precision, setPrecision] = useState<number>(2);
  const [kerfMm, setKerfMm] = useState<number>(DEFAULT_KERF_MM);
  const [reusableThresholdInput, setReusableThresholdInput] = useState<string>('3 ft');
  const [prioritizeRemnants, setPrioritizeRemnants] = useState<boolean>(true);
  const [autoIncludeRemnants, setAutoIncludeRemnants] = useState<boolean>(true);

  const [stockRows, setStockRows] = useState<StockRowUI[]>([]);

  const [cutRows, setCutRows] = useState<CutRowUI[]>([]);

  const [optimizing, setOptimizing] = useState(false);
  const [savingJob, setSavingJob] = useState(false);
  const [planResult, setPlanResult] = useState<any>(null);
  const [isManuallyAdjusted, setIsManuallyAdjusted] = useState(false);
  const [lastSavedJob, setLastSavedJob] = useState<any>(null);

  // Cutting Stock Register Filters & Add/Edit Modal
  const [stockFilterType, setStockFilterType] = useState<'all' | 'FullStock' | 'Remnant'>('all');
  const [stockFilterStatus, setStockFilterStatus] = useState<'all' | 'Available' | 'Consumed'>('Available');
  const [stockSearch, setStockSearch] = useState('');
  const [showStockModal, setShowStockModal] = useState(false);
  const [editingStockDoc, setEditingStockDoc] = useState<any>(null);
  const [savingStockDoc, setSavingStockDoc] = useState(false);
  const [stockForm, setStockForm] = useState({
    stockType: 'FullStock' as 'FullStock' | 'Remnant',
    productId: '',
    materialName: '',
    batchId: '',
    batchNo: '',
    rawLength: '12 ft',
    displayUnit: 'ft' as CuttingUnit,
    quantity: 1,
    unitCost: 0,
    storageLocation: 'Cutting Rack',
    notes: '',
  });

  // Jobs & Reports State
  const [loadingJobs, setLoadingJobs] = useState(false);
  const [jobsList, setJobsList] = useState<any[]>([]);
  const [reportData, setReportData] = useState<any>(null);
  const [filterFrom, setFilterFrom] = useState('');
  const [filterTo, setFilterTo] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterSearch, setFilterSearch] = useState('');
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  const reusableThresholdMm = useMemo(() => {
    const parsed = parseMeasurementToMm(reusableThresholdInput, displayUnit);
    return parsed.valid ? parsed.mm : DEFAULT_REUSABLE_THRESHOLD_MM;
  }, [reusableThresholdInput, displayUnit]);

  const fmtLen = useCallback(
    (mm: number) => formatMmInUnit(mm, displayUnit, precision),
    [displayUnit, precision]
  );

  const fmtWithFtHint = useCallback(
    (mm: number) => {
      const primary = formatMmInUnit(mm, displayUnit, precision);
      if (displayUnit === 'ft') return primary;
      const ftStr = formatMmAsFeetInches(mm);
      return mm >= 304.8 ? `${primary} (${ftStr})` : primary;
    },
    [displayUnit, precision]
  );

  const mapServerStockToPlannerRows = useCallback(
    (items: any[], unitToUse: CuttingUnit, precToUse: number): StockRowUI[] => {
      const active = (items || []).filter(
        (x) => x.status !== 'Consumed' && Number(x.quantity || 0) > 0 && Number(x.remainingLengthMm || x.lengthMm || 0) > 0
      );
      return active.map((item) => {
        const lenMm = Number(item.remainingLengthMm || item.lengthMm || 0);
        const u = normalizeCuttingUnit(item.displayUnit || unitToUse);
        return {
          id: `CS-${item._id}`,
          sourceType: item.stockType === 'Remnant' ? 'Remnant' : 'NewStock',
          cuttingStockId: String(item._id),
          cutPieceId: item.stockType === 'Remnant' ? String(item._id) : undefined,
          productId: item.productId ? String(item.productId) : undefined,
          productName: item.materialName,
          batchId: item.batchId ? String(item.batchId) : undefined,
          batchNo: item.batchNo,
          stockCode: item.stockCode,
          rawInput: item.rawLengthInput || formatMmInUnit(lenMm, u, precToUse),
          unit: u,
          quantity: Math.max(1, Number(item.quantity || 1)),
          unitCost: Number(item.unitCost || 0),
        };
      });
    },
    []
  );

  const loadAllStock = useCallback(async () => {
    try {
      const res = await cuttingOptimizerApi.listStock({
        stockType: stockFilterType !== 'all' ? stockFilterType : undefined,
        status: stockFilterStatus !== 'all' ? stockFilterStatus : undefined,
        search: stockSearch.trim() || undefined,
      });
      const items = res?.data?.items || [];
      setCuttingStockList(items);
      setStockSummary(res?.data?.summary || null);
      return items;
    } catch {
      return [];
    }
  }, [stockFilterType, stockFilterStatus, stockSearch]);

  const syncPlannerStockFromSaved = useCallback(
    async (silent = false) => {
      try {
        const res = await cuttingOptimizerApi.listStock({ status: 'Available' });
        const rows = mapServerStockToPlannerRows(res?.data?.items || [], displayUnit, precision);
        if (rows.length > 0) {
          setStockRows(rows);
          setIsManuallyAdjusted(false);
          if (!silent) toast.success(`Loaded ${rows.length} saved stock item(s)`);
        } else if (!silent) {
          toast('No saved available cutting stock found yet');
        }
      } catch {
        // ignore
      }
    },
    [mapServerStockToPlannerRows, displayUnit, precision]
  );

  const handleSavePlannerStockPool = async () => {
    const unsaved = stockRows.filter((r) => r.sourceType === 'NewStock' && !r.cuttingStockId);
    const updatable = stockRows.filter((r) => r.sourceType === 'NewStock' && r.cuttingStockId);
    if (unsaved.length === 0 && updatable.length === 0) {
      toast('Add at least one stock length row to save');
      return;
    }

    setSavingPlannerStock(true);
    try {
      let savedCount = 0;
      const nextRows = [...stockRows];
      for (let i = 0; i < nextRows.length; i++) {
        const row = nextRows[i];
        if (row.sourceType !== 'NewStock') continue;
        const effU = row.unit || displayUnit;
        const parsed = parseMeasurementToMm(row.rawInput, effU);
        if (!parsed.valid || row.quantity <= 0) continue;

        if (!row.cuttingStockId) {
          const res = await cuttingOptimizerApi.createStock({
            stockType: 'FullStock',
            productId: row.productId || selectedProductId || undefined,
            materialName: row.productName || materialName || 'Cutting Material',
            batchId: row.batchId || undefined,
            batchNo: row.batchNo || undefined,
            rawLength: parsed.normalizedText || row.rawInput,
            lengthMm: parsed.mm,
            displayUnit: effU,
            quantity: Math.max(1, Math.floor(row.quantity)),
            unitCost: Number(row.unitCost || 0),
          });
          const doc = res?.data;
          if (doc?._id) {
            nextRows[i] = {
              ...row,
              cuttingStockId: String(doc._id),
              stockCode: doc.stockCode,
            };
            savedCount++;
          }
        } else {
          await cuttingOptimizerApi.updateStock(row.cuttingStockId, {
            rawLength: parsed.normalizedText || row.rawInput,
            lengthMm: parsed.mm,
            displayUnit: effU,
            quantity: Math.max(1, Math.floor(row.quantity)),
          });
          savedCount++;
        }
      }
      setStockRows(nextRows);
      await loadAllStock();
      toast.success(savedCount > 0 ? `Saved ${savedCount} stock item(s) for future cuts` : 'Stock is up to date');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to save stock pool');
    } finally {
      setSavingPlannerStock(false);
    }
  };

  const loadResources = useCallback(async () => {
    setLoadingResources(true);
    try {
      const res = await cuttingOptimizerApi.getResources();
      const d = res?.data || {};
      setProducts(d.products || []);
      setBatches(d.batches || []);
      setCustomers(d.customers || []);
      if (d.settings) {
        setSettings(d.settings);
        setSettingsDraft(d.settings);
        const defU = normalizeCuttingUnit(d.settings.defaultUnit || 'ft');
        setDisplayUnit(defU);
        setPrecision(d.settings.defaultPrecision ?? 2);
        setKerfMm(d.settings.defaultKerfMm ?? DEFAULT_KERF_MM);
        const thMm = d.settings.reusableThresholdMm ?? DEFAULT_REUSABLE_THRESHOLD_MM;
        setReusableThresholdInput(formatMmInUnit(thMm, defU, d.settings.defaultPrecision ?? 2));
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to load ERP cutting resources');
    } finally {
      setLoadingResources(false);
    }
  }, []);

  const loadJobsAndReports = useCallback(async () => {
    setLoadingJobs(true);
    try {
      const res = await cuttingOptimizerApi.listJobsAndReport({
        startDate: filterFrom || undefined,
        endDate: filterTo || undefined,
        status: filterStatus !== 'all' ? filterStatus : undefined,
        search: filterSearch.trim() || undefined,
      });
      setJobsList(res?.data?.jobs || []);
      setReportData(res?.data?.report || null);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to load cutting jobs report');
    } finally {
      setLoadingJobs(false);
    }
  }, [filterFrom, filterTo, filterStatus, filterSearch]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const t = new URLSearchParams(window.location.search).get('tab');
      if (t === 'stock') setActiveTab('stock');
      else if (t === 'reports' || t === 'jobs') {
        setActiveTab('reports');
        setReportView(t === 'reports' ? 'order-wise' : 'jobs');
      }
    }
    loadResources().then(() => {
      cuttingOptimizerApi
        .listStock({ status: 'Available' })
        .then((res) => {
          const items = res?.data?.items || [];
          if (!hasSeededPlannerRef.current && items.length > 0) {
            hasSeededPlannerRef.current = true;
            const rows = mapServerStockToPlannerRows(items, 'ft', 2);
            if (rows.length > 0) setStockRows(rows);
          }
        })
        .catch(() => {});
    });
    loadAllStock();
    loadJobsAndReports();
  }, [loadResources, loadAllStock, loadJobsAndReports, mapServerStockToPlannerRows]);

  useEffect(() => {
    loadAllStock();
  }, [loadAllStock]);

  const productBatches = useMemo(() => {
    if (!selectedProductId) return [];
    return batches.filter((b) => String(b.productId) === String(selectedProductId));
  }, [batches, selectedProductId]);

  // Dedicated 1D Cutting Remnants & Saved Stocks only (strictly no Fabric Wastage records)
  const availableCuttingRemnants = useMemo(() => {
    const active = cuttingStockList.filter(
      (s) => s.stockType === 'Remnant' && s.status !== 'Consumed' && Number(s.quantity || 0) > 0
    );
    if (!selectedProductId) return active;
    const matched = active.filter((s) => String(s.productId || '') === String(selectedProductId));
    return matched.length > 0 ? matched : active;
  }, [cuttingStockList, selectedProductId]);

  const availableSavedFullStock = useMemo(() => {
    const active = cuttingStockList.filter(
      (s) => s.stockType === 'FullStock' && s.status !== 'Consumed' && Number(s.quantity || 0) > 0
    );
    if (!selectedProductId) return active;
    const matched = active.filter((s) => String(s.productId || '') === String(selectedProductId));
    return matched.length > 0 ? matched : active;
  }, [cuttingStockList, selectedProductId]);

  const handleSelectProduct = (prodId: string) => {
    setSelectedProductId(prodId);
    const prod = products.find((p) => String(p._id) === prodId);
    if (!prod) return;

    setMaterialName(prod.name || 'Material');
    setMaterialCategory(prod.category || '');

    const catRule = settings.categoryDefaults?.find(
      (c) => c.category.toLowerCase() === String(prod.category || '').toLowerCase()
    );
    if (catRule) {
      const u = normalizeCuttingUnit(catRule.defaultUnit);
      setDisplayUnit(u);
      setPrecision(catRule.precision);
      setKerfMm(catRule.defaultKerfMm);
      setReusableThresholdInput(formatMmInUnit(catRule.reusableThresholdMm, u, catRule.precision));
    }

    const prodBatches = batches.filter((b) => String(b.productId) === prodId);
    const firstBatch = prodBatches[0];
    const guessedLen = prod.sizeDimension || (prod.rollLength ? `${prod.rollLength} ${prod.unit || 'm'}` : '12 ft');
    const parsedGuess = parseMeasurementToMm(guessedLen, displayUnit);
    const rawStr = parsedGuess.valid ? guessedLen : '12 ft';

    setStockRows([
      {
        id: `STK-${Date.now()}`,
        sourceType: 'NewStock',
        productId: prod._id,
        productName: prod.name,
        batchId: firstBatch?._id,
        batchNo: firstBatch?.batchNo,
        stockCode: firstBatch?.batchNo || prod.sku || prod.name,
        rawInput: rawStr,
        quantity: firstBatch ? Math.max(1, Math.floor(firstBatch.currentStock)) : 10,
        unitCost: Number(firstBatch?.purchaseRate ?? prod.purchasePrice ?? 0),
      },
    ]);
    setIsManuallyAdjusted(false);
    setLastSavedJob(null);
  };

  const handleUseManagedStockInPlanner = (item: any) => {
    const idStr = String(item._id);
    if (stockRows.some((s) => s.cuttingStockId === idStr)) {
      toast('Already added to planner stock list');
      setActiveTab('planner');
      return;
    }
    const lenText = formatMmInUnit(item.remainingLengthMm || item.lengthMm || 0, displayUnit, precision);
    setStockRows((prev) => [
      {
        id: `CS-${idStr}`,
        sourceType: item.stockType === 'Remnant' ? 'Remnant' : 'NewStock',
        cuttingStockId: idStr,
        cutPieceId: item.stockType === 'Remnant' ? idStr : undefined,
        productId: item.productId ? String(item.productId) : undefined,
        productName: item.materialName,
        batchId: item.batchId ? String(item.batchId) : undefined,
        batchNo: item.batchNo,
        stockCode: item.stockCode,
        rawInput: lenText,
        quantity: Math.max(1, Number(item.quantity || 1)),
        unitCost: Number(item.unitCost || 0),
      },
      ...prev,
    ]);
    if (!selectedProductId && item.materialName) {
      setMaterialName(item.materialName);
    }
    setIsManuallyAdjusted(false);
    setActiveTab('planner');
    toast.success(`Added ${item.stockCode} to planner`);
  };

  const addStockRow = (presetRaw?: string) => {
    const prod = products.find((p) => String(p._id) === selectedProductId);
    const firstBatch = productBatches[0];
    const defaultPreset = (settings.quickStockPresets && settings.quickStockPresets[0]) || '12 ft';
    const rawVal = presetRaw || defaultPreset;
    setStockRows((prev) => [
      ...prev,
      {
        id: `STK-${Date.now()}-${prev.length + 1}`,
        sourceType: 'NewStock',
        productId: prod?._id,
        productName: prod?.name || materialName || 'Stock Piece',
        batchId: firstBatch?._id,
        batchNo: firstBatch?.batchNo,
        stockCode: firstBatch?.batchNo || prod?.sku || `${rawVal} Stock`,
        rawInput: rawVal,
        quantity: 1,
        unitCost: Number(firstBatch?.purchaseRate ?? prod?.purchasePrice ?? 0),
      },
    ]);
    setIsManuallyAdjusted(false);
  };

  const addCutRow = () => {
    setCutRows((prev) => [
      ...prev,
      {
        id: `REQ-${Date.now()}-${prev.length + 1}`,
        label: `Cut ${prev.length + 1}`,
        rawInput: displayUnit === 'mm' ? '1200 mm' : displayUnit === 'm' ? '1.5 m' : '4 ft',
        quantity: 1,
      },
    ]);
    setIsManuallyAdjusted(false);
  };

  const buildPayloadStocksAndReqs = useCallback(() => {
    const parsedStocks = stockRows
      .map((row) => {
        const effUnit = row.unit || displayUnit;
        const parsed = parseMeasurementToMm(row.rawInput, effUnit);
        if (!parsed.valid || row.quantity <= 0) return null;
        return {
          id: row.id,
          sourceType: row.sourceType,
          cuttingStockId: row.cuttingStockId || undefined,
          cutPieceId: row.cutPieceId || row.cuttingStockId || undefined,
          productId: row.productId || selectedProductId || undefined,
          productName: row.productName || materialName,
          batchId: row.batchId || undefined,
          batchNo: row.batchNo || undefined,
          stockCode: row.stockCode || row.batchNo || parsed.normalizedText || row.rawInput,
          lengthMm: parsed.mm,
          rawInput: parsed.normalizedText || row.rawInput,
          quantity: Math.max(1, Math.floor(Number(row.quantity) || 1)),
          unitCost: Number(row.unitCost || 0),
        };
      })
      .filter(Boolean);

    const parsedReqs = cutRows
      .map((row, idx) => {
        const effUnit = row.unit || displayUnit;
        const parsed = parseMeasurementToMm(row.rawInput, effUnit);
        if (!parsed.valid || row.quantity <= 0) return null;
        return {
          id: row.id || `REQ-${idx + 1}`,
          label: row.label?.trim() || `Cut #${idx + 1}`,
          rawInput: parsed.normalizedText || row.rawInput,
          lengthMm: parsed.mm,
          quantity: Math.max(1, Math.floor(Number(row.quantity) || 1)),
        };
      })
      .filter(Boolean);

    return { parsedStocks, parsedReqs };
  }, [stockRows, cutRows, displayUnit, selectedProductId, materialName]);

  const runPreview = useCallback(
    async (silent = false) => {
      const { parsedStocks, parsedReqs } = buildPayloadStocksAndReqs();
      if (parsedReqs.length === 0 || (parsedStocks.length === 0 && !autoIncludeRemnants)) {
        if (!silent) toast.error('Enter valid stock lengths and cut requirements first');
        return;
      }
      setOptimizing(true);
      try {
        const res = await cuttingOptimizerApi.preview({
          productId: selectedProductId || undefined,
          displayUnit,
          kerfMm,
          reusableThresholdMm,
          prioritizeRemnants,
          autoIncludeRemnants: Boolean(selectedProductId && autoIncludeRemnants),
          stocks: parsedStocks,
          requirements: parsedReqs,
        });
        setPlanResult(res?.data || null);
        setIsManuallyAdjusted(false);
        setLastSavedJob(null);
      } catch (err: any) {
        if (!silent) toast.error(err?.response?.data?.message || 'Optimization failed');
      } finally {
        setOptimizing(false);
      }
    },
    [
      buildPayloadStocksAndReqs,
      autoIncludeRemnants,
      selectedProductId,
      displayUnit,
      kerfMm,
      reusableThresholdMm,
      prioritizeRemnants,
    ]
  );

  useEffect(() => {
    const { parsedStocks, parsedReqs } = buildPayloadStocksAndReqs();
    if (parsedStocks.length === 0 || parsedReqs.length === 0) {
      setPlanResult(null);
      setIsManuallyAdjusted(false);
      return;
    }
    if (isManuallyAdjusted) return;
    const timer = setTimeout(() => {
      runPreview(true);
    }, 350);
    return () => clearTimeout(timer);
  }, [
    stockRows,
    cutRows,
    displayUnit,
    kerfMm,
    reusableThresholdMm,
    prioritizeRemnants,
    autoIncludeRemnants,
    selectedProductId,
    isManuallyAdjusted,
    buildPayloadStocksAndReqs,
    runPreview,
  ]);

  const handleMoveCutPiece = async (fromPieceIdx: number, cutId: string, toPieceIdx: number) => {
    if (!planResult?.stockPlan || fromPieceIdx === toPieceIdx) return;

    const cloned: any[] = JSON.parse(JSON.stringify(planResult.stockPlan));
    const srcBin = cloned.find((b) => b.pieceIndex === fromPieceIdx);
    const dstBin = cloned.find((b) => b.pieceIndex === toPieceIdx);
    if (!srcBin || !dstBin) return;

    const cutIdx = srcBin.assignedCuts.findIndex((c: any) => c.cutId === cutId);
    if (cutIdx < 0) return;
    const [movedCut] = srcBin.assignedCuts.splice(cutIdx, 1);
    dstBin.assignedCuts.push(movedCut);

    try {
      const { parsedReqs } = buildPayloadStocksAndReqs();
      const res = await cuttingOptimizerApi.recalculate({
        stockPlan: cloned,
        kerfMm,
        reusableThresholdMm,
        requirements: parsedReqs,
        displayUnit,
      });
      if (res?.success && res?.data?.valid) {
        setPlanResult((prev: any) => ({
          ...prev,
          stockPlan: res.data.stockPlan,
          summary: res.data.summary,
        }));
        setIsManuallyAdjusted(true);
        setLastSavedJob(null);
        toast.success(`Moved cut to Stock Piece #${toPieceIdx}`);
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Move exceeds stock piece length after kerf');
    }
  };

  const handleSaveOrConfirmJob = async (confirmImmediately: boolean) => {
    const { parsedStocks, parsedReqs } = buildPayloadStocksAndReqs();
    if (parsedReqs.length === 0 || !planResult?.stockPlan?.length) {
      toast.error('Generate a cutting plan before saving');
      return;
    }
    if (confirmImmediately && (planResult.unfulfilledCuts?.length || 0) > 0) {
      toast.error('Resolve unfulfilled cuts before confirming stock deduction');
      return;
    }

    setSavingJob(true);
    try {
      const res = await cuttingOptimizerApi.createJob({
        jobDate,
        customerId: selectedCustomerId || undefined,
        customerName: customerName || undefined,
        referenceNo: referenceNo || undefined,
        productId: selectedProductId || undefined,
        materialName: materialName || 'Rod / Track Material',
        materialCategory: materialCategory || undefined,
        displayUnit,
        precision,
        kerfMm,
        reusableThresholdMm,
        prioritizeRemnants,
        autoIncludeRemnants: Boolean(selectedProductId && autoIncludeRemnants),
        isManuallyAdjusted,
        stocks: parsedStocks,
        requirements: parsedReqs,
        stockPlan: isManuallyAdjusted ? planResult.stockPlan : undefined,
        confirmImmediately,
        notes,
      });
      const job = res?.data;
      setLastSavedJob(job);
      toast.success(
        confirmImmediately
          ? `Job ${job.jobNumber} confirmed — stock quantities & new remnants updated for next cut`
          : `Job ${job.jobNumber} saved as Draft`
      );
      await Promise.all([loadAllStock(), loadResources(), loadJobsAndReports()]);
      if (confirmImmediately) {
        await syncPlannerStockFromSaved(true);
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to save cutting job');
    } finally {
      setSavingJob(false);
    }
  };

  const handleConfirmExistingDraft = async (jobId: string) => {
    setActionBusyId(jobId);
    try {
      const res = await cuttingOptimizerApi.confirmJob(jobId);
      toast.success(`Job ${res?.data?.jobNumber} confirmed & stock updated`);
      await Promise.all([loadAllStock(), loadResources(), loadJobsAndReports()]);
      await syncPlannerStockFromSaved(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Confirmation failed');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleCancelJob = async (jobId: string) => {
    setActionBusyId(jobId);
    try {
      const res = await cuttingOptimizerApi.cancelJob(jobId);
      toast.success(`Job ${res?.data?.jobNumber} cancelled and stock restored`);
      await Promise.all([loadAllStock(), loadResources(), loadJobsAndReports()]);
      await syncPlannerStockFromSaved(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Cannot cancel job');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleLoadJobInPlanner = (job: any) => {
    const unit = normalizeCuttingUnit(job.displayUnit || 'ft');
    const prec = Number(job.precision ?? 2);
    setSelectedProductId(job.productId ? String(job.productId) : '');
    setMaterialName(job.materialName || '');
    setMaterialCategory(job.materialCategory || '');
    setSelectedCustomerId(job.customerId ? String(job.customerId) : '');
    setCustomerName(job.customerName || '');
    setReferenceNo(job.referenceNo || '');
    setDisplayUnit(unit);
    setPrecision(prec);
    setKerfMm(Number(job.kerfMm ?? DEFAULT_KERF_MM));
    setReusableThresholdInput(formatMmInUnit(job.reusableThresholdMm ?? DEFAULT_REUSABLE_THRESHOLD_MM, unit, prec));
    setPrioritizeRemnants(Boolean(job.prioritizeRemnants));
    if (Array.isArray(job.stocks) && job.stocks.length > 0) {
      setStockRows(
        job.stocks.map((s: any, idx: number) => ({
          id: s.id || `STK-${idx + 1}`,
          sourceType: s.sourceType === 'Remnant' ? 'Remnant' : 'NewStock',
          cuttingStockId: s.cuttingStockId ? String(s.cuttingStockId) : undefined,
          cutPieceId: s.cutPieceId ? String(s.cutPieceId) : undefined,
          productId: s.productId ? String(s.productId) : undefined,
          productName: s.productName || job.materialName,
          batchId: s.batchId ? String(s.batchId) : undefined,
          batchNo: s.batchNo,
          stockCode: s.stockCode || s.batchNo || `Stock #${idx + 1}`,
          rawInput: s.rawInput || formatMmInUnit(s.lengthMm, unit, prec),
          quantity: Number(s.quantity || 1),
          unitCost: Number(s.unitCost || 0),
        }))
      );
    }
    if (Array.isArray(job.requirements) && job.requirements.length > 0) {
      setCutRows(
        job.requirements.map((r: any, idx: number) => ({
          id: r.id || `REQ-${idx + 1}`,
          label: r.label || `Cut #${idx + 1}`,
          rawInput: r.rawInput || formatMmInUnit(r.lengthMm, unit, prec),
          quantity: Number(r.quantity || 1),
        }))
      );
    }
    setPlanResult({
      stockPlan: job.stockPlan || [],
      unfulfilledCuts: job.unfulfilledCuts || [],
      summary: job.summary,
      isComplete: job.isComplete,
    });
    setIsManuallyAdjusted(Boolean(job.isManuallyAdjusted));
    setLastSavedJob(job);
    setActiveTab('planner');
    toast.success(`Loaded ${job.jobNumber}`);
  };

  // Cutting Stock Register CRUD handlers
  const openAddStockModal = (type: 'FullStock' | 'Remnant' = 'FullStock') => {
    setEditingStockDoc(null);
    setStockForm({
      stockType: type,
      productId: '',
      materialName: '',
      batchId: '',
      batchNo: '',
      rawLength: type === 'Remnant' ? '4 ft' : '12 ft',
      displayUnit,
      quantity: type === 'Remnant' ? 1 : 10,
      unitCost: 0,
      storageLocation: type === 'Remnant' ? 'Cutting Remnant Rack' : 'Cutting Rack',
      notes: '',
    });
    setShowStockModal(true);
  };

  const openEditStockModal = (doc: any) => {
    const u = normalizeCuttingUnit(doc.displayUnit || displayUnit);
    setEditingStockDoc(doc);
    setStockForm({
      stockType: doc.stockType === 'Remnant' ? 'Remnant' : 'FullStock',
      productId: doc.productId ? String(doc.productId) : '',
      materialName: doc.materialName || '',
      batchId: doc.batchId ? String(doc.batchId) : '',
      batchNo: doc.batchNo || '',
      rawLength: doc.rawLengthInput || formatMmInUnit(doc.lengthMm, u, precision),
      displayUnit: u,
      quantity: Number(doc.quantity ?? 1),
      unitCost: Number(doc.unitCost ?? 0),
      storageLocation: doc.storageLocation || 'Cutting Rack',
      notes: doc.notes || '',
    });
    setShowStockModal(true);
  };

  const handleSaveStockDoc = async () => {
    if (!stockForm.materialName.trim()) {
      toast.error('Material name is required');
      return;
    }
    const parsed = parseMeasurementToMm(stockForm.rawLength, stockForm.displayUnit);
    if (!parsed.valid) {
      toast.error('Enter a valid positive length (e.g. 12 ft, 4 ft 6 in, 1500 mm)');
      return;
    }

    setSavingStockDoc(true);
    try {
      if (editingStockDoc) {
        await cuttingOptimizerApi.updateStock(editingStockDoc._id, stockForm);
        toast.success('Cutting stock updated');
      } else {
        await cuttingOptimizerApi.createStock(stockForm);
        toast.success('Cutting stock added');
      }
      setShowStockModal(false);
      await loadAllStock();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to save cutting stock');
    } finally {
      setSavingStockDoc(false);
    }
  };

  const handleDeleteStockDoc = async (id: string, code: string) => {
    if (!window.confirm(`Delete cutting stock record ${code}?`)) return;
    try {
      await cuttingOptimizerApi.deleteStock(id);
      toast.success(`Removed ${code}`);
      await loadAllStock();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Delete failed');
    }
  };

  const handleToggleStockStatus = async (doc: any) => {
    try {
      const nextStatus = doc.status === 'Consumed' ? 'Available' : 'Consumed';
      await cuttingOptimizerApi.updateStock(doc._id, {
        status: nextStatus,
        quantity: nextStatus === 'Available' && doc.quantity === 0 ? 1 : doc.quantity,
      });
      toast.success(`${doc.stockCode} marked ${nextStatus}`);
      await loadAllStock();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to update status');
    }
  };

  const handleSaveSettings = async () => {
    const parsedPresets = presetsTextDraft
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    const validPresets = parsedPresets.filter((p) => parseMeasurementToMm(p, settingsDraft.defaultUnit).valid);
    if (validPresets.length === 0) {
      toast.error("Enter at least one valid stock length preset (e.g. 5', 8', 10')");
      return;
    }

    setSavingSettings(true);
    try {
      const res = await cuttingOptimizerApi.updateSettings({
        ...settingsDraft,
        quickStockPresets: validPresets,
      });
      const saved = res?.data;
      setSettings(saved);
      setDisplayUnit(normalizeCuttingUnit(saved.defaultUnit));
      setPrecision(saved.defaultPrecision ?? 2);
      setKerfMm(saved.defaultKerfMm ?? DEFAULT_KERF_MM);
      setReusableThresholdInput(
        formatMmInUnit(saved.reusableThresholdMm, saved.defaultUnit, saved.defaultPrecision ?? 2)
      );
      setShowSettingsModal(false);
      toast.success('Settings & stock presets saved');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to save settings');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleExportReport = (kind: 'excel' | 'pdf') => {
    const isStockWise = reportView === 'stock-wise';
    const rows = isStockWise
      ? reportData?.stockWiseBreakdown || []
      : reportData?.orderWiseBreakdown || [];

    if (rows.length === 0) {
      toast.error('No records available to export');
      return;
    }

    const columns: ExportColumn[] = isStockWise
      ? [
          { label: 'Material', getValue: (r) => r.materialName },
          { label: 'Source', getValue: (r) => r.sourceType },
          { label: 'Stock Length', getValue: (r) => formatMmInUnit(r.stockLengthMm, displayUnit, precision) },
          { label: 'Pieces Used', getValue: (r) => r.piecesUsed },
          { label: `Consumed (${displayUnit})`, getValue: (r) => formatMmInUnit(r.stockConsumedMm, displayUnit, precision) },
          { label: `Cut Length (${displayUnit})`, getValue: (r) => formatMmInUnit(r.cutLengthMm, displayUnit, precision) },
          { label: 'Kerf (mm)', getValue: (r) => `${r.kerfLossMm} mm` },
          { label: 'Remnant', getValue: (r) => formatMmInUnit(r.reusableRemnantMm, displayUnit, precision) },
          { label: 'Scrap', getValue: (r) => formatMmInUnit(r.scrapMm, displayUnit, precision) },
          { label: 'Utilization %', getValue: (r) => `${r.utilizationPct}%` },
        ]
      : [
          { label: 'Job No', getValue: (r) => r.jobNumber },
          { label: 'Date', getValue: (r) => fmtDate(r.jobDate) },
          { label: 'Customer', getValue: (r) => r.customerName },
          { label: 'Material', getValue: (r) => r.materialName },
          { label: 'Pieces', getValue: (r) => r.piecesUsed },
          { label: `Consumed (${displayUnit})`, getValue: (r) => formatMmInUnit(r.stockConsumedMm, displayUnit, precision) },
          { label: `Cut Length (${displayUnit})`, getValue: (r) => formatMmInUnit(r.cutLengthMm, displayUnit, precision) },
          { label: 'Kerf (mm)', getValue: (r) => `${r.kerfLossMm} mm` },
          { label: 'Remnant', getValue: (r) => formatMmInUnit(r.reusableRemnantMm, displayUnit, precision) },
          { label: 'Scrap', getValue: (r) => formatMmInUnit(r.scrapMm, displayUnit, precision) },
          { label: 'Utilization %', getValue: (r) => `${r.utilizationPct}%` },
        ];

    const title = isStockWise
      ? '1D Cutting - Stock-wise Utilization Report'
      : '1D Cutting - Order-wise Utilization Report';

    if (kind === 'excel') {
      exportReportExcel('1D_Cutting_Report', isStockWise ? 'Stock-wise' : 'Order-wise', columns, rows);
    } else {
      exportReportPDF('1D_Cutting_Report', title, `Unit: ${displayUnit.toUpperCase()}`, columns, rows);
    }
  };

  const summary = planResult?.summary;
  const stockModalBatches = useMemo(() => {
    if (!stockForm.productId) return [];
    return batches.filter((b) => String(b.productId) === String(stockForm.productId));
  }, [batches, stockForm.productId]);

  return (
    <div className="min-h-screen bg-slate-50 pb-14">
      <Topbar title="1D Cutting Optimizer" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-5 space-y-4">
        {/* Clean Sober Navigation Strip */}
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'planner', label: 'Cutting Planner', icon: Scissors },
              { id: 'stock', label: `Cutting Stock & Remnants (${cuttingStockList.length})`, icon: Boxes },
              { id: 'reports', label: `Jobs & Reports (${jobsList.length})`, icon: BarChart3 },
            ].map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id as MainTab)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium transition-colors ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500 flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg">
              <Ruler className="w-3.5 h-3.5 text-slate-600" />
              Unit: <strong className="text-slate-800 uppercase">{displayUnit}</strong> ({precision} dec)
            </span>
            <button
              type="button"
              onClick={() => {
                setSettingsDraft(settings);
                setPresetsTextDraft((settings.quickStockPresets || ['12 ft', '15 ft', '16 ft']).join(', '));
                setShowSettingsModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            >
              <Settings2 className="w-3.5 h-3.5" /> Settings
            </button>
          </div>
        </div>

        {/* ═══════════════════════ TAB 1: CUTTING PLANNER ═══════════════════════ */}
        {activeTab === 'planner' && (
          <div className="space-y-4">
            {/* Step 1: Order & Units */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">1. Material, Customer &amp; Measurement Units</h2>
                  <p className="text-xs text-slate-500">
                    Supports ft, in, mm, cm, m and compound values (e.g. 4 ft 6 in, 6&apos; 8&quot;) in the same job.
                  </p>
                </div>
                {lastSavedJob && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium px-2.5 py-1 rounded-md bg-slate-100 text-slate-800 border border-slate-200">
                      {lastSavedJob.jobNumber} • {lastSavedJob.status}
                    </span>
                    <Link
                      href={`/print/cutting-slip/${lastSavedJob._id}`}
                      target="_blank"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
                    >
                      <Printer className="w-3.5 h-3.5" /> Print Cutting Slip
                    </Link>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">ERP Item (Optional)</label>
                  <select
                    value={selectedProductId}
                    onChange={(e) => handleSelectProduct(e.target.value)}
                    disabled={loadingResources}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-800"
                  >
                    <option value="">-- Standalone / Custom Material --</option>
                    {products.map((p) => (
                      <option key={p._id} value={p._id}>
                        {p.name} ({p.currentStock} {p.unit})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Material Name</label>
                  <input
                    type="text"
                    value={materialName}
                    onChange={(e) => setMaterialName(e.target.value)}
                    placeholder="e.g. Aluminium M-Track"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Customer (Optional)</label>
                  <select
                    value={selectedCustomerId}
                    onChange={(e) => {
                      const cid = e.target.value;
                      setSelectedCustomerId(cid);
                      const c = customers.find((x) => String(x._id) === cid);
                      setCustomerName(c ? c.name : '');
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-800"
                  >
                    <option value="">Walk-in / Internal</option>
                    {customers.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.name} {c.phone ? `(${c.phone})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Date &amp; Order Ref</label>
                  <div className="flex gap-2">
                    <input
                      type="date"
                      value={jobDate}
                      onChange={(e) => setJobDate(e.target.value)}
                      className="w-1/2 px-2.5 py-2 text-xs border border-slate-200 rounded-lg text-slate-800"
                    />
                    <input
                      type="text"
                      value={referenceNo}
                      onChange={(e) => setReferenceNo(e.target.value)}
                      placeholder="Order / Ref #"
                      className="w-1/2 px-2.5 py-2 text-xs border border-slate-200 rounded-lg text-slate-800"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Display Unit</label>
                  <select
                    value={displayUnit}
                    onChange={(e) => setDisplayUnit(e.target.value as CuttingUnit)}
                    className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-800"
                  >
                    {CUTTING_UNIT_OPTIONS.map((u) => (
                      <option key={u.value} value={u.value}>
                        {u.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Precision</label>
                  <select
                    value={precision}
                    onChange={(e) => setPrecision(Number(e.target.value))}
                    className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-800"
                  >
                    {[0, 1, 2, 3, 4].map((p) => (
                      <option key={p} value={p}>
                        {p} decimals
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Saw Kerf (mm)</label>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={kerfMm}
                    onChange={(e) => setKerfMm(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-lg text-slate-800"
                  />
                </div>

                <div className="col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Reusable Remnant Threshold <span className="text-slate-400">({reusableThresholdMm} mm)</span>
                  </label>
                  <input
                    type="text"
                    value={reusableThresholdInput}
                    onChange={(e) => setReusableThresholdInput(e.target.value)}
                    placeholder="e.g. 3 ft"
                    className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-lg text-slate-800"
                  />
                </div>

                <div className="flex items-end">
                  <label className="w-full flex items-center gap-2 cursor-pointer border border-slate-200 bg-slate-50 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={prioritizeRemnants}
                      onChange={(e) => setPrioritizeRemnants(e.target.checked)}
                    />
                    <span>Use Remnants 1st</span>
                  </label>
                </div>
              </div>
            </div>

            {/* Step 2: Stock & Required Cuts */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Available Stock */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">2A. Available Stock &amp; Remnants</h3>
                    <p className="text-xs text-slate-500">Pick saved cutting stock or enter bar lengths</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(settings.quickStockPresets && settings.quickStockPresets.length > 0
                      ? settings.quickStockPresets
                      : ['12 ft', '15 ft', '16 ft']
                    ).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => addStockRow(preset)}
                        className="px-2 py-1 text-xs font-medium border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 rounded-md"
                      >
                        + {preset}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => addStockRow()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800"
                    >
                      <Plus className="w-3.5 h-3.5" /> Row
                    </button>
                    <button
                      type="button"
                      disabled={savingPlannerStock}
                      onClick={handleSavePlannerStockPool}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-slate-300 bg-white text-slate-800 rounded-md hover:bg-slate-100 disabled:opacity-50"
                      title="Save these stock lengths & quantities to your permanent 1D Cutting Stock list"
                    >
                      <Save className="w-3 h-3" /> {savingPlannerStock ? 'Saving...' : 'Save Stock'}
                    </button>
                    <button
                      type="button"
                      onClick={() => syncPlannerStockFromSaved(false)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium border border-slate-200 bg-slate-50 text-slate-700 rounded-md hover:bg-slate-100"
                      title="Reload live remaining stock & reusable remnants from database"
                    >
                      <RefreshCw className="w-3 h-3" /> Reload
                    </button>
                  </div>
                </div>

                {/* Dedicated 1D Cutting Remnants & Saved Stock Quick-Pick (Zero Fabric Wastage!) */}
                {(availableCuttingRemnants.length > 0 || availableSavedFullStock.length > 0) && (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700">Saved 1D Cutting Stock &amp; Remnants</span>
                      {selectedProductId && (
                        <label className="flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={autoIncludeRemnants}
                            onChange={(e) => setAutoIncludeRemnants(e.target.checked)}
                          />
                          Auto-use matching remnants
                        </label>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                      {[...availableCuttingRemnants, ...availableSavedFullStock].slice(0, 12).map((item) => {
                        const added = stockRows.some((r) => r.cuttingStockId === String(item._id));
                        return (
                          <button
                            key={item._id}
                            type="button"
                            disabled={added}
                            onClick={() => handleUseManagedStockInPlanner(item)}
                            className={`text-[11px] px-2 py-1 rounded border transition ${
                              added
                                ? 'bg-slate-200 border-slate-300 text-slate-600'
                                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            {item.stockCode} • {fmtLen(item.remainingLengthMm || item.lengthMm)} ({item.materialName})
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  {stockRows.map((row, idx) => {
                    const effUnit = row.unit || displayUnit;
                    const parsed = parseMeasurementToMm(row.rawInput, effUnit);
                    const hasExplicitUnit = /[a-zA-Z'"]/.test(row.rawInput);
                    return (
                      <div
                        key={row.id}
                        className="grid grid-cols-12 gap-2 items-center p-2 rounded-lg border border-slate-200 bg-white"
                      >
                        <div className="col-span-5">
                          <div className="flex gap-1">
                            <input
                              type="text"
                              value={row.rawInput}
                              disabled={row.sourceType === 'Remnant'}
                              onChange={(e) =>
                                setStockRows((prev) =>
                                  prev.map((r, i) => (i === idx ? { ...r, rawInput: e.target.value } : r))
                                )
                              }
                              placeholder="e.g. 15 or 15 ft"
                              className={`w-full px-2.5 py-1.5 text-sm border rounded-md ${
                                parsed.valid ? 'border-slate-200' : 'border-rose-400 bg-rose-50'
                              }`}
                            />
                            {!hasExplicitUnit && row.sourceType !== 'Remnant' && (
                              <select
                                aria-label="Stock row unit"
                                value={effUnit}
                                onChange={(e) =>
                                  setStockRows((prev) =>
                                    prev.map((r, i) =>
                                      i === idx ? { ...r, unit: e.target.value as CuttingUnit } : r
                                    )
                                  )
                                }
                                className="px-1.5 py-1 text-xs border border-slate-200 rounded-md bg-slate-50 text-slate-700 font-medium"
                              >
                                {CUTTING_UNIT_OPTIONS.map((u) => (
                                  <option key={u.value} value={u.value}>
                                    {u.shortLabel}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            {parsed.valid
                              ? `${formatMmAsFeetInches(parsed.mm)} • ${parsed.mm} mm`
                              : 'Invalid length'}
                          </div>
                        </div>

                        <div className="col-span-2">
                          <label className="block text-[10px] text-slate-500">Qty</label>
                          <input
                            type="number"
                            min={1}
                            value={row.quantity}
                            disabled={row.sourceType === 'Remnant'}
                            onChange={(e) =>
                              setStockRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, quantity: Math.max(1, parseInt(e.target.value, 10) || 1) } : r
                                )
                              )
                            }
                            className="w-full px-2 py-1 text-sm border border-slate-200 rounded-md"
                          />
                        </div>

                        <div className="col-span-4">
                          {row.sourceType === 'Remnant' ? (
                            <span className="text-xs font-medium text-emerald-700">
                              Remnant: {row.stockCode}
                            </span>
                          ) : productBatches.length > 0 ? (
                            <select
                              value={row.batchId || ''}
                              onChange={(e) => {
                                const bid = e.target.value;
                                const b = productBatches.find((x) => String(x._id) === bid);
                                setStockRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx
                                      ? {
                                          ...r,
                                          batchId: b?._id,
                                          batchNo: b?.batchNo,
                                          stockCode: b?.batchNo || r.rawInput,
                                          unitCost: Number(b?.purchaseRate ?? r.unitCost),
                                        }
                                      : r
                                  )
                                );
                              }}
                              className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-md bg-white"
                            >
                              <option value="">Any / Unbatched</option>
                              {productBatches.map((b) => (
                                <option key={b._id} value={b._id}>
                                  {b.batchNo} ({b.currentStock})
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type="text"
                              value={row.stockCode}
                              onChange={(e) =>
                                setStockRows((prev) =>
                                  prev.map((r, i) => (i === idx ? { ...r, stockCode: e.target.value } : r))
                                )
                              }
                              placeholder="Label / Batch"
                              className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-md"
                            />
                          )}
                        </div>

                        <div className="col-span-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() => setStockRows((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1 text-slate-400 hover:text-rose-600"
                            title="Remove"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Required Cuts */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between space-y-3">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">2B. Required Cut Sizes</h3>
                      <p className="text-xs text-slate-500">Type e.g. 9 ft, 24 in, 2.5 m, 4 ft 6 in</p>
                    </div>
                    <button
                      type="button"
                      onClick={addCutRow}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Cut
                    </button>
                  </div>

                  <div className="space-y-2">
                    {cutRows.map((row, idx) => {
                      const effUnit = row.unit || displayUnit;
                      const parsed = parseMeasurementToMm(row.rawInput, effUnit);
                      const hasExplicitUnit = /[a-zA-Z'"]/.test(row.rawInput);
                      return (
                        <div
                          key={row.id}
                          className="grid grid-cols-12 gap-2 items-center p-2 rounded-lg border border-slate-200 bg-white"
                        >
                          <div className="col-span-5">
                            <div className="flex gap-1">
                              <input
                                type="text"
                                value={row.rawInput}
                                onChange={(e) =>
                                  setCutRows((prev) =>
                                    prev.map((r, i) => (i === idx ? { ...r, rawInput: e.target.value } : r))
                                  )
                                }
                                placeholder="e.g. 12 ft or 4 ft 6 in"
                                className={`w-full px-2.5 py-1.5 text-sm border rounded-md ${
                                  parsed.valid ? 'border-slate-200' : 'border-rose-400 bg-rose-50'
                                }`}
                              />
                              {!hasExplicitUnit && (
                                <select
                                  aria-label="Cut row unit"
                                  value={effUnit}
                                  onChange={(e) =>
                                    setCutRows((prev) =>
                                      prev.map((r, i) =>
                                        i === idx ? { ...r, unit: e.target.value as CuttingUnit } : r
                                      )
                                    )
                                  }
                                  className="px-1.5 py-1 text-xs border border-slate-200 rounded-md bg-slate-50 text-slate-700 font-medium"
                                >
                                  {CUTTING_UNIT_OPTIONS.map((u) => (
                                    <option key={u.value} value={u.value}>
                                      {u.shortLabel}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-500 mt-0.5">
                              {parsed.valid ? `${formatMmAsFeetInches(parsed.mm)} • ${parsed.mm} mm` : 'Invalid size'}
                            </div>
                          </div>

                          <div className="col-span-2">
                            <label className="block text-[10px] text-slate-500">Qty</label>
                            <input
                              type="number"
                              min={1}
                              value={row.quantity}
                              onChange={(e) =>
                                setCutRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, quantity: Math.max(1, parseInt(e.target.value, 10) || 1) } : r
                                  )
                                )
                              }
                              className="w-full px-2 py-1 text-sm border border-slate-200 rounded-md"
                            />
                          </div>

                          <div className="col-span-4">
                            <label className="block text-[10px] text-slate-500">Room / Label</label>
                            <input
                              type="text"
                              value={row.label}
                              onChange={(e) =>
                                setCutRows((prev) =>
                                  prev.map((r, i) => (i === idx ? { ...r, label: e.target.value } : r))
                                )
                              }
                              placeholder={`Cut #${idx + 1}`}
                              className="w-full px-2 py-1 text-xs border border-slate-200 rounded-md"
                            />
                          </div>

                          <div className="col-span-1 flex justify-end">
                            <button
                              type="button"
                              onClick={() => setCutRows((prev) => prev.filter((_, i) => i !== idx))}
                              className="p-1 text-slate-400 hover:text-rose-600"
                              title="Remove"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => runPreview(false)}
                    disabled={optimizing}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-60"
                  >
                    {optimizing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                    {isManuallyAdjusted ? 'Regenerate Plan' : 'Calculate Cutting Plan'}
                  </button>
                  {isManuallyAdjusted && (
                    <span className="text-xs text-slate-600 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded">
                      Manual adjustments applied
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Step 3: Cutting Plan Result */}
            {summary && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                  <div className="bg-white border border-slate-200 rounded-xl p-3.5">
                    <div className="text-xs text-slate-500">Stock Pieces Used</div>
                    <div className="text-lg font-bold text-slate-900 mt-0.5">{summary.totalStockPiecesUsed} pcs</div>
                    <div className="text-[11px] text-slate-500">
                      {summary.totalRemnantsReused} remnant • {summary.totalNewStockPieces} new stock
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-3.5">
                    <div className="text-xs text-slate-500">Required Cut Length</div>
                    <div className="text-lg font-bold text-slate-900 mt-0.5">{fmtLen(summary.totalAssignedCutLengthMm)}</div>
                    <div className="text-[11px] text-slate-500">{summary.totalCutsCompleted} cuts total</div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-3.5">
                    <div className="text-xs text-slate-500">Blade Kerf Loss</div>
                    <div className="text-lg font-bold text-slate-900 mt-0.5">{summary.totalKerfLossMm} mm</div>
                    <div className="text-[11px] text-slate-500">{fmtLen(summary.totalKerfLossMm)}</div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-3.5">
                    <div className="text-xs text-slate-500">Reusable Remnants</div>
                    <div className="text-lg font-bold text-emerald-700 mt-0.5">{fmtLen(summary.totalReusableRemnantMm)}</div>
                    <div className="text-[11px] text-slate-500">Scrap: {fmtLen(summary.totalScrapMm)}</div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-3.5">
                    <div className="text-xs text-slate-500">Material Utilization</div>
                    <div className="text-lg font-bold text-slate-900 mt-0.5">{summary.utilizationPct}%</div>
                    <div className="text-[11px] text-slate-500">Wastage: {summary.wastagePct}%</div>
                  </div>
                </div>

                {Array.isArray(planResult?.unfulfilledCuts) && planResult.unfulfilledCuts.length > 0 && (
                  <div className="bg-rose-50 border border-rose-200 rounded-xl p-3.5 flex items-start gap-2.5 text-xs text-rose-800">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold">Insufficient stock length or quantity for some cuts:</div>
                      <ul className="mt-1 list-disc list-inside space-y-0.5">
                        {planResult.unfulfilledCuts.map((u: any, idx: number) => (
                          <li key={idx}>
                            {u.label} ({fmtLen(u.lengthMm)} × {u.quantity}) — {u.reason}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}

                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        3. Cutting Plan ({planResult.stockPlan.length} Stock Pieces)
                      </h3>
                      <p className="text-xs text-slate-500">
                        Leftovers ≥ {fmtLen(reusableThresholdMm)} become reusable remnants; shorter ends count as scrap.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={savingJob}
                        onClick={() => handleSaveOrConfirmJob(false)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 disabled:opacity-50"
                      >
                        <Save className="w-3.5 h-3.5" /> Save Draft
                      </button>
                      <button
                        type="button"
                        disabled={savingJob || (planResult.unfulfilledCuts?.length || 0) > 0}
                        onClick={() => handleSaveOrConfirmJob(true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50"
                      >
                        {savingJob ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                        Confirm &amp; Update Stock
                      </button>
                    </div>
                  </div>

                  {/* Stock-Wise Allocation Summary: Which Cut Goes In Which Stock */}
                  <div className="p-4 border-b border-slate-200 bg-white space-y-2.5">
                    <div className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Stock-to-Cut Breakdown (Which Cut Comes From Which Stock)
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {stockRows.map((sr) => {
                        const effU = sr.unit || displayUnit;
                        const parsedSr = parseMeasurementToMm(sr.rawInput, effU);
                        if (!parsedSr.valid) return null;
                        const matchingPieces = (planResult.stockPlan || []).filter(
                          (p: any) =>
                            Math.abs(Number(p.stockLengthMm) - parsedSr.mm) < 0.05 &&
                            (p.sourceType === sr.sourceType) &&
                            (!sr.stockCode || p.stockCode === sr.stockCode || p.stockCode === parsedSr.normalizedText)
                        );
                        const usedQty = matchingPieces.length;
                        const leftIntactQty = Math.max(0, sr.quantity - usedQty);
                        return (
                          <div
                            key={sr.id}
                            className="border border-slate-200 rounded-lg p-3 bg-slate-50/70 space-y-1.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="font-semibold text-slate-900">
                                {fmtWithFtHint(parsedSr.mm)} Stock{' '}
                                <span className="font-normal text-slate-500">({sr.stockCode || sr.rawInput})</span>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded font-medium ${
                                  usedQty > 0
                                    ? 'bg-slate-900 text-white'
                                    : 'bg-slate-200 text-slate-600'
                                }`}
                              >
                                {usedQty} of {sr.quantity} used
                                {leftIntactQty > 0 ? ` • ${leftIntactQty} unused` : ''}
                              </span>
                            </div>

                            {usedQty === 0 ? (
                              <div className="text-slate-500">
                                Not needed for this plan — all {sr.quantity} piece(s) stay intact in stock.
                              </div>
                            ) : (
                              <div className="space-y-1 pt-0.5">
                                {matchingPieces.map((piece: any) => (
                                  <div
                                    key={piece.pieceIndex}
                                    className="bg-white border border-slate-200 rounded px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-1.5"
                                  >
                                    <div className="text-slate-800">
                                      <strong className="text-slate-900">Bar #{piece.pieceIndex}:</strong>{' '}
                                      Cut{' '}
                                      <span className="font-semibold text-slate-900">
                                        {piece.assignedCuts
                                          .map((c: any) => `${c.rawInput || fmtWithFtHint(c.cutLengthMm)} (${c.label})`)
                                          .join(' + ')}
                                      </span>
                                    </div>
                                    <div className="text-[11px] font-medium text-slate-600">
                                      Left:{' '}
                                      <span className={piece.leftoverType === 'Reusable Remnant' ? 'text-emerald-700 font-semibold' : ''}>
                                        {fmtWithFtHint(piece.remainingLengthMm)} ({piece.leftoverType})
                                      </span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Clean Sober Visual Bars */}
                  <div className="p-4 space-y-2.5 bg-slate-50/50 border-b border-slate-100">
                    {planResult.stockPlan.map((piece: any) => {
                      const totalMm = Math.max(1, piece.stockLengthMm);
                      return (
                        <div key={piece.pieceIndex} className="bg-white border border-slate-200 rounded-lg p-3 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-slate-900">
                                Piece #{piece.pieceIndex} — From {fmtWithFtHint(piece.stockLengthMm)} ({piece.stockCode})
                              </span>
                              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[11px]">
                                {piece.sourceType === 'Remnant' ? 'Remnant' : 'Full Stock'}
                              </span>
                            </div>
                            <div className="text-slate-600 flex flex-wrap gap-3">
                              <span>Cut: <strong className="text-slate-900">{fmtWithFtHint(piece.totalCutLengthMm)}</strong></span>
                              <span>Kerf: <strong className="text-slate-900">{piece.kerfLossMm} mm</strong></span>
                              <span>
                                Leftover:{' '}
                                <strong className={piece.leftoverType === 'Reusable Remnant' ? 'text-emerald-700' : 'text-slate-800'}>
                                  {fmtWithFtHint(piece.remainingLengthMm)} ({piece.leftoverType})
                                </strong>
                              </span>
                            </div>
                          </div>
                          <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5">
                            In this <strong>{fmtWithFtHint(piece.stockLengthMm)}</strong> piece, cut:{' '}
                            <strong>
                              {piece.assignedCuts
                                .map((c: any) => `${c.rawInput || fmtWithFtHint(c.cutLengthMm)} (${c.label})`)
                                .join(', ')}
                            </strong>
                            {piece.remainingLengthMm > 0
                              ? ` → Remaining ${fmtWithFtHint(piece.remainingLengthMm)} (${piece.leftoverType})`
                              : ' → Exact Fit'}
                          </div>

                          <div className="w-full h-6 bg-slate-100 rounded overflow-hidden flex border border-slate-200">
                            {piece.assignedCuts.map((c: any, cIdx: number) => {
                              const pct = Math.max(3, (c.cutLengthMm / totalMm) * 100);
                              const color = SOBER_CUT_COLORS[cIdx % SOBER_CUT_COLORS.length];
                              return (
                                <div
                                  key={c.cutId}
                                  style={{ width: `${pct}%`, backgroundColor: color }}
                                  className="h-full text-white text-[10px] font-medium flex items-center justify-center px-1 truncate border-r border-white/40"
                                  title={`${c.label}: ${fmtWithFtHint(c.cutLengthMm)}`}
                                >
                                  {c.rawInput || fmtLen(c.cutLengthMm)}
                                </div>
                              );
                            })}
                            {piece.remainingLengthMm > 0 && (
                              <div
                                style={{ width: `${Math.max(2, (piece.remainingLengthMm / totalMm) * 100)}%` }}
                                className={`h-full text-[10px] font-medium flex items-center justify-center px-1 truncate ${
                                  piece.leftoverType === 'Reusable Remnant'
                                    ? 'bg-emerald-100 text-emerald-900'
                                    : 'bg-slate-200 text-slate-700'
                                }`}
                              >
                                {fmtLen(piece.remainingLengthMm)}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Table Breakdown */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                        <tr>
                          <th className="px-4 py-2.5">Stock Piece</th>
                          <th className="px-4 py-2.5">Assigned Cut Sizes</th>
                          <th className="px-4 py-2.5 text-right">Total Cut</th>
                          <th className="px-4 py-2.5 text-right">Kerf Loss</th>
                          <th className="px-4 py-2.5 text-right">Remaining</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {planResult.stockPlan.map((piece: any) => (
                          <tr key={piece.pieceIndex}>
                            <td className="px-4 py-3 align-top">
                              <div className="font-semibold text-slate-900">
                                #{piece.pieceIndex} • {fmtWithFtHint(piece.stockLengthMm)}
                              </div>
                              <div className="text-xs text-slate-500">
                                {piece.stockCode} ({piece.sourceType})
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-wrap gap-1.5">
                                {piece.assignedCuts.map((c: any) => (
                                  <div
                                    key={c.cutId}
                                    className="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded px-2 py-1 text-xs"
                                  >
                                    <span className="font-semibold text-slate-900">
                                      {c.rawInput || fmtWithFtHint(c.cutLengthMm)}
                                    </span>
                                    <span className="text-slate-500">({c.label})</span>
                                    {planResult.stockPlan.length > 1 && (
                                      <select
                                        aria-label="Move cut"
                                        value=""
                                        onChange={(e) => {
                                          const targetIdx = Number(e.target.value);
                                          if (targetIdx) handleMoveCutPiece(piece.pieceIndex, c.cutId, targetIdx);
                                        }}
                                        className="text-[10px] bg-white border border-slate-300 rounded px-1 py-0.5 text-slate-700"
                                      >
                                        <option value="">Move</option>
                                        {planResult.stockPlan
                                          .filter((other: any) => other.pieceIndex !== piece.pieceIndex)
                                          .map((other: any) => (
                                            <option key={other.pieceIndex} value={other.pieceIndex}>
                                              → #{other.pieceIndex}
                                            </option>
                                          ))}
                                      </select>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right font-medium text-slate-900 whitespace-nowrap">
                              {fmtLen(piece.totalCutLengthMm)}
                            </td>
                            <td className="px-4 py-3 text-right text-slate-600 whitespace-nowrap">
                              {piece.kerfLossMm} mm
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <div className="font-semibold text-slate-900">{fmtLen(piece.remainingLengthMm)}</div>
                              <div className={`text-[11px] ${piece.leftoverType === 'Reusable Remnant' ? 'text-emerald-700' : 'text-slate-500'}`}>
                                {piece.leftoverType}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ═══════════════════════ TAB 2: CUTTING STOCK & REMNANTS ═══════════════════════ */}
        {activeTab === 'stock' && (
          <div className="space-y-4">
            {/* Summary Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="bg-white border border-slate-200 rounded-xl p-3.5">
                <div className="text-xs text-slate-500">Full Stock Entries</div>
                <div className="text-xl font-bold text-slate-900 mt-0.5">{stockSummary?.fullStockEntries || 0}</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-3.5">
                <div className="text-xs text-slate-500">Total Full Pieces</div>
                <div className="text-xl font-bold text-slate-900 mt-0.5">{stockSummary?.totalFullStockPieces || 0} pcs</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-3.5">
                <div className="text-xs text-slate-500">Reusable Remnants</div>
                <div className="text-xl font-bold text-emerald-700 mt-0.5">{stockSummary?.remnantEntries || 0}</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-3.5">
                <div className="text-xs text-slate-500">Total Remnant Length</div>
                <div className="text-xl font-bold text-slate-900 mt-0.5">
                  {fmtLen(stockSummary?.totalRemnantLengthMm || 0)}
                </div>
              </div>
            </div>

            {/* Stock Register Toolbar */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={stockSearch}
                    onChange={(e) => setStockSearch(e.target.value)}
                    placeholder="Search code, material, rack..."
                    className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                  />
                  <select
                    value={stockFilterType}
                    onChange={(e) => setStockFilterType(e.target.value as any)}
                    className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="all">All Types</option>
                    <option value="FullStock">Full Stock</option>
                    <option value="Remnant">Reusable Remnant</option>
                  </select>
                  <select
                    value={stockFilterStatus}
                    onChange={(e) => setStockFilterStatus(e.target.value as any)}
                    className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="all">All Status</option>
                    <option value="Available">Available</option>
                    <option value="Consumed">Consumed</option>
                  </select>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => openAddStockModal('Remnant')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                  >
                    <Recycle className="w-3.5 h-3.5 text-emerald-700" /> + Add Remnant
                  </button>
                  <button
                    type="button"
                    onClick={() => openAddStockModal('FullStock')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Cutting Stock
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Code &amp; Type</th>
                      <th className="px-4 py-3">Material &amp; Batch</th>
                      <th className="px-4 py-3 text-right">Length</th>
                      <th className="px-4 py-3 text-right">Qty</th>
                      <th className="px-4 py-3">Rack / Location</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {cuttingStockList.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-slate-500 text-sm">
                          No 1D cutting stock or remnants recorded yet. Click &quot;Add Cutting Stock&quot; to add rods, tracks, or reusable leftovers.
                        </td>
                      </tr>
                    ) : (
                      cuttingStockList.map((item) => (
                        <tr key={item._id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-900">{item.stockCode}</div>
                            <div className="text-[11px] text-slate-500">
                              {item.stockType === 'Remnant' ? 'Reusable Remnant' : 'Full Stock'}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-slate-900">{item.materialName}</div>
                            <div className="text-xs text-slate-500">
                              {item.batchNo ? `Batch: ${item.batchNo}` : item.sourceJobNumber ? `From: ${item.sourceJobNumber}` : 'Manual entry'}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right font-medium text-slate-900">
                            <div>{fmtLen(item.remainingLengthMm || item.lengthMm)}</div>
                            <div className="text-[11px] text-slate-500">
                              {formatMmAsFeetInches(item.remainingLengthMm || item.lengthMm)} • {item.remainingLengthMm || item.lengthMm} mm
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-slate-900">{item.quantity}</td>
                          <td className="px-4 py-3 text-xs text-slate-600">{item.storageLocation || '-'}</td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                                item.status === 'Consumed'
                                  ? 'bg-slate-100 text-slate-500'
                                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              }`}
                            >
                              {item.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right space-x-1 whitespace-nowrap">
                            {item.status !== 'Consumed' && item.quantity > 0 && (
                              <button
                                type="button"
                                onClick={() => handleUseManagedStockInPlanner(item)}
                                className="px-2 py-1 text-xs font-medium rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-800"
                              >
                                Use in Planner
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditStockModal(item)}
                              className="p-1.5 text-slate-500 hover:text-slate-900"
                              title="Edit"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleStockStatus(item)}
                              className="px-2 py-1 text-xs rounded border border-slate-200 text-slate-600 hover:bg-slate-100"
                            >
                              {item.status === 'Consumed' ? 'Restore' : 'Mark Used'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteStockDoc(item._id, item.stockCode)}
                              className="p-1.5 text-slate-400 hover:text-rose-600"
                              title="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ═══════════════════════ TAB 3: JOBS & UTILIZATION REPORTS ═══════════════════════ */}
        {activeTab === 'reports' && (
          <div className="space-y-4">
            {/* Filter & Export Strip */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-wrap items-end gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">From</label>
                  <input
                    type="date"
                    value={filterFrom}
                    onChange={(e) => setFilterFrom(e.target.value)}
                    className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">To</label>
                  <input
                    type="date"
                    value={filterTo}
                    onChange={(e) => setFilterTo(e.target.value)}
                    className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Status</label>
                  <select
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value)}
                    className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="all">All</option>
                    <option value="Draft">Draft</option>
                    <option value="Confirmed">Confirmed</option>
                    <option value="Cancelled">Cancelled</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Search</label>
                  <input
                    type="text"
                    value={filterSearch}
                    onChange={(e) => setFilterSearch(e.target.value)}
                    placeholder="Job #, Customer, Material"
                    className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
                <button
                  type="button"
                  onClick={loadJobsAndReports}
                  className="px-3.5 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
                >
                  Apply
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleExportReport('excel')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" /> Excel
                </button>
                <button
                  type="button"
                  onClick={() => handleExportReport('pdf')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                >
                  <FileText className="w-3.5 h-3.5 text-rose-700" /> PDF
                </button>
              </div>
            </div>

            {/* Summary KPI Cards */}
            {reportData?.summary && (
              <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
                {[
                  { label: 'Stock Consumed', val: fmtLen(reportData.summary.totalStockConsumedMm) },
                  { label: 'Required Cuts', val: fmtLen(reportData.summary.totalRequiredCutLengthMm) },
                  { label: 'Kerf Loss', val: `${reportData.summary.totalKerfLossMm} mm` },
                  { label: 'Reusable Remnants', val: fmtLen(reportData.summary.totalReusableRemnantMm) },
                  { label: 'Scrap', val: fmtLen(reportData.summary.totalScrapMm) },
                  { label: 'Utilization %', val: `${reportData.summary.materialUtilizationPct}%` },
                  { label: 'Wastage %', val: `${reportData.summary.wastagePct}%` },
                ].map((c) => (
                  <div key={c.label} className="bg-white border border-slate-200 rounded-xl p-3">
                    <div className="text-[11px] text-slate-500">{c.label}</div>
                    <div className="text-base font-bold text-slate-900 mt-0.5">{c.val}</div>
                  </div>
                ))}
              </div>
            )}

            {/* Switch & Data Table */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap gap-2">
                {[
                  { id: 'jobs', label: `Cutting Jobs (${jobsList.length})` },
                  { id: 'order-wise', label: `Order-wise Report (${reportData?.orderWiseBreakdown?.length || 0})` },
                  { id: 'stock-wise', label: `Stock-wise Report (${reportData?.stockWiseBreakdown?.length || 0})` },
                ].map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setReportView(v.id as ReportView)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                      reportView === v.id
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {v.label}
                  </button>
                ))}
              </div>

              <div className="overflow-x-auto">
                {reportView === 'jobs' && (
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-3">Job # &amp; Date</th>
                        <th className="px-4 py-3">Material &amp; Customer</th>
                        <th className="px-4 py-3 text-right">Pieces</th>
                        <th className="px-4 py-3 text-right">Utilization</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {loadingJobs ? (
                        <tr>
                          <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                            Loading...
                          </td>
                        </tr>
                      ) : jobsList.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                            No cutting jobs recorded yet.
                          </td>
                        </tr>
                      ) : (
                        jobsList.map((j) => (
                          <tr key={j._id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3">
                              <div className="font-semibold text-slate-900">{j.jobNumber}</div>
                              <div className="text-xs text-slate-500">{fmtDate(j.jobDate)}</div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-medium text-slate-900">{j.materialName}</div>
                              <div className="text-xs text-slate-500">{j.customerName || 'Walk-in / Internal'}</div>
                            </td>
                            <td className="px-4 py-3 text-right font-medium text-slate-900">
                              {j.summary?.totalStockPiecesUsed || 0} pcs
                            </td>
                            <td className="px-4 py-3 text-right font-semibold text-slate-900">
                              {j.summary?.utilizationPct || 0}%
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`px-2 py-0.5 rounded text-xs font-medium ${
                                  j.status === 'Confirmed'
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : j.status === 'Cancelled'
                                    ? 'bg-slate-100 text-slate-500'
                                    : 'bg-amber-50 text-amber-800 border border-amber-200'
                                }`}
                              >
                                {j.status}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right space-x-1 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => handleLoadJobInPlanner(j)}
                                className="px-2 py-1 text-xs rounded border border-slate-200 hover:bg-slate-100"
                              >
                                Open
                              </button>
                              <Link
                                href={`/print/cutting-slip/${j._id}`}
                                target="_blank"
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded bg-slate-900 text-white hover:bg-slate-800"
                              >
                                <Printer className="w-3 h-3" /> Slip
                              </Link>
                              {j.status === 'Draft' && (
                                <button
                                  type="button"
                                  disabled={actionBusyId === j._id}
                                  onClick={() => handleConfirmExistingDraft(j._id)}
                                  className="px-2 py-1 text-xs rounded bg-emerald-700 text-white hover:bg-emerald-800"
                                >
                                  Confirm
                                </button>
                              )}
                              {j.status !== 'Cancelled' && (
                                <button
                                  type="button"
                                  disabled={actionBusyId === j._id}
                                  onClick={() => handleCancelJob(j._id)}
                                  className="px-2 py-1 text-xs rounded border border-rose-200 text-rose-700 hover:bg-rose-50"
                                >
                                  Cancel
                                </button>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                )}

                {reportView === 'order-wise' && (
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-3">Job # &amp; Date</th>
                        <th className="px-4 py-3">Customer / Material</th>
                        <th className="px-4 py-3 text-right">Consumed</th>
                        <th className="px-4 py-3 text-right">Cut Length</th>
                        <th className="px-4 py-3 text-right">Kerf</th>
                        <th className="px-4 py-3 text-right">Remnant</th>
                        <th className="px-4 py-3 text-right">Scrap</th>
                        <th className="px-4 py-3 text-right">Utilization %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(reportData?.orderWiseBreakdown || []).map((r: any) => (
                        <tr key={r._id}>
                          <td className="px-4 py-2.5">
                            <div className="font-semibold text-slate-900">{r.jobNumber}</div>
                            <div className="text-xs text-slate-500">{fmtDate(r.jobDate)}</div>
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="font-medium text-slate-900">{r.customerName}</div>
                            <div className="text-xs text-slate-500">{r.materialName}</div>
                          </td>
                          <td className="px-4 py-2.5 text-right">{fmtLen(r.stockConsumedMm)}</td>
                          <td className="px-4 py-2.5 text-right font-medium">{fmtLen(r.cutLengthMm)}</td>
                          <td className="px-4 py-2.5 text-right">{r.kerfLossMm} mm</td>
                          <td className="px-4 py-2.5 text-right text-emerald-700">{fmtLen(r.reusableRemnantMm)}</td>
                          <td className="px-4 py-2.5 text-right text-slate-600">{fmtLen(r.scrapMm)}</td>
                          <td className="px-4 py-2.5 text-right font-bold text-slate-900">{r.utilizationPct}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {reportView === 'stock-wise' && (
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-3">Material &amp; Length</th>
                        <th className="px-4 py-3">Source</th>
                        <th className="px-4 py-3 text-right">Pieces</th>
                        <th className="px-4 py-3 text-right">Consumed</th>
                        <th className="px-4 py-3 text-right">Cut Length</th>
                        <th className="px-4 py-3 text-right">Kerf</th>
                        <th className="px-4 py-3 text-right">Remnant</th>
                        <th className="px-4 py-3 text-right">Utilization %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(reportData?.stockWiseBreakdown || []).map((r: any, idx: number) => (
                        <tr key={idx}>
                          <td className="px-4 py-2.5">
                            <div className="font-semibold text-slate-900">{r.materialName}</div>
                            <div className="text-xs text-slate-500">{fmtLen(r.stockLengthMm)}</div>
                          </td>
                          <td className="px-4 py-2.5 text-xs">{r.sourceType}</td>
                          <td className="px-4 py-2.5 text-right font-medium">{r.piecesUsed}</td>
                          <td className="px-4 py-2.5 text-right">{fmtLen(r.stockConsumedMm)}</td>
                          <td className="px-4 py-2.5 text-right font-medium">{fmtLen(r.cutLengthMm)}</td>
                          <td className="px-4 py-2.5 text-right">{r.kerfLossMm} mm</td>
                          <td className="px-4 py-2.5 text-right text-emerald-700">{fmtLen(r.reusableRemnantMm)}</td>
                          <td className="px-4 py-2.5 text-right font-bold text-slate-900">{r.utilizationPct}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ═══════════════════════ ADD / EDIT CUTTING STOCK MODAL ═══════════════════════ */}
      {showStockModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-lg w-full border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                {editingStockDoc ? `Edit ${editingStockDoc.stockCode}` : 'Add Cutting Stock / Remnant'}
              </h3>
              <button
                type="button"
                onClick={() => setShowStockModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Stock Category</label>
                  <select
                    value={stockForm.stockType}
                    onChange={(e) => setStockForm((f) => ({ ...f, stockType: e.target.value as any }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="FullStock">Full Stock Length</option>
                    <option value="Remnant">Reusable Remnant</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Link ERP Product (Optional)</label>
                  <select
                    value={stockForm.productId}
                    onChange={(e) => {
                      const pid = e.target.value;
                      const prod = products.find((p) => String(p._id) === pid);
                      setStockForm((f) => ({
                        ...f,
                        productId: pid,
                        materialName: prod ? prod.name : f.materialName,
                        unitCost: prod ? Number(prod.purchasePrice || 0) : f.unitCost,
                      }));
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">-- Standalone Material --</option>
                    {products.map((p) => (
                      <option key={p._id} value={p._id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Material Name *</label>
                <input
                  type="text"
                  value={stockForm.materialName}
                  onChange={(e) => setStockForm((f) => ({ ...f, materialName: e.target.value }))}
                  placeholder="e.g. Concealed M-Track Channel"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              {stockModalBatches.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Batch (Optional)</label>
                  <select
                    value={stockForm.batchId}
                    onChange={(e) => {
                      const bid = e.target.value;
                      const b = stockModalBatches.find((x) => String(x._id) === bid);
                      setStockForm((f) => ({
                        ...f,
                        batchId: bid,
                        batchNo: b?.batchNo || '',
                        unitCost: b ? Number(b.purchaseRate || f.unitCost) : f.unitCost,
                      }));
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">-- None --</option>
                    {stockModalBatches.map((b) => (
                      <option key={b._id} value={b._id}>
                        {b.batchNo} ({b.currentStock})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Length *</label>
                  <input
                    type="text"
                    value={stockForm.rawLength}
                    onChange={(e) => setStockForm((f) => ({ ...f, rawLength: e.target.value }))}
                    placeholder="e.g. 12 ft or 4 ft 6 in"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    {parseMeasurementToMm(stockForm.rawLength, stockForm.displayUnit).valid
                      ? `${parseMeasurementToMm(stockForm.rawLength, stockForm.displayUnit).mm} mm`
                      : 'Enter valid length'}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Default Unit</label>
                  <select
                    value={stockForm.displayUnit}
                    onChange={(e) => setStockForm((f) => ({ ...f, displayUnit: e.target.value as CuttingUnit }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {CUTTING_UNIT_OPTIONS.map((u) => (
                      <option key={u.value} value={u.value}>
                        {u.shortLabel}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Quantity *</label>
                  <input
                    type="number"
                    min={1}
                    value={stockForm.quantity}
                    onChange={(e) =>
                      setStockForm((f) => ({ ...f, quantity: Math.max(1, parseInt(e.target.value, 10) || 1) }))
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Rack / Location</label>
                  <input
                    type="text"
                    value={stockForm.storageLocation}
                    onChange={(e) => setStockForm((f) => ({ ...f, storageLocation: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Cost / Piece (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={stockForm.unitCost}
                    onChange={(e) => setStockForm((f) => ({ ...f, unitCost: Math.max(0, Number(e.target.value) || 0) }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-100 flex justify-end gap-2 bg-slate-50">
              <button
                type="button"
                onClick={() => setShowStockModal(false)}
                className="px-4 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingStockDoc}
                onClick={handleSaveStockDoc}
                className="px-4 py-1.5 text-xs font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {savingStockDoc ? 'Saving...' : editingStockDoc ? 'Update Stock' : 'Save Stock'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════ SETTINGS MODAL ═══════════════════════ */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-xl w-full border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">1D Cutting Unit &amp; Category Settings</h3>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[65vh] overflow-y-auto">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Default Unit</label>
                  <select
                    value={settingsDraft.defaultUnit}
                    onChange={(e) =>
                      setSettingsDraft((s) => ({ ...s, defaultUnit: e.target.value as CuttingUnit }))
                    }
                    className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    {CUTTING_UNIT_OPTIONS.map((u) => (
                      <option key={u.value} value={u.value}>
                        {u.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Precision</label>
                  <select
                    value={settingsDraft.defaultPrecision}
                    onChange={(e) =>
                      setSettingsDraft((s) => ({ ...s, defaultPrecision: Number(e.target.value) }))
                    }
                    className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    {[0, 1, 2, 3, 4].map((p) => (
                      <option key={p} value={p}>
                        {p} decimals
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Default Kerf (mm)</label>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={settingsDraft.defaultKerfMm}
                    onChange={(e) =>
                      setSettingsDraft((s) => ({ ...s, defaultKerfMm: Number(e.target.value) || 0 }))
                    }
                    className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Threshold (mm)</label>
                  <input
                    type="number"
                    min={0}
                    step={10}
                    value={settingsDraft.reusableThresholdMm}
                    onChange={(e) =>
                      setSettingsDraft((s) => ({ ...s, reusableThresholdMm: Number(e.target.value) || 0 }))
                    }
                    className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="border-t border-slate-100 pt-3 space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Quick Stock Length Buttons (comma-separated, e.g. 5&apos;, 8&apos;, 10&apos; or 12 ft, 15 ft, 16 ft)
                </label>
                <input
                  type="text"
                  value={presetsTextDraft}
                  onChange={(e) => setPresetsTextDraft(e.target.value)}
                  placeholder="5', 8', 10'"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {presetsTextDraft
                    .split(',')
                    .map((p) => p.trim())
                    .filter(Boolean)
                    .map((p, idx) => {
                      const valid = parseMeasurementToMm(p, settingsDraft.defaultUnit).valid;
                      return (
                        <span
                          key={idx}
                          className={`px-2 py-0.5 text-[11px] rounded border ${
                            valid
                              ? 'bg-slate-100 border-slate-200 text-slate-800'
                              : 'bg-rose-50 border-rose-200 text-rose-700'
                          }`}
                        >
                          + {p} {valid ? '' : '(invalid)'}
                        </span>
                      );
                    })}
                </div>
              </div>

              <div className="border-t border-slate-100 pt-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">Material Category Defaults</span>
                  <button
                    type="button"
                    onClick={() =>
                      setSettingsDraft((s) => ({
                        ...s,
                        categoryDefaults: [
                          ...(s.categoryDefaults || []),
                          {
                            category: '',
                            defaultUnit: s.defaultUnit,
                            precision: s.defaultPrecision,
                            defaultKerfMm: s.defaultKerfMm,
                            reusableThresholdMm: s.reusableThresholdMm,
                          },
                        ],
                      }))
                    }
                    className="text-xs font-medium text-slate-900 underline"
                  >
                    + Add Category
                  </button>
                </div>
                {(settingsDraft.categoryDefaults || []).map((rule, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      placeholder="Category"
                      value={rule.category}
                      onChange={(e) =>
                        setSettingsDraft((s) => ({
                          ...s,
                          categoryDefaults: s.categoryDefaults.map((c, i) =>
                            i === idx ? { ...c, category: e.target.value } : c
                          ),
                        }))
                      }
                      className="col-span-4 px-2 py-1.5 text-xs border border-slate-200 rounded"
                    />
                    <select
                      value={rule.defaultUnit}
                      onChange={(e) =>
                        setSettingsDraft((s) => ({
                          ...s,
                          categoryDefaults: s.categoryDefaults.map((c, i) =>
                            i === idx ? { ...c, defaultUnit: e.target.value as CuttingUnit } : c
                          ),
                        }))
                      }
                      className="col-span-3 px-2 py-1.5 text-xs border border-slate-200 rounded"
                    >
                      {CUTTING_UNIT_OPTIONS.map((u) => (
                        <option key={u.value} value={u.value}>
                          {u.value}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      placeholder="Kerf mm"
                      value={rule.defaultKerfMm}
                      onChange={(e) =>
                        setSettingsDraft((s) => ({
                          ...s,
                          categoryDefaults: s.categoryDefaults.map((c, i) =>
                            i === idx ? { ...c, defaultKerfMm: Number(e.target.value) || 0 } : c
                          ),
                        }))
                      }
                      className="col-span-2 px-2 py-1.5 text-xs border border-slate-200 rounded"
                    />
                    <input
                      type="number"
                      placeholder="Min mm"
                      value={rule.reusableThresholdMm}
                      onChange={(e) =>
                        setSettingsDraft((s) => ({
                          ...s,
                          categoryDefaults: s.categoryDefaults.map((c, i) =>
                            i === idx ? { ...c, reusableThresholdMm: Number(e.target.value) || 0 } : c
                          ),
                        }))
                      }
                      className="col-span-2 px-2 py-1.5 text-xs border border-slate-200 rounded"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setSettingsDraft((s) => ({
                          ...s,
                          categoryDefaults: s.categoryDefaults.filter((_, i) => i !== idx),
                        }))
                      }
                      className="col-span-1 text-slate-400 hover:text-rose-600 flex justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-100 flex justify-end gap-2 bg-slate-50">
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="px-4 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingSettings}
                onClick={handleSaveSettings}
                className="px-4 py-1.5 text-xs font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {savingSettings ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
