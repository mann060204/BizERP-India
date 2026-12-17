'use client';
import React, { useState } from 'react';
import { Plus, Trash2, Sparkles, ChevronDown, ChevronRight } from 'lucide-react';
import toast from 'react-hot-toast';

export interface PurchaseBatchRow {
  productId: string;
  productName: string;
  unit?: string;
  batchNo: string;
  shadeNo?: string;
  designNo?: string;
  shadeCode?: string;
  manufacturingDate?: string;
  expiryDate?: string;
  supplierName?: string;
  quantity: number;
  originalQty?: number;
  purchaseRate?: number;
  salePrice: number;
  salePrice2?: number;
  salePrice3?: number;
  minSalePrice?: number;
  mrp: number;
  rack?: string;
  location?: string;
}

const NUMERIC_CELL_INPUT_CLS =
  'min-w-0 flex-1 w-full px-2 py-1.5 bg-white text-slate-900 text-xs focus:outline-none tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none';

const roundQty = (val: number) => Math.round((val || 0) * 1000) / 1000;

interface PurchaseBatchPanelProps {
  lineItems: any[];
  products: any[];
  batches: PurchaseBatchRow[];
  setBatches: React.Dispatch<React.SetStateAction<PurchaseBatchRow[]>>;
  supplierName: string;
  billDate: string;
}

function buildSmartCode(params: {
  supplierName?: string;
  shadeNo?: string;
  productName?: string;
  billDate?: string;
  rowIndex: number;
}) {
  const supWords = (params.supplierName || 'SUP')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const supCode = supWords.length >= 2
    ? (supWords[0][0] + supWords[1][0]).toUpperCase()
    : (supWords[0] || 'SP').slice(0, 2).toUpperCase();

  const shadePart = (params.shadeNo || '')
    .split(/[\s(]/)[0]
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
  const itemPart = (params.productName || 'ITM')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 3)
    .toUpperCase();
  const midPart = shadePart || itemPart;

  const d = params.billDate ? new Date(params.billDate) : new Date();
  const mm = String((isNaN(d.getTime()) ? new Date() : d).getMonth() + 1).padStart(2, '0');
  const yy = String((isNaN(d.getTime()) ? new Date() : d).getFullYear()).slice(-2);

  return `${supCode}-${midPart}-${mm}${yy}-R${params.rowIndex + 1}`;
}

export default function PurchaseBatchPanel({
  lineItems,
  products,
  batches,
  setBatches,
  supplierName,
  billDate,
}: PurchaseBatchPanelProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [trackExpiry, setTrackExpiry] = useState(true);
  const [trackLocation, setTrackLocation] = useState(true);

  const uniqueProductItems = Array.from(
    new Map(
      lineItems
        .filter((l) => !!l.productId)
        .map((l) => [String(l.productId), l])
    ).values()
  );

  const getProductInfo = (productId: string) =>
    products.find((p) => String(p._id) === String(productId));

  const getTotalLineQty = (productId: string) =>
    lineItems
      .filter((l) => String(l.productId) === String(productId))
      .reduce(
        (s, l) =>
          s +
          (Number(
            l.actualQty !== undefined && l.actualQty !== null && Number(l.actualQty) > 0
              ? l.actualQty
              : l.quantity
          ) || 0),
        0
      );

  const getAllocatedQty = (productId: string, excludeIdx?: number) =>
    batches
      .filter((b, idx) => idx !== excludeIdx && String(b.productId) === String(productId))
      .reduce((s, b) => s + (Number(b.quantity) || 0), 0);

  const createRowFromProduct = (productId: string, qtyOverride?: number): PurchaseBatchRow => {
    const item = lineItems.find((l) => String(l.productId) === String(productId));
    const prod = getProductInfo(productId);
    const totalQty = getTotalLineQty(productId);
    const allocated = getAllocatedQty(productId);
    const remQty = qtyOverride !== undefined ? qtyOverride : Math.max(0, totalQty - allocated);

    return {
      productId,
      productName: item?.productName || prod?.name || '',
      unit: item?.unit || prod?.unit || 'Nos',
      batchNo: item?.batchNo || '',
      shadeNo: '',
      designNo: prod?.designNo || '',
      shadeCode: prod?.shadeCode || '',
      manufacturingDate: billDate || new Date().toISOString().split('T')[0],
      expiryDate: '',
      supplierName: supplierName || '',
      quantity: remQty,
      originalQty: remQty,
      purchaseRate: item?.rate ?? prod?.purchasePrice ?? 0,
      salePrice: prod?.sellingPrice || 0,
      salePrice2: prod?.sellingPrice2 || 0,
      salePrice3: prod?.sellingPrice3 || 0,
      minSalePrice: prod?.minSalePrice || 0,
      mrp: item?.mrp ?? prod?.mrp ?? 0,
      rack: '',
      location: prod?.location || '',
    };
  };

  const handleAddNewRow = () => {
    // Prefer first product with remaining unallocated qty, else first line item, else blank row
    const pendingItem = uniqueProductItems.find(
      (it) => getTotalLineQty(String(it.productId)) - getAllocatedQty(String(it.productId)) > 0
    );
    const fallbackItem = uniqueProductItems[0];
    if (pendingItem) {
      setBatches((prev) => [...prev, createRowFromProduct(String(pendingItem.productId))]);
    } else if (fallbackItem) {
      setBatches((prev) => [...prev, createRowFromProduct(String(fallbackItem.productId), 0)]);
    } else {
      setBatches((prev) => [
        ...prev,
        {
          productId: '',
          productName: '',
          unit: 'Nos',
          batchNo: '',
          shadeNo: '',
          designNo: '',
          shadeCode: '',
          manufacturingDate: billDate || new Date().toISOString().split('T')[0],
          expiryDate: '',
          supplierName: supplierName || '',
          quantity: 0,
          originalQty: 0,
          purchaseRate: 0,
          salePrice: 0,
          salePrice2: 0,
          salePrice3: 0,
          minSalePrice: 0,
          mrp: 0,
          rack: '',
          location: '',
        },
      ]);
    }
  };

  const handlePopulateRemaining = () => {
    if (uniqueProductItems.length === 0) {
      toast.error('Add items in the Purchase Bill tab first');
      return;
    }
    const newRows: PurchaseBatchRow[] = [];
    for (const it of uniqueProductItems) {
      const pid = String(it.productId);
      const rem = Math.max(0, getTotalLineQty(pid) - getAllocatedQty(pid));
      if (rem > 0) {
        newRows.push(createRowFromProduct(pid, rem));
      }
    }
    if (newRows.length === 0) {
      toast.success('All purchase bill item quantities are already allocated to batches');
      return;
    }
    setBatches((prev) => [...prev, ...newRows]);
  };

  const updateRow = (idx: number, patch: Partial<PurchaseBatchRow>) => {
    setBatches((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const updated = { ...row, ...patch };
        if (patch.quantity !== undefined) {
          updated.originalQty = patch.quantity;
        }
        return updated;
      })
    );
  };

  const handleSelectProduct = (idx: number, productId: string) => {
    if (!productId) {
      updateRow(idx, { productId: '', productName: '', unit: 'Nos' });
      return;
    }
    const item = lineItems.find((l) => String(l.productId) === String(productId));
    const prod = getProductInfo(productId);
    const totalQty = getTotalLineQty(productId);
    const otherAllocated = getAllocatedQty(productId, idx);
    const remQty = Math.max(0, totalQty - otherAllocated);

    updateRow(idx, {
      productId,
      productName: item?.productName || prod?.name || '',
      unit: item?.unit || prod?.unit || 'Nos',
      quantity: remQty,
      originalQty: remQty,
      purchaseRate: item?.rate ?? prod?.purchasePrice ?? 0,
      salePrice: prod?.sellingPrice || 0,
      salePrice2: prod?.sellingPrice2 || 0,
      salePrice3: prod?.sellingPrice3 || 0,
      minSalePrice: prod?.minSalePrice || 0,
      mrp: item?.mrp ?? prod?.mrp ?? 0,
      designNo: prod?.designNo || '',
      shadeCode: prod?.shadeCode || '',
      location: prod?.location || '',
      supplierName: supplierName || batches[idx]?.supplierName || '',
      manufacturingDate: batches[idx]?.manufacturingDate || billDate || new Date().toISOString().split('T')[0],
    });
  };

  const generateSmartCodeForRow = (idx: number) => {
    const row = batches[idx];
    if (!row) return;
    const code = buildSmartCode({
      supplierName: row.supplierName || supplierName,
      shadeNo: row.shadeNo,
      productName: row.productName,
      billDate: row.manufacturingDate || billDate,
      rowIndex: idx,
    });
    updateRow(idx, { batchNo: code });
  };

  return (
    <div className="border-2 border-amber-400 rounded-xl bg-white shadow-sm overflow-hidden flex flex-col">
      {/* Header Bar */}
      <div className="px-4 py-2.5 bg-gradient-to-r from-amber-50 via-yellow-50 to-amber-50 border-b border-amber-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="flex items-center gap-1.5 text-sm font-bold text-slate-900 hover:text-amber-800 transition"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            <span>Batch Wise Details</span>
          </button>
          <span className="text-sm font-semibold text-slate-600">Add Batch (Lot) Info</span>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={trackExpiry}
              onChange={(e) => setTrackExpiry(e.target.checked)}
              className="w-4 h-4 rounded accent-teal-600"
            />
            Track Expiry / Warranty
          </label>
          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={trackLocation}
              onChange={(e) => setTrackLocation(e.target.checked)}
              className="w-4 h-4 rounded accent-teal-600"
            />
            Track Location
          </label>
          {uniqueProductItems.length > 0 && (
            <button
              type="button"
              onClick={handlePopulateRemaining}
              className="px-3 py-1 rounded-lg text-xs font-semibold bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 transition"
            >
              Auto-Fill Remaining Items
            </button>
          )}
        </div>
      </div>

      {!collapsed && (
        <>
          {/* Spreadsheet Table */}
          <div className="erp-table-scroll overflow-auto max-h-[55vh] relative bg-white">
            <table className="w-full text-left border-collapse min-w-[1640px]">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-200 text-[11px] font-bold text-slate-700">
                  <th className="p-2 border-r border-slate-200 w-[175px] min-w-[175px] sticky top-0 md:left-0 z-30 bg-slate-100">Item Name</th>
                  <th className="p-2 border-r border-slate-200 w-[180px] min-w-[180px] sticky top-0 md:left-[175px] z-30 bg-slate-100 md:shadow-[3px_0_6px_-2px_rgba(15,23,42,0.08)]">Batch/Lot No</th>
                  <th className="p-2 border-r border-slate-200 min-w-[130px] sticky top-0 z-20 bg-slate-100">Shade / Dye Lot No.</th>
                  <th className="p-2 border-r border-slate-200 min-w-[120px] sticky top-0 z-20 bg-slate-100">Design No. (D.No.)</th>
                  <th className="p-2 border-r border-slate-200 min-w-[130px] sticky top-0 z-20 bg-slate-100">Colour / Shade Code</th>
                  <th className="p-2 border-r border-slate-200 min-w-[125px] sticky top-0 z-20 bg-slate-100">Mfg / Purchase Date</th>
                  {trackExpiry && <th className="p-2 border-r border-slate-200 min-w-[125px] sticky top-0 z-20 bg-slate-100">Expiry / Warranty Date</th>}
                  <th className="p-2 border-r border-slate-200 min-w-[135px] sticky top-0 z-20 bg-slate-100">Supplier Name/Code</th>
                  <th className="p-2 border-r border-slate-200 min-w-[142px] sticky top-0 z-20 bg-slate-100">Original Qty</th>
                  <th className="p-2 border-r border-slate-200 min-w-[142px] sticky top-0 z-20 bg-slate-100">Current Qty</th>
                  <th className="p-2 border-r border-slate-200 min-w-[115px] sticky top-0 z-20 bg-slate-100">Purchase Rate</th>
                  <th className="p-2 border-r border-slate-200 min-w-[110px] sticky top-0 z-20 bg-slate-100">Price 1 (Sale)</th>
                  <th className="p-2 border-r border-slate-200 min-w-[105px] sticky top-0 z-20 bg-slate-100">Price 2</th>
                  <th className="p-2 border-r border-slate-200 min-w-[105px] sticky top-0 z-20 bg-slate-100">Price 3</th>
                  <th className="p-2 border-r border-slate-200 min-w-[105px] sticky top-0 z-20 bg-slate-100">MRP</th>
                  {trackLocation && <th className="p-2 border-r border-slate-200 min-w-[205px] sticky top-0 z-20 bg-slate-100">Rack / Location</th>}
                  <th className="p-2 text-center w-10 sticky top-0 md:right-0 z-30 bg-slate-100 border-l border-slate-200 md:shadow-[-3px_0_6px_-2px_rgba(15,23,42,0.06)]"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {batches.length === 0 ? (
                  <tr>
                    <td colSpan={17} className="p-8 text-center text-slate-400 text-xs">
                      No batch rows added yet. Click <strong>+ Add New Row</strong> or <strong>Auto-Fill Remaining Items</strong> to start adding batches.
                    </td>
                  </tr>
                ) : (
                  batches.map((b, idx) => {
                    const prod = b.productId ? getProductInfo(b.productId) : null;
                    const existingBatch = prod?.availableBatches?.find(
                      (ab: any) => String(ab.batchNo).trim() === String(b.batchNo).trim()
                    );
                    const currentStockPreview = (existingBatch?.currentStock || 0) + (Number(b.quantity) || 0);
                    const unitLabel = b.unit || prod?.unit || 'Nos';

                    return (
                      <tr key={idx} className="group hover:bg-amber-50/40 text-xs align-middle">
                        {/* Item Name */}
                        <td className="p-1.5 border-r border-slate-200 w-[175px] min-w-[175px] md:sticky md:left-0 z-20 bg-white group-hover:bg-amber-50">
                          <select
                            value={b.productId}
                            onChange={(e) => handleSelectProduct(idx, e.target.value)}
                            className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white text-slate-900 text-xs focus:outline-none focus:border-blue-500"
                          >
                            <option value="">-- Select Item --</option>
                            {uniqueProductItems.map((it) => {
                              const pid = String(it.productId);
                              const rem = Math.max(0, getTotalLineQty(pid) - getAllocatedQty(pid, idx));
                              return (
                                <option key={pid} value={pid}>
                                  {it.productName} (Rem: {rem})
                                </option>
                              );
                            })}
                          </select>
                        </td>

                        {/* Batch/Lot No + Smart Code */}
                        <td className="p-1.5 border-r border-slate-200 w-[180px] min-w-[180px] md:sticky md:left-[175px] z-20 bg-white group-hover:bg-amber-50 md:shadow-[3px_0_6px_-2px_rgba(15,23,42,0.08)]">
                          <div className="relative flex items-center gap-1">
                            <input
                              type="text"
                              value={b.batchNo}
                              onChange={(e) => updateRow(idx, { batchNo: e.target.value })}
                              placeholder="JM-L04-1226-R1"
                              className="w-full px-2 py-1.5 rounded border border-sky-400 bg-white text-slate-900 font-mono text-xs focus:outline-none focus:ring-1 focus:ring-sky-500"
                            />
                            <button
                              type="button"
                              onClick={() => generateSmartCodeForRow(idx)}
                              title="Generate Smart Code"
                              className="px-1.5 py-1.5 rounded border border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100 text-[10px] font-semibold flex items-center gap-0.5 shrink-0"
                            >
                              <Sparkles className="w-3 h-3" />
                            </button>
                          </div>
                        </td>

                        {/* Shade / Dye Lot No */}
                        <td className="p-1.5 border-r border-slate-200">
                          <input
                            type="text"
                            value={b.shadeNo || ''}
                            onChange={(e) => updateRow(idx, { shadeNo: e.target.value })}
                            placeholder="Lot-A1"
                            className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white text-slate-800 text-xs focus:outline-none focus:border-blue-500"
                          />
                        </td>

                        {/* Design No. (D.No.) */}
                        <td className="p-1.5 border-r border-slate-200">
                          <input
                            type="text"
                            value={b.designNo ?? prod?.designNo ?? ''}
                            onChange={(e) => updateRow(idx, { designNo: e.target.value })}
                            placeholder="D-1045"
                            className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white text-slate-800 text-xs focus:outline-none focus:border-blue-500"
                          />
                        </td>

                        {/* Colour / Shade Code */}
                        <td className="p-1.5 border-r border-slate-200">
                          <input
                            type="text"
                            value={b.shadeCode ?? prod?.shadeCode ?? ''}
                            onChange={(e) => updateRow(idx, { shadeCode: e.target.value })}
                            placeholder="Beige - 402"
                            className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white text-slate-800 text-xs focus:outline-none focus:border-blue-500"
                          />
                        </td>

                        {/* Mfg / Purchase Date */}
                        <td className="p-1.5 border-r border-slate-200">
                          <input
                            type="date"
                            value={b.manufacturingDate ? String(b.manufacturingDate).split('T')[0] : ''}
                            onChange={(e) => updateRow(idx, { manufacturingDate: e.target.value })}
                            className="w-full px-1.5 py-1.5 rounded border border-slate-300 bg-white text-slate-800 text-[11px] focus:outline-none focus:border-blue-500"
                          />
                        </td>

                        {/* Expiry / Warranty Date */}
                        {trackExpiry && (
                          <td className="p-1.5 border-r border-slate-200">
                            <input
                              type="date"
                              value={b.expiryDate ? String(b.expiryDate).split('T')[0] : ''}
                              onChange={(e) => updateRow(idx, { expiryDate: e.target.value })}
                              className="w-full px-1.5 py-1.5 rounded border border-slate-300 bg-white text-slate-800 text-[11px] focus:outline-none focus:border-blue-500"
                            />
                          </td>
                        )}

                        {/* Supplier Name/Code */}
                        <td className="p-1.5 border-r border-slate-200">
                          <input
                            type="text"
                            value={b.supplierName ?? supplierName ?? ''}
                            onChange={(e) => updateRow(idx, { supplierName: e.target.value })}
                            placeholder="Supplier Name/Code"
                            className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white text-slate-800 text-xs focus:outline-none focus:border-blue-500"
                          />
                        </td>

                        {/* Original Qty + Unit */}
                        <td className="p-1.5 border-r border-slate-200">
                          <div className="flex items-stretch rounded border border-slate-300 overflow-hidden bg-white">
                            <input
                              type="number"
                              step="0.001"
                              min="0"
                              value={b.quantity === 0 ? '' : b.quantity}
                              onChange={(e) => updateRow(idx, { quantity: parseFloat(e.target.value) || 0 })}
                              placeholder="0"
                              className={`${NUMERIC_CELL_INPUT_CLS} font-semibold`}
                            />
                            <span className="px-1.5 py-1.5 bg-slate-100 border-l border-slate-200 text-slate-600 text-[11px] font-medium flex items-center shrink-0">
                              {unitLabel}
                            </span>
                          </div>
                        </td>

                        {/* Current Qty + Unit */}
                        <td className="p-1.5 border-r border-slate-200">
                          <div className="flex items-stretch rounded border border-slate-200 overflow-hidden bg-slate-50">
                            <input
                              type="text"
                              readOnly
                              value={roundQty(currentStockPreview)}
                              className="min-w-0 flex-1 w-full px-2 py-1.5 bg-slate-50 text-slate-700 font-semibold text-xs tabular-nums focus:outline-none cursor-default"
                            />
                            <span className="px-1.5 py-1.5 bg-slate-100 border-l border-slate-200 text-slate-600 text-[11px] font-medium flex items-center shrink-0">
                              {unitLabel}
                            </span>
                          </div>
                        </td>

                        {/* Purchase Rate */}
                        <td className="p-1.5 border-r border-slate-200">
                          <div className="flex items-stretch rounded border border-slate-300 overflow-hidden bg-slate-50">
                            <span className="px-1.5 py-1.5 text-slate-500 text-[11px] flex items-center shrink-0">₹</span>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={b.purchaseRate === 0 ? '' : b.purchaseRate ?? ''}
                              onChange={(e) => updateRow(idx, { purchaseRate: parseFloat(e.target.value) || 0 })}
                              placeholder="0.00"
                              className={`${NUMERIC_CELL_INPUT_CLS} px-1.5 font-medium`}
                            />
                          </div>
                        </td>

                        {/* Price 1 (Sale Price) */}
                        <td className="p-1.5 border-r border-slate-200">
                          <div className="flex items-stretch rounded border border-slate-300 overflow-hidden bg-white">
                            <span className="px-1.5 py-1.5 text-slate-500 text-[11px] bg-slate-50 flex items-center shrink-0">₹</span>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={b.salePrice === 0 ? '' : b.salePrice}
                              onChange={(e) => updateRow(idx, { salePrice: parseFloat(e.target.value) || 0 })}
                              placeholder="Price 1"
                              className={`${NUMERIC_CELL_INPUT_CLS} px-1.5 font-semibold`}
                            />
                          </div>
                        </td>

                        {/* Price 2 */}
                        <td className="p-1.5 border-r border-slate-200">
                          <div className="flex items-stretch rounded border border-slate-300 overflow-hidden bg-white">
                            <span className="px-1.5 py-1.5 text-slate-500 text-[11px] bg-slate-50 flex items-center shrink-0">₹</span>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={!b.salePrice2 ? '' : b.salePrice2}
                              onChange={(e) => updateRow(idx, { salePrice2: parseFloat(e.target.value) || 0 })}
                              placeholder="Price 2"
                              className={`${NUMERIC_CELL_INPUT_CLS} px-1.5 font-medium`}
                            />
                          </div>
                        </td>

                        {/* Price 3 */}
                        <td className="p-1.5 border-r border-slate-200">
                          <div className="flex items-stretch rounded border border-slate-300 overflow-hidden bg-white">
                            <span className="px-1.5 py-1.5 text-slate-500 text-[11px] bg-slate-50 flex items-center shrink-0">₹</span>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={!b.salePrice3 ? '' : b.salePrice3}
                              onChange={(e) => updateRow(idx, { salePrice3: parseFloat(e.target.value) || 0 })}
                              placeholder="Price 3"
                              className={`${NUMERIC_CELL_INPUT_CLS} px-1.5 font-medium`}
                            />
                          </div>
                        </td>

                        {/* MRP */}
                        <td className="p-1.5 border-r border-slate-200">
                          <div className="flex items-stretch rounded border border-slate-300 overflow-hidden bg-slate-50">
                            <span className="px-1.5 py-1.5 text-slate-500 text-[11px] flex items-center shrink-0">₹</span>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={b.mrp === 0 ? '' : b.mrp}
                              onChange={(e) => updateRow(idx, { mrp: parseFloat(e.target.value) || 0 })}
                              placeholder="MRP"
                              className={`${NUMERIC_CELL_INPUT_CLS} px-1.5 font-medium`}
                            />
                          </div>
                        </td>

                        {/* Rack / Location */}
                        {trackLocation && (
                          <td className="p-1.5 border-r border-slate-200">
                            <div className="grid grid-cols-2 gap-1">
                              <input
                                type="text"
                                value={b.rack || ''}
                                onChange={(e) => updateRow(idx, { rack: e.target.value })}
                                placeholder="Rack A-03"
                                title="Rack"
                                className="w-full min-w-0 px-1.5 py-1.5 rounded border border-slate-300 bg-white text-slate-800 text-xs focus:outline-none focus:border-blue-500"
                              />
                              <input
                                type="text"
                                value={b.location || ''}
                                onChange={(e) => updateRow(idx, { location: e.target.value })}
                                placeholder="Godown 1"
                                title="Location"
                                className="w-full min-w-0 px-1.5 py-1.5 rounded border border-slate-300 bg-white text-slate-800 text-xs focus:outline-none focus:border-blue-500"
                              />
                            </div>
                          </td>
                        )}

                        {/* Delete */}
                        <td className="p-1.5 text-center md:sticky md:right-0 z-20 bg-white group-hover:bg-amber-50 border-l border-slate-200 md:shadow-[-3px_0_6px_-2px_rgba(15,23,42,0.06)]">
                          <button
                            type="button"
                            onClick={() => setBatches((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1.5 rounded text-red-500 hover:bg-red-50 transition"
                            title="Remove batch row"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Allocation Summary + Add New Row Bar */}
          <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {uniqueProductItems.map((it) => {
                const pid = String(it.productId);
                const total = roundQty(getTotalLineQty(pid));
                const alloc = roundQty(getAllocatedQty(pid));
                const rem = roundQty(total - alloc);
                const ok = Math.abs(rem) < 0.001;
                return (
                  <span
                    key={pid}
                    className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border ${
                      ok
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : rem < 0
                          ? 'bg-red-50 text-red-700 border-red-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    {it.productName}: {alloc} / {total} {it.unit}
                    {rem > 0 ? ` (${rem} left)` : rem < 0 ? ` (${roundQty(Math.abs(rem))} over!)` : ' ✓'}
                  </span>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleAddNewRow}
              className="px-4 py-1.5 rounded-lg bg-white border border-slate-300 hover:border-amber-400 hover:bg-amber-50 text-slate-800 text-xs font-bold flex items-center gap-1.5 shadow-sm transition"
            >
              <Plus className="w-3.5 h-3.5" /> Add New Row
            </button>
          </div>
        </>
      )}
    </div>
  );
}
