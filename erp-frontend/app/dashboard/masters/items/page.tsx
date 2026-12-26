'use client';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useRovingIndex, useFocusTrap, useGlobalShortcuts } from '../../../../hooks/useKeyboardNav';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import Topbar from '../../../../components/layout/Topbar';
import { productsApi, businessApi } from '../../../../lib/erp-api';
import { Plus, Search, Package, Edit2, Trash2, X, Loader2, Layers, Download, GitMerge, AlertTriangle, ChevronDown, ChevronUp, Copy } from 'lucide-react';
import toast from 'react-hot-toast';
import QuickAddItemModal from '../../../../components/modals/QuickAddItemModal';
import { isRequestAborted, useAbortableRequest, useDebouncedValue } from '../../../../hooks/useDebouncedSearch';
import { useOptimisticMutation } from '../../../../hooks/useOptimisticMutation';
import { TableSkeleton } from '../../../../components/ui/Skeleton';
import EmptyState from '../../../../components/ui/EmptyState';

interface Product {
  _id: string; name: string; printName?: string; category?: string; group?: string; subGroup?: string; brand?: string;
  type: string; sku?: string; supplierMillName?: string; hsnCode?: string; unit: string; secondaryUnit?: string;
  sellingPrice: number; sellingPrice2?: number; sellingPrice3?: number;
  purchasePrice: number; minSalePrice?: number; mrp?: number; conversionRate?: number;
  gstRate: number; cessRate?: number; igstRate?: number; saleDiscount?: number; saleDiscountType?: 'percentage' | 'amount';
  currentStock: number; reorderLevel: number; openingStock: number; openingStockValue?: number;
  lowLevelLimit?: number; location?: string; batchNo?: string;
  designNo?: string; shadeCode?: string; catalogueName?: string; materialType?: string;
  fabricWidth?: string; sizeDimension?: string; rollLength?: string; swatchImage?: string;
  description?: string; productType?: string;
  printDescription?: boolean; printBatchNo?: boolean; oneClickSale?: boolean;
  enableTracking?: boolean; printExpiryDate?: boolean; notForSale?: boolean;
}

export default function MastersPage() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const [products, setProducts] = useState<Product[]>([]);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(false);
  const { debouncedValue: debouncedSearch, isDebouncing } = useDebouncedValue(search, 350);
  const { nextSignal, isLatest } = useAbortableRequest();
  const { runOptimistic } = useOptimisticMutation();

  const [showModal, setShowModal] = useState(false);
  const [addDefaultType, setAddDefaultType] = useState<'product' | 'service'>('product');
  const [showDuplicateModal, setShowDuplicateModal] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);

  // ── Keyboard navigation refs ──────────────────────────────────────────────
  const tableRef = useRef<HTMLTableSectionElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const openEditRef = useRef<(p: Product) => void>(() => {});

  const [mergeTarget, setMergeTarget] = useState<Record<string, string>>({}); // groupKey -> winner _id
  const [expandedDupGroups, setExpandedDupGroups] = useState<Record<string, boolean>>({});
  const [mergingSaving, setMergingSaving] = useState(false);

  // Table row roving navigation — Enter opens edit for that row
  useRovingIndex(
    products.length,
    tableRef,
    (idx) => { if (products[idx]) openEditRef.current(products[idx]); },
    !showModal && !showDuplicateModal
  );

  // Global shortcuts: Ctrl+K / '/' focuses search
  useGlobalShortcuts({
    onSearch: () => searchRef.current?.focus(),
  });

  const [productCategories, setProductCategories] = useState<any[]>([]);

  const fetchSettings = useCallback(async () => {
    try {
      const { data } = await businessApi.getProfile();
      setProductCategories(data.business?.productCategories || []);
    } catch (e) {
      console.error('Failed to load business settings', e);
    }
  }, []);

  const fetchProducts = useCallback(async () => {
    const { signal, requestId } = nextSignal();
    setLoading(true);
    setFetchError(false);
    try {
      const { data } = await productsApi.list({ search: debouncedSearch, type: typeFilter || undefined, limit: 100, signal });
      if (!isLatest(requestId)) return;
      setProducts(data.products);
    } catch (err) {
      if (isRequestAborted(err) || !isLatest(requestId)) return;
      setFetchError(true);
      toast.error('Failed to load items');
    } finally {
      if (isLatest(requestId)) setLoading(false);
    }
  }, [debouncedSearch, typeFilter, nextSignal, isLatest]);

  useEffect(() => { 
    fetchSettings();
    fetchProducts(); 
  }, [fetchProducts, fetchSettings]);

  // --- Duplicate detection ---
  const duplicateGroups: Record<string, Product[]> = {};
  products.forEach(p => {
    const key = p.name.trim().toLowerCase();
    if (!duplicateGroups[key]) duplicateGroups[key] = [];
    duplicateGroups[key].push(p);
  });
  const onlyDuplicates = Object.fromEntries(Object.entries(duplicateGroups).filter(([, v]) => v.length > 1));
  const duplicateIds = new Set(Object.values(onlyDuplicates).flat().map(p => p._id));
  const duplicateCount = Object.keys(onlyDuplicates).length;

  useEffect(() => {
    const action = searchParams.get('action');
    if (action === 'add-product') {
      setEditing(null); setAddDefaultType('product'); setShowModal(true);
    } else if (action === 'add-service') {
      setEditing(null); setAddDefaultType('service'); setShowModal(true);
    }
  }, [searchParams]);

  const openEdit = (p: Product) => {
    setEditing(p);
    setShowModal(true);
  };

  // Keep keyboard-nav ref current
  useEffect(() => { openEditRef.current = openEdit; });

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Delete "${name}"?`)) return;
    await runOptimistic({
      key: `delete-prod-${id}`,
      getSnapshot: () => products,
      applyOptimistic: () => setProducts(prev => prev.filter(p => p._id !== id)),
      rollback: prev => setProducts(prev),
      request: () => productsApi.delete(id),
      successMessage: 'Item deleted',
      errorMessage: 'Failed to delete item',
    });
  };

  const handleMergeDuplicates = async (groupItems: Product[], winnerId: string) => {
    const winner = groupItems.find(p => p._id === winnerId);
    if (!winner) return;
    const toDelete = groupItems.filter(p => p._id !== winnerId);
    if (!confirm(`Merge ${toDelete.length} duplicate(s) into "${winner.name}"?\nThe others will be permanently deleted.`)) return;
    setMergingSaving(true);
    try {
      for (const p of toDelete) {
        await productsApi.delete(p._id);
      }
      toast.success(`Merged: kept "${winner.name}", deleted ${toDelete.length} duplicate(s)`);
      fetchProducts();
      setShowDuplicateModal(false);
    } catch { toast.error('Failed to merge duplicates'); }
    finally { setMergingSaving(false); }
  };

  const exportProducts = async () => {
    try {
      const { data } = await productsApi.list({ limit: 10000 });
      const prods: Product[] = data.products;

      const headers = [
        'Category', 'Brand', 'Group', 'SubGroup',
        'Item Code / SKU', 'Product Name', 'Supplier / Mill Name', 'Print Name',
        'Design No. (D.No.)', 'Colour / Shade Code', 'Catalogue / Book Name',
        'Material / Fabric Type', 'Fabric Width (Panna)', 'Size / Dimension',
        'Dye Lot / Batch No.', 'Roll / Thaan Length',
        'Purchase Price (Rs)', 'MRP (Rs)',
        'Sale Price 1 (Retail) (Rs)', 'Sale Price 2 (Wholesale) (Rs)', 'Sale Price 3 (Rs)', 'Min. Sale Price (Rs)',
        'Sale Discount', 'Sale Discount Type',
        'Unit', 'Secondary Unit', 'Conversion Rate',
        'Opening Stock', 'Opening Stock Value (Rs)', 'Current Stock',
        'Reorder Level', 'Low Level Limit',
        'HSN / SAC Code', 'GST Rate (%)', 'Cess Rate (%)', 'IGST Rate (%)',
        'Product Type', 'Location/Rack',
        'Product Description',
        'Print Description', 'One Click Sale', 'Enable Tracking', 'Print Batch No', 'Print Expiry Date', 'Not For Sale'
      ];

      const escape = (val: any) => `"${String(val ?? '').replace(/"/g, '""')}"`;

      const rowsData = prods.map(p => [
        escape(p.category || ''),
        escape(p.brand || ''),
        escape(p.group || ''),
        escape(p.subGroup || ''),
        escape(p.sku || ''),
        escape(p.name || ''),
        escape(p.supplierMillName || ''),
        escape(p.printName || ''),
        escape(p.designNo || ''),
        escape(p.shadeCode || ''),
        escape(p.catalogueName || ''),
        escape(p.materialType || ''),
        escape(p.fabricWidth || ''),
        escape(p.sizeDimension || ''),
        escape(p.batchNo || ''),
        escape(p.rollLength || ''),
        escape(p.purchasePrice || 0),
        escape(p.mrp || 0),
        escape(p.sellingPrice || 0),
        escape(p.sellingPrice2 || 0),
        escape(p.sellingPrice3 || 0),
        escape(p.minSalePrice || 0),
        escape(p.saleDiscount || 0),
        escape(p.saleDiscountType || 'percentage'),
        escape(p.unit || ''),
        escape(p.secondaryUnit || ''),
        escape(p.conversionRate || 1),
        escape(p.openingStock || 0),
        escape(p.openingStockValue || 0),
        escape(p.currentStock || 0),
        escape(p.reorderLevel || 0),
        escape(p.lowLevelLimit || 0),
        escape(p.hsnCode || ''),
        escape(p.gstRate ?? 0),
        escape(p.cessRate || 0),
        escape(p.igstRate || 0),
        escape(p.productType || 'General'),
        escape(p.location || ''),
        escape(p.description || ''),
        escape(p.printDescription ? 'TRUE' : 'FALSE'),
        escape(p.oneClickSale ? 'TRUE' : 'FALSE'),
        escape(p.enableTracking ? 'TRUE' : 'FALSE'),
        escape(p.printBatchNo ? 'TRUE' : 'FALSE'),
        escape(p.printExpiryDate ? 'TRUE' : 'FALSE'),
        escape(p.notForSale ? 'TRUE' : 'FALSE'),
      ].join(','));

      const csvContent = [headers.map(h => `"${h}"`).join(','), ...rowsData].join('\n');
      const BOM = '\uFEFF'; // UTF-8 BOM for Excel compatibility
      const blob = new Blob([BOM + csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `products_export_${new Date().toISOString().split('T')[0]}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success(`Exported ${prods.length} products (${headers.length} fields each)`);
    } catch {
      toast.error('Failed to export products');
    }
  };



  return (
    <div className="flex flex-col min-h-screen">
      <Topbar title="Items & Services" />
      <main className="flex-1 p-3 sm:p-6 space-y-5 sm:space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Items & Services</h2>
            <p className="text-slate-600 text-sm mt-0.5">{products.length} item{products.length !== 1 ? 's' : ''} in master</p>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            {duplicateCount > 0 && (
              <button onClick={() => setShowDuplicateModal(true)}
                className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-semibold text-sm transition flex items-center gap-2 shadow-sm animate-pulse">
                <AlertTriangle className="w-4 h-4" />
                {duplicateCount} Duplicate{duplicateCount > 1 ? 's' : ''} Found
              </button>
            )}
            <button onClick={exportProducts} className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm transition flex items-center gap-2 shadow-sm">
              <Download className="w-4 h-4" /> Full Export (with Batch)
            </button>
            <Link href="/dashboard/masters/items/bulk" className="px-5 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 font-semibold text-sm transition flex items-center gap-2 shadow-sm">
              <Layers className="w-4 h-4" /> Bulk Entry
            </Link>
            <button onClick={() => { setEditing(null); setAddDefaultType('product'); setShowModal(true); }} className="px-5 py-2.5 rounded-xl bg-primary text-white hover:bg-primary-hover font-semibold text-sm transition flex items-center gap-2 shadow-lg shadow-primary/20">
              <Plus className="w-4 h-4" /> Add Item
            </button>
          </div>
        </div>

        {/* Filters — Ctrl+K / '/' focuses search */}
        <div className="flex gap-3 flex-wrap">
          <div className="relative flex-1 min-w-52">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-600" />
            <input ref={searchRef} value={search} onChange={e => setSearch(e.target.value)} placeholder="Search items… (Ctrl+K)"
              className="w-full pl-9 pr-12 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-900 placeholder-[#475569] focus:outline-none focus:border-[#D4D4D4] transition text-sm" />
            {(isDebouncing || (loading && search)) && (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-primary absolute right-8 top-1/2 -translate-y-1/2" />
            )}
            {search && (
              <button type="button" onClick={() => setSearch('')} aria-label="Clear search" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700">
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          {['', 'product', 'service'].map(t => (
            <button key={t} onClick={() => setTypeFilter(t)}
              className={`px-4 py-2 rounded-xl text-sm font-medium border transition ${typeFilter === t ? 'bg-primary text-white hover:bg-primary-hover border-transparent' : 'border-slate-200 text-slate-600 hover:text-slate-900 hover:border-[#D4D4D4]'}`}>
              {t === '' ? 'All' : t === 'product' ? 'Products' : 'Services'}
            </button>
          ))}
        </div>

        {/* Table */}
        {loading ? (
          <TableSkeleton rows={8} cols={7} withAvatar />
        ) : fetchError ? (
          <EmptyState
            variant="error"
            title="Could not load items"
            actionLabel="Retry"
            onAction={fetchProducts}
          />
        ) : products.length === 0 ? (
          debouncedSearch.trim() || typeFilter ? (
            <EmptyState
              variant="no-search"
              actionLabel="Clear Filters"
              onAction={() => { setSearch(''); setTypeFilter(''); }}
            />
          ) : (
            <EmptyState
              variant="no-data"
              icon={Package}
              title="No items yet"
              description="Add your products and services to start billing and tracking inventory."
              actionLabel="Add Item"
              onAction={() => { setEditing(null); setAddDefaultType('product'); setShowModal(true); }}
            />
          )
        ) : (
          <div className="glass rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200">
                    {['Item Name', 'Group/Brand', 'Unit', 'Purchase', 'Sale Price 1', 'MRP', 'GST%', 'Stock', 'Actions'].map(h => (
                      <th key={h} className="text-left px-5 py-3.5 text-slate-600 font-medium text-xs uppercase tracking-wider">{h}</th>
                    ))}
                  </tr>
                </thead>
                {/* Keyboard tip hint */}
                <caption className="sr-only">Use Arrow Up/Down to navigate rows, Enter to edit, Home/End to jump, Page Up/Down to scroll by 10</caption>
                <tbody ref={tableRef} className="divide-y divide-[#1A1A1A]">
                  {products.map((p, rowIdx) => {
                    const isDup = duplicateIds.has(p._id);
                    return (
                    <tr
                      key={p._id}
                      data-nav-row
                      tabIndex={rowIdx === 0 ? 0 : -1}
                      role="row"
                      aria-selected="false"
                      aria-label={`${p.name}, ${p.unit}, ₹${p.sellingPrice}`}
                      onDoubleClick={() => openEdit(p)}
                      className={`transition-colors group cursor-pointer ${isDup ? 'bg-amber-50 border-l-4 border-l-amber-400 hover:bg-amber-100' : 'hover:bg-[#F1F5F9]'}`}>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          {p.swatchImage ? (
                            <img src={p.swatchImage} alt={p.name} width={32} height={32} className="w-8 h-8 rounded-lg object-cover border border-slate-200 shrink-0" />
                          ) : (
                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${p.type === 'service' ? 'bg-violet-500/20 text-violet-300' : 'bg-primary/20 text-blue-300'}`}>
                              {p.type === 'service' ? 'S' : 'P'}
                            </div>
                          )}
                          <div>
                            <div className="flex items-center gap-2">
                              <p className="text-slate-900 font-medium">{p.name}</p>
                              {isDup && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-700 border border-amber-300">
                                  <Copy className="w-2.5 h-2.5" /> DUP
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 mt-0.5">
                              {p.sku && <span className="font-mono">{p.sku}</span>}
                              {p.designNo && <span>• D.No: {p.designNo}</span>}
                              {p.shadeCode && <span>• {p.shadeCode}</span>}
                              {p.fabricWidth && <span>• {p.fabricWidth}</span>}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-4 text-slate-600 text-xs">
                        {p.group && <div className="text-slate-900">{p.group}</div>}
                        {p.brand && <div>{p.brand}</div>}
                        {!p.group && !p.brand && '—'}
                      </td>
                      <td className="px-5 py-4 text-slate-600">
                        <span className="text-slate-900">{p.unit}</span>
                        {p.secondaryUnit && p.conversionRate && p.conversionRate > 0 && (
                          <div className="text-xs text-slate-500 mt-0.5">
                            <span>1 {p.unit} = {p.conversionRate} {p.secondaryUnit}</span>
                            <span className="mx-1 text-slate-300">|</span>
                            <span className="text-slate-400">1 {p.secondaryUnit} = {(1 / p.conversionRate).toFixed(4).replace(/\.?0+$/, '')} {p.unit}</span>
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-4 text-slate-600">₹{p.purchasePrice.toFixed(2)}</td>
                      <td className="px-5 py-4 text-slate-900 font-semibold">₹{p.sellingPrice.toFixed(2)}</td>
                      <td className="px-5 py-4 text-slate-600">{p.mrp ? `₹${p.mrp.toFixed(2)}` : '—'}</td>
                      <td className="px-5 py-4"><span className="px-2.5 py-1 rounded-full text-xs font-medium bg-orange-100 text-orange-700 border border-orange-200">{p.gstRate}%</span></td>
                      <td className="px-5 py-4">
                        {p.type === 'product' ? (
                          <span className={p.currentStock <= p.reorderLevel ? 'text-red-400 font-medium' : 'text-emerald-400'}>
                            {parseFloat((p.currentStock || 0).toFixed(2))} {p.unit}
                          </span>
                        ) : <span className="text-slate-600">N/A</span>}
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                          <button onClick={() => openEdit(p)} aria-label={`Edit ${p.name}`} className="p-1.5 rounded-lg hover:bg-[#E2E8F0] text-slate-600 hover:text-slate-900 transition"><Edit2 className="w-4 h-4" /></button>
                          <button onClick={() => handleDelete(p._id, p.name)} aria-label={`Delete ${p.name}`} className="p-1.5 rounded-lg hover:bg-red-900/20 text-slate-600 hover:text-red-400 transition"><Trash2 className="w-4 h-4" /></button>
                          {isDup && (
                            <button onClick={() => setShowDuplicateModal(true)} title="Manage duplicates" className="p-1.5 rounded-lg hover:bg-amber-100 text-amber-500 hover:text-amber-700 transition">
                              <GitMerge className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {showModal && (
        <QuickAddItemModal
          editingProduct={editing}
          defaultType={addDefaultType}
          defaultCategory={productCategories[0]?.name || ''}
          onClose={() => {
            setShowModal(false);
            setEditing(null);
          }}
          onAdded={() => {
            setShowModal(false);
            setEditing(null);
            fetchProducts();
          }}
          onUpdated={() => {
            setShowModal(false);
            setEditing(null);
            fetchProducts();
          }}
        />
      )}

      {/* ======= DUPLICATE MANAGER MODAL ======= */}
      {showDuplicateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-3xl shadow-2xl flex flex-col max-h-[88vh]">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-amber-50 rounded-t-2xl shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-100 flex items-center justify-center">
                  <AlertTriangle className="w-5 h-5 text-amber-600" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">Duplicate Items Manager</h3>
                  <p className="text-xs text-slate-500 mt-0.5">{duplicateCount} group{duplicateCount > 1 ? 's' : ''} of duplicate items found</p>
                </div>
              </div>
              <button onClick={() => setShowDuplicateModal(false)} className="p-2 rounded-xl hover:bg-amber-100 text-slate-500 hover:text-slate-900 transition">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Info Bar */}
            <div className="px-6 py-3 bg-amber-50/50 border-b border-amber-100 text-xs text-amber-700 flex items-center gap-2 shrink-0">
              <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
              Select which item to <strong>keep</strong> as master, then click <strong>Merge</strong> — others will be deleted. Or delete individual items.
            </div>

            {/* Body */}
            <div className="overflow-y-auto flex-1 p-4 space-y-3">
              {Object.entries(onlyDuplicates).map(([key, groupItems]) => {
                const isExpanded = expandedDupGroups[key] !== false; // default expanded
                const selectedWinner = mergeTarget[key] || groupItems[0]._id;
                return (
                  <div key={key} className="border border-amber-200 rounded-xl overflow-hidden">
                    {/* Group Header */}
                    <button
                      onClick={() => setExpandedDupGroups(prev => ({ ...prev, [key]: !isExpanded }))}
                      className="w-full flex items-center justify-between px-4 py-3 bg-amber-50 hover:bg-amber-100 transition text-left">
                      <div className="flex items-center gap-2">
                        <Copy className="w-4 h-4 text-amber-600" />
                        <span className="font-semibold text-slate-800 capitalize">{groupItems[0].name}</span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-200 text-amber-800">
                          {groupItems.length} copies
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={(e) => { e.stopPropagation(); handleMergeDuplicates(groupItems, selectedWinner); }}
                          disabled={mergingSaving}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition shadow-sm disabled:opacity-50">
                          {mergingSaving ? <Loader2 className="w-3 h-3 animate-spin" /> : <GitMerge className="w-3 h-3" />}
                          Merge
                        </button>
                        {isExpanded ? <ChevronUp className="w-4 h-4 text-slate-500" /> : <ChevronDown className="w-4 h-4 text-slate-500" />}
                      </div>
                    </button>

                    {/* Group Items */}
                    {isExpanded && (
                      <div className="divide-y divide-slate-100">
                        {groupItems.map((item, idx) => (
                          <div key={item._id} className={`flex items-center gap-3 px-4 py-3 ${selectedWinner === item._id ? 'bg-blue-50 border-l-4 border-l-blue-500' : 'bg-white hover:bg-slate-50'} transition`}>
                            {/* Radio: keep this one */}
                            <input
                              type="radio"
                              name={`winner-${key}`}
                              checked={selectedWinner === item._id}
                              onChange={() => setMergeTarget(prev => ({ ...prev, [key]: item._id }))}
                              className="w-4 h-4 text-blue-600 border-slate-300 focus:ring-blue-500"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-medium text-slate-800 text-sm truncate">{item.name}</span>
                                {selectedWinner === item._id && (
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-700">KEEP</span>
                                )}
                                {idx === 0 && selectedWinner !== item._id && (
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-500">Original</span>
                                )}
                              </div>
                              <div className="flex items-center gap-4 mt-0.5 text-xs text-slate-500">
                                <span>SKU: {item.sku || '—'}</span>
                                <span>Sale: ₹{item.sellingPrice}</span>
                                <span>Stock: {item.currentStock} {item.unit}</span>
                                <span>GST: {item.gstRate}%</span>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                onClick={() => openEdit(item)}
                                className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-500 hover:text-slate-800 transition"
                                title="Edit">
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleDelete(item._id, item.name)}
                                className="p-1.5 rounded-lg hover:bg-red-100 text-slate-500 hover:text-red-600 transition"
                                title="Delete this duplicate">
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 rounded-b-2xl flex justify-between items-center shrink-0">
              <p className="text-xs text-slate-500">
                <strong>{Object.values(onlyDuplicates).flat().length}</strong> items across <strong>{duplicateCount}</strong> duplicate groups
              </p>
              <button onClick={() => setShowDuplicateModal(false)} className="px-5 py-2 rounded-xl border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100 font-medium text-sm transition">
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

