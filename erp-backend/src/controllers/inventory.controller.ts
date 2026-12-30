import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth.middleware';
import Product from '../models/Product.model';
import InventoryAdjustment from '../models/InventoryAdjustment.model';
import Batch from '../models/Batch.model';
import BatchLog from '../models/BatchLog.model';
import Business from '../models/Business.model';
import FabricWastage from '../models/FabricWastage.model';
import User from '../models/User.model';
import { WASTAGE_REASONS, WastageReason } from '../utils/wastageCalculator';
import mongoose from 'mongoose';
import {
  InventoryValidationError,
  MIN_POSITIVE_STOCK,
  atomicAdjustBatchStock,
  atomicAdjustProductStock,
  formatInsufficientBatchError,
  generateAutoBatchCode,
  hasPositiveBatches,
  isNegativeStockAllowed,
  normalizeStockQty,
  resolveStrictExistingBatch,
  runWithTransactionFallback,
} from '../utils/inventorySafety';

// GET /api/v1/inventory
export const getInventoryLevels = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { search, lowStock, includeZero, stockFilter, page = '1', limit = '50' } = req.query as any;
    const businessId = req.user!.businessId;
    const showZeroOrNegative =
      includeZero === 'true' || stockFilter === 'all' || stockFilter === 'negative' || stockFilter === 'zero';

    const batchStockClause: any =
      stockFilter === 'negative'
        ? { currentStock: { $lt: -MIN_POSITIVE_STOCK } }
        : stockFilter === 'zero'
        ? { currentStock: { $gte: -MIN_POSITIVE_STOCK, $lte: MIN_POSITIVE_STOCK } }
        : showZeroOrNegative
        ? {}
        : { currentStock: { $gt: MIN_POSITIVE_STOCK } };

    const matchingFilterBatchProductIds = showZeroOrNegative
      ? await Batch.distinct('productId', {
          businessId,
          isActive: true,
          ...batchStockClause,
        })
      : await Batch.distinct('productId', {
          businessId,
          isActive: true,
          currentStock: { $gt: MIN_POSITIVE_STOCK },
        });

    let activeStockFilter: any = {};
    if (stockFilter === 'negative') {
      activeStockFilter =
        matchingFilterBatchProductIds.length > 0
          ? { $or: [{ currentStock: { $lt: -MIN_POSITIVE_STOCK } }, { _id: { $in: matchingFilterBatchProductIds } }] }
          : { currentStock: { $lt: -MIN_POSITIVE_STOCK } };
    } else if (stockFilter === 'zero') {
      activeStockFilter =
        matchingFilterBatchProductIds.length > 0
          ? {
              $or: [
                { currentStock: { $gte: -MIN_POSITIVE_STOCK, $lte: MIN_POSITIVE_STOCK } },
                { _id: { $in: matchingFilterBatchProductIds } },
              ],
            }
          : { currentStock: { $gte: -MIN_POSITIVE_STOCK, $lte: MIN_POSITIVE_STOCK } };
    } else if (!showZeroOrNegative) {
      activeStockFilter =
        matchingFilterBatchProductIds.length > 0
          ? {
              $or: [
                { currentStock: { $gt: MIN_POSITIVE_STOCK } },
                { _id: { $in: matchingFilterBatchProductIds } },
              ],
            }
          : { currentStock: { $gt: MIN_POSITIVE_STOCK } };
    }

    const andClauses: any[] = [];
    if (Object.keys(activeStockFilter).length > 0) andClauses.push(activeStockFilter);
    if (search) {
      const escaped = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const matchingBatches = await Batch.find({
        businessId,
        isActive: true,
        ...batchStockClause,
        $or: [
          { batchNo: { $regex: escaped, $options: 'i' } },
          { shadeNo: { $regex: escaped, $options: 'i' } },
          { designNo: { $regex: escaped, $options: 'i' } },
          { shadeCode: { $regex: escaped, $options: 'i' } },
          { rack: { $regex: escaped, $options: 'i' } },
          { location: { $regex: escaped, $options: 'i' } },
        ],
      })
        .select('productId')
        .lean();
      const matchedProductIds = matchingBatches.map((b: any) => b.productId);

      andClauses.push({
        $or: [
          { name: { $regex: escaped, $options: 'i' } },
          { category: { $regex: escaped, $options: 'i' } },
          { brand: { $regex: escaped, $options: 'i' } },
          { sku: { $regex: escaped, $options: 'i' } },
          { batchNo: { $regex: escaped, $options: 'i' } },
          { designNo: { $regex: escaped, $options: 'i' } },
          { shadeCode: { $regex: escaped, $options: 'i' } },
          { location: { $regex: escaped, $options: 'i' } },
          ...(matchedProductIds.length > 0 ? [{ _id: { $in: matchedProductIds } }] : []),
        ],
      });
    }
    if (lowStock === 'true') {
      andClauses.push({ $expr: { $lte: ['$currentStock', '$reorderLevel'] } });
    }

    const query: any = { businessId, type: 'product', isActive: true, ...(andClauses.length ? { $and: andClauses } : {}) };

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const [rawInventory, total] = await Promise.all([
      Product.find(query).sort({ name: 1 }).skip(skip).limit(parseInt(limit)).lean(),
      Product.countDocuments(query),
    ]);

    const productIds = rawInventory.map((p: any) => p._id);
    const activeBatches = productIds.length
      ? await Batch.find({
          businessId,
          productId: { $in: productIds },
          isActive: true,
          ...batchStockClause,
        })
          .sort({ createdAt: 1 })
          .lean()
      : [];

    const batchesByProduct = new Map<string, any[]>();
    for (const b of activeBatches as any[]) {
      const pid = String(b.productId);
      const list = batchesByProduct.get(pid) || [];
      list.push(b);
      batchesByProduct.set(pid, list);
    }

    const inventory = rawInventory.map((p: any) => ({
      ...p,
      availableBatches: (batchesByProduct.get(String(p._id)) || []).map((b: any) => ({
        ...b,
        unitCostRate: Number(b.purchaseRate || 0) > 0 ? Number(b.purchaseRate) : Number(p.purchasePrice || 0),
        batchStockValue:
          Math.round(
            Number(b.currentStock || 0) *
              (Number(b.purchaseRate || 0) > 0 ? Number(b.purchaseRate) : Number(p.purchasePrice || 0)) *
              100
          ) / 100,
      })),
    }));

    // Calculate total stock value using batch-level purchaseRate where available, falling back to product.purchasePrice
    const allInStockProducts = await Product.find(
      { businessId, type: 'product', isActive: true, ...activeStockFilter },
      'currentStock purchasePrice reorderLevel',
    ).lean();
    const allInStockProductIds = allInStockProducts.map((p: any) => p._id);
    const allPosBatches = allInStockProductIds.length
      ? await Batch.find({
          businessId,
          productId: { $in: allInStockProductIds },
          isActive: true,
          currentStock: { $gt: MIN_POSITIVE_STOCK },
        })
          .select('productId currentStock purchaseRate')
          .lean()
      : [];

    const batchValByProd = new Map<string, { qtySum: number; valSum: number }>();
    for (const b of allPosBatches as any[]) {
      const pid = String(b.productId);
      const cur = batchValByProd.get(pid) || { qtySum: 0, valSum: 0 };
      const bQty = Number(b.currentStock || 0);
      const bRate = Number(b.purchaseRate || 0);
      cur.qtySum += bQty;
      cur.valSum += bQty * bRate;
      batchValByProd.set(pid, cur);
    }

    const totalStockValue = allInStockProducts.reduce((sum, p: any) => {
      const pid = String(p._id);
      const bInfo = batchValByProd.get(pid);
      if (bInfo && bInfo.qtySum > MIN_POSITIVE_STOCK) {
        const prodBatches = allPosBatches.filter((b: any) => String(b.productId) === pid);
        const batchSum = prodBatches.reduce((bs, b: any) => {
          const rate = Number(b.purchaseRate || 0) > 0 ? Number(b.purchaseRate) : Number(p.purchasePrice || 0);
          return bs + Number(b.currentStock || 0) * rate;
        }, 0);
        return sum + batchSum;
      }
      return sum + (Number(p.currentStock || 0) * Number(p.purchasePrice || 0));
    }, 0);
    const lowStockCount = allInStockProducts.filter((p: any) => p.currentStock <= (p.reorderLevel || 0)).length;

    res.json({
      inventory,
      total,
      totalStockValue: Math.round(totalStockValue * 100) / 100,
      lowStockCount,
      page: parseInt(page),
      pages: Math.ceil(total / parseInt(limit)),
    });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// POST /api/v1/inventory/adjust
export const adjustInventory = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const {
      productId,
      type,
      quantity,
      reason,
      notes,
      batchId,
      batchNo,
      location,
      rack,
      shadeNo,
      designNo,
      shadeCode,
      purchaseRate,
    } = req.body;
    if (!productId || !type || !quantity || !reason) {
      res.status(400).json({ message: 'Missing required fields' });
      return;
    }

    const qty = Number(quantity);
    if (isNaN(qty) || qty <= 0) {
      res.status(400).json({ message: 'Quantity must be greater than 0' });
      return;
    }

    const businessId = req.user!.businessId;
    const incValue = type === 'add' ? qty : -qty;

    const result = await runWithTransactionFallback(async (session) => {
      const allowNegative = await isNegativeStockAllowed(businessId, session);
      const productQuery = Product.findOne({ _id: productId, businessId });
      if (session) productQuery.session(session);
      const product = await productQuery;
      if (!product) throw new InventoryValidationError('Product not found', 404);

      let resolvedBatch: any = null;

      if (type === 'subtract') {
        const hasBatchInput = Boolean(batchId || (batchNo && String(batchNo).trim()));
        if (hasBatchInput || (product.enableTracking && await hasPositiveBatches(businessId, productId, session))) {
          const bDoc = await resolveStrictExistingBatch({
            businessId,
            productId,
            batchId,
            batchNo,
            shadeNo,
            session,
          });
          resolvedBatch = await atomicAdjustBatchStock({
            businessId,
            productId,
            batchId: bDoc._id,
            delta: incValue,
            unit: product.unit || 'Meter',
            allowNegative,
            session,
          });
        }
      } else if (type === 'add') {
        const cleanBatchNo = String(batchNo || '').trim();
        const shouldUseBatch = Boolean(batchId || (cleanBatchNo && cleanBatchNo !== '-') || product.enableTracking);
        if (shouldUseBatch) {
          if (batchId) {
            const bDoc = await resolveStrictExistingBatch({
              businessId,
              productId,
              batchId,
              batchNo,
              shadeNo,
              session,
            });
            resolvedBatch = await atomicAdjustBatchStock({
              businessId,
              productId,
              batchId: bDoc._id,
              delta: incValue,
              unit: product.unit || 'Meter',
              allowNegative: true,
              session,
            });
          } else {
            const targetBatchNo = (cleanBatchNo && cleanBatchNo !== '-')
              ? cleanBatchNo
              : await generateAutoBatchCode(businessId, productId, new Date(), session);
            const cleanShadeNo = String(shadeNo || '').trim();
            const rateVal = purchaseRate !== undefined && purchaseRate !== ''
              ? Math.max(0, Number(purchaseRate) || 0)
              : Math.max(0, Number(product.purchasePrice) || 0);

            const batchSet: any = { isActive: true };
            if (location) batchSet.location = String(location).trim();
            if (rack) batchSet.rack = String(rack).trim();
            if (designNo) batchSet.designNo = String(designNo).trim();
            if (shadeCode) batchSet.shadeCode = String(shadeCode).trim();

            let existing = await Batch.findOne({ businessId, productId, batchNo: targetBatchNo, shadeNo: cleanShadeNo }).session(session || null);
            if (!existing) {
              existing = await Batch.findOne({ businessId, productId, batchNo: targetBatchNo }).session(session || null);
            }

            if (existing) {
              resolvedBatch = await Batch.findByIdAndUpdate(
                existing._id,
                {
                  $inc: { currentStock: qty },
                  ...(Object.keys(batchSet).length > 0 ? { $set: batchSet } : {}),
                },
                { new: true, session: session || undefined }
              );
            } else {
              const [createdBatch] = await Batch.create(
                [{
                  businessId,
                  productId,
                  batchNo: targetBatchNo,
                  shadeNo: cleanShadeNo,
                  designNo: designNo ? String(designNo).trim() : (product.designNo || ''),
                  shadeCode: shadeCode ? String(shadeCode).trim() : (product.shadeCode || ''),
                  rack: rack ? String(rack).trim() : '',
                  location: location ? String(location).trim() : (product.location || ''),
                  purchaseRate: rateVal,
                  mrp: product.mrp ?? product.sellingPrice ?? 0,
                  salePrice: product.sellingPrice ?? 0,
                  currentStock: qty,
                  originalQty: qty,
                  isActive: true,
                }],
                session ? { session } : undefined
              );
              resolvedBatch = createdBatch;
            }
          }
        }
      }

      const updatedProduct = await atomicAdjustProductStock({
        businessId,
        productId,
        delta: incValue,
        allowNegative: type === 'add' ? true : allowNegative,
        session,
      });

      if (location && !resolvedBatch && updatedProduct) {
        await Product.updateOne(
          { _id: updatedProduct._id },
          { $set: { location: String(location).trim() } },
          session ? { session } : undefined
        );
      }

      if (resolvedBatch) {
        await BatchLog.create(
          [{
            businessId,
            batchId: resolvedBatch._id,
            productId,
            action: type === 'add' ? 'STOCK_IN' : 'STOCK_OUT',
            quantityChanged: incValue,
            currentStock: resolvedBatch.currentStock,
            documentType: 'Adjustment',
            documentNumber: `ADJ-${reason}`,
            userId: req.user!.userId,
          }],
          session ? { session } : undefined
        );
      }

      const [adjustment] = await InventoryAdjustment.create(
        [{
          businessId,
          productId,
          type,
          quantity: qty,
          batchId: resolvedBatch?._id,
          batchNo: resolvedBatch?.batchNo || batchNo?.trim() || undefined,
          reason,
          notes,
          createdBy: req.user!.userId,
        }],
        session ? { session } : undefined
      );

      return { product: updatedProduct, adjustment, batch: resolvedBatch };
    });

    res.status(201).json({ message: 'Inventory adjusted successfully', ...result });
  } catch (e: any) {
    const code = e instanceof InventoryValidationError ? e.statusCode : 500;
    res.status(code).json({ message: e.message });
  }
};


// GET /api/v1/inventory/adjustments
export const getAdjustments = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const adjustments = await InventoryAdjustment.find({ businessId })
      .populate('productId', 'name sku unit')
      .populate('createdBy', 'name')
      .sort({ createdAt: -1 })
      .limit(100);
    res.json({ adjustments });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// POST /api/v1/inventory/auto-sequence
export const autoSequenceBatches = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { items } = req.body; // Array of { productId, quantity }
    const businessId = req.user!.businessId;

    const business = await Business.findById(businessId);
    const strategy = business?.inventorySequencing || 'FIFO';

    const result = [];
    
    for (const item of items) {
      let remainingQty = Number(item.quantity);
      const allocatedBatches = [];

      // Sort criteria based on strategy
      let sortCriteria: any = { createdAt: 1 }; // Default FIFO
      if (strategy === 'FEFO') sortCriteria = { expiryDate: 1, createdAt: 1 };
      else if (strategy === 'LIFO') sortCriteria = { createdAt: -1 };

      const batches = await Batch.find({ 
        businessId, 
        productId: item.productId, 
        currentStock: { $gt: 0 }, 
        isActive: true,
        qualityStatus: { $ne: 'Failed' }
      }).sort(sortCriteria);

      for (const batch of batches) {
        if (remainingQty <= 0) break;

        const allocQty = Math.min(batch.currentStock, remainingQty);
        allocatedBatches.push({
          batchId: batch._id,
          batchNo: batch.batchNo,
          allocatedQuantity: allocQty,
          purchaseRate: batch.purchaseRate || 0,
          mrp: batch.mrp,
          salePrice: batch.salePrice,
          salePrice2: batch.salePrice2 || 0,
          salePrice3: batch.salePrice3 || 0,
          shadeNo: batch.shadeNo || '',
          designNo: batch.designNo || '',
          shadeCode: batch.shadeCode || '',
          rack: batch.rack || '',
          location: batch.location || '',
          qualityStatus: batch.qualityStatus
        });
        remainingQty -= allocQty;
      }

      result.push({
        productId: item.productId,
        requestedQuantity: item.quantity,
        unfulfilledQuantity: remainingQty,
        allocatedBatches
      });
    }

    res.json({ strategy, allocations: result });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// GET /api/v1/inventory/batch-alerts
export const getBatchAlerts = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    
    // 1. Expiring within 30 days
    const thirtyDaysFromNow = new Date();
    thirtyDaysFromNow.setDate(thirtyDaysFromNow.getDate() + 30);
    
    const expiringBatches = await Batch.find({
      businessId,
      isActive: true,
      currentStock: { $gt: 0 },
      expiryDate: { $lte: thirtyDaysFromNow }
    }).populate('productId', 'name sku designNo shadeCode location').sort({ expiryDate: 1 });

    // 2. Low stock (<= 5)
    const lowStockBatches = await Batch.find({
      businessId,
      isActive: true,
      currentStock: { $gt: 0, $lte: 5 }
    }).populate('productId', 'name sku designNo shadeCode location').sort({ currentStock: 1 });

    // 3. Failed quality
    const failedBatches = await Batch.find({
      businessId,
      isActive: true,
      currentStock: { $gt: 0 },
      qualityStatus: 'Failed'
    }).populate('productId', 'name sku designNo shadeCode location');

    res.json({
      expiringBatches,
      lowStockBatches,
      failedBatches
    });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// GET /api/v1/inventory/batch-logs
export const getBatchLogs = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { batchNo, productId, documentType } = req.query;
    const query: any = { businessId: req.user!.businessId };
    
    if (batchNo) query.batchNo = { $regex: batchNo, $options: 'i' };
    if (productId) query.productId = productId;
    if (documentType) query.documentType = documentType;

    const logs = await BatchLog.find(query)
      .populate('productId', 'name unit designNo shadeCode location')
      .populate('batchId', 'batchNo shadeNo designNo shadeCode rack location')
      .populate('userId', 'name')
      .sort({ createdAt: -1 })
      .limit(500);
      
    res.json({ logs });
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
};

// GET /api/v1/inventory/batches
export const listBatches = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const { search, productId, includeEmpty } = req.query as any;

    const query: any = { businessId, isActive: true };
    if (includeEmpty !== 'true') {
      query.currentStock = { $gt: MIN_POSITIVE_STOCK };
    }
    if (productId) query.productId = productId;

    const batches = await Batch.find(query)
      .populate('productId', 'name sku unit designNo shadeCode location')
      .sort({ createdAt: -1 })
      .limit(500)
      .lean();

    // If search is provided, filter by product name, batch number, shade, design, colour, rack, location
    let filtered = batches;
    if (search) {
      const regex = new RegExp(search, 'i');
      filtered = batches.filter((b: any) =>
        regex.test(b.batchNo || '') ||
        regex.test(b.shadeNo || '') ||
        regex.test(b.designNo || '') ||
        regex.test(b.shadeCode || '') ||
        regex.test(b.rack || '') ||
        regex.test(b.location || '') ||
        regex.test(b.productId?.name || '') ||
        regex.test(b.productId?.sku || '') ||
        regex.test(b.productId?.designNo || '') ||
        regex.test(b.productId?.shadeCode || '')
      );
    }

    res.json({ batches: filtered });
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
};

// POST /api/v1/inventory/batches
export const saveBatch = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const {
      productId,
      batchNo,
      quantity,
      purchaseRate,
      salePrice,
      salePrice2,
      salePrice3,
      manufacturingDate,
      expiryDate,
      mrp,
      box,
      rack,
      location,
      shadeNo,
      designNo,
      shadeCode,
      colourShadeCode,
    } = req.body;
    const businessId = req.user!.businessId;

    if (!productId) {
      res.status(400).json({ message: 'Product is required' });
      return;
    }

    const qty = Number(quantity) || 0;
    if (qty < 0) {
      res.status(400).json({ message: 'Batch quantity cannot be negative' });
      return;
    }
    if (purchaseRate !== undefined && purchaseRate !== '' && Number(purchaseRate) < 0) {
      res.status(400).json({ message: 'Unit cost rate cannot be negative' });
      return;
    }

    // Verify product exists
    const product = await Product.findOne({ _id: productId, businessId });
    if (!product) {
      res.status(404).json({ message: 'Product not found' });
      return;
    }

    let cleanBatchNo = String(batchNo || '').trim();
    if (!cleanBatchNo || cleanBatchNo === '-') {
      cleanBatchNo = await generateAutoBatchCode(businessId, productId, manufacturingDate || new Date());
    }

    const cleanShadeNo = String(shadeNo || '').trim();
    const resolvedShadeCode = shadeCode !== undefined ? shadeCode : colourShadeCode;
    const effectiveRate = purchaseRate !== undefined && purchaseRate !== ''
      ? Math.max(0, Number(purchaseRate) || 0)
      : Math.max(0, Number(product.purchasePrice) || 0);

    const updateDoc: any = {
      $set: {
        mrp: Number(mrp) || Number(salePrice) || 0,
        salePrice: Number(salePrice) || 0,
        purchaseRate: effectiveRate,
        shadeNo: cleanShadeNo,
        isActive: true,
      }
    };

    if (salePrice2 !== undefined) updateDoc.$set.salePrice2 = Number(salePrice2) || 0;
    if (salePrice3 !== undefined) updateDoc.$set.salePrice3 = Number(salePrice3) || 0;
    if (box !== undefined) updateDoc.$set.box = String(box).trim();
    if (rack !== undefined) updateDoc.$set.rack = String(rack).trim();
    if (location !== undefined) updateDoc.$set.location = String(location).trim();
    if (designNo !== undefined) updateDoc.$set.designNo = String(designNo).trim();
    if (resolvedShadeCode !== undefined) updateDoc.$set.shadeCode = String(resolvedShadeCode).trim();
    if (manufacturingDate) updateDoc.$set.manufacturingDate = new Date(manufacturingDate);
    if (expiryDate) updateDoc.$set.expiryDate = new Date(expiryDate);

    // Check if batch already exists on (businessId, productId, batchNo, shadeNo) or legacy (businessId, productId, batchNo)
    let existingBatch = await Batch.findOne({ businessId, productId, batchNo: cleanBatchNo, shadeNo: cleanShadeNo });
    if (!existingBatch) {
      existingBatch = await Batch.findOne({ businessId, productId, batchNo: cleanBatchNo });
    }

    if (existingBatch) {
      if (qty > 0) updateDoc.$inc = { currentStock: qty };
      const updatedBatch = await Batch.findByIdAndUpdate(existingBatch._id, updateDoc, { new: true });

      if (qty > 0) {
        await Product.findByIdAndUpdate(productId, { $inc: { currentStock: qty } });
      }

      if (updatedBatch && qty > 0) {
        await BatchLog.create({
          businessId,
          batchId: updatedBatch._id,
          productId,
          action: 'STOCK_IN',
          quantityChanged: qty,
          currentStock: updatedBatch.currentStock,
          documentType: 'Manual',
          documentNumber: `BATCH-${cleanBatchNo}`,
          userId: req.user!.userId,
        });
      }

      res.json({ message: 'Batch updated', batch: updatedBatch });
    } else {
      const newBatch = await Batch.create({
        businessId,
        productId,
        batchNo: cleanBatchNo,
        purchaseRate: effectiveRate,
        mrp: Number(mrp) || Number(salePrice) || 0,
        salePrice: Number(salePrice) || 0,
        salePrice2: Number(salePrice2) || 0,
        salePrice3: Number(salePrice3) || 0,
        box: box !== undefined ? String(box).trim() : '',
        rack: rack !== undefined ? String(rack).trim() : '',
        location: location !== undefined ? String(location).trim() : (product.location || ''),
        shadeNo: cleanShadeNo,
        designNo: designNo !== undefined ? String(designNo).trim() : (product.designNo || ''),
        shadeCode: resolvedShadeCode !== undefined ? String(resolvedShadeCode).trim() : (product.shadeCode || ''),
        currentStock: qty,
        originalQty: qty,
        manufacturingDate: manufacturingDate ? new Date(manufacturingDate) : undefined,
        expiryDate: expiryDate ? new Date(expiryDate) : undefined,
        isActive: true,
      });

      if (qty > 0) {
        await Product.findByIdAndUpdate(productId, { $inc: { currentStock: qty } });
      }

      if (qty > 0) {
        await BatchLog.create({
          businessId,
          batchId: newBatch._id,
          productId,
          action: 'STOCK_IN',
          quantityChanged: qty,
          currentStock: newBatch.currentStock,
          documentType: 'Manual',
          documentNumber: `BATCH-${cleanBatchNo}`,
          userId: req.user!.userId,
        });
      }

      res.status(201).json({ message: 'Batch created', batch: newBatch });
    }
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
};

// POST /api/v1/inventory/batches/:id/cut
// Splits/transfers a quantity from parent roll batch into a CUT batch and/or records Dead Wastage atomically while preserving unit_cost_rate (purchaseRate)
export const cutOrSplitBatch = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const {
      mode = 'cut',
      quantity,
      cutQty: rawCutQty,
      reusableQty: rawReusableQty,
      deadQty: rawDeadQty,
      targetBatchNo,
      cutBatchNo,
      shadeNo,
      rack,
      location = 'CUT',
      date,
      karigar,
      reason,
      notes,
      unit: requestedUnit,
    } = req.body;
    const businessId = req.user!.businessId;
    const opMode: 'cut' | 'split' | 'dead' =
      mode === 'split' || mode === 'dead' ? mode : 'cut';

    const round3 = (n: number) => Math.round((Number(n) || 0) * 1000) / 1000;
    const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

    // Resolve reusable & dead quantities cleanly (supporting legacy { quantity / cutQty } and 3-mode { reusableQty, deadQty })
    const legacyQty = Number(quantity ?? rawCutQty ?? 0);
    const parsedReusable =
      opMode === 'dead'
        ? 0
        : rawReusableQty !== undefined
        ? round3(Math.max(0, Number(rawReusableQty) || 0))
        : round3(Math.max(0, legacyQty || 0));
    const parsedDead =
      opMode === 'cut'
        ? 0
        : round3(Math.max(0, Number(rawDeadQty ?? (opMode === 'dead' ? legacyQty : 0)) || 0));

    if (opMode === 'cut' && (!Number.isFinite(parsedReusable) || parsedReusable <= 0)) {
      res.status(400).json({ message: 'Cut/transfer quantity must be greater than 0' });
      return;
    }
    if (opMode === 'dead' && (!Number.isFinite(parsedDead) || parsedDead <= 0)) {
      res.status(400).json({ message: 'Dead Wastage quantity must be greater than 0' });
      return;
    }
    const totalDeducted = round3(parsedReusable + parsedDead);
    if (!Number.isFinite(totalDeducted) || totalDeducted <= 0) {
      res.status(400).json({ message: 'Cut/transfer quantity must be greater than 0' });
      return;
    }

    const resolvedTargetBatchNo = targetBatchNo ?? cutBatchNo;
    const wReason: WastageReason = WASTAGE_REASONS.includes(reason) ? reason : 'Cutting Margin';
    const userDoc = await User.findById(req.user!.userId).select('name').lean();
    const resolvedStaff = String(karigar || userDoc?.name || 'Staff').trim();
    const entryDate = date ? new Date(date) : new Date();

    const result = await runWithTransactionFallback(async (session) => {
      const parentQ = Batch.findOne({ _id: id, businessId, isActive: true });
      if (session) parentQ.session(session);
      const parent = await parentQ;
      if (!parent) throw new InventoryValidationError('Parent batch not found', 404);

      const prodQ = Product.findById(parent.productId).select('name unit purchasePrice');
      if (session) prodQ.session(session);
      const prod: any = await prodQ.lean();
      const unit = String(requestedUnit || prod?.unit || 'Meter');

      if (Number(parent.currentStock || 0) + MIN_POSITIVE_STOCK < totalDeducted) {
        throw new InventoryValidationError(formatInsufficientBatchError(parent.currentStock || 0, prod?.unit || unit));
      }

      const inheritedRate =
        Number(parent.purchaseRate || 0) > 0
          ? Number(parent.purchaseRate)
          : Math.max(0, Number(prod?.purchasePrice || 0));

      // Deduct total (reusable + dead) from parent batch atomically
      const updatedParent = await atomicAdjustBatchStock({
        businessId,
        productId: parent.productId,
        batchId: parent._id,
        delta: -totalDeducted,
        unit: prod?.unit || unit,
        allowNegative: false,
        session,
      });

      const cutNumber = `CUT-${parent.batchNo}`;
      let cutBatch: any = null;
      const wastageEntries: any[] = [];

      // Reusable Cut-Piece -> Create / Increment Target CUT Batch
      if (parsedReusable > 0) {
        const desiredCutNo = String(resolvedTargetBatchNo || '').trim() || `${parent.batchNo}-CUT`;
        const shadeNoClean =
          shadeNo !== undefined ? String(shadeNo || '').trim() : String(parent.shadeNo || '').trim();
        cutBatch = await Batch.findOne({
          businessId,
          productId: parent.productId,
          batchNo: desiredCutNo,
          shadeNo: shadeNoClean,
        }).session(session || null);

        if (cutBatch) {
          cutBatch = await Batch.findByIdAndUpdate(
            cutBatch._id,
            {
              $inc: { currentStock: parsedReusable },
              $set: {
                purchaseRate: inheritedRate,
                parentBatchId: parent._id,
                parentBatchNo: parent.batchNo,
                location: String(location || 'CUT').trim(),
                ...(rack !== undefined ? { rack: String(rack).trim() } : {}),
                isActive: true,
              },
            },
            { new: true, session: session || undefined }
          );
        } else {
          const [created] = await Batch.create(
            [
              {
                businessId,
                productId: parent.productId,
                purchaseBillId: parent.purchaseBillId,
                batchNo: desiredCutNo,
                shadeNo: shadeNoClean,
                designNo: parent.designNo || '',
                shadeCode: parent.shadeCode || '',
                rack: rack !== undefined ? String(rack).trim() : parent.rack || 'CUT',
                location: String(location || 'CUT').trim(),
                purchaseRate: inheritedRate,
                parentBatchId: parent._id,
                parentBatchNo: parent.batchNo,
                originalQty: parsedReusable,
                currentStock: parsedReusable,
                mrp: parent.mrp,
                salePrice: parent.salePrice,
                salePrice2: parent.salePrice2,
                salePrice3: parent.salePrice3,
                minSalePrice: parent.minSalePrice,
                supplierId: parent.supplierId,
                supplierName: parent.supplierName,
                manufacturingDate: parent.manufacturingDate,
                expiryDate: parent.expiryDate,
                qualityStatus: parent.qualityStatus || 'Passed',
                isActive: true,
              },
            ],
            session ? { session } : undefined
          );
          cutBatch = created;
        }

        await BatchLog.create(
          [
            {
              businessId,
              batchId: parent._id,
              productId: parent.productId,
              action: 'STOCK_OUT',
              quantityChanged: -parsedReusable,
              currentStock: updatedParent?.currentStock ?? 0,
              documentType: 'Adjustment',
              documentNumber: cutNumber,
              userId: req.user!.userId,
              notes: notes || `Cut/transferred ${parsedReusable} ${unit} to ${desiredCutNo} @ ₹${inheritedRate}`,
            },
            {
              businessId,
              batchId: cutBatch._id,
              productId: parent.productId,
              action: 'STOCK_IN',
              quantityChanged: parsedReusable,
              currentStock: cutBatch.currentStock,
              documentType: 'Adjustment',
              documentNumber: cutNumber,
              userId: req.user!.userId,
              notes: notes || `Cut/received ${parsedReusable} ${unit} from ${parent.batchNo} @ ₹${inheritedRate}`,
            },
          ],
          session ? { session } : undefined
        );

        const [reusableLog] = await FabricWastage.create(
          [
            {
              businessId,
              date: entryDate,
              productId: parent.productId,
              fabricName: prod?.name || 'Item',
              unit,
              batchId: parent._id,
              batchNo: parent.batchNo,
              entryMode: 'manual',
              issuedQty: totalDeducted,
              billedQty: opMode === 'split' ? parsedDead : 0,
              wastageQty: parsedReusable,
              wastagePercent: totalDeducted > 0 ? round2((parsedReusable / totalDeducted) * 100) : 100,
              purchaseRate: inheritedRate,
              wastageLossValue: round2(parsedReusable * inheritedRate),
              reason: wReason,
              remarks: notes ? String(notes).trim() : `Converted to CUT batch ${desiredCutNo}`,
              staffId: req.user!.userId,
              staffName: resolvedStaff,
              wastageType: 'Reusable Cut-Piece',
              cutPieceCode: desiredCutNo,
              targetCutBatchId: cutBatch._id,
              storageLocation: String(location || rack || 'CUT').trim(),
              createdBy: req.user!.userId,
            },
          ],
          session ? { session } : undefined
        );
        wastageEntries.push(reusableLog);
      }

      // Dead Wastage -> Deduct Product stock + InventoryAdjustment + FabricWastage + BatchLog
      if (parsedDead > 0) {
        await atomicAdjustProductStock({
          businessId,
          productId: parent.productId,
          delta: -parsedDead,
          allowNegative: false,
          session,
        });

        await InventoryAdjustment.create(
          [
            {
              businessId,
              productId: parent.productId,
              batchId: parent._id,
              batchNo: parent.batchNo,
              type: 'subtract',
              quantity: parsedDead,
              reason: `Dead Wastage: ${wReason}`,
              notes: notes ? String(notes).trim() : `Karigar: ${resolvedStaff}`,
              createdBy: req.user!.userId,
            },
          ],
          session ? { session } : undefined
        );

        const [deadLog] = await FabricWastage.create(
          [
            {
              businessId,
              date: entryDate,
              productId: parent.productId,
              fabricName: prod?.name || 'Item',
              unit,
              batchId: parent._id,
              batchNo: parent.batchNo,
              entryMode: 'manual',
              issuedQty: totalDeducted,
              billedQty: opMode === 'split' ? parsedReusable : 0,
              wastageQty: parsedDead,
              wastagePercent: totalDeducted > 0 ? round2((parsedDead / totalDeducted) * 100) : 100,
              purchaseRate: inheritedRate,
              wastageLossValue: round2(parsedDead * inheritedRate),
              reason: wReason,
              remarks: notes ? String(notes).trim() : 'Dead wastage from Cut / Split Batch',
              staffId: req.user!.userId,
              staffName: resolvedStaff,
              wastageType: 'Dead Wastage',
              storageLocation: 'Scrap / Dead Wastage',
              createdBy: req.user!.userId,
            },
          ],
          session ? { session } : undefined
        );
        wastageEntries.push(deadLog);

        await BatchLog.create(
          [
            {
              businessId,
              batchId: parent._id,
              productId: parent.productId,
              action: 'ADJUSTMENT',
              quantityChanged: -parsedDead,
              currentStock: updatedParent?.currentStock ?? 0,
              documentType: 'Adjustment',
              documentId: deadLog._id,
              documentNumber: `WST-${parent.batchNo}`,
              userId: req.user!.userId,
              notes: `Dead Wastage (${wReason}) — ${parsedDead} ${unit}${notes ? ` • ${notes}` : ''}`,
            },
          ],
          session ? { session } : undefined
        );
      }

      return { parentBatch: updatedParent, cutBatch, wastageEntries };
    });

    res.status(201).json({
      message:
        opMode === 'dead'
          ? 'Dead wastage recorded & inventory updated atomically'
          : opMode === 'split'
          ? 'Batch split into CUT batch & dead wastage recorded atomically'
          : 'Batch cut/transferred cleanly with preserved cost rate',
      ...result,
    });
  } catch (e: any) {
    const code = e instanceof InventoryValidationError ? e.statusCode : 500;
    res.status(code).json({ message: e.message });
  }
};

// PUT /api/v1/inventory/batches/:id
export const updateBatch = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const businessId = req.user!.businessId;
    const {
      batchNo,
      salePrice,
      salePrice2,
      salePrice3,
      mrp,
      box,
      rack,
      location,
      shadeNo,
      designNo,
      shadeCode,
      colourShadeCode,
      manufacturingDate,
      expiryDate,
    } = req.body;

    const batch = await Batch.findOne({ _id: id, businessId });
    if (!batch) { res.status(404).json({ message: 'Batch not found' }); return; }

    const resolvedShadeCode = shadeCode !== undefined ? shadeCode : colourShadeCode;

    const updateFields: any = {};
    if (batchNo !== undefined) updateFields.batchNo = batchNo.trim();
    if (salePrice !== undefined) updateFields.salePrice = Number(salePrice) || 0;
    if (salePrice2 !== undefined) updateFields.salePrice2 = Number(salePrice2) || 0;
    if (salePrice3 !== undefined) updateFields.salePrice3 = Number(salePrice3) || 0;
    if (mrp !== undefined) updateFields.mrp = Number(mrp) || 0;
    if (box !== undefined) updateFields.box = String(box).trim();
    if (rack !== undefined) updateFields.rack = String(rack).trim();
    if (location !== undefined) updateFields.location = String(location).trim();
    if (shadeNo !== undefined) updateFields.shadeNo = String(shadeNo).trim();
    if (designNo !== undefined) updateFields.designNo = String(designNo).trim();
    if (resolvedShadeCode !== undefined) updateFields.shadeCode = String(resolvedShadeCode).trim();
    if (manufacturingDate !== undefined) updateFields.manufacturingDate = manufacturingDate ? new Date(manufacturingDate) : null;
    if (expiryDate !== undefined) updateFields.expiryDate = expiryDate ? new Date(expiryDate) : null;

    const updated = await Batch.findByIdAndUpdate(id, { $set: updateFields }, { new: true })
      .populate('productId', 'name sku unit designNo shadeCode location');

    res.json({ message: 'Batch updated successfully', batch: updated });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// DELETE /api/v1/inventory/batches/:id
export const deleteBatch = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const businessId = req.user!.businessId;

    const batch = await Batch.findOne({ _id: id, businessId });
    if (!batch) {
      res.status(404).json({ message: 'Batch not found' });
      return;
    }

    // Deduct the batch's current stock from the product total
    if (batch.currentStock > 0) {
      await Product.findByIdAndUpdate(batch.productId, {
        $inc: { currentStock: -batch.currentStock },
      });
    }

    await Batch.findByIdAndDelete(id);

    res.json({ message: 'Batch deleted successfully' });
  } catch (e: any) {
    res.status(500).json({ message: e.message });
  }
};

// POST /api/v1/inventory/bulk-import
export const bulkImportInventory = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { records } = req.body;
    if (!Array.isArray(records) || records.length === 0) {
      res.status(400).json({ message: 'records array is required' });
      return;
    }

    const businessId = req.user!.businessId;
    let createdProducts = 0;
    let updatedProducts = 0;
    let createdBatches = 0;
    let updatedBatches = 0;
    const errors: string[] = [];

    for (const row of records) {
      try {
        // --- Find or create product ---
        const sku = (row.SKU || row.sku || '').trim();
        const name = (row.Name || row.name || '').trim();
        if (!name) { errors.push(`Skipped row: Name is required`); continue; }

        let product: any = null;
        if (sku) {
          product = await Product.findOne({ businessId, sku, isActive: true });
        }
        if (!product) {
          product = await Product.findOne({ businessId, name, isActive: true });
        }

        const productData: any = {
          name,
          printName: row['Print Name'] || row.printName || '',
          sku: sku || undefined,
          category: row.Category || row.category || '',
          group: row.Group || row.group || '',
          brand: row.Brand || row.brand || '',
          unit: row.Unit || row.unit || 'Nos',
          secondaryUnit: row['Secondary Unit'] || row.secondaryUnit || '',
          conversionRate: parseFloat(row['Conversion Rate'] || row.conversionRate || '1') || 1,
          sellingPrice: parseFloat(row['Selling Price'] || row.sellingPrice || '0') || 0,
          purchasePrice: parseFloat(row['Purchase Price'] || row.purchasePrice || '0') || 0,
          mrp: parseFloat(row['MRP'] || row.mrp || '0') || 0,
          saleDiscount: parseFloat(row['Sale Discount'] || row.saleDiscount || '0') || 0,
          saleDiscountType: (row['Discount Type'] || row.saleDiscountType || 'percentage').toLowerCase(),
          gstRate: parseFloat(row['GST %'] || row.gstRate || '0') || 0,
          hsnCode: row['HSN Code'] || row.hsnCode || '',
          location: row['Location'] || row.location || '',
          reorderLevel: parseFloat(row['Reorder Level'] || row.reorderLevel || '5') || 5,
          lowLevelLimit: parseFloat(row['Low Level Limit'] || row.lowLevelLimit || '0') || 0,
        };

        const rawOpening = parseFloat(row['Stock'] || row.openingStock || '0') || 0;
        const batchStock = parseFloat(row['Batch Stock'] || row.batchStock || '0') || 0;
        if (rawOpening < 0 || batchStock < 0) {
          errors.push(`Skipped row (${name}): Opening or batch stock cannot be negative`);
          continue;
        }
        const batchNoRaw = (row['Batch No'] || row.batchNo || row['Batch Number'] || '').trim();
        const isTracked = String(row['Enable Tracking'] || row.enableTracking || '').toLowerCase() === 'true' || Boolean(product?.enableTracking);
        const batchNo = (batchNoRaw && batchNoRaw !== '-')
          ? batchNoRaw
          : (isTracked && batchStock > 0 && product?._id ? await generateAutoBatchCode(businessId, product._id) : '');
        const hasValidBatch = batchNo.length > 0;

        if (!product) {
          const openingStock = hasValidBatch ? 0 : rawOpening;
          const newProduct = await Product.create({
            ...productData,
            businessId,
            type: 'product',
            enableTracking: isTracked,
            openingStock,
            currentStock: openingStock,
            isActive: true,
          });
          product = newProduct;
          createdProducts++;
        } else {
          await Product.findByIdAndUpdate(product._id, productData);
          updatedProducts++;
        }

        // --- Handle batch ---
        if (hasValidBatch || (isTracked && batchStock > 0)) {
          const finalBatchNo = hasValidBatch ? batchNo : await generateAutoBatchCode(businessId, product._id);
          const bShadeNo = (row['Shade / Dye Lot No'] || row['Shade / Dye Lot No.'] || row.shadeNo || '').trim();
          const bDesignNo = (row['Design No'] || row['Design No.'] || row['Design No. (D.No.)'] || row.designNo || '').trim();
          const bShadeCode = (row['Colour / Shade Code'] || row['Shade Code'] || row.shadeCode || '').trim();
          const bRack = (row['Rack'] || row.rack || '').trim();
          const bLocation = (row['Batch Location'] || row['Location'] || row.location || '').trim();
          const bPurchaseRate = Math.max(0, parseFloat(row['Batch Purchase Rate'] || row['Purchase Price'] || row.purchasePrice || String(productData.purchasePrice || 0)) || 0);

          const batchUpdate: any = {
            $set: {
              purchaseRate: bPurchaseRate,
              salePrice: parseFloat(row['Batch Sale Price'] || row['Selling Price'] || row.sellingPrice || '0') || 0,
              mrp: parseFloat(row['Batch MRP'] || row['MRP'] || row.mrp || '0') || 0,
              shadeNo: bShadeNo,
              ...(bDesignNo ? { designNo: bDesignNo } : {}),
              ...(bShadeCode ? { shadeCode: bShadeCode } : {}),
              ...(bRack ? { rack: bRack } : {}),
              ...(bLocation ? { location: bLocation } : {}),
              isActive: true,
            }
          };
          const mfgDate = row['Mfg Date'] || row['Manufacturing Date'] || row.manufacturingDate || '';
          const expDate = row['Expiry Date'] || row.expiryDate || '';
          if (mfgDate) batchUpdate.$set.manufacturingDate = new Date(mfgDate);
          if (expDate) batchUpdate.$set.expiryDate = new Date(expDate);

          let existingBatch = await Batch.findOne({ businessId, productId: product._id, batchNo: finalBatchNo, shadeNo: bShadeNo });
          if (!existingBatch) {
            existingBatch = await Batch.findOne({ businessId, productId: product._id, batchNo: finalBatchNo });
          }
          if (existingBatch) {
            const diff = batchStock - existingBatch.currentStock;
            if (diff !== 0) batchUpdate.$inc = { currentStock: diff };
            await Batch.findByIdAndUpdate(existingBatch._id, batchUpdate, { new: true });
            if (diff !== 0) {
              await Product.findByIdAndUpdate(product._id, { $inc: { currentStock: diff } });
            }
            updatedBatches++;
          } else {
            await Batch.create({
              businessId,
              productId: product._id,
              batchNo: finalBatchNo,
              currentStock: batchStock,
              originalQty: batchStock,
              purchaseRate: bPurchaseRate,
              salePrice: parseFloat(row['Batch Sale Price'] || row['Selling Price'] || row.sellingPrice || '0') || 0,
              mrp: parseFloat(row['Batch MRP'] || row['MRP'] || row.mrp || '0') || 0,
              shadeNo: bShadeNo,
              designNo: bDesignNo || product.designNo || '',
              shadeCode: bShadeCode || product.shadeCode || '',
              rack: bRack,
              location: bLocation || product.location || '',
              manufacturingDate: mfgDate ? new Date(mfgDate) : undefined,
              expiryDate: expDate ? new Date(expDate) : undefined,
              isActive: true,
            });
            if (batchStock > 0) {
              await Product.findByIdAndUpdate(product._id, { $inc: { currentStock: batchStock } });
            }
            createdBatches++;
          }
        }
      } catch (rowErr: any) {
        errors.push(`Row error (${row.Name || row.name || 'unknown'}): ${rowErr.message}`);
      }
    }

    res.status(200).json({
      message: `Import complete. ${createdProducts} products created, ${updatedProducts} updated, ${createdBatches} batches created, ${updatedBatches} batches updated.`,
      createdProducts, updatedProducts, createdBatches, updatedBatches,
      errors: errors.slice(0, 20),
    });
  } catch (e: any) {
    res.status(500).json({ message: e.message });
  }
};
