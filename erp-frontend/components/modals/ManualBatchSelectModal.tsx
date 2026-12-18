import React, { useState, useEffect } from 'react';
import { X, Save, AlertCircle, CheckCircle2 } from 'lucide-react';
import toast from 'react-hot-toast';

import { convertQuantity, getConversionRate } from '../../lib/unitConversion';

interface BatchInfo {
  _id?: string;
  batchNo: string;
  mrp: number;
  salePrice: number;
  salePrice2?: number;
  salePrice3?: number;
  shadeNo?: string;
  designNo?: string;
  shadeCode?: string;
  rack?: string;
  location?: string;
  currentStock: number; // In stock unit
  manufacturingDate?: string;
  expiryDate?: string;
  conversionRate?: number;
}

interface SelectedBatch {
  batchId?: string;
  batchNo: string;
  quantity: number; // In selected unit
  mrp: number;
  salePrice: number;
  salePrice2?: number;
  salePrice3?: number;
  selectedPriceTier?: '1' | '2' | '3';
}

interface ManualBatchSelectModalProps {
  productName: string;
  requestedQuantity: number;
  unit: string;
  availableBatches: BatchInfo[];
  item?: any;
  defaultPriceTier?: '1' | '2' | '3';
  onClose: () => void;
  onConfirm: (selectedBatches: SelectedBatch[]) => void;
}

export default function ManualBatchSelectModal({
  productName,
  requestedQuantity,
  unit,
  availableBatches,
  item,
  defaultPriceTier = '1',
  onClose,
  onConfirm
}: ManualBatchSelectModalProps) {
  const [selections, setSelections] = useState<{ [batchNo: string]: number }>({});
  const [tierSelections, setTierSelections] = useState<{ [batchNo: string]: '1' | '2' | '3' }>({});

  // Reset selections whenever the product/batches change (prevents stale values carrying over)
  useEffect(() => {
    setSelections({});
    setTierSelections({});
  }, [availableBatches]);

  // Close on Escape key
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const getAvailableStockInSelectedUnit = (batch: BatchInfo) => {
    if (!item) return batch.currentStock;
    // Allow batch-level override of conversion rate
    const batchItem = batch.conversionRate ? { ...item, conversionRate: batch.conversionRate } : item;
    return convertQuantity(batch.currentStock, item.unit || '', unit, batchItem);
  };

  const handleQtyChange = (batchNo: string, qty: string, maxStockInSelectedUnit: number) => {
    let val = parseFloat(qty) || 0;
    // Clamp to available stock — cannot exceed what's in stock
    if (val > maxStockInSelectedUnit) {
      val = maxStockInSelectedUnit;
      toast.error(`Max available for this batch is ${maxStockInSelectedUnit} ${unit}`);
    }
    if (val < 0) val = 0;
    setSelections(prev => ({ ...prev, [batchNo]: val }));
  };

  const totalSelected = Object.values(selections).reduce((a, b) => a + b, 0);

  // Any batch where the entered qty exceeds stock (safety check)
  const hasOverflow = availableBatches.some(b => (selections[b.batchNo] || 0) > getAvailableStockInSelectedUnit(b));

  // Confirm is allowed as long as at least 1 unit allocated and no overflows
  const canConfirm = totalSelected > 0 && !hasOverflow;

  const getEffectiveBatchPrice = (batch: BatchInfo, tier: '1' | '2' | '3') => {
    if (tier === '2' && batch.salePrice2 && batch.salePrice2 > 0) return batch.salePrice2;
    if (tier === '3' && batch.salePrice3 && batch.salePrice3 > 0) return batch.salePrice3;
    return batch.salePrice;
  };

  const handleSave = () => {
    if (totalSelected <= 0) {
      toast.error('Please allocate at least 1 unit before confirming.');
      return;
    }

    const result: SelectedBatch[] = [];
    for (const batch of availableBatches) {
      const qty = selections[batch.batchNo] || 0;
      if (qty > 0) {
        const maxStockInSelectedUnit = getAvailableStockInSelectedUnit(batch);
        if (qty > maxStockInSelectedUnit) {
          toast.error(`Batch ${batch.batchNo}: allocated ${qty} exceeds stock of ${maxStockInSelectedUnit}`);
          return;
        }
        const tier = tierSelections[batch.batchNo] || defaultPriceTier;
        result.push({
          batchId: batch._id,
          batchNo: batch.batchNo,
          quantity: qty,
          mrp: batch.mrp,
          salePrice: getEffectiveBatchPrice(batch, tier),
          salePrice2: batch.salePrice2,
          salePrice3: batch.salePrice3,
          selectedPriceTier: tier,
        });
      }
    }
    onConfirm(result);
  };

  const positiveBatches = availableBatches.filter(b => getAvailableStockInSelectedUnit(b) > 0.0001);
  const totalStock = positiveBatches.reduce((a, b) => a + getAvailableStockInSelectedUnit(b), 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-5xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex justify-between items-center p-4 border-b border-slate-200 bg-slate-50">
          <h2 className="text-lg font-bold text-slate-800">Select Batches for {productName}</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-red-500 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 flex-1 overflow-y-auto">
          {/* Info Banner */}
          <div className="mb-4 bg-blue-50 border border-blue-100 p-3 rounded flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-blue-500 flex-shrink-0 mt-0.5" />
            <div className="text-sm text-blue-900">
              Enter the quantity to sell from each batch. Each batch is capped at its available stock.
              <br />
              <span className="font-semibold">Total In Stock:</span>{' '}
              <span className="font-bold text-blue-700">{totalStock} {unit}</span>
              {'  |  '}
              <span className="font-semibold">Total Allocated:</span>{' '}
              <span className={`font-bold ${totalSelected > 0 ? 'text-green-600' : 'text-slate-500'}`}>
                {totalSelected} {unit}
              </span>
            </div>
          </div>

          {(!positiveBatches || positiveBatches.length === 0) ? (
            <div className="text-center py-8 text-slate-500">
              No available batches with positive stock found for this item.
            </div>
          ) : (
            <table className="w-full text-left border-collapse border border-slate-200">
              <thead>
                <tr className="bg-slate-100 text-xs uppercase text-slate-600">
                  <th className="p-2 border border-slate-200">Batch / Lot No</th>
                  <th className="p-2 border border-slate-200">Shade / Dye Lot</th>
                  <th className="p-2 border border-slate-200">Design No.</th>
                  <th className="p-2 border border-slate-200">Colour / Shade</th>
                  <th className="p-2 border border-slate-200">Rack / Location</th>
                  <th className="p-2 border border-slate-200 text-center">In Stock ({unit})</th>
                  <th className="p-2 border border-slate-200 text-center">Mfg / Expiry</th>
                  <th className="p-2 border border-slate-200 text-right">M.R.P.</th>
                  <th className="p-2 border border-slate-200 text-left">Price 1 / 2 / 3</th>
                  <th className="p-2 border border-slate-200 text-center bg-blue-50">Allocated Qty ({unit})</th>
                </tr>
              </thead>
              <tbody>
                {positiveBatches.map((b) => {
                  const entered = selections[b.batchNo] || 0;
                  const maxStockInSelectedUnit = getAvailableStockInSelectedUnit(b);
                  const isOver = entered > maxStockInSelectedUnit;
                  const activeTier = tierSelections[b.batchNo] || defaultPriceTier;
                  const bDesignNo = b.designNo || item?.designNo || '-';
                  const bShadeCode = b.shadeCode || item?.shadeCode || '-';
                  const bLoc = b.location || item?.location || '-';
                  return (
                    <tr key={b.batchNo} className="text-sm hover:bg-slate-50">
                      <td className="p-2 border border-slate-200 font-medium">{b.batchNo}</td>
                      <td className="p-2 border border-slate-200 text-xs text-slate-700">{b.shadeNo || '-'}</td>
                      <td className="p-2 border border-slate-200 text-xs text-slate-700">{bDesignNo}</td>
                      <td className="p-2 border border-slate-200 text-xs text-slate-700">{bShadeCode}</td>
                      <td className="p-2 border border-slate-200 text-xs text-slate-700">
                        <div>{b.rack || '-'}</div>
                        <div className="text-[10px] text-slate-500">{bLoc}</div>
                      </td>
                      <td className="p-2 border border-slate-200 text-center font-bold text-slate-700">{maxStockInSelectedUnit}</td>
                      <td className="p-2 border border-slate-200 text-center text-xs text-slate-500">
                        <div>{b.manufacturingDate ? new Date(b.manufacturingDate).toLocaleDateString('en-IN') : '-'}</div>
                        <div className="text-[10px] text-amber-700">{b.expiryDate ? `Exp: ${new Date(b.expiryDate).toLocaleDateString('en-IN')}` : ''}</div>
                      </td>
                      <td className="p-2 border border-slate-200 text-right">₹{(b.mrp || 0).toFixed(2)}</td>
                      <td className="p-2 border border-slate-200">
                        <div className="flex flex-wrap gap-1">
                          <button
                            type="button"
                            onClick={() => setTierSelections(prev => ({ ...prev, [b.batchNo]: '1' }))}
                            className={`px-1.5 py-0.5 rounded text-[11px] font-semibold border transition ${activeTier === '1' ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'}`}
                          >
                            P1: ₹{(b.salePrice || 0).toFixed(2)}
                          </button>
                          {!!b.salePrice2 && b.salePrice2 > 0 && (
                            <button
                              type="button"
                              onClick={() => setTierSelections(prev => ({ ...prev, [b.batchNo]: '2' }))}
                              className={`px-1.5 py-0.5 rounded text-[11px] font-semibold border transition ${activeTier === '2' ? 'bg-purple-600 text-white border-purple-600' : 'bg-white text-purple-700 border-purple-200 hover:bg-purple-50'}`}
                            >
                              P2: ₹{b.salePrice2.toFixed(2)}
                            </button>
                          )}
                          {!!b.salePrice3 && b.salePrice3 > 0 && (
                            <button
                              type="button"
                              onClick={() => setTierSelections(prev => ({ ...prev, [b.batchNo]: '3' }))}
                              className={`px-1.5 py-0.5 rounded text-[11px] font-semibold border transition ${activeTier === '3' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50'}`}
                            >
                              P3: ₹{b.salePrice3.toFixed(2)}
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="p-2 border border-slate-200 bg-blue-50/30">
                        <input
                          type="number"
                          min="0"
                          max={maxStockInSelectedUnit}
                          step="0.001"
                          value={selections[b.batchNo] ?? ''}
                          onChange={(e) => handleQtyChange(b.batchNo, e.target.value, maxStockInSelectedUnit)}
                          className={`w-full border rounded px-2 py-1 text-center font-bold focus:outline-none focus:ring-1 ${
                            isOver
                              ? 'border-red-400 bg-red-50 focus:border-red-500 focus:ring-red-400'
                              : entered > 0
                              ? 'border-green-400 bg-green-50 focus:border-green-500 focus:ring-green-400'
                              : 'border-slate-300 focus:border-blue-500 focus:ring-blue-500'
                          }`}
                          placeholder="0"
                        />
                        {isOver && (
                          <p className="text-red-500 text-[10px] mt-0.5 text-center">Max: {maxStockInSelectedUnit}</p>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-200 bg-slate-50 flex justify-between items-center gap-3">
          <div className="text-sm text-slate-600">
            {totalSelected > 0 ? (
              <span className="flex items-center gap-1 text-green-600 font-semibold">
                <CheckCircle2 className="w-4 h-4" />
                {totalSelected} {unit} ready to confirm
              </span>
            ) : (
              <span className="text-slate-400">Enter quantities above to proceed</span>
            )}
          </div>
          <div className="flex gap-3">
            <button
              onClick={onClose}
              className="px-4 py-2 text-slate-600 bg-white border border-slate-300 rounded hover:bg-slate-50 transition font-medium text-sm"
            >
              Cancel
            </button>
            <button
              onClick={handleSave}
              disabled={!canConfirm}
              className="px-6 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 disabled:cursor-not-allowed text-white rounded transition flex items-center gap-2 font-medium text-sm"
            >
              <Save className="w-4 h-4" /> Confirm Selection
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
