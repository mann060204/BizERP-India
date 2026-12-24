import { Request, Response } from 'express';
import { AuthRequest } from '../middlewares/auth.middleware';
import SalesReturn from '../models/SalesReturn.model';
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
  generateAutoBatchCode,
  isNegativeStockAllowed,
  isServiceProduct,
  runWithTransactionFallback,
} from '../utils/inventorySafety';

const getNextSalesReturnNumber = async (businessId: string): Promise<string> => {
  const docKey = 'SALE_RETURN';
  const business = await Business.findByIdAndUpdate(
    businessId,
    { $inc: { [`documentSequences.${docKey}.nextNumber`]: 1 } },
    { new: true }
  );
  if (!business) throw new Error('Business not found');
  
  const seqConfig = business.documentSequences?.get(docKey);
  const nextNum = seqConfig?.nextNumber || 1;
  const format = seqConfig?.format || `${business.salesReturnPrefix || 'CRN'}-YYYY-SEQ`;
  
  return generateSequenceNumber(format, nextNum - 1, business.financialYearStart || 4);
};

export const getPredictedSalesReturnNumber = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const docKey = 'SALE_RETURN';
    const business = await Business.findById(businessId);
    if (!business) { res.status(404).json({ message: 'Business not found' }); return; }
    
    const seqConfig = business.documentSequences?.get(docKey);
    const nextNum = seqConfig?.nextNumber || 1;
    const format = seqConfig?.format || `${business.salesReturnPrefix || 'CRN'}-YYYY-SEQ`;
    
    const nextReturnNumber = generateSequenceNumber(format, nextNum, business.financialYearStart || 4);
    res.json({ nextReturnNumber });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

export const getSalesReturns = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { from, to, status, customerId, page = '1', limit = '20' } = req.query as any;
    const businessId = req.user!.businessId;
    const query: any = { businessId };
    if (status) query.status = status;
    if (customerId) query.customerId = customerId;
    if (from || to) {
      query.returnDate = {};
      if (from) query.returnDate.$gte = new Date(from);
      if (to) query.returnDate.$lte = new Date(to);
    }
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const [returns, total] = await Promise.all([
      SalesReturn.find(query)
        .populate('customerId', 'name mobile')
        .sort({ returnDate: -1, createdAt: -1 })
        .skip(skip)
        .limit(parseInt(limit)),
      SalesReturn.countDocuments(query),
    ]);
    res.json({ returns, total, page: parseInt(page), pages: Math.ceil(total / parseInt(limit)) });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

export const getSalesReturn = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const sr = await SalesReturn.findOne({ _id: req.params['id'], businessId: req.user!.businessId })
      .populate('customerId', 'name mobile email gstin billingAddress')
      .populate('createdBy', 'name');
    if (!sr) { res.status(404).json({ message: 'Sales Return not found' }); return; }
    res.json({ salesReturn: sr });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

export const createSalesReturn = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const {
      customerId, customerSnapshot, placeOfSupply, isInterState,
      lineItems, shippingCharge, originalInvoiceNumber, notes, termsAndConditions,
      isReverseCharge, status, returnType, shippingAddress, billTo, contactNo, soldBy
    } = req.body;

    if (!lineItems || lineItems.length === 0) {
      res.status(400).json({ message: 'At least one line item is required' });
      return;
    }

    const businessId = req.user!.businessId;
    const returnNumber = await getNextSalesReturnNumber(businessId);
    const totals = calculateInvoiceTotals(lineItems, !!isInterState, returnType === 'NON-GST');
    const shipping = Number(shippingCharge) || 0;
    totals.grandTotal += shipping;

    const sr = await runWithTransactionFallback(async (session) => {
      // Increase stock for returned items
      for (const item of totals.lineItems as any[]) {
        if (!item.productId) continue;
        const qty = Number(item.quantity || 0);
        if (qty <= 0) continue;
        const prodQ = Product.findOne({ _id: item.productId, businessId });
        if (session) prodQ.session(session);
        const prod: any = await prodQ.lean();
        if (!prod || isServiceProduct(prod)) continue;

        await atomicAdjustProductStock({ businessId, productId: item.productId, delta: qty, allowNegative: true, session });

        let batchDoc: any = null;
        if (item.batchId) {
          const bq = Batch.findOne({ _id: item.batchId, businessId, productId: item.productId });
          if (session) bq.session(session);
          batchDoc = await bq;
        }
        if (!batchDoc && item.batchNo?.trim()) {
          const bq = Batch.findOne({ businessId, productId: item.productId, batchNo: item.batchNo.trim() });
          if (session) bq.session(session);
          batchDoc = await bq;
        }

        if (batchDoc) {
          const updatedBatch = await atomicAdjustBatchStock({ businessId, productId: item.productId, batchId: batchDoc._id, delta: qty, allowNegative: true, session });
          item.batchId = batchDoc._id;
          item.batchNo = batchDoc.batchNo;
          await BatchLog.create(
            [{
              businessId,
              batchId: batchDoc._id,
              productId: item.productId,
              action: 'STOCK_IN',
              quantityChanged: qty,
              currentStock: updatedBatch?.currentStock ?? 0,
              documentType: 'SalesReturn',
              documentNumber: returnNumber,
              userId: req.user!.userId,
            }],
            session ? { session } : undefined
          );
        } else if (prod.enableTracking) {
          const genBatchNo = item.batchNo?.trim() || await generateAutoBatchCode(businessId, item.productId, req.body.returnDate, session);
          const [createdBatch] = await Batch.create(
            [{
              businessId,
              productId: item.productId,
              batchNo: genBatchNo,
              shadeNo: '',
              purchaseRate: Number(prod.purchasePrice) || 0,
              mrp: prod.mrp ?? prod.sellingPrice ?? 0,
              salePrice: prod.sellingPrice ?? 0,
              currentStock: qty,
              originalQty: qty,
              isActive: true,
            }],
            session ? { session } : undefined
          );
          item.batchId = createdBatch._id;
          item.batchNo = createdBatch.batchNo;
          await BatchLog.create(
            [{
              businessId,
              batchId: createdBatch._id,
              productId: item.productId,
              action: 'STOCK_IN',
              quantityChanged: qty,
              currentStock: qty,
              documentType: 'SalesReturn',
              documentNumber: returnNumber,
              userId: req.user!.userId,
            }],
            session ? { session } : undefined
          );
        }
      }

      const [createdSR] = await SalesReturn.create(
        [{
          businessId,
          returnNumber,
          returnType: returnType || 'GST',
          returnDate: req.body.returnDate ? new Date(req.body.returnDate) : new Date(),
          originalInvoiceNumber,
          shippingAddress: shippingAddress || undefined,
          customerId: customerId || undefined,
          customerSnapshot: customerSnapshot || { name: 'Walk-in Customer' },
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
          billTo: billTo || 'Customer',
          contactNo,
          soldBy,
          createdBy: req.user!.userId,
        }],
        session ? { session } : undefined
      );
      return createdSR;
    });

    // Record in ledger
    await AccountingService.recordSalesReturn(sr);

    res.status(201).json({ message: 'Sales Return created', salesReturn: sr });
  } catch (e: any) {
    const code = e instanceof InventoryValidationError ? e.statusCode : 500;
    res.status(code).json({ message: e.message });
  }
};

export const updateSalesReturn = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const {
      customerId, customerSnapshot, placeOfSupply, isInterState,
      lineItems, shippingCharge, originalInvoiceNumber, notes, termsAndConditions,
      isReverseCharge, status, returnDate, returnType, shippingAddress, billTo, contactNo, soldBy
    } = req.body;

    if (!lineItems || lineItems.length === 0) {
      res.status(400).json({ message: 'At least one line item is required' });
      return;
    }

    const businessId = req.user!.businessId;
    const existingSR = await SalesReturn.findOne({ _id: id, businessId });
    if (!existingSR) { res.status(404).json({ message: 'Sales Return not found' }); return; }

    const totals = calculateInvoiceTotals(lineItems, !!isInterState, returnType === 'NON-GST');
    const shipping = Number(shippingCharge) || 0;
    totals.grandTotal += shipping;

    let updatedDate = existingSR.returnDate;
    if (returnDate) {
      const newDateStr = new Date(returnDate).toISOString().split('T')[0];
      const oldDateStr = new Date(existingSR.returnDate).toISOString().split('T')[0];
      if (newDateStr !== oldDateStr) updatedDate = new Date(returnDate);
    }

    const updatedSR = await runWithTransactionFallback(async (session) => {
      const allowNegative = await isNegativeStockAllowed(businessId, session);
      const { changedOldItems, changedNewItems } =
        existingSR.status !== 'cancelled'
          ? diffUnchangedStockItems(existingSR.lineItems || [], totals.lineItems || [])
          : { changedOldItems: [], changedNewItems: totals.lineItems || [] };

      const prevByProd = new Map<string, number>();
      for (const oi of changedOldItems as any[]) {
        if (oi?.productId) prevByProd.set(String(oi.productId), (prevByProd.get(String(oi.productId)) || 0) + Number(oi.quantity || 0));
      }
      const nextByProd = new Map<string, number>();
      for (const ni of changedNewItems as any[]) {
        if (ni?.productId) nextByProd.set(String(ni.productId), (nextByProd.get(String(ni.productId)) || 0) + Number(ni.quantity || 0));
      }

      // Reverse only changed old stock additions safely
      for (const oldItem of changedOldItems as any[]) {
        if (!oldItem.productId) continue;
        const qty = Number(oldItem.quantity || 0);
        if (qty <= 0) continue;
        const oldProdQ = Product.findOne({ _id: oldItem.productId, businessId });
        if (session) oldProdQ.session(session);
        const oldProd: any = await oldProdQ.lean();
        if (!oldProd || isServiceProduct(oldProd)) continue;
        const pKey = String(oldItem.productId);
        const isNetIncreaseOrSame = (nextByProd.get(pKey) || 0) >= (prevByProd.get(pKey) || 0) - 0.0001;
        await atomicAdjustProductStock({ businessId, productId: oldItem.productId, delta: -qty, allowNegative: allowNegative || isNetIncreaseOrSame, session });
        if (oldItem.batchId || oldItem.batchNo) {
          const batchFilter = oldItem.batchId
            ? { _id: oldItem.batchId, businessId, productId: oldItem.productId }
            : { businessId, productId: oldItem.productId, batchNo: oldItem.batchNo };
          const batchDoc = await Batch.findOne(batchFilter).session(session || null);
          if (batchDoc) {
            await atomicAdjustBatchStock({ businessId, productId: oldItem.productId, batchId: batchDoc._id, delta: -qty, allowNegative: allowNegative || isNetIncreaseOrSame, session });
          }
        }
      }

      // Apply only changed new stock additions
      for (const item of changedNewItems as any[]) {
        if (!item.productId) continue;
        const qty = Number(item.quantity || 0);
        if (qty <= 0) continue;
        const prodQ = Product.findOne({ _id: item.productId, businessId });
        if (session) prodQ.session(session);
        const prod: any = await prodQ.lean();
        if (!prod || isServiceProduct(prod)) continue;

        await atomicAdjustProductStock({ businessId, productId: item.productId, delta: qty, allowNegative: true, session });

        let batchDoc: any = null;
        if (item.batchId) {
          batchDoc = await Batch.findOne({ _id: item.batchId, businessId, productId: item.productId }).session(session || null);
        }
        if (!batchDoc && item.batchNo?.trim()) {
          batchDoc = await Batch.findOne({ businessId, productId: item.productId, batchNo: item.batchNo.trim() }).session(session || null);
        }
        if (batchDoc) {
          await atomicAdjustBatchStock({ businessId, productId: item.productId, batchId: batchDoc._id, delta: qty, allowNegative: true, session });
          item.batchId = batchDoc._id;
          item.batchNo = batchDoc.batchNo;
        } else if (prod.enableTracking) {
          const genBatchNo = item.batchNo?.trim() || await generateAutoBatchCode(businessId, item.productId, updatedDate, session);
          const [createdBatch] = await Batch.create(
            [{
              businessId,
              productId: item.productId,
              batchNo: genBatchNo,
              shadeNo: '',
              purchaseRate: Number(prod.purchasePrice) || 0,
              mrp: prod.mrp ?? prod.sellingPrice ?? 0,
              salePrice: prod.sellingPrice ?? 0,
              currentStock: qty,
              originalQty: qty,
              isActive: true,
            }],
            session ? { session } : undefined
          );
          item.batchId = createdBatch._id;
          item.batchNo = createdBatch.batchNo;
        }
      }

      return await SalesReturn.findByIdAndUpdate(
        id,
        {
          returnDate: updatedDate,
          originalInvoiceNumber: originalInvoiceNumber !== undefined ? originalInvoiceNumber : existingSR.originalInvoiceNumber,
          customerId: customerId || undefined,
          customerSnapshot: customerSnapshot || existingSR.customerSnapshot,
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
          shippingAddress: shippingAddress !== undefined ? shippingAddress : existingSR.shippingAddress,
          status: status || existingSR.status,
          notes,
          termsAndConditions,
          isReverseCharge: !!isReverseCharge,
          billTo: billTo || existingSR.billTo,
          contactNo: contactNo || existingSR.contactNo,
          soldBy: soldBy || existingSR.soldBy,
        },
        { new: true, session: session || undefined }
      );
    });

    // Sync Ledger: reverse old + record new
    await AccountingService.reverseSalesReturn(existingSR);
    if (updatedSR) await AccountingService.recordSalesReturn(updatedSR);

    res.json({ message: 'Sales Return updated', salesReturn: updatedSR });
  } catch (e: any) {
    const code = e instanceof InventoryValidationError ? e.statusCode : 500;
    res.status(code).json({ message: e.message });
  }
};

export const updateSalesReturnStatus = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { status } = req.body;
    const sr = await SalesReturn.findOne({ _id: req.params['id'], businessId: req.user!.businessId });
    if (!sr) { res.status(404).json({ message: 'Sales Return not found' }); return; }
    if (status) sr.status = status;
    await sr.save();
    res.json({ message: 'Sales Return status updated', salesReturn: sr });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

export const getSalesReturnSummary = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const returns = await SalesReturn.find({ businessId });

    let monthSales = 0;
    let todaySales = 0;
    let totalReceived = 0;
    let outstanding = 0;
    let monthReturnCount = 0;

    returns.forEach(r => {
      if (r.status !== 'cancelled') {
        const d = new Date(r.returnDate);
        if (d >= startOfMonth) {
          monthSales += r.grandTotal;
          monthReturnCount++;
        }
        if (d >= startOfDay) todaySales += r.grandTotal;
        // Adjust these depending on your model schema for payments, using 0 as fallback
        totalReceived += 0;
        outstanding += r.grandTotal; // or use r.balance if you have it
      }
    });

    res.json({ monthSales, todaySales, totalReceived, outstanding, monthReturnCount });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

export const cancelSalesReturn = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const sr = await SalesReturn.findOne({ _id: req.params.id, businessId: req.user!.businessId });
    if (!sr) { res.status(404).json({ message: 'Sales Return not found' }); return; }
    
    if (sr.status !== 'cancelled') {
      for (const item of sr.lineItems) {
        if (item.productId) {
          await Product.findByIdAndUpdate(item.productId, {
            $inc: { currentStock: -item.quantity },
          });
          if (item.batchNo) {
            await Batch.findOneAndUpdate(
              { businessId: sr.businessId, productId: item.productId, batchNo: item.batchNo },
              { $inc: { currentStock: -item.quantity } }
            );
          }
        }
      }
    }
    
    sr.status = 'cancelled' as any;
    await sr.save();

    // Reverse ledger
    await AccountingService.reverseSalesReturn(sr);

    res.json({ message: 'Sales Return cancelled successfully' });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};
