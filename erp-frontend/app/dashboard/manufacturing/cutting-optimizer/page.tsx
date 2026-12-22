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
  ArrowRightLeft,
  CheckCircle2,
  ClipboardList,
  FileSpreadsheet,
  FileText,
  Layers,
  Loader2,
  Plus,
  Printer,
  Recycle,
  RefreshCw,
  RotateCcw,
  Ruler,
  Save,
  Scissors,
  Settings2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';

type MainTab = 'optimizer' | 'jobs' | 'reports';
type ReportBreakdownTab = 'order-wise' | 'stock-wise';

interface StockRowUI {
  id: string;
  sourceType: 'Remnant' | 'NewStock';
  productId?: string;
  productName: string;
  batchId?: string;
  batchNo?: string;
  cutPieceId?: string;
  stockCode: string;
  rawInput: string;
  quantity: number;
  unitCost: number;
}

interface CutRowUI {
  id: string;
  label: string;
  rawInput: string;
  quantity: number;
}

const CUT_BAR_COLORS = [
  '#2563eb',
  '#4f46e5',
  '#0891b2',
  '#0d9488',
  '#7c3aed',
  '#db2777',
  '#ea580c',
  '#16a34a',
];

export default function CuttingOptimizerPage() {
  const [activeTab, setActiveTab] = useState<MainTab>('optimizer');
  const [reportSubTab, setReportSubTab] = useState<ReportBreakdownTab>('order-wise');
  const [loadingResources, setLoadingResources] = useState(true);

  // Master resources from ERP
  const [products, setProducts] = useState<any[]>([]);
  const [batches, setBatches] = useState<any[]>([]);
  const [remnants, setRemnants] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);

  // Settings
  const [settings, setSettings] = useState<{
    defaultUnit: CuttingUnit;
    defaultPrecision: number;
    defaultKerfMm: number;
    reusableThresholdMm: number;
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
    categoryDefaults: [],
  });
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsDraft, setSettingsDraft] = useState(settings);

  // Active Job Configuration
  const [jobDate, setJobDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [materialName, setMaterialName] = useState<string>('Curtain Track / Rod');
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
  const [autoIncludeProductRemnants, setAutoIncludeProductRemnants] = useState<boolean>(true);

  const [stockRows, setStockRows] = useState<StockRowUI[]>([
    {
      id: 'STK-1',
      sourceType: 'NewStock',
      productName: 'Curtain Track 12 ft',
      stockCode: '12ft-Track',
      rawInput: '12 ft',
      quantity: 10,
      unitCost: 0,
    },
  ]);

  const [cutRows, setCutRows] = useState<CutRowUI[]>([
    { id: 'REQ-1', label: 'Window 1', rawInput: '4 ft 6 in', quantity: 2 },
    { id: 'REQ-2', label: 'Balcony Door', rawInput: '6 ft 8 in', quantity: 2 },
  ]);

  // Plan preview & persisted state
  const [optimizing, setOptimizing] = useState(false);
  const [savingJob, setSavingJob] = useState(false);
  const [planResult, setPlanResult] = useState<any>(null);
  const [isManuallyAdjusted, setIsManuallyAdjusted] = useState(false);
  const [lastSavedJob, setLastSavedJob] = useState<any>(null);

  // Jobs & Reports state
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

  const loadResources = useCallback(async () => {
    setLoadingResources(true);
    try {
      const res = await cuttingOptimizerApi.getResources();
      const d = res?.data || {};
      setProducts(d.products || []);
      setBatches(d.batches || []);
      setRemnants(d.remnants || []);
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
      if (t === 'jobs' || t === 'reports' || t === 'optimizer') {
        setActiveTab(t);
      }
    }
    loadResources();
    loadJobsAndReports();
  }, [loadResources, loadJobsAndReports]);

  // Available batches & remnants filtered for selected product
  const productBatches = useMemo(() => {
    if (!selectedProductId) return [];
    return batches.filter((b) => String(b.productId) === String(selectedProductId));
  }, [batches, selectedProductId]);

  const matchingRemnants = useMemo(() => {
    if (!selectedProductId) return remnants;
    const filtered = remnants.filter((r) => String(r.productId) === String(selectedProductId));
    return filtered.length > 0 ? filtered : remnants;
  }, [remnants, selectedProductId]);

  const handleSelectProduct = (prodId: string) => {
    setSelectedProductId(prodId);
    const prod = products.find((p) => String(p._id) === prodId);
    if (!prod) return;

    setMaterialName(prod.name || 'Material');
    setMaterialCategory(prod.category || '');

    // Apply category default if configured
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

    // Pre-populate first stock row cleanly from product / sizeDimension / batch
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

  const handleAddRemnantToPool = (rem: any) => {
    const remId = String(rem._id);
    if (stockRows.some((s) => s.cutPieceId === remId)) {
      toast('Remnant is already in your stock pool');
      return;
    }
    const lenText = formatMmInUnit(rem.lengthMm || 0, displayUnit, precision);
    setStockRows((prev) => [
      {
        id: `REM-${remId}`,
        sourceType: 'Remnant',
        productId: String(rem.productId || ''),
        productName: rem.fabricName || 'Reusable Remnant',
        batchId: rem.originalBatchId ? String(rem.originalBatchId) : undefined,
        batchNo: rem.originalBatchNo,
        cutPieceId: remId,
        stockCode: rem.cutPieceCode,
        rawInput: lenText,
        quantity: 1,
        unitCost: Number(rem.purchaseRate || 0),
      },
      ...prev,
    ]);
    setIsManuallyAdjusted(false);
  };

  const addStockRow = (presetRaw?: string) => {
    const prod = products.find((p) => String(p._id) === selectedProductId);
    const firstBatch = productBatches[0];
    setStockRows((prev) => [
      ...prev,
      {
        id: `STK-${Date.now()}-${prev.length + 1}`,
        sourceType: 'NewStock',
        productId: prod?._id,
        productName: prod?.name || materialName || 'Stock Piece',
        batchId: firstBatch?._id,
        batchNo: firstBatch?.batchNo,
        stockCode: firstBatch?.batchNo || prod?.sku || `${presetRaw || '12 ft'}`,
        rawInput: presetRaw || '12 ft',
        quantity: 5,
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
        const parsed = parseMeasurementToMm(row.rawInput, displayUnit);
        if (!parsed.valid || row.quantity <= 0) return null;
        return {
          id: row.id,
          sourceType: row.sourceType,
          productId: row.productId || selectedProductId || undefined,
          productName: row.productName || materialName,
          batchId: row.batchId || undefined,
          batchNo: row.batchNo || undefined,
          cutPieceId: row.cutPieceId || undefined,
          stockCode: row.stockCode || row.batchNo || row.rawInput,
          lengthMm: parsed.mm,
          rawInput: row.rawInput,
          quantity: Math.max(1, Math.floor(Number(row.quantity) || 1)),
          unitCost: Number(row.unitCost || 0),
        };
      })
      .filter(Boolean);

    const parsedReqs = cutRows
      .map((row, idx) => {
        const parsed = parseMeasurementToMm(row.rawInput, displayUnit);
        if (!parsed.valid || row.quantity <= 0) return null;
        return {
          id: row.id || `REQ-${idx + 1}`,
          label: row.label?.trim() || `Cut #${idx + 1}`,
          rawInput: row.rawInput,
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
      if (parsedReqs.length === 0 || (parsedStocks.length === 0 && !autoIncludeProductRemnants)) {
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
          autoIncludeRemnants: Boolean(selectedProductId && autoIncludeProductRemnants),
          stocks: parsedStocks,
          requirements: parsedReqs,
        });
        setPlanResult(res?.data || null);
        setIsManuallyAdjusted(false);
        setLastSavedJob(null);
      } catch (err: any) {
        if (!silent) {
          toast.error(err?.response?.data?.message || 'Optimization failed');
        }
      } finally {
        setOptimizing(false);
      }
    },
    [
      buildPayloadStocksAndReqs,
      autoIncludeProductRemnants,
      selectedProductId,
      displayUnit,
      kerfMm,
      reusableThresholdMm,
      prioritizeRemnants,
    ]
  );

  // Automatic optimization refresh when inputs change cleanly (unless manually overridden)
  useEffect(() => {
    if (isManuallyAdjusted) return;
    const timer = setTimeout(() => {
      const { parsedStocks, parsedReqs } = buildPayloadStocksAndReqs();
      if (parsedReqs.length > 0 && parsedStocks.length > 0) {
        runPreview(true);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [
    stockRows,
    cutRows,
    displayUnit,
    kerfMm,
    reusableThresholdMm,
    prioritizeRemnants,
    autoIncludeProductRemnants,
    selectedProductId,
    isManuallyAdjusted,
    buildPayloadStocksAndReqs,
    runPreview,
  ]);

  // Manual cut reassignment handler (moves one cut from sourcePieceIdx to targetPieceIdx)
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
        toast.success(`Moved cut to Stock Piece #${toPieceIdx} and recalculated`);
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Cannot move cut: exceeds stock piece length after kerf');
    }
  };

  const handleSaveOrConfirmJob = async (confirmImmediately: boolean) => {
    const { parsedStocks, parsedReqs } = buildPayloadStocksAndReqs();
    if (parsedReqs.length === 0) {
      toast.error('Please enter valid cut requirements');
      return;
    }
    if (!planResult?.stockPlan || planResult.stockPlan.length === 0) {
      toast.error('Generate a cutting plan preview before saving');
      return;
    }
    if (confirmImmediately && (planResult.unfulfilledCuts?.length || 0) > 0) {
      toast.error('Cannot confirm inventory deduction while cuts remain unfulfilled. Add more stock first.');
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
        autoIncludeRemnants: Boolean(selectedProductId && autoIncludeProductRemnants),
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
          ? `Job ${job.jobNumber} confirmed & inventory updated!`
          : `Job ${job.jobNumber} saved as Draft`
      );
      await Promise.all([loadResources(), loadJobsAndReports()]);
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
      toast.success(`Job ${res?.data?.jobNumber} confirmed & inventory deducted`);
      await Promise.all([loadResources(), loadJobsAndReports()]);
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
      toast.success(`Job ${res?.data?.jobNumber} cancelled and stock reversed`);
      await Promise.all([loadResources(), loadJobsAndReports()]);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Cannot cancel job');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleLoadJobInOptimizer = (job: any) => {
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
          productId: s.productId ? String(s.productId) : undefined,
          productName: s.productName || job.materialName,
          batchId: s.batchId ? String(s.batchId) : undefined,
          batchNo: s.batchNo,
          cutPieceId: s.cutPieceId ? String(s.cutPieceId) : undefined,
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
    setActiveTab('optimizer');
    toast.success(`Loaded ${job.jobNumber} into optimizer`);
  };

  const handleSaveSettings = async () => {
    setSavingSettings(true);
    try {
      const res = await cuttingOptimizerApi.updateSettings(settingsDraft);
      const saved = res?.data;
      setSettings(saved);
      setDisplayUnit(normalizeCuttingUnit(saved.defaultUnit));
      setPrecision(saved.defaultPrecision ?? 2);
      setKerfMm(saved.defaultKerfMm ?? DEFAULT_KERF_MM);
      setReusableThresholdInput(
        formatMmInUnit(saved.reusableThresholdMm, saved.defaultUnit, saved.defaultPrecision ?? 2)
      );
      setShowSettingsModal(false);
      toast.success('Measurement & optimizer settings updated');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to save settings');
    } finally {
      setSavingSettings(false);
    }
  };

  // Export Handlers for Utilization & Wastage Reports
  const handleExportReport = (kind: 'excel' | 'pdf') => {
    const isOrder = reportSubTab === 'order-wise';
    const rows = isOrder
      ? reportData?.orderWiseBreakdown || []
      : reportData?.stockWiseBreakdown || [];
    if (rows.length === 0) {
      toast.error('No report rows available to export');
      return;
    }

    const columns: ExportColumn[] = isOrder
      ? [
          { label: 'Job No', getValue: (r) => r.jobNumber },
          { label: 'Date', getValue: (r) => fmtDate(r.jobDate) },
          { label: 'Customer', getValue: (r) => r.customerName },
          { label: 'Material', getValue: (r) => r.materialName },
          { label: 'Pieces Used', getValue: (r) => r.piecesUsed },
          { label: `Stock Consumed (${displayUnit})`, getValue: (r) => formatMmInUnit(r.stockConsumedMm, displayUnit, precision) },
          { label: `Cut Length (${displayUnit})`, getValue: (r) => formatMmInUnit(r.cutLengthMm, displayUnit, precision) },
          { label: 'Kerf Loss (mm)', getValue: (r) => `${r.kerfLossMm} mm` },
          { label: `Reusable Remnant`, getValue: (r) => formatMmInUnit(r.reusableRemnantMm, displayUnit, precision) },
          { label: `Scrap`, getValue: (r) => formatMmInUnit(r.scrapMm, displayUnit, precision) },
          { label: 'Utilization %', getValue: (r) => `${r.utilizationPct}%` },
          { label: 'Wastage %', getValue: (r) => `${r.wastagePct}%` },
        ]
      : [
          { label: 'Material', getValue: (r) => r.materialName },
          { label: 'Source', getValue: (r) => r.sourceType },
          { label: `Stock Length`, getValue: (r) => formatMmInUnit(r.stockLengthMm, displayUnit, precision) },
          { label: 'Pieces Used', getValue: (r) => r.piecesUsed },
          { label: 'Total Cuts', getValue: (r) => r.cutsCompleted },
          { label: `Consumed (${displayUnit})`, getValue: (r) => formatMmInUnit(r.stockConsumedMm, displayUnit, precision) },
          { label: `Cut Length (${displayUnit})`, getValue: (r) => formatMmInUnit(r.cutLengthMm, displayUnit, precision) },
          { label: 'Kerf (mm)', getValue: (r) => `${r.kerfLossMm} mm` },
          { label: 'Reusable Remnant', getValue: (r) => formatMmInUnit(r.reusableRemnantMm, displayUnit, precision) },
          { label: 'Scrap', getValue: (r) => formatMmInUnit(r.scrapMm, displayUnit, precision) },
          { label: 'Utilization %', getValue: (r) => `${r.utilizationPct}%` },
          { label: 'Wastage %', getValue: (r) => `${r.wastagePct}%` },
        ];

    const title = isOrder
      ? '1D Cutting Optimizer - Order-wise Utilization & Wastage'
      : '1D Cutting Optimizer - Stock-wise Utilization & Wastage';

    if (kind === 'excel') {
      exportReportExcel('Cutting_Optimizer_Report', isOrder ? 'Order-wise' : 'Stock-wise', columns, rows);
    } else {
      exportReportPDF('Cutting_Optimizer_Report', title, `Display Unit: ${displayUnit.toUpperCase()}`, columns, rows);
    }
  };

  const summary = planResult?.summary;

  return (
    <div className="min-h-screen bg-canvas-50 pb-16">
      <Topbar title="1D Cutting Stock Optimizer" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-5 space-y-5">
        {/* Top Navigation Bar */}
        <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-4 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'optimizer', label: 'Optimizer & Cutting Plan', icon: Scissors },
              { id: 'jobs', label: `Cutting Jobs (${jobsList.length}) & Remnants (${remnants.length})`, icon: ClipboardList },
              { id: 'reports', label: 'Wastage & Utilization Reports', icon: Layers },
            ].map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id as MainTab)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium transition-all ${
                    active
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-200 px-2.5 py-1.5 rounded-lg">
              <Ruler className="w-3.5 h-3.5" />
              Precision Engine: mm internal → {displayUnit} ({precision} dec)
            </span>
            <button
              type="button"
              onClick={() => {
                setSettingsDraft(settings);
                setShowSettingsModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            >
              <Settings2 className="w-3.5 h-3.5" />
              Unit & Category Defaults
            </button>
          </div>
        </div>

        {/* ═══════════════════════ TAB 1: OPTIMIZER & PLAN ═══════════════════════ */}
        {activeTab === 'optimizer' && (
          <div className="space-y-5">
            {/* Order & Measurement Setup */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-indigo-600" />
                    Order Setup, Material & Universal Measurement Configuration
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Accepts mixed units & compound strings (`9 ft`, `24 inches`, `2.5 meters`, `4 ft 6 in`, `6&apos; 8&quot;`, `1500 mm`). Zero manual conversion required.
                  </p>
                </div>
                {lastSavedJob && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                      {lastSavedJob.jobNumber} • {lastSavedJob.status}
                    </span>
                    <Link
                      href={`/print/cutting-slip/${lastSavedJob._id}`}
                      target="_blank"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Print Cutting Slip
                    </Link>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Inventory Item / Rod / Track (Optional)
                  </label>
                  <select
                    value={selectedProductId}
                    onChange={(e) => handleSelectProduct(e.target.value)}
                    disabled={loadingResources}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="">-- Custom / Unlinked Material --</option>
                    {products.map((p) => (
                      <option key={p._id} value={p._id}>
                        {p.name} ({p.currentStock} {p.unit})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Material Specification Name
                  </label>
                  <input
                    type="text"
                    value={materialName}
                    onChange={(e) => setMaterialName(e.target.value)}
                    placeholder="e.g. M-Track Concealed Channel"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Customer (Optional)
                  </label>
                  <select
                    value={selectedCustomerId}
                    onChange={(e) => {
                      const cid = e.target.value;
                      setSelectedCustomerId(cid);
                      const c = customers.find((x) => String(x._id) === cid);
                      setCustomerName(c ? c.name : '');
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="">Walk-in / Internal Job</option>
                    {customers.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.name} {c.phone ? `(${c.phone})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Job Date & Order Reference
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="date"
                      value={jobDate}
                      onChange={(e) => setJobDate(e.target.value)}
                      className="w-1/2 px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
                    />
                    <input
                      type="text"
                      value={referenceNo}
                      onChange={(e) => setReferenceNo(e.target.value)}
                      placeholder="Ref / Bill #"
                      className="w-1/2 px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              {/* Measurement Bar */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Display & Default Unit</label>
                  <select
                    value={displayUnit}
                    onChange={(e) => setDisplayUnit(e.target.value as CuttingUnit)}
                    className="w-full px-2.5 py-2 text-sm font-medium border border-slate-200 rounded-lg bg-indigo-50/50 text-indigo-900"
                  >
                    {CUTTING_UNIT_OPTIONS.map((u) => (
                      <option key={u.value} value={u.value}>
                        {u.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Decimal Precision</label>
                  <select
                    value={precision}
                    onChange={(e) => setPrecision(Number(e.target.value))}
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
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Blade / Saw Kerf (mm)</label>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={kerfMm}
                    onChange={(e) => setKerfMm(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>

                <div className="col-span-2 sm:col-span-1 lg:col-span-2">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Reusable Remnant Threshold{' '}
                    <span className="text-[11px] font-normal text-indigo-600">
                      (= {reusableThresholdMm} mm)
                    </span>
                  </label>
                  <input
                    type="text"
                    value={reusableThresholdInput}
                    onChange={(e) => setReusableThresholdInput(e.target.value)}
                    placeholder="e.g. 3 ft or 914.4 mm"
                    className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>

                <div className="flex flex-col justify-end">
                  <label className="flex items-center gap-2 cursor-pointer bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-2 text-xs font-semibold text-emerald-800">
                    <input
                      type="checkbox"
                      checked={prioritizeRemnants}
                      onChange={(e) => setPrioritizeRemnants(e.target.checked)}
                      className="rounded text-emerald-600"
                    />
                    <span>Reuse Remnants 1st</span>
                  </label>
                </div>
              </div>
            </div>

            {/* Dual Input Columns: Stock Sources & Cut Requirements */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* LEFT: Available Stock Pool */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex flex-col justify-between space-y-3">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">1. Available Stock Lengths & Batches</h3>
                      <p className="text-xs text-slate-500">Mix multiple lengths (e.g. 12 ft, 15 ft, 16 ft)</p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {['12 ft', '15 ft', '16 ft'].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => addStockRow(preset)}
                          className="px-2 py-1 text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md"
                        >
                          + {preset}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => addStockRow()}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-indigo-600 text-white rounded-md hover:bg-indigo-700"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Stock
                      </button>
                    </div>
                  </div>

                  {/* Quick Remnants Drawer */}
                  {matchingRemnants.length > 0 && (
                    <div className="bg-emerald-50/70 border border-emerald-200 rounded-lg p-2.5 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                          <Recycle className="w-3.5 h-3.5 text-emerald-600" />
                          Available Reusable Remnants in Inventory ({matchingRemnants.length})
                        </span>
                        {selectedProductId && (
                          <label className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-800 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={autoIncludeProductRemnants}
                              onChange={(e) => setAutoIncludeProductRemnants(e.target.checked)}
                            />
                            Auto-include product remnants
                          </label>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                        {matchingRemnants.slice(0, 12).map((rem) => {
                          const alreadyAdded = stockRows.some((s) => s.cutPieceId === String(rem._id));
                          return (
                            <button
                              key={rem._id}
                              type="button"
                              disabled={alreadyAdded}
                              onClick={() => handleAddRemnantToPool(rem)}
                              className={`text-[11px] px-2 py-1 rounded border font-medium transition ${
                                alreadyAdded
                                  ? 'bg-emerald-200 border-emerald-400 text-emerald-900 cursor-default'
                                  : 'bg-white border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                              }`}
                            >
                              {rem.cutPieceCode} • {fmtLen(rem.lengthMm)} ({rem.fabricName})
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                    {stockRows.map((row, idx) => {
                      const parsed = parseMeasurementToMm(row.rawInput, displayUnit);
                      return (
                        <div
                          key={row.id}
                          className={`grid grid-cols-12 gap-2 items-center p-2 rounded-lg border ${
                            row.sourceType === 'Remnant'
                              ? 'bg-emerald-50/40 border-emerald-200'
                              : 'bg-slate-50/60 border-slate-200'
                          }`}
                        >
                          <div className="col-span-4">
                            <input
                              type="text"
                              value={row.rawInput}
                              onChange={(e) =>
                                setStockRows((prev) =>
                                  prev.map((r, i) => (i === idx ? { ...r, rawInput: e.target.value } : r))
                                )
                              }
                              disabled={row.sourceType === 'Remnant'}
                              placeholder="e.g. 12 ft"
                              className={`w-full px-2.5 py-1.5 text-sm border rounded-md bg-white ${
                                parsed.valid ? 'border-slate-200' : 'border-red-400 bg-red-50'
                              }`}
                            />
                            <div className="text-[10px] mt-0.5 text-slate-500 flex items-center justify-between">
                              <span>
                                {parsed.valid ? `${parsed.mm} mm (${formatMmAsFeetInches(parsed.mm)})` : 'Invalid length'}
                              </span>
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
                              className="w-full px-2 py-1 text-sm border border-slate-200 rounded-md bg-white"
                            />
                          </div>

                          <div className="col-span-5">
                            {row.sourceType === 'Remnant' ? (
                              <div className="text-xs font-semibold text-emerald-700">
                                Remnant: {row.stockCode}
                              </div>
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
                                placeholder="Stock Label / Code"
                                className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-md bg-white"
                              />
                            )}
                          </div>

                          <div className="col-span-1 flex justify-end">
                            <button
                              type="button"
                              onClick={() => setStockRows((prev) => prev.filter((_, i) => i !== idx))}
                              className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                              title="Remove stock entry"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* RIGHT: Customer Required Cut Sizes */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex flex-col justify-between space-y-3">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">2. Required Cut Sizes & Quantities</h3>
                      <p className="text-xs text-slate-500">
                        Enter mixed units directly: <code className="bg-slate-100 px-1 rounded">9 ft</code>,{' '}
                        <code className="bg-slate-100 px-1 rounded">24 in</code>,{' '}
                        <code className="bg-slate-100 px-1 rounded">2.5 m</code>,{' '}
                        <code className="bg-slate-100 px-1 rounded">4 ft 6 in</code>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={addCutRow}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-slate-900 text-white rounded-md hover:bg-slate-800"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Cut Size
                    </button>
                  </div>

                  <div className="space-y-2">
                    {cutRows.map((row, idx) => {
                      const parsed = parseMeasurementToMm(row.rawInput, displayUnit);
                      return (
                        <div
                          key={row.id}
                          className="grid grid-cols-12 gap-2 items-center p-2 rounded-lg border border-slate-200 bg-slate-50/50"
                        >
                          <div className="col-span-5">
                            <input
                              type="text"
                              value={row.rawInput}
                              onChange={(e) =>
                                setCutRows((prev) =>
                                  prev.map((r, i) => (i === idx ? { ...r, rawInput: e.target.value } : r))
                                )
                              }
                              placeholder="e.g. 4 ft 6 in or 1500 mm"
                              className={`w-full px-2.5 py-1.5 text-sm font-medium border rounded-md bg-white ${
                                parsed.valid ? 'border-slate-200' : 'border-red-400 bg-red-50'
                              }`}
                            />
                            <div className="text-[10px] mt-0.5 text-slate-500">
                              {parsed.valid
                                ? `${parsed.mm} mm • ${fmtLen(parsed.mm)}`
                                : 'Invalid measurement syntax'}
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
                              className="w-full px-2 py-1 text-sm border border-slate-200 rounded-md bg-white"
                            />
                          </div>

                          <div className="col-span-4">
                            <label className="block text-[10px] text-slate-500">Tag / Window</label>
                            <input
                              type="text"
                              value={row.label}
                              onChange={(e) =>
                                setCutRows((prev) =>
                                  prev.map((r, i) => (i === idx ? { ...r, label: e.target.value } : r))
                                )
                              }
                              placeholder={`Cut #${idx + 1}`}
                              className="w-full px-2 py-1 text-xs border border-slate-200 rounded-md bg-white"
                            />
                          </div>

                          <div className="col-span-1 flex justify-end">
                            <button
                              type="button"
                              onClick={() => setCutRows((prev) => prev.filter((_, i) => i !== idx))}
                              className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                              title="Remove cut row"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => runPreview(false)}
                    disabled={optimizing}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-60"
                  >
                    {optimizing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                    {isManuallyAdjusted ? 'Regenerate Optimized Plan' : 'Optimize Cutting Plan'}
                  </button>

                  {isManuallyAdjusted && (
                    <span className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-md">
                      Manual Layout Active (Auto-recalculated)
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Optimization Result Summary KPIs */}
            {summary && (
              <>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                  <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
                    <div className="text-xs font-medium text-slate-500">Stock Pieces Used</div>
                    <div className="text-xl font-bold text-slate-900 mt-1">{summary.totalStockPiecesUsed} pcs</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {summary.totalRemnantsReused} remnant(s) • {summary.totalNewStockPieces} new stock
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
                    <div className="text-xs font-medium text-slate-500">Total Cuts Completed</div>
                    <div className="text-xl font-bold text-indigo-700 mt-1">
                      {fmtLen(summary.totalAssignedCutLengthMm)}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {summary.totalCutsCompleted} cuts • {summary.totalAssignedCutLengthMm} mm
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
                    <div className="text-xs font-medium text-slate-500">Blade Kerf Loss</div>
                    <div className="text-xl font-bold text-slate-800 mt-1">
                      {summary.totalKerfLossMm} mm
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {fmtLen(summary.totalKerfLossMm)} total kerf
                    </div>
                  </div>

                  <div className="bg-white border border-emerald-200 rounded-xl p-3.5 shadow-sm">
                    <div className="text-xs font-medium text-emerald-700">Reusable Remnants &amp; Scrap</div>
                    <div className="text-xl font-bold text-emerald-700 mt-1">
                      {fmtLen(summary.totalReusableRemnantMm)}
                    </div>
                    <div className="text-[11px] text-rose-600 font-medium mt-0.5">
                      Scrap (&lt;{fmtLen(reusableThresholdMm)}): {fmtLen(summary.totalScrapMm)}
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
                    <div className="text-xs font-medium text-slate-500">Material Utilization</div>
                    <div className="text-xl font-bold text-emerald-700 mt-1">{summary.utilizationPct}%</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Effective (incl. remnants): {summary.effectiveUtilizationPct}% • Waste: {summary.wastagePct}%
                    </div>
                  </div>
                </div>

                {/* Unfulfilled Warning */}
                {Array.isArray(planResult?.unfulfilledCuts) && planResult.unfulfilledCuts.length > 0 && (
                  <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                    <div>
                      <h4 className="text-sm font-bold text-red-800">
                        Some Cuts Could Not Fit Available Stock Quantities / Lengths
                      </h4>
                      <ul className="text-xs text-red-700 mt-1 space-y-0.5 list-disc list-inside">
                        {planResult.unfulfilledCuts.map((u: any, idx: number) => (
                          <li key={idx}>
                            <strong>{u.label}</strong> ({fmtLen(u.lengthMm)} × {u.quantity}) — {u.reason}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}

                {/* Visual Diagram + Interactive Stock-Wise Cutting Plan Table */}
                <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
                  <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div>
                      <h3 className="text-base font-bold text-slate-900">
                        Stock-Wise Cutting Plan Preview ({planResult.stockPlan.length} Pieces)
                      </h3>
                      <p className="text-xs text-slate-500">
                        Leftover ≥ {fmtLen(reusableThresholdMm)} ({reusableThresholdMm} mm) is automatically saved as Reusable Remnant; shorter leftovers are recorded as Scrap.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={savingJob}
                        onClick={() => handleSaveOrConfirmJob(false)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50"
                      >
                        <Save className="w-3.5 h-3.5" />
                        Save Draft
                      </button>
                      <button
                        type="button"
                        disabled={savingJob || (planResult.unfulfilledCuts?.length || 0) > 0}
                        onClick={() => handleSaveOrConfirmJob(true)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
                      >
                        {savingJob ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        Confirm &amp; Deduct Inventory
                      </button>
                    </div>
                  </div>

                  {/* Visual Stock Bars */}
                  <div className="p-4 space-y-3 bg-slate-50/40 border-b border-slate-100">
                    {planResult.stockPlan.map((piece: any) => {
                      const totalMm = Math.max(1, piece.stockLengthMm);
                      const isRemnantSrc = piece.sourceType === 'Remnant';
                      return (
                        <div
                          key={piece.pieceIndex}
                          className="bg-white border border-slate-200 rounded-lg p-3 space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-slate-900">
                                Piece #{piece.pieceIndex}: {piece.stockCode}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                  isRemnantSrc
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-blue-100 text-blue-800'
                                }`}
                              >
                                {isRemnantSrc ? 'Reused Remnant' : 'New Stock'} • {fmtLen(piece.stockLengthMm)}
                              </span>
                            </div>
                            <div className="flex items-center gap-3 text-slate-600">
                              <span>
                                Cuts: <strong>{piece.cutsCount}</strong> ({fmtLen(piece.totalCutLengthMm)})
                              </span>
                              <span>
                                Kerf: <strong>{piece.kerfLossMm} mm</strong>
                              </span>
                              <span
                                className={`font-semibold px-2 py-0.5 rounded ${
                                  piece.leftoverType === 'Reusable Remnant'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : piece.leftoverType === 'Scrap'
                                    ? 'bg-rose-50 text-rose-700'
                                    : 'bg-slate-100 text-slate-700'
                                }`}
                              >
                                Remaining: {fmtLen(piece.remainingLengthMm)} ({piece.leftoverType})
                              </span>
                            </div>
                          </div>

                          {/* Proportional Bar */}
                          <div className="w-full h-7 bg-slate-100 rounded-md overflow-hidden flex border border-slate-200">
                            {piece.assignedCuts.map((c: any, cIdx: number) => {
                              const pct = Math.max(2, (c.cutLengthMm / totalMm) * 100);
                              const color = CUT_BAR_COLORS[cIdx % CUT_BAR_COLORS.length];
                              const kerfPct =
                                cIdx < piece.assignedCuts.length - 1 && piece.kerfLossMm > 0
                                  ? Math.max(0.3, ((kerfMm || 0) / totalMm) * 100)
                                  : 0;
                              return (
                                <React.Fragment key={c.cutId}>
                                  <div
                                    style={{ width: `${pct}%`, backgroundColor: color }}
                                    className="h-full text-white text-[10px] font-semibold flex items-center justify-center px-1 truncate border-r border-white/30"
                                    title={`${c.label}: ${fmtLen(c.cutLengthMm)} (${c.cutLengthMm} mm)`}
                                  >
                                    {fmtLen(c.cutLengthMm)}
                                  </div>
                                  {kerfPct > 0 && (
                                    <div
                                      style={{ width: `${kerfPct}%` }}
                                      className="h-full bg-slate-900"
                                      title={`Kerf: ${kerfMm} mm`}
                                    />
                                  )}
                                </React.Fragment>
                              );
                            })}
                            {piece.remainingLengthMm > 0 && (
                              <div
                                style={{
                                  width: `${Math.max(1, (piece.remainingLengthMm / totalMm) * 100)}%`,
                                }}
                                className={`h-full text-[10px] font-semibold flex items-center justify-center px-1 truncate ${
                                  piece.leftoverType === 'Reusable Remnant'
                                    ? 'bg-emerald-200 text-emerald-900'
                                    : 'bg-amber-100 text-amber-900'
                                }`}
                                title={`${piece.leftoverType}: ${fmtLen(piece.remainingLengthMm)}`}
                              >
                                {piece.leftoverType === 'Reusable Remnant' ? 'Remnant' : 'Scrap'}: {fmtLen(piece.remainingLengthMm)}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Detailed Cutting Plan Table with Manual Move Controls */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-slate-100 text-slate-700 text-xs uppercase">
                        <tr>
                          <th className="px-4 py-3">Stock Piece</th>
                          <th className="px-4 py-3">Assigned Cut Sizes (Move to Adjust)</th>
                          <th className="px-4 py-3 text-right">Total Cut Length</th>
                          <th className="px-4 py-3 text-right">Kerf Loss</th>
                          <th className="px-4 py-3 text-right">Remaining Length</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {planResult.stockPlan.map((piece: any) => (
                          <tr key={piece.pieceIndex} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3 align-top">
                              <div className="font-bold text-slate-900">
                                #{piece.pieceIndex} — {fmtLen(piece.stockLengthMm)}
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
                                    className="inline-flex items-center gap-1.5 bg-indigo-50 border border-indigo-200 rounded-md px-2 py-1 text-xs"
                                  >
                                    <span className="font-semibold text-indigo-950">
                                      {fmtLen(c.cutLengthMm)}
                                    </span>
                                    <span className="text-indigo-700">({c.label})</span>
                                    {planResult.stockPlan.length > 1 && (
                                      <select
                                        aria-label="Move cut to another stock piece"
                                        value=""
                                        onChange={(e) => {
                                          const targetIdx = Number(e.target.value);
                                          if (targetIdx) handleMoveCutPiece(piece.pieceIndex, c.cutId, targetIdx);
                                        }}
                                        className="ml-1 text-[10px] bg-white border border-indigo-300 rounded px-1 py-0.5 text-slate-700 cursor-pointer"
                                        title="Move this cut to another stock piece"
                                      >
                                        <option value="">⇄ Move</option>
                                        {planResult.stockPlan
                                          .filter((other: any) => other.pieceIndex !== piece.pieceIndex)
                                          .map((other: any) => (
                                            <option key={other.pieceIndex} value={other.pieceIndex}>
                                              → Piece #{other.pieceIndex}
                                            </option>
                                          ))}
                                      </select>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right font-semibold text-slate-900 whitespace-nowrap">
                              {fmtLen(piece.totalCutLengthMm)}
                            </td>
                            <td className="px-4 py-3 text-right text-slate-700 whitespace-nowrap">
                              {piece.kerfLossMm} mm ({Math.max(0, piece.cutsCount - 1)} cuts)
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <div className="font-bold text-slate-900">{fmtLen(piece.remainingLengthMm)}</div>
                              <span
                                className={`inline-block mt-0.5 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                  piece.leftoverType === 'Reusable Remnant'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : piece.leftoverType === 'Scrap'
                                    ? 'bg-rose-100 text-rose-800'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {piece.leftoverType}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* ═══════════════════════ TAB 2: JOBS & REMNANTS ═══════════════════════ */}
        {activeTab === 'jobs' && (
          <div className="space-y-5">
            {/* Cutting Jobs History */}
            <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-base font-bold text-slate-900">Saved &amp; Confirmed Cutting Jobs</h3>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={filterSearch}
                    onChange={(e) => setFilterSearch(e.target.value)}
                    placeholder="Search Job #, Customer, Material..."
                    className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                  />
                  <select
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value)}
                    className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="all">All Statuses</option>
                    <option value="Draft">Draft</option>
                    <option value="Confirmed">Confirmed</option>
                    <option value="Cancelled">Cancelled</option>
                  </select>
                  <button
                    type="button"
                    onClick={loadJobsAndReports}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-slate-900 text-white rounded-lg"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Refresh
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-100 text-slate-700 text-xs uppercase">
                    <tr>
                      <th className="px-4 py-3">Job # &amp; Date</th>
                      <th className="px-4 py-3">Customer / Material</th>
                      <th className="px-4 py-3 text-right">Stock Pieces</th>
                      <th className="px-4 py-3 text-right">Utilization</th>
                      <th className="px-4 py-3 text-right">Remnant / Scrap</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loadingJobs ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                          <Loader2 className="w-5 h-5 animate-spin inline mr-2" />
                          Loading cutting jobs...
                        </td>
                      </tr>
                    ) : jobsList.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                          No cutting jobs recorded yet.
                        </td>
                      </tr>
                    ) : (
                      jobsList.map((j) => {
                        const u = j.displayUnit || 'ft';
                        const p = j.precision ?? 2;
                        return (
                          <tr key={j._id} className="hover:bg-slate-50">
                            <td className="px-4 py-3">
                              <div className="font-bold text-slate-900">{j.jobNumber}</div>
                              <div className="text-xs text-slate-500">{fmtDate(j.jobDate)}</div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-semibold text-slate-900">{j.materialName}</div>
                              <div className="text-xs text-slate-500">
                                {j.customerName || 'Walk-in / Internal'}
                                {j.referenceNo ? ` • Ref: ${j.referenceNo}` : ''}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="font-semibold">{j.summary?.totalStockPiecesUsed || 0} pcs</div>
                              <div className="text-[11px] text-slate-500">
                                {j.summary?.totalRemnantsReused || 0} rem • {j.summary?.totalNewStockPieces || 0} new
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="font-bold text-emerald-700">{j.summary?.utilizationPct || 0}%</div>
                              <div className="text-[11px] text-slate-500">
                                Waste: {j.summary?.wastagePct || 0}%
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right text-xs">
                              <div className="text-emerald-700 font-medium">
                                Rem: {formatMmInUnit(j.summary?.totalReusableRemnantMm || 0, u, p)}
                              </div>
                              <div className="text-rose-600">
                                Scrap: {formatMmInUnit(j.summary?.totalScrapMm || 0, u, p)}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                                  j.status === 'Confirmed'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : j.status === 'Cancelled'
                                    ? 'bg-rose-100 text-rose-800'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {j.status}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => handleLoadJobInOptimizer(j)}
                                className="px-2 py-1 text-xs font-semibold rounded border border-slate-200 hover:bg-slate-100"
                              >
                                Open
                              </button>
                              <Link
                                href={`/print/cutting-slip/${j._id}`}
                                target="_blank"
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold rounded bg-slate-900 text-white hover:bg-slate-800"
                              >
                                <Printer className="w-3 h-3" /> Slip
                              </Link>
                              {j.status === 'Draft' && (
                                <button
                                  type="button"
                                  disabled={actionBusyId === j._id}
                                  onClick={() => handleConfirmExistingDraft(j._id)}
                                  className="px-2 py-1 text-xs font-semibold rounded bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                                >
                                  Confirm
                                </button>
                              )}
                              {j.status !== 'Cancelled' && (
                                <button
                                  type="button"
                                  disabled={actionBusyId === j._id}
                                  onClick={() => handleCancelJob(j._id)}
                                  className="px-2 py-1 text-xs font-semibold rounded border border-rose-200 text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                                >
                                  Cancel
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Active Reusable Remnant Inventory */}
            <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <Recycle className="w-4 h-4 text-emerald-600" />
                    Reusable Remnant / Cut-Piece Inventory ({remnants.length} Available)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Automatically prioritized before consuming new full-length stock in future orders.
                  </p>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-100 text-slate-700 text-xs uppercase">
                    <tr>
                      <th className="px-4 py-3">Cut-Piece Code</th>
                      <th className="px-4 py-3">Material</th>
                      <th className="px-4 py-3">Source Batch / Ref</th>
                      <th className="px-4 py-3 text-right">Available Length</th>
                      <th className="px-4 py-3">Location</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {remnants.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                          No reusable remnants currently in stock.
                        </td>
                      </tr>
                    ) : (
                      remnants.map((r) => (
                        <tr key={r._id} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5 font-bold text-emerald-700">{r.cutPieceCode}</td>
                          <td className="px-4 py-2.5 font-medium text-slate-900">{r.fabricName}</td>
                          <td className="px-4 py-2.5 text-xs text-slate-600">{r.originalBatchNo}</td>
                          <td className="px-4 py-2.5 text-right font-semibold">
                            {fmtLen(r.lengthMm || 0)}{' '}
                            <span className="text-[11px] font-normal text-slate-500">({r.lengthMm} mm)</span>
                          </td>
                          <td className="px-4 py-2.5 text-xs text-slate-600">{r.storageLocation}</td>
                          <td className="px-4 py-2.5">
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800">
                              {r.status}
                            </span>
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

        {/* ═══════════════════════ TAB 3: WASTAGE & UTILIZATION REPORTS ═══════════════════════ */}
        {activeTab === 'reports' && (
          <div className="space-y-5">
            {/* Report Filter & Export Toolbar */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">From Date</label>
                  <input
                    type="date"
                    value={filterFrom}
                    onChange={(e) => setFilterFrom(e.target.value)}
                    className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">To Date</label>
                  <input
                    type="date"
                    value={filterTo}
                    onChange={(e) => setFilterTo(e.target.value)}
                    className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
                <button
                  type="button"
                  onClick={loadJobsAndReports}
                  className="px-3.5 py-1.5 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800"
                >
                  Apply Filters
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleExportReport('excel')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Export Excel
                </button>
                <button
                  type="button"
                  onClick={() => handleExportReport('pdf')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100"
                >
                  <FileText className="w-3.5 h-3.5" /> Export PDF
                </button>
              </div>
            </div>

            {/* Report KPI Cards */}
            {reportData?.summary && (
              <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-3">
                {[
                  { label: 'Stock Consumed', val: fmtLen(reportData.summary.totalStockConsumedMm), sub: `${reportData.summary.totalStockPiecesUsed} pcs` },
                  { label: 'Required Cuts', val: fmtLen(reportData.summary.totalRequiredCutLengthMm), sub: `${reportData.summary.totalJobs} active jobs` },
                  { label: 'Kerf Loss', val: `${reportData.summary.totalKerfLossMm} mm`, sub: fmtLen(reportData.summary.totalKerfLossMm) },
                  { label: 'Reusable Remnants', val: fmtLen(reportData.summary.totalReusableRemnantMm), sub: `${reportData.summary.totalRemnantsReused} reused` },
                  { label: 'Dead Scrap', val: fmtLen(reportData.summary.totalScrapMm), sub: 'Below threshold' },
                  { label: 'Total Wastage', val: fmtLen(reportData.summary.totalWastageMm), sub: 'Kerf + Scrap' },
                  { label: 'Utilization %', val: `${reportData.summary.materialUtilizationPct}%`, sub: `Eff: ${reportData.summary.effectiveUtilizationPct}%`, accent: 'text-emerald-700' },
                  { label: 'Wastage %', val: `${reportData.summary.wastagePct}%`, sub: 'Net loss rate', accent: 'text-rose-700' },
                ].map((c) => (
                  <div key={c.label} className="bg-white border border-slate-200 rounded-xl p-3 shadow-sm">
                    <div className="text-[11px] font-medium text-slate-500">{c.label}</div>
                    <div className={`text-base font-bold mt-1 ${c.accent || 'text-slate-900'}`}>{c.val}</div>
                    <div className="text-[10px] text-slate-500 mt-0.5">{c.sub}</div>
                  </div>
                ))}
              </div>
            )}

            {/* Breakdown Switcher & Table */}
            <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
              <div className="p-3.5 border-b border-slate-100 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setReportSubTab('order-wise')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                    reportSubTab === 'order-wise' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  Order-wise Breakdown ({reportData?.orderWiseBreakdown?.length || 0})
                </button>
                <button
                  type="button"
                  onClick={() => setReportSubTab('stock-wise')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                    reportSubTab === 'stock-wise' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  Stock-wise Breakdown ({reportData?.stockWiseBreakdown?.length || 0})
                </button>
              </div>

              <div className="overflow-x-auto">
                {reportSubTab === 'order-wise' ? (
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-100 text-slate-700 text-xs uppercase">
                      <tr>
                        <th className="px-4 py-3">Job # &amp; Date</th>
                        <th className="px-4 py-3">Customer / Material</th>
                        <th className="px-4 py-3 text-right">Consumed</th>
                        <th className="px-4 py-3 text-right">Cut Length</th>
                        <th className="px-4 py-3 text-right">Kerf Loss</th>
                        <th className="px-4 py-3 text-right">Reusable Remnant</th>
                        <th className="px-4 py-3 text-right">Scrap</th>
                        <th className="px-4 py-3 text-right">Utilization %</th>
                        <th className="px-4 py-3 text-right">Wastage %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(reportData?.orderWiseBreakdown || []).map((r: any) => (
                        <tr key={r._id} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5">
                            <div className="font-bold text-slate-900">{r.jobNumber}</div>
                            <div className="text-xs text-slate-500">{fmtDate(r.jobDate)}</div>
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="font-semibold text-slate-900">{r.customerName}</div>
                            <div className="text-xs text-slate-500">{r.materialName}</div>
                          </td>
                          <td className="px-4 py-2.5 text-right">{fmtLen(r.stockConsumedMm)}</td>
                          <td className="px-4 py-2.5 text-right font-semibold">{fmtLen(r.cutLengthMm)}</td>
                          <td className="px-4 py-2.5 text-right">{r.kerfLossMm} mm</td>
                          <td className="px-4 py-2.5 text-right text-emerald-700 font-medium">
                            {fmtLen(r.reusableRemnantMm)}
                          </td>
                          <td className="px-4 py-2.5 text-right text-rose-600">{fmtLen(r.scrapMm)}</td>
                          <td className="px-4 py-2.5 text-right font-bold text-emerald-700">{r.utilizationPct}%</td>
                          <td className="px-4 py-2.5 text-right font-semibold text-rose-700">{r.wastagePct}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-100 text-slate-700 text-xs uppercase">
                      <tr>
                        <th className="px-4 py-3">Material &amp; Stock Length</th>
                        <th className="px-4 py-3">Source</th>
                        <th className="px-4 py-3 text-right">Pieces Used</th>
                        <th className="px-4 py-3 text-right">Consumed</th>
                        <th className="px-4 py-3 text-right">Cut Length</th>
                        <th className="px-4 py-3 text-right">Kerf Loss</th>
                        <th className="px-4 py-3 text-right">Remnant</th>
                        <th className="px-4 py-3 text-right">Scrap</th>
                        <th className="px-4 py-3 text-right">Utilization %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(reportData?.stockWiseBreakdown || []).map((r: any, idx: number) => (
                        <tr key={idx} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5">
                            <div className="font-bold text-slate-900">{r.materialName}</div>
                            <div className="text-xs text-slate-500">Stock Piece: {fmtLen(r.stockLengthMm)}</div>
                          </td>
                          <td className="px-4 py-2.5 text-xs font-semibold">{r.sourceType}</td>
                          <td className="px-4 py-2.5 text-right font-semibold">{r.piecesUsed}</td>
                          <td className="px-4 py-2.5 text-right">{fmtLen(r.stockConsumedMm)}</td>
                          <td className="px-4 py-2.5 text-right font-semibold">{fmtLen(r.cutLengthMm)}</td>
                          <td className="px-4 py-2.5 text-right">{r.kerfLossMm} mm</td>
                          <td className="px-4 py-2.5 text-right text-emerald-700">{fmtLen(r.reusableRemnantMm)}</td>
                          <td className="px-4 py-2.5 text-right text-rose-600">{fmtLen(r.scrapMm)}</td>
                          <td className="px-4 py-2.5 text-right font-bold text-emerald-700">{r.utilizationPct}%</td>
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

      {/* ═══════════════════════ SETTINGS MODAL ═══════════════════════ */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <ArrowRightLeft className="w-4 h-4 text-indigo-600" />
                Universal Measurement &amp; Category Optimizer Settings
              </h3>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Default Unit</label>
                  <select
                    value={settingsDraft.defaultUnit}
                    onChange={(e) =>
                      setSettingsDraft((s) => ({ ...s, defaultUnit: e.target.value as CuttingUnit }))
                    }
                    className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-lg"
                  >
                    {CUTTING_UNIT_OPTIONS.map((u) => (
                      <option key={u.value} value={u.value}>
                        {u.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Precision</label>
                  <select
                    value={settingsDraft.defaultPrecision}
                    onChange={(e) =>
                      setSettingsDraft((s) => ({ ...s, defaultPrecision: Number(e.target.value) }))
                    }
                    className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-lg"
                  >
                    {[0, 1, 2, 3, 4].map((p) => (
                      <option key={p} value={p}>
                        {p} decimals
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Default Kerf (mm)</label>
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
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Remnant Threshold (mm)</label>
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
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    Default: 914.4 mm (3 ft)
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-100 pt-3 space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase text-slate-700">
                    Category-Specific Default Units &amp; Kerf
                  </h4>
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
                    className="text-xs font-semibold text-indigo-600 hover:underline"
                  >
                    + Add Category Rule
                  </button>
                </div>

                {(settingsDraft.categoryDefaults || []).map((rule, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      placeholder="Category (e.g. TRACK)"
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
                      placeholder="Rem mm"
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
                      className="col-span-1 text-slate-400 hover:text-red-600 flex justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-100 flex justify-end gap-2 bg-slate-50">
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingSettings}
                onClick={handleSaveSettings}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {savingSettings ? 'Saving...' : 'Save Settings'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
