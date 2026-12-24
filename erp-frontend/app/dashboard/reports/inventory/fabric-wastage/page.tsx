'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Topbar from '../../../../../components/layout/Topbar';
import { wastageApi, productsApi } from '../../../../../lib/erp-api';
import { exportReportExcel, exportReportPDF, fmtINR, fmtDate, ExportColumn } from '../../../../../lib/report-export';
import {
  Scissors,
  Plus,
  FileSpreadsheet,
  FileText,
  Printer,
  RotateCcw,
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
  const [summary, setSummary] = useState<any>({
    totalFabricIssued: 0,
    totalBilled: 0,
    totalWastageQty: 0,
    reusableCutPieceStock: 0,
    deadWastageLossValue: 0,
    overallWastagePct: 0,
  });
  const [entries, setEntries] = useState<any[]>([]);
  const [groupedRows, setGroupedRows] = useState<any[]>([]);
  const [cutPieces, setCutPieces] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [staffOptions, setStaffOptions] = useState<string[]>([]);
  const [batchOptions, setBatchOptions] = useState<string[]>([]);

  // Filters
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [filterProductId, setFilterProductId] = useState('ALL');
  const [filterBatchNo, setFilterBatchNo] = useState('ALL');
  const [filterStaff, setFilterStaff] = useState('ALL');
  const [filterType, setFilterType] = useState('ALL');
  const [filterReason, setFilterReason] = useState('ALL');
  const [search, setSearch] = useState('');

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
      const groupBy = tab === 'cut-pieces' ? 'detail' : tab;
      const res = await wastageApi.report({
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        productId: filterProductId !== 'ALL' ? filterProductId : undefined,
        batchNo: filterBatchNo !== 'ALL' ? filterBatchNo : undefined,
        staffName: filterStaff !== 'ALL' ? filterStaff : undefined,
        wastageType: filterType !== 'ALL' ? filterType : undefined,
        reason: filterReason !== 'ALL' ? filterReason : undefined,
        search: search.trim() || undefined,
        groupBy,
      });
      setSummary(res.summary || {});
      setEntries(res.entries || []);
      setGroupedRows(res.groupedRows || []);
      setCutPieces(res.cutPieces || []);
      if (res.filterOptions) {
        setStaffOptions(res.filterOptions.staffNames || []);
        setBatchOptions(res.filterOptions.batchNos || []);
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to load fabric wastage report');
    } finally {
      setLoading(false);
    }
  }, [tab, dateFrom, dateTo, filterProductId, filterBatchNo, filterStaff, filterType, filterReason, search]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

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
    { label: 'Batch / Lot No', getValue: (r) => r.batchNo },
    { label: 'Issued (Mtr)', getValue: (r) => r.issuedQty },
    { label: 'Billed (Mtr)', getValue: (r) => r.billedQty },
    { label: 'Wastage (Mtr)', getValue: (r) => r.wastageQty },
    { label: 'Wastage %', getValue: (r) => `${r.wastagePercent}%` },
    { label: 'Rate (Rs/Mtr)', getValue: (r) => r.purchaseRate },
    { label: 'Loss Value (Rs)', getValue: (r) => r.wastageLossValue },
    { label: 'Reason', getValue: (r) => r.reason },
    { label: 'Karigar / Staff', getValue: (r) => r.staffName },
    { label: 'Wastage Type', getValue: (r) => r.wastageType },
  ];

  return (
    <div className="flex flex-col min-h-screen bg-slate-50">
      <Topbar title="Fabric Wastage & Cut-Piece Loss" />

      <main className="flex-1 max-w-[1440px] mx-auto w-full p-5 space-y-5 print:p-0">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center">
                <Scissors className="w-5 h-5" />
              </span>
              Wastage Cloth Report &amp; Cut-Piece Inventory
            </h2>
            <p className="text-slate-500 text-sm mt-1">
              Track cutting loss, mill defects &amp; batch stock transfers into reusable cut-piece inventory.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition"
            >
              <Plus className="w-4 h-4" /> Record Wastage
            </button>
            <button
              type="button"
              onClick={() => exportReportExcel('Fabric_Wastage_Report', 'Wastage', exportDetailColumns, entries)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
            >
              <FileSpreadsheet className="w-4 h-4" /> Excel
            </button>
            <button
              type="button"
              onClick={() =>
                exportReportPDF(
                  'Fabric_Wastage_Report',
                  'Fabric Wastage & Cut-Piece Loss Report',
                  `Issued: ${summary.totalFabricIssued || 0} Mtr | Dead Loss: Rs. ${summary.deadWastageLossValue || 0}`,
                  exportDetailColumns,
                  entries
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold"
            >
              <FileText className="w-4 h-4" /> PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold"
            >
              <Printer className="w-4 h-4" /> Print
            </button>
          </div>
        </div>

        {/* 6 Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="glass rounded-2xl p-4 border border-slate-200">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Total Fabric Issued</p>
            <p className="text-xl font-extrabold text-slate-900 mt-1">{summary.totalFabricIssued || 0} Mtr</p>
          </div>
          <div className="glass rounded-2xl p-4 border border-slate-200">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Total Billed</p>
            <p className="text-xl font-extrabold text-blue-700 mt-1">{summary.totalBilled || 0} Mtr</p>
          </div>
          <div className="glass rounded-2xl p-4 border border-amber-200 bg-amber-50/40">
            <p className="text-[10px] font-bold uppercase tracking-wider text-amber-800">Total Wastage</p>
            <p className="text-xl font-extrabold text-amber-800 mt-1">{summary.totalWastageQty || 0} Mtr</p>
          </div>
          <div className="glass rounded-2xl p-4 border border-emerald-200 bg-emerald-50/40">
            <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Reusable Cut-Piece</p>
            <p className="text-xl font-extrabold text-emerald-700 mt-1">{summary.reusableCutPieceStock || 0} Mtr</p>
          </div>
          <div className="glass rounded-2xl p-4 border border-rose-200 bg-rose-50/40">
            <p className="text-[10px] font-bold uppercase tracking-wider text-rose-700">Dead Wastage Loss</p>
            <p className="text-xl font-extrabold text-rose-700 mt-1">{fmtINR(summary.deadWastageLossValue)}</p>
          </div>
          <div className="glass rounded-2xl p-4 border border-indigo-200 bg-indigo-50/40">
            <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">Overall Wastage %</p>
            <p className="text-xl font-extrabold text-indigo-700 mt-1">{summary.overallWastagePct || 0}%</p>
          </div>
        </div>

        {/* View Tabs */}
        <div className="flex flex-wrap gap-2 print:hidden">
          {[
            { key: 'detail', label: 'Detailed Log' },
            { key: 'date', label: 'Date-wise' },
            { key: 'fabric', label: 'Fabric-wise' },
            { key: 'batch', label: 'Batch-wise' },
            { key: 'staff', label: 'Staff / Karigar-wise' },
            { key: 'cut-pieces', label: `Cut-Piece Inventory (${cutPieces.filter((c) => c.remainingLength > 0).length})` },
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key as TabView)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
                tab === t.key
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Filters (hidden in cut-pieces tab) */}
        {tab !== 'cut-pieces' && (
          <div className="glass rounded-2xl p-4 border border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3 items-end print:hidden">
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">From Date</label>
              <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="erp-input w-full rounded-lg py-1.5" />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">To Date</label>
              <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="erp-input w-full rounded-lg py-1.5" />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Fabric</label>
              <select value={filterProductId} onChange={(e) => setFilterProductId(e.target.value)} className="erp-input w-full rounded-lg py-1.5">
                <option value="ALL">All Fabrics</option>
                {products.map((p) => (
                  <option key={p._id} value={p._id}>{p.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Batch / Lot</label>
              <select value={filterBatchNo} onChange={(e) => setFilterBatchNo(e.target.value)} className="erp-input w-full rounded-lg py-1.5">
                <option value="ALL">All Batches</option>
                {batchOptions.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Karigar / Staff</label>
              <select value={filterStaff} onChange={(e) => setFilterStaff(e.target.value)} className="erp-input w-full rounded-lg py-1.5">
                <option value="ALL">All Staff</option>
                {staffOptions.map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Type</label>
              <select value={filterType} onChange={(e) => setFilterType(e.target.value)} className="erp-input w-full rounded-lg py-1.5">
                <option value="ALL">All Types</option>
                <option value="Reusable Cut-Piece">Reusable Cut-Piece</option>
                <option value="Dead Wastage">Dead Wastage</option>
              </select>
            </div>
            <div className="flex gap-1.5 items-end">
              <div className="flex-1">
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Reason</label>
                <select value={filterReason} onChange={(e) => setFilterReason(e.target.value)} className="erp-input w-full rounded-lg py-1.5">
                  <option value="ALL">All Reasons</option>
                  {WASTAGE_REASONS.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDateFrom('');
                  setDateTo('');
                  setFilterProductId('ALL');
                  setFilterBatchNo('ALL');
                  setFilterStaff('ALL');
                  setFilterType('ALL');
                  setFilterReason('ALL');
                  setSearch('');
                }}
                className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600"
                title="Reset Filters"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Table Content */}
        <div className="glass rounded-2xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            {tab === 'detail' ? (
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="bg-slate-100/80 border-b border-slate-200 text-[10px] uppercase text-slate-600 font-bold">
                    <th className="px-3 py-3">Date</th>
                    <th className="px-3 py-3">Fabric Name</th>
                    <th className="px-3 py-3">Batch / Lot No</th>
                    <th className="px-3 py-3 text-right">Issued</th>
                    <th className="px-3 py-3 text-right">Billed</th>
                    <th className="px-3 py-3 text-right">Wastage</th>
                    <th className="px-3 py-3 text-right">Wastage %</th>
                    <th className="px-3 py-3 text-right">Rate/Mtr</th>
                    <th className="px-3 py-3 text-right">Loss Value</th>
                    <th className="px-3 py-3">Reason</th>
                    <th className="px-3 py-3">Karigar / Staff</th>
                    <th className="px-3 py-3">Type</th>
                    <th className="px-3 py-3 text-center print:hidden">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {loading ? (
                    <tr><td colSpan={13} className="p-10 text-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin mx-auto mb-1" />Loading...</td></tr>
                  ) : entries.length === 0 ? (
                    <tr><td colSpan={13} className="p-12 text-center text-slate-400">No wastage entries recorded yet.</td></tr>
                  ) : entries.map((e) => (
                    <tr key={e._id} className="hover:bg-slate-50">
                      <td className="px-3 py-2.5 whitespace-nowrap">{fmtDate(e.date)}</td>
                      <td className="px-3 py-2.5 font-semibold text-slate-900">{e.fabricName}</td>
                      <td className="px-3 py-2.5 font-mono text-indigo-700">{e.batchNo}</td>
                      <td className="px-3 py-2.5 text-right">{e.issuedQty}</td>
                      <td className="px-3 py-2.5 text-right">{e.billedQty}</td>
                      <td className="px-3 py-2.5 text-right font-bold text-amber-700">{e.wastageQty}</td>
                      <td className="px-3 py-2.5 text-right">{e.wastagePercent}%</td>
                      <td className="px-3 py-2.5 text-right">{fmtINR(e.purchaseRate)}</td>
                      <td className="px-3 py-2.5 text-right font-bold text-rose-700">{fmtINR(e.wastageLossValue)}</td>
                      <td className="px-3 py-2.5">
                        <span className="font-medium text-slate-800">{e.reason}</span>
                        {e.remarks && <p className="text-[10px] text-slate-500">{e.remarks}</p>}
                      </td>
                      <td className="px-3 py-2.5">{e.staffName}</td>
                      <td className="px-3 py-2.5">
                        {e.wastageType === 'Reusable Cut-Piece' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <Recycle className="w-3 h-3" /> Reusable {e.cutPieceCode ? `(${e.cutPieceCode})` : ''}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                            <AlertOctagon className="w-3 h-3" /> Dead Wastage
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-center print:hidden">
                        <div className="inline-flex items-center gap-1">
                          <button type="button" onClick={() => openEditModal(e)} className="p-1.5 rounded bg-blue-50 text-blue-600 hover:bg-blue-100" title="Edit">
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button type="button" onClick={() => handleDeleteEntry(e)} className="p-1.5 rounded bg-rose-50 text-rose-600 hover:bg-rose-100" title="Delete">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : tab === 'cut-pieces' ? (
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="bg-slate-100/80 border-b border-slate-200 text-[10px] uppercase text-slate-600 font-bold">
                    <th className="px-4 py-3">Cut-Piece ID</th>
                    <th className="px-4 py-3">Fabric Name</th>
                    <th className="px-4 py-3">Original Batch</th>
                    <th className="px-4 py-3 text-right">Initial Length</th>
                    <th className="px-4 py-3 text-right">Remaining Length</th>
                    <th className="px-4 py-3 text-right">Rate/Mtr</th>
                    <th className="px-4 py-3">Location</th>
                    <th className="px-4 py-3 text-center">Status</th>
                    <th className="px-4 py-3 text-center print:hidden">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {cutPieces.length === 0 ? (
                    <tr><td colSpan={9} className="p-12 text-center text-slate-400">No reusable cut-pieces in inventory yet.</td></tr>
                  ) : cutPieces.map((cp) => (
                    <tr key={cp._id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono font-bold text-indigo-700">{cp.cutPieceCode}</td>
                      <td className="px-4 py-3 font-semibold text-slate-900">{cp.fabricName}</td>
                      <td className="px-4 py-3 font-mono text-slate-600">{cp.originalBatchNo}</td>
                      <td className="px-4 py-3 text-right">{cp.initialLength} {cp.unit}</td>
                      <td className="px-4 py-3 text-right font-bold text-emerald-700">{cp.remainingLength} {cp.unit}</td>
                      <td className="px-4 py-3 text-right">{fmtINR(cp.purchaseRate)}</td>
                      <td className="px-4 py-3">{cp.storageLocation || 'Cut-Piece Rack'}</td>
                      <td className="px-4 py-3 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          cp.status === 'Consumed' ? 'bg-slate-100 text-slate-500 border-slate-200'
                          : cp.status === 'Partial' ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}>
                          {cp.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center print:hidden">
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
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="bg-slate-100/80 border-b border-slate-200 text-[10px] uppercase text-slate-600 font-bold">
                    <th className="px-4 py-3">{tab === 'date' ? 'Date' : tab === 'fabric' ? 'Fabric' : tab === 'batch' ? 'Batch (Fabric)' : 'Karigar / Staff'}</th>
                    <th className="px-4 py-3 text-center">Entries</th>
                    <th className="px-4 py-3 text-right">Issued (Mtr)</th>
                    <th className="px-4 py-3 text-right">Billed (Mtr)</th>
                    <th className="px-4 py-3 text-right">Wastage (Mtr)</th>
                    <th className="px-4 py-3 text-right">Wastage %</th>
                    <th className="px-4 py-3 text-right">Reusable (Mtr)</th>
                    <th className="px-4 py-3 text-right">Dead (Mtr)</th>
                    <th className="px-4 py-3 text-right">Dead Loss (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {groupedRows.length === 0 ? (
                    <tr><td colSpan={9} className="p-12 text-center text-slate-400">No grouped records found.</td></tr>
                  ) : groupedRows.map((g) => (
                    <tr key={g.key} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-bold text-slate-900">{g.key}</td>
                      <td className="px-4 py-3 text-center">{g.entriesCount}</td>
                      <td className="px-4 py-3 text-right">{g.issuedQty}</td>
                      <td className="px-4 py-3 text-right">{g.billedQty}</td>
                      <td className="px-4 py-3 text-right font-bold text-amber-700">{g.wastageQty}</td>
                      <td className="px-4 py-3 text-right">{g.wastagePercent}%</td>
                      <td className="px-4 py-3 text-right text-emerald-700 font-semibold">{g.reusableQty}</td>
                      <td className="px-4 py-3 text-right text-rose-700 font-semibold">{g.deadQty}</td>
                      <td className="px-4 py-3 text-right font-bold text-rose-700">{fmtINR(g.deadLossValue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </main>

      {/* Record / Edit Wastage Modal */}
      {showModal && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 overflow-y-auto">
          <form onSubmit={handleSaveWastage} className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl overflow-hidden border border-slate-200 my-auto">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="font-bold text-base">{editingEntry ? 'Edit Fabric Wastage Entry' : 'Record Fabric Cutting Wastage'}</h3>
              <button type="button" onClick={() => setShowModal(false)} className="text-slate-300 hover:text-white"><X className="w-5 h-5" /></button>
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
                    data-searchable-select="true"
                    value={formProductId}
                    onChange={(e) => handleProductSelect(e.target.value)}
                    className="erp-input w-full rounded-xl py-2 disabled:bg-slate-100"
                  >
                    <option value="">-- Select Fabric --</option>
                    {products.map((p) => (
                      <option key={p._id} value={p._id}>{p.name} (Stk: {p.currentStock || 0} {p.unit})</option>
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
                  <span><strong className="text-slate-900">Batch:</strong> <span className="font-mono font-bold text-indigo-700">{selectedBatch.batchNo}</span></span>
                  <span><strong className="text-slate-900">Avail Qty:</strong> <span className="font-bold text-emerald-700">{selectedBatch.currentStock} {selectedProduct?.unit || 'Mtr'}</span></span>
                  {selectedBatch.shadeNo && <span><strong>Shade:</strong> {selectedBatch.shadeNo}</span>}
                  {selectedBatch.designNo && <span><strong>D.No:</strong> {selectedBatch.designNo}</span>}
                  {selectedBatch.shadeCode && <span><strong>Colour:</strong> {selectedBatch.shadeCode}</span>}
                  {selectedBatch.rack && <span><strong>Rack:</strong> {selectedBatch.rack}</span>}
                  {selectedBatch.location && <span><strong>Loc:</strong> {selectedBatch.location}</span>}
                  <span><strong>Rate:</strong> {fmtINR(selectedBatch.purchaseRate ?? selectedProduct?.purchasePrice ?? 0)}</span>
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
                  <label className="block font-bold uppercase text-slate-600 mb-1">Purchase Rate (₹/{selectedProduct?.unit || 'Mtr'})</label>
                  <input type="number" step="0.01" min="0" value={purchaseRate} onChange={(e) => setPurchaseRate(e.target.value)} className="erp-input w-full rounded-xl py-2" />
                </div>
              </div>

              {/* Live Calculated Banner */}
              <div className="grid grid-cols-3 gap-3 p-3 rounded-xl bg-indigo-50 border border-indigo-200">
                <div>
                  <span className="text-[10px] uppercase font-bold text-indigo-600">Wastage Qty</span>
                  <p className="text-base font-extrabold text-indigo-950">{liveMetrics.wst} {selectedProduct?.unit || 'Mtr'}</p>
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
                    {WASTAGE_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-bold uppercase text-slate-600 mb-1">Karigar / Staff Name</label>
                  <input value={staffName} onChange={(e) => setStaffName(e.target.value)} placeholder="e.g. Tailor Ramesh" className="erp-input w-full rounded-xl py-2" />
                </div>
                <div>
                  <label className="block font-bold uppercase text-slate-600 mb-1">Storage Location</label>
                  <input value={storageLocation} onChange={(e) => setStorageLocation(e.target.value)} placeholder="Cut-Piece Rack A2" className="erp-input w-full rounded-xl py-2" />
                </div>
              </div>

              <div>
                <label className="block font-bold uppercase text-slate-600 mb-1">Remarks</label>
                <textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} rows={2} placeholder="Cutting notes or defect explanation..." className="erp-input w-full rounded-xl py-2" />
              </div>
            </div>

            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600">Cancel</button>
              <button type="submit" disabled={saving || !liveMetrics.valid} className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-60">
                {saving ? 'Saving...' : editingEntry ? 'Update Wastage' : 'Save Wastage'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Consume Cut-Piece Modal */}
      {consumingCp && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <form onSubmit={handleConsumeCutPiece} className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200">
            <div className="px-5 py-4 bg-emerald-700 text-white flex items-center justify-between">
              <h3 className="font-bold">Use / Sell Cut-Piece {consumingCp.cutPieceCode}</h3>
              <button type="button" onClick={() => setConsumingCp(null)}><X className="w-5 h-5" /></button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="text-slate-600">
                <strong>{consumingCp.fabricName}</strong> • Remaining: <strong className="text-emerald-700">{consumingCp.remainingLength} {consumingCp.unit}</strong>
              </p>
              <div>
                <label className="block font-bold uppercase text-slate-600 mb-1">Used / Sold Length ({consumingCp.unit}) *</label>
                <input type="number" step="0.001" min="0.001" max={consumingCp.remainingLength} required value={useLength} onChange={(e) => setUseLength(e.target.value)} className="erp-input w-full rounded-xl py-2" />
              </div>
              <div>
                <label className="block font-bold uppercase text-slate-600 mb-1">Invoice / Job Reference</label>
                <input value={useRefNo} onChange={(e) => setUseRefNo(e.target.value)} placeholder="e.g. INV-2026-108 or Cushion Job" className="erp-input w-full rounded-xl py-2" />
              </div>
              <div>
                <label className="block font-bold uppercase text-slate-600 mb-1">Notes</label>
                <input value={useNotes} onChange={(e) => setUseNotes(e.target.value)} className="erp-input w-full rounded-xl py-2" />
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setConsumingCp(null)} className="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-600 text-xs">Cancel</button>
              <button type="submit" disabled={consuming} className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs">
                {consuming ? 'Updating...' : 'Confirm Usage'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
