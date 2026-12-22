import { Request, Response } from 'express';
import { AuthRequest } from '../middlewares/auth.middleware';
import Invoice from '../models/Invoice.model';
import { AccountingService } from '../services/accounting.service';
import { recordUpiPaymentTransaction } from '../utils/upiReconciliation';
import Product from '../models/Product.model';
import Batch from '../models/Batch.model';
import BatchLog from '../models/BatchLog.model';
import Business from '../models/Business.model';
import { calculateInvoiceTotals } from '../services/gst.service';
import { generateSequenceNumber } from '../utils/sequenceGenerator';
import Customer from '../models/Customer.model';
import { convertToMainUnit, getEffectiveConversionRate, validateDualUnitSetup } from '../utils/conversionUtils';
import DiscountUsage from '../models/DiscountUsage.model';
import DiscountAuditLog from '../models/DiscountAuditLog.model';
import mongoose from 'mongoose';
import {
  InventoryValidationError,
  MIN_POSITIVE_STOCK,
  atomicAdjustBatchStock,
  atomicAdjustProductStock,
  diffUnchangedStockItems,
  formatInsufficientBatchError,
  isNegativeStockAllowed,
  normalizeStockQty,
  resolveStrictExistingBatch,
  runWithTransactionFallback,
} from '../utils/inventorySafety';

/**
 * Applies or reverses Product and Batch stock changes for an invoice line item,
 * converting secondary units consistently and normalizing near-zero float residue to 0.
 */
async function applyInvoiceLineStockChange(params: {
  businessId: any;
  userId: any;
  invoiceNumber: string;
  documentType?: 'PurchaseBill' | 'Invoice' | 'SalesReturn' | 'PurchaseReturn' | 'Adjustment' | 'Manual';
  item: any;
  direction: 'deduct' | 'restore';
  attachAudit?: boolean;
  allowNegative?: boolean;
  session?: mongoose.ClientSession | null;
}) {
  const {
    businessId,
    userId,
    invoiceNumber,
    documentType = 'Invoice',
    item,
    direction,
    attachAudit = false,
    allowNegative = false,
    session = null,
  } = params;

  if (!item?.productId) return;
  const prodQ = Product.findById(item.productId);
  if (session) prodQ.session(session);
  const product: any = await prodQ.lean();
  if (!product) return;

  const enteredUnit = item.enteredUnit || item.unit || product.unit;
  const usesSecondaryUnit = enteredUnit !== product.unit && Boolean(product.secondaryUnit);
  const sign = direction === 'deduct' ? -1 : 1;

  // Resolve strict batch documents & compute batch allocations first so Product and Batch stay consistent
  const batchUpdates: { batchId: any; batchNo: string; qtyMain: number; batchDoc: any }[] = [];
  if (Array.isArray(item.batches) && item.batches.length > 0) {
    for (const b of item.batches) {
      const cleanBatchNo = String(b?.batchNo || '').trim();
      const rawQty = Number(b?.quantity || 0);
      if (rawQty <= 0) continue;
      let bDoc: any = null;
      if (direction === 'deduct') {
        bDoc = await resolveStrictExistingBatch({
          businessId,
          productId: item.productId,
          batchId: b?.batchId,
          batchNo: cleanBatchNo,
          session,
        });
      } else {
        const bf = b?.batchId
          ? { _id: b.batchId, businessId, productId: item.productId }
          : { businessId, productId: item.productId, batchNo: cleanBatchNo };
        const bq = Batch.findOne(bf);
        if (session) bq.session(session);
        bDoc = await bq.lean();
      }
      if (!bDoc) continue;
      if (attachAudit) {
        b.batchId = bDoc._id;
        b.batchNo = bDoc.batchNo;
      }
      const qtyMain = usesSecondaryUnit
        ? convertToMainUnit(rawQty, enteredUnit, product, bDoc)
        : rawQty;
      if (qtyMain > 0) batchUpdates.push({ batchId: bDoc._id, batchNo: bDoc.batchNo, qtyMain, batchDoc: bDoc });
    }
  } else if (item.batchId || (item.batchNo && String(item.batchNo).trim())) {
    const cleanBatchNo = String(item.batchNo || '').trim();
    let bDoc: any = null;
    if (direction === 'deduct') {
      bDoc = await resolveStrictExistingBatch({
        businessId,
        productId: item.productId,
        batchId: item.batchId,
        batchNo: cleanBatchNo,
        session,
      });
    } else {
      const bf = item.batchId
        ? { _id: item.batchId, businessId, productId: item.productId }
        : { businessId, productId: item.productId, batchNo: cleanBatchNo };
      const bq = Batch.findOne(bf);
      if (session) bq.session(session);
      bDoc = await bq.lean();
    }
    const rawQty = (item.actualQty !== undefined && item.actualQty !== null && Number(item.actualQty) > 0)
      ? Number(item.actualQty)
      : Number(item.quantity || 0);
    const qtyMain = usesSecondaryUnit
      ? convertToMainUnit(rawQty, enteredUnit, product, bDoc)
      : rawQty;
    if (bDoc && qtyMain > 0) {
      batchUpdates.push({ batchId: bDoc._id, batchNo: bDoc.batchNo, qtyMain, batchDoc: bDoc });
    }
  } else if (direction === 'deduct' && product.enableTracking) {
    // Batch-tracked items MUST reference a valid existing batch on Stock Out / Sales
    const rawQty = (item.actualQty !== undefined && item.actualQty !== null && Number(item.actualQty) > 0)
      ? Number(item.actualQty)
      : Number(item.quantity || 0);
    if (rawQty > 0) {
      throw new InventoryValidationError(
        `Batch selection is required for batch-tracked item "${product.name}". Please select an existing batch from the dropdown.`
      );
    }
  }

  const batchDoc: any = batchUpdates[0]?.batchDoc || null;

  let qtyMainForProduct: number;
  let conversionRateUsed: number | undefined;
  if (usesSecondaryUnit) {
    validateDualUnitSetup(product);
    const qtyBase = (item.actualQty !== undefined && item.actualQty !== null && Number(item.actualQty) > 0)
      ? Number(item.actualQty)
      : Number(item.quantity || 0);
    qtyMainForProduct = batchUpdates.length > 0
      ? batchUpdates.reduce((s, b) => s + b.qtyMain, 0)
      : convertToMainUnit(qtyBase, enteredUnit, product, batchDoc);
    conversionRateUsed = getEffectiveConversionRate(product, batchDoc) ?? undefined;
  } else {
    const explicitActual = (item.actualQty !== undefined && item.actualQty !== null && Number(item.actualQty) > 0)
      ? Number(item.actualQty)
      : null;
    qtyMainForProduct = batchUpdates.length > 0
      ? batchUpdates.reduce((s, b) => s + b.qtyMain, 0)
      : (explicitActual !== null ? explicitActual : Number(item.quantity || 0));
  }

  if (attachAudit) {
    item.enteredUnit = enteredUnit;
    item.convertedQty = qtyMainForProduct;
    item.conversionRateUsed = conversionRateUsed;
    if (batchDoc) {
      item.batchId = batchDoc._id;
      item.batchNo = batchDoc.batchNo;
    }
  }

  if (qtyMainForProduct > 0) {
    await atomicAdjustProductStock({
      businessId,
      productId: item.productId,
      delta: sign * qtyMainForProduct,
      allowNegative: direction === 'restore' ? true : allowNegative,
      session,
    });
  }

  for (const bu of batchUpdates) {
    const updatedBatch = await atomicAdjustBatchStock({
      businessId,
      productId: item.productId,
      batchId: bu.batchId,
      delta: sign * bu.qtyMain,
      unit: product.unit || 'Meter',
      allowNegative: direction === 'restore' ? true : allowNegative,
      session,
    });
    if (updatedBatch) {
      await BatchLog.create(
        [{
          businessId,
          batchId: updatedBatch._id,
          productId: item.productId,
          action: direction === 'deduct' ? 'STOCK_OUT' : 'STOCK_IN',
          quantityChanged: sign * bu.qtyMain,
          currentStock: updatedBatch.currentStock,
          documentType,
          documentNumber: invoiceNumber,
          userId,
        }],
        session ? { session } : undefined
      );
    }
  }
}

/**
 * Validates that requested sales quantities (batch and product level) do not exceed
 * available stock unless Business.allowNegativeStock is enabled.
 */
async function validateInvoiceBatchStock(
  businessId: string,
  lineItems: any[],
  previousLineItems: any[] = [],
  session: mongoose.ClientSession | null = null
): Promise<string | null> {
  const allowNegative = await isNegativeStockAllowed(businessId, session);

  const prevByBatch = new Map<string, number>();
  const prevByProduct = new Map<string, number>();

  for (const oldItem of previousLineItems || []) {
    if (!oldItem?.productId) continue;
    const pq = Product.findById(oldItem.productId);
    if (session) pq.session(session);
    const prod: any = await pq.lean();
    if (!prod) continue;
    const oldEnteredUnit = oldItem.enteredUnit || oldItem.unit || prod.unit;
    if (Array.isArray(oldItem.batches) && oldItem.batches.length > 0) {
      let itemTotal = 0;
      for (const b of oldItem.batches) {
        if (!b.batchId && !b.batchNo) continue;
        const bq = Batch.findOne({
          businessId,
          productId: oldItem.productId,
          ...(b.batchId ? { _id: b.batchId } : { batchNo: b.batchNo }),
        });
        if (session) bq.session(session);
        const bDoc: any = await bq.lean();
        const qtyMain = (oldEnteredUnit !== prod.unit && prod.secondaryUnit)
          ? convertToMainUnit(Number(b.quantity || 0), oldEnteredUnit, prod, bDoc)
          : Number(b.quantity || 0);
        const batchKey = bDoc ? String(bDoc._id) : `${String(oldItem.productId)}__${String(b.batchNo)}`;
        prevByBatch.set(batchKey, (prevByBatch.get(batchKey) || 0) + qtyMain);
        itemTotal += qtyMain;
      }
      prevByProduct.set(String(oldItem.productId), (prevByProduct.get(String(oldItem.productId)) || 0) + itemTotal);
    } else {
      const qtyMain = Number(oldItem.convertedQty) > 0
        ? Number(oldItem.convertedQty)
        : (oldItem.actualQty !== undefined && oldItem.actualQty !== null && Number(oldItem.actualQty) > 0
          ? Number(oldItem.actualQty)
          : Number(oldItem.quantity || 0));
      if (oldItem.batchId || oldItem.batchNo) {
        const bq = Batch.findOne({
          businessId,
          productId: oldItem.productId,
          ...(oldItem.batchId ? { _id: oldItem.batchId } : { batchNo: oldItem.batchNo }),
        });
        if (session) bq.session(session);
        const bDoc: any = await bq.lean();
        const batchKey = bDoc ? String(bDoc._id) : `${String(oldItem.productId)}__${String(oldItem.batchNo)}`;
        prevByBatch.set(batchKey, (prevByBatch.get(batchKey) || 0) + qtyMain);
      }
      prevByProduct.set(String(oldItem.productId), (prevByProduct.get(String(oldItem.productId)) || 0) + qtyMain);
    }
  }

  const reqByBatch = new Map<string, { bDoc: any; unit: string; qtyMain: number }>();
  const reqByProduct = new Map<string, { prod: any; qtyMain: number }>();

  for (const item of lineItems || []) {
    if (!item?.productId) continue;
    const pq = Product.findOne({ _id: item.productId, businessId });
    if (session) pq.session(session);
    const prod: any = await pq.lean();
    if (!prod) continue;
    const enteredUnit = item.enteredUnit || item.unit || prod.unit;

    if (Array.isArray(item.batches) && item.batches.length > 0) {
      let itemTotal = 0;
      for (const b of item.batches) {
        if (!b.batchId && !b.batchNo) continue;
        let bDoc: any;
        try {
          bDoc = await resolveStrictExistingBatch({
            businessId,
            productId: item.productId,
            batchId: b.batchId,
            batchNo: b.batchNo,
            session,
          });
        } catch (err: any) {
          return err.message;
        }
        const qtyMain = (enteredUnit !== prod.unit && prod.secondaryUnit)
          ? convertToMainUnit(Number(b.quantity || 0), enteredUnit, prod, bDoc)
          : Number(b.quantity || 0);
        const bKey = String(bDoc._id);
        const cur = reqByBatch.get(bKey) || { bDoc, unit: prod.unit || 'Meter', qtyMain: 0 };
        cur.qtyMain += qtyMain;
        reqByBatch.set(bKey, cur);
        itemTotal += qtyMain;
      }
      const pKey = String(item.productId);
      const pCur = reqByProduct.get(pKey) || { prod, qtyMain: 0 };
      pCur.qtyMain += itemTotal;
      reqByProduct.set(pKey, pCur);
    } else if (item.batchId || (item.batchNo && String(item.batchNo).trim())) {
      let bDoc: any;
      try {
        bDoc = await resolveStrictExistingBatch({
          businessId,
          productId: item.productId,
          batchId: item.batchId,
          batchNo: item.batchNo,
          session,
        });
      } catch (err: any) {
        return err.message;
      }
      let qtyMain: number;
      if (enteredUnit !== prod.unit && prod.secondaryUnit) {
        qtyMain = convertToMainUnit(Number(item.actualQty && item.actualQty > 0 ? item.actualQty : item.quantity || 0), enteredUnit, prod, bDoc);
      } else {
        qtyMain = item.actualQty !== undefined && item.actualQty !== null && Number(item.actualQty) > 0
          ? Number(item.actualQty)
          : Number(item.quantity || 0);
      }
      const bKey = String(bDoc._id);
      const cur = reqByBatch.get(bKey) || { bDoc, unit: prod.unit || 'Meter', qtyMain: 0 };
      cur.qtyMain += qtyMain;
      reqByBatch.set(bKey, cur);

      const pKey = String(item.productId);
      const pCur = reqByProduct.get(pKey) || { prod, qtyMain: 0 };
      pCur.qtyMain += qtyMain;
      reqByProduct.set(pKey, pCur);
    } else {
      const rawQty = item.actualQty !== undefined && item.actualQty !== null && Number(item.actualQty) > 0
        ? Number(item.actualQty)
        : Number(item.quantity || 0);
      if (prod.enableTracking && rawQty > 0) {
        return `Batch selection is required for batch-tracked item "${prod.name}". Please select an existing batch from the dropdown.`;
      }
      if (rawQty > 0 && prod.type !== 'service') {
        const qtyMain = (enteredUnit !== prod.unit && prod.secondaryUnit)
          ? convertToMainUnit(rawQty, enteredUnit, prod, null)
          : rawQty;
        const pKey = String(item.productId);
        const pCur = reqByProduct.get(pKey) || { prod, qtyMain: 0 };
        pCur.qtyMain += qtyMain;
        reqByProduct.set(pKey, pCur);
      }
    }
  }

  if (!allowNegative) {
    for (const [bKey, reqInfo] of Array.from(reqByBatch.entries())) {
      const prevQty = prevByBatch.get(bKey) || 0;
      const additionalRequired = normalizeStockQty(reqInfo.qtyMain - prevQty);
      if (additionalRequired > MIN_POSITIVE_STOCK) {
        const availNow = Number(reqInfo.bDoc.currentStock || 0);
        if (additionalRequired > availNow + MIN_POSITIVE_STOCK) {
          return formatInsufficientBatchError(Math.max(0, availNow + prevQty), reqInfo.unit);
        }
      }
    }
    for (const [pKey, reqInfo] of Array.from(reqByProduct.entries())) {
      if (reqInfo.prod.type === 'service') continue;
      const prevQty = prevByProduct.get(pKey) || 0;
      const additionalRequired = normalizeStockQty(reqInfo.qtyMain - prevQty);
      if (additionalRequired > MIN_POSITIVE_STOCK) {
        const availNow = Number(reqInfo.prod.currentStock || 0);
        if (additionalRequired > availNow + MIN_POSITIVE_STOCK) {
          return formatInsufficientBatchError(Math.max(0, availNow + prevQty), reqInfo.prod.unit || 'Meter');
        }
      }
    }
  }

  return null;
}

// Helper: generate next invoice number
const getNextInvoiceNumber = async (businessId: string, invoiceType: 'GST' | 'NON-GST' | 'Bill of Supply' = 'GST'): Promise<string> => {
  const docKey = invoiceType === 'GST' ? 'GST_INVOICE' : 'NON_GST_INVOICE';
  
  const business = await Business.findByIdAndUpdate(
    businessId,
    { $inc: { [`documentSequences.${docKey}.nextNumber`]: 1 } },
    { new: true }
  );
  
  if (!business) throw new Error('Business not found');
  
  const seqConfig = business.documentSequences?.get(docKey);
  const nextNum = seqConfig?.nextNumber || 1;
  // Use format if available, fallback to old prefix + year + counter if not configured yet
  const format = seqConfig?.format || (invoiceType === 'GST' ? `${business.invoicePrefix || 'INV'}-YYYY-SEQ` : `${business.nonGstInvoicePrefix || 'NON-GST'}-YYYY-SEQ`);
  
  return generateSequenceNumber(format, nextNum - 1, business.financialYearStart || 4);
};

// GET /api/v1/invoices/next-number
export const getPredictedInvoiceNumber = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const invoiceType = req.query.type === 'NON-GST' ? 'NON-GST' : 'GST';
    const docKey = invoiceType === 'GST' ? 'GST_INVOICE' : 'NON_GST_INVOICE';
    
    const business = await Business.findById(businessId);
    if (!business) {
      res.status(404).json({ message: 'Business not found' });
      return;
    }

    const seqConfig = business.documentSequences?.get(docKey);
    const nextNum = seqConfig?.nextNumber || 1;
    const format = seqConfig?.format || (invoiceType === 'GST' ? `${business.invoicePrefix || 'INV'}-YYYY-SEQ` : `${business.nonGstInvoicePrefix || 'NON-GST'}-YYYY-SEQ`);
    
    const nextInvoiceNumber = generateSequenceNumber(format, nextNum, business.financialYearStart || 4);
    
    res.json({ nextInvoiceNumber });
  } catch (e: any) {
    res.status(500).json({ message: e.message });
  }
};

// GET /api/v1/invoices/last-price
export const getCustomerLastPrice = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { customerId, productId } = req.query;
    if (!customerId || !productId) {
      res.status(400).json({ message: 'customerId and productId are required' });
      return;
    }
    
    // Find the most recent 5 invoices for this customer that contains this product
    const invoices = await Invoice.find({
      businessId: req.user!.businessId,
      customerId: customerId as string,
      'lineItems.productId': productId as string,
      status: { $ne: 'cancelled' }
    }).sort({ invoiceDate: -1 }).limit(5).lean();

    if (!invoices || invoices.length === 0) {
      res.json({ lastPrice: null, lastPrices: [] });
      return;
    }

    const lastPrices = invoices.map(inv => {
      const lineItem = inv.lineItems.find((item: any) => item.productId?.toString() === productId);
      return {
        price: lineItem?.rate || 0,
        date: inv.invoiceDate,
        invoiceNumber: inv.invoiceNumber
      };
    });

    res.json({ 
      lastPrice: lastPrices[0].price, 
      invoiceDate: lastPrices[0].date,
      lastPrices 
    });
  } catch (e: any) {
    res.status(500).json({ message: e.message });
  }
};

// GET /api/v1/invoices
export const getInvoices = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { from, to, status, customerId, invoiceNumber, search, page = '1', limit = '20' } = req.query as any;
    const businessId = req.user!.businessId;
    const query: any = { businessId };
    if (status) query.status = status;
    if (customerId) query.customerId = customerId;
    if (invoiceNumber) query.invoiceNumber = invoiceNumber;
    if (from || to) {
      query.invoiceDate = {};
      if (from) query.invoiceDate.$gte = new Date(from);
      if (to) query.invoiceDate.$lte = new Date(to);
    }
    const term = String(search || '').trim();
    if (term) {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = { $regex: escaped, $options: 'i' };
      const matchingCustomers = await Customer.find({
        businessId,
        $or: [
          { name: regex },
          { mobile: regex },
          { phoneNo: regex },
          { contactPersonNumber: regex },
          { tradeName: regex },
          { gstin: regex },
        ],
      })
        .select('_id')
        .lean();

      const orConditions: any[] = [
        { invoiceNumber: regex },
        { 'customerSnapshot.name': regex },
        { 'customerSnapshot.mobile': regex },
        { 'customerSnapshot.contactPersonNumber': regex },
        { 'customerSnapshot.address': regex },
        { 'customerSnapshot.gstin': regex },
        { contactNo: regex },
        { placeOfSupply: regex },
        { soldBy: regex },
        { paymentMode: regex },
        { notes: regex },
        { remarks: regex },
        { 'lineItems.productName': regex },
        { 'lineItems.batchNo': regex },
      ];
      if (matchingCustomers.length > 0) {
        orConditions.push({ customerId: { $in: matchingCustomers.map((c: any) => c._id) } });
      }
      const numVal = Number(term);
      if (!isNaN(numVal) && isFinite(numVal)) {
        orConditions.push({ grandTotal: numVal }, { balance: numVal });
      }
      query.$or = orConditions;
    }
    const pageNum = Math.max(1, parseInt(page) || 1);
    const limitNum = Math.max(1, Math.min(1000, parseInt(limit) || 20));
    const skip = (pageNum - 1) * limitNum;
    const [invoices, total] = await Promise.all([
      Invoice.find(query)
        .populate('customerId', 'name mobile phoneNo')
        .sort({ invoiceDate: -1, createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      Invoice.countDocuments(query),
    ]);
    res.json({ invoices, total, page: pageNum, pages: Math.max(1, Math.ceil(total / limitNum)) });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// GET /api/v1/invoices/:id
export const getInvoice = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const invoice = await Invoice.findOne({ _id: req.params['id'], businessId: req.user!.businessId })
      .populate('customerId', 'name mobile email gstin billingAddress')
      .populate('createdBy', 'name')
      .populate('paymentHistory.bankId', 'bankName accountNumber');
    if (!invoice) { res.status(404).json({ message: 'Invoice not found' }); return; }
    res.json({ invoice });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// GET /api/v1/invoices/public/:id
export const getPublicInvoice = async (req: Request, res: Response): Promise<void> => {
  try {
    const invoice = await Invoice.findById(req.params['id'])
      .populate('customerId', 'name mobile email gstin billingAddress')
      .populate('createdBy', 'name')
      .populate('paymentHistory.bankId', 'bankName accountNumber');
    if (!invoice) { res.status(404).json({ message: 'Invoice not found' }); return; }
    res.json({ invoice });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// POST /api/v1/invoices
export const createInvoice = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const {
      customerId, customerSnapshot, placeOfSupply, isInterState,
      lineItems, paymentMode, amountReceived, shippingCharge, dueDate, notes,
      termsAndConditions, isReverseCharge, printDescription, status, invoiceType, shippingAddress,
      txnId, deliveryTerms, deliveryRemarks, paymentHistory,
      discountAmount, roundOff, invoiceDate, appliedSchemes
    } = req.body;

    if (!lineItems || lineItems.length === 0) {
      res.status(400).json({ message: 'At least one line item is required' });
      return;
    }

    const businessId = req.user!.businessId;
    const invType = invoiceType?.toUpperCase() === 'NON-GST' ? 'NON-GST' : invoiceType === 'Bill of Supply' ? 'Bill of Supply' : 'GST';
    const totals = calculateInvoiceTotals(lineItems, !!isInterState, invoiceType?.toUpperCase() === 'NON-GST' || invoiceType === 'Bill of Supply');
    const received = Number(amountReceived) || 0;
    const shipping = Number(shippingCharge) || 0;
    const dAmount = Number(discountAmount) || 0;
    const rOff = Number(roundOff) || 0;
    totals.grandTotal = Math.round((totals.grandTotal - dAmount + shipping + rOff) * 100) / 100;
    const balance = Math.round((totals.grandTotal - received) * 100) / 100;

    // Pre-validate batch & product stock before generating invoice sequence or opening transaction
    const preErr = await validateInvoiceBatchStock(businessId, lineItems);
    if (preErr) {
      res.status(400).json({ message: preErr });
      return;
    }

    const invoiceNumber = await getNextInvoiceNumber(businessId, invType);

    const invoice = await runWithTransactionFallback(async (session) => {
      const allowNegative = await isNegativeStockAllowed(businessId, session);
      const txBatchErr = await validateInvoiceBatchStock(businessId, lineItems, [], session);
      if (txBatchErr) {
        throw new InventoryValidationError(txBatchErr, 400);
      }

      // Deduct stock atomically inside the transaction
      for (const item of totals.lineItems as any[]) {
        const hasStockQty =
          Number(item.quantity) > 0 ||
          Number(item.actualQty) > 0 ||
          (Array.isArray(item.batches) && item.batches.some((b: any) => Number(b?.quantity) > 0));
        if (item.productId && hasStockQty) {
          try {
            await applyInvoiceLineStockChange({
              businessId,
              userId: req.user!.userId,
              invoiceNumber,
              item,
              direction: 'deduct',
              attachAudit: true,
              allowNegative,
              session,
            });
          } catch (stockErr: any) {
            if (
              stockErr instanceof InventoryValidationError ||
              stockErr.message?.includes('conversion rate') ||
              stockErr.message?.includes('Second Unit')
            ) {
              throw new InventoryValidationError(stockErr.message, 400);
            }
            throw stockErr;
          }
        }
      }

      const [createdInv] = await Invoice.create(
        [{
          businessId,
          invoiceNumber,
          invoiceType: invType,
          invoiceDate: invoiceDate ? new Date(invoiceDate) : new Date(),
          dueDate,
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
          discountAmount: dAmount,
          amountReceived: received,
          shippingCharge: shipping,
          roundOff: rOff,
          balance,
          paymentMode: paymentMode || 'Cash',
          paymentHistory: paymentHistory || [],
          txnId,
          deliveryTerms,
          deliveryRemarks,
          status: status || (received + 0.05 >= totals.grandTotal ? 'paid' : received > 0 ? 'partial' : 'draft'),
          notes,
          termsAndConditions,
          isReverseCharge: !!isReverseCharge,
          printDescription: !!printDescription,
          createdBy: req.user!.userId,
        }],
        session ? { session } : undefined
      );
      return createdInv;
    });

    // Record in ledger
    await AccountingService.recordSalesInvoice(invoice);

    // Track UPI payment(s) for reconciliation report
    try {
      const history = Array.isArray(paymentHistory) ? paymentHistory : [];
      const upiRows = history.filter((h: any) => String(h.mode || '').toLowerCase().includes('upi') && Number(h.amount) > 0);
      if (upiRows.length > 0) {
        for (let i = 0; i < upiRows.length; i++) {
          const h = upiRows[i];
          await recordUpiPaymentTransaction({
            businessId,
            customerId: customerId || undefined,
            customerName: customerSnapshot?.name || 'Walk-in Customer',
            invoiceId: String(invoice._id),
            invoiceNumber: invoice.invoiceNumber,
            receiptNumber: invoice.invoiceNumber,
            paymentDate: h.date ? new Date(h.date) : invoice.invoiceDate,
            amount: Number(h.amount),
            paymentMode: h.mode,
            upiApp: h.upiApp || req.body.upiApp,
            bankId: h.bankId,
            utrNumber: h.utrNumber || h.txnId || txnId,
            receivedByUserId: req.user!.userId,
            notes,
            source: 'Invoice',
            sourceKey: `inv:${invoice._id}:hist:${i}`,
          });
        }
      } else if (String(paymentMode || '').toLowerCase().includes('upi') && received > 0) {
        await recordUpiPaymentTransaction({
          businessId,
          customerId: customerId || undefined,
          customerName: customerSnapshot?.name || 'Walk-in Customer',
          invoiceId: String(invoice._id),
          invoiceNumber: invoice.invoiceNumber,
          receiptNumber: invoice.invoiceNumber,
          paymentDate: invoice.invoiceDate,
          amount: received,
          paymentMode,
          upiApp: req.body.upiApp,
          bankId: req.body.paymentBankId,
          utrNumber: txnId,
          receivedByUserId: req.user!.userId,
          notes,
          source: 'Invoice',
          sourceKey: `inv:${invoice._id}:main`,
        });
      }
    } catch (upiErr) {
      console.error('UPI tracking error on createInvoice:', upiErr);
    }

    // Record discount usage if any schemes were applied
    if (appliedSchemes && Array.isArray(appliedSchemes) && appliedSchemes.length > 0) {
      for (const scheme of appliedSchemes) {
        await DiscountUsage.create({
          businessId,
          schemeId: scheme.schemeId,
          invoiceId: invoice._id,
          customerId: customerId || undefined,
          discountAmount: scheme.amount
        });
        
        await DiscountAuditLog.create({
          businessId,
          userId: req.user!.userId,
          action: 'APPLIED',
          schemeId: scheme.schemeId,
          invoiceId: invoice._id,
          newValue: scheme.amount,
          reason: 'Applied via Sales Invoice'
        });
      }
    }

    res.status(201).json({ message: 'Invoice created', invoice });
  } catch (e: any) {
    const code = e instanceof InventoryValidationError ? e.statusCode : 500;
    res.status(code).json({ message: e.message });
  }
};

// PUT /api/v1/invoices/:id
export const updateInvoice = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const {
      customerId, customerSnapshot, placeOfSupply, isInterState,
      lineItems, paymentMode, amountReceived, shippingCharge, dueDate, notes,
      termsAndConditions, isReverseCharge, printDescription, status, invoiceDate, invoiceType,
      txnId, deliveryTerms, deliveryRemarks, paymentHistory,
      discountAmount, roundOff, appliedSchemes
    } = req.body;

    if (!lineItems || lineItems.length === 0) {
      res.status(400).json({ message: 'At least one line item is required' });
      return;
    }

    const businessId = req.user!.businessId;
    const existingInvoice = await Invoice.findOne({ _id: id, businessId });
    if (!existingInvoice) { res.status(404).json({ message: 'Invoice not found' }); return; }

    const totals = calculateInvoiceTotals(lineItems, !!isInterState, invoiceType?.toUpperCase() === 'NON-GST' || invoiceType === 'Bill of Supply');
    const received = Number(amountReceived) || 0;
    const shipping = Number(shippingCharge) || 0;
    const dAmount = Number(discountAmount) || 0;
    const rOff = Number(roundOff) || 0;
    totals.grandTotal = Math.round((totals.grandTotal - dAmount + shipping + rOff) * 100) / 100;
    const balance = Math.round((totals.grandTotal - received) * 100) / 100;

    let updatedInvoiceDate = existingInvoice.invoiceDate;
    if (invoiceDate) {
      const newDateStr = new Date(invoiceDate).toISOString().split('T')[0];
      const oldDateStr = new Date(existingInvoice.invoiceDate).toISOString().split('T')[0];
      if (newDateStr !== oldDateStr) {
        updatedInvoiceDate = new Date(invoiceDate);
      }
    }

    const updatedInvoice = await runWithTransactionFallback(async (session) => {
      const allowNegative = await isNegativeStockAllowed(businessId, session);
      const nextStatus = status || (received + 0.05 >= totals.grandTotal ? 'paid' : received > 0 ? 'partial' : 'draft');

      // Determine only items whose stock allocation actually changed
      let oldToRestore: any[] = [];
      let newToDeduct: any[] = [];
      if (existingInvoice.status === 'cancelled' && nextStatus !== 'cancelled') {
        newToDeduct = totals.lineItems as any[];
      } else if (existingInvoice.status !== 'cancelled' && nextStatus === 'cancelled') {
        oldToRestore = existingInvoice.lineItems as any[];
      } else if (existingInvoice.status !== 'cancelled' && nextStatus !== 'cancelled') {
        const diff = diffUnchangedStockItems(existingInvoice.lineItems || [], totals.lineItems || []);
        oldToRestore = diff.changedOldItems;
        newToDeduct = diff.changedNewItems as any[];
      }

      if (newToDeduct.length > 0) {
        const batchStockErr = await validateInvoiceBatchStock(businessId, newToDeduct, oldToRestore, session);
        if (batchStockErr) {
          throw new InventoryValidationError(batchStockErr, 400);
        }
      }

      // Compute old vs new quantities on changed items so net reductions never block on pre-existing negative stock
      const oldQtyByProd = new Map<string, number>();
      for (const oi of oldToRestore) {
        if (!oi?.productId) continue;
        const k = String(oi.productId);
        const q = Number(oi.convertedQty) > 0
          ? Number(oi.convertedQty)
          : (oi.actualQty !== undefined && oi.actualQty !== null && Number(oi.actualQty) > 0 ? Number(oi.actualQty) : Number(oi.quantity || 0));
        oldQtyByProd.set(k, (oldQtyByProd.get(k) || 0) + q);
      }
      const newQtyByProd = new Map<string, number>();
      for (const ni of newToDeduct) {
        if (!ni?.productId) continue;
        const k = String(ni.productId);
        const q = ni.actualQty !== undefined && ni.actualQty !== null && Number(ni.actualQty) > 0 ? Number(ni.actualQty) : Number(ni.quantity || 0);
        newQtyByProd.set(k, (newQtyByProd.get(k) || 0) + q);
      }

      // Reverse only changed/removed stock deductions
      for (const oldItem of oldToRestore) {
        if (oldItem.productId) {
          await applyInvoiceLineStockChange({
            businessId,
            userId: req.user!.userId,
            invoiceNumber: existingInvoice.invoiceNumber,
            documentType: 'Invoice',
            item: oldItem,
            direction: 'restore',
            allowNegative: true,
            session,
          });
        }
      }

      // Apply only changed/added stock deductions
      for (const item of newToDeduct) {
        if (item.productId) {
          const pKey = String(item.productId);
          const isNetDecreaseOrSame = (newQtyByProd.get(pKey) || 0) <= (oldQtyByProd.get(pKey) || 0) + MIN_POSITIVE_STOCK;
          await applyInvoiceLineStockChange({
            businessId,
            userId: req.user!.userId,
            invoiceNumber: req.body.invoiceNumber || existingInvoice.invoiceNumber,
            documentType: 'Invoice',
            item,
            direction: 'deduct',
            attachAudit: true,
            allowNegative: allowNegative || isNetDecreaseOrSame,
            session,
          });
        }
      }

      return await Invoice.findByIdAndUpdate(
        id,
        {
          invoiceType: invoiceType?.toUpperCase() === 'NON-GST' ? 'NON-GST' : invoiceType === 'Bill of Supply' ? 'Bill of Supply' : 'GST',
          dueDate: dueDate || existingInvoice.dueDate,
          invoiceDate: updatedInvoiceDate,
          customerId: customerId || undefined,
          customerSnapshot: customerSnapshot || existingInvoice.customerSnapshot,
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
          discountAmount: dAmount,
          amountReceived: received,
          shippingCharge: shipping,
          roundOff: rOff,
          balance,
          paymentMode: paymentMode || existingInvoice.paymentMode,
          paymentHistory: paymentHistory || existingInvoice.paymentHistory,
          txnId: txnId !== undefined ? txnId : existingInvoice.txnId,
          deliveryTerms: deliveryTerms !== undefined ? deliveryTerms : existingInvoice.deliveryTerms,
          deliveryRemarks: deliveryRemarks !== undefined ? deliveryRemarks : existingInvoice.deliveryRemarks,
          status: status || (received + 0.05 >= totals.grandTotal ? 'paid' : received > 0 ? 'partial' : 'draft'),
          notes,
          termsAndConditions,
          isReverseCharge: !!isReverseCharge,
          printDescription: printDescription !== undefined ? !!printDescription : existingInvoice.printDescription,
        },
        { new: true, session: session || undefined }
      );
    });

    // Sync Ledger: Reverse old, record new
    await AccountingService.reverseInvoice(existingInvoice);
    await AccountingService.recordSalesInvoice(updatedInvoice);

    // Sync UPI tracking on invoice update
    try {
      const history = Array.isArray(updatedInvoice?.paymentHistory) ? updatedInvoice!.paymentHistory : [];
      const upiRows = history.filter((h: any) => String(h.mode || '').toLowerCase().includes('upi') && Number(h.amount) > 0);
      if (upiRows.length > 0) {
        for (let i = 0; i < upiRows.length; i++) {
          const h = upiRows[i];
          await recordUpiPaymentTransaction({
            businessId,
            customerId: customerId || undefined,
            customerName: updatedInvoice?.customerSnapshot?.name || 'Walk-in Customer',
            invoiceId: String(updatedInvoice!._id),
            invoiceNumber: updatedInvoice!.invoiceNumber,
            receiptNumber: updatedInvoice!.invoiceNumber,
            paymentDate: h.date ? new Date(h.date) : updatedInvoice!.invoiceDate,
            amount: Number(h.amount),
            paymentMode: h.mode,
            upiApp: h.upiApp || req.body.upiApp,
            bankId: h.bankId ? String(h.bankId) : undefined,
            utrNumber: h.utrNumber || h.txnId || updatedInvoice?.txnId,
            receivedByUserId: req.user!.userId,
            notes,
            source: 'Invoice',
            sourceKey: `inv:${updatedInvoice!._id}:hist:${i}`,
          });
        }
      } else if (String(updatedInvoice?.paymentMode || '').toLowerCase().includes('upi') && received > 0) {
        await recordUpiPaymentTransaction({
          businessId,
          customerId: customerId || undefined,
          customerName: updatedInvoice?.customerSnapshot?.name || 'Walk-in Customer',
          invoiceId: String(updatedInvoice!._id),
          invoiceNumber: updatedInvoice!.invoiceNumber,
          receiptNumber: updatedInvoice!.invoiceNumber,
          paymentDate: updatedInvoice!.invoiceDate,
          amount: received,
          paymentMode: updatedInvoice!.paymentMode,
          upiApp: req.body.upiApp,
          bankId: req.body.paymentBankId,
          utrNumber: updatedInvoice?.txnId,
          receivedByUserId: req.user!.userId,
          notes,
          source: 'Invoice',
          sourceKey: `inv:${updatedInvoice!._id}:main`,
        });
      }
    } catch (upiErr) {
      console.error('UPI tracking error on updateInvoice:', upiErr);
    }

    // Update discount usage if any schemes were applied
    if (appliedSchemes && Array.isArray(appliedSchemes)) {
      // For simplicity in update, we remove old usage for this invoice and add new
      await DiscountUsage.deleteMany({ invoiceId: id });
      
      for (const scheme of appliedSchemes) {
        await DiscountUsage.create({
          businessId,
          schemeId: scheme.schemeId,
          invoiceId: updatedInvoice!._id,
          customerId: customerId || undefined,
          discountAmount: scheme.amount
        });
        
        await DiscountAuditLog.create({
          businessId,
          userId: req.user!.userId,
          action: 'UPDATED',
          schemeId: scheme.schemeId,
          invoiceId: updatedInvoice!._id,
          newValue: scheme.amount,
          reason: 'Updated via Sales Invoice Edit'
        });
      }
    }

    res.json({ message: 'Invoice updated', invoice: updatedInvoice });
  } catch (e: any) {
    const code = e instanceof InventoryValidationError ? e.statusCode : 500;
    res.status(code).json({ message: e.message });
  }
};

// PUT /api/v1/invoices/:id/status
export const updateInvoiceStatus = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { status, amountReceived, paymentMode, paymentBankId, paymentDate, paymentAmount, upiApp, utrNumber, referenceNo } = req.body;
    const invoice = await Invoice.findOne({ _id: req.params['id'], businessId: req.user!.businessId });
    if (!invoice) { res.status(404).json({ message: 'Invoice not found' }); return; }

    if (status) invoice.status = status;
    
    // Only process payment if an actual payment was made
    if (paymentAmount !== undefined && Number(paymentAmount) > 0) {
      const pAmt = Number(paymentAmount);
      invoice.amountReceived = (invoice.amountReceived || 0) + pAmt;
      invoice.balance = invoice.grandTotal - invoice.amountReceived;
      if (paymentMode) invoice.paymentMode = paymentMode;
      if (invoice.amountReceived + 0.05 >= invoice.grandTotal) invoice.status = 'paid';
      else if (invoice.amountReceived > 0) invoice.status = 'partial';

      const cleanRef = utrNumber || referenceNo || '';
      if (!Array.isArray(invoice.paymentHistory)) invoice.paymentHistory = [];
      invoice.paymentHistory.push({
        amount: pAmt,
        mode: (paymentMode || 'Cash') as any,
        date: paymentDate ? new Date(paymentDate) : new Date(),
        txnId: cleanRef || undefined,
        upiApp: upiApp || undefined,
        utrNumber: cleanRef || undefined,
        bankId: paymentBankId || undefined,
      });
      
      // Record the specific payment in the ledger tied to invoice._id so edits/reversals stay deduplicated
      await AccountingService.recordCustomerPayment(
        invoice.businessId.toString(),
        invoice.customerId!.toString(),
        pAmt,
        paymentMode || 'Cash',
        paymentDate ? new Date(paymentDate) : new Date(),
        cleanRef || invoice.invoiceNumber,
        `Payment against Invoice #${invoice.invoiceNumber}`,
        paymentBankId,
        invoice._id.toString()
      );

      if (String(paymentMode || '').toLowerCase().includes('upi')) {
        await recordUpiPaymentTransaction({
          businessId: invoice.businessId.toString(),
          customerId: invoice.customerId ? invoice.customerId.toString() : undefined,
          customerName: invoice.customerSnapshot?.name || 'Customer',
          invoiceId: String(invoice._id),
          invoiceNumber: invoice.invoiceNumber,
          receiptNumber: invoice.invoiceNumber,
          paymentDate: paymentDate ? new Date(paymentDate) : new Date(),
          amount: pAmt,
          paymentMode: paymentMode || 'UPI',
          upiApp: upiApp || 'Shop QR',
          bankId: paymentBankId,
          utrNumber: cleanRef,
          receivedByUserId: req.user!.userId,
          source: 'QuickPayment',
          sourceKey: `inv:${invoice._id}:hist:${invoice.paymentHistory.length - 1}`,
        }).catch(() => {});
      }
    } else if (amountReceived !== undefined) {
      // Fallback for simple status updates without specific payment details
      invoice.amountReceived = Number(amountReceived);
      invoice.balance = invoice.grandTotal - invoice.amountReceived;
      if (paymentMode) invoice.paymentMode = paymentMode;
      if (invoice.amountReceived + 0.05 >= invoice.grandTotal) invoice.status = 'paid';
      else if (invoice.amountReceived > 0) invoice.status = 'partial';
    }

    await invoice.save();
    
    // We do NOT reverse and recreate the whole invoice ledger here if it's just a payment
    // But we need to ensure the customer balance is synced
    await AccountingService.updateCustomerBalance(invoice.customerId!, invoice.businessId.toString());

    res.json({ message: 'Invoice updated', invoice });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// DELETE /api/v1/invoices/:id  (soft cancel)
export const cancelInvoice = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const invoice = await Invoice.findOne({ _id: req.params['id'], businessId });
    if (!invoice) { res.status(404).json({ message: 'Invoice not found' }); return; }

    if (invoice.status === 'cancelled') {
      res.status(400).json({ message: 'Invoice is already cancelled' }); return;
    }

    // Reverse stock for all line items (invoice deducted stock, so we add it back)
    for (const item of invoice.lineItems) {
      if (item.productId) {
        try {
          await applyInvoiceLineStockChange({
            businessId,
            userId: req.user!.userId,
            invoiceNumber: invoice.invoiceNumber,
            documentType: 'Invoice',
            item,
            direction: 'restore',
          });
        } catch (stockErr) {
          console.error(`Failed to reverse stock for product ${item.productId}:`, stockErr);
        }
      }
    }

    invoice.status = 'cancelled' as any;
    await invoice.save();
    
    // Sync Ledger
    await AccountingService.reverseInvoice(invoice);
    
    res.json({ message: 'Invoice cancelled', invoice });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// DELETE /api/v1/invoices/:id/hard  (permanent delete — only for cancelled invoices)
export const hardDeleteInvoice = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const invoice = await Invoice.findOne({ _id: req.params['id'], businessId });
    if (!invoice) { res.status(404).json({ message: 'Invoice not found' }); return; }

    if (invoice.status !== 'cancelled') {
      res.status(400).json({ message: 'Only cancelled invoices can be permanently deleted. Please cancel the invoice first.' });
      return;
    }

    await Invoice.findByIdAndDelete(invoice._id);
    res.json({ message: 'Invoice permanently deleted' });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// GET /api/v1/invoices/analytics/summary
export const getSalesSummary = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const now = new Date();
    const { period } = req.query as any;
    
    let startDate = new Date(now.getFullYear(), now.getMonth(), 1);
    if (period === 'today') startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    else if (period === 'week') { startDate = new Date(now); startDate.setDate(now.getDate() - now.getDay()); startDate.setHours(0,0,0,0); }
    else if (period === 'year') startDate = new Date(now.getFullYear(), 0, 1);

    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const [monthSales, todaySales, outstanding, totalReceived] = await Promise.all([
      Invoice.aggregate([
        { $match: { businessId: new (require('mongoose').Types.ObjectId)(businessId), invoiceDate: { $gte: startDate }, status: { $ne: 'cancelled' } } },
        { $group: { _id: null, total: { $sum: '$grandTotal' }, count: { $sum: 1 } } },
      ]),
      Invoice.aggregate([
        { $match: { businessId: new (require('mongoose').Types.ObjectId)(businessId), invoiceDate: { $gte: startOfDay }, status: { $ne: 'cancelled' } } },
        { $group: { _id: null, total: { $sum: '$grandTotal' }, count: { $sum: 1 } } },
      ]),
      Customer.aggregate([
        { $match: { businessId: new (require('mongoose').Types.ObjectId)(businessId), currentBalance: { $gt: 0 } } },
        { $group: { _id: null, total: { $sum: '$currentBalance' } } },
      ]),
      Invoice.aggregate([
        { $match: { businessId: new (require('mongoose').Types.ObjectId)(businessId), status: { $ne: 'cancelled' } } },
        { $group: { _id: null, total: { $sum: '$amountReceived' } } },
      ]),
    ]);

    res.json({
      monthSales: monthSales[0]?.total || 0,
      monthInvoiceCount: monthSales[0]?.count || 0,
      todaySales: todaySales[0]?.total || 0,
      outstanding: outstanding[0]?.total || 0,
      totalReceived: totalReceived[0]?.total || 0,
    });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// GET /api/v1/invoices/due-alerts
// Returns persistent due alerts for unpaid/partial customer invoices whose dueDate <= today,
// plus all pending invoices with invoiceDate, dueDate, and daysLeft timer.
export const getInvoiceDueAlerts = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const invoices = await Invoice.find({
      businessId,
      status: { $nin: ['paid', 'cancelled', 'draft'] },
      balance: { $gt: 0.05 },
    })
      .populate('customerId', 'name mobile currentBalance')
      .sort({ dueDate: 1, invoiceDate: 1 })
      .lean();

    const mapped = invoices.map((inv: any) => {
      const effectiveDue = inv.dueDate ? new Date(inv.dueDate) : new Date(inv.invoiceDate);
      const dueMid = new Date(effectiveDue);
      dueMid.setHours(0, 0, 0, 0);
      const daysLeft = Math.round((dueMid.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      const dueStatus = daysLeft < 0 ? 'overdue' : daysLeft === 0 ? 'due_today' : 'upcoming';
      const dueLabel =
        daysLeft < 0
          ? `Overdue by ${Math.abs(daysLeft)} day${Math.abs(daysLeft) === 1 ? '' : 's'}`
          : daysLeft === 0
            ? 'Due Today'
            : `${daysLeft} day${daysLeft === 1 ? '' : 's'} left`;

      return {
        _id: inv._id,
        invoiceNumber: inv.invoiceNumber,
        invoiceDate: inv.invoiceDate,
        dueDate: effectiveDue,
        customerId: inv.customerId?._id || inv.customerId || null,
        customer: inv.customerId && typeof inv.customerId === 'object' ? inv.customerId : null,
        customerName: inv.customerId?.name || inv.customerSnapshot?.name || 'Walk-in Customer',
        customerMobile: inv.customerId?.mobile || inv.customerSnapshot?.mobile || inv.contactNo || '',
        grandTotal: inv.grandTotal || 0,
        amountReceived: inv.amountReceived || 0,
        balance: inv.balance || 0,
        status: inv.status,
        daysLeft,
        dueStatus,
        dueLabel,
      };
    });

    const dueAlerts = mapped.filter(b => b.daysLeft <= 0);
    const dueTodayBills = dueAlerts.filter(b => b.daysLeft === 0);
    const overdueBills = dueAlerts.filter(b => b.daysLeft < 0);

    res.json({
      dueAlerts,
      dueTodayAlerts: dueTodayBills,
      overdueAlerts: overdueBills,
      allPendingBills: mapped,
      summary: {
        dueTodayCount: dueTodayBills.length,
        overdueCount: overdueBills.length,
        dueTodayAmount: dueTodayBills.reduce((s, b) => s + b.balance, 0),
        overdueAmount: overdueBills.reduce((s, b) => s + b.balance, 0),
        totalAlertCount: dueAlerts.length,
        totalAlertAmount: dueAlerts.reduce((s, b) => s + b.balance, 0),
        totalPendingCount: mapped.length,
        totalPendingAmount: mapped.reduce((s, b) => s + b.balance, 0),
      },
    });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};
