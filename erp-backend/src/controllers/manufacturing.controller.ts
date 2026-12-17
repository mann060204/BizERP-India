import { Response } from 'express';
import mongoose from 'mongoose';
import { AuthRequest } from '../middlewares/auth.middleware';
import ManufacturingOrder from '../models/ManufacturingOrder.model';
import Product from '../models/Product.model';
import BOM from '../models/BOM.model';
import Batch from '../models/Batch.model';
import { convertToMainUnit, getEffectiveConversionRate } from '../utils/conversionUtils';

const generateMONumber = async (businessId: any, prefix = 'MFG') => {
  const count = await ManufacturingOrder.countDocuments({ businessId });
  return `${prefix}-${String(count + 1).padStart(4, '0')}`;
};

// ─── PREVIEW ──────────────────────────────────────────────────────────────────
// POST /manufacturing/preview
// Returns RM requirements + stock availability. NO DB write.
export const previewProduction = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const { productId, produceQty } = req.body;
    if (!productId || !produceQty || Number(produceQty) <= 0) {
      res.status(400).json({ message: 'productId and produceQty > 0 are required' });
      return;
    }
    const qty = Number(produceQty);
    const bom = await BOM.findOne({ businessId, productId, isActive: true });
    if (!bom || bom.components.length === 0) {
      res.status(400).json({ message: 'No active BOM found for this product. Create a BOM first.' });
      return;
    }

    const batchSize = bom.outputQuantity && bom.outputQuantity > 0 ? bom.outputQuantity : 1;
    const batchMultiplier = qty / batchSize;

    let allAvailable = true;
    const lines = await Promise.all(bom.components.map(async (comp) => {
      const prod = await Product.findOne({ _id: comp.productId, businessId });
      const rawRequired = comp.quantity * batchMultiplier;

      // Convert to main unit for stock comparison
      const unitSelected = comp.qtyUnitType === 'SECOND' ? (prod?.secondaryUnit || comp.unit) : (prod?.unit || comp.unit);
      let requiredInMainUnit = rawRequired;
      let convRate: number | null = null;
      try {
        if (comp.qtyUnitType === 'SECOND' && prod) {
          requiredInMainUnit = convertToMainUnit(rawRequired, unitSelected, prod);
          convRate = getEffectiveConversionRate(prod);
        }
      } catch { /* if no rate, show as-is */ }

      const available = prod?.currentStock ?? 0;
      const shortage = Math.max(0, requiredInMainUnit - available);
      if (shortage > 0) allAvailable = false;
      const amount = rawRequired * comp.costPerUnit;
      const rmBatches = await Batch.find({
        businessId,
        productId: comp.productId,
        isActive: true,
        currentStock: { $gt: 0 },
      })
        .select('batchNo shadeNo designNo shadeCode rack location currentStock')
        .lean();

      return {
        productId: comp.productId,
        productName: comp.productName,
        unit: prod?.unit || comp.unit,
        enteredUnit: unitSelected,
        qtyUnitType: comp.qtyUnitType || 'MAIN',
        qtyPerBatch: comp.quantity,
        qtyPerUnit: comp.quantity / batchSize,
        required: rawRequired,
        requiredInMainUnit,
        conversionRateUsed: convRate,
        available,
        shortage,
        rate: comp.costPerUnit,
        amount,
        ok: shortage === 0,
        availableBatches: rmBatches,
      };
    }));

    const materialCost = lines.reduce((acc, l) => acc + l.amount, 0);
    const laborCost = (bom.directLaborCost || 0) * batchMultiplier;
    const overheadCost = (bom.manufacturingOverhead || 0) * batchMultiplier;
    const totalCost = materialCost + laborCost + overheadCost;
    const costPerUnit = qty > 0 ? totalCost / qty : 0;

    res.json({
      bom: {
        _id: bom._id,
        bomNumber: bom.bomNumber,
        bomType: bom.bomType || (batchSize > 1 ? 'Batch' : 'Standard'),
        outputQuantity: batchSize,
        outputUnit: bom.outputUnit,
        directLaborCost: bom.directLaborCost,
        manufacturingOverhead: bom.manufacturingOverhead,
      },
      lines,
      materialCost,
      laborCost,
      overheadCost,
      totalCost,
      costPerUnit,
      batchMultiplier,
      allAvailable,
    });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// ─── CREATE DRAFT ─────────────────────────────────────────────────────────────
// POST /manufacturing
export const createDraftProduction = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const {
      productId,
      produceQty,
      notes,
      startDate,
      batchNoGenerated,
      batchShadeNo,
      batchDesignNo,
      batchShadeCode,
      batchRack,
      batchLocation,
      rawMaterialBatches,
    } = req.body;
    if (!productId || !produceQty || Number(produceQty) <= 0) {
      res.status(400).json({ message: 'productId and produceQty > 0 are required' });
      return;
    }
    const qty = Number(produceQty);
    const bom = await BOM.findOne({ businessId, productId, isActive: true });
    if (!bom || bom.components.length === 0) {
      res.status(400).json({ message: 'No active BOM found. Create a BOM first.' });
      return;
    }
    const fgProd = await Product.findOne({ _id: productId, businessId });
    if (!fgProd) { res.status(404).json({ message: 'Finished Good not found' }); return; }

    const batchSize = bom.outputQuantity && bom.outputQuantity > 0 ? bom.outputQuantity : 1;
    const batchMultiplier = qty / batchSize;

    // Fetch products so we can record the entered-unit label on the draft
    const rawMaterials = await Promise.all(bom.components.map(async (comp) => {
      const prod = await Product.findOne({ _id: comp.productId, businessId });
      // Determine the unit label that was selected in the BOM
      const enteredUnit = comp.qtyUnitType === 'SECOND'
        ? (prod?.secondaryUnit || comp.unit)
        : (prod?.unit || comp.unit);
      const scaledQty = comp.quantity * batchMultiplier;
      return {
        productId: comp.productId,
        productName: comp.productName,
        quantityRequired: scaledQty,
        quantityConsumed: 0,
        unit: prod?.unit || comp.unit,   // always store Main Unit here
        costPerUnit: comp.costPerUnit,
        totalCost: scaledQty * comp.costPerUnit,
        batchNo: rawMaterialBatches?.[String(comp.productId)] || undefined,
        enteredUnit,                     // unit label used in BOM entry
        // convertedQty populated at confirm time; null until then
        conversionRateUsed: prod?.conversionRate ?? undefined,
      };
    }));

    const scaledLabor = (bom.directLaborCost || 0) * batchMultiplier;
    const scaledOverhead = (bom.manufacturingOverhead || 0) * batchMultiplier;
    const totalEstimatedCost = rawMaterials.reduce((acc, r) => acc + r.totalCost, 0)
      + scaledLabor + scaledOverhead;

    const mo = new ManufacturingOrder({
      businessId, createdBy: req.user!.userId,
      orderNumber: await generateMONumber(businessId),
      bomId: bom._id, productId, productName: fgProd.name,
      quantityToProduce: qty,
      type: 'Direct', status: 'Pending',
      rawMaterials, notes,
      batchNoGenerated: batchNoGenerated ? String(batchNoGenerated).trim() : undefined,
      batchShadeNo: batchShadeNo ? String(batchShadeNo).trim() : undefined,
      batchDesignNo: batchDesignNo ? String(batchDesignNo).trim() : undefined,
      batchShadeCode: batchShadeCode ? String(batchShadeCode).trim() : undefined,
      batchRack: batchRack ? String(batchRack).trim() : undefined,
      batchLocation: batchLocation ? String(batchLocation).trim() : undefined,
      startDate: startDate || new Date(),
      estimatedLaborCost: scaledLabor,
      estimatedOverhead: scaledOverhead,
      totalEstimatedCost,
      actualLaborCost: scaledLabor,
      actualOverhead: scaledOverhead,
    });
    await mo.save();
    res.status(201).json({ message: 'Production order created (Pending)', mo });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// ─── CONFIRM (Transactional) ───────────────────────────────────────────────────
// POST /manufacturing/:id/confirm
export const confirmProduction = async (req: AuthRequest, res: Response): Promise<void> => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const businessId = req.user!.businessId;
    const mo = await ManufacturingOrder.findOne({ _id: req.params.id, businessId }).session(session);
    if (!mo) { await session.abortTransaction(); res.status(404).json({ message: 'Order not found' }); return; }
    if (mo.status !== 'Pending') {
      await session.abortTransaction();
      res.status(400).json({ message: `Order is already ${mo.status}, cannot confirm` });
      return;
    }

    // Fetch fresh BOM
    const bom = await BOM.findOne({ businessId, productId: mo.productId, isActive: true }).session(session);
    if (!bom || bom.components.length === 0) {
      await session.abortTransaction();
      res.status(400).json({ message: 'BOM not found or has no components' });
      return;
    }

    const qty = mo.quantityToProduce;
    const batchSize = bom.outputQuantity && bom.outputQuantity > 0 ? bom.outputQuantity : 1;
    const batchMultiplier = qty / batchSize;

    // Step 1: VALIDATE all RM stock before any changes (with dual-unit conversion)
    const shortages: { productName: string; required: number; requiredInMainUnit: number; available: number; short: number }[] = [];
    for (const comp of bom.components) {
      const prod = await Product.findOne({ _id: comp.productId, businessId }).session(session);
      const rawRequired = comp.quantity * batchMultiplier;

      // Determine entered unit and convert to main unit for stock check
      const unitSelected = comp.qtyUnitType === 'SECOND'
        ? (prod?.secondaryUnit || comp.unit)
        : (prod?.unit || comp.unit);

      let requiredInMainUnit = rawRequired;
      try {
        if (comp.qtyUnitType === 'SECOND' && prod) {
          requiredInMainUnit = convertToMainUnit(rawRequired, unitSelected, prod);
        }
      } catch (convErr: any) {
        await session.abortTransaction();
        res.status(400).json({ message: convErr.message }); return;
      }

      const available = prod?.currentStock ?? 0;
      if (available < requiredInMainUnit) {
        shortages.push({ productName: comp.productName, required: rawRequired, requiredInMainUnit, available, short: requiredInMainUnit - available });
      }
    }
    if (shortages.length > 0) {
      await session.abortTransaction();
      res.status(422).json({ message: 'Insufficient stock for some raw materials', shortages });
      return;
    }

    // Step 2: Apply stock changes (deduct in Main Unit)
    const consumedLines = [];
    let totalActualCost = 0;

    const existingRmBatchMap = new Map<string, string>();
    for (const existingRm of mo.rawMaterials || []) {
      if (existingRm.batchNo) {
        existingRmBatchMap.set(String(existingRm.productId), existingRm.batchNo);
      }
    }

    for (const comp of bom.components) {
      const prod = await Product.findOne({ _id: comp.productId, businessId }).session(session);
      const rawRequired = comp.quantity * batchMultiplier;
      const selectedRmBatchNo = existingRmBatchMap.get(String(comp.productId));

      const unitSelected = comp.qtyUnitType === 'SECOND'
        ? (prod?.secondaryUnit || comp.unit)
        : (prod?.unit || comp.unit);

      let mainUnitQty = rawRequired;
      let convRate: number | null = null;
      if (comp.qtyUnitType === 'SECOND' && prod) {
        mainUnitQty = convertToMainUnit(rawRequired, unitSelected, prod);
        convRate = getEffectiveConversionRate(prod);
      }

      const amount = rawRequired * comp.costPerUnit;
      totalActualCost += amount;
      consumedLines.push({
        productId: comp.productId,
        productName: comp.productName,
        quantityRequired: rawRequired,       // entered qty (for display)
        quantityConsumed: rawRequired,       // entered qty
        unit: comp.unit,
        costPerUnit: comp.costPerUnit,
        totalCost: amount,
        batchNo: selectedRmBatchNo || undefined,
        enteredUnit: unitSelected,
        convertedQty: mainUnitQty,           // main unit qty (actual deduction)
        conversionRateUsed: convRate ?? undefined,
      });

      // Deduct in MAIN unit from stock
      await Product.findByIdAndUpdate(comp.productId, { $inc: { currentStock: -mainUnitQty } }, { session });
      if (selectedRmBatchNo) {
        await Batch.findOneAndUpdate(
          { businessId, productId: comp.productId, batchNo: selectedRmBatchNo },
          { $inc: { currentStock: -mainUnitQty } },
          { session }
        );
      }
    }

    // Add overhead/labor cost scaled by batchMultiplier
    const scaledLabor = (bom.directLaborCost || 0) * batchMultiplier;
    const scaledOverhead = (bom.manufacturingOverhead || 0) * batchMultiplier;
    totalActualCost += scaledLabor + scaledOverhead;

    // Add FG stock
    const fgProd = await Product.findByIdAndUpdate(
      mo.productId,
      { $inc: { currentStock: qty } },
      { new: true, session }
    );

    // If Finished Good batch metadata was provided, create/increment Batch record
    if (mo.batchNoGenerated && fgProd) {
      await Batch.findOneAndUpdate(
        { businessId, productId: mo.productId, batchNo: mo.batchNoGenerated },
        {
          $inc: { currentStock: qty },
          $set: {
            mrp: fgProd.mrp ?? fgProd.sellingPrice ?? 0,
            salePrice: fgProd.sellingPrice ?? 0,
            salePrice2: fgProd.sellingPrice2 ?? 0,
            salePrice3: fgProd.sellingPrice3 ?? 0,
            minSalePrice: fgProd.minSalePrice ?? 0,
            shadeNo: mo.batchShadeNo ?? (fgProd.shadeCode || ''),
            designNo: mo.batchDesignNo ?? (fgProd.designNo || ''),
            shadeCode: mo.batchShadeCode ?? (fgProd.shadeCode || ''),
            rack: mo.batchRack ?? '',
            location: mo.batchLocation ?? (fgProd.location || ''),
            isActive: true,
          },
        },
        { upsert: true, new: true, session }
      );
    }

    // Update MO
    mo.rawMaterials = consumedLines as any;
    mo.status = 'Completed';
    mo.endDate = new Date();
    mo.totalActualCost = totalActualCost;
    mo.actualLaborCost = scaledLabor;
    mo.actualOverhead = scaledOverhead;
    await mo.save({ session });

    await session.commitTransaction();
    res.json({ message: 'Production confirmed. Stock updated.', mo });
  } catch (e: any) {
    await session.abortTransaction();
    res.status(500).json({ message: e.message });
  } finally {
    session.endSession();
  }
};

// ─── CANCEL ────────────────────────────────────────────────────────────────────
// POST /manufacturing/:id/cancel
export const cancelProduction = async (req: AuthRequest, res: Response): Promise<void> => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const businessId = req.user!.businessId;
    const mo = await ManufacturingOrder.findOne({ _id: req.params.id, businessId }).session(session);
    if (!mo) { await session.abortTransaction(); res.status(404).json({ message: 'Order not found' }); return; }

    if (mo.status === 'Cancelled') {
      await session.abortTransaction(); res.status(400).json({ message: 'Already cancelled' }); return;
    }

    // Reverse stock only if it was Completed (stock was moved)
    if (mo.status === 'Completed') {
      // Restore RM stock
      // IMPORTANT: use convertedQty (main-unit qty actually deducted at confirm time).
      // Fall back to quantityConsumed for legacy single-unit orders where convertedQty was never set.
      for (const rm of mo.rawMaterials) {
        const qtyToRestore = rm.convertedQty ?? rm.quantityConsumed;
        await Product.findByIdAndUpdate(rm.productId, { $inc: { currentStock: qtyToRestore } }, { session });
        if (rm.batchNo) {
          await Batch.findOneAndUpdate(
            { businessId, productId: rm.productId, batchNo: rm.batchNo },
            { $inc: { currentStock: qtyToRestore } },
            { session }
          );
        }
      }
      // Deduct FG stock
      await Product.findByIdAndUpdate(mo.productId, { $inc: { currentStock: -mo.quantityToProduce } }, { session });
      if (mo.batchNoGenerated) {
        await Batch.findOneAndUpdate(
          { businessId, productId: mo.productId, batchNo: mo.batchNoGenerated },
          { $inc: { currentStock: -mo.quantityToProduce } },
          { session }
        );
      }
    }

    mo.status = 'Cancelled';
    await mo.save({ session });

    await session.commitTransaction();
    res.json({ message: 'Production cancelled. Stock reversed.', mo });
  } catch (e: any) {
    await session.abortTransaction();
    res.status(500).json({ message: e.message });
  } finally {
    session.endSession();
  }
};

// ─── GET ALL ───────────────────────────────────────────────────────────────────
export const getMOs = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const mos = await ManufacturingOrder.find({ businessId: req.user!.businessId }).sort({ createdAt: -1 });
    res.json({ mos });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// ─── GET BY ID ────────────────────────────────────────────────────────────────
export const getMOById = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const mo = await ManufacturingOrder.findOne({ _id: req.params.id, businessId: req.user!.businessId });
    if (!mo) { res.status(404).json({ message: 'Order not found' }); return; }
    res.json({ mo });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// ─── DELETE ───────────────────────────────────────────────────────────────────
export const deleteMO = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const mo = await ManufacturingOrder.findOne({ _id: req.params.id, businessId: req.user!.businessId });
    if (!mo) { res.status(404).json({ message: 'Order not found' }); return; }
    if (mo.status === 'Completed') { res.status(400).json({ message: 'Cannot delete a completed order. Cancel it first.' }); return; }
    await ManufacturingOrder.findByIdAndDelete(req.params.id);
    res.json({ message: 'Order deleted' });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// Keep old handlers for backward compat
export const createMO = createDraftProduction;
export const createDirectManufacturing = createDraftProduction;
export const createReverseManufacturing = createDraftProduction;
export const updateMOStatus = async (req: AuthRequest, res: Response): Promise<void> => {
  const { status } = req.body;
  if (status === 'Completed') return confirmProduction(req, res);
  if (status === 'Cancelled') return cancelProduction(req, res);
  res.status(400).json({ message: 'Use /confirm or /cancel endpoints' });
};
export const getProductionPlan = previewProduction;
