// @ts-nocheck
'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useFocusTrap, useGlobalShortcuts } from '../../hooks/useKeyboardNav';
import { productsApi, businessApi, suppliersApi } from '../../lib/erp-api';
import { X, Loader2, Layers, Plus, RefreshCw, Camera, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import QuickCategoryModal from './QuickCategoryModal';

const GST_RATES = [0, 5, 12, 18, 28];
const UNITS = [
  'Nos', 'Mtr', 'Pcs', 'Set', 'Box', 'Rolls', 'Yards', 'Feet',
  'Bags', 'Bale', 'Bundles', 'Buckles', 'Bottles', 'Bunches', 'Cans',
  'Cubic meters', 'Cubic centimeters', 'Centimeters', 'Cartons', 'Dozens',
  'Drums', 'Grams', 'Gross', 'Gallons', 'Hours', 'Job', 'Kilograms',
  'Kilometers', 'Liters', 'Meters', 'Metric ton', 'Milligrams', 'Milliliters',
  'Numbers', 'Packs', 'Pieces', 'Pairs', 'Quintals', 'Sets',
  'Square feet', 'Square meters', 'Tablets', 'Thousands', 'Tons', 'Tubes',
];

const MATERIAL_TYPES = [
  'Blackout', 'Sheer', 'Velvet', 'Cotton', 'Linen', 'Jacquard',
  'Silk', 'Polyester', 'Chenille', 'Leatherette', 'Satin', 'Rayon', 'Blend', 'Other',
];

const FABRIC_WIDTHS = ['48"', '54"', '60"', '108"', '110"', '120"', 'N/A'];

const PRODUCT_TYPES = [
  'Fabric',
  'Ready-made',
  'Customized',
  'General',
  'Raw Material',
  'Finished Good',
  'WIP Component',
  'Consumable',
  'Service',
];

export const emptyItemForm = {
  name: '',
  printName: '',
  group: '',
  subGroup: '',
  brand: '',
  type: 'product',
  sku: '',
  supplierMillName: '',
  hsnCode: '',
  category: '',
  unit: 'Nos',
  secondaryUnit: '',
  conversionRate: 1,
  purchasePrice: 0,
  sellingPrice: 0,
  sellingPrice2: 0,
  sellingPrice3: 0,
  minSalePrice: 0,
  mrp: 0,
  openingStock: 0,
  openingStockValue: 0,
  reorderLevel: 5,
  lowLevelLimit: 0,
  gstRate: '',
  cessRate: 0,
  igstRate: 0,
  saleDiscount: 0,
  saleDiscountType: 'percentage',
  location: '',
  batchNo: '',
  designNo: '',
  shadeCode: '',
  catalogueName: '',
  materialType: '',
  fabricWidth: '',
  sizeDimension: '',
  rollLength: '',
  swatchImage: '',
  description: '',
  productType: 'Fabric',
  printDescription: false,
  printBatchNo: false,
  oneClickSale: false,
  enableTracking: false,
  printExpiryDate: false,
  notForSale: false,
  secSalePriceType: 'fixed',
  secSalePrice: 0,
  secMrp: 0,
  secMinSalePrice: 0,
  isDefaultSecondaryUnit: false,
};

const FIELD_CLS =
  'w-full px-3 py-2 rounded-lg bg-white border border-slate-300/90 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-900/5 text-sm transition';
const LABEL_CLS =
  'text-[10.5px] font-semibold text-slate-500 mb-1 uppercase tracking-wider flex items-center justify-between';

const Input = ({
  label,
  required = false,
  type = 'text',
  keyName,
  form,
  setForm,
  placeholder = '',
  listId,
  onQuickAdd,
}: any) => (
  <div>
    <label className={LABEL_CLS}>
      <span>
        {label} {required && <span className="text-rose-600">*</span>}
      </span>
      {onQuickAdd && (
        <button
          type="button"
          onClick={onQuickAdd}
          className="text-slate-500 hover:text-slate-900 px-1 rounded transition"
          title={`Quick Add ${label}`}
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      )}
    </label>
    <input
      type={type === 'number' ? 'text' : type}
      inputMode={type === 'number' ? 'decimal' : undefined}
      list={listId}
      value={form[keyName] === 0 && type === 'number' ? '' : (form[keyName] ?? '')}
      onChange={(e) => setForm({ ...form, [keyName]: e.target.value })}
      onBlur={
        type === 'number'
          ? (e) => setForm({ ...form, [keyName]: parseFloat(e.target.value) || 0 })
          : undefined
      }
      placeholder={placeholder}
      className={FIELD_CLS}
    />
  </div>
);

const Select = ({
  label,
  required = false,
  keyName,
  form,
  setForm,
  options,
  placeholder = 'Select...',
  onQuickAdd,
}: any) => (
  <div>
    <label className={LABEL_CLS}>
      <span>
        {label} {required && <span className="text-rose-600">*</span>}
      </span>
      {onQuickAdd && (
        <button
          type="button"
          onClick={onQuickAdd}
          className="text-slate-500 hover:text-slate-900 px-1 rounded transition"
          title={`Quick Add ${label}`}
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      )}
    </label>
    <select
      value={form[keyName] ?? ''}
      onChange={(e) => setForm({ ...form, [keyName]: e.target.value })}
      className={FIELD_CLS}
    >
      {options.map((o: any) => (
        <option key={String(o)} value={o}>
          {o === '' ? placeholder : o}
        </option>
      ))}
    </select>
  </div>
);

const Checkbox = ({ label, keyName, form, setForm, danger = false, badge }: any) => (
  <label
    className={`flex items-center gap-2 text-xs sm:text-[13px] cursor-pointer select-none ${
      danger ? 'text-rose-500 font-medium' : 'text-slate-700'
    }`}
  >
    <input
      type="checkbox"
      checked={Boolean(form[keyName])}
      onChange={(e) => setForm({ ...form, [keyName]: e.target.checked })}
      className="w-4 h-4 rounded border-slate-300 text-[#B94A2E] focus:ring-[#B94A2E]/30 cursor-pointer"
    />
    <span>{label}</span>
    {badge && (
      <span className="text-[10px] bg-amber-100 text-amber-800 border border-amber-200 px-1.5 py-0.5 rounded font-semibold">
        {badge}
      </span>
    )}
  </label>
);

function mapProductToForm(p: any, defaultType: 'product' | 'service' = 'product') {
  if (!p) return { ...emptyItemForm, type: defaultType };
  return {
    ...emptyItemForm,
    name: p.name || '',
    printName: p.printName || '',
    category: p.category || '',
    group: p.group || '',
    subGroup: p.subGroup || '',
    brand: p.brand || '',
    type: p.type || defaultType,
    sku: p.sku || '',
    supplierMillName: p.supplierMillName || '',
    hsnCode: p.hsnCode || '',
    unit: p.unit || 'Nos',
    secondaryUnit: p.secondaryUnit || '',
    conversionRate: p.conversionRate || 1,
    purchasePrice: p.purchasePrice || 0,
    sellingPrice: p.sellingPrice || 0,
    sellingPrice2: p.sellingPrice2 || 0,
    sellingPrice3: p.sellingPrice3 || 0,
    minSalePrice: p.minSalePrice || 0,
    mrp: p.mrp || 0,
    openingStock: p.openingStock || 0,
    openingStockValue: p.openingStockValue || 0,
    reorderLevel: p.reorderLevel ?? 5,
    lowLevelLimit: p.lowLevelLimit || 0,
    gstRate: p.gstRate !== undefined && p.gstRate !== null ? String(p.gstRate) : '',
    cessRate: p.cessRate || 0,
    igstRate: p.igstRate || 0,
    saleDiscount: p.saleDiscount || 0,
    saleDiscountType: p.saleDiscountType || 'percentage',
    location: p.location || '',
    batchNo: p.batchNo || '',
    designNo: p.designNo || '',
    shadeCode: p.shadeCode || '',
    catalogueName: p.catalogueName || '',
    materialType: p.materialType || '',
    fabricWidth: p.fabricWidth || '',
    sizeDimension: p.sizeDimension || '',
    rollLength: p.rollLength || '',
    swatchImage: p.swatchImage || '',
    description: p.description || '',
    productType: p.productType || 'Fabric',
    printDescription: Boolean(p.printDescription),
    printBatchNo: Boolean(p.printBatchNo),
    oneClickSale: Boolean(p.oneClickSale),
    enableTracking: Boolean(p.enableTracking),
    printExpiryDate: Boolean(p.printExpiryDate),
    notForSale: Boolean(p.notForSale),
    secSalePriceType: p.secSalePriceType || 'fixed',
    secSalePrice: p.secSalePrice || 0,
    secMrp: p.secMrp || 0,
    secMinSalePrice: p.secMinSalePrice || 0,
    isDefaultSecondaryUnit: Boolean(p.isDefaultSecondaryUnit),
  };
}

interface QuickAddItemModalProps {
  onClose: () => void;
  onAdded?: (product: any) => void;
  onUpdated?: (product: any) => void;
  editingProduct?: any | null;
  defaultType?: 'product' | 'service';
  defaultCategory?: string;
}

export default function QuickAddItemModal({
  onClose,
  onAdded,
  onUpdated,
  editingProduct = null,
  defaultType = 'product',
  defaultCategory = '',
}: QuickAddItemModalProps) {
  const isEditing = Boolean(editingProduct?._id);
  const modalRef = useRef<HTMLDivElement>(null);
  const unitModalRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [showUnitModal, setShowUnitModal] = useState(false);
  const [form, setForm] = useState<any>(() => {
    const initial = mapProductToForm(editingProduct, defaultType);
    if (!editingProduct && defaultCategory) initial.category = defaultCategory;
    return initial;
  });
  const [saving, setSaving] = useState(false);
  const [businessSubtitle, setBusinessSubtitle] = useState('Inventory Form');
  const [productCategories, setProductCategories] = useState<any[]>([]);
  const [suppliersList, setSuppliersList] = useState<string[]>([]);
  const [dynamicUnits, setDynamicUnits] = useState<string[]>(UNITS);
  const [quickCategoryMode, setQuickCategoryMode] = useState<
    'category' | 'brand' | 'group' | 'subgroup' | null
  >(null);

  useEffect(() => {
    const initial = mapProductToForm(editingProduct, defaultType);
    if (!editingProduct && defaultCategory) initial.category = defaultCategory;
    setForm(initial);
  }, [editingProduct, defaultType, defaultCategory]);

  const fetchSettings = useCallback(async () => {
    try {
      const [bRes, sRes] = await Promise.all([
        businessApi.getProfile(),
        suppliersApi.list({ limit: 300 }).catch(() => ({ data: { suppliers: [] } })),
      ]);
      const biz = bRes.data?.business;
      if (biz) {
        const parts = [biz.name, biz.tagline || biz.businessType, biz.city].filter(Boolean);
        if (parts.length > 0) setBusinessSubtitle(parts.join(' • '));
        setProductCategories(biz.productCategories || []);
        const bizUnits = biz.units || [];
        if (bizUnits.length > 0) {
          setDynamicUnits(Array.from(new Set([...bizUnits, ...UNITS])));
        }
      }
      const supNames = (sRes.data?.suppliers || [])
        .map((s: any) => s?.name)
        .filter(Boolean);
      setSuppliersList(Array.from(new Set(supNames)));
    } catch (e) {
      console.error('Failed to load business settings', e);
    }
  }, []);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  const handleSwatchUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Please select a valid image file');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 420;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const compressed = canvas.toDataURL('image/jpeg', 0.78);
          setForm((prev: any) => ({ ...prev, swatchImage: compressed }));
        } else {
          setForm((prev: any) => ({ ...prev, swatchImage: String(reader.result || '') }));
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSave = async () => {
    if (!String(form.name || '').trim()) {
      toast.error('Product Name is required');
      return;
    }
    const sell1 = parseFloat(form.sellingPrice) || 0;
    if (sell1 <= 0) {
      toast.error('Sale Price 1 (Retail) must be greater than 0');
      return;
    }
    if (form.secondaryUnit && form.secondaryUnit !== form.unit) {
      const hasRate = parseFloat(form.conversionRate) > 0;
      if (!hasRate && !form.enableTracking) {
        toast.error(
          `Second Unit is set to "${form.secondaryUnit}". Set a conversion rate or enable "Track by Batch".`
        );
        return;
      }
    }

    setSaving(true);
    try {
      const numFields = [
        'purchasePrice',
        'sellingPrice',
        'sellingPrice2',
        'sellingPrice3',
        'minSalePrice',
        'mrp',
        'openingStock',
        'openingStockValue',
        'reorderLevel',
        'lowLevelLimit',
        'cessRate',
        'igstRate',
        'saleDiscount',
        'conversionRate',
        'secSalePrice',
        'secMrp',
        'secMinSalePrice',
      ];
      const payload: any = { ...form };
      for (const f of numFields) {
        payload[f] = parseFloat(payload[f]) || 0;
      }
      if (payload.type === 'service' || String(payload.productType || '').toLowerCase() === 'service') {
        payload.type = 'service';
        payload.enableTracking = false;
        payload.openingStock = 0;
        payload.openingStockValue = 0;
      } else if (payload.openingStock < 0) {
        toast.error('Opening stock cannot be negative');
        setSaving(false);
        return;
      }
      payload.gstRate =
        form.gstRate === '' || form.gstRate === undefined || form.gstRate === null
          ? 0
          : parseFloat(form.gstRate) || 0;

      if (isEditing) {
        const { data } = await productsApi.update(editingProduct._id, payload);
        toast.success('Item updated');
        if (onUpdated) onUpdated(data.product);
        else if (onAdded) onAdded(data.product);
      } else {
        payload.currentStock = payload.openingStock;
        const { data } = await productsApi.create(payload);
        toast.success('Item created');
        if (onAdded) onAdded(data.product);
      }
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Failed to save item');
    } finally {
      setSaving(false);
    }
  };

  useFocusTrap(modalRef, !showUnitModal && !quickCategoryMode, onClose);
  useFocusTrap(unitModalRef, showUnitModal, () => setShowUnitModal(false));
  useGlobalShortcuts({ onSave: handleSave });

  const availableCategories = productCategories.map((c: any) => c.name);
  const currentCat = productCategories.find((c: any) => c.name === form.category);
  const availableBrands = currentCat ? (currentCat.brands || []).map((b: any) => b.name) : [];
  const currentBrand = (currentCat?.brands || []).find((b: any) => b.name === form.brand);
  const availableGroups = currentBrand ? (currentBrand.groups || []).map((g: any) => g.name) : [];
  const currentGroup = (currentBrand?.groups || []).find((g: any) => g.name === form.group);
  const availableSubGroups = currentGroup ? currentGroup.subGroups || [] : [];

  return (
    <>
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-label={isEditing ? 'Edit Item' : 'Add New Item'}
        className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-5 bg-slate-900/45 backdrop-blur-[2px]"
      >
        <div className="bg-[#F4F6F9] border border-slate-200 rounded-2xl w-full max-w-6xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 bg-white border-b border-slate-200 shrink-0">
            <div>
              <h3 className="text-slate-900 font-bold text-lg leading-tight">
                {isEditing ? 'Edit Item' : 'Add New Item'}
              </h3>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <span className="text-xs text-slate-500">{businessSubtitle}</span>
                <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200/80 text-amber-800 text-[10.5px] font-semibold">
                  Inventory Form
                </span>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={fetchSettings}
                className="flex items-center gap-1.5 text-xs font-semibold text-[#B94A2E] hover:text-[#9F3D24] px-2.5 py-1.5 rounded-lg hover:bg-rose-50 transition"
                title="Refresh Categories & Suppliers"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh Categories</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-900 transition"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-5">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
              {/* LEFT COLUMN */}
              <div className="space-y-5">
                {/* 1. Product & Classification Details */}
                <section className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
                  <h4 className="text-sm font-bold text-slate-900 pb-2.5 mb-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
                    <span>Product &amp; Classification Details</span>
                    <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-semibold">
                      <button
                        type="button"
                        onClick={() => setForm((p: any) => ({ ...p, type: 'product' }))}
                        className={`px-2.5 py-1 rounded-md transition ${form.type !== 'service' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
                      >
                        Product
                      </button>
                      <button
                        type="button"
                        onClick={() => setForm((p: any) => ({ ...p, type: 'service', enableTracking: false, openingStock: 0, openingStockValue: 0 }))}
                        className={`px-2.5 py-1 rounded-md transition ${form.type === 'service' ? 'bg-violet-600 text-white shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
                      >
                        Service
                      </button>
                    </div>
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <Select
                      label="Category"
                      keyName="category"
                      options={['', ...availableCategories]}
                      form={form}
                      onQuickAdd={() => setQuickCategoryMode('category')}
                      setForm={(nf: any) => {
                        if (nf.category !== form.category) {
                          nf.brand = '';
                          nf.group = '';
                          nf.subGroup = '';
                        }
                        if (['service', 'services'].includes(String(nf.category || '').trim().toLowerCase())) {
                          nf.type = 'service';
                          nf.enableTracking = false;
                          nf.openingStock = 0;
                        }
                        setForm(nf);
                      }}
                    />
                    <Select
                      label="Brand"
                      keyName="brand"
                      options={['', ...availableBrands]}
                      form={form}
                      onQuickAdd={() => setQuickCategoryMode('brand')}
                      setForm={(nf: any) => {
                        if (nf.brand !== form.brand) {
                          nf.group = '';
                          nf.subGroup = '';
                        }
                        setForm(nf);
                      }}
                    />
                    <Select
                      label="Group"
                      keyName="group"
                      options={['', ...availableGroups]}
                      form={form}
                      onQuickAdd={() => setQuickCategoryMode('group')}
                      setForm={(nf: any) => {
                        if (nf.group !== form.group) nf.subGroup = '';
                        setForm(nf);
                      }}
                    />
                    <Select
                      label="Subgroup"
                      keyName="subGroup"
                      options={['', ...availableSubGroups]}
                      form={form}
                      onQuickAdd={() => setQuickCategoryMode('subgroup')}
                      setForm={setForm}
                    />
                    <Input
                      label="Item Code / SKU"
                      keyName="sku"
                      form={form}
                      setForm={setForm}
                      placeholder="Enter code"
                    />
                    <Input
                      label="Product Name"
                      keyName="name"
                      required
                      form={form}
                      setForm={setForm}
                      placeholder="Enter name"
                    />
                    <div>
                      <Input
                        label="Supplier / Mill Name"
                        keyName="supplierMillName"
                        form={form}
                        setForm={setForm}
                        listId="bizerp-supplier-mills"
                        placeholder="Select or enter supplier..."
                      />
                      <datalist id="bizerp-supplier-mills">
                        {suppliersList.map((name) => (
                          <option key={name} value={name} />
                        ))}
                      </datalist>
                    </div>
                    <Input
                      label="Print Name (Optional)"
                      keyName="printName"
                      form={form}
                      setForm={setForm}
                      placeholder="Enter print name"
                    />
                  </div>
                </section>

                {/* 2. Fabric & Design Specifications (Item-wise) */}
                <section className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
                  <h4 className="text-sm font-bold text-slate-900 pb-2.5 mb-3.5 border-b border-slate-200">
                    Fabric &amp; Design Specifications (Item-wise)
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <Input
                      label="Design No. (D.No.)"
                      keyName="designNo"
                      form={form}
                      setForm={setForm}
                      placeholder="e.g., D-1045, Royal Leaf"
                    />
                    <Input
                      label="Colour / Shade Code"
                      keyName="shadeCode"
                      form={form}
                      setForm={setForm}
                      placeholder="e.g., Gold Beige - 402, Crimson"
                    />
                    <Input
                      label="Catalogue / Book Name"
                      keyName="catalogueName"
                      form={form}
                      setForm={setForm}
                      placeholder="e.g., Heritage Volume 3"
                    />
                    <div>
                      <Input
                        label="Material / Fabric Type"
                        keyName="materialType"
                        form={form}
                        setForm={setForm}
                        listId="bizerp-material-types"
                        placeholder="Blackout, Sheer, Velvet, Cotton"
                      />
                      <datalist id="bizerp-material-types">
                        {MATERIAL_TYPES.map((m) => (
                          <option key={m} value={m} />
                        ))}
                      </datalist>
                    </div>
                    <div>
                      <Input
                        label="Fabric Width (Panna)"
                        keyName="fabricWidth"
                        form={form}
                        setForm={setForm}
                        listId="bizerp-fabric-widths"
                        placeholder={'e.g., 48", 54", 110", 120", N/A'}
                      />
                      <datalist id="bizerp-fabric-widths">
                        {FABRIC_WIDTHS.map((w) => (
                          <option key={w} value={w} />
                        ))}
                      </datalist>
                    </div>
                    <Input
                      label="Size / Dimension"
                      keyName="sizeDimension"
                      form={form}
                      setForm={setForm}
                      placeholder="e.g., 7ft, 9ft, King, Queen, 72×78×6"
                    />
                    <Input
                      label="Dye Lot / Batch No."
                      keyName="batchNo"
                      form={form}
                      setForm={setForm}
                      placeholder="e.g., Lot-A2 / B-40"
                    />
                    <Input
                      label="Roll / Thaan Length"
                      keyName="rollLength"
                      form={form}
                      setForm={setForm}
                      placeholder="e.g., 40 Mtr"
                    />

                    {/* Product Swatch / Photo */}
                    <div className="sm:col-span-2">
                      <label className={LABEL_CLS}>
                        <span>Product Swatch / Photo</span>
                      </label>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleSwatchUpload}
                        className="hidden"
                      />
                      {form.swatchImage ? (
                        <div className="flex items-center justify-between gap-3 p-2.5 rounded-lg border border-slate-200 bg-slate-50">
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={form.swatchImage}
                              alt="Product swatch"
                              width={48}
                              height={48}
                              className="w-12 h-12 rounded-md object-cover border border-slate-200 shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-800 truncate">
                                Swatch Photo Attached
                              </p>
                              <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                className="text-[11px] font-medium text-blue-600 hover:underline"
                              >
                                Replace image
                              </button>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setForm((p: any) => ({ ...p, swatchImage: '' }))}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                            title="Remove swatch photo"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="w-full py-3 px-4 rounded-lg border border-dashed border-slate-300 bg-slate-50/80 hover:bg-slate-100/80 text-slate-600 flex items-center justify-center gap-2 text-xs font-medium transition cursor-pointer"
                        >
                          <Camera className="w-4 h-4 text-slate-500" />
                          <span>Upload Swatch Photo</span>
                        </button>
                      )}
                    </div>
                  </div>
                </section>

                {/* 3. Stock & Unit Details */}
                <section className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
                  <h4 className="text-sm font-bold text-slate-900 pb-2.5 mb-3.5 border-b border-slate-200">
                    Stock &amp; Unit Details
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-end">
                    <div className="flex items-end gap-2.5 sm:col-span-2">
                      <div className="w-36 sm:w-44">
                        <Select
                          label="Main Unit (Stock)"
                          keyName="unit"
                          options={dynamicUnits}
                          required
                          form={form}
                          setForm={setForm}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowUnitModal(true)}
                        className="px-2.5 py-2 text-xs font-semibold text-blue-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition whitespace-nowrap"
                      >
                        Second Unit
                      </button>
                      <div className="pb-2 text-xs text-slate-400 italic truncate">
                        {form.secondaryUnit && form.secondaryUnit !== form.unit
                          ? `1 ${form.unit} = ${form.conversionRate || 0} ${form.secondaryUnit}`
                          : form.secondaryUnit
                            ? 'Same as main unit'
                            : 'No second unit configured'}
                      </div>
                    </div>

                    {form.type === 'product' && (
                      <>
                        <Input
                          label="Opening Stock"
                          type="number"
                          keyName="openingStock"
                          form={form}
                          setForm={setForm}
                          placeholder="0"
                        />
                        <Input
                          label="Opening Stock Value (₹)"
                          type="number"
                          keyName="openingStockValue"
                          form={form}
                          setForm={setForm}
                          placeholder="0"
                        />
                      </>
                    )}
                  </div>
                </section>
              </div>

              {/* RIGHT COLUMN */}
              <div className="space-y-5">
                {/* 1. Price Details */}
                <section className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
                  <h4 className="text-sm font-bold text-slate-900 pb-2.5 mb-3.5 border-b border-slate-200">
                    Price Details
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <Input
                      label="Purchase Price (₹)"
                      type="number"
                      keyName="purchasePrice"
                      form={form}
                      setForm={setForm}
                    />
                    <Input
                      label="M.R.P. (₹)"
                      type="number"
                      keyName="mrp"
                      form={form}
                      setForm={setForm}
                    />
                    <Input
                      label="Sale Price 1 (Retail) (₹)"
                      type="number"
                      keyName="sellingPrice"
                      required
                      form={form}
                      setForm={setForm}
                    />
                    <Input
                      label="Sale Price 2 (Wholesale) (₹)"
                      type="number"
                      keyName="sellingPrice2"
                      form={form}
                      setForm={setForm}
                    />
                    <Input
                      label="Sale Price 3 (₹)"
                      type="number"
                      keyName="sellingPrice3"
                      form={form}
                      setForm={setForm}
                    />
                    <Input
                      label="Min. Sale Price (₹)"
                      type="number"
                      keyName="minSalePrice"
                      form={form}
                      setForm={setForm}
                    />
                  </div>
                </section>

                {/* 2. GST & Other Details */}
                <section className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
                  <h4 className="text-sm font-bold text-slate-900 pb-2.5 mb-3.5 border-b border-slate-200">
                    GST &amp; Other Details
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <Input
                      label="HSN / SAC Code"
                      keyName="hsnCode"
                      form={form}
                      setForm={setForm}
                    />
                    <Select
                      label="GST Rate (%)"
                      keyName="gstRate"
                      options={['', ...GST_RATES.map(String)]}
                      form={form}
                      setForm={setForm}
                    />
                    <div>
                      <label className={LABEL_CLS}>
                        <span>Sale Discount ({form.saleDiscountType === 'amount' ? '₹' : '%'})</span>
                      </label>
                      <div className="flex rounded-lg overflow-hidden border border-slate-300/90 focus-within:border-slate-500">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={form.saleDiscount === 0 ? '' : (form.saleDiscount ?? '')}
                          onChange={(e) => setForm({ ...form, saleDiscount: e.target.value })}
                          onBlur={(e) =>
                            setForm({ ...form, saleDiscount: parseFloat(e.target.value) || 0 })
                          }
                          placeholder="0"
                          className="w-full px-3 py-2 bg-white text-slate-900 focus:outline-none text-sm"
                        />
                        <select
                          value={form.saleDiscountType}
                          onChange={(e) => setForm({ ...form, saleDiscountType: e.target.value })}
                          className="bg-slate-100 text-slate-700 px-2.5 py-2 text-xs font-semibold focus:outline-none cursor-pointer border-l border-slate-300/90"
                        >
                          <option value="percentage">%</option>
                          <option value="amount">₹</option>
                        </select>
                      </div>
                    </div>
                    <Input
                      label="Low Level Limit"
                      type="number"
                      keyName="lowLevelLimit"
                      form={form}
                      setForm={setForm}
                    />
                    <Select
                      label="Product Type"
                      keyName="productType"
                      options={PRODUCT_TYPES}
                      form={form}
                      setForm={(nf: any) => {
                        if (String(nf.productType || '').toLowerCase() === 'service') {
                          nf.type = 'service';
                          nf.enableTracking = false;
                          nf.openingStock = 0;
                          nf.openingStockValue = 0;
                        }
                        setForm(nf);
                      }}
                    />
                    <Input
                      label="Location / Rack"
                      keyName="location"
                      form={form}
                      setForm={setForm}
                    />
                  </div>
                </section>

                {/* 3. Product Description */}
                <section className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
                  <h4 className="text-sm font-bold text-slate-900 pb-2.5 mb-3.5 border-b border-slate-200">
                    Product Description
                  </h4>
                  <label className={LABEL_CLS}>
                    <span>Product Description</span>
                  </label>
                  <textarea
                    value={form.description || ''}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    rows={3}
                    placeholder="Enter fabric care, stitching, pattern details, or specifications..."
                    className={`${FIELD_CLS} resize-none`}
                  />
                </section>

                {/* 4. Product Settings */}
                <section className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
                  <h4 className="text-sm font-bold text-slate-900 pb-2.5 mb-3.5 border-b border-slate-200">
                    Product Settings
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Checkbox
                      label="Print Description"
                      keyName="printDescription"
                      form={form}
                      setForm={setForm}
                    />
                    <Checkbox
                      label="One Click Sale"
                      keyName="oneClickSale"
                      form={form}
                      setForm={setForm}
                    />
                    <Checkbox
                      label="Track by Batch"
                      keyName="enableTracking"
                      badge="Dual-Unit"
                      form={form}
                      setForm={setForm}
                    />
                    <Checkbox
                      label="Print Expiry Date"
                      keyName="printExpiryDate"
                      form={form}
                      setForm={setForm}
                    />
                    <Checkbox
                      label="Print Batch No"
                      keyName="printBatchNo"
                      form={form}
                      setForm={setForm}
                    />
                    <Checkbox
                      label="Not For Sale"
                      keyName="notForSale"
                      danger
                      form={form}
                      setForm={setForm}
                    />
                  </div>
                </section>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="flex justify-end gap-3 px-6 py-4 bg-white border-t border-slate-200 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 font-semibold text-sm transition"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="px-6 py-2 rounded-lg bg-[#B94A2E] hover:bg-[#9F3D24] text-white font-semibold text-sm disabled:opacity-60 transition flex items-center justify-center gap-2 shadow-sm"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{isEditing ? 'Update Item' : 'Create Item'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Unit Settings Sub-Modal */}
      {showUnitModal && (
        <div
          ref={unitModalRef}
          role="dialog"
          aria-modal="true"
          aria-label="Unit Settings"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm"
        >
          <div className="bg-white text-slate-900 border border-slate-200 w-full max-w-[440px] flex flex-col shadow-2xl rounded-2xl overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b border-slate-200 bg-white">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-blue-50 flex items-center justify-center">
                  <Layers className="w-4 h-4 text-blue-600" />
                </div>
                <h3 className="font-bold text-base text-slate-900">Unit Settings</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowUnitModal(false)}
                className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 hover:text-slate-900 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5 bg-[#F8FAFC]">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className={LABEL_CLS}>Main Unit</label>
                  <input
                    type="text"
                    disabled
                    value={form.unit || 'Nos'}
                    className="w-full px-3 py-2 rounded-lg bg-slate-100 border border-slate-200 text-slate-600 text-sm cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className={LABEL_CLS}>
                    Second Unit <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={form.secondaryUnit}
                    onChange={(e) => setForm({ ...form, secondaryUnit: e.target.value })}
                    className={FIELD_CLS}
                  >
                    {['', ...dynamicUnits].map((u) => (
                      <option key={u} value={u}>
                        {u || 'Select...'}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 bg-white">
                <div className="flex justify-between items-center mb-2.5">
                  <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    Conversion Factor
                  </label>
                  <span className="text-[11px] text-blue-600 font-semibold bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                    1 {form.unit || 'Main'} = {form.conversionRate || '?'} {form.secondaryUnit || 'Second'}
                  </span>
                </div>
                <input
                  type="text"
                  inputMode="decimal"
                  value={form.conversionRate === 0 ? '' : (form.conversionRate ?? '')}
                  onChange={(e) => setForm({ ...form, conversionRate: e.target.value })}
                  onBlur={(e) =>
                    setForm({ ...form, conversionRate: parseFloat(e.target.value) || 0 })
                  }
                  className={FIELD_CLS}
                  placeholder="e.g. 40"
                />
                {form.secondaryUnit && parseFloat(form.conversionRate) > 0 && (
                  <div className="mt-2 p-2 rounded-lg bg-emerald-50 border border-emerald-200">
                    <p className="text-[10px] font-semibold text-emerald-700">✓ Conversion Summary</p>
                    <p className="text-[10px] text-emerald-600 mt-0.5">
                      1 {form.unit} = {form.conversionRate} {form.secondaryUnit}
                    </p>
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <div className="flex items-center gap-6">
                  <label className="flex items-center gap-2 text-sm text-slate-800 cursor-pointer">
                    <input
                      type="radio"
                      checked={form.secSalePriceType !== 'margin'}
                      onChange={() => setForm({ ...form, secSalePriceType: 'fixed' })}
                      className="w-4 h-4 text-[#B94A2E]"
                    />
                    Fixed Per Unit
                  </label>
                  <label className="flex items-center gap-2 text-sm text-slate-600 cursor-pointer">
                    <input
                      type="radio"
                      checked={form.secSalePriceType === 'margin'}
                      onChange={() => setForm({ ...form, secSalePriceType: 'margin' })}
                      className="w-4 h-4 text-[#B94A2E]"
                    />
                    Margin Per Unit
                  </label>
                </div>
                <div className="flex rounded-lg overflow-hidden border border-slate-300/90">
                  <div className="bg-slate-100 text-slate-600 px-3.5 py-2 border-r border-slate-300/90 flex items-center text-sm font-medium">
                    ₹
                  </div>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={form.secSalePrice === 0 ? '' : (form.secSalePrice ?? '')}
                    onChange={(e) => setForm({ ...form, secSalePrice: e.target.value })}
                    onBlur={(e) =>
                      setForm({ ...form, secSalePrice: parseFloat(e.target.value) || 0 })
                    }
                    className="flex-1 px-3 py-2 bg-white text-slate-900 focus:outline-none text-sm"
                    placeholder="Secondary Sale Price"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className={LABEL_CLS}>M.R.P.</label>
                  <div className="flex rounded-lg overflow-hidden border border-slate-300/90">
                    <div className="bg-slate-100 text-slate-600 px-3 py-2 border-r border-slate-300/90 flex items-center text-sm">
                      ₹
                    </div>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={form.secMrp === 0 ? '' : (form.secMrp ?? '')}
                      onChange={(e) => setForm({ ...form, secMrp: e.target.value })}
                      onBlur={(e) => setForm({ ...form, secMrp: parseFloat(e.target.value) || 0 })}
                      className="flex-1 px-3 py-2 bg-white text-slate-900 focus:outline-none text-sm"
                      placeholder="0.00"
                    />
                  </div>
                </div>
                <div>
                  <label className={LABEL_CLS}>Min. Sale Price</label>
                  <div className="flex rounded-lg overflow-hidden border border-slate-300/90">
                    <div className="bg-slate-100 text-slate-600 px-3 py-2 border-r border-slate-300/90 flex items-center text-sm">
                      ₹
                    </div>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={form.secMinSalePrice === 0 ? '' : (form.secMinSalePrice ?? '')}
                      onChange={(e) => setForm({ ...form, secMinSalePrice: e.target.value })}
                      onBlur={(e) =>
                        setForm({ ...form, secMinSalePrice: parseFloat(e.target.value) || 0 })
                      }
                      className="flex-1 px-3 py-2 bg-white text-slate-900 focus:outline-none text-sm"
                      placeholder="0.00"
                    />
                  </div>
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={Boolean(form.isDefaultSecondaryUnit)}
                  onChange={(e) =>
                    setForm({ ...form, isDefaultSecondaryUnit: e.target.checked })
                  }
                  className="w-4 h-4 rounded border-slate-300 text-[#B94A2E]"
                />
                Set as default sales unit
              </label>
            </div>

            <div className="p-4 border-t border-slate-200 bg-white flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowUnitModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 font-medium text-sm transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => setShowUnitModal(false)}
                className="flex items-center gap-1.5 px-5 py-2 bg-[#B94A2E] hover:bg-[#9F3D24] text-white rounded-lg text-sm font-semibold transition shadow-sm"
              >
                <Plus className="w-4 h-4" /> Save Settings
              </button>
            </div>
          </div>
        </div>
      )}

      {quickCategoryMode && (
        <QuickCategoryModal
          mode={quickCategoryMode}
          parentContext={{ category: form.category, brand: form.brand, group: form.group }}
          onClose={() => setQuickCategoryMode(null)}
          onSuccess={async (newName) => {
            await fetchSettings();
            let stateKey = quickCategoryMode;
            if (stateKey === 'subgroup') stateKey = 'subGroup' as any;
            setForm((prev: any) => ({ ...prev, [stateKey]: newName }));
          }}
        />
      )}
    </>
  );
}
