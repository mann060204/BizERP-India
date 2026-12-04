import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth.middleware';
import BOM from '../models/BOM.model';
import Product from '../models/Product.model';
import { convertToMainUnit } from '../utils/conversionUtils';

// Detect circular BOM references using DFS
const detectCycle = async (
  businessId: string, rootFgId: string, currentRmId: string, visited = new Set<string>()
): Promise<boolean> => {
  if (currentRmId === rootFgId) return true;
  if (visited.has(currentRmId)) return false;
  visited.add(currentRmId);
  const childBom = await BOM.findOne({ businessId, productId: currentRmId });
  if (!childBom) return false;
  for (const comp of childBom.components) {
    const childId = comp.productId.toString();
    if (childId === rootFgId) return true;
    if (await detectCycle(businessId, rootFgId, childId, visited)) return true;
  }
  return false;
};

// Recursively calculate BOM cost per 1 unit of FG (multi-level, dual-unit aware)
export const calcBOMCost = async (businessId: string, productId: string, depth = 0): Promise<number> => {
  if (depth > 10) return 0;
  const bom = await BOM.findOne({ businessId, productId, isActive: true });
  if (!bom || bom.components.length === 0) {
    const prod = await Product.findOne({ _id: productId, businessId });
    return prod?.purchasePrice || 0;
  }
  let totalCost = 0;
  for (const comp of bom.components) {
    const rmProd = await Product.findOne({ _id: comp.productId, businessId });
    const isSFG = rmProd?.productType === 'WIP Component';

    // Convert qty to main unit when resolving nested SFG cost
    let qtyInMainUnit = comp.quantity;
    if (comp.qtyUnitType === 'SECOND' && rmProd && rmProd.secondaryUnit) {
      try {
        qtyInMainUnit = convertToMainUnit(comp.quantity, rmProd.secondaryUnit, rmProd);
      } catch { /* skip if no rate configured */ }
    }

    if (isSFG) {
      const sfgUnitCost = await calcBOMCost(businessId, comp.productId.toString(), depth + 1);
      totalCost += qtyInMainUnit * sfgUnitCost;
    } else {
      totalCost += comp.quantity * comp.costPerUnit;
    }
  }
  const batchQty = bom.outputQuantity && bom.outputQuantity > 0 ? bom.outputQuantity : 1;
  const totalBatchCost = totalCost + (bom.directLaborCost || 0) + (bom.manufacturingOverhead || 0);
  return totalBatchCost / batchQty;
};

// GET /bom
export const getBOMs = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const boms = await BOM.find({ businessId: req.user!.businessId }).sort({ createdAt: -1 });
    res.json({ boms });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// GET /bom/product/:productId
export const getBOMByProduct = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    let bom = await BOM.findOne({ businessId, productId: req.params.productId, isActive: true });
    if (!bom) {
      bom = await BOM.findOne({ businessId, productId: req.params.productId }).sort({ updatedAt: -1 });
    }
    if (!bom) { res.json({ bom: null, totalCostPerUnit: 0 }); return; }
    const enrichedComponents = await Promise.all(bom.components.map(async (comp) => {
      const prod = await Product.findOne({ _id: comp.productId, businessId });
      return {
        ...((comp as any).toObject ? (comp as any).toObject() : comp),
        currentStock: prod?.currentStock ?? 0,
        productType: prod?.productType ?? 'General',
        unit: prod?.unit || comp.unit,
        secondaryUnit: prod?.secondaryUnit || null,  // expose for BOM UI unit toggle
        conversionRate: prod?.conversionRate || null,
        qtyUnitType: comp.qtyUnitType || 'MAIN',
      };
    }));
    const totalCostPerUnit = await calcBOMCost(businessId.toString(), bom.productId.toString());
    res.json({ bom: { ...bom.toObject(), components: enrichedComponents }, totalCostPerUnit });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// POST /bom/product/:productId — upsert full BOM
export const saveBOMForProduct = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const fgProductId = req.params.productId;
    const {
      components = [],
      directLaborCost = 0,
      manufacturingOverhead = 0,
      outputQuantity = 1,
      outputUnit,
      bomType,
      bomNumber,
      isActive = true,
      notes = '',
      referenceUnitCost,
      isReferenceCostEdited = false,
    } = req.body;

    const batchQty = Number(outputQuantity);
    if (!batchQty || batchQty <= 0) {
      res.status(400).json({ message: 'Output Quantity (BOM Batch) must be > 0' });
      return;
    }

    const fgProd = await Product.findOne({ _id: fgProductId, businessId });
    if (!fgProd) { res.status(404).json({ message: 'Finished Good product not found' }); return; }
    if (fgProd.productType !== 'Finished Good' && fgProd.productType !== 'WIP Component') {
      res.status(400).json({ message: `Item must be type "Finished Good" or "WIP Component", currently "${fgProd.productType}"` });
      return;
    }
    for (const comp of components) {
      if (comp.productId === fgProductId) { res.status(400).json({ message: `A product cannot be its own BOM component` }); return; }
      if (!comp.quantity || comp.quantity <= 0) { res.status(400).json({ message: `Qty for all components must be > 0` }); return; }
      const hasCycle = await detectCycle(businessId.toString(), fgProductId as string, comp.productId);
      if (hasCycle) {
        const cp = await Product.findById(comp.productId);
        res.status(400).json({ message: `Circular BOM reference: "${cp?.name}" creates a cycle` });
        return;
      }
    }

    const enrichedComponents = components.map((comp: any) => ({
      ...comp,
      qtyUnitType: comp.qtyUnitType || 'MAIN',
      totalCost: (comp.quantity || 0) * (comp.costPerUnit || 0),
    }));
    const materialCost = enrichedComponents.reduce((acc: number, c: any) => acc + c.totalCost, 0);
    // Actual total batch cost (for `batchQty` units of FG)
    const totalEstimatedCost = materialCost + Number(directLaborCost) + Number(manufacturingOverhead);
    const normalizedUnitCost = totalEstimatedCost / batchQty;
    const resolvedBomType: 'Standard' | 'Batch' =
      bomType === 'Batch' || bomType === 'Standard'
        ? bomType
        : (batchQty > 1 ? 'Batch' : 'Standard');
    const resolvedRefEdited = Boolean(isReferenceCostEdited);
    const resolvedRefCost =
      resolvedRefEdited && referenceUnitCost !== undefined && referenceUnitCost !== null && referenceUnitCost !== ''
        ? Number(referenceUnitCost)
        : Number(normalizedUnitCost.toFixed(2));
    const resolvedOutputUnit = (outputUnit || fgProd.unit || 'Nos').trim();

    const existing = await BOM.findOne({ businessId, productId: fgProductId });
    const count = await BOM.countDocuments({ businessId });
    const trimmedBomNo = typeof bomNumber === 'string' ? bomNumber.trim() : '';

    if (trimmedBomNo) {
      const duplicate = await BOM.findOne({
        businessId,
        bomNumber: trimmedBomNo,
        ...(existing ? { _id: { $ne: existing._id } } : {}),
      });
      if (duplicate) {
        res.status(400).json({ message: `BOM No. "${trimmedBomNo}" is already used by "${duplicate.productName}"` });
        return;
      }
    }

    if (existing) {
      if (trimmedBomNo) existing.bomNumber = trimmedBomNo;
      existing.bomType = resolvedBomType;
      existing.outputQuantity = batchQty;
      existing.outputUnit = resolvedOutputUnit;
      existing.referenceUnitCost = resolvedRefCost;
      existing.isReferenceCostEdited = resolvedRefEdited;
      existing.components = enrichedComponents;
      existing.directLaborCost = Number(directLaborCost);
      existing.manufacturingOverhead = Number(manufacturingOverhead);
      existing.totalEstimatedCost = totalEstimatedCost;
      existing.isActive = Boolean(isActive);
      existing.notes = notes;
      await existing.save();
      res.json({ message: 'BOM updated', bom: existing });
    } else {
      const bom = new BOM({
        businessId, productId: fgProductId, productName: fgProd.name,
        bomNumber: trimmedBomNo || `BOM-${String(count + 1).padStart(3, '0')}`,
        bomType: resolvedBomType,
        outputQuantity: batchQty,
        outputUnit: resolvedOutputUnit,
        referenceUnitCost: resolvedRefCost,
        isReferenceCostEdited: resolvedRefEdited,
        components: enrichedComponents, directLaborCost: Number(directLaborCost),
        manufacturingOverhead: Number(manufacturingOverhead), totalEstimatedCost,
        isActive: Boolean(isActive),
        notes,
        createdBy: req.user!.userId,
      });
      await bom.save();
      res.status(201).json({ message: 'BOM created', bom });
    }
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

export const getBOMById = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const bom = await BOM.findOne({ _id: req.params.id, businessId: req.user!.businessId });
    if (!bom) { res.status(404).json({ message: 'BOM not found' }); return; }
    res.json({ bom });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

export const deleteBOM = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const bom = await BOM.findOneAndDelete({ _id: req.params.id, businessId: req.user!.businessId });
    if (!bom) { res.status(404).json({ message: 'BOM not found' }); return; }
    res.json({ message: 'BOM deleted' });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

export const createBOM = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const body = req.body;
    body.businessId = req.user!.businessId;
    body.createdBy = req.user!.userId;
    const count = await BOM.countDocuments({ businessId: req.user!.businessId });
    body.bomNumber = `BOM-${String(count + 1).padStart(3, '0')}`;
    const bom = new BOM(body);
    await bom.save();
    res.status(201).json({ message: 'BOM Created', bom });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

export const updateBOM = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const bom = await BOM.findOneAndUpdate(
      { _id: req.params.id, businessId: req.user!.businessId },
      { $set: req.body }, { new: true }
    );
    if (!bom) { res.status(404).json({ message: 'BOM not found' }); return; }
    res.json({ message: 'BOM updated', bom });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};
