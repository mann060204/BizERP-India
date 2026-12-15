'use client';
import { useState, useEffect, useCallback } from 'react';
import Topbar from '../../../components/layout/Topbar';
import { inventoryApi, productsApi } from '../../../lib/erp-api';
import { Search, Database, AlertCircle, TrendingDown, TrendingUp, Settings2, Loader2, X, FileDown, MapPin, ArrowRightLeft, Warehouse, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import ExportDropdown from '../../../components/shared/ExportDropdown';
import QuickAddItemModal from '../../../components/modals/QuickAddItemModal';

interface Product { _id: string; name: string; printName?: string; sku?: string; category?: string; group?: string; brand?: string; location?: string; unit: string; secondaryUnit?: string; conversionRate?: number; currentStock: number; reorderLevel: number; lowLevelLimit?: number; purchasePrice: number; sellingPrice?: number; mrp?: number; saleDiscount?: number; saleDiscountType?: string; gstRate?: number; hsnCode?: string; availableBatches?: BatchInfo[]; }
interface BatchInfo { batchNo: string; currentStock: number; mrp?: number; salePrice?: number; manufacturingDate?: string; expiryDate?: string; }

export default function InventoryPage() {
  const [inventory, setInventory] = useState<Product[]>([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'low'>('all');
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState({ totalStockValue: 0, lowStockCount: 0 });

  const [showModal, setShowModal] = useState(false);
  const [adjusting, setAdjusting] = useState<Product | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ type: 'add', quantity: 0, reason: 'Physical Count', notes: '', batchNo: '', location: '' });
  const [batches, setBatches] = useState<BatchInfo[]>([]);
  const [loadingBatches, setLoadingBatches] = useState(false);

  // Location Transfer
  const [showLocationModal, setShowLocationModal] = useState(false);
  const [locationItem, setLocationItem] = useState<Product | null>(null);
  const [newLocation, setNewLocation] = useState('');
  const [locationSaving, setLocationSaving] = useState(false);
  const [showAddItemModal, setShowAddItemModal] = useState(false);

  const fetchInventory = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await inventoryApi.list({ search, lowStock: filter === 'low' ? 'true' : '', limit: 100 });
      setInventory(data.inventory);
      setSummary({ totalStockValue: data.totalStockValue, lowStockCount: data.lowStockCount });
    } catch { toast.error('Failed to load inventory'); }
    finally { setLoading(false); }
  }, [search, filter]);

  useEffect(() => { fetchInventory(); }, [fetchInventory]);

  const openAdjust = async (p: Product) => {
    setAdjusting(p);
    setForm({ type: 'add', quantity: 0, reason: 'Physical Count', notes: '', batchNo: '', location: '' });
    setBatches([]);
    setShowModal(true);
    // Fetch batches for this product
    setLoadingBatches(true);
    try {
      const { data } = await productsApi.get(p._id);
      const productBatches = data?.product?.batches || data?.product?.availableBatches || [];
      setBatches(productBatches.filter((b: BatchInfo) => b.currentStock > 0 || true));
    } catch { setBatches([]); }
    finally { setLoadingBatches(false); }
  };

  const handleSave = async () => {
    if (!form.quantity || form.quantity <= 0) { toast.error('Enter valid quantity'); return; }
    if (!form.reason.trim()) { toast.error('Reason is required'); return; }
    setSaving(true);
    try {
      await inventoryApi.adjust({ productId: adjusting!._id, ...form });
      toast.success('Stock adjusted');
      setShowModal(false); fetchInventory();
    } catch (e: any) { toast.error(e.response?.data?.message || 'Failed to adjust stock'); }
    finally { setSaving(false); }
  };

  const openLocationTransfer = (p: Product) => {
    setLocationItem(p);
    setNewLocation(p.location || '');
    setShowLocationModal(true);
  };

  const handleLocationTransfer = async () => {
    if (!locationItem) return;
    if (!newLocation.trim()) { toast.error('Please enter a location'); return; }
    if (newLocation.trim() === (locationItem.location || '').trim()) { toast.error('New location is same as current'); return; }
    setLocationSaving(true);
    try {
      await productsApi.update(locationItem._id, { location: newLocation.trim() });
      toast.success(`"${locationItem.name}" moved to "${newLocation.trim()}"`); 
      setShowLocationModal(false);
      fetchInventory();
    } catch (e: any) { toast.error(e.response?.data?.message || 'Failed to update location'); }
    finally { setLocationSaving(false); }
  };

  const [exportingFull, setExportingFull] = useState(false);
  const fullExportWithBatches = async () => {
    setExportingFull(true);
    const toastId = toast.loading('Preparing full inventory export...');
    try {
      const { data } = await productsApi.list({ limit: 1000, type: 'product' });
      const products: any[] = data.products || [];
      const rows: any[] = [];

      const escape = (val: any) => `"${String(val ?? '').replace(/"/g, '""')}"`;

      const headers = [
        'Category', 'Brand', 'Group', 'SubGroup',
        'Item Code / SKU', 'Product Name', 'Supplier / Mill Name', 'Print Name',
        'Design No. (D.No.)', 'Colour / Shade Code', 'Catalogue / Book Name',
        'Material / Fabric Type', 'Fabric Width (Panna)', 'Size / Dimension', 'Roll / Thaan Length',
        'Purchase Price (Rs)', 'MRP (Rs)',
        'Sale Price 1 (Retail) (Rs)', 'Sale Price 2 (Wholesale) (Rs)', 'Sale Price 3 (Rs)', 'Min. Sale Price (Rs)',
        'Sale Discount', 'Sale Discount Type',
        'Unit', 'Secondary Unit', 'Conversion Rate',
        'Opening Stock', 'Opening Stock Value (Rs)', 'Current Stock',
        'Reorder Level', 'Low Level Limit',
        'HSN / SAC Code', 'GST Rate (%)', 'Cess Rate (%)', 'IGST Rate (%)',
        'Product Type', 'Location/Rack', 'Batch No.',
        'Product Description',
        'Print Description', 'One Click Sale', 'Enable Tracking', 'Print Batch No', 'Print Expiry Date', 'Not For Sale',
        // Batch detail columns
        'Batch No (Detail)', 'Batch Stock', 'Batch Sale Price', 'Batch MRP', 'Mfg Date', 'Expiry Date',
      ];

      for (const p of products) {
        const batches: BatchInfo[] = p.availableBatches || [];
        const baseValues = [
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
          escape(p.batchNo || ''),
          escape(p.description || ''),
          escape(p.printDescription ? 'TRUE' : 'FALSE'),
          escape(p.oneClickSale ? 'TRUE' : 'FALSE'),
          escape(p.enableTracking ? 'TRUE' : 'FALSE'),
          escape(p.printBatchNo ? 'TRUE' : 'FALSE'),
          escape(p.printExpiryDate ? 'TRUE' : 'FALSE'),
          escape(p.notForSale ? 'TRUE' : 'FALSE'),
        ];

        if (batches.length > 0) {
          for (const b of batches) {
            rows.push([
              ...baseValues,
              escape(b.batchNo || ''),
              escape(b.currentStock || 0),
              escape(b.salePrice || ''),
              escape(b.mrp || ''),
              escape(b.manufacturingDate ? new Date(b.manufacturingDate).toISOString().split('T')[0] : ''),
              escape(b.expiryDate ? new Date(b.expiryDate).toISOString().split('T')[0] : ''),
            ].join(','));
          }
        } else {
          rows.push([
            ...baseValues,
            escape(''), escape(''), escape(''), escape(''), escape(''), escape(''),
          ].join(','));
        }
      }

      const BOM = '\uFEFF';
      const csvContent = [headers.map(h => `"${h}"`).join(','), ...rows].join('\n');
      const blob = new Blob([BOM + csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Full_Inventory_Export_${new Date().toISOString().split('T')[0]}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success(`Exported ${rows.length} rows (${products.length} products) — ${headers.length} columns`, { id: toastId });
    } catch (e: any) {
      toast.error('Export failed: ' + (e.message || 'Unknown error'), { id: toastId });
    } finally {
      setExportingFull(false);
    }
  };

  return (
    <div className="flex flex-col min-h-screen">
      <Topbar title="Inventory Management" />
      <main className="flex-1 p-6 space-y-6">
        {/* KPI Row */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="glass rounded-2xl p-4">
            <p className="text-slate-600 text-xs font-medium uppercase tracking-wider mb-1">Total Stock Value</p>
            <p className="text-xl font-bold text-emerald-400">₹{(summary.totalStockValue || 0).toFixed(2)}</p>
            <p className="text-slate-600 text-xs mt-0.5">Based on purchase price</p>
          </div>
          <div className="glass rounded-2xl p-4">
            <p className="text-slate-600 text-xs font-medium uppercase tracking-wider mb-1">Low Stock Alerts</p>
            <p className="text-xl font-bold text-red-400">{summary.lowStockCount || 0} items</p>
            <p className="text-slate-600 text-xs mt-0.5">Below reorder level</p>
          </div>
          <div className="glass rounded-2xl p-4">
            <p className="text-slate-600 text-xs font-medium uppercase tracking-wider mb-1">Total Items Tracked</p>
            <p className="text-xl font-bold text-blue-400">{inventory.length}</p>
            <p className="text-slate-600 text-xs mt-0.5">Active products</p>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="relative max-w-sm flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-600" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search products..."
              className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-900 placeholder-[#475569] focus:outline-none focus:border-[#D4D4D4] transition text-sm" />
          </div>
          <div className="flex rounded-xl overflow-hidden border border-slate-200">
            {[{ id: 'all', label: 'All Items' }, { id: 'low', label: 'Low Stock' }].map(f => (
              <button key={f.id} onClick={() => setFilter(f.id as any)}
                className={`px-4 py-2 text-sm font-medium transition ${filter === f.id ? 'bg-primary text-white hover:bg-primary-hover' : 'bg-white text-slate-600 hover:text-slate-900'}`}>
                {f.label}
              </button>
            ))}
          </div>
            <ExportDropdown 
              data={inventory}
              filename={`Inventory_Export_${filter}`}
              columns={[
                { header: 'Name', key: 'name' },
                { header: 'Print Name', key: 'printName' },
                { header: 'SKU', key: 'sku' },
                { header: 'Category', key: 'category' },
                { header: 'Group', key: 'group' },
                { header: 'Brand', key: 'brand' },
                { header: 'Unit', key: 'unit' },
                { header: 'Secondary Unit', key: 'secondaryUnit' },
                { header: 'Conversion Rate', key: 'conversionRate' },
                { header: 'Selling Price', key: 'sellingPrice' },
                { header: 'Purchase Price', key: 'purchasePrice' },
                { header: 'MRP', key: 'mrp' },
                { header: 'Sale Discount', key: 'saleDiscount' },
                { header: 'Discount Type', key: 'saleDiscountType' },
                { header: 'GST %', key: 'gstRate' },
                { header: 'HSN Code', key: 'hsnCode' },
                { header: 'Stock', render: (p) => p.currentStock || 0 }
              ]}
            />
            <button
              onClick={fullExportWithBatches}
              disabled={exportingFull}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 font-semibold text-sm transition shadow-sm disabled:opacity-60 whitespace-nowrap"
              title="Export ALL product data including batches. Re-upload this file via Bulk Import."
            >
              {exportingFull ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />}
              Full Export (with Batches)
            </button>
            <button
              type="button"
              onClick={() => setShowAddItemModal(true)}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-white hover:bg-primary-hover font-semibold text-sm transition shadow-sm whitespace-nowrap"
            >
              <Plus className="w-4 h-4" /> Add Item
            </button>
        </div>

        {/* Table */}
        {loading ? (
          <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 text-slate-700 animate-spin" /></div>
        ) : inventory.length === 0 ? (
          <div className="glass rounded-2xl p-16 text-center">
            <Database className="w-14 h-14 text-[#1A1A1A] mx-auto mb-4" />
            <p className="text-slate-900 font-semibold text-lg">No inventory items found</p>
            <p className="text-slate-600 text-sm mt-1">Make sure you have added Products in the Masters section.</p>
          </div>
        ) : (
          <div className="glass rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200">
                    {['Product', 'SKU', 'Category', 'Location', 'Current Stock', 'Stock Value', 'Status', 'Actions'].map(h => (
                      <th key={h} className="text-left px-5 py-3.5 text-slate-600 font-medium text-xs uppercase tracking-wider">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1A1A1A]">
                  {inventory.map((p) => {
                    const isLow = p.currentStock <= p.reorderLevel;
                    return (
                      <tr key={p._id} className="hover:bg-[#F1F5F9] transition-colors group">
                        <td className="px-5 py-4 text-slate-900 font-medium">{p.name}</td>
                        <td className="px-5 py-4 text-slate-600 font-mono text-xs">{p.sku || '—'}</td>
                        <td className="px-5 py-4 text-slate-600">{p.category || '—'}</td>
                        <td className="px-5 py-4 text-slate-600">
                          <div className="flex items-center gap-1.5">
                            <MapPin className="w-3 h-3 text-slate-400 flex-shrink-0" />
                            <span>{p.location || '—'}</span>
                          </div>
                        </td>
                        <td className="px-5 py-4 font-bold text-slate-900">{parseFloat((p.currentStock || 0).toFixed(2))} {p.unit}</td>
                        <td className={`px-5 py-4 font-semibold ${isLow ? 'text-red-500' : 'text-emerald-400'}`}>₹{(p.currentStock * p.purchasePrice).toFixed(2)}</td>
                        <td className="px-5 py-4">
                          {isLow ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium text-red-700 bg-red-50 border border-red-200"><AlertCircle className="w-3 h-3" /> Low Stock</span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200">In Stock</span>
                          )}
                        </td>
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                            <button onClick={() => openAdjust(p)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:text-slate-900 hover:border-[#D4D4D4] transition text-xs font-medium">
                              <Settings2 className="w-3.5 h-3.5" /> Adjust
                            </button>
                            <button onClick={() => openLocationTransfer(p)} title="Transfer location / godown" className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-violet-200 text-violet-600 hover:bg-violet-50 hover:border-violet-400 transition text-xs font-medium">
                              <ArrowRightLeft className="w-3.5 h-3.5" /> Transfer
                            </button>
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

      {/* Adjust Modal */}
      {showModal && adjusting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-50 backdrop-blur-sm">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-2xl">
            <div className="flex items-center justify-between p-6 border-b border-slate-200">
              <h3 className="text-slate-900 font-bold text-lg">Adjust Stock</h3>
              <button onClick={() => setShowModal(false)} className="text-slate-600 hover:text-slate-900 transition"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <p className="text-xs text-slate-600">Product</p>
                <p className="text-slate-900 font-semibold">{adjusting.name}</p>
                <p className="text-xs text-slate-600 mt-0.5">Current Stock: {parseFloat((adjusting.currentStock || 0).toFixed(2))} {adjusting.unit}</p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Adjustment Type</label>
                <div className="flex rounded-xl overflow-hidden border border-slate-200">
                  {[{ id: 'add', label: 'Add Stock', icon: TrendingUp }, { id: 'subtract', label: 'Reduce Stock', icon: TrendingDown }].map(t => (
                    <button key={t.id} type="button" onClick={() => setForm({ ...form, type: t.id })}
                      className={`flex-1 py-2.5 text-sm font-medium flex items-center justify-center gap-2 transition ${form.type === t.id ? (t.id === 'add' ? 'bg-green-400/20 text-green-400' : 'bg-red-400/20 text-red-400') : 'bg-[#F1F5F9] text-slate-600 hover:text-slate-900'}`}>
                      <t.icon className="w-4 h-4" /> {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Quantity to {form.type === 'add' ? 'Add' : 'Remove'}</label>
                <input type="number" value={form.quantity} onChange={e => setForm({ ...form, quantity: parseFloat(e.target.value) || 0 })} min="0" step="0.001"
                  className="w-full px-3 py-2.5 rounded-lg bg-[#F1F5F9] border border-slate-200 text-slate-900 focus:outline-none focus:border-[#D4D4D4] text-sm transition" />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Batch No. <span className="text-slate-400">(Optional)</span></label>
                {loadingBatches ? (
                  <div className="flex items-center gap-2 text-xs text-slate-500 py-2"><Loader2 className="w-3 h-3 animate-spin" /> Loading batches...</div>
                ) : batches.length > 0 ? (
                  <select value={form.batchNo} onChange={e => setForm({ ...form, batchNo: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg bg-[#F1F5F9] border border-slate-200 text-slate-900 focus:outline-none focus:border-[#D4D4D4] text-sm transition">
                    <option value="">— No Batch —</option>
                    {batches.map(b => (
                      <option key={b.batchNo} value={b.batchNo}>{b.batchNo} (Stock: {parseFloat((b.currentStock || 0).toFixed(2))})</option>
                    ))}
                  </select>
                ) : (
                  <input value={form.batchNo} onChange={e => setForm({ ...form, batchNo: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-lg bg-[#F1F5F9] border border-slate-200 text-slate-900 focus:outline-none focus:border-[#D4D4D4] text-sm transition"
                    placeholder="Enter batch number (optional)" />
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Location / Godown <span className="text-slate-400">(Optional)</span></label>
                <input value={form.location} onChange={e => setForm({ ...form, location: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-lg bg-[#F1F5F9] border border-slate-200 text-slate-900 focus:outline-none focus:border-[#D4D4D4] text-sm transition"
                  placeholder="e.g. Rack A1" />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Reason</label>
                <select value={form.reason} onChange={e => setForm({ ...form, reason: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-lg bg-[#F1F5F9] border border-slate-200 text-slate-900 focus:outline-none focus:border-[#D4D4D4] text-sm transition">
                  {['Physical Count', 'Damage / Spoilage', 'Return to Supplier', 'Internal Consumption', 'Data Entry Error'].map(r => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">Notes (Optional)</label>
                <textarea value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} rows={2}
                  className="w-full px-3 py-2 rounded-lg bg-[#F1F5F9] border border-slate-200 text-slate-900 focus:outline-none focus:border-[#D4D4D4] text-sm transition resize-none" />
              </div>
            </div>
            <div className="flex gap-3 p-6 border-t border-slate-200">
              <button onClick={() => setShowModal(false)} className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:text-slate-900 hover:border-[#D4D4D4] font-medium text-sm transition">Cancel</button>
              <button onClick={handleSave} disabled={saving} className={`flex-1 py-2.5 rounded-xl text-slate-900 font-semibold text-sm hover:opacity-90 disabled:opacity-60 transition flex items-center justify-center gap-2 ${form.type === 'add' ? 'bg-green-500' : 'bg-red-500'}`}>
                {saving && <Loader2 className="w-4 h-4 animate-spin" />} Confirm Adjustment
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======= LOCATION / GODOWN TRANSFER MODAL ======= */}
      {showLocationModal && locationItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-2xl">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-violet-50 rounded-t-2xl">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-violet-100 flex items-center justify-center">
                  <Warehouse className="w-5 h-5 text-violet-600" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">Location / Godown Transfer</h3>
                  <p className="text-xs text-slate-500 mt-0.5">Change storage location (Renk / Godown)</p>
                </div>
              </div>
              <button onClick={() => setShowLocationModal(false)} className="p-2 rounded-xl hover:bg-violet-100 text-slate-500 hover:text-slate-900 transition">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {/* Item Info */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-xs text-slate-500 font-medium uppercase tracking-wider mb-1">Item</p>
                <p className="text-slate-900 font-semibold text-sm">{locationItem.name}</p>
                {locationItem.sku && <p className="text-xs text-slate-500 font-mono mt-0.5">SKU: {locationItem.sku}</p>}
                <p className="text-xs text-slate-500 mt-0.5">Stock: {parseFloat((locationItem.currentStock || 0).toFixed(2))} {locationItem.unit}</p>
              </div>

              {/* From → To */}
              <div className="flex items-center gap-3">
                <div className="flex-1">
                  <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1.5">Current Location</p>
                  <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-slate-100 border border-slate-200">
                    <MapPin className="w-3.5 h-3.5 text-slate-400" />
                    <span className="text-sm text-slate-700 font-medium">{locationItem.location || 'Not set'}</span>
                  </div>
                </div>
                <div className="mt-5">
                  <ArrowRightLeft className="w-5 h-5 text-violet-400" />
                </div>
                <div className="flex-1">
                  <p className="text-[11px] font-semibold text-violet-600 uppercase tracking-wider mb-1.5">New Location</p>
                  <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-violet-50 border border-violet-200 focus-within:border-violet-400 transition">
                    <MapPin className="w-3.5 h-3.5 text-violet-400" />
                    <input
                      autoFocus
                      value={newLocation}
                      onChange={e => setNewLocation(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && handleLocationTransfer()}
                      placeholder="Enter location..."
                      className="flex-1 bg-transparent text-sm text-slate-900 placeholder-violet-300 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Quick Presets */}
              <div>
                <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-2">Quick Presets</p>
                <div className="flex flex-wrap gap-2">
                  {['Godown 1', 'Godown 2', 'Godown 3', 'Shop Floor', 'Store Room', 'Main Rack', 'Cold Storage', 'Dispatch Area'].map(loc => (
                    <button
                      key={loc}
                      onClick={() => setNewLocation(loc)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition ${
                        newLocation === loc
                          ? 'bg-violet-600 border-violet-600 text-white'
                          : 'border-slate-200 text-slate-600 hover:border-violet-300 hover:text-violet-700 hover:bg-violet-50'
                      }`}>
                      {loc}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="flex gap-3 px-6 py-4 border-t border-slate-200 bg-slate-50 rounded-b-2xl">
              <button onClick={() => setShowLocationModal(false)} className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-white font-medium text-sm transition">
                Cancel
              </button>
              <button
                onClick={handleLocationTransfer}
                disabled={locationSaving || !newLocation.trim()}
                className="flex-1 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-semibold text-sm transition flex items-center justify-center gap-2 disabled:opacity-60 shadow-md shadow-violet-200">
                {locationSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRightLeft className="w-4 h-4" />}
                Confirm Transfer
              </button>
            </div>
          </div>
        </div>
      )}

      {showAddItemModal && (
        <QuickAddItemModal
          onClose={() => setShowAddItemModal(false)}
          onAdded={() => {
            setShowAddItemModal(false);
            fetchInventory();
          }}
        />
      )}
    </div>
  );
}
