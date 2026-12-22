import { Response } from 'express';
import mongoose from 'mongoose';
import { AuthRequest } from '../middlewares/auth.middleware';
import Business from '../models/Business.model';
import Product from '../models/Product.model';
import Batch from '../models/Batch.model';
import BatchLog from '../models/BatchLog.model';
import Customer from '../models/Customer.model';
import CutPieceInventory from '../models/CutPieceInventory.model';
import CuttingJob from '../models/CuttingJob.model';
import FabricWastage from '../models/FabricWastage.model';
import InventoryAdjustment from '../models/InventoryAdjustment.model';
import {
  CuttingUnit,
  DEFAULT_KERF_MM,
  DEFAULT_REUSABLE_THRESHOLD_MM,
  convertFromMm,
  convertToMm,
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

async function generateCutPieceCode(businessId: any, session: mongoose.ClientSession | null = null): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `CP-${year}-`;
  const q = CutPieceInventory.find({
    businessId,
    cutPieceCode: { $regex: `^${prefix}` },
  })
    .select('cutPieceCode')
    .sort({ cutPieceCode: -1 })
    .limit(100);
  if (session) q.session(session);
  const rows = await q.lean();
  let maxSeq = 0;
  for (const r of rows as any[]) {
    const num = parseInt(String(r.cutPieceCode || '').slice(prefix.length), 10);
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

function normalizeIncomingStocks(rawStocks: any[], defaultUnit: CuttingUnit): StockSourceInput[] {
  const list: StockSourceInput[] = [];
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
      productName: String(row?.productName || row?.label || 'Material Stock').trim(),
      batchId: row?.batchId ? String(row.batchId) : undefined,
      batchNo: row?.batchNo ? String(row.batchNo).trim() : undefined,
      cutPieceId: row?.cutPieceId ? String(row.cutPieceId) : undefined,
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

async function resolveRemnantInputsForJob(
  businessId: any,
  productId: string | undefined,
  prioritizeRemnants: boolean,
  explicitStocks: StockSourceInput[]
): Promise<StockSourceInput[]> {
  if (!prioritizeRemnants || !productId || !mongoose.Types.ObjectId.isValid(productId)) {
    return explicitStocks;
  }

  const alreadyIncludedCutPieceIds = new Set(
    explicitStocks.filter((s) => s.sourceType === 'Remnant' && s.cutPieceId).map((s) => String(s.cutPieceId))
  );

  const remnants = await CutPieceInventory.find({
    businessId,
    productId,
    status: { $in: ['Available', 'Partial'] },
    remainingLength: { $gt: 0 },
  })
    .sort({ remainingLength: 1 })
    .lean();

  const merged: StockSourceInput[] = [...explicitStocks];
  for (const rem of remnants as any[]) {
    const idStr = String(rem._id);
    if (alreadyIncludedCutPieceIds.has(idStr)) continue;
    const lenMm = roundMm(
      rem.remainingLengthMm && rem.remainingLengthMm > 0
        ? Number(rem.remainingLengthMm)
        : convertToMm(Number(rem.remainingLength || 0), rem.unit || 'ft')
    );
    if (!(lenMm > 0)) continue;
    merged.push({
      id: idStr,
      sourceType: 'Remnant',
      productId: String(rem.productId),
      productName: rem.fabricName || 'Reusable Remnant',
      batchId: rem.originalBatchId ? String(rem.originalBatchId) : undefined,
      batchNo: rem.originalBatchNo,
      cutPieceId: idStr,
      stockCode: rem.cutPieceCode,
      lengthMm: lenMm,
      quantity: 1,
      unitCost: Number(rem.purchaseRate || 0),
    });
  }
  return merged;
}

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
        categoryDefaults: Array.isArray(s.categoryDefaults) ? s.categoryDefaults : [],
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
};

export const updateSettings = async (req: AuthRequest, res: Response) => {
  try {
    const { defaultUnit, defaultPrecision, defaultKerfMm, reusableThresholdMm, categoryDefaults } = req.body;
    const cleanPayload = {
      defaultUnit: normalizeCuttingUnit(defaultUnit || 'ft'),
      defaultPrecision: Math.min(4, Math.max(0, Math.floor(Number(defaultPrecision ?? 2)))),
      defaultKerfMm: Math.max(0, roundMm(Number(defaultKerfMm ?? DEFAULT_KERF_MM))),
      reusableThresholdMm: Math.max(0, roundMm(Number(reusableThresholdMm ?? DEFAULT_REUSABLE_THRESHOLD_MM))),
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

export const getOptimizerResources = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = req.user!.businessId;
    const [products, batches, remnants, customers, biz] = await Promise.all([
      Product.find({ businessId, isActive: { $ne: false } })
        .select('name sku category unit purchasePrice salePrice currentStock sizeDimension rollLength materialType location')
        .sort({ name: 1 })
        .lean(),
      Batch.find({ businessId, isActive: { $ne: false }, currentStock: { $gt: 0 } })
        .select('productId batchNo currentStock purchaseRate salePrice rack location shadeNo designNo shadeCode')
        .sort({ createdAt: -1 })
        .lean(),
      CutPieceInventory.find({
        businessId,
        status: { $in: ['Available', 'Partial'] },
        remainingLength: { $gt: 0 },
      })
        .sort({ createdAt: -1 })
        .lean(),
      Customer.find({ businessId })
        .select('name phone customerCode')
        .sort({ name: 1 })
        .lean(),
      Business.findById(businessId).select('cuttingOptimizerSettings').lean(),
    ]);

    const enrichedRemnants = (remnants as any[]).map((r) => {
      const lengthMm = roundMm(
        r.remainingLengthMm && r.remainingLengthMm > 0
          ? Number(r.remainingLengthMm)
          : convertToMm(Number(r.remainingLength || 0), r.unit || 'ft')
      );
      return {
        ...r,
        lengthMm,
      };
    });

    const s = (biz as any)?.cuttingOptimizerSettings || {};
    res.json({
      success: true,
      data: {
        products,
        batches,
        remnants: enrichedRemnants,
        customers,
        settings: {
          defaultUnit: s.defaultUnit || 'ft',
          defaultPrecision: s.defaultPrecision ?? 2,
          defaultKerfMm: s.defaultKerfMm ?? DEFAULT_KERF_MM,
          reusableThresholdMm: s.reusableThresholdMm ?? DEFAULT_REUSABLE_THRESHOLD_MM,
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
      parsedStocks = await resolveRemnantInputsForJob(businessId, productId, true, parsedStocks);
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
  const createdWastageIds: mongoose.Types.ObjectId[] = [];
  const consumedRemnantIds = new Set<string>();

  for (let i = 0; i < job.stockPlan.length; i++) {
    const bin = job.stockPlan[i];

    // 1) Handle source consumption
    if (bin.sourceType === 'Remnant' && bin.cutPieceId) {
      const remId = String(bin.cutPieceId);
      if (consumedRemnantIds.has(remId)) {
        throw new InventoryValidationError(`Remnant ${bin.stockCode} is referenced more than once in this plan.`);
      }
      consumedRemnantIds.add(remId);

      const remQuery = CutPieceInventory.findOne({ _id: bin.cutPieceId, businessId });
      if (session) remQuery.session(session);
      const remDoc: any = await remQuery;

      if (!remDoc || remDoc.status === 'Consumed' || Number(remDoc.remainingLength || 0) <= 0) {
        throw new InventoryValidationError(`Reusable remnant ${bin.stockCode} is no longer available in inventory.`);
      }

      const prevRemaining = Number(remDoc.remainingLength || 0);
      remDoc.remainingLength = 0;
      remDoc.remainingLengthMm = 0;
      remDoc.status = 'Consumed';
      remDoc.usageLogs.push({
        usedLength: prevRemaining,
        date: new Date(),
        referenceNo: job.jobNumber,
        notes: `Used in 1D Cutting Job ${job.jobNumber}`,
        usedBy: userId,
      });
      await remDoc.save(session ? { session } : {});
    } else if (bin.sourceType === 'NewStock' && bin.productId) {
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

    // 2) Handle Reusable Remnant Creation (>= threshold)
    if (bin.leftoverType === 'Reusable Remnant' && bin.remainingLengthMm > 0) {
      const remCode = await generateCutPieceCode(businessId, session);
      const targetUnit: CuttingUnit = job.displayUnit || 'ft';
      const displayRemaining = convertFromMm(bin.remainingLengthMm, targetUnit, 4);

      const fallbackProdId = bin.productId || job.productId;
      if (fallbackProdId) {
        const [createdRemnant] = await CutPieceInventory.create(
          [
            {
              businessId,
              cutPieceCode: remCode,
              productId: fallbackProdId,
              fabricName: bin.productName || job.materialName,
              originalBatchId: bin.batchId || undefined,
              originalBatchNo: bin.batchNo || bin.stockCode || job.jobNumber,
              initialLength: displayRemaining,
              remainingLength: displayRemaining,
              initialLengthMm: bin.remainingLengthMm,
              remainingLengthMm: bin.remainingLengthMm,
              unit: targetUnit,
              purchaseRate: Number(bin.unitCost || 0),
              storageLocation: 'Cut-Piece / Remnant Rack',
              cuttingJobId: job._id,
              sourceType: 'cutting_optimizer',
              materialCategory: job.materialCategory || undefined,
              status: 'Available',
              usageLogs: [],
              createdBy: userId,
            },
          ],
          session ? { session } : {}
        );
        bin.createdCutPieceId = createdRemnant._id;
        bin.createdCutPieceCode = remCode;
      } else {
        // Still generate traceable code even when run ad-hoc without a linked product
        bin.createdCutPieceCode = remCode;
      }
    }

    // 3) Record Scrap + Kerf Dead Wastage entry if linked to a Product
    const deadWastageMm = roundMm(
      (bin.kerfLossMm || 0) + (bin.leftoverType === 'Scrap' ? bin.remainingLengthMm || 0 : 0)
    );
    const wastageProductId = bin.productId || job.productId;
    if (deadWastageMm > 0 && wastageProductId) {
      const issuedDisplay = convertFromMm(bin.stockLengthMm, job.displayUnit || 'ft', 4);
      const wasteDisplay = convertFromMm(deadWastageMm, job.displayUnit || 'ft', 4);
      const billedDisplay = Math.max(0, Math.round((issuedDisplay - wasteDisplay) * 10000) / 10000);
      const wastePct = issuedDisplay > 0 ? Math.round((wasteDisplay / issuedDisplay) * 10000) / 100 : 0;
      const lossVal =
        bin.stockLengthMm > 0 && bin.unitCost
          ? Math.round((Number(bin.unitCost) * (deadWastageMm / bin.stockLengthMm)) * 100) / 100
          : 0;

      const [wDoc] = await FabricWastage.create(
        [
          {
            businessId,
            date: job.jobDate || new Date(),
            productId: wastageProductId,
            fabricName: bin.productName || job.materialName,
            unit: job.displayUnit || 'ft',
            batchId: bin.batchId || undefined,
            batchNo: bin.batchNo || bin.stockCode || job.jobNumber,
            entryMode: 'manual',
            issuedQty: issuedDisplay,
            billedQty: billedDisplay,
            wastageQty: wasteDisplay,
            wastagePercent: wastePct,
            purchaseRate: Number(bin.unitCost || 0),
            wastageLossValue: lossVal,
            reason: 'Cutting Margin',
            remarks: `1D Cutting Job ${job.jobNumber} · Piece #${bin.stockPieceNumber} (Kerf + Scrap)`,
            staffId: userId,
            staffName: 'Workshop Cutting',
            wastageType: 'Dead Wastage',
            createdBy: userId,
          },
        ],
        session ? { session } : {}
      );
      createdWastageIds.push(wDoc._id);
    }
  }

  job.status = 'Confirmed';
  job.isInventoryDeducted = true;
  job.confirmedAt = new Date();
  job.confirmedBy = userId;
  job.wastageRecordIds = createdWastageIds;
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
      parsedStocks = await resolveRemnantInputsForJob(businessId, productId, true, parsedStocks);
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
        // Check created remnants weren't already consumed in downstream jobs
        const createdRemIds = (job.stockPlan || [])
          .map((b: any) => b.createdCutPieceId)
          .filter(Boolean);

        if (createdRemIds.length > 0) {
          const checkQ = CutPieceInventory.find({ _id: { $in: createdRemIds }, businessId }).lean();
          if (session) checkQ.session(session);
          const createdRems: any[] = await checkQ;
          const used = createdRems.find((r) => r.status !== 'Available' || (r.usageLogs && r.usageLogs.length > 0));
          if (used) {
            throw new InventoryValidationError(
              `Cannot cancel job because reusable remnant ${used.cutPieceCode} created by this job has already been used.`
            );
          }
          await CutPieceInventory.deleteMany(
            { _id: { $in: createdRemIds }, businessId },
            session ? { session } : {}
          );
        }

        // Reverse stock deductions & consumed remnants
        for (const bin of job.stockPlan || []) {
          if (bin.sourceType === 'Remnant' && bin.cutPieceId) {
            const remQ = CutPieceInventory.findOne({ _id: bin.cutPieceId, businessId });
            if (session) remQ.session(session);
            const remDoc: any = await remQ;
            if (remDoc) {
              const logIdx = (remDoc.usageLogs || []).findIndex(
                (l: any) => String(l.referenceNo || '') === job.jobNumber
              );
              const restoreLen =
                logIdx >= 0
                  ? Number(remDoc.usageLogs[logIdx].usedLength || 0)
                  : Number(remDoc.initialLength || 0);
              if (logIdx >= 0) remDoc.usageLogs.splice(logIdx, 1);
              remDoc.remainingLength = restoreLen;
              remDoc.remainingLengthMm = bin.stockLengthMm;
              remDoc.status = restoreLen >= Number(remDoc.initialLength || 0) ? 'Available' : 'Partial';
              await remDoc.save(session ? { session } : {});
            }
          } else if (bin.sourceType === 'NewStock' && bin.productId) {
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

        if (Array.isArray(job.wastageRecordIds) && job.wastageRecordIds.length > 0) {
          await FabricWastage.deleteMany(
            { _id: { $in: job.wastageRecordIds }, businessId },
            session ? { session } : {}
          );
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

    // Build Material Utilization & Wastage Reports (default excluding Cancelled)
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
