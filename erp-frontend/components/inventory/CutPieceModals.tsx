'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  CheckSquare,
  Loader2,
  Palette,
  Plus,
  Printer,
  Scissors,
  SlidersHorizontal,
  Truck,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  CLOTH_DIM_UNITS,
  CLOTH_RATE_UNITS,
  CUT_PIECE_CATEGORIES,
  ClothDimUnit,
  ClothRateUnit,
  CutPieceConvertUnits,
  CutPieceUnitSettings,
  ShadeDefinition,
  clothDimToInches,
  clothDimToMeters,
  formatClothUnitNumber,
  formatInchShort,
  getConvertUnitGroupKey,
  getConvertUnitOptionsForCategory,
  getGroupConvertedChips,
  normalizeCutPieceCategory,
  resolveShade,
} from './cutPieceConfig';

// ============================================================================
// 1. RECORD WASTAGE / ADD CUT-PIECE (8-CATEGORY DYNAMIC MODAL)
// ============================================================================
interface AddCutPieceModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (payload: any) => Promise<void>;
  products: any[];
  suppliers: any[];
  shadeCard: ShadeDefinition[];
  unitSettings: CutPieceUnitSettings;
  onAddCustomShade: (shade: ShadeDefinition) => Promise<void>;
  prefill?: any;
  editingItem?: any;
}

export function AddCutPieceModal({
  open,
  onClose,
  onSave,
  products,
  suppliers,
  shadeCard,
  unitSettings,
  onAddCustomShade,
  prefill,
  editingItem,
}: AddCutPieceModalProps) {
  const [saving, setSaving] = useState(false);
  const [entryMode, setEntryMode] = useState<'batch' | 'manual'>('batch');
  const [deductMainStock, setDeductMainStock] = useState(false);
  const [recordType, setRecordType] = useState<'Available' | 'Dead Wastage'>('Available');

  const [category, setCategory] = useState<string>('Sofa / Curtain Cloth');
  const [productId, setProductId] = useState('');
  const [itemName, setItemName] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [designNo, setDesignNo] = useState('');
  const [batchNo, setBatchNo] = useState('');
  const [clothType, setClothType] = useState('');
  const [rack, setRack] = useState('Rack A-1');
  const [reason, setReason] = useState('Side Cutting');
  const [description, setDescription] = useState('');
  const [karigar, setKarigar] = useState('');
  const [convertUnits, setConvertUnits] = useState<CutPieceConvertUnits>(() => ({ ...unitSettings.cloth }));

  // Shade picker
  const [shadeCode, setShadeCode] = useState('SH-01');
  const [shadeGroup, setShadeGroup] = useState<'neutral' | 'warm' | 'cool'>('neutral');
  const [showCustomShade, setShowCustomShade] = useState(false);
  const [csHex, setCsHex] = useState('#6366f1');
  const [csGroup, setCsGroup] = useState<'neutral' | 'warm' | 'cool'>('neutral');
  const [csCode, setCsCode] = useState('');
  const [csName, setCsName] = useState('');

  // Dynamic dimension fields across 8 categories
  const [origW, setOrigW] = useState('54');
  const [origWUnit, setOrigWUnit] = useState<ClothDimUnit>('Inch');
  const [remW, setRemW] = useState('18');
  const [remWUnit, setRemWUnit] = useState<ClothDimUnit>('Inch');
  const [remH, setRemH] = useState('36');
  const [remL, setRemL] = useState('5.00');
  const [lengthMtr, setLengthMtr] = useState('5.00');
  const [lengthUnit, setLengthUnit] = useState<ClothDimUnit>('Mtr');
  const [cutType, setCutType] = useState('SIDE CUT');
  const [rateUnit, setRateUnit] = useState<ClothRateUnit>('/Mtr');
  const [blindType, setBlindType] = useState('ZEBRA');
  const [canRotate, setCanRotate] = useState('NO ROTATE');
  const [trackType, setTrackType] = useState('M-TRACK');
  const [origBarFt, setOrigBarFt] = useState('12');
  const [remBarFt, setRemBarFt] = useState('4.5');
  const [rugType, setRugType] = useState('RUNNER');
  const [binding, setBinding] = useState('BINDING NEEDED');
  const [laceType, setLaceType] = useState('JHALAR');
  const [laceW, setLaceW] = useState('2.5');
  const [thickIn, setThickIn] = useState('4');
  const [density, setDensity] = useState('40D');
  const [sheetRate, setSheetRate] = useState('3200');
  const [meshType, setMeshType] = useState('FIBREGLASS');
  const [cushType, setCushType] = useState('CUSHION COVER');
  const [cushSize, setCushSize] = useState('16"×16"');
  const [cushPcs, setCushPcs] = useState('4');
  const [rate, setRate] = useState('450');

  useEffect(() => {
    if (!open) return;
    const source = editingItem || prefill;
    if (source) {
      const normalizedCat = normalizeCutPieceCategory(source.category, source.unit);
      const isSideCut = Array.isArray(source.badges) && source.badges.includes('SIDE CUT');
      const remQty = Number(source.remainingLength ?? source.initialLength ?? source.qty ?? 0);
      setEntryMode('manual');
      setDeductMainStock(false);
      setRecordType(source.status === 'Dead Wastage' ? 'Dead Wastage' : 'Available');
      setReason(source.reason || 'Side Cutting');
      setDescription(source.description || '');
      setKarigar(source.karigar || '');
      setCategory(normalizedCat);
      const grpKey = getConvertUnitGroupKey(normalizedCat);
      setConvertUnits(
        source.convertUnits && typeof source.convertUnits === 'object'
          ? { ...source.convertUnits }
          : { ...(unitSettings[grpKey] as unknown as Record<string, boolean>) }
      );
      setProductId(source.productId ? String(source.productId) : '');
      setItemName(source.fabricName || source.itemName || '');
      setSupplierName(source.supplierName || source.supplier || '');
      setDesignNo(source.designNo || '');
      setBatchNo(source.originalBatchNo || source.batchNo || '');
      setClothType(source.clothType || '');
      setRack(source.storageLocation || source.rack || 'Rack A-1');
      const sh = source.shadeCode || 'SH-01';
      setShadeCode(sh);
      setShadeGroup(resolveShade(sh, shadeCard).group || 'neutral');
      setRate(String(source.dims?.rawRate ?? source.purchaseRate ?? 450));

      // Prefill dimensions & qty cleanly
      setCutType(isSideCut ? 'SIDE CUT' : 'LENGTH CUT');
      const mtrVal = Number(source.dims?.mtr ?? (remQty > 0 ? remQty : 1.0));
      setOrigW(String(source.dims?.origW ?? 54));
      setOrigWUnit((source.dims?.origWUnit as ClothDimUnit) || 'Inch');
      if (source.dims?.remW !== undefined) setRemW(String(source.dims.remW));
      else if (source.dims?.wIn) setRemW(String(source.dims.wIn));
      setRemWUnit((source.dims?.remWUnit as ClothDimUnit) || 'Inch');
      setLengthMtr(String(source.dims?.remLen ?? mtrVal));
      setLengthUnit((source.dims?.lengthUnit as ClothDimUnit) || 'Mtr');
      setRateUnit((source.dims?.rateUnit as ClothRateUnit) || '/Mtr');
      if (source.dims?.hIn) setRemH(String(source.dims.hIn));
      if (source.dims?.ft) setRemBarFt(String(source.dims.ft));
      else if (remQty > 0) setRemBarFt(String(remQty));
      if (normalizedCat === 'Cushion / Pillow & Covers' && remQty > 0) {
        setCushPcs(String(Math.round(remQty)));
      }
      if (normalizedCat === 'Rugs / Carpets / Grass') {
        if (source.dims?.wIn) setRemW(String(Number(source.dims.wIn) / 12));
        if (source.dims?.hIn) setRemL(String(Number(source.dims.hIn) / 12));
      }
      if (normalizedCat === 'Foam Sheet') {
        if (source.dims?.wIn) setRemL(String(source.dims.wIn));
        if (source.dims?.hIn) setRemW(String(source.dims.hIn));
        if (source.purchaseRate) setSheetRate(String(Math.round(Number(source.purchaseRate) * 30)));
      }
    } else {
      setRecordType('Available');
      setReason('Side Cutting');
      setDescription('');
      setKarigar('');
      setConvertUnits({ ...(unitSettings.cloth as unknown as Record<string, boolean>) });
      setEntryMode('batch');
      setDeductMainStock(false);
      setCategory('Sofa / Curtain Cloth');
      setProductId('');
      setItemName('');
      setSupplierName('');
      setDesignNo('');
      setBatchNo('');
      setClothType('');
      setRack('Rack A-1');
      setShadeCode('SH-01');
      setShadeGroup('neutral');
      setCutType('LENGTH CUT');
      setOrigW('54');
      setOrigWUnit('Inch');
      setRemW('18');
      setRemWUnit('Inch');
      setLengthMtr('5.00');
      setLengthUnit('Mtr');
      setRate('450');
      setRateUnit('/Mtr');
    }
  }, [open, prefill, editingItem, shadeCard]);

  const selectedProduct = useMemo(
    () => products.find((p) => String(p._id) === String(productId)) || null,
    [products, productId]
  );

  const productBatches = useMemo(() => {
    if (!selectedProduct) return [];
    return (selectedProduct.availableBatches || selectedProduct.batches || []).filter(
      (b: any) => Number(b.currentStock || 0) > 0.0001
    );
  }, [selectedProduct]);

  const handleProductPick = (pid: string) => {
    setProductId(pid);
    const p = products.find((x) => String(x._id) === pid);
    if (!p) return;
    setCategory(normalizeCutPieceCategory(p.category || p.productType, p.unit));
    setItemName(p.name || '');
    if (p.supplierMillName) setSupplierName(p.supplierMillName);
    if (p.designNo) setDesignNo(p.designNo);
    if (p.materialType) setClothType(p.materialType);
    if (p.purchasePrice) setRate(String(p.purchasePrice));
    const batches = (p.availableBatches || p.batches || []).filter((b: any) => Number(b.currentStock || 0) > 0.0001);
    if (batches.length > 0) {
      const b = batches[0];
      setBatchNo(b.batchNo || '');
      if (b.supplierName) setSupplierName(b.supplierName);
      if (b.designNo) setDesignNo(b.designNo);
      if (b.purchaseRate) setRate(String(b.purchaseRate));
      if (b.rack || b.location) setRack(b.rack || b.location);
    }
  };

  const handleBatchPick = (bNo: string) => {
    setBatchNo(bNo);
    const b = productBatches.find((x: any) => String(x.batchNo) === bNo);
    if (b) {
      if (b.supplierName) setSupplierName(b.supplierName);
      if (b.designNo) setDesignNo(b.designNo);
      if (b.purchaseRate) setRate(String(b.purchaseRate));
      if (b.rack || b.location) setRack(b.rack || b.location);
    }
  };

  const computed = useMemo(() => {
    let qty = 0;
    let unit = 'Mtr';
    let effectiveRate = parseFloat(rate) || 0;
    let value = 0;
    let sizeDisplay = '';
    let badges: string[] = [];
    let dims: any = {};
    let clothConv: {
      exactCutLabel: string;
      inText: string;
      ftText: string;
      mtrText: string;
      sqftText: string;
      footerText: string;
    } | null = null;

    const safeCat = normalizeCutPieceCategory(category);
    if (safeCat === 'Sofa / Curtain Cloth') {
      const oWVal = parseFloat(origW) || 54;
      const rWVal = parseFloat(remW) || 0;
      const lenVal = parseFloat(lengthMtr) || 0;

      const oWMtr = clothDimToMeters(oWVal, origWUnit);
      const rWMtr = clothDimToMeters(rWVal, remWUnit);
      const lenMtrVal = clothDimToMeters(lenVal, lengthUnit);

      const wIn = clothDimToInches(rWVal, remWUnit);
      const lIn = clothDimToInches(lenVal, lengthUnit);
      const wFt = wIn / 12;
      const lFt = lIn / 12;
      const sqft = (wIn * lIn) / 144;

      qty =
        cutType === 'SIDE CUT'
          ? oWMtr > 0 && rWMtr > 0
            ? (rWMtr / oWMtr) * lenMtrVal
            : lenMtrVal
          : lenMtrVal;
      unit = 'Mtr';

      if (rateUnit === '/Ft') {
        effectiveRate = effectiveRate * 3.280839895;
        value = qty * effectiveRate;
      } else if (rateUnit === '/In') {
        effectiveRate = effectiveRate * 39.37007874;
        value = qty * effectiveRate;
      } else if (rateUnit === '/Cm') {
        effectiveRate = effectiveRate * 100;
        value = qty * effectiveRate;
      } else if (rateUnit === '/Sq.Ft') {
        value = sqft * effectiveRate;
        effectiveRate = qty > 0 ? value / qty : effectiveRate;
      } else {
        value = qty * effectiveRate;
      }

      const exactCutLabel =
        rWVal > 0
          ? `${formatClothUnitNumber(rWVal, remWUnit)} × ${formatClothUnitNumber(lenVal, lengthUnit)}`
          : formatClothUnitNumber(lenVal, lengthUnit);

      sizeDisplay =
        cutType === 'SIDE CUT'
          ? exactCutLabel
          : rWVal > 0
          ? exactCutLabel
          : `${formatClothUnitNumber(lenVal, lengthUnit)} (${formatClothUnitNumber(oWVal, origWUnit)} Roll)`;

      badges = oWVal > 0
        ? [cutType, `ORIG ${formatClothUnitNumber(oWVal, origWUnit)}`]
        : [cutType];
      dims = {
        mtr: Math.round(qty * 1000) / 1000,
        wIn: Math.round(wIn * 100) / 100,
        hIn: Math.round(lIn * 100) / 100,
        origW: oWVal,
        origWUnit,
        remW: rWVal,
        remWUnit,
        remLen: lenVal,
        lengthUnit,
        rateUnit,
        rawRate: parseFloat(rate) || 0,
        sqft: Math.round(sqft * 100) / 100,
      };
      clothConv = {
        exactCutLabel,
        inText: `${formatInchShort(wIn)} × ${formatInchShort(lIn)}`,
        ftText: `${wFt.toFixed(2)} × ${lFt.toFixed(2)} Ft`,
        mtrText: `${rWMtr.toFixed(2)} × ${lenMtrVal.toFixed(2)} Mtr`,
        sqftText: sqft.toFixed(2),
        footerText: `Exact Size & Converted: ${wFt.toFixed(2)} Ft × ${lFt.toFixed(2)} Ft`,
      };
    } else if (safeCat === 'Roller / Zebra Blinds') {
      const w = parseFloat(remW) || 0;
      const h = parseFloat(remH) || 0;
      qty = (w * h) / 144;
      unit = 'Sq.Ft';
      value = qty * effectiveRate;
      sizeDisplay = `${w}" × ${h}"`;
      badges = [blindType, canRotate];
      dims = { wIn: w, hIn: h };
    } else if (safeCat === 'Curtain Track / Channel') {
      const len = parseFloat(remBarFt) || 0;
      qty = len;
      unit = 'R.Ft';
      value = qty * effectiveRate;
      sizeDisplay = `${len.toFixed(2)} R.Ft`;
      badges = [trackType];
      dims = { ft: len };
    } else if (safeCat === 'Rugs / Carpets / Grass') {
      const w = parseFloat(remW) || 0;
      const l = parseFloat(remL) || 0;
      qty = w * l;
      unit = 'Sq.Ft';
      value = qty * effectiveRate;
      sizeDisplay = `${(w * 12).toFixed(0)}" × ${(l * 12).toFixed(0)}" (${w}×${l} Ft)`;
      badges = [rugType, binding];
      dims = { wIn: w * 12, hIn: l * 12 };
    } else if (safeCat === 'Curtain Lace / Jhalar') {
      const w = parseFloat(laceW) || 0;
      const len = parseFloat(lengthMtr) || 0;
      qty = len;
      unit = 'Mtr';
      value = qty * effectiveRate;
      sizeDisplay = `${len.toFixed(2)} Mtr (${w}" W)`;
      badges = [laceType];
      dims = { mtr: len };
    } else if (safeCat === 'Foam Sheet') {
      const l = parseFloat(remL) || 72;
      const w = parseFloat(remW) || 6;
      const t = parseFloat(thickIn) || 4;
      const sr = parseFloat(sheetRate) || 0;
      qty = (l * w) / 144;
      unit = 'Sq.Ft';
      effectiveRate = sr / 30;
      value = qty * effectiveRate;
      sizeDisplay = `${l}" × ${w}" × ${t}"`;
      badges = [density, `${t}" THICK`];
      dims = { wIn: l, hIn: w };
    } else if (safeCat === 'Mosquito Net') {
      const w = parseFloat(remW) || 0;
      const h = parseFloat(remH) || 0;
      qty = (w * h) / 144;
      unit = 'Sq.Ft';
      value = qty * effectiveRate;
      sizeDisplay = `${w}" × ${h}"`;
      badges = [meshType];
      dims = { wIn: w, hIn: h };
    } else if (safeCat === 'Cushion / Pillow & Covers') {
      const pcs = parseFloat(cushPcs) || 0;
      qty = pcs;
      unit = 'Pcs';
      value = qty * effectiveRate;
      sizeDisplay = `${cushSize} (${pcs} Pcs)`;
      badges = [cushType];
      const parts = cushSize.replace(/"/g, '').split(/[x×]/i);
      dims = { wIn: parseFloat(parts[0]) || 16, hIn: parseFloat(parts[1]) || 16 };
    }

    const chips = getGroupConvertedChips({ category, dims, qty, unit }, unitSettings, convertUnits);
    return {
      qty: Math.round(qty * 1000) / 1000,
      unit,
      rate: Math.round(effectiveRate * 100) / 100,
      value: Math.round(value),
      sizeDisplay,
      badges,
      dims,
      chips,
      clothConv,
    };
  }, [
    category,
    origW,
    origWUnit,
    remW,
    remWUnit,
    remH,
    remL,
    lengthMtr,
    lengthUnit,
    cutType,
    rateUnit,
    blindType,
    canRotate,
    trackType,
    remBarFt,
    rugType,
    binding,
    laceType,
    laceW,
    thickIn,
    density,
    sheetRate,
    meshType,
    cushType,
    cushSize,
    cushPcs,
    rate,
    unitSettings,
    convertUnits,
  ]);

  const activeShade = resolveShade(shadeCode, shadeCard);

  const handleSaveCustomShade = async () => {
    const code = csCode.trim() || `SH-${shadeCard.length + 1}`;
    const name = csName.trim() || 'Custom Shade';
    const next: ShadeDefinition = { code, name, hex: csHex, group: csGroup };
    await onAddCustomShade(next);
    setShadeCode(code);
    setShadeGroup(csGroup);
    setShowCustomShade(false);
    setCsCode('');
    setCsName('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemName.trim()) {
      toast.error('Product / Item Name is required');
      return;
    }
    if (computed.qty <= 0) {
      toast.error('Calculated quantity must be greater than 0');
      return;
    }
    setSaving(true);
    try {
      const safeCat = normalizeCutPieceCategory(category);
      const pannoStr =
        safeCat === 'Sofa / Curtain Cloth'
          ? formatClothUnitNumber(parseFloat(origW) || 54, origWUnit)
          : safeCat === 'Curtain Track / Channel'
          ? `${origBarFt} Ft`
          : remW
          ? `${remW}"`
          : 'Std';
      await onSave({
        category,
        itemName: itemName.trim(),
        productId: productId || undefined,
        supplierName: supplierName.trim() || 'General Mill',
        designNo: designNo.trim(),
        batchNo: batchNo.trim() || '-',
        shadeCode: activeShade.code,
        shadeName: activeShade.name,
        shadeHex: activeShade.hex,
        clothType: clothType.trim(),
        rack: rack.trim() || 'Cut-Piece Rack',
        reason: reason.trim() || 'Side Cutting',
        description: description.trim(),
        karigar: karigar.trim(),
        panno: pannoStr,
        convertUnits,
        sizeDisplay: computed.sizeDisplay,
        dims: computed.dims,
        qty: computed.qty,
        unit: computed.unit,
        rate: computed.rate,
        value: computed.value,
        status: recordType,
        badges: computed.badges,
        entryMode,
        deductMainStock: entryMode === 'batch' || deductMainStock,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  const supplierNames = Array.from(new Set(suppliers.map((s) => s.name).filter(Boolean))).sort();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden border border-slate-200">
        <div className="px-5 py-4 bg-gradient-to-r from-[#1e1b4b] to-[#312e81] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#5b46f6] flex items-center justify-center">
              <Plus className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold">
                {editingItem ? `Edit Cut-Piece (${editingItem.cutPieceCode})` : 'Record Wastage / Add Cut-Piece'}
              </h2>
              <p className="text-[11px] text-indigo-200">
                All 8 categories • Supplier Name • Compact 3-Part Shade Card • Live Group Units
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-indigo-200 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto flex-1">
          {/* Entry Mode & Record Type */}
          {!editingItem && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1.5">Entry Mode</label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setEntryMode('batch')}
                  className={`py-1.5 px-2 rounded-lg text-xs font-bold cursor-pointer transition ${
                    entryMode === 'batch'
                      ? 'bg-[#5b46f6] text-white'
                      : 'bg-white border border-slate-200 text-slate-600'
                  }`}
                >
                  From Batch Issue
                </button>
                <button
                  type="button"
                  onClick={() => setEntryMode('manual')}
                  className={`py-1.5 px-2 rounded-lg text-xs font-bold cursor-pointer transition ${
                    entryMode === 'manual'
                      ? 'bg-[#5b46f6] text-white'
                      : 'bg-white border border-slate-200 text-slate-600'
                  }`}
                >
                  Manual Add
                </button>
              </div>
              {entryMode === 'manual' && (
                <label className="mt-2 flex items-center gap-2 text-[11px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={deductMainStock}
                    onChange={(e) => setDeductMainStock(e.target.checked)}
                    className="w-4 h-4 accent-[#5b46f6]"
                  />
                  {deductMainStock ? 'Yes (Deduct from Main Stock)' : 'No (Keep Main Stock As-Is)'}
                </label>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1.5">Record Type</label>
              <div className="flex items-center gap-4 pt-1">
                <label className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 cursor-pointer">
                  <input
                    type="radio"
                    name="cpRecordType"
                    checked={recordType === 'Available'}
                    onChange={() => setRecordType('Available')}
                    className="w-4 h-4 accent-emerald-600"
                  />
                  Reusable Cut-Piece
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-700 cursor-pointer">
                  <input
                    type="radio"
                    name="cpRecordType"
                    checked={recordType === 'Dead Wastage'}
                    onChange={() => setRecordType('Dead Wastage')}
                    className="w-4 h-4 accent-rose-600"
                  />
                  Dead Wastage
                </label>
              </div>
            </div>
          </div>
          )}

          {/* Optional Link to Existing ERP Product & Batch (when From Batch Issue) */}
          {!editingItem && entryMode === 'batch' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-indigo-50/40 border border-indigo-200/70">
              <div>
                <label className="block text-[11px] font-bold text-indigo-900 mb-1">
                  Link ERP Inventory Product (Optional)
                </label>
                <select
                  value={productId}
                  onChange={(e) => handleProductPick(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-indigo-200 text-xs bg-white font-semibold"
                >
                  <option value="">-- Select ERP Product (or type manually below) --</option>
                  {products.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.name} (Stk: {p.currentStock || 0} {p.unit})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-indigo-900 mb-1">Link Active Batch</label>
                <select
                  value={batchNo}
                  onChange={(e) => handleBatchPick(e.target.value)}
                  disabled={!productId || productBatches.length === 0}
                  className="w-full px-2.5 py-2 rounded-xl border border-indigo-200 text-xs bg-white font-mono disabled:opacity-60"
                >
                  <option value="">
                    {productId
                      ? productBatches.length
                        ? '-- Pick Batch --'
                        : 'No positive stock batches'
                      : '-- Pick Product first --'}
                  </option>
                  {productBatches.map((b: any) => (
                    <option key={b._id || b.batchNo} value={b.batchNo}>
                      {b.batchNo} (Avail: {b.currentStock} {selectedProduct?.unit || 'Mtr'})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* Core Item Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Category *</label>
              <select
                value={category}
                onChange={(e) => {
                  const nextCat = e.target.value;
                  setCategory(nextCat);
                  const grp = getConvertUnitGroupKey(nextCat);
                  setConvertUnits({ ...(unitSettings[grp] as unknown as Record<string, boolean>) });
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm font-semibold bg-white"
              >
                <option value="Sofa / Curtain Cloth">1. Sofa / Curtain Cloth (Mtr)</option>
                <option value="Roller / Zebra Blinds">2. Roller / Zebra Blinds (Sq.Ft)</option>
                <option value="Curtain Track / Channel">3. Curtain Track / Channel (R.Ft)</option>
                <option value="Rugs / Carpets / Grass">4. Rugs / Carpets / Grass (Sq.Ft)</option>
                <option value="Curtain Lace / Jhalar">5. Curtain Lace / Jhalar (Mtr)</option>
                <option value="Foam Sheet">6. Foam Sheet (Sq.Ft)</option>
                <option value="Mosquito Net">7. Mosquito Net (Sq.Ft)</option>
                <option value="Cushion / Pillow & Covers">8. Cushion / Pillow &amp; Covers (Pcs)</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">Product / Item Name *</label>
              <input
                type="text"
                required
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder='e.g. Sofa Cloth (54" Roll) / Foam Sheet 40D'
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Supplier Name</label>
              <input
                list="cp-supplier-datalist"
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                placeholder="Select or type supplier..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm"
              />
              <datalist id="cp-supplier-datalist">
                {supplierNames.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Design No (D.No)</label>
              <input
                type="text"
                value={designNo}
                onChange={(e) => setDesignNo(e.target.value)}
                placeholder="e.g. DD-402"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Batch / Lot No</label>
              <input
                type="text"
                value={batchNo}
                onChange={(e) => setBatchNo(e.target.value)}
                placeholder="e.g. SR-3709"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Cloth / Material Type</label>
              <input
                type="text"
                value={clothType}
                onChange={(e) => setClothType(e.target.value)}
                placeholder="e.g. Velvet, Blackout, 40D PU"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Rack / Godown Location *</label>
              <input
                list="cp-rack-datalist"
                required
                value={rack}
                onChange={(e) => setRack(e.target.value)}
                placeholder="e.g. Rack A-1, Foam Bay-2"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm"
              />
              <datalist id="cp-rack-datalist">
                <option value="Rack A-1" />
                <option value="Rack B-2" />
                <option value="Rack C-2" />
                <option value="Foam Bay-2" />
                <option value="Net Rack-1" />
                <option value="Blinds Stand-B" />
                <option value="Track Bay-1" />
                <option value="Lace Drawer-3" />
                <option value="Godown-1" />
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Cutting Reason / Note</label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Side Cutting, Roll End"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm"
              />
            </div>
          </div>

          {/* Description / Remarks & Karigar */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">Description / Remarks</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. Clean side-cut piece, suitable for 18x18 cushion covers or small window blind..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#5b46f6]/30 focus:border-[#5b46f6]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Karigar / Staff (Optional)</label>
              <input
                type="text"
                value={karigar}
                onChange={(e) => setKarigar(e.target.value)}
                placeholder="e.g. Ramesh Karigar, Kiran"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm"
              />
            </div>
          </div>

          {/* Compact 3-Part Colour Shade Card Picker */}
          <div className="pt-2 border-t border-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-xs font-bold text-slate-700">Colour Shade Card *</label>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white border border-slate-300 text-xs font-bold text-slate-800 shadow-2xs">
                  <span className="w-3 h-3 rounded-full border border-slate-300" style={{ background: activeShade.hex }} />
                  <span>
                    {activeShade.code} {activeShade.name}
                  </span>
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div className="inline-flex items-center bg-slate-200/70 p-0.5 rounded-lg text-[11px] font-bold">
                  {(
                    [
                      { k: 'neutral', l: '1. Neutrals' },
                      { k: 'warm', l: '2. Warm' },
                      { k: 'cool', l: '3. Cool & Rich' },
                    ] as const
                  ).map((g) => (
                    <button
                      key={g.k}
                      type="button"
                      onClick={() => setShadeGroup(g.k)}
                      className={`px-2 py-1 rounded-md cursor-pointer transition ${
                        shadeGroup === g.k
                          ? 'bg-white text-[#5b46f6] shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {g.l}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setShowCustomShade((v) => !v)}
                  className="text-xs font-bold text-[#5b46f6] hover:underline cursor-pointer whitespace-nowrap"
                >
                  + Custom
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 p-2 rounded-xl bg-slate-50 border border-slate-200">
              {shadeCard
                .filter((s) => (s.group || 'neutral') === shadeGroup)
                .map((s) => (
                  <button
                    key={s.code}
                    type="button"
                    onClick={() => setShadeCode(s.code)}
                    title={`${s.code} — ${s.name}`}
                    className={`w-8 h-8 rounded-lg border-2 transition cursor-pointer shrink-0 ${
                      shadeCode === s.code
                        ? 'border-[#5b46f6] scale-110 ring-2 ring-[#5b46f6]/35 shadow-sm'
                        : 'border-slate-200 hover:scale-105'
                    }`}
                    style={{ background: s.hex }}
                  />
                ))}
            </div>

            {showCustomShade && (
              <div className="mt-2 p-2.5 rounded-xl bg-indigo-50/70 border border-indigo-200 grid grid-cols-1 sm:grid-cols-5 gap-2 items-end">
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-1">Colour</label>
                  <input
                    type="color"
                    value={csHex}
                    onChange={(e) => setCsHex(e.target.value)}
                    className="w-full h-8 rounded-lg border border-slate-300 cursor-pointer bg-white p-0.5"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-1">Group</label>
                  <select
                    value={csGroup}
                    onChange={(e) => setCsGroup(e.target.value as any)}
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                  >
                    <option value="neutral">Neutrals</option>
                    <option value="warm">Warm</option>
                    <option value="cool">Cool &amp; Rich</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-1">Code</label>
                  <input
                    type="text"
                    placeholder="SH-30"
                    value={csCode}
                    onChange={(e) => setCsCode(e.target.value)}
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-1">Name</label>
                  <input
                    type="text"
                    placeholder="Indigo Silk"
                    value={csName}
                    onChange={(e) => setCsName(e.target.value)}
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleSaveCustomShade}
                  className="px-3 py-1.5 rounded-lg bg-[#5b46f6] text-white text-xs font-bold hover:bg-[#4a36e0] cursor-pointer"
                >
                  Add
                </button>
              </div>
            )}
          </div>

          {/* Dynamic Category Dimension Fields */}
          <div className="p-3.5 rounded-xl bg-indigo-50/50 border border-indigo-200 space-y-3">
            {category === 'Sofa / Curtain Cloth' && (
              <>
                <div className="space-y-1.5">
                  <div className="text-[11px] font-extrabold uppercase tracking-wide text-indigo-900">
                    1. Sofa / Curtain Cloth — Flexible Unit Inputs &amp; 2D Exact Size Converter
                  </div>
                  <div className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-white border border-indigo-200 text-[10.5px] font-bold text-indigo-700">
                    Orig Panno → Rem Width (Cut) × Length → Cut Type &amp; Rate
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Orig. Panno (Unit)
                    </label>
                    <div className="flex items-center rounded-xl border border-slate-300 bg-white overflow-hidden focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/20">
                      <input
                        type="number"
                        step="any"
                        value={origW}
                        onChange={(e) => setOrigW(e.target.value)}
                        className="w-full min-w-0 px-2.5 py-1.5 text-xs font-bold text-slate-900 bg-transparent focus:outline-none"
                      />
                      <select
                        value={origWUnit}
                        onChange={(e) => setOrigWUnit(e.target.value as ClothDimUnit)}
                        className="px-1.5 py-1.5 text-[11px] font-bold text-slate-700 bg-slate-50 border-l border-slate-200 focus:outline-none cursor-pointer"
                      >
                        {CLOTH_DIM_UNITS.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Rem Width (Cut) (Unit)
                    </label>
                    <div className="flex items-center rounded-xl border border-slate-300 bg-white overflow-hidden focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/20">
                      <input
                        type="number"
                        step="any"
                        value={remW}
                        onChange={(e) => setRemW(e.target.value)}
                        className="w-full min-w-0 px-2.5 py-1.5 text-xs font-bold text-slate-900 bg-transparent focus:outline-none"
                      />
                      <select
                        value={remWUnit}
                        onChange={(e) => setRemWUnit(e.target.value as ClothDimUnit)}
                        className="px-1.5 py-1.5 text-[11px] font-bold text-slate-700 bg-slate-50 border-l border-slate-200 focus:outline-none cursor-pointer"
                      >
                        {CLOTH_DIM_UNITS.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Length (Unit)
                    </label>
                    <div className="flex items-center rounded-xl border border-slate-300 bg-white overflow-hidden focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/20">
                      <input
                        type="number"
                        step="any"
                        value={lengthMtr}
                        onChange={(e) => setLengthMtr(e.target.value)}
                        className="w-full min-w-0 px-2.5 py-1.5 text-xs font-bold text-slate-900 bg-transparent focus:outline-none"
                      />
                      <select
                        value={lengthUnit}
                        onChange={(e) => setLengthUnit(e.target.value as ClothDimUnit)}
                        className="px-1.5 py-1.5 text-[11px] font-bold text-slate-700 bg-slate-50 border-l border-slate-200 focus:outline-none cursor-pointer"
                      >
                        {CLOTH_DIM_UNITS.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Cut Type
                    </label>
                    <select
                      value={cutType}
                      onChange={(e) => setCutType(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                    >
                      <option value="SIDE CUT">Side Cut</option>
                      <option value="LENGTH CUT">Length Cut</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Rate (₹ / Unit)
                    </label>
                    <div className="flex items-center rounded-xl border border-slate-300 bg-white overflow-hidden focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/20">
                      <input
                        type="number"
                        step="any"
                        value={rate}
                        onChange={(e) => setRate(e.target.value)}
                        className="w-full min-w-0 px-2.5 py-1.5 text-xs font-bold text-slate-900 bg-transparent focus:outline-none"
                      />
                      <select
                        value={rateUnit}
                        onChange={(e) => setRateUnit(e.target.value as ClothRateUnit)}
                        className="px-1.5 py-1.5 text-[11px] font-bold text-slate-700 bg-slate-50 border-l border-slate-200 focus:outline-none cursor-pointer"
                      >
                        {CLOTH_RATE_UNITS.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* 2D Exact Size Converter Box */}
                {computed.clothConv && (
                  <div className="p-2.5 rounded-xl bg-white border border-indigo-200/80 flex flex-wrap items-center justify-between gap-2.5">
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Exact Cut Size
                      </div>
                      <div className="text-sm font-extrabold text-slate-900 leading-tight">
                        {computed.clothConv.exactCutLabel}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                      {convertUnits.in && (
                        <span className="px-2.5 py-1 rounded-lg bg-purple-50 text-purple-700 border border-purple-200">
                          In: {computed.clothConv.inText}
                        </span>
                      )}
                      {convertUnits.ft && (
                        <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200">
                          Ft: {computed.clothConv.ftText}
                        </span>
                      )}
                      {convertUnits.mtr && (
                        <span className="px-2.5 py-1 rounded-lg bg-cyan-50 text-cyan-800 border border-cyan-200">
                          Mtr: {computed.clothConv.mtrText}
                        </span>
                      )}
                      {convertUnits.sqft && (
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Sq.Ft: {computed.clothConv.sqftText}
                        </span>
                      )}
                      {!convertUnits.in && !convertUnits.ft && !convertUnits.mtr && !convertUnits.sqft && (
                        <span className="text-[11px] text-slate-400 italic">
                          Tick any unit below to preview conversion
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}

            {category === 'Roller / Zebra Blinds' && (
              <>
                <div className="text-[11px] font-extrabold uppercase text-indigo-800">
                  2. Roller / Zebra Blinds Fabric (Sq.Ft)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Rem Width (&quot;)</label>
                    <input
                      type="number"
                      value={remW}
                      onChange={(e) => setRemW(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Rem Height (&quot;)</label>
                    <input
                      type="number"
                      value={remH}
                      onChange={(e) => setRemH(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Fabric Type</label>
                    <select
                      value={blindType}
                      onChange={(e) => setBlindType(e.target.value)}
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                    >
                      <option value="ZEBRA">Zebra</option>
                      <option value="ROLLER">Roller</option>
                      <option value="BLACKOUT">Blackout</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Can Rotate?</label>
                    <select
                      value={canRotate}
                      onChange={(e) => setCanRotate(e.target.value)}
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                    >
                      <option value="NO ROTATE">No (Stripes)</option>
                      <option value="ROTATABLE">Yes</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Rate / Sq.Ft (₹)</label>
                    <input
                      type="number"
                      value={rate}
                      onChange={(e) => setRate(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold bg-white"
                    />
                  </div>
                </div>
              </>
            )}

            {category === 'Curtain Track / Channel' && (
              <>
                <div className="text-[11px] font-extrabold uppercase text-indigo-800">
                  3. Curtain Track / Channel / Rod (Running Feet)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Track Type</label>
                    <select
                      value={trackType}
                      onChange={(e) => setTrackType(e.target.value)}
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                    >
                      <option value="M-TRACK">M-Track</option>
                      <option value="I-TRACK">I-Track</option>
                      <option value="WAVE TRACK">Wave Track</option>
                      <option value="MOTORIZED">Motorized</option>
                      <option value="ROD">Curtain Rod</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Orig Bar (Ft)</label>
                    <input
                      type="number"
                      value={origBarFt}
                      onChange={(e) => setOrigBarFt(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Rem Length (Ft)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={remBarFt}
                      onChange={(e) => setRemBarFt(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Rate / Ft (₹)</label>
                    <input
                      type="number"
                      value={rate}
                      onChange={(e) => setRate(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold bg-white"
                    />
                  </div>
                </div>
              </>
            )}

            {category === 'Rugs / Carpets / Grass' && (
              <>
                <div className="text-[11px] font-extrabold uppercase text-indigo-800">
                  4. Rugs / Carpets / Artificial Grass (Sq.Ft)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Type</label>
                    <select
                      value={rugType}
                      onChange={(e) => setRugType(e.target.value)}
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                    >
                      <option value="RUNNER">Runner</option>
                      <option value="CARPET">Carpet</option>
                      <option value="RUG">Rug</option>
                      <option value="GRASS">Grass</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Rem Width (Ft)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={remW}
                      onChange={(e) => setRemW(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Rem Length (Ft)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={remL}
                      onChange={(e) => setRemL(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Overlock?</label>
                    <select
                      value={binding}
                      onChange={(e) => setBinding(e.target.value)}
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                    >
                      <option value="BINDING NEEDED">Binding Needed</option>
                      <option value="READY">Ready</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Rate / Sq.Ft (₹)</label>
                    <input
                      type="number"
                      value={rate}
                      onChange={(e) => setRate(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold bg-white"
                    />
                  </div>
                </div>
              </>
            )}

            {category === 'Curtain Lace / Jhalar' && (
              <>
                <div className="text-[11px] font-extrabold uppercase text-indigo-800">
                  5. Curtain Lace / Jhalar / Tape (Mtr)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Type</label>
                    <select
                      value={laceType}
                      onChange={(e) => setLaceType(e.target.value)}
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                    >
                      <option value="JHALAR">Jhalar</option>
                      <option value="LACE">Lace</option>
                      <option value="TASSEL">Tassel</option>
                      <option value="EYELET TAPE">Eyelet Tape</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Width (&quot;)</label>
                    <input
                      type="number"
                      step="0.25"
                      value={laceW}
                      onChange={(e) => setLaceW(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Rem Length (Mtr)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={lengthMtr}
                      onChange={(e) => setLengthMtr(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Rate / Mtr (₹)</label>
                    <input
                      type="number"
                      value={rate}
                      onChange={(e) => setRate(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold bg-white"
                    />
                  </div>
                </div>
              </>
            )}

            {category === 'Foam Sheet' && (
              <>
                <div className="text-[11px] font-extrabold uppercase text-indigo-800">
                  6. Foam Sheet (L&quot; × W&quot; × Thickness&quot; → Sq.Ft)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Rem L (&quot;)</label>
                    <input
                      type="number"
                      value={remL}
                      onChange={(e) => setRemL(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Rem W (&quot;)</label>
                    <input
                      type="number"
                      value={remW}
                      onChange={(e) => setRemW(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Thick (&quot;)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={thickIn}
                      onChange={(e) => setThickIn(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Density</label>
                    <select
                      value={density}
                      onChange={(e) => setDensity(e.target.value)}
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                    >
                      <option value="40D">40D</option>
                      <option value="32D">32D</option>
                      <option value="50D">50D</option>
                      <option value="MEMORY">Memory</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Full Sheet ₹ (30 SqFt)</label>
                    <input
                      type="number"
                      value={sheetRate}
                      onChange={(e) => setSheetRate(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold bg-white"
                    />
                  </div>
                </div>
              </>
            )}

            {category === 'Mosquito Net' && (
              <>
                <div className="text-[11px] font-extrabold uppercase text-indigo-800">
                  7. Mosquito Net (W&quot; × H&quot; → Sq.Ft)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Rem Width (&quot;)</label>
                    <input
                      type="number"
                      value={remW}
                      onChange={(e) => setRemW(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Rem Height (&quot;)</label>
                    <input
                      type="number"
                      value={remH}
                      onChange={(e) => setRemH(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Mesh Type</label>
                    <select
                      value={meshType}
                      onChange={(e) => setMeshType(e.target.value)}
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                    >
                      <option value="FIBREGLASS">Fibreglass</option>
                      <option value="SS MESH">SS Mesh</option>
                      <option value="PLEATED">Pleated</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Rate / Sq.Ft (₹)</label>
                    <input
                      type="number"
                      value={rate}
                      onChange={(e) => setRate(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold bg-white"
                    />
                  </div>
                </div>
              </>
            )}

            {category === 'Cushion / Pillow & Covers' && (
              <>
                <div className="text-[11px] font-extrabold uppercase text-indigo-800">
                  8. Cushion / Pillow &amp; Covers (Pcs)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Type</label>
                    <select
                      value={cushType}
                      onChange={(e) => setCushType(e.target.value)}
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                    >
                      <option value="CUSHION COVER">Cushion Cover</option>
                      <option value="PILLOW">Pillow</option>
                      <option value="BOLSTER">Bolster</option>
                      <option value="FILLER">Filler</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Size (Inch)</label>
                    <input
                      type="text"
                      value={cushSize}
                      onChange={(e) => setCushSize(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Qty (Pcs)</label>
                    <input
                      type="number"
                      value={cushPcs}
                      onChange={(e) => setCushPcs(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Rate / Pc (₹)</label>
                    <input
                      type="number"
                      value={rate}
                      onChange={(e) => setRate(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold bg-white"
                    />
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Per-Item Unit Convert Tick-Mark Selector */}
          <div className="p-3 rounded-xl bg-sky-50/60 border border-sky-200 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-sky-900 flex items-center gap-1.5">
                <CheckSquare className="w-3.5 h-3.5 text-[#5b46f6]" />
                Select Units to Convert &amp; Show (Tick Mark)
              </span>
              <span className="text-[10px] font-semibold text-sky-700">
                Jo unit tick karenge wahi table me convert hokar dikhega
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 text-xs font-bold text-slate-800">
              {getConvertUnitOptionsForCategory(category).map((opt) => (
                <label
                  key={opt.key}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-sky-200 hover:border-[#5b46f6] cursor-pointer shadow-2xs transition"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(convertUnits[opt.key])}
                    onChange={(e) =>
                      setConvertUnits((prev) => ({
                        ...prev,
                        [opt.key]: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 accent-[#5b46f6] cursor-pointer"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Live Calculation Summary Banner */}
          <div className="p-3.5 rounded-xl bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-indigo-300 font-bold">
                Auto-Calculated Stock &amp; Converted Units
              </div>
              <div className="text-base font-extrabold text-white mt-0.5">
                {computed.qty.toFixed(computed.unit === 'Pcs' ? 0 : 2)} {computed.unit} • ₹
                {computed.value.toLocaleString('en-IN')}
              </div>
              <div className="text-[11px] text-sky-300 mt-0.5">
                {computed.chips.length > 0
                  ? `Selected Converted Units: ${computed.chips.map((c) => c.text).join('  |  ')}`
                  : 'No converted unit ticked'}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-[#5b46f6] hover:bg-[#4a36e0] text-white text-xs font-bold shadow-md cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {editingItem ? 'Update Cut-Piece' : 'Save to Inventory'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// 2. QUICK + ADD MODAL (TOP-UP QTY OR NEW CUT SAME DESIGN)
// ============================================================================
export function QuickAddCutPieceModal({
  item,
  onClose,
  onTopUp,
  onDuplicateNewCut,
}: {
  item: any | null;
  onClose: () => void;
  onTopUp: (id: string, addQty: number) => Promise<void>;
  onDuplicateNewCut: (item: any) => void;
}) {
  const [addQty, setAddQty] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setAddQty('');
  }, [item]);

  if (!item) return null;

  const handleConfirm = async () => {
    const val = parseFloat(addQty);
    if (!val || val <= 0) {
      toast.error('Enter a valid quantity to add');
      return;
    }
    setSaving(true);
    try {
      await onTopUp(item._id, val);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200">
        <div className="px-5 py-4 bg-emerald-600 text-white flex items-center justify-between">
          <h3 className="text-sm font-extrabold flex items-center gap-2">
            <Plus className="w-4 h-4" /> Quick Add Stock
          </h3>
          <button type="button" onClick={onClose} className="p-1 text-emerald-100 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
            <div className="font-extrabold text-slate-900">
              {item.cutPieceCode} — {item.fabricName}
            </div>
            <div className="text-slate-600 mt-0.5">
              Supplier: <b>{item.supplierName || '—'}</b> • D.No: <b>{item.designNo || '—'}</b> • Current:{' '}
              <b>
                {Number(item.remainingLength).toFixed(2)} {item.unit}
              </b>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-700">
              Option 1: Top-Up Qty on this same CP ID
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={addQty}
                onChange={(e) => setAddQty(e.target.value)}
                placeholder="Enter qty to add..."
                className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
              />
              <button
                type="button"
                disabled={saving}
                onClick={handleConfirm}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {saving ? '...' : 'Add Qty'}
              </button>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200">
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Option 2: Add New Cut-Piece (Same Supplier, Design, Batch &amp; Shade)
            </label>
            <button
              type="button"
              onClick={() => {
                onClose();
                onDuplicateNewCut(item);
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-[#5b46f6] hover:bg-[#4a36e0] text-white text-xs font-bold cursor-pointer"
            >
              Open Pre-Filled New Cut Form
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 3. USE IN BILL / PARTIAL CUT MODAL
// ============================================================================
export function CutPieceRowActionModal({
  item,
  mode,
  onClose,
  onConfirm,
}: {
  item: any | null;
  mode: 'use' | 'partial' | null;
  onClose: () => void;
  onConfirm: (data: { markUsedInBill?: boolean; usedLength?: number; referenceNo?: string }) => Promise<void>;
}) {
  const [billNo, setBillNo] = useState('');
  const [partialQty, setPartialQty] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setBillNo('');
    setPartialQty('');
  }, [item, mode]);

  if (!item || !mode) return null;

  const cutVal = parseFloat(partialQty) || 0;
  const remaining = Math.max(0, Number(item.remainingLength || 0) - cutVal);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'partial' && (cutVal <= 0 || cutVal > Number(item.remainingLength || 0) + 1e-6)) {
      toast.error('Enter a valid partial qty up to available stock');
      return;
    }
    setSaving(true);
    try {
      await onConfirm(
        mode === 'use'
          ? { markUsedInBill: true, referenceNo: billNo.trim() || 'WALK-IN' }
          : { usedLength: cutVal, referenceNo: billNo.trim() || undefined }
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
      <form onSubmit={handleSubmit} className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200">
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
          <h3 className="text-sm font-extrabold flex items-center gap-2">
            {mode === 'use' ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <Scissors className="w-4 h-4 text-sky-400" />}
            {mode === 'use' ? `Mark ${item.cutPieceCode} as Used in Bill` : `Partial Cut from ${item.cutPieceCode}`}
          </h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
            <div className="font-extrabold text-slate-900">{item.fabricName}</div>
            <div className="text-slate-600 mt-0.5">
              Available:{' '}
              <b>
                {Number(item.remainingLength).toFixed(2)} {item.unit}
              </b>{' '}
              (₹{Math.round(Number(item.remainingLength) * Number(item.purchaseRate || 0)).toLocaleString('en-IN')})
            </div>
          </div>

          {mode === 'partial' && (
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">Deduct Used Qty ({item.unit}) *</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={item.remainingLength}
                required
                value={partialQty}
                onChange={(e) => setPartialQty(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
              />
              {partialQty && (
                <div className="text-xs font-semibold text-indigo-700">
                  Remaining after cut: {remaining.toFixed(2)} {item.unit} (₹
                  {Math.round(remaining * Number(item.purchaseRate || 0)).toLocaleString('en-IN')})
                </div>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Bill / Invoice / Job Card No {mode === 'use' ? '*' : '(Optional)'}
            </label>
            <input
              type="text"
              required={mode === 'use'}
              value={billNo}
              onChange={(e) => setBillNo(e.target.value)}
              placeholder="e.g. INV-2027-412"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-[#5b46f6] hover:bg-[#4a36e0] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Updating...' : 'Confirm'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

// ============================================================================
// 4. 4" x 2" THERMAL STICKER / RACK TAG PRINT MODAL
// ============================================================================
export function RackTagPrintModal({
  item,
  shadeCard,
  unitSettings,
  businessName,
  onClose,
}: {
  item: any | null;
  shadeCard: ShadeDefinition[];
  unitSettings: CutPieceUnitSettings;
  businessName?: string;
  onClose: () => void;
}) {
  if (!item) return null;
  const sh = resolveShade(item.shadeCode, shadeCard);
  const conv = getGroupConvertedChips(item, unitSettings)
    .map((c) => c.text)
    .join(' • ');
  const val = Math.round(Number(item.remainingLength || 0) * Number(item.purchaseRate || 0));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200">
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between print:hidden">
          <h3 className="text-sm font-extrabold flex items-center gap-2">
            <Printer className="w-4 h-4" /> 4&quot; × 2&quot; Cut-Piece Rack Sticker
          </h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <div id="printTagArea" className="p-4 rounded-xl border-2 border-slate-900 bg-white text-slate-900 space-y-2">
            <div className="flex items-center justify-between border-b-2 border-slate-900 pb-1.5">
              <div>
                <div className="text-xs font-extrabold tracking-wide">{businessName || 'JAMCO HOME DECOR'}</div>
                <div className="text-[9px] text-slate-600">Cut-Piece Rack Inventory Tag</div>
              </div>
              <div className="text-base font-extrabold font-mono">{item.cutPieceCode}</div>
            </div>
            <div className="text-xs font-bold">{item.fabricName}</div>
            <div className="grid grid-cols-2 gap-1 text-[11px]">
              <div>
                <b>Size:</b> {item.sizeDisplay || `${item.remainingLength} ${item.unit}`}
              </div>
              <div>
                <b>Rack:</b> {item.storageLocation || '—'}
              </div>
              <div>
                <b>Supplier:</b> {item.supplierName || '—'}
              </div>
              <div>
                <b>D.No / Batch:</b> {item.designNo || '—'} / {item.originalBatchNo || '—'}
              </div>
            </div>
            <div className="flex items-center justify-between pt-1 border-t border-slate-300 text-[11px]">
              <div className="inline-flex items-center gap-1.5 font-bold">
                <span className="w-3.5 h-3.5 rounded border border-slate-400" style={{ background: sh.hex }} />
                {sh.code} {sh.name}
              </div>
              <div className="font-extrabold">
                {Number(item.remainingLength || 0).toFixed(2)} {item.unit} | ₹{val.toLocaleString('en-IN')}
              </div>
            </div>
            {conv && <div className="text-[10px] text-slate-600 font-semibold">Conv: {conv}</div>}
            {item.description && (
              <div className="text-[10px] text-slate-700 pt-1 border-t border-slate-200">
                <b>Desc:</b> {item.description}
              </div>
            )}
          </div>
          <div className="flex justify-end gap-2 print:hidden">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
            >
              Print Sticker
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 5. GROUP-WISE UNIT CONVERTER & SETTINGS MODAL
// ============================================================================
export function UnitConverterSettingsModal({
  open,
  unitSettings,
  onSave,
  onClose,
}: {
  open: boolean;
  unitSettings: CutPieceUnitSettings;
  onSave: (next: CutPieceUnitSettings) => Promise<void>;
  onClose: () => void;
}) {
  const [groupTab, setGroupTab] = useState<'cloth' | 'area' | 'track' | 'cushion'>('cloth');
  const [draft, setDraft] = useState<CutPieceUnitSettings>(unitSettings);
  const [saving, setSaving] = useState(false);

  const [clothWIn, setClothWIn] = useState('18');
  const [clothHIn, setClothHIn] = useState('64');
  const [areaW, setAreaW] = useState('48');
  const [areaH, setAreaH] = useState('36');
  const [trackFt, setTrackFt] = useState('4.5');
  const [cushW, setCushW] = useState('16');
  const [cushH, setCushH] = useState('16');

  useEffect(() => {
    if (open) setDraft(JSON.parse(JSON.stringify(unitSettings)));
  }, [open, unitSettings]);

  if (!open) return null;

  const cWIn = parseFloat(clothWIn) || 0;
  const cHIn = parseFloat(clothHIn) || 0;
  const cSqft = (cWIn * cHIn) / 144;
  const aW = parseFloat(areaW) || 0;
  const aH = parseFloat(areaH) || 0;
  const sqft = (aW * aH) / 144;
  const tFt = parseFloat(trackFt) || 0;
  const cW = parseFloat(cushW) || 0;
  const cH = parseFloat(cushH) || 0;

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(draft);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden border border-slate-200">
        <div className="px-5 py-4 bg-gradient-to-r from-[#1e1b4b] to-[#312e81] text-white flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-sky-300" />
              Group-Wise Unit Converter &amp; Display Settings
            </h3>
            <p className="text-[11px] text-indigo-200 mt-0.5">
              Test live group conversions &amp; choose which unit badges appear in the inventory table
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-indigo-200 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-slate-100 p-1 rounded-xl text-xs font-bold">
            {(
              [
                { id: 'cloth', label: '1. Cloth & Lace' },
                { id: 'area', label: '2. Blinds/Foam/Net' },
                { id: 'track', label: '3. Tracks/Channel' },
                { id: 'cushion', label: '4. Cushions/Pcs' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setGroupTab(t.id)}
                className={`py-2 px-2 rounded-lg cursor-pointer transition ${
                  groupTab === t.id ? 'bg-white text-[#5b46f6] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {groupTab === 'cloth' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-indigo-50/60 border border-indigo-100 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-indigo-900 uppercase">
                    Sofa / Curtain Cloth &amp; Lace (W × H in Inches)
                  </span>
                  <span className="text-[11px] font-semibold text-indigo-600">
                    12&quot; = 1 Ft • 39.37&quot; = 1 Mtr
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">W — Width (IN)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={clothWIn}
                      onChange={(e) => setClothWIn(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-300 text-sm font-bold bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      H — Height / Length (IN)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      value={clothHIn}
                      onChange={(e) => setClothHIn(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-300 text-sm font-bold bg-white"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  {[
                    ['Feet (W × H Ft)', `${(cWIn / 12).toFixed(2)} × ${(cHIn / 12).toFixed(2)} Ft`],
                    ['Meters (W × H Mtr)', `${(cWIn / 39.3701).toFixed(2)} × ${(cHIn / 39.3701).toFixed(2)} Mtr`],
                    ['Area (Sq.Ft)', `${cSqft.toFixed(2)} Sq.Ft`],
                  ].map(([l, v]) => (
                    <div key={l} className="p-2 rounded-xl bg-white border border-indigo-100">
                      <div className="text-[10px] font-semibold text-slate-500">{l}</div>
                      <div className="text-sm font-extrabold text-indigo-900 mt-0.5">{v}</div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="text-xs font-bold text-slate-800">
                  Table Display Badges for Cloth &amp; Lace (2D Exact Size Converter):
                </div>
                <div className="flex flex-wrap gap-4 text-xs font-semibold text-slate-700">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(draft.cloth.in)}
                      onChange={(e) => setDraft({ ...draft, cloth: { ...draft.cloth, in: e.target.checked } })}
                      className="w-4 h-4 accent-[#5b46f6]"
                    />
                    Show Inches (W&quot; × L&quot;)
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(draft.cloth.ft)}
                      onChange={(e) => setDraft({ ...draft, cloth: { ...draft.cloth, ft: e.target.checked } })}
                      className="w-4 h-4 accent-[#5b46f6]"
                    />
                    Show Feet (W × L Ft)
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(draft.cloth.mtr)}
                      onChange={(e) => setDraft({ ...draft, cloth: { ...draft.cloth, mtr: e.target.checked } })}
                      className="w-4 h-4 accent-[#5b46f6]"
                    />
                    Show Meters (W × L Mtr)
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(draft.cloth.sqft)}
                      onChange={(e) => setDraft({ ...draft, cloth: { ...draft.cloth, sqft: e.target.checked } })}
                      className="w-4 h-4 accent-[#5b46f6]"
                    />
                    Show Area (Sq.Ft)
                  </label>
                </div>
              </div>
            </div>
          )}

          {groupTab === 'area' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-sky-50/60 border border-sky-100 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-sky-900 uppercase">
                    Blinds, Foam, Net &amp; Rugs (Base: Inch)
                  </span>
                  <span className="text-[11px] font-semibold text-sky-700">Sq.Ft = (W&quot; × H&quot;) ÷ 144</span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Width (Inches)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={areaW}
                      onChange={(e) => setAreaW(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-300 text-sm font-bold bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Height / Length (Inches)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={areaH}
                      onChange={(e) => setAreaH(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-300 text-sm font-bold bg-white"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  {[
                    ['Feet (W × H)', `${(aW / 12).toFixed(2)} × ${(aH / 12).toFixed(2)} Ft`],
                    ['Area (Sq.Ft)', `${sqft.toFixed(2)} Sq.Ft`],
                    ['Area (Sq.Mtr)', `${(sqft * 0.092903).toFixed(2)} Sq.Mtr`],
                  ].map(([l, v]) => (
                    <div key={l} className="p-2 rounded-xl bg-white border border-sky-100">
                      <div className="text-[10px] font-semibold text-slate-500">{l}</div>
                      <div className="text-sm font-extrabold text-sky-900 mt-0.5">{v}</div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="text-xs font-bold text-slate-800">
                  Table Display Badges for Blinds, Foam, Net &amp; Rugs:
                </div>
                <div className="flex flex-wrap gap-4 text-xs font-semibold text-slate-700">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.area.ft}
                      onChange={(e) => setDraft({ ...draft, area: { ...draft.area, ft: e.target.checked } })}
                      className="w-4 h-4 accent-[#5b46f6]"
                    />
                    Show Feet (Ft)
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.area.sqft}
                      onChange={(e) => setDraft({ ...draft, area: { ...draft.area, sqft: e.target.checked } })}
                      className="w-4 h-4 accent-[#5b46f6]"
                    />
                    Show Sq.Ft
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.area.sqmtr}
                      onChange={(e) => setDraft({ ...draft, area: { ...draft.area, sqmtr: e.target.checked } })}
                      className="w-4 h-4 accent-[#5b46f6]"
                    />
                    Show Sq.Mtr
                  </label>
                </div>
              </div>
            </div>
          )}

          {groupTab === 'track' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-amber-900 uppercase">
                    Curtain Track / Channel / Rod (Base: Ft)
                  </span>
                  <span className="text-[11px] font-semibold text-amber-700">1 Ft = 12 Inches</span>
                </div>
                <div className="flex items-center gap-3">
                  <label className="text-xs font-bold text-slate-700 shrink-0">Enter Running Feet (R.Ft):</label>
                  <input
                    type="number"
                    step="0.1"
                    value={trackFt}
                    onChange={(e) => setTrackFt(e.target.value)}
                    className="w-32 px-3 py-1.5 rounded-xl border border-slate-300 text-sm font-bold bg-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 text-center">
                  {[
                    ['Inches (")', `${(tFt * 12).toFixed(1)}"`],
                    ['Meters (Mtr)', `${(tFt * 0.3048).toFixed(2)} Mtr`],
                  ].map(([l, v]) => (
                    <div key={l} className="p-2 rounded-xl bg-white border border-amber-200">
                      <div className="text-[10px] font-semibold text-slate-500">{l}</div>
                      <div className="text-sm font-extrabold text-amber-900 mt-0.5">{v}</div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="text-xs font-bold text-slate-800">Table Display Badges for Tracks &amp; Channels:</div>
                <div className="flex flex-wrap gap-4 text-xs font-semibold text-slate-700">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.track.in}
                      onChange={(e) => setDraft({ ...draft, track: { ...draft.track, in: e.target.checked } })}
                      className="w-4 h-4 accent-[#5b46f6]"
                    />
                    Show Inches (&quot;)
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.track.mtr}
                      onChange={(e) => setDraft({ ...draft, track: { ...draft.track, mtr: e.target.checked } })}
                      className="w-4 h-4 accent-[#5b46f6]"
                    />
                    Show Meters (Mtr)
                  </label>
                </div>
              </div>
            </div>
          )}

          {groupTab === 'cushion' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-pink-50/70 border border-pink-200 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-pink-900 uppercase">
                    Cushion / Pillow &amp; Covers (Base: Pcs + Inch)
                  </span>
                  <span className="text-[11px] font-semibold text-pink-700">1&quot; = 2.54 cm</span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Width (Inches)</label>
                    <input
                      type="number"
                      value={cushW}
                      onChange={(e) => setCushW(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-300 text-sm font-bold bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Height (Inches)</label>
                    <input
                      type="number"
                      value={cushH}
                      onChange={(e) => setCushH(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-300 text-sm font-bold bg-white"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 text-center">
                  {[
                    ['Size in Feet', `${(cW / 12).toFixed(2)} × ${(cH / 12).toFixed(2)} Ft`],
                    ['Size in Cm', `${(cW * 2.54).toFixed(1)} × ${(cH * 2.54).toFixed(1)} cm`],
                  ].map(([l, v]) => (
                    <div key={l} className="p-2 rounded-xl bg-white border border-pink-200">
                      <div className="text-[10px] font-semibold text-slate-500">{l}</div>
                      <div className="text-sm font-extrabold text-pink-900 mt-0.5">{v}</div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="text-xs font-bold text-slate-800">Table Display Badges for Cushions / Pillows:</div>
                <div className="flex flex-wrap gap-4 text-xs font-semibold text-slate-700">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.cushion.ft}
                      onChange={(e) => setDraft({ ...draft, cushion: { ...draft.cushion, ft: e.target.checked } })}
                      className="w-4 h-4 accent-[#5b46f6]"
                    />
                    Show Size in Feet (Ft)
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.cushion.cm}
                      onChange={(e) => setDraft({ ...draft, cushion: { ...draft.cushion, cm: e.target.checked } })}
                      className="w-4 h-4 accent-[#5b46f6]"
                    />
                    Show Size in Cm
                  </label>
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-semibold cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="px-5 py-2 rounded-xl bg-[#5b46f6] hover:bg-[#4a36e0] text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Group-Wise Settings'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 6. SUPPLIERS MASTER MODAL (BACKED BY REAL ERP SUPPLIERS)
// ============================================================================
export function SuppliersMasterModal({
  open,
  suppliers,
  cutPieces,
  onAddSupplier,
  onClose,
}: {
  open: boolean;
  suppliers: any[];
  cutPieces: any[];
  onAddSupplier: (name: string, city: string) => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const handleAdd = async () => {
    if (!name.trim()) {
      toast.error('Enter supplier name');
      return;
    }
    setSaving(true);
    try {
      await onAddSupplier(name.trim(), city.trim() || 'Surat');
      setName('');
      setCity('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden border border-slate-200">
        <div className="px-5 py-4 bg-gradient-to-r from-[#1e1b4b] to-[#312e81] text-white flex items-center justify-between">
          <h3 className="text-sm font-extrabold flex items-center gap-2">
            <Truck className="w-4 h-4 text-indigo-300" /> Suppliers Master
          </h3>
          <button type="button" onClick={onClose} className="p-1 text-indigo-200 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Supplier Name *"
              className="sm:col-span-2 px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
            />
            <input
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="City (e.g. Surat)"
              className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
            />
            <button
              type="button"
              disabled={saving}
              onClick={handleAdd}
              className="px-3 py-1.5 rounded-lg bg-[#5b46f6] hover:bg-[#4a36e0] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {saving ? '...' : '+ Add Supplier'}
            </button>
          </div>
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden max-h-80 overflow-y-auto">
            {suppliers.map((s) => (
              <div key={s._id || s.name} className="px-3.5 py-2.5 flex items-center justify-between text-xs bg-white hover:bg-slate-50">
                <div>
                  <div className="font-extrabold text-slate-900">{s.name}</div>
                  <div className="text-[11px] text-slate-500">
                    {s.address?.city || s.city || 'Surat'} • {s.mobile || s.phone || '—'}
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-bold text-[10px]">
                  {cutPieces.filter((cp) => (cp.supplierName || '') === s.name).length} items
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 7. COLOUR SHADE BOOK MODAL (3-PART GROUPED)
// ============================================================================
export function ShadeBookModal({
  open,
  shadeCard,
  onSelectShade,
  onClose,
}: {
  open: boolean;
  shadeCard: ShadeDefinition[];
  onSelectShade: (code: string) => void;
  onClose: () => void;
}) {
  if (!open) return null;

  const groups = [
    { key: 'neutral', title: '1. Neutrals & Lights' },
    { key: 'warm', title: '2. Warm & Earthy' },
    { key: 'cool', title: '3. Cool & Rich' },
  ] as const;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden border border-slate-200">
        <div className="px-5 py-4 bg-gradient-to-r from-[#1e1b4b] to-[#312e81] text-white flex items-center justify-between">
          <div>
            <h3 className="text-sm font-extrabold flex items-center gap-2">
              <Palette className="w-4 h-4 text-pink-300" /> Colour Shade Book (3-Part Master)
            </h3>
            <p className="text-[11px] text-indigo-200">Click any shade to filter Cut-Piece Inventory instantly</p>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-indigo-200 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 max-h-[78vh] overflow-y-auto space-y-4">
          {groups.map((g) => {
            const list = shadeCard.filter((s) => (s.group || 'neutral') === g.key);
            return (
              <div key={g.key}>
                <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-2">
                  {g.title} ({list.length})
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {list.map((s) => (
                    <button
                      key={s.code}
                      type="button"
                      onClick={() => onSelectShade(s.code)}
                      className="flex items-center gap-2 p-2 rounded-xl border border-slate-200 hover:border-[#5b46f6] hover:bg-indigo-50/40 text-left transition cursor-pointer"
                    >
                      <span
                        className="w-7 h-7 rounded-lg border border-slate-300 shrink-0 shadow-xs"
                        style={{ background: s.hex }}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-slate-900">{s.code}</div>
                        <div className="text-[11px] text-slate-600 truncate">{s.name}</div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
