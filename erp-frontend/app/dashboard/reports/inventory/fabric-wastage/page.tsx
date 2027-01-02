'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Topbar from '@/components/layout/Topbar';
import AdvancedInventorySearch, {
  AdvancedInventoryFilterOptions,
  AdvancedInventoryFilterState,
  DEFAULT_ADVANCED_INVENTORY_FILTERS,
} from '@/components/inventory/AdvancedInventorySearch';
import InventoryAnalyticsGraphs from '@/components/inventory/InventoryAnalyticsGraphs';
import {
  CUT_PIECE_CATEGORIES,
  CutPieceUnitSettings,
  DEFAULT_SHADE_CARD,
  DEFAULT_UNIT_SETTINGS,
  ShadeDefinition,
  getAlignedDimensionBlocks,
  getCutPieceWidthHeightInfo,
  getGroupConvertedChips,
  resolveShade,
} from '@/components/inventory/cutPieceConfig';
import {
  AddCutPieceModal,
  CutPieceRowActionModal,
  QuickAddCutPieceModal,
  RackTagPrintModal,
  ShadeBookModal,
  SuppliersMasterModal,
  UnitConverterSettingsModal,
} from '@/components/inventory/CutPieceModals';
import { wastageApi, productsApi, suppliersApi } from '@/lib/erp-api';
import { exportReportExcel, exportReportPDF, fmtINR, fmtDate, ExportColumn, getCachedBusinessProfile } from '@/lib/report-export';
import {
  Scissors,
  Plus,
  FileSpreadsheet,
  FileText,
  Printer,
  Loader2,
  Pencil,
  Trash2,
  X,
  Recycle,
  AlertOctagon,
  Truck,
  Palette,
  SlidersHorizontal,
  MapPin,
  CheckCircle2,
  Hash,
  Layers,
  Ruler,
  IndianRupee,
  Activity,
  Zap,
  LayoutGrid,
  Minus,
  Box,
  AlertTriangle,
} from 'lucide-react';
import toast from 'react-hot-toast';

const WASTAGE_REASONS = [
  'Cutting Margin',
  'Mill Defect / Damage',
  'Wrong Cut',
  'Short End-Piece',
  'Other',
];

type TabView = 'cut-pieces' | 'suppliers' | 'dead' | 'detail' | 'date' | 'fabric' | 'batch' | 'staff';

export default function FabricWastageReportPage() {
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<TabView>('cut-pieces');
  const [entries, setEntries] = useState<any[]>([]);
  const [cutPieces, setCutPieces] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [suppliersList, setSuppliersList] = useState<any[]>([]);
  const [serverFilterOptions, setServerFilterOptions] = useState<any>({});

  // Persistent Settings (MongoDB Business.cutPieceSettings)
  const [unitSettings, setUnitSettings] = useState<CutPieceUnitSettings>(DEFAULT_UNIT_SETTINGS);
  const [customShades, setCustomShades] = useState<ShadeDefinition[]>([]);

  // Cut-Piece / Dead Wastage 12-Field Filters + Quick Swatch Filter
  const [cpFilters, setCpFilters] = useState<AdvancedInventoryFilterState>(DEFAULT_ADVANCED_INVENTORY_FILTERS);
  const [cpShadeFilter, setCpShadeFilter] = useState('ALL');

  // Detailed Wastage Log 12-Field Filters
  const [filters, setFilters] = useState<AdvancedInventoryFilterState>(DEFAULT_ADVANCED_INVENTORY_FILTERS);

  // New Cut-Piece Prototype Modals
  const [showAddCpModal, setShowAddCpModal] = useState(false);
  const [cpPrefill, setCpPrefill] = useState<any>(null);
  const [editingCp, setEditingCp] = useState<any>(null);
  const [quickAddCp, setQuickAddCp] = useState<any>(null);
  const [rowActionState, setRowActionState] = useState<{ item: any | null; mode: 'use' | 'partial' | null }>({
    item: null,
    mode: null,
  });
  const [printTagItem, setPrintTagItem] = useState<any>(null);
  const [showConverterModal, setShowConverterModal] = useState(false);
  const [showSupplierModal, setShowSupplierModal] = useState(false);
  const [showShadeBookModal, setShowShadeBookModal] = useState(false);

  // Legacy Batch-Wastage Record / Edit Modal State
  const [showModal, setShowModal] = useState(false);
  const [editingEntry, setEditingEntry] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [formDate, setFormDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [formProductId, setFormProductId] = useState('');
  const [formBatchNo, setFormBatchNo] = useState('');
  const [entryMode, setEntryMode] = useState<'auto' | 'manual'>('auto');
  const [issuedQty, setIssuedQty] = useState<string>('');
  const [billedQty, setBilledQty] = useState<string>('');
  const [manualWastageQty, setManualWastageQty] = useState<string>('');
  const [autoAnchor, setAutoAnchor] = useState<'billed' | 'wastage'>('wastage');
  const [purchaseRate, setPurchaseRate] = useState<string>('0');
  const [reason, setReason] = useState<string>('Cutting Margin');
  const [remarks, setRemarks] = useState('');
  const [staffName, setStaffName] = useState('');
  const [wastageType, setWastageType] = useState<'Reusable Cut-Piece' | 'Dead Wastage'>('Dead Wastage');
  const [storageLocation, setStorageLocation] = useState('Cut-Piece Rack');

  const shadeCard = useMemo(() => [...DEFAULT_SHADE_CARD, ...customShades], [customShades]);
  const bizProfile = useMemo(() => getCachedBusinessProfile(), []);

  const loadProductsAndSuppliers = useCallback(async () => {
    try {
      const [pRes, sRes] = await Promise.all([
        productsApi.list({ limit: 500 }),
        suppliersApi.list({ limit: 500 }),
      ]);
      setProducts(pRes.data?.products || []);
      setSuppliersList(sRes.data?.suppliers || []);
    } catch {
      // ignore
    }
  }, []);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await wastageApi.report({ groupBy: 'detail', limit: '500' });
      setEntries(res.entries || []);
      setCutPieces(res.cutPieces || []);
      if (res.filterOptions) setServerFilterOptions(res.filterOptions);
      if (res.cutPieceSettings?.unitSettings) {
        const saved = res.cutPieceSettings.unitSettings;
        setUnitSettings({
          cloth: { ...DEFAULT_UNIT_SETTINGS.cloth, ...(saved.cloth || {}) },
          area: { ...DEFAULT_UNIT_SETTINGS.area, ...(saved.area || {}) },
          track: { ...DEFAULT_UNIT_SETTINGS.track, ...(saved.track || {}) },
          cushion: { ...DEFAULT_UNIT_SETTINGS.cushion, ...(saved.cushion || {}) },
        });
      }
      if (Array.isArray(res.cutPieceSettings?.customShades)) {
        setCustomShades(res.cutPieceSettings.customShades);
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to load fabric wastage report');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProductsAndSuppliers();
  }, [loadProductsAndSuppliers]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  // Combine Cut-Pieces and Dead Wastage cleanly for Cut-Piece KPIs & Supplier Breakdown
  const cpMetrics = useMemo(() => {
    const avail = cutPieces.filter((c) => c.status === 'Available' || c.status === 'Partial');
    const used = cutPieces.filter((c) => c.status === 'Consumed');
    const deadCps = cutPieces.filter((c) => c.status === 'Dead Wastage');
    const deadLogs = entries.filter((e) => e.wastageType === 'Dead Wastage');

    const clothItems = avail.filter((i) => i.unit === 'Mtr' || i.unit === 'Meter');
    const areaItems = avail.filter((i) => i.unit === 'Sq.Ft' || i.unit === 'Sqft');
    const trackItems = avail.filter((i) => i.unit === 'R.Ft' || i.unit === 'Feet');
    const cushItems = avail.filter((i) => i.unit === 'Pcs' || i.unit === 'Nos' || i.unit === 'Pieces');

    const sumQty = (arr: any[]) => arr.reduce((s, x) => s + Number(x.remainingLength || 0), 0);
    const cpVal = (x: any) =>
      x.stockValue && x.status === 'Available'
        ? Number(x.stockValue)
        : Math.round(Number(x.remainingLength ?? x.initialLength ?? 0) * Number(x.purchaseRate || 0));

    const reusableVal = avail.reduce((s, x) => s + cpVal(x), 0);
    const deadCpVal = deadCps.reduce(
      (s, x) => s + Number(x.stockValue ?? Number(x.initialLength || 0) * Number(x.purchaseRate || 0)),
      0
    );
    const deadLogVal = deadLogs.reduce((s, e) => s + Number(e.wastageLossValue || 0), 0);

    return {
      clothMtr: sumQty(clothItems),
      clothCount: clothItems.length,
      areaSqft: sumQty(areaItems),
      areaCount: areaItems.length,
      trackRft: sumQty(trackItems),
      trackCount: trackItems.length,
      cushPcs: sumQty(cushItems),
      cushCount: cushItems.length,
      reusableVal,
      availCount: avail.length,
      usedCount: used.length,
      deadVal: Math.round(deadCpVal + deadLogVal),
      deadCount: deadCps.length + deadLogs.length,
    };
  }, [cutPieces, entries]);

  // Unified Dead Wastage rows (CutPiece marked Dead Wastage + FabricWastage Dead Wastage entries)
  const deadWastageRows = useMemo(() => {
    const deadCps = cutPieces
      .filter((c) => c.status === 'Dead Wastage')
      .map((cp) => ({
        _id: cp._id,
        kind: 'cut_piece',
        cutPieceCode: cp.cutPieceCode,
        date: cp.date || cp.createdAt,
        category: cp.category || 'Sofa / Curtain Cloth',
        fabricName: cp.fabricName,
        supplierName: cp.supplierName || '—',
        designNo: cp.designNo || '—',
        originalBatchNo: cp.originalBatchNo || '—',
        shadeCode: cp.shadeCode || 'SH-01',
        clothType: cp.clothType || cp.reason || 'Dead Wastage',
        sizeDisplay: cp.sizeDisplay || `${cp.initialLength} ${cp.unit}`,
        dims: cp.dims,
        storageLocation: cp.storageLocation || 'Scrap',
        remainingLength: cp.initialLength,
        unit: cp.unit || 'Mtr',
        purchaseRate: cp.purchaseRate || 0,
        stockValue: cp.stockValue ?? Math.round((cp.initialLength || 0) * (cp.purchaseRate || 0)),
        status: 'Dead Wastage',
        badges: cp.badges || [],
        raw: cp,
      }));

    const deadLogs = entries
      .filter((e) => e.wastageType === 'Dead Wastage')
      .map((e) => ({
        _id: e._id,
        kind: 'wastage_log',
        cutPieceCode: e.cutPieceCode || `WST-${e._id.toString().slice(-4).toUpperCase()}`,
        date: e.date,
        category: e.category || 'Sofa / Curtain Cloth',
        fabricName: e.fabricName,
        supplierName: e.supplierName || '—',
        designNo: e.design || '—',
        originalBatchNo: e.batchNo || '—',
        shadeCode: e.shadeNo || 'SH-01',
        clothType: `${e.reason || 'Dead Wastage'}${e.remarks ? ` • ${e.remarks}` : ''}`,
        sizeDisplay: `${e.wastageQty} ${e.unit || 'Mtr'} (from ${e.issuedQty})`,
        dims: { mtr: e.wastageQty },
        storageLocation: e.storageLocation || 'Scrap',
        remainingLength: e.wastageQty,
        unit: e.unit || 'Mtr',
        purchaseRate: e.purchaseRate || 0,
        stockValue: Math.round(e.wastageLossValue || 0),
        status: 'Dead Wastage',
        badges: [e.staffName || 'Staff'],
        raw: e,
      }));

    return [...deadCps, ...deadLogs].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [cutPieces, entries]);

  // Dropdown options for Cut-Piece / Dead Wastage 12-Field Search
  const cpFilterOptions: AdvancedInventoryFilterOptions = useMemo(() => {
    const collect = (arr: any[], getter: (x: any) => string, extra: string[] = []) => {
      const s = new Set<string>(extra.filter(Boolean));
      arr.forEach((row) => {
        const v = String(getter(row) || '').trim();
        if (v) s.add(v);
      });
      return Array.from(s).sort((a, b) => a.localeCompare(b));
    };
    const allItems = [...cutPieces, ...deadWastageRows];
    return {
      categories: collect(allItems, (r) => r.category, [...CUT_PIECE_CATEGORIES]),
      colours: collect(allItems, (r) => resolveShade(r.shadeCode, shadeCard).name),
      suppliers: collect(allItems, (r) => r.supplierName, suppliersList.map((s) => s.name)),
      widths: collect(allItems, (r) => r.panno || r.widthPanno),
      reasons: collect(allItems, (r) => r.reason, ['Side Cutting', ...WASTAGE_REASONS]),
      karigars: collect(allItems, (r) => r.karigar || r.staffName, serverFilterOptions.staffNames || []),
    };
  }, [cutPieces, deadWastageRows, suppliersList, serverFilterOptions, shadeCard]);

  // Active shade codes present in Cut-Pieces / Dead Wastage
  const usedShadeCodes = useMemo(() => {
    const s = new Set<string>();
    cutPieces.forEach((c) => c.shadeCode && s.add(c.shadeCode));
    return Array.from(s);
  }, [cutPieces]);

  // Filtered rows for Cut-Piece Inventory OR Dead Wastage Log tabs (Combined 12-Field AND Logic)
  const filteredCutPieceOrDeadRows = useMemo(() => {
    const q = cpFilters.allSearch.trim().toLowerCase();
    const itemQ = cpFilters.itemName.trim().toLowerCase();
    const batchQ = cpFilters.batchNo.trim().toLowerCase();
    const designQ = cpFilters.design.trim().toLowerCase();
    const shadeQ = cpFilters.shadeNo.trim().toLowerCase();
    const minM = cpFilters.minMtrs !== '' ? parseFloat(cpFilters.minMtrs) : null;
    const maxM = cpFilters.maxMtrs !== '' ? parseFloat(cpFilters.maxMtrs) : null;
    const minP = cpFilters.minPrice !== '' ? parseFloat(cpFilters.minPrice) : null;
    const maxP = cpFilters.maxPrice !== '' ? parseFloat(cpFilters.maxPrice) : null;
    const fromD = cpFilters.dateFrom ? new Date(`${cpFilters.dateFrom}T00:00:00.000Z`).getTime() : null;
    const toD = cpFilters.dateTo ? new Date(`${cpFilters.dateTo}T23:59:59.999Z`).getTime() : null;

    const base = tab === 'dead' ? deadWastageRows : cutPieces.filter((c) => c.status !== 'Dead Wastage');

    return base.filter((item) => {
      const sh = resolveShade(item.shadeCode, shadeCard);
      const remQty = Number(item.remainingLength ?? item.initialLength ?? 0);
      const itemRate = Number(item.purchaseRate || 0);
      const pannoVal = String(item.panno || item.widthPanno || '').trim();
      const karigarVal = String(item.karigar || item.staffName || '').trim();

      if (cpFilters.category !== 'All' && (item.category || '') !== cpFilters.category) return false;
      if (cpFilters.supplierName !== 'All' && (item.supplierName || '') !== cpFilters.supplierName) return false;
      if (tab !== 'dead' && cpFilters.wastageType !== 'All') {
        if (cpFilters.wastageType === 'Used' && item.status !== 'Consumed') return false;
        if (cpFilters.wastageType === 'Available' && item.status !== 'Available' && item.status !== 'Partial')
          return false;
        if (cpFilters.wastageType === 'Partial' && item.status !== 'Partial') return false;
      }
      if (cpShadeFilter !== 'ALL' && (item.shadeCode || '') !== cpShadeFilter) return false;
      if (
        itemQ &&
        !String(item.fabricName || '').toLowerCase().includes(itemQ) &&
        !String(item.clothType || '').toLowerCase().includes(itemQ)
      )
        return false;
      if (batchQ && !String(item.originalBatchNo || '').toLowerCase().includes(batchQ)) return false;
      if (cpFilters.colour !== 'All' && sh.name !== cpFilters.colour) return false;
      if (designQ && !String(item.designNo || '').toLowerCase().includes(designQ)) return false;
      if (shadeQ && !`${sh.code} ${sh.name}`.toLowerCase().includes(shadeQ)) return false;
      if (cpFilters.widthPanno !== 'All' && pannoVal !== cpFilters.widthPanno) return false;
      if (cpFilters.reason !== 'All' && String(item.reason || '') !== cpFilters.reason) return false;
      if (cpFilters.karigar !== 'All' && karigarVal !== cpFilters.karigar) return false;
      if (minM !== null && !isNaN(minM) && remQty < minM) return false;
      if (maxM !== null && !isNaN(maxM) && remQty > maxM) return false;
      if (minP !== null && !isNaN(minP) && itemRate < minP) return false;
      if (maxP !== null && !isNaN(maxP) && itemRate > maxP) return false;
      if (fromD !== null || toD !== null) {
        const rowTime = item.date || item.createdAt ? new Date(item.date || item.createdAt).getTime() : 0;
        if (fromD !== null && rowTime < fromD) return false;
        if (toD !== null && rowTime > toD) return false;
      }
      if (q) {
        const hay = [
          item.cutPieceCode,
          item.category,
          item.fabricName,
          item.supplierName,
          item.designNo,
          item.originalBatchNo,
          item.clothType,
          item.storageLocation,
          item.sizeDisplay,
          item.description || '',
          pannoVal,
          item.reason || '',
          karigarVal,
          String(itemRate),
          sh.code,
          sh.name,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tab, cutPieces, deadWastageRows, cpFilters, cpShadeFilter, shadeCard]);

  // Analytics rows synced with active Cut-Piece / Dead Wastage filters
  const cpAnalyticsRows = useMemo(
    () =>
      filteredCutPieceOrDeadRows.map((item) => {
        const sh = resolveShade(item.shadeCode, shadeCard);
        const remQty = Number(item.remainingLength ?? item.initialLength ?? 0);
        const val = Number(item.stockValue ?? Math.round(remQty * Number(item.purchaseRate || 0)));
        return {
          date: item.date || item.createdAt || new Date().toISOString(),
          category: item.category || 'Sofa / Curtain Cloth',
          colour: sh.name,
          widthPanno: item.panno || item.widthPanno || 'Std',
          supplierName: item.supplierName || 'General Mill',
          issuedQty: remQty,
          billedQty: item.status === 'Consumed' ? Number(item.initialLength || remQty) : 0,
          wastageQty: remQty,
          purchaseRate: Number(item.purchaseRate || 0),
          wastageLossValue: val,
          wastageType: item.status === 'Dead Wastage' ? 'Dead Wastage' : 'Reusable Cut-Piece',
          reason: item.reason || 'Side Cutting',
        };
      }),
    [filteredCutPieceOrDeadRows, shadeCard]
  );

  // Supplier-wise Breakdown cards
  const supplierBreakdown = useMemo(() => {
    const map: Record<
      string,
      { name: string; availCount: number; availVal: number; deadCount: number; deadVal: number; totalCount: number }
    > = {};
    const ensure = (n: string) => {
      const key = n || 'Unassigned Supplier';
      if (!map[key]) map[key] = { name: key, availCount: 0, availVal: 0, deadCount: 0, deadVal: 0, totalCount: 0 };
      return map[key];
    };
    cutPieces.forEach((cp) => {
      const s = ensure(cp.supplierName || 'Unassigned Supplier');
      s.totalCount += 1;
      const val = Number(cp.stockValue ?? Math.round(Number(cp.remainingLength || cp.initialLength || 0) * Number(cp.purchaseRate || 0)));
      if (cp.status === 'Available' || cp.status === 'Partial') {
        s.availCount += 1;
        s.availVal += val;
      } else if (cp.status === 'Dead Wastage') {
        s.deadCount += 1;
        s.deadVal += val;
      }
    });
    entries
      .filter((e) => e.wastageType === 'Dead Wastage')
      .forEach((e) => {
        const s = ensure(e.supplierName || 'Unassigned Supplier');
        s.totalCount += 1;
        s.deadCount += 1;
        s.deadVal += Math.round(Number(e.wastageLossValue || 0));
      });

    return Object.values(map).sort((a, b) => b.availVal - a.availVal);
  }, [cutPieces, entries]);

  // ==========================================================================
  // DETAILED WASTAGE LOG FILTERS & KPIs (Existing Wastage Cloth Report)
  // ==========================================================================
  const filterOptions: AdvancedInventoryFilterOptions = useMemo(() => {
    const collect = (arr: any[], getter: (x: any) => string, extra: string[] = []) => {
      const s = new Set<string>(extra.filter(Boolean));
      arr.forEach((row) => {
        const v = String(getter(row) || '').trim();
        if (v) s.add(v);
      });
      return Array.from(s).sort((a, b) => a.localeCompare(b));
    };
    return {
      categories: collect(entries, (r) => r.category, serverFilterOptions.categories || []),
      colours: collect(entries, (r) => r.colour, serverFilterOptions.colours || []),
      suppliers: collect(entries, (r) => r.supplierName, serverFilterOptions.suppliers || []),
      widths: collect(entries, (r) => r.widthPanno, serverFilterOptions.widths || []),
      reasons: collect(entries, (r) => r.reason, serverFilterOptions.reasons || WASTAGE_REASONS),
      karigars: collect(entries, (r) => r.staffName, serverFilterOptions.staffNames || []),
    };
  }, [entries, serverFilterOptions]);

  const filteredEntries = useMemo(() => {
    const q = filters.allSearch.toLowerCase().trim();
    const minM = filters.minMtrs !== '' ? parseFloat(filters.minMtrs) : null;
    const maxM = filters.maxMtrs !== '' ? parseFloat(filters.maxMtrs) : null;
    const minP = filters.minPrice !== '' ? parseFloat(filters.minPrice) : null;
    const maxP = filters.maxPrice !== '' ? parseFloat(filters.maxPrice) : null;
    const fromD = filters.dateFrom ? new Date(`${filters.dateFrom}T00:00:00.000Z`).getTime() : null;
    const toD = filters.dateTo ? new Date(`${filters.dateTo}T23:59:59.999Z`).getTime() : null;

    return entries.filter((row) => {
      if (q) {
        const hay = [
          row.fabricName,
          row.batchNo,
          row.category,
          row.colour,
          row.design,
          row.shadeNo,
          row.supplierName,
          row.widthPanno,
          row.reason,
          row.remarks || '',
          row.staffName,
          row.wastageType,
          row.cutPieceCode || '',
          String(row.purchaseRate || ''),
          fmtDate(row.date),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filters.itemName.trim() && !String(row.fabricName || '').toLowerCase().includes(filters.itemName.toLowerCase().trim()))
        return false;
      if (filters.category !== 'All' && String(row.category || '') !== filters.category) return false;
      if (filters.batchNo.trim() && !String(row.batchNo || '').toLowerCase().includes(filters.batchNo.toLowerCase().trim()))
        return false;
      if (filters.colour !== 'All' && String(row.colour || '') !== filters.colour) return false;
      if (filters.design.trim() && !String(row.design || '').toLowerCase().includes(filters.design.toLowerCase().trim()))
        return false;
      if (filters.shadeNo.trim() && !String(row.shadeNo || '').toLowerCase().includes(filters.shadeNo.toLowerCase().trim()))
        return false;
      if (filters.supplierName !== 'All' && String(row.supplierName || '') !== filters.supplierName) return false;
      if (filters.widthPanno !== 'All' && String(row.widthPanno || '') !== filters.widthPanno) return false;
      if (filters.reason !== 'All' && String(row.reason || '') !== filters.reason) return false;
      if (minM !== null && !isNaN(minM) && Number(row.issuedQty || 0) < minM) return false;
      if (maxM !== null && !isNaN(maxM) && Number(row.issuedQty || 0) > maxM) return false;
      if (minP !== null && !isNaN(minP) && Number(row.purchaseRate || 0) < minP) return false;
      if (maxP !== null && !isNaN(maxP) && Number(row.purchaseRate || 0) > maxP) return false;
      if (filters.karigar !== 'All' && String(row.staffName || '') !== filters.karigar) return false;
      if (fromD !== null || toD !== null) {
        const rowTime = row.date ? new Date(row.date).getTime() : 0;
        if (fromD !== null && rowTime < fromD) return false;
        if (toD !== null && rowTime > toD) return false;
      }
      if (filters.wastageType !== 'All' && row.wastageType !== filters.wastageType) return false;
      return true;
    });
  }, [entries, filters]);

  const wastageLogKpis = useMemo(() => {
    const r2 = (n: number) => Math.round((n || 0) * 100) / 100;
    const totalFabricIssued = filteredEntries.reduce((acc, r) => acc + Number(r.issuedQty || 0), 0);
    const totalBilled = filteredEntries.reduce((acc, r) => acc + Number(r.billedQty || 0), 0);
    const totalWastageQty = filteredEntries.reduce((acc, r) => acc + Number(r.wastageQty || 0), 0);
    const reusableRecordedQty = filteredEntries
      .filter((r) => r.wastageType === 'Reusable Cut-Piece')
      .reduce((acc, r) => acc + Number(r.wastageQty || 0), 0);
    const deadWastageLossValue = filteredEntries
      .filter((r) => r.wastageType === 'Dead Wastage')
      .reduce((acc, r) => acc + Number(r.wastageLossValue ?? Number(r.wastageQty || 0) * Number(r.purchaseRate || 0)), 0);
    const overallWastagePct = totalFabricIssued > 0 ? (totalWastageQty / totalFabricIssued) * 100 : 0;
    return {
      totalFabricIssued: r2(totalFabricIssued),
      totalBilled: r2(totalBilled),
      totalWastageQty: r2(totalWastageQty),
      reusableCutPieceStock: r2(reusableRecordedQty),
      deadWastageLossValue: r2(deadWastageLossValue),
      overallWastagePct: r2(overallWastagePct),
    };
  }, [filteredEntries]);

  const groupedRows = useMemo(() => {
    if (!['date', 'fabric', 'batch', 'staff'].includes(tab)) return [];
    const map: Record<string, any> = {};
    filteredEntries.forEach((r) => {
      const k =
        tab === 'date'
          ? fmtDate(r.date)
          : tab === 'fabric'
          ? r.fabricName || 'Unknown'
          : tab === 'batch'
          ? `${r.batchNo} (${r.fabricName})`
          : r.staffName || 'Staff';
      if (!map[k]) {
        map[k] = { key: k, entriesCount: 0, issuedQty: 0, billedQty: 0, wastageQty: 0, reusableQty: 0, deadQty: 0, deadLossValue: 0 };
      }
      map[k].entriesCount += 1;
      map[k].issuedQty += Number(r.issuedQty || 0);
      map[k].billedQty += Number(r.billedQty || 0);
      map[k].wastageQty += Number(r.wastageQty || 0);
      if (r.wastageType === 'Reusable Cut-Piece') map[k].reusableQty += Number(r.wastageQty || 0);
      else {
        map[k].deadQty += Number(r.wastageQty || 0);
        map[k].deadLossValue += Number(r.wastageLossValue ?? Number(r.wastageQty || 0) * Number(r.purchaseRate || 0));
      }
    });
    const r2 = (n: number) => Math.round((n || 0) * 100) / 100;
    return Object.values(map)
      .map((g: any) => ({
        ...g,
        issuedQty: r2(g.issuedQty),
        billedQty: r2(g.billedQty),
        wastageQty: r2(g.wastageQty),
        wastagePercent: g.issuedQty > 0 ? r2((g.wastageQty / g.issuedQty) * 100) : 0,
        reusableQty: r2(g.reusableQty),
        deadQty: r2(g.deadQty),
        deadLossValue: r2(g.deadLossValue),
      }))
      .sort((a, b) => b.wastageQty - a.wastageQty);
  }, [filteredEntries, tab]);

  // ==========================================================================
  // HANDLERS FOR CUT-PIECE ACTIONS & SETTINGS
  // ==========================================================================
  const handleSaveCutPiece = async (payload: any) => {
    if (editingCp) {
      const res = await wastageApi.updateCutPiece(editingCp._id, payload);
      toast.success(res.message || `Updated ${editingCp.cutPieceCode}`);
    } else {
      const res = await wastageApi.createCutPiece(payload);
      toast.success(res.message || 'Cut-piece saved to inventory');
    }
    await Promise.all([loadReport(), loadProductsAndSuppliers()]);
  };

  const handleTopUpCutPiece = async (id: string, addQty: number) => {
    const res = await wastageApi.topUpCutPiece(id, { addQty });
    toast.success(res.message || 'Quantity added');
    await loadReport();
  };

  const handleConfirmRowAction = async (data: { markUsedInBill?: boolean; usedLength?: number; referenceNo?: string }) => {
    if (!rowActionState.item) return;
    const res = await wastageApi.consumeCutPiece(rowActionState.item._id, data);
    toast.success(res.message || 'Cut-piece updated');
    await Promise.all([loadReport(), loadProductsAndSuppliers()]);
  };

  const handleMoveToDead = async (item: any) => {
    if (!confirm(`Move ${item.cutPieceCode} (${item.fabricName}) to Dead Wastage Log?`)) return;
    try {
      const res = await wastageApi.moveCutPieceToDead(item._id);
      toast.success(res.message || 'Moved to Dead Wastage Log');
      await Promise.all([loadReport(), loadProductsAndSuppliers()]);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to move to Dead Wastage');
    }
  };

  const handleSaveUnitSettings = async (next: CutPieceUnitSettings) => {
    await wastageApi.updateSettings({ unitSettings: next });
    setUnitSettings(next);
    toast.success('Group-Wise Unit Display Settings saved!');
  };

  const handleAddCustomShade = async (shade: ShadeDefinition) => {
    const updatedCustom = [...customShades, shade];
    await wastageApi.updateSettings({ customShades: updatedCustom });
    setCustomShades(updatedCustom);
    toast.success(`Added custom shade ${shade.code} ${shade.name}`);
  };

  const handleAddSupplierFromMaster = async (name: string, city: string) => {
    try {
      await suppliersApi.create({ name, address: { city } });
      toast.success(`Added supplier: ${name}`);
      await loadProductsAndSuppliers();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to add supplier');
    }
  };

  // ==========================================================================
  // EXISTING WASTAGE LOG MODAL HANDLERS
  // ==========================================================================
  const selectedProduct = useMemo(
    () => products.find((p) => p._id === formProductId) || null,
    [products, formProductId]
  );

  const availableBatchesForProduct = useMemo(() => {
    if (!selectedProduct) return [];
    const list = selectedProduct.availableBatches || selectedProduct.batches || [];
    return list.filter(
      (b: any) => (b.currentStock || 0) > 0.0001 || (editingEntry && String(b.batchNo) === String(editingEntry.batchNo))
    );
  }, [selectedProduct, editingEntry]);

  const selectedBatch = useMemo(
    () => availableBatchesForProduct.find((b: any) => String(b.batchNo) === String(formBatchNo)) || null,
    [availableBatchesForProduct, formBatchNo]
  );

  const applyBatchAutoDefaults = (b: any, prod: any, mode: 'auto' | 'manual') => {
    if (!b) {
      setPurchaseRate(String(prod?.purchasePrice || 0));
      setStorageLocation(prod?.location || 'Cut-Piece Rack');
      if (mode === 'auto') {
        setIssuedQty('');
        setBilledQty('');
        setManualWastageQty('');
      }
      return;
    }
    const availStr = String(b.currentStock ?? 0);
    setPurchaseRate(String(b.purchaseRate ?? prod?.purchasePrice ?? 0));
    setStorageLocation(b.rack || b.location || prod?.location || 'Cut-Piece Rack');
    if (mode === 'auto') {
      setIssuedQty(availStr);
      setBilledQty(availStr);
      setManualWastageQty('');
      setAutoAnchor('wastage');
    }
  };

  const handleProductSelect = (pid: string, modeOverride?: 'auto' | 'manual') => {
    const mode = modeOverride || entryMode;
    setFormProductId(pid);
    const prod = products.find((p) => p._id === pid);
    const batches = (prod?.availableBatches || prod?.batches || []).filter((b: any) => (b.currentStock || 0) > 0.0001);
    if (batches.length > 0) {
      const first = batches[0];
      setFormBatchNo(first.batchNo || '');
      applyBatchAutoDefaults(first, prod, mode);
    } else {
      setFormBatchNo('');
      applyBatchAutoDefaults(null, prod, mode);
    }
  };

  const round3 = (n: number) => Math.round((Number(n) || 0) * 1000) / 1000;

  const handleIssuedQtyChange = (val: string) => {
    setIssuedQty(val);
    if (entryMode !== 'auto') return;
    const iss = Math.max(0, Number(val) || 0);
    if (autoAnchor === 'wastage') {
      const wst = Math.max(0, Number(manualWastageQty) || 0);
      setBilledQty(val === '' ? '' : String(Math.max(0, round3(iss - wst))));
    } else {
      const bill = Math.max(0, Number(billedQty) || 0);
      setManualWastageQty(val === '' ? '' : String(Math.max(0, round3(iss - bill))));
    }
  };

  const handleBilledQtyChange = (val: string) => {
    setBilledQty(val);
    if (entryMode !== 'auto') return;
    setAutoAnchor('billed');
    const iss = Math.max(0, Number(issuedQty) || 0);
    const bill = Math.max(0, Number(val) || 0);
    setManualWastageQty(String(Math.max(0, round3(iss - bill))));
  };

  const handleWastageQtyChange = (val: string) => {
    setManualWastageQty(val);
    if (entryMode !== 'auto') return;
    setAutoAnchor('wastage');
    const iss = Math.max(0, Number(issuedQty) || 0);
    const wst = Math.max(0, Number(val) || 0);
    setBilledQty(String(Math.max(0, round3(iss - wst))));
  };

  const liveMetrics = useMemo(() => {
    const iss = Math.max(0, Number(issuedQty) || 0);
    const bill = Math.max(0, Number(billedQty) || 0);
    const rate = Math.max(0, Number(purchaseRate) || 0);
    const typedWst = Number(manualWastageQty);
    const rawWst =
      entryMode === 'auto'
        ? manualWastageQty !== '' && !isNaN(typedWst)
          ? typedWst
          : iss - bill
        : Number(manualWastageQty) || 0;
    const valid =
      entryMode === 'auto' ? iss > 0 && rawWst > 0 && bill >= 0 && rawWst <= iss + 1e-6 : rawWst > 0;
    const wst = Math.max(0, Math.round(rawWst * 1000) / 1000);
    const denom = entryMode === 'auto' ? iss : iss > 0 ? iss : wst;
    const pct = denom > 0 ? Math.round(((wst / denom) * 100) * 100) / 100 : 0;
    const loss = Math.round(wst * rate * 100) / 100;
    return { valid, rawWst, wst, pct, loss };
  }, [entryMode, issuedQty, billedQty, manualWastageQty, purchaseRate]);

  const openEditModal = (entry: any) => {
    setEditingEntry(entry);
    setFormDate(entry.date ? new Date(entry.date).toISOString().split('T')[0] : new Date().toISOString().split('T')[0]);
    setFormProductId(String(entry.productId));
    setFormBatchNo(entry.batchNo || '');
    setEntryMode(entry.entryMode === 'manual' ? 'manual' : 'auto');
    setIssuedQty(String(entry.issuedQty ?? ''));
    setBilledQty(String(entry.billedQty ?? ''));
    setManualWastageQty(String(entry.wastageQty ?? ''));
    setPurchaseRate(String(entry.purchaseRate ?? 0));
    setReason(entry.reason || 'Cutting Margin');
    setRemarks(entry.remarks || '');
    setStaffName(entry.staffName || '');
    setWastageType(entry.wastageType || 'Dead Wastage');
    setStorageLocation(entry.storageLocation || 'Cut-Piece Rack');
    setShowModal(true);
  };

  const handleSaveWastage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formProductId || !formBatchNo) {
      toast.error('Select a Fabric and Batch / Lot Number');
      return;
    }
    if (!liveMetrics.valid || liveMetrics.rawWst < 0 || liveMetrics.wst <= 0) {
      toast.error('Please enter valid quantities resulting in positive wastage');
      return;
    }
    setSaving(true);
    try {
      const matchedBatch = availableBatchesForProduct.find((b: any) => String(b.batchNo) === String(formBatchNo));
      const payload = {
        date: formDate,
        productId: formProductId,
        batchId: matchedBatch?._id || undefined,
        batchNo: formBatchNo,
        entryMode,
        issuedQty: Number(issuedQty) || 0,
        billedQty: Number(billedQty) || 0,
        manualWastageQty: Number(manualWastageQty) || 0,
        purchaseRate: Number(purchaseRate) || 0,
        reason,
        remarks,
        staffName: staffName.trim() || undefined,
        wastageType,
        storageLocation,
      };
      if (editingEntry) {
        await wastageApi.update(editingEntry._id, payload);
        toast.success('Wastage entry updated & batch stock recalculated');
      } else {
        await wastageApi.create(payload);
        toast.success('Wastage recorded & batch stock updated');
      }
      setShowModal(false);
      await Promise.all([loadReport(), loadProductsAndSuppliers()]);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to save wastage entry');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEntry = async (entry: any) => {
    if (
      !confirm(
        `Delete wastage entry for ${entry.fabricName} (${entry.batchNo}) and restore ${entry.wastageQty} ${entry.unit || 'Mtr'} to batch stock?`
      )
    )
      return;
    try {
      await wastageApi.delete(entry._id);
      toast.success('Wastage deleted & batch stock restored');
      await Promise.all([loadReport(), loadProductsAndSuppliers()]);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to delete wastage entry');
    }
  };

  // Export Columns
  const exportCpColumns: ExportColumn[] = [
    { label: 'CP ID', getValue: (r) => r.cutPieceCode },
    { label: 'Date', getValue: (r) => fmtDate(r.date || r.createdAt) },
    { label: 'Category', getValue: (r) => r.category || '-' },
    { label: 'Item Name', getValue: (r) => r.fabricName },
    { label: 'Description', getValue: (r) => r.description || '-' },
    { label: 'Supplier Name', getValue: (r) => r.supplierName || '-' },
    { label: 'Design No', getValue: (r) => r.designNo || '-' },
    { label: 'Batch No', getValue: (r) => r.originalBatchNo || '-' },
    { label: 'Shade', getValue: (r) => `${r.shadeCode || '-'} ${resolveShade(r.shadeCode, shadeCard).name}` },
    { label: 'Width', getValue: (r) => getCutPieceWidthHeightInfo(r).widthMain },
    { label: 'Height / Length', getValue: (r) => getCutPieceWidthHeightInfo(r).heightMain },
    { label: 'Exact Size', getValue: (r) => r.sizeDisplay || `${r.remainingLength} ${r.unit}` },
    {
      label: 'Converted Units',
      getValue: (r) =>
        getGroupConvertedChips(r, unitSettings)
          .map((c) => c.text)
          .join(' | '),
    },
    { label: 'Rack / Godown', getValue: (r) => r.storageLocation || '-' },
    { label: 'Qty', getValue: (r) => Number(r.remainingLength ?? 0).toFixed(2) },
    { label: 'Unit', getValue: (r) => r.unit },
    {
      label: 'Value (INR)',
      getValue: (r) => Number(r.stockValue ?? Math.round((r.remainingLength || 0) * (r.purchaseRate || 0))),
    },
    { label: 'Status', getValue: (r) => (r.billNo ? `${r.status} (Bill: ${r.billNo})` : r.status) },
  ];

  const exportWastageColumns: ExportColumn[] = [
    { label: 'Date', getValue: (r) => fmtDate(r.date) },
    { label: 'Fabric Name', getValue: (r) => r.fabricName },
    { label: 'Category', getValue: (r) => r.category || '-' },
    { label: 'Batch / Lot No', getValue: (r) => r.batchNo },
    { label: 'Supplier', getValue: (r) => r.supplierName || '-' },
    { label: 'Issued (Mtr)', getValue: (r) => r.issuedQty },
    { label: 'Billed (Mtr)', getValue: (r) => r.billedQty },
    { label: 'Wastage (Mtr)', getValue: (r) => r.wastageQty },
    { label: 'Wastage %', getValue: (r) => `${r.wastagePercent}%` },
    { label: 'Rate (Rs/Mtr)', getValue: (r) => r.purchaseRate },
    { label: 'Loss Value (Rs)', getValue: (r) => r.wastageLossValue },
    { label: 'Reason', getValue: (r) => (r.remarks ? `${r.reason} — ${r.remarks}` : r.reason) },
    { label: 'Karigar / Staff', getValue: (r) => r.staffName },
    { label: 'Wastage Type', getValue: (r) => (r.cutPieceCode ? `${r.wastageType} (${r.cutPieceCode})` : r.wastageType) },
  ];

  const isCutPieceMode = tab === 'cut-pieces' || tab === 'suppliers' || tab === 'dead';

  const handleExportExcel = () => {
    if (isCutPieceMode) {
      const exportRows = tab === 'dead' ? filteredCutPieceOrDeadRows : filteredCutPieceOrDeadRows;
      exportReportExcel('JAMCO_CutPiece_Inventory', 'Cut-Piece Inventory', exportCpColumns, exportRows);
    } else {
      exportReportExcel('Fabric_Wastage_Report', 'Wastage', exportWastageColumns, filteredEntries);
    }
  };

  const handleExportPDF = () => {
    if (isCutPieceMode) {
      exportReportPDF(
        'JAMCO_CutPiece_Inventory',
        tab === 'dead' ? 'Dead Wastage Log' : 'Cut-Piece Inventory Report',
        `Reusable Value: ${fmtINR(cpMetrics.reusableVal)} | Dead Loss: ${fmtINR(cpMetrics.deadVal)}`,
        exportCpColumns,
        filteredCutPieceOrDeadRows
      );
    } else {
      exportReportPDF(
        'Fabric_Wastage_Report',
        'Fabric Wastage & Cut-Piece Loss Report',
        `Issued: ${wastageLogKpis.totalFabricIssued} Mtr | Dead Loss: ${fmtINR(wastageLogKpis.deadWastageLossValue)}`,
        exportWastageColumns,
        filteredEntries
      );
    }
  };

  return (
    <div className="flex flex-col min-h-screen bg-[#f4f6fa]">
      <style jsx global>{`
        @media print {
          .thermal-tag-active * {
            visibility: hidden !important;
          }
          .thermal-tag-active #printTagArea,
          .thermal-tag-active #printTagArea * {
            visibility: visible !important;
          }
          .thermal-tag-active #printTagArea {
            position: fixed !important;
            left: 0 !important;
            top: 0 !important;
            width: 4in !important;
            border: 2px solid #0f172a !important;
            box-shadow: none !important;
          }
        }
      `}</style>

      <div className={`print:hidden ${printTagItem ? 'thermal-tag-active' : ''}`}>
        <Topbar title="Wastage & Cut-Piece Inventory" />
      </div>

      <main className={`flex-1 max-w-[1600px] mx-auto w-full p-4 lg:p-6 space-y-5 print:p-0 ${printTagItem ? 'thermal-tag-active' : ''}`}>
        {/* 1. Top Header & Action Toolbar */}
        <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 print:hidden">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-200 text-[#5b46f6] flex items-center justify-center shrink-0 mt-0.5">
              <Scissors className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight">
                Wastage Cloth Report &amp; Cut-Piece Inventory
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                All 8 Home Decor Categories • Supplier Breakdown • Group-Wise Unit Conversion • 4&quot;×2&quot; Thermal Tags
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSupplierModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 text-xs font-semibold shadow-xs cursor-pointer transition"
            >
              <Truck className="w-3.5 h-3.5 text-indigo-600" />
              <span>Suppliers</span>
            </button>
            <button
              type="button"
              onClick={() => setShowShadeBookModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 text-xs font-semibold shadow-xs cursor-pointer transition"
            >
              <Palette className="w-3.5 h-3.5 text-pink-600" />
              <span>Shade Book</span>
            </button>
            <button
              type="button"
              onClick={() => setShowConverterModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 text-xs font-semibold shadow-xs cursor-pointer transition"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-sky-600" />
              <span>Unit Settings</span>
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs cursor-pointer transition"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Export Excel</span>
            </button>
            <button
              type="button"
              onClick={handleExportPDF}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shadow-xs cursor-pointer transition"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>PDF</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold shadow-xs cursor-pointer transition"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingCp(null);
                setCpPrefill(null);
                setShowAddCpModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5b46f6] hover:bg-[#4a36e0] text-white text-xs font-bold shadow-sm cursor-pointer transition"
            >
              <Plus className="w-4 h-4" />
              <span>+ Record Wastage / Add Cut-Piece</span>
            </button>
          </div>
        </section>

        {/* 2. KPI Cards (6 Unit-Separated Cut-Piece KPIs OR Wastage Log KPIs) */}
        {isCutPieceMode ? (
          <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 print:hidden">
            <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <span>Cloth &amp; Lace</span>
                <Scissors className="w-3.5 h-3.5 text-[#5b46f6]" />
              </div>
              <div className="text-lg font-extrabold text-slate-900 mt-1">{cpMetrics.clothMtr.toFixed(2)} Mtr</div>
              <div className="text-[11px] text-slate-500 mt-0.5">{cpMetrics.clothCount} items available</div>
            </div>
            <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <span>Blinds / Foam / Net</span>
                <LayoutGrid className="w-3.5 h-3.5 text-sky-600" />
              </div>
              <div className="text-lg font-extrabold text-slate-900 mt-1">{cpMetrics.areaSqft.toFixed(2)} Sq.Ft</div>
              <div className="text-[11px] text-slate-500 mt-0.5">{cpMetrics.areaCount} items available</div>
            </div>
            <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <span>Tracks / Channels</span>
                <Minus className="w-3.5 h-3.5 text-amber-600" />
              </div>
              <div className="text-lg font-extrabold text-slate-900 mt-1">{cpMetrics.trackRft.toFixed(2)} R.Ft</div>
              <div className="text-[11px] text-slate-500 mt-0.5">{cpMetrics.trackCount} items available</div>
            </div>
            <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <span>Cushions / Pcs</span>
                <Box className="w-3.5 h-3.5 text-pink-600" />
              </div>
              <div className="text-lg font-extrabold text-slate-900 mt-1">{cpMetrics.cushPcs.toFixed(0)} Pcs</div>
              <div className="text-[11px] text-slate-500 mt-0.5">{cpMetrics.cushCount} items available</div>
            </div>
            <div className="bg-emerald-50/70 p-3.5 rounded-2xl border border-emerald-200 shadow-xs">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                <span>Reusable Value</span>
                <IndianRupee className="w-3.5 h-3.5 text-emerald-600" />
              </div>
              <div className="text-lg font-extrabold text-emerald-800 mt-1">{fmtINR(cpMetrics.reusableVal)}</div>
              <div className="text-[11px] text-emerald-700 mt-0.5">
                {cpMetrics.availCount} available • {cpMetrics.usedCount} used
              </div>
            </div>
            <div className="bg-rose-50/70 p-3.5 rounded-2xl border border-rose-200 shadow-xs">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-rose-700">
                <span>Dead Wastage Loss</span>
                <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
              </div>
              <div className="text-lg font-extrabold text-rose-800 mt-1">{fmtINR(cpMetrics.deadVal)}</div>
              <div className="text-[11px] text-rose-700 mt-0.5">{cpMetrics.deadCount} dead items</div>
            </div>
          </section>
        ) : (
          <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 print:hidden">
            <div className="bg-white rounded-xl border border-slate-200/80 shadow-sm p-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">TOTAL FABRIC ISSUED</div>
              <div className="text-xl font-extrabold text-slate-900 mt-1.5">{wastageLogKpis.totalFabricIssued} Mtr</div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200/80 shadow-sm p-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-blue-600">TOTAL BILLED</div>
              <div className="text-xl font-extrabold text-blue-600 mt-1.5">{wastageLogKpis.totalBilled} Mtr</div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200/80 shadow-sm p-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-amber-600">TOTAL WASTAGE</div>
              <div className="text-xl font-extrabold text-amber-600 mt-1.5">{wastageLogKpis.totalWastageQty} Mtr</div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200/80 shadow-sm p-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-600">REUSABLE CUT-PIECE</div>
              <div className="text-xl font-extrabold text-emerald-600 mt-1.5">{wastageLogKpis.reusableCutPieceStock} Mtr</div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200/80 shadow-sm p-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-rose-600">DEAD WASTAGE LOSS</div>
              <div className="text-xl font-extrabold text-rose-600 mt-1.5">{fmtINR(wastageLogKpis.deadWastageLossValue)}</div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200/80 shadow-sm p-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-600">OVERALL WASTAGE %</div>
              <div className="text-xl font-extrabold text-indigo-600 mt-1.5">{wastageLogKpis.overallWastagePct}%</div>
            </div>
          </section>
        )}

        {/* 3. View Tabs & Filters */}
        <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-xs print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="inline-flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl text-xs font-bold">
              {(
                [
                  { id: 'cut-pieces', label: `Cut-Piece Inventory (${cutPieces.filter((c) => c.status !== 'Dead Wastage').length})` },
                  { id: 'suppliers', label: `Supplier-wise Breakdown (${supplierBreakdown.length})` },
                  { id: 'dead', label: `Dead Wastage Log (${deadWastageRows.length})` },
                  { id: 'detail', label: 'Batch Wastage Log' },
                  { id: 'date', label: 'Date-wise' },
                  { id: 'fabric', label: 'Fabric-wise' },
                  { id: 'batch', label: 'Batch-wise' },
                  { id: 'staff', label: 'Staff / Karigar-wise' },
                ] as { id: TabView; label: string }[]
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`px-3 py-1.5 rounded-lg cursor-pointer transition ${
                    tab === t.id ? 'bg-[#5b46f6] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="text-xs font-semibold text-slate-500">
              {tab === 'suppliers'
                ? `${supplierBreakdown.length} active suppliers`
                : isCutPieceMode
                ? `Showing ${filteredCutPieceOrDeadRows.length} records`
                : `Showing ${filteredEntries.length} wastage logs`}
            </div>
          </div>

          {/* Cut-Piece / Dead Wastage 12-Field Filter Bar + Visual Colour Swatch Strip */}
          {(tab === 'cut-pieces' || tab === 'dead') && (
            <>
              <AdvancedInventorySearch
                filters={cpFilters}
                setFilters={(updater) => {
                  setCpFilters(updater);
                  if (typeof updater !== 'function' && updater === DEFAULT_ADVANCED_INVENTORY_FILTERS) {
                    setCpShadeFilter('ALL');
                  }
                }}
                options={cpFilterOptions}
                totalCount={tab === 'dead' ? deadWastageRows.length : cutPieces.filter((c) => c.status !== 'Dead Wastage').length}
                filteredCount={filteredCutPieceOrDeadRows.length}
                showDateAndTypeFilters
                defaultExpanded={false}
                embedded
                typeOptions={
                  tab === 'dead'
                    ? [
                        { value: 'All', label: 'All Types' },
                        { value: 'Dead Wastage', label: 'Dead Wastage' },
                      ]
                    : [
                        { value: 'All', label: 'All Types' },
                        { value: 'Available', label: 'Reusable Cut-Piece (Available)' },
                        { value: 'Partial', label: 'Partial Cut' },
                        { value: 'Used', label: 'Used in Bill' },
                      ]
                }
              />

              {/* Visual Colour Swatch Filter Strip */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mr-1">
                  Colour Swatch:
                </span>
                <button
                  type="button"
                  onClick={() => setCpShadeFilter('ALL')}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer transition ${
                    cpShadeFilter === 'ALL'
                      ? 'bg-[#5b46f6] text-white border-[#5b46f6]'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  All
                </button>
                {usedShadeCodes.map((code) => {
                  const s = resolveShade(code, shadeCard);
                  const active = cpShadeFilter === code;
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setCpShadeFilter(code)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer transition ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <span className="w-2.5 h-2.5 rounded-full border border-slate-300" style={{ background: s.hex }} />
                      <span>{s.code}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </section>

        {/* Live Analytics & Graphs synced with active Cut-Piece / Dead Wastage filters */}
        {(tab === 'cut-pieces' || tab === 'dead') && (
          <div className="print:hidden">
            <InventoryAnalyticsGraphs data={cpAnalyticsRows} defaultOpen={false} mode="cutpiece" />
          </div>
        )}

        {/* 4. CUT-PIECE INVENTORY / DEAD WASTAGE LOG HIGHLIGHTED TABLE */}
        {(tab === 'cut-pieces' || tab === 'dead') && (
          <section className="bg-white rounded-2xl border border-indigo-200/80 shadow-md shadow-indigo-950/5 overflow-hidden">
            <div className="overflow-x-auto max-h-[68vh]">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 z-20">
                  <tr className="bg-gradient-to-r from-[#1e1b4b] via-[#312e81] to-[#1e293b] text-white border-b-2 border-[#5b46f6] text-[10.5px] font-bold uppercase tracking-wider divide-x divide-indigo-400/20 shadow-sm">
                    <th className="py-3 px-2.5 whitespace-nowrap">
                      <div className="flex items-center gap-1">
                        <Hash className="w-3.5 h-3.5 text-indigo-300" />
                        <span>CP ID &amp; Date</span>
                      </div>
                    </th>
                    <th className="py-3 px-2.5 whitespace-nowrap">
                      <div className="flex items-center gap-1">
                        <Layers className="w-3.5 h-3.5 text-indigo-300" />
                        <span>Category &amp; Item</span>
                      </div>
                    </th>
                    <th className="py-3 px-2.5 whitespace-nowrap">
                      <div className="flex items-center gap-1">
                        <Truck className="w-3.5 h-3.5 text-indigo-300" />
                        <span>Supplier &amp; D.No / Batch</span>
                      </div>
                    </th>
                    <th className="py-3 px-2.5 whitespace-nowrap">
                      <div className="flex items-center gap-1">
                        <Palette className="w-3.5 h-3.5 text-pink-300" />
                        <span>Colour Shade &amp; Type</span>
                      </div>
                    </th>
                    <th className="py-3 px-2.5 whitespace-nowrap">
                      <div className="flex items-center gap-1">
                        <Ruler className="w-3.5 h-3.5 text-sky-300" />
                        <span>Exact Size &amp; Converted</span>
                      </div>
                    </th>
                    <th className="py-3 px-2.5 whitespace-nowrap">
                      <div className="flex items-center gap-1">
                        <FileText className="w-3.5 h-3.5 text-teal-300" />
                        <span>Description / Remark</span>
                      </div>
                    </th>
                    <th className="py-3 px-2.5 whitespace-nowrap">
                      <div className="flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-amber-300" />
                        <span>Rack / Godown</span>
                      </div>
                    </th>
                    <th className="py-3 px-2.5 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1">
                        <IndianRupee className="w-3.5 h-3.5 text-emerald-300" />
                        <span>Qty &amp; Value (₹)</span>
                      </div>
                    </th>
                    <th className="py-3 px-2.5 whitespace-nowrap">
                      <div className="flex items-center gap-1">
                        <Activity className="w-3.5 h-3.5 text-indigo-300" />
                        <span>Status</span>
                      </div>
                    </th>
                    <th className="py-3 px-2.5 text-right whitespace-nowrap print:hidden">
                      <div className="flex items-center justify-end gap-1">
                        <Zap className="w-3.5 h-3.5 text-emerald-300" />
                        <span>Actions</span>
                      </div>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {loading ? (
                    <tr>
                      <td colSpan={10} className="py-12 text-center text-slate-400">
                        <Loader2 className="w-5 h-5 animate-spin mx-auto mb-1" />
                        Loading cut-piece inventory...
                      </td>
                    </tr>
                  ) : filteredCutPieceOrDeadRows.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-12 text-center text-slate-400 text-sm font-semibold">
                        No {tab === 'dead' ? 'dead wastage' : 'cut-piece'} records match your current filters.
                      </td>
                    </tr>
                  ) : (
                    filteredCutPieceOrDeadRows.map((item) => {
                      const sh = resolveShade(item.shadeCode, shadeCard);
                      const wh = getCutPieceWidthHeightInfo(item);
                      const dimBlocks = getAlignedDimensionBlocks(item);
                      const statusCls =
                        item.status === 'Available'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : item.status === 'Partial'
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : item.status === 'Consumed'
                          ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200';
                      const chips = getGroupConvertedChips(item, unitSettings);
                      const remQty = Number(item.remainingLength ?? item.initialLength ?? 0);
                      const displayVal = Number(
                        item.status === 'Dead Wastage' || item.status === 'Available'
                          ? item.stockValue ?? Math.round(remQty * Number(item.purchaseRate || 0))
                          : Math.round(remQty * Number(item.purchaseRate || 0))
                      );
                      const canAct = item.kind !== 'wastage_log' && (item.status === 'Available' || item.status === 'Partial');

                      return (
                        <tr key={`${item._id}-${item.kind || 'cp'}`} className="hover:bg-indigo-50/30 transition align-top">
                          <td className="py-3 px-2.5 whitespace-nowrap">
                            <div className="font-extrabold text-[#5b46f6] font-mono text-xs">{item.cutPieceCode}</div>
                            <div className="text-[11px] text-slate-500">{fmtDate(item.date || item.createdAt)}</div>
                          </td>
                          <td className="py-3 px-2.5 min-w-[140px] max-w-[190px]">
                            <span className="inline-block px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-100">
                              {item.category || 'Sofa / Curtain Cloth'}
                            </span>
                            <div className="font-bold text-slate-900 mt-1 text-xs leading-snug">{item.fabricName}</div>
                          </td>
                          <td className="py-3 px-2.5 min-w-[130px] max-w-[180px]">
                            <div className="font-bold text-slate-800 text-xs">{item.supplierName || '—'}</div>
                            <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                              D.No: <span className="font-semibold text-slate-700">{item.designNo || '—'}</span> • Batch:{' '}
                              <span className="font-semibold text-slate-700 font-mono">{item.originalBatchNo || '—'}</span>
                            </div>
                          </td>
                          <td className="py-3 px-2.5 min-w-[125px]">
                            <div className="inline-flex items-center gap-1.5">
                              <span
                                className="w-4 h-4 rounded-md border border-slate-300 shrink-0 shadow-2xs"
                                style={{ background: item.shadeHex || sh.hex }}
                              />
                              <span className="text-xs font-bold text-slate-800">
                                {sh.code} {item.shadeName || sh.name}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">{item.clothType || '—'}</div>
                          </td>
                          <td className="py-3 px-2.5 min-w-[235px]">
                            <div className="inline-flex items-end gap-1.5 flex-nowrap">
                              {dimBlocks.map((b, idx) => (
                                <React.Fragment key={`${b.label}-${idx}`}>
                                  {idx > 0 && <span className="text-slate-400 font-bold text-xs pb-0.5">×</span>}
                                  <div className="flex flex-col items-start leading-tight">
                                    <span className="text-[9px] font-extrabold uppercase tracking-wider text-indigo-600">
                                      {b.label}
                                    </span>
                                    <span className="font-extrabold text-slate-900 whitespace-nowrap text-xs sm:text-sm">
                                      {b.val}
                                    </span>
                                  </div>
                                </React.Fragment>
                              ))}
                              {wh.origRollTag &&
                                item.sizeDisplay &&
                                !item.sizeDisplay.toLowerCase().includes('roll') &&
                                !(Array.isArray(item.badges) && item.badges.some((b: string) => b.startsWith('ORIG'))) && (
                                  <span className="text-[11px] font-semibold text-slate-500 pb-0.5">
                                    {wh.origRollTag}
                                  </span>
                                )}
                            </div>
                            {chips.length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-1.5">
                                {chips.map((ch, idx) => (
                                  <span
                                    key={idx}
                                    className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-bold ${ch.cls}`}
                                  >
                                    {ch.text}
                                  </span>
                                ))}
                              </div>
                            )}
                            {Array.isArray(item.badges) && item.badges.length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-1">
                                {item.badges.map((b: string, i: number) => (
                                  <span
                                    key={i}
                                    className="px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-slate-100 text-slate-600"
                                  >
                                    {b}
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-2.5 min-w-[140px] max-w-[200px]">
                            {item.description ? (
                              <div className="text-xs text-slate-700 leading-snug font-medium">{item.description}</div>
                            ) : (
                              <div className="text-xs text-slate-400 italic">—</div>
                            )}
                            {item.reason && (
                              <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                                {item.reason}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-2.5 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold">
                              <MapPin className="w-3 h-3 text-amber-600" /> {item.storageLocation || '—'}
                            </span>
                          </td>
                          <td className="py-3 px-2.5 text-right whitespace-nowrap">
                            <div className="font-extrabold text-slate-900 text-xs sm:text-sm">
                              {remQty.toFixed(item.unit === 'Pcs' ? 0 : 2)}{' '}
                              <span className="text-[11px] font-semibold text-slate-500">{item.unit}</span>
                            </div>
                            <div className="text-xs font-extrabold text-emerald-700">{fmtINR(displayVal)}</div>
                          </td>
                          <td className="py-3 px-2.5 whitespace-nowrap">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border ${statusCls}`}>
                              ● {item.status === 'Consumed' ? 'Used' : item.status}
                            </span>
                            {item.billNo && <div className="text-[10px] font-bold text-indigo-600 mt-1">Bill: {item.billNo}</div>}
                          </td>
                          <td className="py-3 px-2.5 text-right whitespace-nowrap print:hidden">
                            <div className="inline-flex items-center gap-1">
                              {item.kind !== 'wastage_log' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setQuickAddCp(item)}
                                    title="Top-Up Qty or Add Same Design Cut"
                                    className="inline-flex items-center gap-0.5 px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer transition"
                                  >
                                    <Plus className="w-3 h-3" /> Add
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setCpPrefill(null);
                                      setEditingCp(item);
                                      setShowAddCpModal(true);
                                    }}
                                    title="Edit Cut-Piece Details & Qty"
                                    className="p-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-[#5b46f6] cursor-pointer transition"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setPrintTagItem(item)}
                                    title='Print 4"x2" Rack Sticker'
                                    className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer transition"
                                  >
                                    <Printer className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                              {canAct && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setRowActionState({ item, mode: 'use' })}
                                    title="Mark Used in Bill"
                                    className="p-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 cursor-pointer transition"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setRowActionState({ item, mode: 'partial' })}
                                    title="Partial Cut"
                                    className="p-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 cursor-pointer transition"
                                  >
                                    <Scissors className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleMoveToDead(item)}
                                    title="Move to Dead Wastage"
                                    className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer transition"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                              {item.kind === 'wastage_log' && item.raw && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteEntry(item.raw)}
                                  title="Delete wastage log & restore batch stock"
                                  className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer transition"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* 5. SUPPLIER-WISE BREAKDOWN CARDS TAB */}
        {tab === 'suppliers' && (
          <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {supplierBreakdown.length === 0 ? (
              <div className="col-span-full bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-400">
                No supplier cut-piece records yet.
              </div>
            ) : (
              supplierBreakdown.map((s) => (
                <div key={s.name} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-col justify-between gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-extrabold text-slate-900">{s.name}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{s.totalCount} total cut-piece / wastage records</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setCpFilters((prev) => ({ ...prev, supplierName: s.name }));
                        setTab('cut-pieces');
                        toast.success(`Filtered by supplier: ${s.name}`);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-[#5b46f6] text-xs font-bold cursor-pointer"
                    >
                      View Stock
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-100">
                      <div className="text-[10px] font-bold uppercase text-emerald-700">Reusable Value</div>
                      <div className="text-base font-extrabold text-emerald-800">{fmtINR(s.availVal)}</div>
                      <div className="text-[10px] text-emerald-700">{s.availCount} items</div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-100">
                      <div className="text-[10px] font-bold uppercase text-rose-700">Dead Wastage</div>
                      <div className="text-base font-extrabold text-rose-800">{fmtINR(s.deadVal)}</div>
                      <div className="text-[10px] text-rose-700">{s.deadCount} items</div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </section>
        )}

        {/* 6. BATCH WASTAGE LOG / GROUPED ANALYTICS TABS (Existing 12-Field Search + Recharts Graphs + Table) */}
        {!isCutPieceMode && (
          <>
            <AdvancedInventorySearch
              filters={filters}
              setFilters={setFilters}
              options={filterOptions}
              totalCount={entries.length}
              filteredCount={filteredEntries.length}
              showDateAndTypeFilters
            />

            <InventoryAnalyticsGraphs data={filteredEntries} />

            <div className="bg-white rounded-xl border border-slate-200/80 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                {tab === 'detail' ? (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50/80 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        <th className="py-3 px-3.5">DATE</th>
                        <th className="py-3 px-3.5">FABRIC NAME</th>
                        <th className="py-3 px-3.5">BATCH / LOT NO</th>
                        <th className="py-3 px-3 text-right">ISSUED</th>
                        <th className="py-3 px-3 text-right">BILLED</th>
                        <th className="py-3 px-3 text-right">WASTAGE</th>
                        <th className="py-3 px-3 text-right">WASTAGE %</th>
                        <th className="py-3 px-3 text-right">RATE/MTR</th>
                        <th className="py-3 px-3 text-right">LOSS VALUE</th>
                        <th className="py-3 px-3.5">REASON</th>
                        <th className="py-3 px-3.5">KARIGAR / STAFF</th>
                        <th className="py-3 px-3.5">TYPE</th>
                        <th className="py-3 px-3 text-center print:hidden">ACTION</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {loading ? (
                        <tr>
                          <td colSpan={13} className="p-10 text-center text-slate-400">
                            <Loader2 className="w-5 h-5 animate-spin mx-auto mb-1" />
                            Loading...
                          </td>
                        </tr>
                      ) : filteredEntries.length === 0 ? (
                        <tr>
                          <td colSpan={13} className="py-12 text-center text-slate-400">
                            No fabric wastage records match your filters.
                          </td>
                        </tr>
                      ) : (
                        filteredEntries.map((e) => (
                          <tr key={e._id} className="hover:bg-slate-50/80 transition-colors">
                            <td className="py-3 px-3.5 whitespace-nowrap text-slate-600 font-medium">{fmtDate(e.date)}</td>
                            <td className="py-3 px-3.5 min-w-[230px]">
                              <div className="font-bold text-slate-900">{e.fabricName}</div>
                              <div className="flex flex-wrap items-center gap-1 mt-1">
                                {e.category && (
                                  <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-semibold">
                                    {e.category}
                                  </span>
                                )}
                                {e.colour && (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px]">{e.colour}</span>
                                )}
                                {e.design && (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px]">{e.design}</span>
                                )}
                                {e.shadeNo && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 text-[10px] font-medium">
                                    {e.shadeNo}
                                  </span>
                                )}
                                {e.widthPanno && (
                                  <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-semibold">
                                    W: {e.widthPanno}
                                  </span>
                                )}
                              </div>
                              {e.supplierName && <div className="text-[10px] text-slate-400 mt-0.5">Supplier: {e.supplierName}</div>}
                            </td>
                            <td className="py-3 px-3.5 whitespace-nowrap font-mono text-[11px] font-semibold text-indigo-600">
                              {e.batchNo}
                            </td>
                            <td className="py-3 px-3 text-right font-semibold text-slate-800">{e.issuedQty}</td>
                            <td className="py-3 px-3 text-right text-slate-700">{e.billedQty}</td>
                            <td className="py-3 px-3 text-right font-bold text-amber-600">{e.wastageQty}</td>
                            <td className="py-3 px-3 text-right font-medium text-slate-700">{e.wastagePercent}%</td>
                            <td className="py-3 px-3 text-right text-slate-700">{fmtINR(e.purchaseRate)}</td>
                            <td className="py-3 px-3 text-right font-bold text-rose-600">{fmtINR(e.wastageLossValue)}</td>
                            <td className="py-3 px-3.5 whitespace-nowrap">
                              <div className="font-semibold text-slate-800">{e.reason}</div>
                              {e.remarks && <div className="text-[10px] text-slate-400 uppercase">{e.remarks}</div>}
                            </td>
                            <td className="py-3 px-3.5 whitespace-nowrap font-semibold text-slate-700">{e.staffName}</td>
                            <td className="py-3 px-3.5 whitespace-nowrap">
                              {e.wastageType === 'Reusable Cut-Piece' ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold">
                                  <Recycle className="w-3 h-3" /> Reusable {e.cutPieceCode ? `(${e.cutPieceCode})` : ''}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold">
                                  <AlertOctagon className="w-3 h-3" /> Dead Wastage
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap text-center print:hidden">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditModal(e)}
                                  className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 transition-colors"
                                  title="Edit"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteEntry(e)}
                                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition-colors"
                                  title="Delete"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                ) : (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50/80 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        <th className="py-3 px-4">
                          {tab === 'date' ? 'Date' : tab === 'fabric' ? 'Fabric / Item Name' : tab === 'batch' ? 'Batch (Fabric)' : 'Karigar / Staff'}
                        </th>
                        <th className="py-3 px-4 text-center">Entries</th>
                        <th className="py-3 px-4 text-right">Issued (Mtr)</th>
                        <th className="py-3 px-4 text-right">Billed (Mtr)</th>
                        <th className="py-3 px-4 text-right">Wastage (Mtr)</th>
                        <th className="py-3 px-4 text-right">Wastage %</th>
                        <th className="py-3 px-4 text-right">Reusable (Mtr)</th>
                        <th className="py-3 px-4 text-right">Dead (Mtr)</th>
                        <th className="py-3 px-4 text-right">Dead Loss (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {groupedRows.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-12 text-center text-slate-400">
                            No grouped records match your active filters.
                          </td>
                        </tr>
                      ) : (
                        groupedRows.map((g) => (
                          <tr key={g.key} className="hover:bg-slate-50/70 transition-colors">
                            <td className="py-3 px-4 font-bold text-slate-900">{g.key}</td>
                            <td className="py-3 px-4 text-center">{g.entriesCount}</td>
                            <td className="py-3 px-4 text-right font-semibold">{g.issuedQty}</td>
                            <td className="py-3 px-4 text-right text-blue-600 font-semibold">{g.billedQty}</td>
                            <td className="py-3 px-4 text-right font-bold text-amber-600">{g.wastageQty}</td>
                            <td className="py-3 px-4 text-right">{g.wastagePercent}%</td>
                            <td className="py-3 px-4 text-right text-emerald-700 font-semibold">{g.reusableQty}</td>
                            <td className="py-3 px-4 text-right text-rose-700 font-semibold">{g.deadQty}</td>
                            <td className="py-3 px-4 text-right font-bold text-rose-600">{fmtINR(g.deadLossValue)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </>
        )}
      </main>

      {/* ==================================================================== */}
      {/* ALL CUT-PIECE PROTOTYPE MODALS (Persisted in MongoDB)                */}
      {/* ==================================================================== */}
      <AddCutPieceModal
        open={showAddCpModal}
        onClose={() => {
          setShowAddCpModal(false);
          setCpPrefill(null);
          setEditingCp(null);
        }}
        onSave={handleSaveCutPiece}
        products={products}
        suppliers={suppliersList}
        shadeCard={shadeCard}
        unitSettings={unitSettings}
        onAddCustomShade={handleAddCustomShade}
        prefill={cpPrefill}
        editingItem={editingCp}
      />

      <QuickAddCutPieceModal
        item={quickAddCp}
        onClose={() => setQuickAddCp(null)}
        onTopUp={handleTopUpCutPiece}
        onDuplicateNewCut={(cp) => {
          setEditingCp(null);
          setCpPrefill(cp);
          setShowAddCpModal(true);
        }}
      />

      <CutPieceRowActionModal
        item={rowActionState.item}
        mode={rowActionState.mode}
        onClose={() => setRowActionState({ item: null, mode: null })}
        onConfirm={handleConfirmRowAction}
      />

      <RackTagPrintModal
        item={printTagItem}
        shadeCard={shadeCard}
        unitSettings={unitSettings}
        businessName={bizProfile?.name}
        onClose={() => setPrintTagItem(null)}
      />

      <UnitConverterSettingsModal
        open={showConverterModal}
        unitSettings={unitSettings}
        onSave={handleSaveUnitSettings}
        onClose={() => setShowConverterModal(false)}
      />

      <SuppliersMasterModal
        open={showSupplierModal}
        suppliers={suppliersList}
        cutPieces={cutPieces}
        onAddSupplier={handleAddSupplierFromMaster}
        onClose={() => setShowSupplierModal(false)}
      />

      <ShadeBookModal
        open={showShadeBookModal}
        shadeCard={shadeCard}
        onSelectShade={(code) => {
          setShowShadeBookModal(false);
          setCpShadeFilter(code);
          setTab('cut-pieces');
          toast.success(`Filtered by ${code} ${resolveShade(code, shadeCard).name}`);
        }}
        onClose={() => setShowShadeBookModal(false)}
      />

      {/* Existing Edit Wastage Entry Modal (Preserved for Editing Historical Batch Wastage Logs) */}
      {showModal && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 overflow-y-auto">
          <form onSubmit={handleSaveWastage} className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl overflow-hidden border border-slate-200 my-auto">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="font-bold text-base">{editingEntry ? 'Edit Fabric Wastage Entry' : 'Record Fabric Cutting Wastage'}</h3>
              <button type="button" onClick={() => setShowModal(false)} className="text-slate-300 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-3">
                  <label className="block font-bold uppercase text-slate-600 mb-1">Date</label>
                  <input type="date" required value={formDate} onChange={(e) => setFormDate(e.target.value)} className="erp-input w-full rounded-xl py-2" />
                </div>
                <div className="sm:col-span-4">
                  <label className="block font-bold uppercase text-slate-600 mb-1">Fabric Item *</label>
                  <select
                    required
                    disabled={!!editingEntry}
                    value={formProductId}
                    onChange={(e) => handleProductSelect(e.target.value)}
                    className="erp-input w-full rounded-xl py-2 disabled:bg-slate-100"
                  >
                    <option value="">-- Select Fabric --</option>
                    {products.map((p) => (
                      <option key={p._id} value={p._id}>
                        {p.name} (Stk: {p.currentStock || 0} {p.unit})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-5">
                  <label className="block font-bold uppercase text-slate-600 mb-1">Batch / Lot No *</label>
                  <select
                    required
                    disabled={!!editingEntry}
                    value={formBatchNo}
                    onChange={(e) => {
                      setFormBatchNo(e.target.value);
                      const b = availableBatchesForProduct.find((x: any) => String(x.batchNo) === e.target.value);
                      applyBatchAutoDefaults(b || null, selectedProduct, entryMode);
                    }}
                    className="erp-input w-full rounded-xl py-2 disabled:bg-slate-100 font-mono"
                  >
                    <option value="">-- Select Batch --</option>
                    {availableBatchesForProduct.map((b: any) => (
                      <option key={b._id || b.batchNo} value={b.batchNo}>
                        {b.batchNo} — Avail: {b.currentStock} {selectedProduct?.unit || 'Mtr'}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {selectedBatch && (
                <div className="px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap gap-4 text-[11px] text-slate-700">
                  <span>
                    <strong>Batch:</strong> {selectedBatch.batchNo}
                  </span>
                  <span>
                    <strong>Avail:</strong> {selectedBatch.currentStock} {selectedProduct?.unit || 'Mtr'}
                  </span>
                  <span>
                    <strong>Rate:</strong> {fmtINR(selectedBatch.purchaseRate ?? selectedProduct?.purchasePrice ?? 0)}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-bold uppercase text-slate-600 mb-1">Issued Qty</label>
                  <input type="number" step="0.001" min="0" value={issuedQty} onChange={(e) => handleIssuedQtyChange(e.target.value)} className="erp-input w-full rounded-xl py-2" />
                </div>
                <div>
                  <label className="block font-bold uppercase text-slate-600 mb-1">Billed Qty</label>
                  <input type="number" step="0.001" min="0" value={billedQty} onChange={(e) => handleBilledQtyChange(e.target.value)} className="erp-input w-full rounded-xl py-2" />
                </div>
                <div>
                  <label className="block font-bold uppercase text-slate-600 mb-1">Wastage Qty *</label>
                  <input type="number" step="0.001" min="0.001" required value={manualWastageQty} onChange={(e) => handleWastageQtyChange(e.target.value)} className="erp-input w-full rounded-xl py-2 font-semibold" />
                </div>
                <div>
                  <label className="block font-bold uppercase text-slate-600 mb-1">Purchase Rate (₹)</label>
                  <input type="number" step="0.01" min="0" value={purchaseRate} onChange={(e) => setPurchaseRate(e.target.value)} className="erp-input w-full rounded-xl py-2" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold uppercase text-slate-600 mb-1">Reason *</label>
                  <select value={reason} onChange={(e) => setReason(e.target.value)} className="erp-input w-full rounded-xl py-2">
                    {WASTAGE_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold uppercase text-slate-600 mb-1">Karigar / Staff</label>
                  <input value={staffName} onChange={(e) => setStaffName(e.target.value)} className="erp-input w-full rounded-xl py-2" />
                </div>
                <div>
                  <label className="block font-bold uppercase text-slate-600 mb-1">Storage Location</label>
                  <input value={storageLocation} onChange={(e) => setStorageLocation(e.target.value)} className="erp-input w-full rounded-xl py-2" />
                </div>
              </div>

              <div>
                <label className="block font-bold uppercase text-slate-600 mb-1">Remarks</label>
                <textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} rows={2} className="erp-input w-full rounded-xl py-2" />
              </div>
            </div>
            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600">
                Cancel
              </button>
              <button type="submit" disabled={saving || !liveMetrics.valid} className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-60">
                {saving ? 'Saving...' : 'Update Wastage'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
