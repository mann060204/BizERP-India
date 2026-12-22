import { Response } from 'express';
import mongoose from 'mongoose';
import { AuthRequest } from '../middlewares/auth.middleware';
import Business from '../models/Business.model';
import Product from '../models/Product.model';
import Batch from '../models/Batch.model';
import BatchLog from '../models/BatchLog.model';
import Customer from '../models/Customer.model';
import CuttingStock from '../models/CuttingStock.model';
import CuttingJob from '../models/CuttingJob.model';
import InventoryAdjustment from '../models/InventoryAdjustment.model';
import {
  CuttingUnit,
  DEFAULT_KERF_MM,
  DEFAULT_REUSABLE_THRESHOLD_MM,
  convertFromMm,
  convertToMm,
  formatMmInUnit,
  normalizeCuttingUnit,
  parseMeasurementToMm,
  roundMm,
} from '../utils/cuttingMeasurement';
import {
  AllocatedStockPiecePlan,
  CutRequirementInput,
  StockSourceInput,
  optimizeCuttingStock1D,
  recalculateCuttingPlan,
} from '../utils/cuttingOptimizer';
import {
  InventoryValidationError,
  atomicAdjustBatchStock,
  atomicAdjustProductStock,
  isNegativeStockAllowed,
  runWithTransactionFallback,
} from '../utils/inventorySafety';

const LENGTH_UNIT_KEYS = new Set([
  'mm', 'millimeter', 'millimeters',
  'cm', 'centimeter', 'centimeters',
  'm', 'mtr', 'mtrs', 'meter', 'meters',
  'in', 'inch', 'inches',
  'ft', 'foot', 'feet',
]);

function isLengthUnit(unit?: string): boolean {
  return LENGTH_UNIT_KEYS.has(String(unit || '').trim().toLowerCase());
}

async function generateJobNumber(businessId: any, session: mongoose.ClientSession | null = null): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `CUT-${year}-`;
  const q = CuttingJob.find({
    businessId,
    jobNumber: { $regex: `^${prefix}` },
  })
    .select('jobNumber')
    .sort({ jobNumber: -1 })
    .limit(50);
  if (session) q.session(session);
  const rows = await q.lean();
  let maxSeq = 0;
  for (const r of rows as any[]) {
    const num = parseInt(String(r.jobNumber || '').slice(prefix.length), 10);
    if (!isNaN(num) && num > maxSeq) maxSeq = num;
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

async function generateCuttingStockCode(
  businessId: any,
  stockType: 'FullStock' | 'Remnant',
  session: mongoose.ClientSession | null = null
): Promise<string> {
  const year = new Date().getFullYear();
  const tag = stockType === 'Remnant' ? 'REM' : 'STK';
  const prefix = `${tag}-${year}-`;
  const q = CuttingStock.find({
    businessId,
    stockCode: { $regex: `^${prefix}` },
  })
    .select('stockCode')
    .sort({ stockCode: -1 })
    .limit(100);
  if (session) q.session(session);
  const rows = await q.lean();
  let maxSeq = 0;
  for (const r of rows as any[]) {
    const num = parseInt(String(r.stockCode || '').slice(prefix.length), 10);
    if (!isNaN(num) && num > maxSeq) maxSeq = num;
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

function getStockDeductionQtyPerPiece(stockLengthMm: number, productUnit?: string): number {
  if (!isLengthUnit(productUnit)) {
    return 1;
  }
  const norm = normalizeCuttingUnit(productUnit);
  const perPiece = convertFromMm(stockLengthMm, norm, 4);
  return Math.max(0.0001, perPiece);
}

function normalizeIncomingStocks(rawStocks: any[], defaultUnit: CuttingUnit): Array<StockSourceInput & { cuttingStockId?: string }> {
  const list: Array<StockSourceInput & { cuttingStockId?: string }> = [];
  for (const row of Array.isArray(rawStocks) ? rawStocks : []) {
    const qty = Math.max(0, Math.floor(Number(row?.quantity ?? row?.availableQuantity) || 0));
    if (qty <= 0) continue;

    let lengthMm = Number(row?.lengthMm || 0);
    if (!(lengthMm > 0) && row?.rawInput !== undefined) {
      const parsed = parseMeasurementToMm(row.rawInput, row.unit || defaultUnit);
      if (parsed.valid) lengthMm = parsed.mm;
    } else if (!(lengthMm > 0) && row?.length !== undefined) {
      lengthMm = convertToMm(Number(row.length), row.unit || defaultUnit);
    }
    lengthMm = roundMm(lengthMm);
    if (!(lengthMm > 0)) continue;

    list.push({
      id: row?.id ? String(row.id) : undefined,
      sourceType: row?.sourceType === 'Remnant' ? 'Remnant' : 'NewStock',
      productId: row?.productId ? String(row.productId) : undefined,
      productName: String(row?.productName || row?.label || 'Cutting Material').trim(),
      batchId: row?.batchId ? String(row.batchId) : undefined,
      batchNo: row?.batchNo ? String(row.batchNo).trim() : undefined,
      cutPieceId: row?.cutPieceId ? String(row.cutPieceId) : undefined,
      cuttingStockId: row?.cuttingStockId ? String(row.cuttingStockId) : undefined,
      stockCode: String(row?.stockCode || row?.batchNo || row?.label || '').trim() || undefined,
      lengthMm,
      quantity: qty,
      unitCost: Math.max(0, Number(row?.unitCost ?? row?.unitCostRate ?? 0) || 0),
    });
  }
  return list;
}

function normalizeIncomingRequirements(rawReqs: any[], defaultUnit: CuttingUnit): CutRequirementInput[] {
  const list: CutRequirementInput[] = [];
  for (let i = 0; i < (Array.isArray(rawReqs) ? rawReqs.length : 0); i++) {
    const row = rawReqs[i];
    const qty = Math.max(0, Math.floor(Number(row?.quantity) || 0));
    if (qty <= 0) continue;

    let lengthMm = Number(row?.lengthMm || 0);
    if (!(lengthMm > 0) && row?.rawInput !== undefined) {
      const parsed = parseMeasurementToMm(row.rawInput, row.unit || defaultUnit);
      if (parsed.valid) lengthMm = parsed.mm;
    } else if (!(lengthMm > 0) && row?.length !== undefined) {
      lengthMm = convertToMm(Number(row.length), row.unit || defaultUnit);
    }
    lengthMm = roundMm(lengthMm);
    if (!(lengthMm > 0)) continue;

    list.push({
      id: row?.id ? String(row.id) : `REQ-${i + 1}`,
      label: String(row?.label || '').trim() || `Cut #${i + 1}`,
      lengthMm,
      quantity: qty,
      rawInput: String(row?.rawInput || '').trim() || `${row?.length || ''} ${row?.unit || defaultUnit}`.trim(),
    });
  }
  return list;
}

async function resolveCuttingRemnantsForJob(
  businessId: any,
  productId: string | undefined,
  prioritizeRemnants: boolean,
  explicitStocks: Array<StockSourceInput & { cuttingStockId?: string }>
): Promise<Array<StockSourceInput & { cuttingStockId?: string }>> {
  if (!prioritizeRemnants) {
    return explicitStocks;
  }

  const alreadyIncludedIds = new Set(
    explicitStocks
      .filter((s) => s.sourceType === 'Remnant' && (s.cutPieceId || s.cuttingStockId))
      .map((s) => String(s.cutPieceId || s.cuttingStockId))
  );

  // Strict 1D Cutting Remnants only (NEVER FabricWastage / CutPieceInventory)
  const q: any = {
    businessId,
    stockType: 'Remnant',
    status: { $in: ['Available', 'Partial'] },
    remainingLengthMm: { $gt: 0 },
    quantity: { $gt: 0 },
  };
  if (productId && mongoose.Types.ObjectId.isValid(productId)) {
    q.productId = productId;
  } else {
    return explicitStocks;
  }

  const remnants = await CuttingStock.find(q).sort({ remainingLengthMm: 1 }).lean();
  const merged = [...explicitStocks];

  for (const rem of remnants as any[]) {
    const idStr = String(rem._id);
    if (alreadyIncludedIds.has(idStr)) continue;
    const lenMm = roundMm(Number(rem.remainingLengthMm || rem.lengthMm || 0));
    if (!(lenMm > 0)) continue;
    merged.push({
      id: idStr,
      sourceType: 'Remnant',
      productId: rem.productId ? String(rem.productId) : undefined,
      productName: rem.materialName || 'Reusable Remnant',
      batchId: rem.batchId ? String(rem.batchId) : undefined,
      batchNo: rem.batchNo,
      cutPieceId: idStr,
      cuttingStockId: idStr,
      stockCode: rem.stockCode,
      lengthMm: lenMm,
      quantity: Math.max(1, Math.floor(Number(rem.quantity) || 1)),
      unitCost: Number(rem.unitCost || 0),
    });
  }
  return merged;
}

// ─── Settings ─────────────────────────────────────────────────────────────────

export const getSettings = async (req: AuthRequest, res: Response) => {
  try {
    const biz: any = await Business.findById(req.user!.businessId).select('cuttingOptimizerSettings').lean();
    const s = biz?.cuttingOptimizerSettings || {};
    res.json({
      success: true,
      data: {
        defaultUnit: s.defaultUnit || 'ft',
        defaultPrecision: s.defaultPrecision ?? 2,
        defaultKerfMm: s.defaultKerfMm ?? DEFAULT_KERF_MM,
        reusableThresholdMm: s.reusableThresholdMm ?? DEFAULT_REUSABLE_THRESHOLD_MM,
        quickStockPresets:
          Array.isArray(s.quickStockPresets) && s.quickStockPresets.length > 0
            ? s.quickStockPresets
            : ['12 ft', '15 ft', '16 ft'],
        categoryDefaults: Array.isArray(s.categoryDefaults) ? s.categoryDefaults : [],
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const updateSettings = async (req: AuthRequest, res: Response) => {
  try {
    const { defaultUnit, defaultPrecision, defaultKerfMm, reusableThresholdMm, quickStockPresets, categoryDefaults } = req.body;
    const defUnit = normalizeCuttingUnit(defaultUnit || 'ft');
    const cleanPresets = Array.isArray(quickStockPresets)
      ? quickStockPresets
          .map((p: any) => String(p || '').trim())
          .filter((p: string) => p.length > 0 && parseMeasurementToMm(p, defUnit).valid)
      : ['12 ft', '15 ft', '16 ft'];

    const cleanPayload = {
      defaultUnit: defUnit,
      defaultPrecision: Math.min(4, Math.max(0, Math.floor(Number(defaultPrecision ?? 2)))),
      defaultKerfMm: Math.max(0, roundMm(Number(defaultKerfMm ?? DEFAULT_KERF_MM))),
      reusableThresholdMm: Math.max(0, roundMm(Number(reusableThresholdMm ?? DEFAULT_REUSABLE_THRESHOLD_MM))),
      quickStockPresets: cleanPresets.length > 0 ? cleanPresets : ['12 ft', '15 ft', '16 ft'],
      categoryDefaults: Array.isArray(categoryDefaults)
        ? categoryDefaults
            .filter((c: any) => String(c?.category || '').trim())
            .map((c: any) => ({
              category: String(c.category).trim(),
              defaultUnit: normalizeCuttingUnit(c.defaultUnit || 'ft'),
              precision: Math.min(4, Math.max(0, Math.floor(Number(c.precision ?? 2)))),
              defaultKerfMm: Math.max(0, roundMm(Number(c.defaultKerfMm ?? DEFAULT_KERF_MM))),
              reusableThresholdMm: Math.max(
                0,
                roundMm(Number(c.reusableThresholdMm ?? DEFAULT_REUSABLE_THRESHOLD_MM))
              ),
            }))
        : [],
    };

    const biz = await Business.findByIdAndUpdate(
      req.user!.businessId,
      { $set: { cuttingOptimizerSettings: cleanPayload } },
      { new: true }
    ).select('cuttingOptimizerSettings');

    res.json({ success: true, data: biz?.cuttingOptimizerSettings || cleanPayload });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ─── Dedicated Cutting Stock & Remnants CRUD (Separate from Fabric Wastage) ─

export const listCuttingStock = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = req.user!.businessId;
    const { stockType, status, productId, search } = req.query as Record<string, string>;

    const filter: any = { businessId };
    if (stockType && stockType !== 'all') filter.stockType = stockType;
    if (status && status !== 'all') filter.status = status;
    if (productId && mongoose.Types.ObjectId.isValid(productId)) filter.productId = productId;
    if (search && search.trim()) {
      const rx = new RegExp(search.trim(), 'i');
      filter.$or = [
        { stockCode: rx },
        { materialName: rx },
        { batchNo: rx },
        { storageLocation: rx },
      ];
    }

    const items = await CuttingStock.find(filter)
      .sort({ status: 1, stockType: 1, createdAt: -1 })
      .lean();

    const availableFull = (items as any[]).filter((x) => x.stockType === 'FullStock' && x.status !== 'Consumed' && x.quantity > 0);
    const availableRem = (items as any[]).filter((x) => x.stockType === 'Remnant' && x.status !== 'Consumed' && x.quantity > 0);

    res.json({
      success: true,
      data: {
        items,
        summary: {
          fullStockEntries: availableFull.length,
          totalFullStockPieces: availableFull.reduce((s, r) => s + Number(r.quantity || 0), 0),
          remnantEntries: availableRem.length,
          totalRemnantLengthMm: roundMm(
            availableRem.reduce((s, r) => s + Number(r.remainingLengthMm || 0) * Number(r.quantity || 1), 0)
          ),
        },
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const createCuttingStock = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = req.user!.businessId;
    const userId = req.user!.userId;
    const {
      stockType = 'FullStock',
      materialName,
      materialCategory,
      productId,
      batchId,
      batchNo,
      rawLength,
      lengthMm: suppliedLenMm,
      displayUnit = 'ft',
      quantity = 1,
      unitCost = 0,
      storageLocation = 'Cutting Rack',
      notes,
    } = req.body;

    const unit = normalizeCuttingUnit(displayUnit);
    let lenMm = roundMm(Number(suppliedLenMm || 0));
    if (!(lenMm > 0) && rawLength !== undefined) {
      const parsed = parseMeasurementToMm(rawLength, unit);
      if (parsed.valid) lenMm = parsed.mm;
    }
    if (!(lenMm > 0)) {
      return res.status(400).json({ success: false, message: 'Enter a valid positive length (e.g. 12 ft, 4 ft 6 in, 1500 mm).' });
    }

    const qty = Math.max(1, Math.floor(Number(quantity) || 1));
    const cleanType = stockType === 'Remnant' ? 'Remnant' : 'FullStock';

    let resolvedMaterial = String(materialName || '').trim();
    let resolvedCat = String(materialCategory || '').trim();
    if (productId && mongoose.Types.ObjectId.isValid(productId)) {
      const prod: any = await Product.findOne({ _id: productId, businessId }).select('name category').lean();
      if (prod) {
        if (!resolvedMaterial) resolvedMaterial = prod.name;
        if (!resolvedCat) resolvedCat = prod.category || '';
      }
    }
    if (!resolvedMaterial) {
      return res.status(400).json({ success: false, message: 'Material name is required.' });
    }

    const stockCode = await generateCuttingStockCode(businessId, cleanType);
    const created = await CuttingStock.create({
      businessId,
      stockCode,
      stockType: cleanType,
      materialName: resolvedMaterial,
      materialCategory: resolvedCat || undefined,
      productId: productId && mongoose.Types.ObjectId.isValid(productId) ? productId : undefined,
      batchId: batchId && mongoose.Types.ObjectId.isValid(batchId) ? batchId : undefined,
      batchNo: String(batchNo || '').trim() || undefined,
      lengthMm: lenMm,
      remainingLengthMm: lenMm,
      displayUnit: unit,
      rawLengthInput: String(rawLength || formatMmInUnit(lenMm, unit, 2)).trim(),
      quantity: qty,
      unitCost: Math.max(0, Number(unitCost) || 0),
      storageLocation: String(storageLocation || 'Cutting Rack').trim(),
      status: 'Available',
      notes: String(notes || '').trim() || undefined,
      createdBy: userId,
    });

    res.status(201).json({ success: true, data: created });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const updateCuttingStock = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = req.user!.businessId;
    const doc: any = await CuttingStock.findOne({ _id: req.params.id, businessId });
    if (!doc) {
      return res.status(404).json({ success: false, message: 'Cutting stock record not found' });
    }

    const {
      stockType,
      materialName,
      materialCategory,
      productId,
      batchId,
      batchNo,
      rawLength,
      lengthMm: suppliedLenMm,
      displayUnit,
      quantity,
      unitCost,
      storageLocation,
      status,
      notes,
    } = req.body;

    if (stockType === 'FullStock' || stockType === 'Remnant') doc.stockType = stockType;
    if (materialName !== undefined && String(materialName).trim()) doc.materialName = String(materialName).trim();
    if (materialCategory !== undefined) doc.materialCategory = String(materialCategory).trim() || undefined;
    if (productId !== undefined) {
      doc.productId = productId && mongoose.Types.ObjectId.isValid(productId) ? productId : undefined;
    }
    if (batchId !== undefined) {
      doc.batchId = batchId && mongoose.Types.ObjectId.isValid(batchId) ? batchId : undefined;
    }
    if (batchNo !== undefined) doc.batchNo = String(batchNo).trim() || undefined;
    if (displayUnit !== undefined) doc.displayUnit = normalizeCuttingUnit(displayUnit);

    if (suppliedLenMm !== undefined || rawLength !== undefined) {
      let lenMm = roundMm(Number(suppliedLenMm || 0));
      if (!(lenMm > 0) && rawLength !== undefined) {
        const parsed = parseMeasurementToMm(rawLength, doc.displayUnit);
        if (parsed.valid) lenMm = parsed.mm;
      }
      if (!(lenMm > 0)) {
        return res.status(400).json({ success: false, message: 'Enter a valid positive length.' });
      }
      doc.lengthMm = lenMm;
      doc.remainingLengthMm = lenMm;
      doc.rawLengthInput = String(rawLength || formatMmInUnit(lenMm, doc.displayUnit, 2)).trim();
    }

    if (quantity !== undefined) {
      doc.quantity = Math.max(0, Math.floor(Number(quantity) || 0));
      if (doc.quantity === 0) doc.status = 'Consumed';
      else if (doc.status === 'Consumed' && !status) doc.status = 'Available';
    }
    if (unitCost !== undefined) doc.unitCost = Math.max(0, Number(unitCost) || 0);
    if (storageLocation !== undefined) doc.storageLocation = String(storageLocation).trim();
    if (status === 'Available' || status === 'Partial' || status === 'Consumed') doc.status = status;
    if (notes !== undefined) doc.notes = String(notes).trim() || undefined;

    await doc.save();
    res.json({ success: true, data: doc });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const deleteCuttingStock = async (req: AuthRequest, res: Response) => {
  try {
    const deleted = await CuttingStock.findOneAndDelete({
      _id: req.params.id,
      businessId: req.user!.businessId,
    });
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Cutting stock record not found' });
    }
    res.json({ success: true, message: 'Cutting stock record removed' });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ─── Optimizer Resources (Zero Fabric Wastage Records!) ─────────────────────

export const getOptimizerResources = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = req.user!.businessId;
    const [products, batches, cuttingStocks, customers, biz] = await Promise.all([
      Product.find({ businessId, isActive: { $ne: false } })
        .select('name sku category unit purchasePrice salePrice currentStock sizeDimension rollLength materialType location')
        .sort({ name: 1 })
        .lean(),
      Batch.find({ businessId, isActive: { $ne: false }, currentStock: { $gt: 0 } })
        .select('productId batchNo currentStock purchaseRate salePrice rack location shadeNo designNo shadeCode')
        .sort({ createdAt: -1 })
        .lean(),
      // Only dedicated 1D CuttingStock records — never FabricWastage / CutPieceInventory
      CuttingStock.find({
        businessId,
        status: { $in: ['Available', 'Partial'] },
        quantity: { $gt: 0 },
        remainingLengthMm: { $gt: 0 },
      })
        .sort({ stockType: -1, createdAt: -1 })
        .lean(),
      Customer.find({ businessId })
        .select('name phone customerCode')
        .sort({ name: 1 })
        .lean(),
      Business.findById(businessId).select('cuttingOptimizerSettings').lean(),
    ]);

    const remnants = (cuttingStocks as any[]).filter((x) => x.stockType === 'Remnant');
    const savedStocks = (cuttingStocks as any[]).filter((x) => x.stockType === 'FullStock');

    const s = (biz as any)?.cuttingOptimizerSettings || {};
    res.json({
      success: true,
      data: {
        products,
        batches,
        remnants,
        savedStocks,
        cuttingStocks,
        customers,
        settings: {
          defaultUnit: s.defaultUnit || 'ft',
          defaultPrecision: s.defaultPrecision ?? 2,
          defaultKerfMm: s.defaultKerfMm ?? DEFAULT_KERF_MM,
          reusableThresholdMm: s.reusableThresholdMm ?? DEFAULT_REUSABLE_THRESHOLD_MM,
          quickStockPresets:
            Array.isArray(s.quickStockPresets) && s.quickStockPresets.length > 0
              ? s.quickStockPresets
              : ['12 ft', '15 ft', '16 ft'],
          categoryDefaults: Array.isArray(s.categoryDefaults) ? s.categoryDefaults : [],
        },
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const previewCuttingPlan = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = req.user!.businessId;
    const {
      productId,
      displayUnit = 'ft',
      kerfMm = DEFAULT_KERF_MM,
      reusableThresholdMm = DEFAULT_REUSABLE_THRESHOLD_MM,
      prioritizeRemnants = true,
      autoIncludeRemnants = true,
      stocks = [],
      requirements = [],
    } = req.body;

    const unit = normalizeCuttingUnit(displayUnit);
    const parsedReqs = normalizeIncomingRequirements(requirements, unit);
    if (parsedReqs.length === 0) {
      return res.status(400).json({ success: false, message: 'Add at least one valid cut size and quantity.' });
    }

    let parsedStocks = normalizeIncomingStocks(stocks, unit);
    if (autoIncludeRemnants && prioritizeRemnants && productId) {
      parsedStocks = await resolveCuttingRemnantsForJob(businessId, productId, true, parsedStocks);
    }
    if (!prioritizeRemnants) {
      parsedStocks = parsedStocks.filter((s) => s.sourceType !== 'Remnant');
    }
    if (parsedStocks.length === 0) {
      return res.status(400).json({ success: false, message: 'Add at least one valid stock length or reusable remnant.' });
    }

    const result = optimizeCuttingStock1D({
      stocks: parsedStocks,
      cuts: parsedReqs,
      kerfMm: Math.max(0, Number(kerfMm) || 0),
      reusableThresholdMm: Math.max(0, Number(reusableThresholdMm) || 0),
    });

    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const recalculateManualPlan = async (req: AuthRequest, res: Response) => {
  try {
    const { stockPlan = [], kerfMm = DEFAULT_KERF_MM, reusableThresholdMm = DEFAULT_REUSABLE_THRESHOLD_MM, requirements = [], displayUnit = 'ft' } = req.body;
    const unit = normalizeCuttingUnit(displayUnit);
    const parsedReqs = normalizeIncomingRequirements(requirements, unit);
    const expandedReqList: Array<{ lengthMm: number }> = [];
    for (const r of parsedReqs) {
      for (let i = 0; i < r.quantity; i++) {
        expandedReqList.push({ lengthMm: r.lengthMm });
      }
    }

    const recalc = recalculateCuttingPlan({
      stockPlan: stockPlan as AllocatedStockPiecePlan[],
      kerfMm: Math.max(0, Number(kerfMm) || 0),
      reusableThresholdMm: Math.max(0, Number(reusableThresholdMm) || 0),
      allRequiredCuts: expandedReqList.length > 0 ? expandedReqList : undefined,
    });

    if (!recalc.valid) {
      return res.status(400).json({ success: false, message: recalc.error, data: recalc });
    }

    res.json({ success: true, data: recalc });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
};

async function deductInventoryForConfirmedJob(
  job: any,
  businessId: any,
  userId: any,
  session: mongoose.ClientSession | null
) {
  if (job.isInventoryDeducted) {
    throw new InventoryValidationError('Inventory has already been deducted for this cutting job', 409);
  }

  const allowNegative = await isNegativeStockAllowed(businessId, session);

  // Auto-save any unsaved NewStock entries in job.stocks to CuttingStock so remaining unused bars persist for future cuts
  const stockRefLookup = new Map<string, string>();
  for (const s of job.stocks || []) {
    if (s.sourceType === 'NewStock' && !s.cuttingStockId && Number(s.quantity || 0) > 0 && Number(s.lengthMm || 0) > 0) {
      const matName = String(s.productName || job.materialName || 'Cutting Material').trim();
      const existingQuery: any = {
        businessId,
        stockType: 'FullStock',
        materialName: matName,
        lengthMm: { $gte: Number(s.lengthMm) - 0.1, $lte: Number(s.lengthMm) + 0.1 },
        status: { $ne: 'Consumed' },
      };
      if (s.batchId) existingQuery.batchId = s.batchId;

      const existingQ = CuttingStock.findOne(existingQuery);
      if (session) existingQ.session(session);
      let csDoc: any = await existingQ;

      if (!csDoc) {
        const newCode = await generateCuttingStockCode(businessId, 'FullStock', session);
        const [createdCs] = await CuttingStock.create(
          [
            {
              businessId,
              stockCode: newCode,
              stockType: 'FullStock',
              materialName: matName,
              materialCategory: job.materialCategory || undefined,
              productId: s.productId || job.productId || undefined,
              batchId: s.batchId || undefined,
              batchNo: s.batchNo || undefined,
              lengthMm: roundMm(Number(s.lengthMm)),
              remainingLengthMm: roundMm(Number(s.lengthMm)),
              displayUnit: job.displayUnit || 'ft',
              rawLengthInput: s.rawInput || formatMmInUnit(Number(s.lengthMm), job.displayUnit || 'ft', job.precision ?? 2),
              quantity: Math.max(1, Math.floor(Number(s.quantity) || 1)),
              unitCost: Math.max(0, Number(s.unitCost || 0)),
              storageLocation: s.storageLocation || 'Cutting Rack',
              status: 'Available',
              usageLogs: [],
              createdBy: userId,
            },
          ],
          session ? { session } : {}
        );
        csDoc = createdCs;
      } else if (Number(s.quantity || 0) > Number(csDoc.quantity || 0)) {
        csDoc.quantity = Math.max(Number(csDoc.quantity || 0), Math.floor(Number(s.quantity)));
        csDoc.status = 'Available';
        await csDoc.save(session ? { session } : {});
      }

      if (csDoc) {
        s.cuttingStockId = csDoc._id;
      }
    }

    if (s.cuttingStockId && s.stockCode) {
      const scaledKey = `${s.sourceType}__${s.stockCode}__${Math.round(Number(s.lengthMm || 0) * 100)}`;
      stockRefLookup.set(scaledKey, String(s.cuttingStockId));
      stockRefLookup.set(`${s.sourceType}__${s.stockCode}`, String(s.cuttingStockId));
    }
  }

  for (let i = 0; i < job.stockPlan.length; i++) {
    const bin = job.stockPlan[i];

    // 1) Remnant consumption strictly in CuttingStock
    if (bin.sourceType === 'Remnant' && (bin.cutPieceId || bin.cuttingStockId)) {
      const remId = String(bin.cuttingStockId || bin.cutPieceId);
      const remQuery = CuttingStock.findOne({ _id: remId, businessId });
      if (session) remQuery.session(session);
      const remDoc: any = await remQuery;

      if (!remDoc || remDoc.status === 'Consumed' || Number(remDoc.quantity || 0) <= 0) {
        throw new InventoryValidationError(`Reusable remnant ${bin.stockCode} is no longer available.`);
      }

      remDoc.quantity = Math.max(0, Number(remDoc.quantity || 1) - 1);
      if (remDoc.quantity === 0) {
        remDoc.remainingLengthMm = 0;
        remDoc.status = 'Consumed';
      }
      remDoc.usageLogs.push({
        jobId: job._id,
        jobNumber: job.jobNumber,
        usedQuantity: 1,
        usedLengthMm: bin.totalCutLengthMm,
        date: new Date(),
        notes: `Used in 1D Cutting Job ${job.jobNumber}`,
        usedBy: userId,
      });
      await remDoc.save(session ? { session } : {});
    } else if (bin.sourceType === 'NewStock') {
      // Optional decrement from managed CuttingStock entry if sourced from it
      const csId = bin.cuttingStockId
        ? String(bin.cuttingStockId)
        : stockRefLookup.get(`NewStock__${bin.stockCode}__${Math.round(Number(bin.stockLengthMm || 0) * 100)}`) ||
          stockRefLookup.get(`NewStock__${bin.stockCode}`);

      if (csId && mongoose.Types.ObjectId.isValid(csId)) {
        const csQ = CuttingStock.findOne({ _id: csId, businessId });
        if (session) csQ.session(session);
        const csDoc: any = await csQ;
        if (csDoc) {
          if (Number(csDoc.quantity || 0) <= 0) {
            throw new InventoryValidationError(`Insufficient cutting stock for ${csDoc.stockCode}`);
          }
          bin.cuttingStockId = csDoc._id;
          csDoc.quantity = Math.max(0, Number(csDoc.quantity) - 1);
          if (csDoc.quantity === 0) csDoc.status = 'Consumed';
          csDoc.usageLogs.push({
            jobId: job._id,
            jobNumber: job.jobNumber,
            usedQuantity: 1,
            usedLengthMm: bin.stockLengthMm,
            date: new Date(),
            notes: `Consumed full stock piece in ${job.jobNumber}`,
            usedBy: userId,
          });
          await csDoc.save(session ? { session } : {});
        }
      }

      // Deduct ERP Product & Batch stock when linked to Inventory Master
      if (bin.productId) {
        const prodQ = Product.findOne({ _id: bin.productId, businessId }).select('name unit currentStock purchasePrice');
        if (session) prodQ.session(session);
        const prodDoc: any = await prodQ.lean();

        if (!prodDoc) {
          throw new InventoryValidationError(`Linked inventory product for "${bin.stockCode}" no longer exists.`);
        }

        const deductQty = getStockDeductionQtyPerPiece(bin.stockLengthMm, prodDoc.unit);

        if (bin.batchId) {
          const updatedBatch = await atomicAdjustBatchStock({
            businessId,
            productId: bin.productId,
            batchId: bin.batchId,
            delta: -deductQty,
            unit: prodDoc.unit || 'Pcs',
            allowNegative,
            session,
          });

          await BatchLog.create(
            [
              {
                businessId,
                batchId: bin.batchId,
                productId: bin.productId,
                action: 'STOCK_OUT',
                quantityChanged: -deductQty,
                currentStock: updatedBatch.currentStock,
                documentType: 'Adjustment',
                documentId: job._id,
                documentNumber: job.jobNumber,
                userId,
                notes: `1D Cutting Job ${job.jobNumber} (${bin.stockCode})`,
              },
            ],
            session ? { session } : {}
          );
        }

        await atomicAdjustProductStock({
          businessId,
          productId: bin.productId,
          delta: -deductQty,
          allowNegative,
          session,
        });

        await InventoryAdjustment.create(
          [
            {
              businessId,
              productId: bin.productId,
              type: 'subtract',
              quantity: Math.max(0.01, deductQty),
              batchId: bin.batchId || undefined,
              batchNo: bin.batchNo || bin.stockCode,
              reason: '1D Cutting Optimizer',
              notes: `Stock Piece #${bin.stockPieceNumber} consumed in Cutting Job ${job.jobNumber}`,
              createdBy: userId,
            },
          ],
          session ? { session } : {}
        );
      }
    }

    // 2) Create dedicated CuttingStock Remnant (>= threshold) — strictly isolated from FabricWastage
    if (bin.leftoverType === 'Reusable Remnant' && bin.remainingLengthMm > 0) {
      const remCode = await generateCuttingStockCode(businessId, 'Remnant', session);
      const targetUnit: CuttingUnit = job.displayUnit || 'ft';
      const [createdRemnant] = await CuttingStock.create(
        [
          {
            businessId,
            stockCode: remCode,
            stockType: 'Remnant',
            materialName: bin.productName || job.materialName,
            materialCategory: job.materialCategory || undefined,
            productId: bin.productId || job.productId || undefined,
            batchId: bin.batchId || undefined,
            batchNo: bin.batchNo || bin.stockCode || job.jobNumber,
            lengthMm: bin.remainingLengthMm,
            remainingLengthMm: bin.remainingLengthMm,
            displayUnit: targetUnit,
            rawLengthInput: formatMmInUnit(bin.remainingLengthMm, targetUnit, job.precision ?? 2),
            quantity: 1,
            unitCost: Number(bin.unitCost || 0),
            storageLocation: 'Cutting Remnant Rack',
            sourceJobId: job._id,
            sourceJobNumber: job.jobNumber,
            status: 'Available',
            usageLogs: [],
            createdBy: userId,
          },
        ],
        session ? { session } : {}
      );
      bin.createdCutPieceId = createdRemnant._id;
      bin.createdCutPieceCode = remCode;
    }
  }

  job.status = 'Confirmed';
  job.isInventoryDeducted = true;
  job.confirmedAt = new Date();
  job.confirmedBy = userId;
}

export const createCuttingJob = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = req.user!.businessId;
    const userId = req.user!.userId;
    const {
      jobDate,
      customerId,
      customerName,
      referenceNo,
      quotationId,
      invoiceId,
      productId,
      materialName,
      materialCategory,
      displayUnit = 'ft',
      precision = 2,
      kerfMm = DEFAULT_KERF_MM,
      reusableThresholdMm = DEFAULT_REUSABLE_THRESHOLD_MM,
      prioritizeRemnants = true,
      autoIncludeRemnants = true,
      isManuallyAdjusted = false,
      stocks = [],
      requirements = [],
      stockPlan: suppliedStockPlan,
      confirmImmediately = false,
      notes,
    } = req.body;

    const unit = normalizeCuttingUnit(displayUnit);
    const parsedReqs = normalizeIncomingRequirements(requirements, unit);
    if (parsedReqs.length === 0) {
      return res.status(400).json({ success: false, message: 'At least one cut size requirement is needed.' });
    }

    let parsedStocks = normalizeIncomingStocks(stocks, unit);
    if (autoIncludeRemnants && prioritizeRemnants && productId && !isManuallyAdjusted) {
      parsedStocks = await resolveCuttingRemnantsForJob(businessId, productId, true, parsedStocks);
    }
    if (!prioritizeRemnants) {
      parsedStocks = parsedStocks.filter((s) => s.sourceType !== 'Remnant');
    }
    if (parsedStocks.length === 0 && (!suppliedStockPlan || suppliedStockPlan.length === 0)) {
      return res.status(400).json({ success: false, message: 'At least one stock piece or remnant is required.' });
    }

    let resolvedCustomerName = String(customerName || '').trim();
    if (!resolvedCustomerName && customerId && mongoose.Types.ObjectId.isValid(customerId)) {
      const cust: any = await Customer.findOne({ _id: customerId, businessId }).select('name').lean();
      if (cust?.name) resolvedCustomerName = cust.name;
    }

    let resolvedMaterialName = String(materialName || '').trim();
    let resolvedCategory = String(materialCategory || '').trim();
    if (productId && mongoose.Types.ObjectId.isValid(productId)) {
      const prod: any = await Product.findOne({ _id: productId, businessId }).select('name category').lean();
      if (prod) {
        if (!resolvedMaterialName) resolvedMaterialName = prod.name;
        if (!resolvedCategory) resolvedCategory = prod.category || '';
      }
    }
    if (!resolvedMaterialName) resolvedMaterialName = 'Rod / Track Cutting Job';

    const cleanKerf = Math.max(0, roundMm(Number(kerfMm) || 0));
    const cleanThreshold = Math.max(0, roundMm(Number(reusableThresholdMm) || 0));

    let finalStockPlan: AllocatedStockPiecePlan[] = [];
    let finalSummary: any;
    let unfulfilledCuts: any[] = [];
    let isComplete = true;

    if (isManuallyAdjusted && Array.isArray(suppliedStockPlan) && suppliedStockPlan.length > 0) {
      const expandedReqList: Array<{ lengthMm: number }> = [];
      for (const r of parsedReqs) {
        for (let i = 0; i < r.quantity; i++) expandedReqList.push({ lengthMm: r.lengthMm });
      }
      const recalc = recalculateCuttingPlan({
        stockPlan: suppliedStockPlan,
        kerfMm: cleanKerf,
        reusableThresholdMm: cleanThreshold,
        allRequiredCuts: expandedReqList,
      });
      if (!recalc.valid) {
        return res.status(400).json({ success: false, message: recalc.error });
      }
      finalStockPlan = recalc.stockPlan;
      finalSummary = recalc.summary;
      isComplete = finalSummary.totalCutsCompleted >= expandedReqList.length;
    } else {
      const opt = optimizeCuttingStock1D({
        stocks: parsedStocks,
        cuts: parsedReqs,
        kerfMm: cleanKerf,
        reusableThresholdMm: cleanThreshold,
      });
      finalStockPlan = opt.stockPlan;
      finalSummary = opt.summary;
      unfulfilledCuts = opt.unfulfilledCuts;
      isComplete = opt.isComplete;
    }

    const createdJob = await runWithTransactionFallback(async (session) => {
      const jobNumber = await generateJobNumber(businessId, session);
      const jobDoc = new CuttingJob({
        businessId,
        jobNumber,
        jobDate: jobDate ? new Date(jobDate) : new Date(),
        customerId: customerId && mongoose.Types.ObjectId.isValid(customerId) ? customerId : undefined,
        customerName: resolvedCustomerName || undefined,
        referenceNo: String(referenceNo || '').trim() || undefined,
        quotationId: quotationId && mongoose.Types.ObjectId.isValid(quotationId) ? quotationId : undefined,
        invoiceId: invoiceId && mongoose.Types.ObjectId.isValid(invoiceId) ? invoiceId : undefined,
        productId: productId && mongoose.Types.ObjectId.isValid(productId) ? productId : undefined,
        materialName: resolvedMaterialName,
        materialCategory: resolvedCategory || undefined,
        displayUnit: unit,
        precision: Math.min(4, Math.max(0, Math.floor(Number(precision) ?? 2))),
        kerfMm: cleanKerf,
        reusableThresholdMm: cleanThreshold,
        prioritizeRemnants: Boolean(prioritizeRemnants),
        isManuallyAdjusted: Boolean(isManuallyAdjusted),
        stocks: parsedStocks,
        requirements: parsedReqs,
        stockPlan: finalStockPlan,
        unfulfilledCuts,
        summary: finalSummary,
        isComplete,
        status: 'Draft',
        isInventoryDeducted: false,
        notes: String(notes || '').trim() || undefined,
        createdBy: userId,
      });

      if (confirmImmediately) {
        await deductInventoryForConfirmedJob(jobDoc, businessId, userId, session);
      }

      await jobDoc.save(session ? { session } : {});
      return jobDoc;
    });

    res.status(201).json({ success: true, data: createdJob });
  } catch (err: any) {
    const code = err instanceof InventoryValidationError ? err.statusCode : 500;
    res.status(code).json({ success: false, message: err.message });
  }
};

export const confirmCuttingJob = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = req.user!.businessId;
    const userId = req.user!.userId;
    const { id } = req.params;

    const updated = await runWithTransactionFallback(async (session) => {
      const q = CuttingJob.findOne({ _id: id, businessId });
      if (session) q.session(session);
      const job: any = await q;
      if (!job) throw new InventoryValidationError('Cutting job not found', 404);
      if (job.status === 'Cancelled') {
        throw new InventoryValidationError('Cancelled cutting jobs cannot be confirmed', 400);
      }

      await deductInventoryForConfirmedJob(job, businessId, userId, session);
      await job.save(session ? { session } : {});
      return job;
    });

    res.json({ success: true, data: updated });
  } catch (err: any) {
    const code = err instanceof InventoryValidationError ? err.statusCode : 500;
    res.status(code).json({ success: false, message: err.message });
  }
};

export const cancelCuttingJob = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = req.user!.businessId;
    const userId = req.user!.userId;
    const { id } = req.params;

    const updated = await runWithTransactionFallback(async (session) => {
      const q = CuttingJob.findOne({ _id: id, businessId });
      if (session) q.session(session);
      const job: any = await q;
      if (!job) throw new InventoryValidationError('Cutting job not found', 404);
      if (job.status === 'Cancelled') return job;

      if (job.isInventoryDeducted) {
        const createdRemIds = (job.stockPlan || [])
          .map((b: any) => b.createdCutPieceId)
          .filter(Boolean);

        if (createdRemIds.length > 0) {
          const checkQ = CuttingStock.find({ _id: { $in: createdRemIds }, businessId }).lean();
          if (session) checkQ.session(session);
          const createdRems: any[] = await checkQ;
          const used = createdRems.find((r) => r.status !== 'Available' || (r.usageLogs && r.usageLogs.length > 0));
          if (used) {
            throw new InventoryValidationError(
              `Cannot cancel job because reusable remnant ${used.stockCode} created by this job has already been used.`
            );
          }
          await CuttingStock.deleteMany(
            { _id: { $in: createdRemIds }, businessId },
            session ? { session } : {}
          );
        }

        for (const bin of job.stockPlan || []) {
          if (bin.sourceType === 'Remnant' && (bin.cuttingStockId || bin.cutPieceId)) {
            const remId = String(bin.cuttingStockId || bin.cutPieceId);
            const remQ = CuttingStock.findOne({ _id: remId, businessId });
            if (session) remQ.session(session);
            const remDoc: any = await remQ;
            if (remDoc) {
              remDoc.quantity = Math.max(1, Number(remDoc.quantity || 0) + 1);
              remDoc.remainingLengthMm = remDoc.lengthMm;
              remDoc.status = 'Available';
              remDoc.usageLogs = (remDoc.usageLogs || []).filter(
                (l: any) => String(l.jobNumber || '') !== job.jobNumber
              );
              await remDoc.save(session ? { session } : {});
            }
          } else if (bin.sourceType === 'NewStock') {
            if (bin.cuttingStockId) {
              const csQ = CuttingStock.findOne({ _id: bin.cuttingStockId, businessId });
              if (session) csQ.session(session);
              const csDoc: any = await csQ;
              if (csDoc) {
                csDoc.quantity = Number(csDoc.quantity || 0) + 1;
                csDoc.status = 'Available';
                csDoc.usageLogs = (csDoc.usageLogs || []).filter(
                  (l: any) => String(l.jobNumber || '') !== job.jobNumber
                );
                await csDoc.save(session ? { session } : {});
              }
            }
            if (bin.productId) {
              const prodQ = Product.findOne({ _id: bin.productId, businessId }).select('unit').lean();
              if (session) prodQ.session(session);
              const prodDoc: any = await prodQ;
              if (prodDoc) {
                const restoreQty = getStockDeductionQtyPerPiece(bin.stockLengthMm, prodDoc.unit);
                if (bin.batchId) {
                  const updatedBatch = await atomicAdjustBatchStock({
                    businessId,
                    productId: bin.productId,
                    batchId: bin.batchId,
                    delta: restoreQty,
                    unit: prodDoc.unit || 'Pcs',
                    allowNegative: true,
                    session,
                  });
                  await BatchLog.create(
                    [
                      {
                        businessId,
                        batchId: bin.batchId,
                        productId: bin.productId,
                        action: 'STOCK_IN',
                        quantityChanged: restoreQty,
                        currentStock: updatedBatch.currentStock,
                        documentType: 'Adjustment',
                        documentId: job._id,
                        documentNumber: job.jobNumber,
                        userId,
                        notes: `Reversal of cancelled 1D Cutting Job ${job.jobNumber}`,
                      },
                    ],
                    session ? { session } : {}
                  );
                }
                await atomicAdjustProductStock({
                  businessId,
                  productId: bin.productId,
                  delta: restoreQty,
                  allowNegative: true,
                  session,
                });
              }
            }
          }
        }
      }

      job.status = 'Cancelled';
      job.isInventoryDeducted = false;
      job.cancelledAt = new Date();
      job.cancelledBy = userId;
      await job.save(session ? { session } : {});
      return job;
    });

    res.json({ success: true, data: updated });
  } catch (err: any) {
    const code = err instanceof InventoryValidationError ? err.statusCode : 500;
    res.status(code).json({ success: false, message: err.message });
  }
};

export const getCuttingJobById = async (req: AuthRequest, res: Response) => {
  try {
    const job = await CuttingJob.findOne({ _id: req.params.id, businessId: req.user!.businessId })
      .populate('customerId', 'name phone customerCode billingAddress city state')
      .populate('productId', 'name sku unit category sizeDimension')
      .lean();
    if (!job) {
      return res.status(404).json({ success: false, message: 'Cutting job not found' });
    }
    res.json({ success: true, data: job });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const listCuttingJobsAndReport = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = req.user!.businessId;
    const { startDate, endDate, status, productId, customerId, search } = req.query as Record<string, string>;

    const filter: any = { businessId };
    if (status && status !== 'all') filter.status = status;
    if (productId && mongoose.Types.ObjectId.isValid(productId)) filter.productId = productId;
    if (customerId && mongoose.Types.ObjectId.isValid(customerId)) filter.customerId = customerId;
    if (startDate || endDate) {
      filter.jobDate = {};
      if (startDate) filter.jobDate.$gte = new Date(startDate);
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        filter.jobDate.$lte = end;
      }
    }
    if (search && search.trim()) {
      const rx = new RegExp(search.trim(), 'i');
      filter.$or = [
        { jobNumber: rx },
        { customerName: rx },
        { materialName: rx },
        { referenceNo: rx },
      ];
    }

    const jobs = await CuttingJob.find(filter)
      .sort({ jobDate: -1, createdAt: -1 })
      .lean();

    const activeJobs = (jobs as any[]).filter((j) => j.status !== 'Cancelled');
    const stockWiseMap = new Map<string, any>();

    let totalStockConsumedMm = 0;
    let totalRequiredCutLengthMm = 0;
    let totalAssignedCutLengthMm = 0;
    let totalKerfLossMm = 0;
    let totalReusableRemnantMm = 0;
    let totalScrapMm = 0;
    let totalWastageMm = 0;
    let totalStockPiecesUsed = 0;
    let totalRemnantsReused = 0;
    let totalNewStockPieces = 0;
    let confirmedCount = 0;

    for (const j of activeJobs) {
      if (j.status === 'Confirmed') confirmedCount++;
      const s = j.summary || {};
      totalStockConsumedMm += Number(s.totalStockConsumedMm || 0);
      totalRequiredCutLengthMm += Number(s.totalRequiredCutLengthMm || 0);
      totalAssignedCutLengthMm += Number(s.totalAssignedCutLengthMm || 0);
      totalKerfLossMm += Number(s.totalKerfLossMm || 0);
      totalReusableRemnantMm += Number(s.totalReusableRemnantMm || 0);
      totalScrapMm += Number(s.totalScrapMm || 0);
      totalWastageMm += Number(s.totalWastageMm || 0);
      totalStockPiecesUsed += Number(s.totalStockPiecesUsed || 0);
      totalRemnantsReused += Number(s.totalRemnantsReused || 0);
      totalNewStockPieces += Number(s.totalNewStockPieces || 0);

      for (const bin of j.stockPlan || []) {
        const key = `${bin.productName || j.materialName}__${bin.stockLengthMm}__${bin.sourceType}`;
        const existing = stockWiseMap.get(key) || {
          materialName: bin.productName || j.materialName,
          sourceType: bin.sourceType,
          stockLengthMm: Number(bin.stockLengthMm || 0),
          piecesUsed: 0,
          cutsCompleted: 0,
          stockConsumedMm: 0,
          cutLengthMm: 0,
          kerfLossMm: 0,
          reusableRemnantMm: 0,
          scrapMm: 0,
        };
        existing.piecesUsed += 1;
        existing.cutsCompleted += Number(bin.cutsCount || 0);
        existing.stockConsumedMm = roundMm(existing.stockConsumedMm + Number(bin.stockLengthMm || 0));
        existing.cutLengthMm = roundMm(existing.cutLengthMm + Number(bin.totalCutLengthMm || 0));
        existing.kerfLossMm = roundMm(existing.kerfLossMm + Number(bin.kerfLossMm || 0));
        if (bin.leftoverType === 'Reusable Remnant') {
          existing.reusableRemnantMm = roundMm(existing.reusableRemnantMm + Number(bin.remainingLengthMm || 0));
        } else if (bin.leftoverType === 'Scrap') {
          existing.scrapMm = roundMm(existing.scrapMm + Number(bin.remainingLengthMm || 0));
        }
        stockWiseMap.set(key, existing);
      }
    }

    const stockWiseBreakdown = Array.from(stockWiseMap.values()).map((row) => {
      const wasteMm = roundMm(row.kerfLossMm + row.scrapMm);
      const utilizationPct =
        row.stockConsumedMm > 0 ? Math.round((row.cutLengthMm / row.stockConsumedMm) * 10000) / 100 : 0;
      const wastagePct =
        row.stockConsumedMm > 0 ? Math.round((wasteMm / row.stockConsumedMm) * 10000) / 100 : 0;
      return { ...row, totalWastageMm: wasteMm, utilizationPct, wastagePct };
    });

    const orderWiseBreakdown = activeJobs.map((j) => {
      const s = j.summary || {};
      return {
        _id: j._id,
        jobNumber: j.jobNumber,
        jobDate: j.jobDate,
        customerName: j.customerName || 'Walk-in / Internal',
        materialName: j.materialName,
        status: j.status,
        displayUnit: j.displayUnit || 'ft',
        piecesUsed: Number(s.totalStockPiecesUsed || 0),
        remnantsReused: Number(s.totalRemnantsReused || 0),
        stockConsumedMm: Number(s.totalStockConsumedMm || 0),
        cutLengthMm: Number(s.totalAssignedCutLengthMm || 0),
        kerfLossMm: Number(s.totalKerfLossMm || 0),
        reusableRemnantMm: Number(s.totalReusableRemnantMm || 0),
        scrapMm: Number(s.totalScrapMm || 0),
        totalWastageMm: Number(s.totalWastageMm || 0),
        utilizationPct: Number(s.utilizationPct || 0),
        effectiveUtilizationPct: Number(s.effectiveUtilizationPct || 0),
        wastagePct: Number(s.wastagePct || 0),
      };
    });

    const materialUtilizationPct =
      totalStockConsumedMm > 0 ? Math.round((totalAssignedCutLengthMm / totalStockConsumedMm) * 10000) / 100 : 0;
    const effectiveUtilizationPct =
      totalStockConsumedMm > 0
        ? Math.round(((totalAssignedCutLengthMm + totalReusableRemnantMm) / totalStockConsumedMm) * 10000) / 100
        : 0;
    const wastagePct =
      totalStockConsumedMm > 0 ? Math.round((totalWastageMm / totalStockConsumedMm) * 10000) / 100 : 0;

    res.json({
      success: true,
      data: {
        jobs,
        report: {
          summary: {
            totalJobs: activeJobs.length,
            confirmedJobs: confirmedCount,
            totalStockPiecesUsed,
            totalNewStockPieces,
            totalRemnantsReused,
            totalStockConsumedMm: roundMm(totalStockConsumedMm),
            totalRequiredCutLengthMm: roundMm(totalRequiredCutLengthMm),
            totalAssignedCutLengthMm: roundMm(totalAssignedCutLengthMm),
            totalKerfLossMm: roundMm(totalKerfLossMm),
            totalReusableRemnantMm: roundMm(totalReusableRemnantMm),
            totalScrapMm: roundMm(totalScrapMm),
            totalWastageMm: roundMm(totalWastageMm),
            materialUtilizationPct,
            effectiveUtilizationPct,
            wastagePct,
          },
          stockWiseBreakdown,
          orderWiseBreakdown,
        },
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
};
