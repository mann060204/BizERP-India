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

/**
 * Validates that explicitly selected batch quantities on an invoice do not exceed
 * available Batch.currentStock (accounting for previously saved qty when editing).
 */
async function validateInvoiceBatchStock(
  businessId: string,
  lineItems: any[],
  previousLineItems: any[] = []
): Promise<string | null> {
  const prevByBatch = new Map<string, number>();
  for (const oldItem of previousLineItems || []) {
    if (!oldItem?.productId) continue;
    const prod = await Product.findById(oldItem.productId).lean();
    if (!prod) continue;
    const oldEnteredUnit = oldItem.enteredUnit || oldItem.unit || prod.unit;
    if (Array.isArray(oldItem.batches) && oldItem.batches.length > 0) {
      for (const b of oldItem.batches) {
        if (!b.batchNo) continue;
        const bDoc = await Batch.findOne({ businessId, productId: oldItem.productId, batchNo: b.batchNo }).lean();
        const qtyMain = (oldEnteredUnit !== prod.unit && prod.secondaryUnit)
          ? convertToMainUnit(Number(b.quantity || 0), oldEnteredUnit, prod, bDoc)
          : Number(b.quantity || 0);
        const key = `${String(oldItem.productId)}__${String(b.batchNo)}`;
        prevByBatch.set(key, (prevByBatch.get(key) || 0) + qtyMain);
      }
    } else if (oldItem.batchNo) {
      const qtyMain = oldItem.actualQty !== undefined && oldItem.actualQty !== null
        ? Number(oldItem.actualQty)
        : Number(oldItem.quantity || 0);
      const key = `${String(oldItem.productId)}__${String(oldItem.batchNo)}`;
      prevByBatch.set(key, (prevByBatch.get(key) || 0) + qtyMain);
    }
  }

  const reqByBatch = new Map<string, { productId: any; batchNo: string; productName: string; unit: string; qtyMain: number }>();
  for (const item of lineItems || []) {
    if (!item?.productId) continue;
    const hasBatch = (Array.isArray(item.batches) && item.batches.length > 0) || Boolean(item.batchNo);
    if (!hasBatch) continue;

    const prod = await Product.findById(item.productId).lean();
    if (!prod) continue;
    const enteredUnit = item.enteredUnit || item.unit || prod.unit;

    if (Array.isArray(item.batches) && item.batches.length > 0) {
      for (const b of item.batches) {
        if (!b.batchNo) continue;
        const bDoc = await Batch.findOne({ businessId, productId: item.productId, batchNo: b.batchNo }).lean();
        const qtyMain = (enteredUnit !== prod.unit && prod.secondaryUnit)
          ? convertToMainUnit(Number(b.quantity || 0), enteredUnit, prod, bDoc)
          : Number(b.quantity || 0);
        const key = `${String(item.productId)}__${String(b.batchNo)}`;
        const cur = reqByBatch.get(key) || { productId: item.productId, batchNo: b.batchNo, productName: prod.name, unit: prod.unit, qtyMain: 0 };
        cur.qtyMain += qtyMain;
        reqByBatch.set(key, cur);
      }
    } else if (item.batchNo) {
      const bDoc = await Batch.findOne({ businessId, productId: item.productId, batchNo: item.batchNo }).lean();
      let qtyMain: number;
      if (enteredUnit !== prod.unit && prod.secondaryUnit) {
        qtyMain = convertToMainUnit(Number(item.actualQty && item.actualQty > 0 ? item.actualQty : item.quantity || 0), enteredUnit, prod, bDoc);
      } else {
        qtyMain = item.actualQty !== undefined && item.actualQty !== null && item.actualQty > 0
          ? Number(item.actualQty)
          : Number(item.quantity || 0);
      }
      const key = `${String(item.productId)}__${String(item.batchNo)}`;
      const cur = reqByBatch.get(key) || { productId: item.productId, batchNo: item.batchNo, productName: prod.name, unit: prod.unit, qtyMain: 0 };
      cur.qtyMain += qtyMain;
      reqByBatch.set(key, cur);
    }
  }

  for (const [key, reqInfo] of Array.from(reqByBatch.entries())) {
    const bDoc = await Batch.findOne({ businessId, productId: reqInfo.productId, batchNo: reqInfo.batchNo }).lean();
    if (!bDoc) continue;
    const maxAvail = Number(bDoc.currentStock || 0) + (prevByBatch.get(key) || 0);
    if (reqInfo.qtyMain > maxAvail + 0.001) {
      return `Batch ${reqInfo.batchNo} (${reqInfo.productName}) only has ${Math.max(0, Math.round(maxAvail * 1000) / 1000)} ${reqInfo.unit} available, but ${Math.round(reqInfo.qtyMain * 1000) / 1000} ${reqInfo.unit} was requested.`;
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
        .limit(limitNum),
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
    const batchStockErr = await validateInvoiceBatchStock(businessId, lineItems);
    if (batchStockErr) {
      res.status(400).json({ message: batchStockErr });
      return;
    }

    const invType = invoiceType?.toUpperCase() === 'NON-GST' ? 'NON-GST' : invoiceType === 'Bill of Supply' ? 'Bill of Supply' : 'GST';
    const invoiceNumber = await getNextInvoiceNumber(businessId, invType);
    const totals = calculateInvoiceTotals(lineItems, !!isInterState, invoiceType?.toUpperCase() === 'NON-GST' || invoiceType === 'Bill of Supply');
    const received = Number(amountReceived) || 0;
    const shipping = Number(shippingCharge) || 0;
    const dAmount = Number(discountAmount) || 0;
    const rOff = Number(roundOff) || 0;
    totals.grandTotal = Math.round((totals.grandTotal - dAmount + shipping + rOff) * 100) / 100;
    const balance = Math.round((totals.grandTotal - received) * 100) / 100;

    // Deduct stock for product items (with dual-unit conversion)
    for (const item of lineItems) {
      if (item.productId && item.quantity > 0) {
        try {
          // Fetch the product to get unit configuration
          const product = await Product.findById(item.productId).lean();
          if (!product) continue;

          // Determine which unit was entered (fall back to item.unit if not set)
          const enteredUnit = item.enteredUnit || item.unit || product.unit;

          // Resolve the batch if the item uses batch-level conversion rate
          let batchDoc: any = null;
          if (product.enableTracking && (item.batchId || item.batchNo)) {
            batchDoc = await Batch.findOne({
              businessId,
              productId: item.productId,
              ...(item.batchId ? { _id: item.batchId } : { batchNo: item.batchNo }),
            }).lean();
          }

          // Convert entered qty → main unit qty for stock deduction
          let qtyToDeduct: number;
          let conversionRateUsed: number | undefined;

          if (enteredUnit !== product.unit && product.secondaryUnit) {
            // Second unit path — apply conversion (prefer actualQty when explicitly specified)
            validateDualUnitSetup(product);
            const qtyBase = item.actualQty !== undefined && item.actualQty !== null && item.actualQty > 0
              ? Number(item.actualQty)
              : Number(item.quantity);
            qtyToDeduct = convertToMainUnit(qtyBase, enteredUnit, product, batchDoc);
            conversionRateUsed = getEffectiveConversionRate(product, batchDoc) ?? undefined;
          } else {
            // Main unit path — use actualQty (batch difference) or billed qty
            qtyToDeduct = item.actualQty !== undefined && item.actualQty !== null
              ? item.actualQty
              : item.quantity;
          }

          // Attach audit fields back onto the line item for storage
          item.enteredUnit = enteredUnit;
          item.convertedQty = qtyToDeduct;
          item.conversionRateUsed = conversionRateUsed;
          if (batchDoc) item.batchId = batchDoc._id;

          // Deduct from product stock
          await Product.findByIdAndUpdate(item.productId, {
            $inc: { currentStock: -qtyToDeduct },
          });

          // Deduct from batch stock if applicable
          if (item.batches && item.batches.length > 0) {
            for (const b of item.batches) {
              // For multi-batch lines, each b.quantity is in the entered unit
              const bDoc = await Batch.findOne({ businessId, productId: item.productId, batchNo: b.batchNo }).lean();
              const bQtyMainUnit = (enteredUnit !== product.unit && product.secondaryUnit)
                ? convertToMainUnit(b.quantity, enteredUnit, product, bDoc)
                : b.quantity;

              const updatedBatch = await Batch.findOneAndUpdate(
                { businessId, productId: item.productId, batchNo: b.batchNo },
                { $inc: { currentStock: -bQtyMainUnit } },
                { new: true }
              );

              if (updatedBatch) {
                await BatchLog.create({
                  businessId,
                  batchId: updatedBatch._id,
                  productId: item.productId,
                  action: 'STOCK_OUT',
                  quantityChanged: -bQtyMainUnit,
                  currentStock: updatedBatch.currentStock,
                  documentType: 'Invoice',
                  documentNumber: invoiceNumber,
                  userId: req.user!.userId,
                });
              }
            }
          } else if (item.batchNo) {
            const updatedBatch = await Batch.findOneAndUpdate(
              { businessId, productId: item.productId, batchNo: item.batchNo },
              { $inc: { currentStock: -qtyToDeduct } },
              { new: true }
            );

            if (updatedBatch) {
              await BatchLog.create({
                businessId,
                batchId: updatedBatch._id,
                productId: item.productId,
                action: 'STOCK_OUT',
                quantityChanged: -qtyToDeduct,
                currentStock: updatedBatch.currentStock,
                documentType: 'Invoice',
                documentNumber: invoiceNumber,
                userId: req.user!.userId,
              });
            }
          }
        } catch (stockErr: any) {
          console.error(`Failed to deduct stock for product ${item.productId}:`, stockErr);
          // Propagate dual-unit validation errors as 400
          if (stockErr.message?.includes('conversion rate') || stockErr.message?.includes('Second Unit')) {
            res.status(400).json({ message: stockErr.message }); return;
          }
        }
      }
    }

    const invoice = await Invoice.create({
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
  } catch (e: any) { res.status(500).json({ message: e.message }); }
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

    const batchStockErr = await validateInvoiceBatchStock(businessId, lineItems, existingInvoice.lineItems || []);
    if (batchStockErr) {
      res.status(400).json({ message: batchStockErr });
      return;
    }

    // Reverse old stock deductions
    for (const oldItem of existingInvoice.lineItems) {
      if (oldItem.productId) {
        const qtyToReverse = oldItem.actualQty !== undefined && oldItem.actualQty !== null ? oldItem.actualQty : oldItem.quantity;
        await Product.findByIdAndUpdate(oldItem.productId, {
          $inc: { currentStock: qtyToReverse },
        });

        if (oldItem.batches && oldItem.batches.length > 0) {
          for (const b of oldItem.batches) {
            await Batch.findOneAndUpdate(
              { businessId, productId: oldItem.productId, batchNo: b.batchNo },
              { $inc: { currentStock: b.quantity } }
            );
          }
        } else if (oldItem.batchNo) {
          await Batch.findOneAndUpdate(
            { businessId, productId: oldItem.productId, batchNo: oldItem.batchNo },
            { $inc: { currentStock: qtyToReverse } }
          );
        }
      }
    }

    const totals = calculateInvoiceTotals(lineItems, !!isInterState, invoiceType?.toUpperCase() === 'NON-GST' || invoiceType === 'Bill of Supply');
    const received = Number(amountReceived) || 0;
    const shipping = Number(shippingCharge) || 0;
    const dAmount = Number(discountAmount) || 0;
    const rOff = Number(roundOff) || 0;
    totals.grandTotal = Math.round((totals.grandTotal - dAmount + shipping + rOff) * 100) / 100;
    const balance = Math.round((totals.grandTotal - received) * 100) / 100;

    // Apply new stock deductions
    for (const item of lineItems) {
      if (item.productId) {
        const qtyToDeduct = item.actualQty !== undefined && item.actualQty !== null ? item.actualQty : item.quantity;
        await Product.findByIdAndUpdate(item.productId, {
          $inc: { currentStock: -qtyToDeduct },
        });

        if (item.batches && item.batches.length > 0) {
          for (const b of item.batches) {
            await Batch.findOneAndUpdate(
              { businessId, productId: item.productId, batchNo: b.batchNo },
              { $inc: { currentStock: -b.quantity } }
            );
          }
        } else if (item.batchNo) {
          await Batch.findOneAndUpdate(
            { businessId, productId: item.productId, batchNo: item.batchNo },
            { $inc: { currentStock: -qtyToDeduct } }
          );
        }
      }
    }

    let updatedInvoiceDate = existingInvoice.invoiceDate;
    if (invoiceDate) {
      const newDateStr = new Date(invoiceDate).toISOString().split('T')[0];
      const oldDateStr = new Date(existingInvoice.invoiceDate).toISOString().split('T')[0];
      if (newDateStr !== oldDateStr) {
        updatedInvoiceDate = new Date(invoiceDate);
      }
    }

    const updatedInvoice = await Invoice.findByIdAndUpdate(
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
      { new: true }
    );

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
  } catch (e: any) { res.status(500).json({ message: e.message }); }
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
      
      // Record the specific payment in the ledger
      await AccountingService.recordCustomerPayment(
        invoice.businessId.toString(),
        invoice.customerId!.toString(),
        pAmt,
        paymentMode || 'Cash',
        paymentDate ? new Date(paymentDate) : new Date(),
        cleanRef || invoice.invoiceNumber,
        `Payment against Invoice #${invoice.invoiceNumber}`,
        paymentBankId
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
          const qtyToReverse = item.actualQty !== undefined && item.actualQty !== null ? item.actualQty : item.quantity;
          await Product.findByIdAndUpdate(item.productId, {
            $inc: { currentStock: qtyToReverse },
          });
          
          if (item.batches && item.batches.length > 0) {
            for (const b of item.batches) {
              await Batch.findOneAndUpdate(
                { businessId, productId: item.productId, batchNo: b.batchNo },
                { $inc: { currentStock: b.quantity } }
              );
            }
          } else if (item.batchNo) {
            await Batch.findOneAndUpdate(
              { businessId, productId: item.productId, batchNo: item.batchNo },
              { $inc: { currentStock: qtyToReverse } }
            );
          }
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
