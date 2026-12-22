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
import CuttingWaste from '../models/CuttingWaste.model';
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
  ChannelPlanBarPiece,
  CutRequirementInput,
  StockSourceInput,
  optimizeCuttingStock1D,
  recalculateChannelPlan,
  solveChannelCuttingPlans,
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

async function generateReusablePieceAndBatchCodes(
  businessId: any,
  productId: any,
  parentBatchNo: string,
  session: mongoose.ClientSession | null = null
): Promise<{ pieceId: string; batchNo: string }> {
  const now = new Date();
  const yyyymmdd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const piecePrefix = `PC-${yyyymmdd}-`;

  const q = Batch.find({
    businessId,
    cuttingPieceId: { $regex: `^${piecePrefix}` },
  })
    .select('cuttingPieceId')
    .sort({ cuttingPieceId: -1 })
    .limit(50);
  if (session) q.session(session);
  const existing = await q.lean();

  let seq = 1;
  for (const b of existing as any[]) {
    const tail = parseInt(String(b.cuttingPieceId || '').slice(piecePrefix.length), 10);
    if (!isNaN(tail) && tail >= seq) seq = tail + 1;
  }

  const cleanParent = String(parentBatchNo || 'CH')
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 12) || 'CH';

  // Ensure Batch uniqueness on (businessId, productId, batchNo, shadeNo)
  let candidateSeq = seq;
  while (candidateSeq < seq + 200) {
    const seqPad = String(candidateSeq).padStart(3, '0');
    const pieceId = `${piecePrefix}${seqPad}`;
    const batchNo = `RB-${cleanParent}-${seqPad}`;
    const dupQ = Batch.findOne({ businessId, productId, batchNo, shadeNo: '' }).select('_id').lean();
    if (session) dupQ.session(session);
    const dup = await dupQ;
    if (!dup) return { pieceId, batchNo };
    candidateSeq++;
  }
  const fallback = `${Date.now().toString().slice(-4)}`;
  return { pieceId: `${piecePrefix}${fallback}`, batchNo: `RB-${cleanParent}-${fallback}` };
}

function getStockQuantityInProductUnit(stockLengthMm: number, productUnit?: string): number {
  if (!isLengthUnit(productUnit)) {
    return 1;
  }
  const norm = normalizeCuttingUnit(productUnit);
  const qty = convertFromMm(stockLengthMm, norm, 4);
  return Math.max(0.0001, qty);
}

function inferProductLengthMm(product: any): number {
  const candidates = [product?.sizeDimension, product?.rollLength];
  for (const c of candidates) {
    if (!c) continue;
    const parsed = parseMeasurementToMm(String(c), isLengthUnit(product?.unit) ? normalizeCuttingUnit(product.unit) : 'ft');
    if (parsed.valid && parsed.mm > 0) return parsed.mm;
  }
  return 0;
}

function normalizeIncomingStocks(
  rawStocks: any[],
  defaultUnit: CuttingUnit
): Array<StockSourceInput & { cuttingStockId?: string; pieceId?: string }> {
  const list: Array<StockSourceInput & { cuttingStockId?: string; pieceId?: string }> = [];
  for (const row of Array.isArray(rawStocks) ? rawStocks : []) {
    const qty = Math.max(0, Math.floor(Number(row?.quantity ?? row?.useQty ?? row?.availableQuantity) || 0));
    if (qty <= 0) continue;

    let lengthMm = Number(row?.lengthMm ?? row?.lengthMM ?? 0);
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
      sourceType: row?.sourceType === 'Remnant' || row?.isReusable ? 'Remnant' : 'NewStock',
      productId: row?.productId ? String(row.productId) : undefined,
      productName: String(row?.productName || row?.label || 'Channel Material').trim(),
      batchId: row?.batchId ? String(row.batchId) : undefined,
      batchNo: row?.batchNo ? String(row.batchNo).trim() : undefined,
      cutPieceId: row?.cutPieceId ? String(row.cutPieceId) : undefined,
      cuttingStockId: row?.cuttingStockId ? String(row.cuttingStockId) : undefined,
      pieceId: row?.pieceId ? String(row.pieceId) : undefined,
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
    const qty = Math.max(0, Math.floor(Number(row?.quantity ?? row?.qty) || 0));
    if (qty <= 0) continue;

    let lengthMm = Number(row?.lengthMm ?? row?.lengthMM ?? 0);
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
      rawInput:
        String(row?.rawInput || '').trim() ||
        `${row?.length || ''} ${row?.unit || defaultUnit}`.trim(),
    });
  }
  return list;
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
    const {
      defaultUnit,
      defaultPrecision,
      defaultKerfMm,
      reusableThresholdMm,
      quickStockPresets,
      categoryDefaults,
    } = req.body;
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

// ─── Dedicated Cutting Stock CRUD ────────────────────────────────────────────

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

    const availableFull = (items as any[]).filter(
      (x) => x.stockType === 'FullStock' && x.status !== 'Consumed' && x.quantity > 0
    );
    const availableRem = (items as any[]).filter(
      (x) => x.stockType === 'Remnant' && x.status !== 'Consumed' && x.quantity > 0
    );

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
      return res
        .status(400)
        .json({ success: false, message: 'Enter a valid positive length (e.g. 12 ft, 4 ft 6 in, 1500 mm).' });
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

// ─── ERP Resources for Channel Cutting Optimizer ─────────────────────────────

export const getOptimizerResources = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = req.user!.businessId;
    const [products, batches, cuttingStocks, customers, biz, wasteRegister, cuttingBatchLogs] = await Promise.all([
      Product.find({ businessId, isActive: { $ne: false } })
        .select('name sku hsnCode barcode category unit purchasePrice sellingPrice currentStock sizeDimension rollLength materialType location')
        .sort({ name: 1 })
        .lean(),
      Batch.find({ businessId, isActive: { $ne: false }, currentStock: { $gt: 0 } })
        .select(
          'productId batchNo currentStock purchaseRate salePrice mrp rack location box shadeNo designNo shadeCode actualLength lengthMm isReusableCuttingPiece cuttingPieceId parentBatchNo sourceCuttingJobNo'
        )
        .sort({ isReusableCuttingPiece: -1, createdAt: -1 })
        .lean(),
      CuttingStock.find({
        businessId,
        status: { $in: ['Available', 'Partial'] },
        quantity: { $gt: 0 },
        remainingLengthMm: { $gt: 0 },
      })
        .sort({ stockType: -1, createdAt: -1 })
        .lean(),
      Customer.find({ businessId }).select('name phone customerCode').sort({ name: 1 }).lean(),
      Business.findById(businessId).select('cuttingOptimizerSettings').lean(),
      CuttingWaste.find({ businessId }).sort({ date: -1, createdAt: -1 }).limit(150).lean(),
      BatchLog.find({ businessId, documentNumber: { $regex: '^CUT-' } })
        .populate('productId', 'name sku')
        .populate('batchId', 'batchNo')
        .sort({ createdAt: -1 })
        .limit(150)
        .lean(),
    ]);

    const productMap = new Map<string, any>();
    for (const p of products as any[]) productMap.set(String(p._id), p);

    // Enrich each live ERP Batch with inferred lengthMm when not explicitly stored
    const enrichedBatches = (batches as any[]).map((b) => {
      const prod = productMap.get(String(b.productId));
      let lenMm = Number(b.lengthMm || 0);
      if (!(lenMm > 0) && Number(b.actualLength || 0) > 0) {
        const u = prod?.unit && isLengthUnit(prod.unit) ? normalizeCuttingUnit(prod.unit) : 'ft';
        lenMm = convertToMm(Number(b.actualLength), u);
      }
      if (!(lenMm > 0) && prod) {
        lenMm = inferProductLengthMm(prod);
      }
      // Compute piece availability cleanly
      const availPcs =
        prod && isLengthUnit(prod.unit)
          ? lenMm > 0
            ? Math.max(1, Math.floor(convertToMm(Number(b.currentStock || 0), prod.unit) / lenMm))
            : Math.max(0, Math.floor(Number(b.currentStock || 0)))
          : Math.max(0, Math.floor(Number(b.currentStock || 0)));

      return {
        ...b,
        lengthMm: roundMm(lenMm),
        availablePieces: availPcs,
      };
    });

    const remnants = (cuttingStocks as any[]).filter((x) => x.stockType === 'Remnant');
    const savedStocks = (cuttingStocks as any[]).filter((x) => x.stockType === 'FullStock');

    const s = (biz as any)?.cuttingOptimizerSettings || {};
    res.json({
      success: true,
      data: {
        products,
        batches: enrichedBatches,
        remnants,
        savedStocks,
        cuttingStocks,
        customers,
        wasteRegister,
        auditLogs: cuttingBatchLogs,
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

// ─── Exact Multi-Plan Branch-and-Bound Preview & Recalculation ───────────────

export const previewCuttingPlan = async (req: AuthRequest, res: Response) => {
  try {
    const {
      displayUnit = 'ft',
      kerfMm = DEFAULT_KERF_MM,
      reusableThresholdMm = DEFAULT_REUSABLE_THRESHOLD_MM,
      prioritizeRemnants = true,
      multiPlan = true,
      stocks = [],
      requirements = [],
    } = req.body;

    const unit = normalizeCuttingUnit(displayUnit);
    const parsedReqs = normalizeIncomingRequirements(requirements, unit);
    if (parsedReqs.length === 0) {
      return res.status(400).json({ success: false, message: 'Add at least one valid cut size and quantity.' });
    }

    let parsedStocks = normalizeIncomingStocks(stocks, unit);
    if (!prioritizeRemnants) {
      parsedStocks = parsedStocks.filter((s) => s.sourceType !== 'Remnant');
    }
    if (parsedStocks.length === 0) {
      return res
        .status(400)
        .json({ success: false, message: 'Select at least one stock batch or enter stock length.' });
    }

    if (multiPlan) {
      const multi = solveChannelCuttingPlans({
        stocks: parsedStocks,
        cuts: parsedReqs,
        kerfMm: Math.max(0, Number(kerfMm) || 0),
        reusableThresholdMm: Math.max(0, Number(reusableThresholdMm) || 0),
      });

      if (multi.error || multi.plans.length === 0) {
        return res.status(400).json({
          success: false,
          message: multi.error || 'No feasible cutting plan found.',
          data: multi,
        });
      }

      return res.json({
        success: true,
        data: {
          ...multi,
          stockPlan: multi.plans[0].stockPlan,
          summary: multi.plans[0].summary,
          unfulfilledCuts: [],
        },
      });
    }

    const legacy = optimizeCuttingStock1D({
      stocks: parsedStocks,
      cuts: parsedReqs,
      kerfMm: Math.max(0, Number(kerfMm) || 0),
      reusableThresholdMm: Math.max(0, Number(reusableThresholdMm) || 0),
    });

    res.json({ success: true, data: legacy });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const recalculateManualPlan = async (req: AuthRequest, res: Response) => {
  try {
    const {
      stockPlan = [],
      kerfMm = DEFAULT_KERF_MM,
      reusableThresholdMm = DEFAULT_REUSABLE_THRESHOLD_MM,
      requirements = [],
      totalSelectedStockMm,
      totalSelectedPieces,
      displayUnit = 'ft',
    } = req.body;

    const unit = normalizeCuttingUnit(displayUnit);
    const parsedReqs = normalizeIncomingRequirements(requirements, unit);
    const expandedReqList: Array<{ lengthMm: number }> = [];
    for (const r of parsedReqs) {
      for (let i = 0; i < r.quantity; i++) expandedReqList.push({ lengthMm: r.lengthMm });
    }

    const fallbackTotalMm = (stockPlan as any[]).reduce((s, b) => s + Number(b.stockLengthMm || 0), 0);

    const recalc = recalculateChannelPlan({
      stockPlan: stockPlan as ChannelPlanBarPiece[],
      kerfMm: Math.max(0, Number(kerfMm) || 0),
      reusableThresholdMm: Math.max(0, Number(reusableThresholdMm) || 0),
      totalSelectedStockMm: Number(totalSelectedStockMm || fallbackTotalMm),
      totalSelectedPieces: Number(totalSelectedPieces || stockPlan.length),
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

// ─── Transactional Inventory Integration & Confirmation (Section 10 & 11) ────

async function deductInventoryForConfirmedJob(
  job: any,
  businessId: any,
  userId: any,
  session: mongoose.ClientSession | null
) {
  if (job.isInventoryDeducted) {
    throw new InventoryValidationError('Inventory has already been deducted for this cutting job', 409);
  }

  // Manual Calculation Mode MUST NOT touch ERP Inventory!
  if (job.isManualMode || !job.productId) {
    job.status = 'Confirmed';
    job.isInventoryDeducted = false;
    job.confirmedAt = new Date();
    job.confirmedBy = userId;
    return;
  }

  const allowNegative = await isNegativeStockAllowed(businessId, session);

  const prodQ = Product.findOne({ _id: job.productId, businessId }).select(
    'name unit currentStock purchasePrice sellingPrice mrp'
  );
  if (session) prodQ.session(session);
  const mainProduct: any = await prodQ.lean();
  if (!mainProduct) {
    throw new InventoryValidationError('Linked ERP product no longer exists.');
  }

  const prodIsLengthBased = isLengthUnit(mainProduct.unit);
  const normProdUnit = prodIsLengthBased ? normalizeCuttingUnit(mainProduct.unit) : 'ft';

  // Map managed CuttingStock references if any came from saved stock pool
  const stockRefLookup = new Map<string, string>();
  for (const s of job.stocks || []) {
    if (s.cuttingStockId && s.stockCode) {
      const scaledKey = `${s.sourceType}__${s.stockCode}__${Math.round(Number(s.lengthMm || 0) * 100)}`;
      stockRefLookup.set(scaledKey, String(s.cuttingStockId));
      stockRefLookup.set(`${s.sourceType}__${s.stockCode}`, String(s.cuttingStockId));
    }
  }

  for (let i = 0; i < job.stockPlan.length; i++) {
    const bin = job.stockPlan[i];
    const targetProductId = bin.productId || job.productId;
    const deductQty = getStockQuantityInProductUnit(bin.stockLengthMm, mainProduct.unit);

    // 1) Deduct original stock channel from selected ERP Batch & Product
    let sourceBatchDoc: any = null;
    if (bin.batchId && mongoose.Types.ObjectId.isValid(String(bin.batchId))) {
      const updatedBatch = await atomicAdjustBatchStock({
        businessId,
        productId: targetProductId,
        batchId: bin.batchId,
        delta: -deductQty,
        unit: mainProduct.unit || 'Pcs',
        allowNegative,
        session,
      });
      sourceBatchDoc = updatedBatch;

      await BatchLog.create(
        [
          {
            businessId,
            batchId: bin.batchId,
            productId: targetProductId,
            action: 'STOCK_OUT',
            quantityChanged: -deductQty,
            currentStock: updatedBatch.currentStock,
            documentType: 'Adjustment',
            documentId: job._id,
            documentNumber: job.jobNumber,
            userId,
            notes: `Channel Cutting ${job.jobNumber} • Consumed 1 × ${formatMmInUnit(
              bin.stockLengthMm,
              job.displayUnit || 'ft',
              2
            )} from ${bin.batchNo || bin.stockCode}`,
          },
        ],
        session ? { session } : {}
      );
    }

    await atomicAdjustProductStock({
      businessId,
      productId: targetProductId,
      delta: -deductQty,
      allowNegative,
      session,
    });

    await InventoryAdjustment.create(
      [
        {
          businessId,
          productId: targetProductId,
          type: 'subtract',
          quantity: Math.max(0.01, deductQty),
          batchId: bin.batchId || undefined,
          batchNo: bin.batchNo || bin.stockCode,
          reason: 'Channel Cutting Optimizer',
          notes: `Job ${job.jobNumber} • Piece #${bin.pieceIndex} (${formatMmInUnit(
            bin.stockLengthMm,
            job.displayUnit || 'ft',
            2
          )})`,
          createdBy: userId,
        },
      ],
      session ? { session } : {}
    );

    // Sync any linked CuttingStock entry
    const csId = bin.cuttingStockId
      ? String(bin.cuttingStockId)
      : stockRefLookup.get(
          `${bin.sourceType}__${bin.stockCode}__${Math.round(Number(bin.stockLengthMm || 0) * 100)}`
        ) || stockRefLookup.get(`${bin.sourceType}__${bin.stockCode}`);

    if (csId && mongoose.Types.ObjectId.isValid(csId)) {
      const csQ = CuttingStock.findOne({ _id: csId, businessId });
      if (session) csQ.session(session);
      const csDoc: any = await csQ;
      if (csDoc) {
        csDoc.quantity = Math.max(0, Number(csDoc.quantity || 1) - 1);
        if (csDoc.quantity === 0) {
          csDoc.remainingLengthMm = 0;
          csDoc.status = 'Consumed';
        }
        csDoc.usageLogs.push({
          jobId: job._id,
          jobNumber: job.jobNumber,
          usedQuantity: 1,
          usedLengthMm: bin.totalCutLengthMm,
          date: new Date(),
          notes: `Consumed in ${job.jobNumber}`,
          usedBy: userId,
        });
        await csDoc.save(session ? { session } : {});
      }
    }

    // 2) Leftover classification handling (strictly Section 10 & 11)
    if (Number(bin.remainingLengthMm || 0) > 0.05) {
      const isApprovedReusable =
        bin.manualOverrideStatus === 'reusable' ||
        (!bin.manualOverrideStatus && bin.leftoverType === 'Reusable Remnant');

      if (isApprovedReusable) {
        // ONLY create new Piece ID & ERP Batch for Approved Reusable Leftovers
        const { pieceId, batchNo: newBatchNo } = await generateReusablePieceAndBatchCodes(
          businessId,
          targetProductId,
          bin.batchNo || bin.stockCode || 'CH',
          session
        );

        const returnQty = prodIsLengthBased
          ? convertFromMm(bin.remainingLengthMm, normProdUnit, 4)
          : 1;
        const actualLenInUnit = convertFromMm(bin.remainingLengthMm, normProdUnit, 4);

        const [createdBatch] = await Batch.create(
          [
            {
              businessId,
              productId: targetProductId,
              batchNo: newBatchNo,
              mrp: Number(sourceBatchDoc?.mrp ?? mainProduct.mrp ?? mainProduct.sellingPrice ?? 0),
              salePrice: Number(sourceBatchDoc?.salePrice ?? mainProduct.sellingPrice ?? 0),
              purchaseRate: Number(sourceBatchDoc?.purchaseRate ?? mainProduct.purchasePrice ?? 0),
              box: 'Cutting Reusable',
              rack: 'Reusable Channel Rack',
              shadeNo: '',
              parentBatchId: bin.batchId || undefined,
              parentBatchNo: bin.batchNo || bin.stockCode,
              originalQty: returnQty,
              actualLength: actualLenInUnit,
              lengthMm: roundMm(bin.remainingLengthMm),
              isReusableCuttingPiece: true,
              cuttingPieceId: pieceId,
              sourceCuttingJobNo: job.jobNumber,
              currentStock: returnQty,
              isActive: true,
            },
          ],
          session ? { session } : {}
        );

        await BatchLog.create(
          [
            {
              businessId,
              batchId: createdBatch._id,
              productId: targetProductId,
              action: 'CREATED',
              quantityChanged: returnQty,
              currentStock: returnQty,
              documentType: 'Adjustment',
              documentId: job._id,
              documentNumber: job.jobNumber,
              userId,
              notes: `Reusable Cutting Piece ${pieceId} (${formatMmInUnit(
                bin.remainingLengthMm,
                job.displayUnit || 'ft',
                2
              )}) returned from ${bin.batchNo || bin.stockCode}`,
            },
          ],
          session ? { session } : {}
        );

        await atomicAdjustProductStock({
          businessId,
          productId: targetProductId,
          delta: returnQty,
          allowNegative: true,
          session,
        });

        const [createdRemnant] = await CuttingStock.create(
          [
            {
              businessId,
              stockCode: pieceId,
              stockType: 'Remnant',
              materialName: bin.productName || job.materialName,
              materialCategory: job.materialCategory || undefined,
              productId: targetProductId,
              batchId: createdBatch._id,
              batchNo: newBatchNo,
              lengthMm: roundMm(bin.remainingLengthMm),
              remainingLengthMm: roundMm(bin.remainingLengthMm),
              displayUnit: job.displayUnit || 'ft',
              rawLengthInput: formatMmInUnit(bin.remainingLengthMm, job.displayUnit || 'ft', job.precision ?? 2),
              quantity: 1,
              unitCost: Number(bin.unitCost || sourceBatchDoc?.purchaseRate || 0),
              storageLocation: 'Reusable Channel Rack',
              sourceJobId: job._id,
              sourceJobNumber: job.jobNumber,
              status: 'Available',
              usageLogs: [],
              createdBy: userId,
            },
          ],
          session ? { session } : {}
        );

        bin.createdBatchId = createdBatch._id;
        bin.createdBatchNo = newBatchNo;
        bin.createdCutPieceId = createdRemnant._id;
        bin.createdCutPieceCode = pieceId;
        bin.leftoverType = 'Reusable Remnant';
      } else {
        // Non-Usable Waste -> NEVER create Batch, NEVER add to stock, log in CuttingWaste Register
        bin.leftoverType = 'Scrap';
        const reason =
          bin.manualOverrideStatus === 'non-usable'
            ? 'Manual Override'
            : `Auto (<= ${formatMmInUnit(job.reusableThresholdMm, job.displayUnit || 'ft', 2)})`;

        await CuttingWaste.create(
          [
            {
              businessId,
              date: job.jobDate || new Date(),
              cuttingJobId: job._id,
              jobNumber: job.jobNumber,
              productId: targetProductId,
              productName: mainProduct.name,
              sourceBatchId: bin.batchId || undefined,
              sourceBatchNo: bin.batchNo || bin.stockCode,
              lengthMm: roundMm(bin.remainingLengthMm),
              displayUnit: job.displayUnit || 'ft',
              reason,
              isManualMode: false,
              createdBy: userId,
            },
          ],
          session ? { session } : {}
        );
      }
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
      isManualMode = false,
      inputUnit = 'ft',
      displayUnit = 'ft',
      precision = 2,
      kerfMm = DEFAULT_KERF_MM,
      reusableThresholdMm = DEFAULT_REUSABLE_THRESHOLD_MM,
      prioritizeRemnants = true,
      isManuallyAdjusted = false,
      stocks = [],
      requirements = [],
      stockPlan: suppliedStockPlan,
      confirmImmediately = false,
      notes,
    } = req.body;

    const unit = normalizeCuttingUnit(displayUnit);
    const inUnit = normalizeCuttingUnit(inputUnit || displayUnit);
    const parsedReqs = normalizeIncomingRequirements(requirements, inUnit);
    if (parsedReqs.length === 0) {
      return res.status(400).json({ success: false, message: 'At least one cut size requirement is needed.' });
    }

    const parsedStocks = normalizeIncomingStocks(stocks, unit);
    if (parsedStocks.length === 0 && (!suppliedStockPlan || suppliedStockPlan.length === 0)) {
      return res.status(400).json({ success: false, message: 'At least one stock channel is required.' });
    }

    const manualFlag = Boolean(isManualMode) || !productId || !mongoose.Types.ObjectId.isValid(productId);

    let resolvedCustomerName = String(customerName || '').trim();
    if (!resolvedCustomerName && customerId && mongoose.Types.ObjectId.isValid(customerId)) {
      const cust: any = await Customer.findOne({ _id: customerId, businessId }).select('name').lean();
      if (cust?.name) resolvedCustomerName = cust.name;
    }

    let resolvedMaterialName = String(materialName || '').trim();
    let resolvedCategory = String(materialCategory || '').trim();
    if (!manualFlag && productId && mongoose.Types.ObjectId.isValid(productId)) {
      const prod: any = await Product.findOne({ _id: productId, businessId }).select('name category').lean();
      if (prod) {
        if (!resolvedMaterialName) resolvedMaterialName = prod.name;
        if (!resolvedCategory) resolvedCategory = prod.category || '';
      }
    }
    if (!resolvedMaterialName) {
      resolvedMaterialName = manualFlag ? 'Manual Mode Cutting' : 'Channel Cutting Job';
    }

    const cleanKerf = Math.max(0, roundMm(Number(kerfMm) || 0));
    const cleanThreshold = Math.max(0, roundMm(Number(reusableThresholdMm) || 0));

    let finalStockPlan: ChannelPlanBarPiece[] = [];
    let finalSummary: any;

    if (Array.isArray(suppliedStockPlan) && suppliedStockPlan.length > 0) {
      const expandedReqList: Array<{ lengthMm: number }> = [];
      for (const r of parsedReqs) {
        for (let i = 0; i < r.quantity; i++) expandedReqList.push({ lengthMm: r.lengthMm });
      }
      const totalSelMm = parsedStocks.reduce((s, st) => s + st.lengthMm * st.quantity, 0);
      const totalSelPcs = parsedStocks.reduce((s, st) => s + st.quantity, 0);

      const recalc = recalculateChannelPlan({
        stockPlan: suppliedStockPlan,
        kerfMm: cleanKerf,
        reusableThresholdMm: cleanThreshold,
        totalSelectedStockMm: totalSelMm || undefined as any,
        totalSelectedPieces: totalSelPcs || suppliedStockPlan.length,
        allRequiredCuts: expandedReqList,
      });
      if (!recalc.valid) {
        return res.status(400).json({ success: false, message: recalc.error });
      }
      finalStockPlan = recalc.stockPlan;
      finalSummary = recalc.summary;
    } else {
      const opt = solveChannelCuttingPlans({
        stocks: parsedStocks,
        cuts: parsedReqs,
        kerfMm: cleanKerf,
        reusableThresholdMm: cleanThreshold,
      });
      if (opt.error || opt.plans.length === 0) {
        return res.status(400).json({ success: false, message: opt.error || 'Optimization failed.' });
      }
      finalStockPlan = opt.plans[0].stockPlan;
      finalSummary = opt.plans[0].summary;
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
        isManualMode: manualFlag,
        quotationId: quotationId && mongoose.Types.ObjectId.isValid(quotationId) ? quotationId : undefined,
        invoiceId: invoiceId && mongoose.Types.ObjectId.isValid(invoiceId) ? invoiceId : undefined,
        productId: !manualFlag ? productId : undefined,
        materialName: resolvedMaterialName,
        materialCategory: resolvedCategory || undefined,
        inputUnit: inUnit,
        displayUnit: unit,
        precision: Math.min(4, Math.max(0, Math.floor(Number(precision) ?? 2))),
        kerfMm: cleanKerf,
        reusableThresholdMm: cleanThreshold,
        prioritizeRemnants: Boolean(prioritizeRemnants),
        isManuallyAdjusted: Boolean(isManuallyAdjusted),
        stocks: parsedStocks,
        requirements: parsedReqs,
        stockPlan: finalStockPlan,
        unfulfilledCuts: [],
        summary: finalSummary,
        isComplete: true,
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

      if (job.isInventoryDeducted && !job.isManualMode && job.productId) {
        const prodQ = Product.findOne({ _id: job.productId, businessId }).select('unit').lean();
        if (session) prodQ.session(session);
        const prodDoc: any = await prodQ;

        // 1. Check no created reusable batch has been consumed downstream
        const createdBatchIds = (job.stockPlan || []).map((b: any) => b.createdBatchId).filter(Boolean);
        if (createdBatchIds.length > 0) {
          const checkBQ = Batch.find({ _id: { $in: createdBatchIds }, businessId }).lean();
          if (session) checkBQ.session(session);
          const createdBatches: any[] = await checkBQ;
          for (const cb of createdBatches) {
            if (Number(cb.currentStock || 0) + 0.0001 < Number(cb.originalQty || 0)) {
              throw new InventoryValidationError(
                `Cannot cancel job because reusable batch ${cb.batchNo} created by this job has already been used.`
              );
            }
          }
          // Deduct returned qty from Product and remove created batches
          for (const cb of createdBatches) {
            await atomicAdjustProductStock({
              businessId,
              productId: job.productId,
              delta: -Number(cb.originalQty || 0),
              allowNegative: true,
              session,
            });
          }
          await Batch.deleteMany({ _id: { $in: createdBatchIds }, businessId }, session ? { session } : {});
        }

        const createdRemIds = (job.stockPlan || []).map((b: any) => b.createdCutPieceId).filter(Boolean);
        if (createdRemIds.length > 0) {
          await CuttingStock.deleteMany({ _id: { $in: createdRemIds }, businessId }, session ? { session } : {});
        }

        await CuttingWaste.deleteMany({ cuttingJobId: job._id, businessId }, session ? { session } : {});

        // 2. Restore original deducted Batches & Product stock
        for (const bin of job.stockPlan || []) {
          const targetProductId = bin.productId || job.productId;
          const restoreQty = getStockQuantityInProductUnit(bin.stockLengthMm, prodDoc?.unit);

          if (bin.batchId) {
            const updatedBatch = await atomicAdjustBatchStock({
              businessId,
              productId: targetProductId,
              batchId: bin.batchId,
              delta: restoreQty,
              unit: prodDoc?.unit || 'Pcs',
              allowNegative: true,
              session,
            });
            await BatchLog.create(
              [
                {
                  businessId,
                  batchId: bin.batchId,
                  productId: targetProductId,
                  action: 'STOCK_IN',
                  quantityChanged: restoreQty,
                  currentStock: updatedBatch.currentStock,
                  documentType: 'Adjustment',
                  documentId: job._id,
                  documentNumber: job.jobNumber,
                  userId,
                  notes: `Reversal of cancelled Channel Cutting Job ${job.jobNumber}`,
                },
              ],
              session ? { session } : {}
            );
          }

          await atomicAdjustProductStock({
            businessId,
            productId: targetProductId,
            delta: restoreQty,
            allowNegative: true,
            session,
          });

          if (bin.cuttingStockId) {
            const csQ = CuttingStock.findOne({ _id: bin.cuttingStockId, businessId });
            if (session) csQ.session(session);
            const csDoc: any = await csQ;
            if (csDoc) {
              csDoc.quantity = Number(csDoc.quantity || 0) + 1;
              csDoc.remainingLengthMm = csDoc.lengthMm;
              csDoc.status = 'Available';
              csDoc.usageLogs = (csDoc.usageLogs || []).filter(
                (l: any) => String(l.jobNumber || '') !== job.jobNumber
              );
              await csDoc.save(session ? { session } : {});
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
      .populate('productId', 'name sku unit category sizeDimension barcode')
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

    const [jobs, wasteRegister, auditLogs] = await Promise.all([
      CuttingJob.find(filter).sort({ jobDate: -1, createdAt: -1 }).lean(),
      CuttingWaste.find({ businessId }).sort({ date: -1, createdAt: -1 }).limit(200).lean(),
      BatchLog.find({ businessId, documentNumber: { $regex: '^CUT-' } })
        .populate('productId', 'name sku')
        .populate('batchId', 'batchNo')
        .sort({ createdAt: -1 })
        .limit(150)
        .lean(),
    ]);

    const activeJobs = (jobs as any[]).filter((j) => j.status !== 'Cancelled');
    const stockWiseMap = new Map<string, any>();
    const monthlyMap = new Map<string, any>();
    const batchMap = new Map<string, number>();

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
      const jConsumedMm = Number(s.totalStockConsumedMm || 0);
      const jCutMm = Number(s.totalAssignedCutLengthMm || 0);
      const jReuseMm = Number(s.totalReusableRemnantMm || 0);
      const jScrapMm = Number(s.totalScrapMm || 0);

      totalStockConsumedMm += jConsumedMm;
      totalRequiredCutLengthMm += Number(s.totalRequiredCutLengthMm || 0);
      totalAssignedCutLengthMm += jCutMm;
      totalKerfLossMm += Number(s.totalKerfLossMm || 0);
      totalReusableRemnantMm += jReuseMm;
      totalScrapMm += jScrapMm;
      totalWastageMm += Number(s.totalWastageMm || 0);
      totalStockPiecesUsed += Number(s.totalStockPiecesUsed || 0);
      totalRemnantsReused += Number(s.totalRemnantsReused || 0);
      totalNewStockPieces += Number(s.totalNewStockPieces || 0);

      // Monthly Aggregation for Graphs 1, 2, 3, 5
      const d = new Date(j.jobDate || j.createdAt);
      const mKey = d.toLocaleString('en-US', { month: 'short', year: 'numeric' });
      const mBucket = monthlyMap.get(mKey) || {
        month: mKey,
        sortTs: new Date(d.getFullYear(), d.getMonth(), 1).getTime(),
        consumedMm: 0,
        cutsMm: 0,
        reusableMm: 0,
        wasteMm: 0,
        savedMm: 0,
      };
      mBucket.consumedMm += jConsumedMm;
      mBucket.cutsMm += jCutMm;
      mBucket.reusableMm += jReuseMm;
      mBucket.wasteMm += jScrapMm;
      mBucket.savedMm += Math.max(0, jCutMm * 1.2 - jConsumedMm + jReuseMm);
      monthlyMap.set(mKey, mBucket);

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

        const bCode = bin.batchNo || bin.stockCode || 'MANUAL';
        batchMap.set(bCode, (batchMap.get(bCode) || 0) + Number(bin.stockLengthMm || 0));
      }
    }

    const monthlySeries = Array.from(monthlyMap.values())
      .sort((a, b) => a.sortTs - b.sortTs)
      .map((m) => ({
        month: m.month,
        consumedFt: convertFromMm(m.consumedMm, 'ft', 1),
        cutsFt: convertFromMm(m.cutsMm, 'ft', 1),
        reusableFt: convertFromMm(m.reusableMm, 'ft', 1),
        wasteFt: convertFromMm(m.wasteMm, 'ft', 1),
        savedFt: convertFromMm(m.savedMm, 'ft', 1),
      }));

    const batchSeries = Array.from(batchMap.entries())
      .slice(0, 8)
      .map(([batchNo, mm]) => ({
        batchNo,
        consumedFt: convertFromMm(mm, 'ft', 1),
      }));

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
        batches: [...new Set((j.stockPlan || []).map((b: any) => b.batchNo || b.stockCode).filter(Boolean))],
        status: j.status,
        isManualMode: Boolean(j.isManualMode),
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
        wasteRegister,
        auditLogs,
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
          monthlySeries,
          batchSeries,
          totalsBreakdown: [
            { name: 'Customer Cuts (ft)', value: convertFromMm(totalAssignedCutLengthMm, 'ft', 1) },
            { name: 'Reusable Stock (ft)', value: convertFromMm(totalReusableRemnantMm, 'ft', 1) },
            { name: 'Non-Usable Waste (ft)', value: convertFromMm(totalScrapMm, 'ft', 1) },
          ],
          stockWiseBreakdown,
          orderWiseBreakdown,
        },
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
};
