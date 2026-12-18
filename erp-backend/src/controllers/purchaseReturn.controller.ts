import { Request, Response } from 'express';
import { AuthRequest } from '../middlewares/auth.middleware';
import PurchaseReturn from '../models/PurchaseReturn.model';
import Product from '../models/Product.model';
import Batch from '../models/Batch.model';
import BatchLog from '../models/BatchLog.model';
import Business from '../models/Business.model';
import { calculateInvoiceTotals } from '../services/gst.service';
import { generateSequenceNumber } from '../utils/sequenceGenerator';
import { AccountingService } from '../services/accounting.service';
import {
  InventoryValidationError,
  atomicAdjustBatchStock,
  atomicAdjustProductStock,
  diffUnchangedStockItems,
  formatInsufficientBatchError,
  isNegativeStockAllowed,
  resolveStrictExistingBatch,
  runWithTransactionFallback,
} from '../utils/inventorySafety';

const getNextPurchaseReturnNumber = async (businessId: string): Promise<string> => {
  const docKey = 'PURCHASE_RETURN';
  const business = await Business.findByIdAndUpdate(
    businessId,
    { $inc: { [`documentSequences.${docKey}.nextNumber`]: 1 } },
    { new: true }
  );
  if (!business) throw new Error('Business not found');
  
  const seqConfig = business.documentSequences?.get(docKey);
  const nextNum = seqConfig?.nextNumber || 1;
  const format = seqConfig?.format || `${business.purchaseReturnPrefix || 'DBN'}-YYYY-SEQ`;
  
  return generateSequenceNumber(format, nextNum - 1, business.financialYearStart || 4);
};

export const getPredictedPurchaseReturnNumber = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const docKey = 'PURCHASE_RETURN';
    const business = await Business.findById(businessId);
    if (!business) { res.status(404).json({ message: 'Business not found' }); return; }
    
    const seqConfig = business.documentSequences?.get(docKey);
    const nextNum = seqConfig?.nextNumber || 1;
    const format = seqConfig?.format || `${business.purchaseReturnPrefix || 'DBN'}-YYYY-SEQ`;
    
    const nextReturnNumber = generateSequenceNumber(format, nextNum, business.financialYearStart || 4);
    res.json({ nextReturnNumber });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

export const getPurchaseReturns = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { from, to, status, supplierId, page = '1', limit = '20' } = req.query as any;
    const businessId = req.user!.businessId;
    const query: any = { businessId };
    if (status) query.status = status;
    if (supplierId) query.supplierId = supplierId;
    if (from || to) {
      query.returnDate = {};
      if (from) query.returnDate.$gte = new Date(from);
      if (to) query.returnDate.$lte = new Date(to);
    }
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const [returns, total] = await Promise.all([
      PurchaseReturn.find(query)
        .populate('supplierId', 'name mobile')
        .sort({ returnDate: -1, createdAt: -1 })
        .skip(skip)
        .limit(parseInt(limit)),
      PurchaseReturn.countDocuments(query),
    ]);
    res.json({ returns, total, page: parseInt(page), pages: Math.ceil(total / parseInt(limit)) });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

export const getPurchaseReturn = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const pr = await PurchaseReturn.findOne({ _id: req.params['id'], businessId: req.user!.businessId })
      .populate('supplierId', 'name mobile email gstin address')
      .populate('createdBy', 'name');
    if (!pr) { res.status(404).json({ message: 'Purchase Return not found' }); return; }
    res.json({ purchaseReturn: pr });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

export const createPurchaseReturn = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const {
      supplierId, supplierSnapshot, placeOfSupply, isInterState,
      lineItems, shippingCharge, originalBillNumber, notes, termsAndConditions,
      isReverseCharge, status, returnType, shippingAddress, billTo, contactNo, soldBy
    } = req.body;

    if (!lineItems || lineItems.length === 0) {
      res.status(400).json({ message: 'At least one line item is required' });
      return;
    }

    const businessId = req.user!.businessId;
    const returnNumber = await getNextPurchaseReturnNumber(businessId);
    const totals = calculateInvoiceTotals(lineItems, !!isInterState, returnType === 'NON-GST');
    const shipping = Number(shippingCharge) || 0;
    totals.grandTotal += shipping;

    const pr = await runWithTransactionFallback(async (session) => {
      const allowNegative = await isNegativeStockAllowed(businessId, session);

      // Decrease stock atomically for returned items to supplier
      for (const item of totals.lineItems as any[]) {
        if (!item.productId) continue;
        const prodQuery = Product.findOne({ _id: item.productId, businessId });
        if (session) prodQuery.session(session);
        const prod: any = await prodQuery.lean();
        if (!prod) {
          throw new InventoryValidationError(`Product "${item.productName}" not found`, 404);
        }
        const qty = Number(item.quantity || 0);
        if (qty <= 0) continue;

        if (item.batchId || item.batchNo || prod.enableTracking) {
          const bDoc = await resolveStrictExistingBatch({
            businessId,
            productId: item.productId,
            batchId: item.batchId,
            batchNo: item.batchNo,
            session,
          });
          if (!allowNegative && Number(bDoc.currentStock || 0) + 0.0001 < qty) {
            throw new InventoryValidationError(formatInsufficientBatchError(bDoc.currentStock || 0, prod.unit || 'Meter'));
          }
          const updatedBatch = await atomicAdjustBatchStock({
            businessId,
            productId: item.productId,
            batchId: bDoc._id,
            delta: -qty,
            unit: prod.unit || 'Meter',
            allowNegative,
            session,
          });
          item.batchId = bDoc._id;
          item.batchNo = bDoc.batchNo;
          await BatchLog.create(
            [{
              businessId,
              batchId: bDoc._id,
              productId: item.productId,
              action: 'STOCK_OUT',
              quantityChanged: -qty,
              currentStock: updatedBatch?.currentStock ?? 0,
              documentType: 'PurchaseReturn',
              documentNumber: returnNumber,
              userId: req.user!.userId,
            }],
            session ? { session } : undefined
          );
        }

        await atomicAdjustProductStock({
          businessId,
          productId: item.productId,
          delta: -qty,
          allowNegative,
          session,
        });
      }

      const [createdPR] = await PurchaseReturn.create(
        [{
          businessId,
          returnNumber,
          returnType: returnType || 'GST',
          returnDate: req.body.returnDate ? new Date(req.body.returnDate) : new Date(),
          originalBillNumber,
          shippingAddress: shippingAddress || undefined,
          supplierId: supplierId || undefined,
          supplierSnapshot: supplierSnapshot || { name: 'Walk-in Supplier' },
          placeOfSupply: placeOfSupply || '',
          isInterState: !!isInterState,
          lineItems: totals.lineItems,
          subtotal: totals.subtotal,
          totalDiscount: totals.totalDiscount,
          totalTaxableAmount: totals.totalTaxableAmount,
          totalCGST: totals.totalCGST,
          totalSGST: totals.totalSGST,
          totalIGST: totals.totalIGST,
          totalGST: totals.totalGST,
          grandTotal: totals.grandTotal,
          shippingCharge: shipping,
          status: status || 'draft',
          notes,
          termsAndConditions,
          isReverseCharge: !!isReverseCharge,
          billTo: billTo || 'Supplier',
          contactNo,
          soldBy,
          createdBy: req.user!.userId,
        }],
        session ? { session } : undefined
      );
      return createdPR;
    });

    // Record in ledger
    await AccountingService.recordPurchaseReturn(pr);

    res.status(201).json({ message: 'Purchase Return created', purchaseReturn: pr });
  } catch (e: any) {
    const code = e instanceof InventoryValidationError ? e.statusCode : 500;
    res.status(code).json({ message: e.message });
  }
};

export const updatePurchaseReturn = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const {
      supplierId, supplierSnapshot, placeOfSupply, isInterState,
      lineItems, shippingCharge, originalBillNumber, notes, termsAndConditions,
      isReverseCharge, status, returnDate, returnType, shippingAddress, billTo, contactNo, soldBy
    } = req.body;

    if (!lineItems || lineItems.length === 0) {
      res.status(400).json({ message: 'At least one line item is required' });
      return;
    }

    const businessId = req.user!.businessId;
    const existingPR = await PurchaseReturn.findOne({ _id: id, businessId });
    if (!existingPR) { res.status(404).json({ message: 'Purchase Return not found' }); return; }

    const totals = calculateInvoiceTotals(lineItems, !!isInterState, returnType === 'NON-GST');
    const shipping = Number(shippingCharge) || 0;
    totals.grandTotal += shipping;

    let updatedDate = existingPR.returnDate;
    if (returnDate) {
      const newDateStr = new Date(returnDate).toISOString().split('T')[0];
      const oldDateStr = new Date(existingPR.returnDate).toISOString().split('T')[0];
      if (newDateStr !== oldDateStr) updatedDate = new Date(returnDate);
    }

    const updatedPR = await runWithTransactionFallback(async (session) => {
      const allowNegative = await isNegativeStockAllowed(businessId, session);
      const { changedOldItems, changedNewItems } =
        existingPR.status !== 'cancelled'
          ? diffUnchangedStockItems(existingPR.lineItems || [], totals.lineItems || [])
          : { changedOldItems: [], changedNewItems: totals.lineItems || [] };

      const prevByProd = new Map<string, number>();
      for (const oi of changedOldItems as any[]) {
        if (oi?.productId) prevByProd.set(String(oi.productId), (prevByProd.get(String(oi.productId)) || 0) + Number(oi.quantity || 0));
      }
      const nextByProd = new Map<string, number>();
      for (const ni of changedNewItems as any[]) {
        if (ni?.productId) nextByProd.set(String(ni.productId), (nextByProd.get(String(ni.productId)) || 0) + Number(ni.quantity || 0));
      }

      // Reverse only changed old stock deductions
      for (const oldItem of changedOldItems as any[]) {
        if (!oldItem.productId) continue;
        const qty = Number(oldItem.quantity || 0);
        if (qty <= 0) continue;
        await atomicAdjustProductStock({ businessId, productId: oldItem.productId, delta: qty, allowNegative: true, session });
        if (oldItem.batchId || oldItem.batchNo) {
          const batchFilter = oldItem.batchId
            ? { _id: oldItem.batchId, businessId, productId: oldItem.productId }
            : { businessId, productId: oldItem.productId, batchNo: oldItem.batchNo };
          const batchDoc = await Batch.findOne(batchFilter).session(session || null);
          if (batchDoc) {
            await atomicAdjustBatchStock({ businessId, productId: oldItem.productId, batchId: batchDoc._id, delta: qty, allowNegative: true, session });
          }
        }
      }

      // Apply only changed new stock deductions strictly
      for (const item of changedNewItems as any[]) {
        if (!item.productId) continue;
        const prodQuery = Product.findOne({ _id: item.productId, businessId });
        if (session) prodQuery.session(session);
        const prod: any = await prodQuery.lean();
        if (!prod) throw new InventoryValidationError(`Product "${item.productName}" not found`, 404);
        const qty = Number(item.quantity || 0);
        if (qty <= 0) continue;

        const pKey = String(item.productId);
        const isNetDecreaseOrSame = (nextByProd.get(pKey) || 0) <= (prevByProd.get(pKey) || 0) + 0.0001;

        if (item.batchId || item.batchNo || prod.enableTracking) {
          const bDoc = await resolveStrictExistingBatch({
            businessId,
            productId: item.productId,
            batchId: item.batchId,
            batchNo: item.batchNo,
            session,
          });
          const updatedBatch = await atomicAdjustBatchStock({
            businessId,
            productId: item.productId,
            batchId: bDoc._id,
            delta: -qty,
            unit: prod.unit || 'Meter',
            allowNegative: allowNegative || isNetDecreaseOrSame,
            session,
          });
          item.batchId = bDoc._id;
          item.batchNo = bDoc.batchNo;
          await BatchLog.create(
            [{
              businessId,
              batchId: bDoc._id,
              productId: item.productId,
              action: 'STOCK_OUT',
              quantityChanged: -qty,
              currentStock: updatedBatch?.currentStock ?? 0,
              documentType: 'PurchaseReturn',
              documentNumber: existingPR.returnNumber,
              userId: req.user!.userId,
            }],
            session ? { session } : undefined
          );
        }

        await atomicAdjustProductStock({ businessId, productId: item.productId, delta: -qty, allowNegative: allowNegative || isNetDecreaseOrSame, session });
      }

      return await PurchaseReturn.findByIdAndUpdate(
        id,
        {
          returnDate: updatedDate,
          originalBillNumber: originalBillNumber !== undefined ? originalBillNumber : existingPR.originalBillNumber,
          supplierId: supplierId || undefined,
          supplierSnapshot: supplierSnapshot || existingPR.supplierSnapshot,
          placeOfSupply: placeOfSupply || '',
          isInterState: !!isInterState,
          lineItems: totals.lineItems,
          subtotal: totals.subtotal,
          totalDiscount: totals.totalDiscount,
          totalTaxableAmount: totals.totalTaxableAmount,
          totalCGST: totals.totalCGST,
          totalSGST: totals.totalSGST,
          totalIGST: totals.totalIGST,
          totalGST: totals.totalGST,
          grandTotal: totals.grandTotal,
          shippingCharge: shipping,
          shippingAddress: shippingAddress !== undefined ? shippingAddress : existingPR.shippingAddress,
          status: status || existingPR.status,
          notes,
          termsAndConditions,
          isReverseCharge: !!isReverseCharge,
          billTo: billTo || existingPR.billTo,
          contactNo: contactNo || existingPR.contactNo,
          soldBy: soldBy || existingPR.soldBy,
        },
        { new: true, session: session || undefined }
      );
    });

    // Sync Ledger: reverse old + record new
    await AccountingService.reversePurchaseReturn(existingPR);
    if (updatedPR) await AccountingService.recordPurchaseReturn(updatedPR);

    res.json({ message: 'Purchase Return updated', purchaseReturn: updatedPR });
  } catch (e: any) {
    const code = e instanceof InventoryValidationError ? e.statusCode : 500;
    res.status(code).json({ message: e.message });
  }
};

export const updatePurchaseReturnStatus = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { status } = req.body;
    const pr = await PurchaseReturn.findOne({ _id: req.params['id'], businessId: req.user!.businessId });
    if (!pr) { res.status(404).json({ message: 'Purchase Return not found' }); return; }
    if (status) pr.status = status;
    await pr.save();
    res.json({ message: 'Purchase Return status updated', purchaseReturn: pr });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

export const getPurchaseReturnSummary = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    
    const returns = await PurchaseReturn.find({ businessId });

    let monthPurchaseReturns = 0;
    let totalPaid = 0;
    let outstanding = 0;
    let monthPurchaseReturnCount = 0;

    returns.forEach(r => {
      if (r.status !== 'cancelled') {
        const d = new Date(r.returnDate);
        if (d >= startOfMonth) {
          monthPurchaseReturns += r.grandTotal;
          monthPurchaseReturnCount++;
        }
        totalPaid += 0;
        outstanding += r.grandTotal;
      }
    });

    res.json({ monthPurchaseReturns, totalPaid, outstanding, monthPurchaseReturnCount });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

export const cancelPurchaseReturn = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const pr = await PurchaseReturn.findOne({ _id: req.params.id, businessId: req.user!.businessId });
    if (!pr) { res.status(404).json({ message: 'Purchase Return not found' }); return; }
    
    if (pr.status !== 'cancelled') {
      for (const item of pr.lineItems) {
        if (item.productId) {
          await Product.findByIdAndUpdate(item.productId, {
            $inc: { currentStock: item.quantity },
          });
          if (item.batchNo) {
            await Batch.findOneAndUpdate(
              { businessId: pr.businessId, productId: item.productId, batchNo: item.batchNo },
              { $inc: { currentStock: item.quantity } }
            );
          }
        }
      }
    }
    
    pr.status = 'cancelled' as any;
    await pr.save();

    // Reverse ledger
    await AccountingService.reversePurchaseReturn(pr);

    res.json({ message: 'Purchase Return cancelled successfully' });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};
