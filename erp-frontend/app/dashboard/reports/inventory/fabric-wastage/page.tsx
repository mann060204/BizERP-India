'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Topbar from '@/components/layout/Topbar';
import AdvancedInventorySearch, {
  AdvancedInventoryFilterOptions,
  AdvancedInventoryFilterState,
  DEFAULT_ADVANCED_INVENTORY_FILTERS,
} from '@/components/inventory/AdvancedInventorySearch';
import InventoryAnalyticsGraphs from '@/components/inventory/InventoryAnalyticsGraphs';
import { wastageApi, productsApi } from '@/lib/erp-api';
import { exportReportExcel, exportReportPDF, fmtINR, fmtDate, ExportColumn } from '@/lib/report-export';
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
  Package,
} from 'lucide-react';
import toast from 'react-hot-toast';

const WASTAGE_REASONS = [
  'Cutting Margin',
  'Mill Defect / Damage',
  'Wrong Cut',
  'Short End-Piece',
  'Other',
];

type TabView = 'detail' | 'date' | 'fabric' | 'batch' | 'staff' | 'cut-pieces';

export default function FabricWastageReportPage() {
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<TabView>('detail');
  const [entries, setEntries] = useState<any[]>([]);
  const [cutPieces, setCutPieces] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [serverFilterOptions, setServerFilterOptions] = useState<any>({});

  // Advanced Combined AND + Universal All-Search Filters
  const [filters, setFilters] = useState<AdvancedInventoryFilterState>(DEFAULT_ADVANCED_INVENTORY_FILTERS);

  // Record / Edit Modal State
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

  // Consume Cut-Piece Modal
  const [consumingCp, setConsumingCp] = useState<any>(null);
  const [useLength, setUseLength] = useState('');
  const [useRefNo, setUseRefNo] = useState('');
  const [useNotes, setUseNotes] = useState('');
  const [consuming, setConsuming] = useState(false);

  const loadProducts = useCallback(async () => {
    try {
      const { data } = await productsApi.list({ limit: 500 });
      setProducts(data.products || []);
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
      if (res.filterOptions) {
        setServerFilterOptions(res.filterOptions);
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to load fabric wastage report');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  // Dynamic Dropdown Options from Live Enriched Data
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

  // ==========================================================================
  // CORE FILTERING ENGINE (Combined AND Logic + Universal Search)
  // ==========================================================================
  const filteredEntries = useMemo(() => {
    const q = filters.allSearch.toLowerCase().trim();
    const minM = filters.minMtrs !== '' ? parseFloat(filters.minMtrs) : null;
    const maxM = filters.maxMtrs !== '' ? parseFloat(filters.maxMtrs) : null;
    const minP = filters.minPrice !== '' ? parseFloat(filters.minPrice) : null;
    const maxP = filters.maxPrice !== '' ? parseFloat(filters.maxPrice) : null;
    const fromD = filters.dateFrom ? new Date(`${filters.dateFrom}T00:00:00.000Z`).getTime() : null;
    const toD = filters.dateTo ? new Date(`${filters.dateTo}T23:59:59.999Z`).getTime() : null;

    return entries.filter((row) => {
      // 0. Universal "All Search" across all fields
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

      // 1. Product / Item Name
      if (filters.itemName.trim() && !String(row.fabricName || '').toLowerCase().includes(filters.itemName.toLowerCase().trim())) {
        return false;
      }
      // 2. Category
      if (filters.category !== 'All' && String(row.category || '') !== filters.category) return false;
      // 3. Batch / Lot No
      if (filters.batchNo.trim() && !String(row.batchNo || '').toLowerCase().includes(filters.batchNo.toLowerCase().trim())) {
        return false;
      }
      // 4. Colour
      if (filters.colour !== 'All' && String(row.colour || '') !== filters.colour) return false;
      // 5. Design
      if (filters.design.trim() && !String(row.design || '').toLowerCase().includes(filters.design.toLowerCase().trim())) {
        return false;
      }
      // 6. Shade No
      if (filters.shadeNo.trim() && !String(row.shadeNo || '').toLowerCase().includes(filters.shadeNo.toLowerCase().trim())) {
        return false;
      }
      // 7. Supplier Name
      if (filters.supplierName !== 'All' && String(row.supplierName || '') !== filters.supplierName) return false;
      // 8. Width / Panno
      if (filters.widthPanno !== 'All' && String(row.widthPanno || '') !== filters.widthPanno) return false;
      // 9. Reason
      if (filters.reason !== 'All' && String(row.reason || '') !== filters.reason) return false;
      // 10. Meters Range (Issued Mtrs)
      if (minM !== null && !isNaN(minM) && Number(row.issuedQty || 0) < minM) return false;
      if (maxM !== null && !isNaN(maxM) && Number(row.issuedQty || 0) > maxM) return false;
      // 11. Price / Rate Range
      if (minP !== null && !isNaN(minP) && Number(row.purchaseRate || 0) < minP) return false;
      if (maxP !== null && !isNaN(maxP) && Number(row.purchaseRate || 0) > maxP) return false;
      // 12. Karigar / Staff
      if (filters.karigar !== 'All' && String(row.staffName || '') !== filters.karigar) return false;

      // Optional Date Range & Wastage Type
      if (fromD !== null || toD !== null) {
        const rowTime = row.date ? new Date(row.date).getTime() : 0;
        if (fromD !== null && rowTime < fromD) return false;
        if (toD !== null && rowTime > toD) return false;
      }
      if (filters.wastageType !== 'All' && row.wastageType !== filters.wastageType) return false;

      return true;
    });
  }, [entries, filters]);

  // Cut-Piece Inventory tab respects relevant active filters
  const filteredCutPieces = useMemo(() => {
    const q = filters.allSearch.toLowerCase().trim();
    const minP = filters.minPrice !== '' ? parseFloat(filters.minPrice) : null;
    const maxP = filters.maxPrice !== '' ? parseFloat(filters.maxPrice) : null;
    return cutPieces.filter((cp) => {
      if (q) {
        const hay = [
          cp.cutPieceCode,
          cp.fabricName,
          cp.originalBatchNo,
          cp.category,
          cp.colour,
          cp.design,
          cp.shadeNo,
          cp.supplierName,
          cp.widthPanno,
          cp.storageLocation,
          cp.status,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filters.itemName.trim() && !String(cp.fabricName || '').toLowerCase().includes(filters.itemName.toLowerCase().trim())) {
        return false;
      }
      if (filters.category !== 'All' && String(cp.category || '') !== filters.category) return false;
      if (filters.batchNo.trim() && !String(cp.originalBatchNo || '').toLowerCase().includes(filters.batchNo.toLowerCase().trim())) {
        return false;
      }
      if (filters.colour !== 'All' && String(cp.colour || '') !== filters.colour) return false;
      if (filters.design.trim() && !String(cp.design || '').toLowerCase().includes(filters.design.toLowerCase().trim())) {
        return false;
      }
      if (filters.shadeNo.trim() && !String(cp.shadeNo || '').toLowerCase().includes(filters.shadeNo.toLowerCase().trim())) {
        return false;
      }
      if (filters.supplierName !== 'All' && String(cp.supplierName || '') !== filters.supplierName) return false;
      if (filters.widthPanno !== 'All' && String(cp.widthPanno || '') !== filters.widthPanno) return false;
      if (minP !== null && !isNaN(minP) && Number(cp.purchaseRate || 0) < minP) return false;
      if (maxP !== null && !isNaN(maxP) && Number(cp.purchaseRate || 0) > maxP) return false;
      return true;
    });
  }, [cutPieces, filters]);

  // ==========================================================================
  // LIVE SUMMARY KPIs (Recalculated from filteredEntries + live-synced Cut-Piece Stock)
  // ==========================================================================
  const kpis = useMemo(() => {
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

    // Show filtered reusable remaining length from cut-pieces when matching, or recorded reusable meters when filtered down
    const activeCpStock = filteredCutPieces
      .filter((cp) => Number(cp.remainingLength || 0) > 0)
      .reduce((acc, cp) => acc + Number(cp.remainingLength || 0), 0);
    const hasNarrowFilter =
      filters.reason !== 'All' ||
      filters.karigar !== 'All' ||
      filters.minMtrs !== '' ||
      filters.maxMtrs !== '' ||
      filters.dateFrom !== '' ||
      filters.dateTo !== '' ||
      filters.wastageType !== 'All';

    return {
      totalFabricIssued: r2(totalFabricIssued),
      totalBilled: r2(totalBilled),
      totalWastageQty: r2(totalWastageQty),
      reusableCutPieceStock: r2(hasNarrowFilter ? reusableRecordedQty : activeCpStock || reusableRecordedQty),
      deadWastageLossValue: r2(deadWastageLossValue),
      overallWastagePct: r2(overallWastagePct),
    };
  }, [filteredEntries, filteredCutPieces, filters]);

  // Live Grouped Aggregates (Date / Fabric / Batch / Staff) synced to filteredEntries
  const groupedRows = useMemo(() => {
    if (tab === 'detail' || tab === 'cut-pieces') return [];
    const map: Record<
      string,
      {
        key: string;
        entriesCount: number;
        issuedQty: number;
        billedQty: number;
        wastageQty: number;
        reusableQty: number;
        deadQty: number;
        deadLossValue: number;
      }
    > = {};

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
        map[k] = {
          key: k,
          entriesCount: 0,
          issuedQty: 0,
          billedQty: 0,
          wastageQty: 0,
          reusableQty: 0,
          deadQty: 0,
          deadLossValue: 0,
        };
      }
      map[k].entriesCount += 1;
      map[k].issuedQty += Number(r.issuedQty || 0);
      map[k].billedQty += Number(r.billedQty || 0);
      map[k].wastageQty += Number(r.wastageQty || 0);
      if (r.wastageType === 'Reusable Cut-Piece') {
        map[k].reusableQty += Number(r.wastageQty || 0);
      } else {
        map[k].deadQty += Number(r.wastageQty || 0);
        map[k].deadLossValue += Number(r.wastageLossValue ?? Number(r.wastageQty || 0) * Number(r.purchaseRate || 0));
      }
    });

    const r2 = (n: number) => Math.round((n || 0) * 100) / 100;
    return Object.values(map)
      .map((g) => ({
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

  const analyticsRows = useMemo(() => {
    if (tab === 'cut-pieces') {
      return filteredEntries.filter((r) => r.wastageType === 'Reusable Cut-Piece');
    }
    return filteredEntries;
  }, [filteredEntries, tab]);

  // Existing Modal Helpers (Batch selection, Auto/Manual mode)
  const selectedProduct = useMemo(
    () => products.find((p) => p._id === formProductId) || null,
    [products, formProductId]
  );

  const availableBatchesForProduct = useMemo(() => {
    if (!selectedProduct) return [];
    const list = selectedProduct.availableBatches || selectedProduct.batches || [];
    return list.filter((b: any) => (b.currentStock || 0) > 0.0001 || (editingEntry && String(b.batchNo) === String(editingEntry.batchNo)));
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

  const handleBatchSelect = (bNo: string) => {
    setFormBatchNo(bNo);
    const b = availableBatchesForProduct.find((x: any) => String(x.batchNo) === bNo);
    applyBatchAutoDefaults(b || null, selectedProduct, entryMode);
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

  const handleEntryModeChange = (mode: 'auto' | 'manual') => {
    setEntryMode(mode);
    if (mode === 'auto') {
      if (selectedBatch) {
        applyBatchAutoDefaults(selectedBatch, selectedProduct, 'auto');
      }
    } else if (!editingEntry) {
      setIssuedQty('');
      setBilledQty('');
      setManualWastageQty('');
    }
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
      entryMode === 'auto'
        ? iss > 0 && rawWst > 0 && bill >= 0 && rawWst <= iss + 1e-6
        : rawWst > 0;
    const wst = Math.max(0, Math.round(rawWst * 1000) / 1000);
    const denom = entryMode === 'auto' ? iss : iss > 0 ? iss : wst;
    const pct = denom > 0 ? Math.round(((wst / denom) * 100) * 100) / 100 : 0;
    const loss = Math.round(wst * rate * 100) / 100;
    return { valid, rawWst, wst, pct, loss };
  }, [entryMode, issuedQty, billedQty, manualWastageQty, purchaseRate]);

  const openCreateModal = () => {
    setEditingEntry(null);
    setFormDate(new Date().toISOString().split('T')[0]);
    setEntryMode('auto');
    setReason('Cutting Margin');
    setRemarks('');
    setStaffName('');
    setWastageType('Dead Wastage');
    const firstProd = products.find((p) => (p.availableBatches || p.batches || []).some((b: any) => (b.currentStock || 0) > 0.0001)) || products[0];
    if (firstProd) {
      handleProductSelect(firstProd._id, 'auto');
    } else {
      setFormProductId('');
      setFormBatchNo('');
      setPurchaseRate('0');
      setIssuedQty('');
      setBilledQty('');
      setManualWastageQty('');
    }
    setShowModal(true);
  };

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
      toast.error('Please enter valid non-negative quantities resulting in positive wastage');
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
      await Promise.all([loadReport(), loadProducts()]);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to save wastage entry');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEntry = async (entry: any) => {
    if (!confirm(`Delete wastage entry for ${entry.fabricName} (${entry.batchNo}) and restore ${entry.wastageQty} ${entry.unit || 'Mtr'} to batch stock?`)) return;
    try {
      await wastageApi.delete(entry._id);
      toast.success('Wastage deleted & batch stock restored');
      await Promise.all([loadReport(), loadProducts()]);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to delete wastage entry');
    }
  };

  const handleConsumeCutPiece = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consumingCp) return;
    setConsuming(true);
    try {
      const res = await wastageApi.consumeCutPiece(consumingCp._id, {
        usedLength: Number(useLength) || 0,
        referenceNo: useRefNo,
        notes: useNotes,
      });
      toast.success(res.message || 'Cut-piece stock updated');
      setConsumingCp(null);
      await loadReport();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to update cut-piece');
    } finally {
      setConsuming(false);
    }
  };

  const exportDetailColumns: ExportColumn[] = [
    { label: 'Date', getValue: (r) => fmtDate(r.date) },
    { label: 'Fabric Name', getValue: (r) => r.fabricName },
    { label: 'Category', getValue: (r) => r.category || '-' },
    { label: 'Batch / Lot No', getValue: (r) => r.batchNo },
    { label: 'Colour', getValue: (r) => r.colour || '-' },
    { label: 'Design', getValue: (r) => r.design || '-' },
    { label: 'Shade No', getValue: (r) => r.shadeNo || '-' },
    { label: 'Supplier', getValue: (r) => r.supplierName || '-' },
    { label: 'Width / Panno', getValue: (r) => r.widthPanno || '-' },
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

  const rowsForExport = tab === 'cut-pieces' ? filteredEntries.filter((r) => r.wastageType === 'Reusable Cut-Piece') : filteredEntries;

  return (
    <div className="flex flex-col min-h-screen bg-[#f4f6fa]">
      <div className="print:hidden">
        <Topbar title="Fabric Wastage & Cut-Piece Loss" />
      </div>

      <main className="flex-1 max-w-[1600px] mx-auto w-full p-4 lg:p-6 space-y-5 print:p-0">
        {/* 1. Top Action Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-100 text-rose-600 flex items-center justify-center shrink-0 mt-0.5">
              <Scissors className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight">
                Wastage Cloth Report &amp; Cut-Piece Inventory
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Track cutting loss, mill defects &amp; batch stock transfers into reusable cut-piece inventory.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> Record Wastage
            </button>
            <button
              type="button"
              onClick={() => exportReportExcel('Fabric_Wastage_Report', 'Wastage', exportDetailColumns, rowsForExport)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm transition-colors"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
            </button>
            <button
              type="button"
              onClick={() =>
                exportReportPDF(
                  'Fabric_Wastage_Report',
                  'Fabric Wastage & Cut-Piece Loss Report',
                  `Issued: ${kpis.totalFabricIssued} Mtr | Dead Loss: Rs. ${kpis.deadWastageLossValue} | Records: ${rowsForExport.length}`,
                  exportDetailColumns,
                  rowsForExport
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shadow-sm transition-colors"
            >
              <FileText className="w-3.5 h-3.5" /> PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold shadow-sm transition-colors"
            >
              <Printer className="w-3.5 h-3.5" /> Print
            </button>
          </div>
        </div>

        {/* 2. Live Summary KPI Cards (6 Cards in a Row) */}
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          <div className="bg-white rounded-xl border border-slate-200/80 shadow-sm p-4">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">TOTAL FABRIC ISSUED</div>
            <div className="text-xl font-extrabold text-slate-900 mt-1.5">{kpis.totalFabricIssued} Mtr</div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200/80 shadow-sm p-4">
            <div className="text-[10px] font-bold uppercase tracking-wider text-blue-600">TOTAL BILLED</div>
            <div className="text-xl font-extrabold text-blue-600 mt-1.5">{kpis.totalBilled} Mtr</div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200/80 shadow-sm p-4">
            <div className="text-[10px] font-bold uppercase tracking-wider text-amber-600">TOTAL WASTAGE</div>
            <div className="text-xl font-extrabold text-amber-600 mt-1.5">{kpis.totalWastageQty} Mtr</div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200/80 shadow-sm p-4">
            <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-600">REUSABLE CUT-PIECE</div>
            <div className="text-xl font-extrabold text-emerald-600 mt-1.5">{kpis.reusableCutPieceStock} Mtr</div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200/80 shadow-sm p-4">
            <div className="text-[10px] font-bold uppercase tracking-wider text-rose-600">DEAD WASTAGE LOSS</div>
            <div className="text-xl font-extrabold text-rose-600 mt-1.5">{fmtINR(kpis.deadWastageLossValue)}</div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200/80 shadow-sm p-4">
            <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-600">OVERALL WASTAGE %</div>
            <div className="text-xl font-extrabold text-indigo-600 mt-1.5">{kpis.overallWastagePct}%</div>
          </div>
        </div>

        {/* 3. View Tabs */}
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {[
            { key: 'detail', label: 'Detailed Log' },
            { key: 'date', label: 'Date-wise' },
            { key: 'fabric', label: 'Fabric-wise' },
            { key: 'batch', label: 'Batch-wise' },
            { key: 'staff', label: 'Staff / Karigar-wise' },
            { key: 'cut-pieces', label: `Cut-Piece Inventory (${filteredCutPieces.filter((c) => c.remainingLength > 0).length})` },
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key as TabView)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                tab === t.key
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* 4. Reusable AdvancedInventorySearch Card */}
        <AdvancedInventorySearch
          filters={filters}
          setFilters={setFilters}
          options={filterOptions}
          totalCount={tab === 'cut-pieces' ? cutPieces.length : entries.length}
          filteredCount={tab === 'cut-pieces' ? filteredCutPieces.length : filteredEntries.length}
          showDateAndTypeFilters={tab !== 'cut-pieces'}
        />

        {/* 5. Collapsible Analytics & Graphs Section */}
        <InventoryAnalyticsGraphs data={analyticsRows} />

        {/* 6. Data Table */}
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
                        No fabric wastage or cut-piece records match your current filters.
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
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px]">
                                {e.colour}
                              </span>
                            )}
                            {e.design && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px]">
                                {e.design}
                              </span>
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
                          {e.supplierName && (
                            <div className="text-[10px] text-slate-400 mt-0.5">Supplier: {e.supplierName}</div>
                          )}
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
            ) : tab === 'cut-pieces' ? (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4">Cut-Piece ID</th>
                    <th className="py-3 px-4">Fabric Name</th>
                    <th className="py-3 px-4">Original Batch</th>
                    <th className="py-3 px-4 text-right">Initial Length</th>
                    <th className="py-3 px-4 text-right">Remaining Length</th>
                    <th className="py-3 px-4 text-right">Rate/Mtr</th>
                    <th className="py-3 px-4">Location</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-4 text-center print:hidden">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredCutPieces.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-12 text-center text-slate-400">
                        No reusable cut-pieces match your filters.
                      </td>
                    </tr>
                  ) : (
                    filteredCutPieces.map((cp) => (
                      <tr key={cp._id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 font-mono font-bold text-indigo-700">{cp.cutPieceCode}</td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{cp.fabricName}</div>
                          {(cp.category || cp.colour || cp.widthPanno) && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {cp.category && (
                                <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-semibold">
                                  {cp.category}
                                </span>
                              )}
                              {cp.colour && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px]">
                                  {cp.colour}
                                </span>
                              )}
                              {cp.widthPanno && (
                                <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-semibold">
                                  W: {cp.widthPanno}
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-600">{cp.originalBatchNo}</td>
                        <td className="py-3 px-4 text-right">
                          {cp.initialLength} {cp.unit}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-emerald-700">
                          {cp.remainingLength} {cp.unit}
                        </td>
                        <td className="py-3 px-4 text-right">{fmtINR(cp.purchaseRate)}</td>
                        <td className="py-3 px-4">{cp.storageLocation || 'Cut-Piece Rack'}</td>
                        <td className="py-3 px-4 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              cp.status === 'Consumed'
                                ? 'bg-slate-100 text-slate-500 border-slate-200'
                                : cp.status === 'Partial'
                                ? 'bg-amber-50 text-amber-700 border-amber-200'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            }`}
                          >
                            {cp.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center print:hidden">
                          {cp.remainingLength > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setConsumingCp(cp);
                                setUseLength(String(cp.remainingLength));
                                setUseRefNo('');
                                setUseNotes('');
                              }}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1"
                            >
                              <Package className="w-3 h-3" /> Use / Sell
                            </button>
                          )}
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
                      {tab === 'date'
                        ? 'Date'
                        : tab === 'fabric'
                        ? 'Fabric / Item Name'
                        : tab === 'batch'
                        ? 'Batch (Fabric)'
                        : 'Karigar / Staff'}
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
      </main>

      {/* Record / Edit Wastage Modal */}
      {showModal && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveWastage}
            className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl overflow-hidden border border-slate-200 my-auto"
          >
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="font-bold text-base">
                {editingEntry ? 'Edit Fabric Wastage Entry' : 'Record Fabric Cutting Wastage'}
              </h3>
              <button type="button" onClick={() => setShowModal(false)} className="text-slate-300 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-3">
                  <label className="block font-bold uppercase text-slate-600 mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="erp-input w-full rounded-xl py-2"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="block font-bold uppercase text-slate-600 mb-1">Fabric Item *</label>
                  <select
                    required
                    disabled={!!editingEntry}
                    data-searchable-select="true"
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
                    data-searchable-select="true"
                    value={formBatchNo}
                    onChange={(e) => handleBatchSelect(e.target.value)}
                    className="erp-input w-full rounded-xl py-2 disabled:bg-slate-100 font-mono"
                  >
                    <option value="">-- Select Batch --</option>
                    {availableBatchesForProduct.map((b: any) => (
                      <option key={b._id || b.batchNo} value={b.batchNo}>
                        {b.batchNo} — Avail: {b.currentStock} {selectedProduct?.unit || 'Mtr'}
                        {b.shadeNo ? ` • Shade: ${b.shadeNo}` : ''}
                        {b.designNo ? ` • D.No: ${b.designNo}` : ''}
                        {b.shadeCode ? ` • Colour: ${b.shadeCode}` : ''}
                        {b.rack ? ` • Rack: ${b.rack}` : ''}
                        {b.location ? ` • Loc: ${b.location}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {selectedBatch && (
                <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-700">
                  <span>
                    <strong className="text-slate-900">Batch:</strong>{' '}
                    <span className="font-mono font-bold text-indigo-700">{selectedBatch.batchNo}</span>
                  </span>
                  <span>
                    <strong className="text-slate-900">Avail Qty:</strong>{' '}
                    <span className="font-bold text-emerald-700">
                      {selectedBatch.currentStock} {selectedProduct?.unit || 'Mtr'}
                    </span>
                  </span>
                  {selectedBatch.shadeNo && (
                    <span>
                      <strong>Shade:</strong> {selectedBatch.shadeNo}
                    </span>
                  )}
                  {selectedBatch.designNo && (
                    <span>
                      <strong>D.No:</strong> {selectedBatch.designNo}
                    </span>
                  )}
                  {selectedBatch.shadeCode && (
                    <span>
                      <strong>Colour:</strong> {selectedBatch.shadeCode}
                    </span>
                  )}
                  {selectedBatch.rack && (
                    <span>
                      <strong>Rack:</strong> {selectedBatch.rack}
                    </span>
                  )}
                  {selectedBatch.location && (
                    <span>
                      <strong>Loc:</strong> {selectedBatch.location}
                    </span>
                  )}
                  <span>
                    <strong>Rate:</strong> {fmtINR(selectedBatch.purchaseRate ?? selectedProduct?.purchasePrice ?? 0)}
                  </span>
                </div>
              )}

              {/* Calculation Mode Switch */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="flex flex-wrap items-center gap-4">
                  <span className="font-bold text-slate-700">Calculation Mode:</span>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                    <input type="radio" checked={entryMode === 'auto'} onChange={() => handleEntryModeChange('auto')} />
                    Auto (Issued − Billed)
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                    <input type="radio" checked={entryMode === 'manual'} onChange={() => handleEntryModeChange('manual')} />
                    Manual Wastage Qty
                  </label>
                </div>
                <span className="text-[11px] text-slate-500">
                  {entryMode === 'auto'
                    ? 'Issued & Billed auto-sync from batch; edit Wastage or Billed anytime'
                    : 'Enter Wastage, Issued, and Billed quantities manually'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-bold uppercase text-slate-600 mb-1">
                    Issued Qty ({selectedProduct?.unit || 'Mtr'})
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    value={issuedQty}
                    onChange={(e) => handleIssuedQtyChange(e.target.value)}
                    placeholder={entryMode === 'auto' ? 'Auto from batch' : 'Optional'}
                    className={`erp-input w-full rounded-xl py-2 ${entryMode === 'auto' ? 'bg-slate-50' : ''}`}
                  />
                </div>
                <div>
                  <label className="block font-bold uppercase text-slate-600 mb-1">
                    Billed Qty ({selectedProduct?.unit || 'Mtr'})
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    value={billedQty}
                    onChange={(e) => handleBilledQtyChange(e.target.value)}
                    placeholder={entryMode === 'auto' ? 'Auto (Issued - Wastage)' : 'Optional'}
                    className={`erp-input w-full rounded-xl py-2 ${entryMode === 'auto' ? 'bg-slate-50' : ''}`}
                  />
                </div>
                <div>
                  <label className="block font-bold uppercase text-slate-600 mb-1">
                    Wastage Qty ({selectedProduct?.unit || 'Mtr'}) *
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    required
                    value={manualWastageQty}
                    onChange={(e) => handleWastageQtyChange(e.target.value)}
                    placeholder="Enter wastage meter"
                    className="erp-input w-full rounded-xl py-2 font-semibold border-indigo-300 focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block font-bold uppercase text-slate-600 mb-1">
                    Purchase Rate (₹/{selectedProduct?.unit || 'Mtr'})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={purchaseRate}
                    onChange={(e) => setPurchaseRate(e.target.value)}
                    className="erp-input w-full rounded-xl py-2"
                  />
                </div>
              </div>

              {/* Live Calculated Banner */}
              <div className="grid grid-cols-3 gap-3 p-3 rounded-xl bg-indigo-50 border border-indigo-200">
                <div>
                  <span className="text-[10px] uppercase font-bold text-indigo-600">Wastage Qty</span>
                  <p className="text-base font-extrabold text-indigo-950">
                    {liveMetrics.wst} {selectedProduct?.unit || 'Mtr'}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-indigo-600">Wastage %</span>
                  <p className="text-base font-extrabold text-indigo-950">{liveMetrics.pct}%</p>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-indigo-600">Loss Value</span>
                  <p className="text-base font-extrabold text-rose-700">{fmtINR(liveMetrics.loss)}</p>
                </div>
              </div>

              {/* Reusable vs Dead Toggle */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setWastageType('Reusable Cut-Piece')}
                  className={`p-3 rounded-xl border-2 text-left transition ${
                    wastageType === 'Reusable Cut-Piece'
                      ? 'border-emerald-500 bg-emerald-50'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-emerald-800">
                    <Recycle className="w-4 h-4" /> Reusable Cut-Piece
                  </div>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Transfers leftover length from batch into Cut-Piece Inventory with unique ID.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setWastageType('Dead Wastage')}
                  className={`p-3 rounded-xl border-2 text-left transition ${
                    wastageType === 'Dead Wastage'
                      ? 'border-rose-500 bg-rose-50'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-rose-800">
                    <AlertOctagon className="w-4 h-4" /> Dead Wastage
                  </div>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Permanently reduces total inventory &amp; records value as dead loss.
                  </p>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold uppercase text-slate-600 mb-1">Wastage Reason *</label>
                  <select value={reason} onChange={(e) => setReason(e.target.value)} className="erp-input w-full rounded-xl py-2">
                    {WASTAGE_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold uppercase text-slate-600 mb-1">Karigar / Staff Name</label>
                  <input
                    value={staffName}
                    onChange={(e) => setStaffName(e.target.value)}
                    placeholder="e.g. Tailor Ramesh"
                    className="erp-input w-full rounded-xl py-2"
                  />
                </div>
                <div>
                  <label className="block font-bold uppercase text-slate-600 mb-1">Storage Location</label>
                  <input
                    value={storageLocation}
                    onChange={(e) => setStorageLocation(e.target.value)}
                    placeholder="Cut-Piece Rack A2"
                    className="erp-input w-full rounded-xl py-2"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold uppercase text-slate-600 mb-1">Remarks</label>
                <textarea
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  rows={2}
                  placeholder="Cutting notes or defect explanation..."
                  className="erp-input w-full rounded-xl py-2"
                />
              </div>
            </div>

            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !liveMetrics.valid}
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-60"
              >
                {saving ? 'Saving...' : editingEntry ? 'Update Wastage' : 'Save Wastage'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Consume Cut-Piece Modal */}
      {consumingCp && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <form
            onSubmit={handleConsumeCutPiece}
            className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200"
          >
            <div className="px-5 py-4 bg-emerald-700 text-white flex items-center justify-between">
              <h3 className="font-bold">Use / Sell Cut-Piece {consumingCp.cutPieceCode}</h3>
              <button type="button" onClick={() => setConsumingCp(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="text-slate-600">
                <strong>{consumingCp.fabricName}</strong> • Remaining:{' '}
                <strong className="text-emerald-700">
                  {consumingCp.remainingLength} {consumingCp.unit}
                </strong>
              </p>
              <div>
                <label className="block font-bold uppercase text-slate-600 mb-1">
                  Used / Sold Length ({consumingCp.unit}) *
                </label>
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  max={consumingCp.remainingLength}
                  required
                  value={useLength}
                  onChange={(e) => setUseLength(e.target.value)}
                  className="erp-input w-full rounded-xl py-2"
                />
              </div>
              <div>
                <label className="block font-bold uppercase text-slate-600 mb-1">Invoice / Job Reference</label>
                <input
                  value={useRefNo}
                  onChange={(e) => setUseRefNo(e.target.value)}
                  placeholder="e.g. INV-2026-108 or Cushion Job"
                  className="erp-input w-full rounded-xl py-2"
                />
              </div>
              <div>
                <label className="block font-bold uppercase text-slate-600 mb-1">Notes</label>
                <input value={useNotes} onChange={(e) => setUseNotes(e.target.value)} className="erp-input w-full rounded-xl py-2" />
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConsumingCp(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-600 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={consuming}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
              >
                {consuming ? 'Updating...' : 'Confirm Usage'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
