'use client';
import { useState, useEffect, useCallback, useRef } from 'react';
import Topbar from '../../../../components/layout/Topbar';
import { inventoryApi, productsApi } from '../../../../lib/erp-api';
import { Search, Loader2, Package, Calendar, Hash, DollarSign, Edit2, X, Save, Tag, Trash2, AlertTriangle, Scissors } from 'lucide-react';
import toast from 'react-hot-toast';
import DecimalNumberInput from '../../../../components/shared/DecimalNumberInput';

interface Product { _id: string; name: string; sku?: string; unit: string; designNo?: string; shadeCode?: string; location?: string; purchasePrice?: number; sellingPrice?: number; sellingPrice2?: number; sellingPrice3?: number; mrp?: number; }
interface BatchItem {
  _id: string;
  productId: any;
  batchNo: string;
  shadeNo?: string;
  designNo?: string;
  shadeCode?: string;
  rack?: string;
  currentStock: number;
  purchaseRate?: number;
  salePrice: number;
  salePrice2?: number;
  salePrice3?: number;
  mrp: number;
  box?: string;
  location?: string;
  manufacturingDate?: string;
  expiryDate?: string;
  createdAt: string;
}

const emptyAddForm = {
  productId: '',
  productName: '',
  batchNo: '',
  shadeNo: '',
  designNo: '',
  shadeCode: '',
  rack: '',
  location: '',
  quantity: 1,
  purchaseRate: 0,
  salePrice: 0,
  salePrice2: 0,
  salePrice3: 0,
  mrp: 0,
  box: '',
  manufacturingDate: '',
  expiryDate: '',
};

export default function BatchNumbersPage() {
  // ─── Products ───────────────────────────────────────────────────
  const [products, setProducts] = useState<Product[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const [showProductDropdown, setShowProductDropdown] = useState(false);
  const [productHighlightIdx, setProductHighlightIdx] = useState(-1);
  const productDropdownRef = useRef<HTMLDivElement>(null);

  // ─── Form (Add) ─────────────────────────────────────────────────
  const [form, setForm] = useState({ ...emptyAddForm });
  const [saving, setSaving] = useState(false);

  // ─── Existing Batches ───────────────────────────────────────────
  const [batches, setBatches] = useState<BatchItem[]>([]);
  const [loadingBatches, setLoadingBatches] = useState(true);
  const [batchSearch, setBatchSearch] = useState('');

  // ─── Edit Modal ─────────────────────────────────────────────────
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingBatch, setEditingBatch] = useState<BatchItem | null>(null);
  const [editForm, setEditForm] = useState({
    batchNo: '',
    shadeNo: '',
    designNo: '',
    shadeCode: '',
    rack: '',
    purchaseRate: 0,
    salePrice: 0,
    salePrice2: 0,
    salePrice3: 0,
    mrp: 0,
    box: '',
    location: '',
    manufacturingDate: '',
    expiryDate: '',
  });
  const [editSaving, setEditSaving] = useState(false);

  // ─── Cut / Split Batch Modal ────────────────────────────────────
  const [showCutModal, setShowCutModal] = useState(false);
  const [cuttingBatch, setCuttingBatch] = useState<BatchItem | null>(null);
  const [cutForm, setCutForm] = useState({ cutQty: 0, cutBatchNo: '', rack: 'CUT', location: '', shadeNo: '', notes: '' });
  const [cutSaving, setCutSaving] = useState(false);

  // ─── Delete Confirm ─────────────────────────────────────────────
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deletingBatch, setDeletingBatch] = useState<BatchItem | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // ─── Load products ──────────────────────────────────────────────
  useEffect(() => {
    const loadProducts = async () => {
      try {
        const { data } = await productsApi.list({ limit: 500 });
        setProducts(data.products || []);
      } catch { /* ignore */ }
    };
    loadProducts();
  }, []);

  // ─── Load batches ───────────────────────────────────────────────
  const fetchBatches = useCallback(async () => {
    setLoadingBatches(true);
    try {
      const { data } = await inventoryApi.listBatches({ search: batchSearch });
      setBatches((data.batches || []).filter((b: any) => (b.currentStock || 0) > 0.0001));
    } catch { toast.error('Failed to load batches'); }
    finally { setLoadingBatches(false); }
  }, [batchSearch]);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (productDropdownRef.current && !productDropdownRef.current.contains(e.target as Node)) {
        setShowProductDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => { fetchBatches(); }, [fetchBatches]);

  // ─── Filtered product suggestions ───────────────────────────────
  const filteredProducts = products.filter(p =>
    p?.name?.toLowerCase().includes(productSearch.toLowerCase()) ||
    (p.sku && p.sku.toLowerCase().includes(productSearch.toLowerCase()))
  ).slice(0, 10);

  const selectProduct = (p: Product) => {
    setForm({
      ...form,
      productId: p._id,
      productName: p.name,
      designNo: p.designNo || '',
      shadeCode: p.shadeCode || '',
      location: p.location || '',
      purchaseRate: p.purchasePrice || 0,
      salePrice: p.sellingPrice || 0,
      salePrice2: p.sellingPrice2 || 0,
      salePrice3: p.sellingPrice3 || 0,
      mrp: p.mrp || 0,
    });
    setProductSearch(p.name);
    setShowProductDropdown(false);
    setProductHighlightIdx(-1);
  };

  // ─── Save new batch ─────────────────────────────────────────────
  const handleSave = async () => {
    if (!form.productId) { toast.error('Please select a product'); return; }
    if (!form.batchNo.trim()) { toast.error('Batch No. is required'); return; }
    if (form.quantity < 0) { toast.error('Quantity cannot be negative'); return; }
    setSaving(true);
    try {
      await inventoryApi.saveBatch(form);
      toast.success('Batch saved successfully');
      setForm({ ...emptyAddForm });
      setProductSearch('');
      fetchBatches();
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Failed to save batch');
    } finally { setSaving(false); }
  };

  // ─── Open Edit Modal ────────────────────────────────────────────
  const openEdit = (b: BatchItem) => {
    setEditingBatch(b);
    setEditForm({
      batchNo: b.batchNo,
      shadeNo: b.shadeNo || '',
      designNo: b.designNo || b.productId?.designNo || '',
      shadeCode: b.shadeCode || b.productId?.shadeCode || '',
      rack: b.rack || '',
      purchaseRate: b.purchaseRate ?? b.productId?.purchasePrice ?? 0,
      salePrice: b.salePrice || 0,
      salePrice2: b.salePrice2 || 0,
      salePrice3: b.salePrice3 || 0,
      mrp: b.mrp || 0,
      box: b.box || '',
      location: b.location || b.productId?.location || '',
      manufacturingDate: b.manufacturingDate ? new Date(b.manufacturingDate).toISOString().split('T')[0] : '',
      expiryDate: b.expiryDate ? new Date(b.expiryDate).toISOString().split('T')[0] : '',
    });
    setShowEditModal(true);
  };

  // ─── Save Edited Batch ──────────────────────────────────────────
  const handleEditSave = async () => {
    if (!editingBatch) return;
    if (!editForm.batchNo.trim()) { toast.error('Batch No. is required'); return; }
    setEditSaving(true);
    try {
      await inventoryApi.updateBatch(editingBatch._id, editForm);
      toast.success(`Batch "${editForm.batchNo}" updated`);
      setShowEditModal(false);
      fetchBatches();
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Failed to update batch');
    } finally { setEditSaving(false); }
  };

  // ─── Open Cut / Split Modal ─────────────────────────────────────
  const openCutModal = (b: BatchItem) => {
    setCuttingBatch(b);
    setCutForm({
      cutQty: 0,
      cutBatchNo: `${b.batchNo}-CUT`,
      rack: 'CUT',
      location: b.location || b.productId?.location || '',
      shadeNo: b.shadeNo || '',
      notes: '',
    });
    setShowCutModal(true);
  };

  const handleCutSave = async () => {
    if (!cuttingBatch) return;
    if (!cutForm.cutQty || cutForm.cutQty <= 0) {
      toast.error('Enter a valid cut quantity > 0');
      return;
    }
    if (cutForm.cutQty > (cuttingBatch.currentStock || 0) + 1e-6) {
      toast.error(`Insufficient stock in selected batch (Available: ${parseFloat((cuttingBatch.currentStock || 0).toFixed(2))} ${cuttingBatch.productId?.unit || 'Meter'})`);
      return;
    }
    if (!cutForm.cutBatchNo.trim()) {
      toast.error('Enter a target CUT Batch No.');
      return;
    }
    setCutSaving(true);
    try {
      await inventoryApi.cutBatch(cuttingBatch._id, {
        cutQty: cutForm.cutQty,
        cutBatchNo: cutForm.cutBatchNo.trim(),
        rack: cutForm.rack.trim() || 'CUT',
        location: cutForm.location.trim() || undefined,
        shadeNo: cutForm.shadeNo.trim(),
        notes: cutForm.notes.trim() || undefined,
      });
      toast.success(`Transferred ${cutForm.cutQty} to CUT batch "${cutForm.cutBatchNo.trim()}" preserving rate ₹${(cuttingBatch.purchaseRate ?? cuttingBatch.productId?.purchasePrice ?? 0).toFixed(2)}`);
      setShowCutModal(false);
      setCuttingBatch(null);
      fetchBatches();
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Failed to split batch');
    } finally {
      setCutSaving(false);
    }
  };

  // ─── Delete Batch ───────────────────────────────────────────────
  const handleDelete = async () => {
    if (!deletingBatch) return;
    setDeleteLoading(true);
    try {
      await inventoryApi.deleteBatch(deletingBatch._id);
      toast.success(`Batch "${deletingBatch.batchNo}" deleted`);
      setShowDeleteConfirm(false);
      setDeletingBatch(null);
      fetchBatches();
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Failed to delete batch');
    } finally { setDeleteLoading(false); }
  };

  return (
    <div className="flex flex-col min-h-screen">
      <Topbar title="Add Batch Number" />
      <main className="flex-1 p-6 space-y-6">

        {/* ─── ADD BATCH FORM ─────────────────────────────────────── */}
        <div className="glass rounded-2xl relative z-20">
          <div className="px-6 py-3 border-b border-slate-200 bg-gradient-to-r from-blue-50 to-indigo-50 rounded-t-2xl">
            <h2 className="text-sm font-bold text-blue-700 uppercase tracking-wider">Add Batch Number</h2>
          </div>

          <div className="p-5 space-y-3">
            {/* Row 1: Core Item & Batch */}
            <div className="grid grid-cols-1 md:grid-cols-6 gap-3 items-end">

              {/* Item Name */}
              <div ref={productDropdownRef} className="md:col-span-2 relative">
                <label className="block text-xs font-medium text-slate-500 mb-1">Item Name</label>
                <div className="relative">
                  <Package className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    value={productSearch}
                    onChange={e => { setProductSearch(e.target.value); setShowProductDropdown(true); setProductHighlightIdx(0); setForm({ ...form, productId: '', productName: '' }); }}
                    onFocus={() => setShowProductDropdown(true)}
                    onKeyDown={e => {
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        if (!showProductDropdown) {
                          setShowProductDropdown(true);
                          setProductHighlightIdx(0);
                        } else if (filteredProducts.length > 0) {
                          setProductHighlightIdx(prev => (prev < 0 ? 0 : Math.min(prev + 1, filteredProducts.length - 1)));
                        }
                        requestAnimationFrame(() => productDropdownRef.current?.querySelector<HTMLElement>('[data-batch-product-active="true"]')?.scrollIntoView({ block: 'nearest' }));
                        return;
                      }
                      if (!showProductDropdown) return;
                      if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setProductHighlightIdx(prev => Math.max(prev - 1, 0));
                        requestAnimationFrame(() => productDropdownRef.current?.querySelector<HTMLElement>('[data-batch-product-active="true"]')?.scrollIntoView({ block: 'nearest' }));
                      } else if (e.key === 'Enter' && (productHighlightIdx >= 0 || productSearch.trim().length > 0)) {
                        e.preventDefault();
                        e.stopPropagation();
                        const chosen = filteredProducts[productHighlightIdx >= 0 ? productHighlightIdx : 0];
                        if (chosen) selectProduct(chosen);
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        setShowProductDropdown(false);
                      }
                    }}
                    placeholder="Type to search item..."
                    className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-white border border-slate-200 text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-200 text-sm transition"
                  />
                </div>
                {showProductDropdown && filteredProducts.length > 0 && (
                  <div className="absolute z-20 top-full mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-xl max-h-52 overflow-y-auto">
                    {filteredProducts.map((p, idx) => (
                      <button
                        key={p._id}
                        type="button"
                        data-batch-product-active={productHighlightIdx === idx ? 'true' : undefined}
                        onClick={() => selectProduct(p)}
                        className={`w-full text-left px-4 py-2.5 text-sm text-slate-800 transition flex items-center justify-between border-b border-slate-100 last:border-0 ${productHighlightIdx === idx ? 'bg-blue-50 font-semibold' : 'hover:bg-blue-50'}`}
                      >
                        <span className="font-medium">{p.name}</span>
                        {p.sku && <span className="text-xs text-slate-400 font-mono">{p.sku}</span>}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Batch No */}
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Batch No. *</label>
                <div className="relative">
                  <Hash className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input value={form.batchNo} onChange={e => setForm({ ...form, batchNo: e.target.value })}
                    className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-white border border-slate-200 text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-200 text-sm transition"
                    placeholder="e.g. B001" />
                </div>
              </div>

              {/* Shade / Dye Lot No. */}
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Shade / Dye Lot No.</label>
                <input value={form.shadeNo} onChange={e => setForm({ ...form, shadeNo: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-lg bg-white border border-slate-200 text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-200 text-sm transition"
                  placeholder="e.g. Lot-A1" />
              </div>

              {/* Design No. (D.No.) */}
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Design No. (D.No.)</label>
                <input value={form.designNo} onChange={e => setForm({ ...form, designNo: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-lg bg-white border border-slate-200 text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-200 text-sm transition"
                  placeholder="e.g. D-1045" />
              </div>

              {/* Colour / Shade Code */}
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Colour / Shade Code</label>
                <input value={form.shadeCode} onChange={e => setForm({ ...form, shadeCode: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-lg bg-white border border-slate-200 text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-200 text-sm transition"
                  placeholder="e.g. Beige - 402" />
              </div>
            </div>

            {/* Row 2: Rack, Location, Qty, Cost Rate, Sale Price, Dates, Save */}
            <div className="grid grid-cols-1 md:grid-cols-8 gap-3 items-end">
              {/* Rack */}
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Rack</label>
                <input value={form.rack} onChange={e => setForm({ ...form, rack: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-lg bg-white border border-slate-200 text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-200 text-sm transition"
                  placeholder="e.g. Rack A-03" />
              </div>

              {/* Location */}
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Location</label>
                <input value={form.location} onChange={e => setForm({ ...form, location: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-lg bg-white border border-slate-200 text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-200 text-sm transition"
                  placeholder="e.g. Godown 1" />
              </div>

              {/* Quantity */}
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Quantity</label>
                <DecimalNumberInput
                  min={0}
                  value={form.quantity}
                  onChangeValue={val => setForm({ ...form, quantity: Math.max(0, val) })}
                  placeholder="0"
                  className="w-full px-3 py-2.5 rounded-lg bg-white border border-slate-200 text-slate-900 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-200 text-sm transition"
                />
              </div>

              {/* Unit Cost Rate */}
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Purchase Rate</label>
                <div className="relative">
                  <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <DecimalNumberInput
                    min={0}
                    value={form.purchaseRate}
                    onChangeValue={val => setForm({ ...form, purchaseRate: Math.max(0, val) })}
                    placeholder="0"
                    className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-white border border-slate-200 text-slate-900 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-200 text-sm transition"
                  />
                </div>
              </div>

              {/* Sale Price */}
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Sale Price</label>
                <div className="relative">
                  <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <DecimalNumberInput
                    min={0}
                    value={form.salePrice}
                    onChangeValue={val => setForm({ ...form, salePrice: Math.max(0, val) })}
                    placeholder="0"
                    className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-white border border-slate-200 text-slate-900 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-200 text-sm transition"
                  />
                </div>
              </div>

              {/* Mfg Date */}
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Mfg Date</label>
                <input type="date" value={form.manufacturingDate} onChange={e => setForm({ ...form, manufacturingDate: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-lg bg-white border border-slate-200 text-slate-900 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-200 text-sm transition" />
              </div>

              {/* Expiry Date + Save */}
              <div className="md:col-span-2 flex gap-2 items-end">
                <div className="flex-1">
                  <label className="block text-xs font-medium text-slate-500 mb-1">Expiry Date</label>
                  <input type="date" value={form.expiryDate} onChange={e => setForm({ ...form, expiryDate: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg bg-white border border-slate-200 text-slate-900 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-200 text-sm transition" />
                </div>
                <button onClick={handleSave} disabled={saving}
                  className="px-5 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold text-sm transition disabled:opacity-50 flex items-center gap-2 whitespace-nowrap shadow-md">
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  Save
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* ─── EXISTING BATCH NUMBERS TABLE ────────────────────────── */}
        <div className="glass rounded-2xl overflow-hidden">
          <div className="px-6 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-slate-600 uppercase tracking-wider">Existing Batch Number(s)</h2>
            <div className="relative w-full max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input value={batchSearch} onChange={e => setBatchSearch(e.target.value)}
                placeholder="Search item, batch, shade, design, colour, rack, location..."
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-white border border-slate-200 text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-400 text-xs transition" />
            </div>
          </div>

          <div className="min-h-[300px]">
            {loadingBatches ? (
              <div className="flex items-center justify-center py-20">
                <Loader2 className="w-8 h-8 text-slate-400 animate-spin" />
              </div>
            ) : batches.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-slate-400">
                <Search className="w-12 h-12 mb-3 opacity-40" />
                <p className="text-sm font-medium">No batches added yet</p>
              </div>
            ) : (
              <div className="erp-table-scroll overflow-auto max-h-[68vh] relative">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50">
                      <th className="w-[48px] min-w-[48px] text-left px-3 py-3 text-slate-500 font-medium text-xs uppercase tracking-wider whitespace-nowrap sticky top-0 md:left-0 z-30 bg-slate-50">#</th>
                      <th className="w-[190px] min-w-[190px] text-left px-4 py-3 text-slate-500 font-medium text-xs uppercase tracking-wider whitespace-nowrap sticky top-0 md:left-[48px] z-30 bg-slate-50">Item Name</th>
                      <th className="w-[155px] min-w-[155px] text-left px-4 py-3 text-slate-500 font-medium text-xs uppercase tracking-wider whitespace-nowrap sticky top-0 md:left-[238px] z-30 bg-slate-50 md:shadow-[3px_0_6px_-2px_rgba(15,23,42,0.08)]">Batch No.</th>
                      {['Shade / Dye Lot No.', 'Design No.', 'Colour / Shade Code', 'Rack / Location', 'Stock', 'Unit Cost', 'Sale Price', 'MRP', 'Mfg Date', 'Expiry Date', 'Added On'].map(h => (
                        <th key={h} className="text-left px-4 py-3 text-slate-500 font-medium text-xs uppercase tracking-wider whitespace-nowrap sticky top-0 z-20 bg-slate-50">{h}</th>
                      ))}
                      <th className="text-left px-4 py-3 text-slate-500 font-medium text-xs uppercase tracking-wider whitespace-nowrap sticky top-0 md:right-0 z-30 bg-slate-50 border-l border-slate-200 md:shadow-[-3px_0_6px_-2px_rgba(15,23,42,0.06)]">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {batches.map((b, i) => {
                      const isExpired = b.expiryDate && new Date(b.expiryDate) < new Date();
                      const locVal = b.location || b.productId?.location || '';
                      return (
                        <tr key={b._id} className="hover:bg-blue-50 transition-colors group">
                          <td className="w-[48px] min-w-[48px] px-3 py-3 text-slate-400 text-xs md:sticky md:left-0 z-10 bg-white group-hover:bg-blue-50">{i + 1}</td>
                          <td className="w-[190px] min-w-[190px] px-4 py-3 text-slate-900 font-medium whitespace-nowrap md:sticky md:left-[48px] z-10 bg-white group-hover:bg-blue-50">{b.productId?.name || '—'}</td>
                          <td className="w-[155px] min-w-[155px] px-4 py-3 whitespace-nowrap md:sticky md:left-[238px] z-10 bg-white group-hover:bg-blue-50 md:shadow-[3px_0_6px_-2px_rgba(15,23,42,0.08)]">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 text-xs font-semibold border border-blue-200">
                              {b.batchNo}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-slate-700 text-xs whitespace-nowrap">{b.shadeNo || '—'}</td>
                          <td className="px-4 py-3 text-slate-700 text-xs whitespace-nowrap">{b.designNo || b.productId?.designNo || '—'}</td>
                          <td className="px-4 py-3 text-slate-700 text-xs whitespace-nowrap">{b.shadeCode || b.productId?.shadeCode || '—'}</td>
                          <td className="px-4 py-3 text-slate-700 text-xs whitespace-nowrap">
                            {b.rack?.toUpperCase() === 'CUT' || locVal?.toUpperCase() === 'CUT' ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 border border-amber-200">CUT</span>
                            ) : (b.rack || locVal) ? (
                              <span>{[b.rack, locVal].filter(Boolean).join(' / ')}</span>
                            ) : '—'}
                          </td>
                          <td className={`px-4 py-3 font-semibold whitespace-nowrap text-right ${b.currentStock < 0 ? 'text-[#DC2626]' : 'text-slate-900'}`}>
                            {Number(b.currentStock || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {b.productId?.unit === 'Meter' ? 'm' : (b.productId?.unit || '')}
                          </td>
                          <td className="px-4 py-3 text-slate-700 whitespace-nowrap text-right font-medium">₹{Number(b.purchaseRate ?? b.productId?.purchasePrice ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                          <td className="px-4 py-3 text-slate-700 whitespace-nowrap text-right">₹{Number(b.salePrice || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                          <td className="px-4 py-3 text-slate-700 whitespace-nowrap text-right">₹{Number(b.mrp || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                          <td className="px-4 py-3 text-slate-600 text-xs whitespace-nowrap">
                            {b.manufacturingDate ? new Date(b.manufacturingDate).toLocaleDateString('en-IN') : '—'}
                          </td>
                          <td className="px-4 py-3 text-xs whitespace-nowrap">
                            {b.expiryDate ? (
                              <span className={`font-medium ${isExpired ? 'text-red-600' : 'text-slate-600'}`}>
                                {new Date(b.expiryDate).toLocaleDateString('en-IN')}
                                {isExpired && <span className="ml-1 px-1 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold">Expired</span>}
                              </span>
                            ) : '—'}
                          </td>
                          <td className="px-4 py-3 text-slate-500 text-xs whitespace-nowrap">
                            {new Date(b.createdAt).toLocaleDateString('en-IN')}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap md:sticky md:right-0 z-10 bg-white group-hover:bg-blue-50 border-l border-slate-200 md:shadow-[-3px_0_6px_-2px_rgba(15,23,42,0.06)]">
                            <div className="flex items-center gap-2 opacity-80 group-hover:opacity-100 transition-opacity">
                              <button
                                onClick={() => openCutModal(b)}
                                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-200 text-amber-700 hover:bg-amber-50 hover:border-amber-400 transition text-xs font-semibold"
                                title="Split / transfer qty to CUT piece preserving unit cost"
                              >
                                <Scissors className="w-3.5 h-3.5" /> Cut
                              </button>
                              <button
                                onClick={() => openEdit(b)}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 text-blue-600 hover:bg-blue-50 hover:border-blue-400 transition text-xs font-semibold"
                                title="Edit batch details"
                              >
                                <Edit2 className="w-3.5 h-3.5" /> Edit
                              </button>
                              <button
                                onClick={() => { setDeletingBatch(b); setShowDeleteConfirm(true); }}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 hover:border-red-400 transition text-xs font-semibold"
                                title="Delete batch"
                              >
                                <Trash2 className="w-3.5 h-3.5" /> Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

      </main>

      {/* ─── EDIT BATCH MODAL ──────────────────────────────────────── */}
      {showEditModal && editingBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg shadow-2xl">

            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-gradient-to-r from-blue-50 to-indigo-50 rounded-t-2xl">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-blue-100 flex items-center justify-center">
                  <Edit2 className="w-5 h-5 text-blue-600" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">Edit Batch</h3>
                  <p className="text-xs text-slate-500 mt-0.5">{editingBatch.productId?.name || 'Unknown Product'}</p>
                </div>
              </div>
              <button onClick={() => setShowEditModal(false)} className="p-2 rounded-xl hover:bg-blue-100 text-slate-500 hover:text-slate-900 transition">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Info Bar */}
            <div className="px-6 py-2.5 bg-slate-50 border-b border-slate-100 text-xs text-slate-500 flex items-center gap-4">
              <span>Current Stock: <strong className="text-slate-800">{parseFloat((editingBatch.currentStock || 0).toFixed(2))} {editingBatch.productId?.unit || ''}</strong></span>
              <span className="text-amber-600 font-medium">⚠ To adjust stock quantity, use the Stock Levels → Adjust feature</span>
            </div>

            {/* Fields */}
            <div className="p-6 space-y-4">

              {/* Batch No */}
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wider">Batch No.</label>
                <div className="relative">
                  <Hash className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    value={editForm.batchNo}
                    onChange={e => setEditForm({ ...editForm, batchNo: e.target.value })}
                    className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-900 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-200 text-sm transition font-mono"
                    placeholder="Batch Number"
                  />
                </div>
              </div>

              {/* Unit Cost + Sale Price + MRP */}
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wider">Unit Cost (₹)</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm font-medium">₹</span>
                    <input
                      type="number"
                      value={editForm.purchaseRate === 0 ? '' : editForm.purchaseRate}
                      onChange={e => setEditForm({ ...editForm, purchaseRate: Math.max(0, parseFloat(e.target.value) || 0) })}
                      min="0" step="0.01"
                      className="w-full pl-7 pr-3 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-900 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-200 text-sm transition"
                      placeholder="0.00"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wider">Sale Price - 1 (₹)</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm font-medium">₹</span>
                    <input
                      type="number"
                      value={editForm.salePrice === 0 ? '' : editForm.salePrice}
                      onChange={e => setEditForm({ ...editForm, salePrice: parseFloat(e.target.value) || 0 })}
                      min="0" step="0.01"
                      className="w-full pl-7 pr-3 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-900 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-200 text-sm transition"
                      placeholder="0.00"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wider">MRP (₹)</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm font-medium">₹</span>
                    <input
                      type="number"
                      value={editForm.mrp === 0 ? '' : editForm.mrp}
                      onChange={e => setEditForm({ ...editForm, mrp: parseFloat(e.target.value) || 0 })}
                      min="0" step="0.01"
                      className="w-full pl-7 pr-3 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-900 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-200 text-sm transition"
                      placeholder="0.00"
                    />
                  </div>
                </div>
              </div>

              {/* Extra Prices */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wider">Sale Price - 2 (₹)</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm font-medium">₹</span>
                    <input
                      type="number"
                      value={editForm.salePrice2 === 0 ? '' : editForm.salePrice2}
                      onChange={e => setEditForm({ ...editForm, salePrice2: parseFloat(e.target.value) || 0 })}
                      min="0" step="0.01"
                      className="w-full pl-7 pr-3 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-900 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-200 text-sm transition"
                      placeholder="0.00"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wider">Sale Price - 3 (₹)</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm font-medium">₹</span>
                    <input
                      type="number"
                      value={editForm.salePrice3 === 0 ? '' : editForm.salePrice3}
                      onChange={e => setEditForm({ ...editForm, salePrice3: parseFloat(e.target.value) || 0 })}
                      min="0" step="0.01"
                      className="w-full pl-7 pr-3 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-900 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-200 text-sm transition"
                      placeholder="0.00"
                    />
                  </div>
                </div>
              </div>
              
              {/* Shade / Dye Lot No., Design No., Colour / Shade Code */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wider">Shade / Dye Lot</label>
                  <input
                    type="text"
                    value={editForm.shadeNo}
                    onChange={e => setEditForm({ ...editForm, shadeNo: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-900 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-200 text-sm transition"
                    placeholder="e.g. Lot-A1"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wider">Design No. (D.No.)</label>
                  <input
                    type="text"
                    value={editForm.designNo}
                    onChange={e => setEditForm({ ...editForm, designNo: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-900 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-200 text-sm transition"
                    placeholder="e.g. D-1045"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wider">Colour / Shade Code</label>
                  <input
                    type="text"
                    value={editForm.shadeCode}
                    onChange={e => setEditForm({ ...editForm, shadeCode: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-900 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-200 text-sm transition"
                    placeholder="e.g. Beige - 402"
                  />
                </div>
              </div>

              {/* Box, Rack and Location */}
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wider">Box</label>
                  <input
                    type="text"
                    value={editForm.box}
                    onChange={e => setEditForm({ ...editForm, box: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-900 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-200 text-sm transition"
                    placeholder="e.g. Box A"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wider">Rack</label>
                  <input
                    type="text"
                    value={editForm.rack}
                    onChange={e => setEditForm({ ...editForm, rack: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-900 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-200 text-sm transition"
                    placeholder="e.g. Rack 12"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wider">Location</label>
                  <input
                    type="text"
                    value={editForm.location}
                    onChange={e => setEditForm({ ...editForm, location: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-900 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-200 text-sm transition"
                    placeholder="e.g. Godown 1"
                  />
                </div>
              </div>

              {/* Mfg Date + Expiry Date */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wider flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5" /> Mfg Date
                  </label>
                  <input
                    type="date"
                    value={editForm.manufacturingDate}
                    onChange={e => setEditForm({ ...editForm, manufacturingDate: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-900 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-200 text-sm transition"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wider flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5" /> Expiry Date
                  </label>
                  <input
                    type="date"
                    value={editForm.expiryDate}
                    onChange={e => setEditForm({ ...editForm, expiryDate: e.target.value })}
                    className={`w-full px-3 py-2.5 rounded-lg bg-slate-50 border text-sm transition focus:outline-none focus:ring-1 focus:ring-blue-200 ${
                      editForm.expiryDate && new Date(editForm.expiryDate) < new Date()
                        ? 'border-red-300 text-red-700 focus:border-red-400'
                        : 'border-slate-200 text-slate-900 focus:border-blue-400'
                    }`}
                  />
                  {editForm.expiryDate && new Date(editForm.expiryDate) < new Date() && (
                    <p className="text-red-500 text-[11px] mt-1">⚠ This date is in the past (expired)</p>
                  )}
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="flex gap-3 px-6 py-4 border-t border-slate-200 bg-slate-50 rounded-b-2xl">
              <button onClick={() => setShowEditModal(false)} className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-white font-medium text-sm transition">
                Cancel
              </button>
              <button
                onClick={handleEditSave}
                disabled={editSaving}
                className="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm transition flex items-center justify-center gap-2 disabled:opacity-60 shadow-md shadow-blue-200"
              >
                {editSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── CUT / SPLIT BATCH MODAL ────────────────────────────────── */}
      {showCutModal && cuttingBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-gradient-to-r from-amber-50 to-orange-50 rounded-t-2xl">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-100 flex items-center justify-center">
                  <Scissors className="w-5 h-5 text-amber-700" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">Cut / Split Batch</h3>
                  <p className="text-xs text-slate-500 mt-0.5">{cuttingBatch.productId?.name} • {cuttingBatch.batchNo}</p>
                </div>
              </div>
              <button onClick={() => setShowCutModal(false)} className="p-2 rounded-xl hover:bg-amber-100 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="px-6 py-2.5 bg-slate-50 border-b border-slate-100 text-xs text-slate-600 flex justify-between">
              <span>Available: <strong>{Number(cuttingBatch.currentStock || 0).toFixed(2)} {cuttingBatch.productId?.unit || 'Meter'}</strong></span>
              <span>Inherited Cost Rate: <strong>₹{Number(cuttingBatch.purchaseRate ?? cuttingBatch.productId?.purchasePrice ?? 0).toFixed(2)}</strong></span>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wider">Quantity to Cut *</label>
                <DecimalNumberInput
                  min={0}
                  value={cutForm.cutQty}
                  onChangeValue={val => setCutForm({ ...cutForm, cutQty: Math.max(0, val) })}
                  className="w-full px-3 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-sm"
                  placeholder="Enter meter / qty to split into CUT batch"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wider">Target CUT Batch No. *</label>
                <input
                  type="text"
                  value={cutForm.cutBatchNo}
                  onChange={e => setCutForm({ ...cutForm, cutBatchNo: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-sm font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wider">Rack Tag</label>
                  <input
                    type="text"
                    value={cutForm.rack}
                    onChange={e => setCutForm({ ...cutForm, rack: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wider">Location</label>
                  <input
                    type="text"
                    value={cutForm.location}
                    onChange={e => setCutForm({ ...cutForm, location: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-sm"
                  />
                </div>
              </div>
            </div>
            <div className="flex gap-3 px-6 py-4 border-t border-slate-200 bg-slate-50 rounded-b-2xl">
              <button onClick={() => setShowCutModal(false)} className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-sm font-medium">Cancel</button>
              <button
                onClick={handleCutSave}
                disabled={cutSaving}
                className="flex-1 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {cutSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Scissors className="w-4 h-4" />}
                Create CUT Batch
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── DELETE CONFIRM MODAL ──────────────────────────────────────── */}
      {showDeleteConfirm && deletingBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-sm shadow-2xl">

            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-gradient-to-r from-red-50 to-rose-50 rounded-t-2xl">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-red-100 flex items-center justify-center">
                  <Trash2 className="w-5 h-5 text-red-600" />
                </div>
                <h3 className="font-bold text-slate-900 text-base">Delete Batch</h3>
              </div>
              <button onClick={() => { setShowDeleteConfirm(false); setDeletingBatch(null); }} className="p-2 rounded-xl hover:bg-red-100 text-slate-500 hover:text-slate-900 transition">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="px-6 py-5 space-y-4">
              <div className="flex items-start gap-3 p-3.5 rounded-xl bg-amber-50 border border-amber-200">
                <AlertTriangle className="w-5 h-5 text-amber-500 mt-0.5 flex-shrink-0" />
                <p className="text-sm text-amber-800">
                  This will permanently delete batch <strong className="font-semibold">{deletingBatch.batchNo}</strong> and reduce the product stock by <strong>{parseFloat((deletingBatch.currentStock || 0).toFixed(2))} {deletingBatch.productId?.unit || ''}</strong>.
                </p>
              </div>
              <p className="text-sm text-slate-600">
                Product: <span className="font-medium text-slate-900">{deletingBatch.productId?.name || '—'}</span>
              </p>
              <p className="text-xs text-slate-400">This action cannot be undone.</p>
            </div>

            {/* Footer */}
            <div className="flex gap-3 px-6 py-4 border-t border-slate-200 bg-slate-50 rounded-b-2xl">
              <button
                onClick={() => { setShowDeleteConfirm(false); setDeletingBatch(null); }}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-white font-medium text-sm transition"
              >
                Cancel
              </button>
              <button
                onClick={handleDelete}
                disabled={deleteLoading}
                className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold text-sm transition flex items-center justify-center gap-2 disabled:opacity-60 shadow-md shadow-red-200"
              >
                {deleteLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                Delete Batch
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
