import { Response } from 'express';
import mongoose from 'mongoose';
import { AuthRequest } from '../middlewares/auth.middleware';
import FabricWastage from '../models/FabricWastage.model';
import CutPieceInventory from '../models/CutPieceInventory.model';
import Product from '../models/Product.model';
import Batch from '../models/Batch.model';
import BatchLog from '../models/BatchLog.model';
import InventoryAdjustment from '../models/InventoryAdjustment.model';
import User from '../models/User.model';
import AuditLog from '../models/AuditLog.model';
import { computeWastageMetrics, WASTAGE_REASONS, WastageReason, WastageType } from '../utils/wastageCalculator';
import { formatInsufficientBatchError } from '../utils/inventorySafety';

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const round3 = (n: number) => Math.round((Number(n) || 0) * 1000) / 1000;

async function runWithTransactionFallback<T>(work: (session: mongoose.ClientSession | null) => Promise<T>): Promise<T> {
  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } catch (err: any) {
    const msg = String(err?.message || '');
    // Fallback cleanly if MongoDB is standalone rather than a replica set
    if (err?.code === 20 || msg.includes('Transaction numbers are only allowed on a replica set')) {
      return await work(null);
    }
    throw err;
  } finally {
    await session.endSession();
  }
}

async function generateCutPieceCode(businessId: string, session: mongoose.ClientSession | null): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `CP-${year}-`;
  const lastQuery = CutPieceInventory.findOne({
    businessId,
    cutPieceCode: { $regex: `^${prefix}` },
  }).sort({ createdAt: -1, cutPieceCode: -1 });
  if (session) lastQuery.session(session);
  const last: any = await lastQuery.lean();
  let seq = 1;
  if (last?.cutPieceCode) {
    const numPart = parseInt(String(last.cutPieceCode).replace(prefix, ''), 10);
    if (!isNaN(numPart) && numPart >= 1) seq = numPart + 1;
  }
  return `${prefix}${String(seq).padStart(4, '0')}`;
}

/**
 * GET /api/v1/wastage
 * Returns wastage summary cards, detail entries, grouped aggregates (date/fabric/batch/staff), and cut-pieces.
 */
export const getWastageReport = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const {
      dateFrom,
      dateTo,
      productId,
      batchNo,
      staffName,
      wastageType,
      reason,
      search,
      groupBy = 'detail',
      page = '1',
      limit = '100',
    } = req.query as Record<string, string>;

    const query: any = { businessId: new mongoose.Types.ObjectId(businessId) };

    if (dateFrom || dateTo) {
      query.date = {};
      if (dateFrom) query.date.$gte = new Date(`${dateFrom}T00:00:00.000Z`);
      if (dateTo) query.date.$lte = new Date(`${dateTo}T23:59:59.999Z`);
    }
    if (productId && productId !== 'ALL' && mongoose.Types.ObjectId.isValid(productId)) {
      query.productId = new mongoose.Types.ObjectId(productId);
    }
    if (batchNo && batchNo !== 'ALL') {
      query.batchNo = batchNo;
    }
    if (staffName && staffName !== 'ALL') {
      query.staffName = staffName;
    }
    if (wastageType && wastageType !== 'ALL') {
      query.wastageType = wastageType;
    }
    if (reason && reason !== 'ALL') {
      query.reason = reason;
    }
    if (search?.trim()) {
      const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = { $regex: escaped, $options: 'i' };
      query.$or = [
        { fabricName: regex },
        { batchNo: regex },
        { staffName: regex },
        { reason: regex },
        { cutPieceCode: regex },
        { remarks: regex },
      ];
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.max(1, Math.min(500, parseInt(limit, 10) || 500));

    const [summaryAgg, totalCount, rawEntries, rawCutPieces, cutPieceStockAgg, distinctStaff, distinctBatches] =
      await Promise.all([
        FabricWastage.aggregate([
          { $match: query },
          {
            $group: {
              _id: null,
              totalFabricIssued: { $sum: '$issuedQty' },
              totalBilled: { $sum: '$billedQty' },
              totalWastageQty: { $sum: '$wastageQty' },
              deadWastageLossValue: {
                $sum: { $cond: [{ $eq: ['$wastageType', 'Dead Wastage'] }, '$wastageLossValue', 0] },
              },
              deadWastageQty: {
                $sum: { $cond: [{ $eq: ['$wastageType', 'Dead Wastage'] }, '$wastageQty', 0] },
              },
              reusableRecordedQty: {
                $sum: { $cond: [{ $eq: ['$wastageType', 'Reusable Cut-Piece'] }, '$wastageQty', 0] },
              },
            },
          },
        ]),
        FabricWastage.countDocuments(query),
        FabricWastage.find(query)
          .sort({ date: -1, createdAt: -1 })
          .skip((pageNum - 1) * limitNum)
          .limit(limitNum)
          .lean(),
        CutPieceInventory.find({ businessId })
          .sort({ status: 1, createdAt: -1 })
          .limit(300)
          .lean(),
        CutPieceInventory.aggregate([
          { $match: { businessId: new mongoose.Types.ObjectId(businessId), remainingLength: { $gt: 0 } } },
          { $group: { _id: null, remainingStock: { $sum: '$remainingLength' } } },
        ]),
        FabricWastage.distinct('staffName', { businessId }),
        FabricWastage.distinct('batchNo', { businessId }),
      ]);

    // Enrich entries & cut-pieces with Product & Batch attributes (category, colour, design, shadeNo, supplierName, widthPanno)
    const productIdsSet = new Set<string>();
    const batchIdsSet = new Set<string>();
    for (const e of rawEntries as any[]) {
      if (e.productId) productIdsSet.add(String(e.productId));
      if (e.batchId) batchIdsSet.add(String(e.batchId));
    }
    for (const cp of rawCutPieces as any[]) {
      if (cp.productId) productIdsSet.add(String(cp.productId));
      if (cp.originalBatchId) batchIdsSet.add(String(cp.originalBatchId));
    }

    const [linkedProducts, linkedBatches] = await Promise.all([
      productIdsSet.size > 0
        ? Product.find({ _id: { $in: Array.from(productIdsSet) }, businessId })
            .select('category productType shadeCode designNo fabricWidth supplierMillName')
            .lean()
        : Promise.resolve([]),
      productIdsSet.size > 0
        ? Batch.find({
            businessId,
            $or: [
              ...(batchIdsSet.size > 0 ? [{ _id: { $in: Array.from(batchIdsSet) } }] : []),
              { productId: { $in: Array.from(productIdsSet) } },
            ],
          })
            .select('productId batchNo shadeCode designNo shadeNo supplierName rack location')
            .lean()
        : Promise.resolve([]),
    ]);

    const productById = new Map<string, any>();
    for (const p of linkedProducts as any[]) productById.set(String(p._id), p);

    const batchById = new Map<string, any>();
    const batchByKey = new Map<string, any>();
    for (const b of linkedBatches as any[]) {
      batchById.set(String(b._id), b);
      batchByKey.set(`${String(b.productId)}:${String(b.batchNo || '').toUpperCase()}`, b);
    }

    const categoryOpts = new Set<string>();
    const colourOpts = new Set<string>();
    const supplierOpts = new Set<string>();
    const widthOpts = new Set<string>();

    const entries = (rawEntries as any[]).map((e) => {
      const prod = productById.get(String(e.productId));
      const b =
        (e.batchId ? batchById.get(String(e.batchId)) : null) ||
        batchByKey.get(`${String(e.productId)}:${String(e.batchNo || '').toUpperCase()}`);
      const category = String(prod?.category || prod?.productType || 'General').trim() || 'General';
      const colour = String(b?.shadeCode || prod?.shadeCode || '').trim();
      const design = String(b?.designNo || prod?.designNo || '').trim();
      const shadeNo = String(b?.shadeNo || '').trim();
      const supplierName = String(b?.supplierName || prod?.supplierMillName || '').trim();
      const widthPanno = String(prod?.fabricWidth || '').trim();

      if (category) categoryOpts.add(category);
      if (colour) colourOpts.add(colour);
      if (supplierName) supplierOpts.add(supplierName);
      if (widthPanno) widthOpts.add(widthPanno);

      return {
        ...e,
        category,
        colour,
        design,
        shadeNo,
        supplierName,
        widthPanno,
      };
    });

    const cutPieces = (rawCutPieces as any[]).map((cp) => {
      const prod = productById.get(String(cp.productId));
      const b =
        (cp.originalBatchId ? batchById.get(String(cp.originalBatchId)) : null) ||
        batchByKey.get(`${String(cp.productId)}:${String(cp.originalBatchNo || '').toUpperCase()}`);
      return {
        ...cp,
        category: String(prod?.category || prod?.productType || 'General').trim() || 'General',
        colour: String(b?.shadeCode || prod?.shadeCode || '').trim(),
        design: String(b?.designNo || prod?.designNo || '').trim(),
        shadeNo: String(b?.shadeNo || '').trim(),
        supplierName: String(b?.supplierName || prod?.supplierMillName || '').trim(),
        widthPanno: String(prod?.fabricWidth || '').trim(),
      };
    });

    const s = summaryAgg[0] || {
      totalFabricIssued: 0,
      totalBilled: 0,
      totalWastageQty: 0,
      deadWastageLossValue: 0,
      deadWastageQty: 0,
      reusableRecordedQty: 0,
    };

    const totalIssued = round3(s.totalFabricIssued);
    const totalWastageQty = round3(s.totalWastageQty);
    const overallWastagePct = totalIssued > 0 ? round2((totalWastageQty / totalIssued) * 100) : 0;
    const reusableCutPieceStock = round3(cutPieceStockAgg[0]?.remainingStock || 0);

    // Optional grouped breakdown (date / fabric / batch / staff)
    let groupedRows: any[] = [];
    if (groupBy && groupBy !== 'detail') {
      const groupIdExpr: any =
        groupBy === 'date'
          ? { $dateToString: { format: '%Y-%m-%d', date: '$date' } }
          : groupBy === 'fabric'
          ? '$fabricName'
          : groupBy === 'batch'
          ? { batchNo: '$batchNo', fabricName: '$fabricName' }
          : '$staffName';

      const agg = await FabricWastage.aggregate([
        { $match: query },
        {
          $group: {
            _id: groupIdExpr,
            entriesCount: { $sum: 1 },
            issuedQty: { $sum: '$issuedQty' },
            billedQty: { $sum: '$billedQty' },
            wastageQty: { $sum: '$wastageQty' },
            reusableQty: {
              $sum: { $cond: [{ $eq: ['$wastageType', 'Reusable Cut-Piece'] }, '$wastageQty', 0] },
            },
            deadQty: {
              $sum: { $cond: [{ $eq: ['$wastageType', 'Dead Wastage'] }, '$wastageQty', 0] },
            },
            deadLossValue: {
              $sum: { $cond: [{ $eq: ['$wastageType', 'Dead Wastage'] }, '$wastageLossValue', 0] },
            },
          },
        },
        { $sort: { wastageQty: -1 } },
      ]);

      groupedRows = agg.map((r: any) => {
        const iss = round3(r.issuedQty);
        const wst = round3(r.wastageQty);
        return {
          key: typeof r._id === 'object' ? `${r._id.batchNo} (${r._id.fabricName})` : String(r._id || 'Unknown'),
          entriesCount: r.entriesCount,
          issuedQty: iss,
          billedQty: round3(r.billedQty),
          wastageQty: wst,
          wastagePercent: iss > 0 ? round2((wst / iss) * 100) : 0,
          reusableQty: round3(r.reusableQty),
          deadQty: round3(r.deadQty),
          deadLossValue: round2(r.deadLossValue),
        };
      });
    }

    res.json({
      success: true,
      summary: {
        totalFabricIssued: totalIssued,
        totalBilled: round3(s.totalBilled),
        totalWastageQty,
        reusableCutPieceStock,
        deadWastageLossValue: round2(s.deadWastageLossValue),
        overallWastagePct,
      },
      entries,
      groupedRows,
      cutPieces,
      filterOptions: {
        reasons: WASTAGE_REASONS,
        staffNames: distinctStaff.filter(Boolean),
        batchNos: distinctBatches.filter(Boolean),
        categories: Array.from(categoryOpts).sort((a, b) => a.localeCompare(b)),
        colours: Array.from(colourOpts).sort((a, b) => a.localeCompare(b)),
        suppliers: Array.from(supplierOpts).sort((a, b) => a.localeCompare(b)),
        widths: Array.from(widthOpts).sort((a, b) => a.localeCompare(b)),
      },
      pagination: {
        page: pageNum,
        limit: limitNum,
        totalCount,
        totalPages: Math.max(1, Math.ceil(totalCount / limitNum)),
      },
    });
  } catch (e: any) {
    res.status(500).json({ message: e.message || 'Failed to load fabric wastage report' });
  }
};

/**
 * POST /api/v1/wastage
 * Records a wastage entry and atomically deducts batch stock (moving reusable cut-pieces or reducing total inventory).
 */
export const createWastageEntry = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const userId = req.user!.userId;
    const {
      date,
      productId,
      batchNo,
      entryMode,
      issuedQty,
      billedQty,
      manualWastageQty,
      purchaseRate,
      reason,
      remarks,
      staffName,
      wastageType,
      storageLocation,
    } = req.body;

    if (!productId || !batchNo?.trim()) {
      res.status(400).json({ message: 'Fabric product and Batch / Lot Number are required' });
      return;
    }

    const wType: WastageType = wastageType === 'Reusable Cut-Piece' ? 'Reusable Cut-Piece' : 'Dead Wastage';
    const wReason: WastageReason = WASTAGE_REASONS.includes(reason) ? reason : 'Cutting Margin';

    const product = await Product.findOne({ _id: productId, businessId });
    if (!product) {
      res.status(404).json({ message: 'Fabric product not found' });
      return;
    }

    const batchDoc = await Batch.findOne({ businessId, productId, batchNo: batchNo.trim() });
    if (!batchDoc) {
      res.status(404).json({ message: `Batch "${batchNo}" not found for ${product.name}` });
      return;
    }

    const effectiveRate =
      purchaseRate !== undefined && purchaseRate !== ''
        ? Number(purchaseRate)
        : Number(batchDoc.purchaseRate || product.purchasePrice || 0);

    const calc = computeWastageMetrics({
      entryMode,
      issuedQty,
      billedQty,
      manualWastageQty,
      purchaseRate: effectiveRate,
    });

    if (batchDoc.currentStock + 1e-6 < calc.wastageQty) {
      res.status(400).json({
        message: formatInsufficientBatchError(batchDoc.currentStock || 0, product.unit || 'Meter'),
      });
      return;
    }

    const userDoc = await User.findById(userId).select('name').lean();
    const resolvedStaffName = String(staffName || userDoc?.name || 'Staff').trim();

    const created = await runWithTransactionFallback(async (session) => {
      const updatedBatch = await Batch.findOneAndUpdate(
        {
          _id: batchDoc._id,
          businessId,
          currentStock: { $gte: calc.wastageQty - 1e-6 },
        },
        { $inc: { currentStock: -calc.wastageQty } },
        { new: true, session: session || undefined }
      );
      if (!updatedBatch) {
        throw new Error('Insufficient stock in selected batch');
      }

      const [entry] = await FabricWastage.create(
        [
          {
            businessId,
            date: date ? new Date(date) : new Date(),
            productId: product._id,
            fabricName: product.name,
            unit: product.unit || 'Mtr',
            batchId: batchDoc._id,
            batchNo: batchDoc.batchNo,
            entryMode: calc.entryMode,
            issuedQty: calc.issuedQty,
            billedQty: calc.billedQty,
            wastageQty: calc.wastageQty,
            wastagePercent: calc.wastagePercent,
            purchaseRate: calc.purchaseRate,
            wastageLossValue: calc.wastageLossValue,
            reason: wReason,
            remarks: remarks ? String(remarks).trim() : undefined,
            staffId: userId,
            staffName: resolvedStaffName,
            wastageType: wType,
            storageLocation: storageLocation ? String(storageLocation).trim() : batchDoc.location || 'Cut-Piece Rack',
            createdBy: userId,
          },
        ],
        session ? { session } : undefined
      );

      if (wType === 'Reusable Cut-Piece') {
        const cutPieceCode = await generateCutPieceCode(businessId, session);
        const [cutPiece] = await CutPieceInventory.create(
          [
            {
              businessId,
              cutPieceCode,
              productId: product._id,
              fabricName: product.name,
              originalBatchId: batchDoc._id,
              originalBatchNo: batchDoc.batchNo,
              initialLength: calc.wastageQty,
              remainingLength: calc.wastageQty,
              unit: product.unit || 'Mtr',
              purchaseRate: calc.purchaseRate,
              storageLocation: storageLocation ? String(storageLocation).trim() : batchDoc.location || 'Cut-Piece Rack',
              wastageEntryId: entry._id,
              status: 'Available',
              createdBy: userId,
            },
          ],
          session ? { session } : undefined
        );
        entry.cutPieceId = cutPiece._id as any;
        entry.cutPieceCode = cutPiece.cutPieceCode;
        await entry.save(session ? { session } : undefined);
      } else {
        // Dead Wastage reduces total product inventory permanently
        await Product.findByIdAndUpdate(
          product._id,
          { $inc: { currentStock: -calc.wastageQty } },
          session ? { session } : undefined
        );
        await InventoryAdjustment.create(
          [
            {
              businessId,
              productId: product._id,
              type: 'subtract',
              quantity: calc.wastageQty,
              batchNo: batchDoc.batchNo,
              reason: `Dead Wastage: ${wReason}`,
              notes: remarks || `Karigar: ${resolvedStaffName}`,
              createdBy: userId,
            },
          ],
          session ? { session } : undefined
        );
      }

      await BatchLog.create(
        [
          {
            businessId,
            batchId: batchDoc._id,
            productId: product._id,
            action: 'ADJUSTMENT',
            quantityChanged: -calc.wastageQty,
            currentStock: round3(Math.max(0, updatedBatch.currentStock)),
            documentType: 'Adjustment',
            documentId: entry._id,
            documentNumber: entry.cutPieceCode || `WST-${batchDoc.batchNo}`,
            userId,
            notes: `${wType} (${wReason}) — ${calc.wastageQty} ${product.unit || 'Mtr'} by ${resolvedStaffName}`,
          },
        ],
        session ? { session } : undefined
      );

      await AuditLog.create(
        [
          {
            businessId,
            userId,
            module: 'Wastage',
            action: 'Create',
            documentId: String(entry._id),
            newValue: JSON.stringify({
              fabricName: entry.fabricName,
              batchNo: entry.batchNo,
              wastageQty: entry.wastageQty,
              wastageType: entry.wastageType,
              cutPieceCode: entry.cutPieceCode || null,
            }),
          },
        ],
        session ? { session } : undefined
      ).catch(() => {});

      return entry;
    });

    res.status(201).json({ message: 'Wastage entry recorded and batch stock updated', entry: created });
  } catch (e: any) {
    res.status(400).json({ message: e.message || 'Failed to save wastage entry' });
  }
};

/**
 * PUT /api/v1/wastage/:id
 * Atomically reverses prior stock/cut-piece effects and applies updated wastage entry without duplicate deductions.
 */
export const updateWastageEntry = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const userId = req.user!.userId;

    const existing = await FabricWastage.findOne({ _id: req.params.id, businessId });
    if (!existing) {
      res.status(404).json({ message: 'Wastage entry not found' });
      return;
    }

    if (existing.wastageType === 'Reusable Cut-Piece' && existing.cutPieceId) {
      const cp = await CutPieceInventory.findOne({ _id: existing.cutPieceId, businessId }).lean();
      if (cp && (cp.status !== 'Available' || cp.remainingLength < cp.initialLength - 1e-6)) {
        res.status(409).json({
          message: `Cannot edit because Cut-Piece ${cp.cutPieceCode} has already been partially or fully consumed.`,
        });
        return;
      }
    }

    const {
      date,
      entryMode,
      issuedQty,
      billedQty,
      manualWastageQty,
      purchaseRate,
      reason,
      remarks,
      staffName,
      wastageType,
      storageLocation,
    } = req.body;

    const wType: WastageType = wastageType === 'Reusable Cut-Piece' ? 'Reusable Cut-Piece' : 'Dead Wastage';
    const wReason: WastageReason = WASTAGE_REASONS.includes(reason) ? reason : existing.reason;

    const calc = computeWastageMetrics({
      entryMode: entryMode ?? existing.entryMode,
      issuedQty: issuedQty ?? existing.issuedQty,
      billedQty: billedQty ?? existing.billedQty,
      manualWastageQty: manualWastageQty ?? existing.wastageQty,
      purchaseRate: purchaseRate !== undefined ? Number(purchaseRate) : existing.purchaseRate,
    });

    const oldSnapshot = JSON.stringify({
      wastageQty: existing.wastageQty,
      wastageType: existing.wastageType,
      reason: existing.reason,
    });

    const updated = await runWithTransactionFallback(async (session) => {
      // 1. Reverse prior batch deduction
      const restoredBatch = await Batch.findOneAndUpdate(
        { businessId, productId: existing.productId, batchNo: existing.batchNo },
        { $inc: { currentStock: existing.wastageQty } },
        { new: true, session: session || undefined }
      );
      if (!restoredBatch || restoredBatch.currentStock + 1e-6 < calc.wastageQty) {
        throw new Error('Insufficient batch stock for updated wastage quantity');
      }

      if (existing.wastageType === 'Dead Wastage') {
        await Product.findByIdAndUpdate(
          existing.productId,
          { $inc: { currentStock: existing.wastageQty } },
          session ? { session } : undefined
        );
      } else if (existing.cutPieceId) {
        await CutPieceInventory.deleteOne(
          { _id: existing.cutPieceId, businessId },
          session ? { session } : undefined
        );
      }

      // 2. Apply new deduction
      const finalBatch = await Batch.findOneAndUpdate(
        { _id: restoredBatch._id, businessId },
        { $inc: { currentStock: -calc.wastageQty } },
        { new: true, session: session || undefined }
      );

      existing.date = date ? new Date(date) : existing.date;
      existing.entryMode = calc.entryMode;
      existing.issuedQty = calc.issuedQty;
      existing.billedQty = calc.billedQty;
      existing.wastageQty = calc.wastageQty;
      existing.wastagePercent = calc.wastagePercent;
      existing.purchaseRate = calc.purchaseRate;
      existing.wastageLossValue = calc.wastageLossValue;
      existing.reason = wReason;
      existing.remarks = remarks !== undefined ? String(remarks).trim() : existing.remarks;
      existing.staffName = staffName ? String(staffName).trim() : existing.staffName;
      existing.wastageType = wType;
      existing.storageLocation = storageLocation ? String(storageLocation).trim() : existing.storageLocation;
      existing.cutPieceId = undefined;
      existing.cutPieceCode = undefined;

      if (wType === 'Reusable Cut-Piece') {
        const cutPieceCode = await generateCutPieceCode(businessId, session);
        const [cp] = await CutPieceInventory.create(
          [
            {
              businessId,
              cutPieceCode,
              productId: existing.productId,
              fabricName: existing.fabricName,
              originalBatchId: existing.batchId,
              originalBatchNo: existing.batchNo,
              initialLength: calc.wastageQty,
              remainingLength: calc.wastageQty,
              unit: existing.unit,
              purchaseRate: calc.purchaseRate,
              storageLocation: existing.storageLocation || 'Cut-Piece Rack',
              wastageEntryId: existing._id,
              status: 'Available',
              createdBy: userId,
            },
          ],
          session ? { session } : undefined
        );
        existing.cutPieceId = cp._id as any;
        existing.cutPieceCode = cp.cutPieceCode;
      } else {
        await Product.findByIdAndUpdate(
          existing.productId,
          { $inc: { currentStock: -calc.wastageQty } },
          session ? { session } : undefined
        );
      }

      await existing.save(session ? { session } : undefined);

      await BatchLog.create(
        [
          {
            businessId,
            batchId: restoredBatch._id,
            productId: existing.productId,
            action: 'ADJUSTMENT',
            quantityChanged: round3(existing.wastageQty - calc.wastageQty) !== 0 ? round3(-calc.wastageQty) : 0,
            currentStock: round3(Math.max(0, finalBatch?.currentStock || 0)),
            documentType: 'Adjustment',
            documentId: existing._id,
            documentNumber: existing.cutPieceCode || `WST-${existing.batchNo}`,
            userId,
            notes: `Updated wastage entry: ${wType} (${wReason}) — ${calc.wastageQty} ${existing.unit}`,
          },
        ],
        session ? { session } : undefined
      );

      await AuditLog.create(
        [
          {
            businessId,
            userId,
            module: 'Wastage',
            action: 'Update',
            documentId: String(existing._id),
            oldValue: oldSnapshot,
            newValue: JSON.stringify({
              wastageQty: existing.wastageQty,
              wastageType: existing.wastageType,
              reason: existing.reason,
            }),
          },
        ],
        session ? { session } : undefined
      ).catch(() => {});

      return existing;
    });

    res.json({ message: 'Wastage entry updated and stock adjusted', entry: updated });
  } catch (e: any) {
    res.status(400).json({ message: e.message || 'Failed to update wastage entry' });
  }
};

/**
 * DELETE /api/v1/wastage/:id
 * Reverses batch stock / product stock / cut-piece inventory cleanly before deleting.
 */
export const deleteWastageEntry = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const userId = req.user!.userId;

    const existing = await FabricWastage.findOne({ _id: req.params.id, businessId });
    if (!existing) {
      res.status(404).json({ message: 'Wastage entry not found' });
      return;
    }

    if (existing.wastageType === 'Reusable Cut-Piece' && existing.cutPieceId) {
      const cp = await CutPieceInventory.findOne({ _id: existing.cutPieceId, businessId }).lean();
      if (cp && (cp.status !== 'Available' || cp.remainingLength < cp.initialLength - 1e-6)) {
        res.status(409).json({
          message: `Cannot delete because Cut-Piece ${cp.cutPieceCode} has already been partially or fully used.`,
        });
        return;
      }
    }

    if (existing.wastageType === 'Reusable Cut-Piece' && existing.targetCutBatchId) {
      const cutB = await Batch.findOne({ _id: existing.targetCutBatchId, businessId }).lean();
      if (cutB && Number(cutB.currentStock || 0) + 1e-6 < existing.wastageQty) {
        res.status(409).json({
          message: `Cannot delete because CUT Batch ${cutB.batchNo} only has ${cutB.currentStock} ${existing.unit} remaining.`,
        });
        return;
      }
    }

    await runWithTransactionFallback(async (session) => {
      const restoredBatch = await Batch.findOneAndUpdate(
        { businessId, productId: existing.productId, batchNo: existing.batchNo },
        { $inc: { currentStock: existing.wastageQty }, $set: { isActive: true } },
        { new: true, session: session || undefined }
      );

      if (existing.wastageType === 'Dead Wastage') {
        await Product.findByIdAndUpdate(
          existing.productId,
          { $inc: { currentStock: existing.wastageQty } },
          session ? { session } : undefined
        );
      } else if (existing.cutPieceId) {
        await CutPieceInventory.deleteOne(
          { _id: existing.cutPieceId, businessId },
          session ? { session } : undefined
        );
      } else if (existing.targetCutBatchId) {
        await Batch.findOneAndUpdate(
          { _id: existing.targetCutBatchId, businessId },
          { $inc: { currentStock: -existing.wastageQty } },
          session ? { session } : undefined
        );
      }

      if (restoredBatch) {
        await BatchLog.create(
          [
            {
              businessId,
              batchId: restoredBatch._id,
              productId: existing.productId,
              action: 'STOCK_IN',
              quantityChanged: existing.wastageQty,
              currentStock: round3(restoredBatch.currentStock),
              documentType: 'Adjustment',
              documentId: existing._id,
              documentNumber: existing.cutPieceCode || `WST-${existing.batchNo}`,
              userId,
              notes: `Reversed deleted wastage entry (${existing.reason})`,
            },
          ],
          session ? { session } : undefined
        );
      }

      await FabricWastage.deleteOne({ _id: existing._id, businessId }, session ? { session } : undefined);

      await AuditLog.create(
        [
          {
            businessId,
            userId,
            module: 'Wastage',
            action: 'Delete',
            documentId: String(existing._id),
            oldValue: JSON.stringify({
              fabricName: existing.fabricName,
              batchNo: existing.batchNo,
              wastageQty: existing.wastageQty,
              wastageType: existing.wastageType,
            }),
          },
        ],
        session ? { session } : undefined
      ).catch(() => {});
    });

    res.json({ message: 'Wastage entry deleted and batch stock restored' });
  } catch (e: any) {
    res.status(400).json({ message: e.message || 'Failed to delete wastage entry' });
  }
};

/**
 * GET /api/v1/wastage/cut-pieces
 */
export const listCutPieces = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const { status } = req.query as Record<string, string>;
    const query: any = { businessId };
    if (status && status !== 'ALL') query.status = status;

    const cutPieces = await CutPieceInventory.find(query).sort({ status: 1, createdAt: -1 }).lean();
    res.json({ success: true, cutPieces });
  } catch (e: any) {
    res.status(500).json({ message: e.message || 'Failed to load cut-piece inventory' });
  }
};

/**
 * POST /api/v1/wastage/cut-pieces/:id/consume
 * Automatically updates cut-piece remaining length and total product stock when a reusable cut-piece is sold/used.
 */
export const consumeCutPiece = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const userId = req.user!.userId;
    const { usedLength, referenceNo, notes } = req.body;

    const used = round3(Number(usedLength || 0));
    if (!used || used <= 0) {
      res.status(400).json({ message: 'Valid used length greater than 0 is required' });
      return;
    }

    const cp = await CutPieceInventory.findOne({ _id: req.params.id, businessId });
    if (!cp) {
      res.status(404).json({ message: 'Cut-piece stock record not found' });
      return;
    }
    if (used > cp.remainingLength + 1e-6) {
      res.status(400).json({
        message: `Used length (${used} ${cp.unit}) exceeds remaining cut-piece length (${cp.remainingLength} ${cp.unit}).`,
      });
      return;
    }

    const nextRem = round3(Math.max(0, cp.remainingLength - used));
    cp.remainingLength = nextRem;
    cp.status = nextRem <= 0.001 ? 'Consumed' : 'Partial';
    cp.usageLogs.push({
      usedLength: used,
      date: new Date(),
      referenceNo: referenceNo ? String(referenceNo).trim() : undefined,
      notes: notes ? String(notes).trim() : undefined,
      usedBy: userId as any,
    });
    await cp.save();

    await Product.findByIdAndUpdate(cp.productId, { $inc: { currentStock: -used } });

    await AuditLog.create({
      businessId,
      userId,
      module: 'Wastage',
      action: 'ConsumeCutPiece',
      documentId: String(cp._id),
      newValue: JSON.stringify({
        cutPieceCode: cp.cutPieceCode,
        usedLength: used,
        remainingLength: nextRem,
        referenceNo: referenceNo || '',
      }),
    }).catch(() => {});

    res.json({ message: `Updated ${cp.cutPieceCode} (${nextRem} ${cp.unit} remaining)`, cutPiece: cp });
  } catch (e: any) {
    res.status(400).json({ message: e.message || 'Failed to update cut-piece stock' });
  }
};
