import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth.middleware';
import PurchaseBill from '../models/PurchaseBill.model';
import PurchaseOrder from '../models/PurchaseOrder.model';
import { AccountingService } from '../services/accounting.service';
import Product from '../models/Product.model';
import Batch from '../models/Batch.model';
import BatchLog from '../models/BatchLog.model';
import { calculateInvoiceTotals } from '../services/gst.service';
import Supplier from '../models/Supplier.model';
import mongoose from 'mongoose';
import {
  InventoryValidationError,
  atomicAdjustBatchStock,
  atomicAdjustProductStock,
  diffUnchangedStockItems,
  generateAutoBatchCode,
  isNegativeStockAllowed,
  runWithTransactionFallback,
} from '../utils/inventorySafety';

const getEffectiveStockQty = (item: any): number =>
  item?.actualQty !== undefined && item?.actualQty !== null && Number(item.actualQty) > 0
    ? Number(item.actualQty)
    : Number(item?.quantity) || 0;

/**
 * Upserts purchase batch records into the Batch collection with Price 1/2/3,
 * shade/lot details, purchase rate, rack location, and supplier metadata.
 */
async function syncPurchaseBatches(params: {
  businessId: any;
  userId: any;
  billNumber: string;
  billDate?: Date | string;
  purchaseBillId?: any;
  supplierId?: any;
  supplierName?: string;
  batchesArray: any[];
  lineItems: any[];
  session?: mongoose.ClientSession | null;
}) {
  const { businessId, userId, billNumber, billDate, purchaseBillId, supplierId, supplierName, batchesArray, lineItems, session = null } = params;

  // Ensure every batch-enabled line item has at least one valid batch row (auto-generate AUTO-YYYYMMDD-01 if missing)
  const coveredProducts = new Set(
    batchesArray
      .filter((b: any) => b?.productId && String(b?.batchNo || '').trim() && String(b?.batchNo || '').trim() !== '-')
      .map((b: any) => String(b.productId))
  );
  for (const li of lineItems || []) {
    if (!li?.productId) continue;
    const stockQty = getEffectiveStockQty(li);
    if (stockQty <= 0) continue;
    const prodQ = Product.findOne({ _id: li.productId, businessId });
    if (session) prodQ.session(session);
    const prod: any = await prodQ.lean();
    if (!prod || !prod.enableTracking) continue;
    if (!coveredProducts.has(String(li.productId))) {
      const explicitBatch = String(li.batchNo || '').trim();
      const autoNo = (explicitBatch && explicitBatch !== '-')
        ? explicitBatch
        : await generateAutoBatchCode(businessId, li.productId, billDate, session);
      li.batchNo = autoNo;
      batchesArray.push({
        productId: li.productId,
        productName: li.productName || prod.name,
        batchNo: autoNo,
        shadeNo: '',
        designNo: prod.designNo || '',
        shadeCode: prod.shadeCode || '',
        location: prod.location || '',
        quantity: stockQty,
        originalQty: stockQty,
        purchaseRate: Number(li.rate ?? prod.purchasePrice ?? 0),
        salePrice: prod.sellingPrice || 0,
        salePrice2: prod.sellingPrice2 || 0,
        salePrice3: prod.sellingPrice3 || 0,
        minSalePrice: prod.minSalePrice || 0,
        mrp: li.mrp ?? prod.mrp ?? 0,
      });
      coveredProducts.add(String(li.productId));
    }
  }

  for (const batch of batchesArray) {
    if (!batch.productId) continue;
    const prodQ = Product.findOne({ _id: batch.productId, businessId });
    if (session) prodQ.session(session);
    const prod: any = await prodQ.lean();
    let cleanBatchNo = String(batch.batchNo || '').trim();
    if (!cleanBatchNo || cleanBatchNo === '-') {
      if (prod?.enableTracking) {
        cleanBatchNo = await generateAutoBatchCode(businessId, batch.productId, billDate, session);
        batch.batchNo = cleanBatchNo;
      } else {
        continue;
      }
    }

    const batchQty = Number(batch.quantity ?? batch.originalQty) || 0;
    const matchedItem = lineItems.find((l: any) => String(l.productId) === String(batch.productId));
    const purchaseRate = batch.purchaseRate !== undefined && batch.purchaseRate !== '' ? Number(batch.purchaseRate) : (matchedItem?.rate || 0);
    const cleanShadeNo = String(batch.shadeNo || '').trim();

    const setFields: any = {
      mrp: Number(batch.mrp) || 0,
      salePrice: Number(batch.salePrice) || 0,
      salePrice2: Number(batch.salePrice2) || 0,
      salePrice3: Number(batch.salePrice3) || 0,
      minSalePrice: Number(batch.minSalePrice) || 0,
      purchaseRate: Math.max(0, purchaseRate),
      shadeNo: cleanShadeNo,
      isActive: true,
    };
    if (batch.designNo !== undefined) setFields.designNo = String(batch.designNo).trim();
    const resolvedShadeCode = batch.shadeCode !== undefined ? batch.shadeCode : batch.colourShadeCode;
    if (resolvedShadeCode !== undefined) setFields.shadeCode = String(resolvedShadeCode).trim();
    if (batch.rack !== undefined) setFields.rack = String(batch.rack).trim();
    if (batch.location !== undefined) setFields.location = String(batch.location).trim();
    if (batch.supplierName || supplierName) setFields.supplierName = (batch.supplierName || supplierName || '').trim();
    if (supplierId) setFields.supplierId = supplierId;
    if (purchaseBillId) setFields.purchaseBillId = purchaseBillId;
    if (batchQty > 0) setFields.originalQty = batchQty;
    if (batch.expiryDate) setFields.expiryDate = new Date(batch.expiryDate);
    if (batch.manufacturingDate) setFields.manufacturingDate = new Date(batch.manufacturingDate);

    const updateDoc: any = { $set: setFields };
    if (batchQty > 0) updateDoc.$inc = { currentStock: batchQty };

    // Match by (businessId, productId, batchNo, shadeNo) or fallback by (businessId, productId, batchNo)
    let existing = await Batch.findOne({ businessId, productId: batch.productId, batchNo: cleanBatchNo, shadeNo: cleanShadeNo }).session(session || null);
    if (!existing) {
      existing = await Batch.findOne({ businessId, productId: batch.productId, batchNo: cleanBatchNo }).session(session || null);
    }

    let updatedBatch: any;
    if (existing) {
      updatedBatch = await Batch.findByIdAndUpdate(
        existing._id,
        updateDoc,
        { new: true, session: session || undefined }
      );
    } else {
      const [created] = await Batch.create(
        [{
          businessId,
          productId: batch.productId,
          batchNo: cleanBatchNo,
          ...setFields,
          currentStock: Math.max(0, batchQty),
        }],
        session ? { session } : undefined
      );
      updatedBatch = created;
    }

    if (updatedBatch) {
      batch.batchId = updatedBatch._id;
      batch.batchNo = updatedBatch.batchNo;
      if (matchedItem && !matchedItem.batchId && String(matchedItem.batchNo || '').trim() === cleanBatchNo) {
        matchedItem.batchId = updatedBatch._id;
      }
      if (batchQty > 0) {
        await BatchLog.create(
          [{
            businessId,
            batchId: updatedBatch._id,
            productId: batch.productId,
            action: 'STOCK_IN',
            quantityChanged: batchQty,
            currentStock: updatedBatch.currentStock,
            documentType: 'PurchaseBill',
            documentNumber: billNumber,
            userId,
          }],
          session ? { session } : undefined
        );
      }
    }
  }
}

// GET /api/v1/purchases
export const getPurchases = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { from, to, status, supplierId, billNumber, search, page = '1', limit = '20' } = req.query as any;
    const businessId = req.user!.businessId;
    const query: any = { businessId };
    if (status) query.status = status;
    if (supplierId) query.supplierId = supplierId;
    if (billNumber) query.billNumber = billNumber;
    const term = String(search || '').trim();
    if (term) {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = { $regex: escaped, $options: 'i' };
      const matchingSuppliers = await Supplier.find({
        businessId,
        $or: [
          { name: regex },
          { mobile: regex },
          { phoneNo: regex },
          { contactPersonNumber: regex },
          { tradeName: regex },
          { gstin: regex },
          { 'address.city': regex },
          { 'address.state': regex },
          { 'address.street': regex },
        ],
      })
        .select('_id')
        .lean();

      const orConditions: any[] = [
        { billNumber: regex },
        { 'supplierSnapshot.name': regex },
        { 'supplierSnapshot.mobile': regex },
        { 'supplierSnapshot.address': regex },
        { 'supplierSnapshot.gstin': regex },
        { contactNo: regex },
        { placeOfSupply: regex },
        { purchaseOrderNo: regex },
        { ewayBillNo: regex },
        { paymentMode: regex },
        { notes: regex },
        { remarks: regex },
        { 'lineItems.productName': regex },
        { 'lineItems.batchNo': regex },
      ];
      if (matchingSuppliers.length > 0) {
        orConditions.push({ supplierId: { $in: matchingSuppliers.map((s: any) => s._id) } });
      }
      const numVal = Number(term);
      if (!isNaN(numVal) && isFinite(numVal)) {
        orConditions.push({ grandTotal: numVal }, { balance: numVal });
      }
      query.$or = orConditions;
    }
    if (from || to) {
      query.billDate = {};
      if (from) query.billDate.$gte = new Date(from);
      if (to) query.billDate.$lte = new Date(to);
    }
    const pageNum = Math.max(1, parseInt(page) || 1);
    const limitNum = Math.max(1, Math.min(1000, parseInt(limit) || 20));
    const skip = (pageNum - 1) * limitNum;
    const [purchases, total] = await Promise.all([
      PurchaseBill.find(query)
        .populate('supplierId', 'name mobile phoneNo')
        .sort({ billDate: -1, createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      PurchaseBill.countDocuments(query),
    ]);
    res.json({ purchases, total, page: pageNum, pages: Math.max(1, Math.ceil(total / limitNum)) });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// GET /api/v1/purchases/:id
export const getPurchase = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const purchase = await PurchaseBill.findOne({ _id: req.params['id'], businessId: req.user!.businessId })
      .populate('supplierId', 'name mobile email gstin address')
      .populate('createdBy', 'name')
      .populate('bankId', 'bankName accountNumber');
    if (!purchase) { res.status(404).json({ message: 'Purchase Bill not found' }); return; }
    res.json({ purchase });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// POST /api/v1/purchases
export const createPurchase = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const {
      billNumber, billDate, dueDate, supplierId, supplierSnapshot, isInterState,
      additionalDiscount, shippingCharge, shippingGstRate, roundOff,
      lineItems, amountPaid, batches, paymentMode, status, notes, paymentBankId, purchaseType,
      purchaseOrderId, purchaseOrderNo, purchaseOrderDate, deliveryTerms, txnId
    } = req.body;

    if (!lineItems || lineItems.length === 0) {
      res.status(400).json({ message: 'At least one line item is required' });
      return;
    }
    if (!billNumber) {
      res.status(400).json({ message: 'Supplier Bill Number is required' });
      return;
    }

    const businessId = req.user!.businessId;
    const totals = calculateInvoiceTotals(
      lineItems, 
      !!isInterState, 
      purchaseType?.toUpperCase() === 'NON-GST' || purchaseType === 'Bill of Supply', 
      Number(shippingCharge) || 0, 
      Number(shippingGstRate) || 0
    );

    // Apply additional discount and round-off on top of the accurate base total
    let computedGrandTotal = totals.grandTotal;
    if (additionalDiscount && !isNaN(Number(additionalDiscount))) {
      computedGrandTotal -= Number(additionalDiscount);
    }
    if (roundOff && !isNaN(Number(roundOff))) {
      computedGrandTotal += Number(roundOff);
    }
    totals.grandTotal = Math.round(computedGrandTotal * 100) / 100;

    const paid = Number(amountPaid) || 0;
    const balance = Math.round((totals.grandTotal - paid) * 100) / 100;

    // Add stock and sync batches atomically
    const batchesArray = Array.isArray(batches) ? [...batches] : [];
    const purchase = await runWithTransactionFallback(async (session) => {
      for (const item of totals.lineItems as any[]) {
        const stockQty = getEffectiveStockQty(item);
        if (item.productId && stockQty > 0) {
          await atomicAdjustProductStock({ businessId, productId: item.productId, delta: stockQty, allowNegative: true, session });
        }
      }

      await syncPurchaseBatches({
        businessId,
        userId: req.user!.userId,
        billNumber,
        billDate,
        supplierId,
        supplierName: supplierSnapshot?.name,
        batchesArray,
        lineItems: totals.lineItems,
        session,
      });

      const [created] = await PurchaseBill.create(
        [{
          businessId,
          purchaseType: purchaseType || 'GST',
          billNumber,
          billDate: billDate ? new Date(billDate) : new Date(),
          dueDate: dueDate === '' ? undefined : dueDate,
          supplierId: supplierId || undefined,
          supplierSnapshot: supplierSnapshot || { name: 'Walk-in Supplier' },
          isInterState: !!isInterState,
          lineItems: totals.lineItems,
          batches: batchesArray,
          subtotal: totals.subtotal,
          totalDiscount: totals.totalDiscount,
          totalTaxableAmount: totals.totalTaxableAmount,
          totalCGST: totals.totalCGST,
          totalSGST: totals.totalSGST,
          totalIGST: totals.totalIGST,
          totalGST: totals.totalGST,
          grandTotal: totals.grandTotal,
          additionalDiscount: Number(additionalDiscount) || 0,
          shippingCharge: Number(shippingCharge) || 0,
          shippingGstRate: Number(shippingGstRate) || 0,
          roundOff: Number(roundOff) || 0,
          amountPaid: paid,
          balance,
          paymentMode: paymentMode || 'Cash',
          bankId: paymentBankId || undefined,
          paymentDate: req.body.paymentDate ? new Date(req.body.paymentDate) : undefined,
          purchaseOrderNo: purchaseOrderNo || undefined,
          purchaseOrderDate: purchaseOrderDate ? new Date(purchaseOrderDate) : undefined,
          deliveryTerms: deliveryTerms || undefined,
          txnId: txnId || undefined,
          status: status || (paid + 0.05 >= totals.grandTotal ? 'paid' : paid > 0 ? 'partial' : 'received'),
          notes,
          createdBy: req.user!.userId,
        }],
        session ? { session } : undefined
      );
      return created;
    });

    // Record in ledger
    await AccountingService.recordPurchaseBill(purchase);

    // Mark source Purchase Order as Billed once the user actually saves the bill
    if (purchaseOrderId) {
      try {
        await PurchaseOrder.findOneAndUpdate(
          { _id: purchaseOrderId, businessId },
          { status: 'Billed' }
        );
      } catch (poErr) {
        console.error('Failed to mark source PurchaseOrder as Billed:', poErr);
      }
    }

    res.status(201).json({ message: 'Purchase bill created', purchase });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// PUT /api/v1/purchases/:id
export const updatePurchase = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const {
      billNumber, billDate, dueDate, supplierId, supplierSnapshot, isInterState,
      lineItems, batches, paymentMode, amountPaid, notes, status, paymentBankId,
      shippingCharge, shippingGstRate, additionalDiscount, roundOff, paymentDate, purchaseType
    } = req.body;

    const purchaseId = req.params['id'];
    const businessId = req.user!.businessId;

    if (!lineItems || lineItems.length === 0) {
      res.status(400).json({ message: 'At least one line item is required' });
      return;
    }
    if (!billNumber) {
      res.status(400).json({ message: 'Supplier Bill Number is required' });
      return;
    }

    const existingPurchase = await PurchaseBill.findOne({ _id: purchaseId, businessId });
    if (!existingPurchase) {
      res.status(404).json({ message: 'Purchase bill not found' });
      return;
    }

    const totals = calculateInvoiceTotals(
      lineItems,
      !!isInterState,
      purchaseType?.toUpperCase() === 'NON-GST' || purchaseType === 'Bill of Supply',
      Number(shippingCharge) || 0,
      Number(shippingGstRate) || 0
    );

    let computedGrandTotal = totals.grandTotal;
    if (additionalDiscount && !isNaN(Number(additionalDiscount))) {
      computedGrandTotal -= Number(additionalDiscount);
    }
    if (roundOff && !isNaN(Number(roundOff))) {
      computedGrandTotal += Number(roundOff);
    }
    totals.grandTotal = Math.round(computedGrandTotal * 100) / 100;

    const paid = Number(amountPaid) || 0;
    const balance = Math.round((totals.grandTotal - paid) * 100) / 100;

    let updatedBillDate = existingPurchase.billDate;
    if (billDate) {
      const newDateStr = new Date(billDate).toISOString().split('T')[0];
      const oldDateStr = new Date(existingPurchase.billDate).toISOString().split('T')[0];
      if (newDateStr !== oldDateStr) {
        updatedBillDate = new Date(billDate);
      }
    }

    const newBatchesArray = Array.isArray(batches) ? [...batches] : [];

    const serializeBatches = (arr: any[]) =>
      JSON.stringify(
        (arr || [])
          .filter((b: any) => b?.productId && (b?.batchNo || b?.batchId))
          .map((b: any) => ({
            productId: String(b.productId),
            batchNo: String(b.batchNo || '').trim(),
            shadeNo: String(b.shadeNo || '').trim(),
            quantity: Number(b.quantity || 0),
            purchaseRate: Number(b.purchaseRate || 0),
            salePrice: Number(b.salePrice || 0),
            salePrice2: Number(b.salePrice2 || 0),
            salePrice3: Number(b.salePrice3 || 0),
            mrp: Number(b.mrp || 0),
            rack: String(b.rack || '').trim(),
            location: String(b.location || '').trim(),
          }))
      );

    const updatedPurchase = await runWithTransactionFallback(async (session) => {
      const allowNegative = await isNegativeStockAllowed(businessId, session);
      const { hasStockChanges } = diffUnchangedStockItems(existingPurchase.lineItems || [], totals.lineItems || []);
      const batchesChanged = serializeBatches(existingPurchase.batches || []) !== serializeBatches(newBatchesArray);
      const billDateChanged = updatedBillDate.getTime() !== new Date(existingPurchase.billDate).getTime();

      if (!hasStockChanges && !batchesChanged && !billDateChanged && existingPurchase.status !== 'cancelled') {
        // Non-stock edit (payment, notes, due date, shipping, etc.): preserve batch links untouched
        for (let i = 0; i < (existingPurchase.batches || []).length && i < newBatchesArray.length; i++) {
          if ((existingPurchase.batches as any[])[i]?.batchId && !newBatchesArray[i].batchId) {
            newBatchesArray[i].batchId = (existingPurchase.batches as any[])[i].batchId;
          }
        }
      } else {
        const preProdStocks = new Map<string, number>();
        const preBatchStocks = new Map<string, number>();
        for (const item of existingPurchase.lineItems as any[]) {
          if (!item.productId) continue;
          const pPre: any = await Product.findById(item.productId).select('currentStock').session(session || null).lean();
          if (pPre) preProdStocks.set(String(item.productId), Number(pPre.currentStock || 0));
        }
        for (const b of (existingPurchase.batches || []) as any[]) {
          if (!b.productId || !b.batchNo) continue;
          const bf = b.batchId ? { _id: b.batchId, businessId, productId: b.productId } : { businessId, productId: b.productId, batchNo: b.batchNo };
          const bPre: any = await Batch.findOne(bf).select('currentStock').session(session || null).lean();
          if (bPre) preBatchStocks.set(String(bPre._id), Number(bPre.currentStock || 0));
        }

        if (existingPurchase.status !== 'cancelled') {
          for (const item of existingPurchase.lineItems as any[]) {
            const oldStockQty = getEffectiveStockQty(item);
            if (item.productId && oldStockQty > 0) {
              await atomicAdjustProductStock({
                businessId,
                productId: item.productId,
                delta: -oldStockQty,
                allowNegative: true,
                session,
              });
            }
          }

          const hasBatchQuantities = (existingPurchase.batches || []).some((b: any) => Number(b.quantity) > 0);
          if (hasBatchQuantities) {
            for (const batch of (existingPurchase.batches || []) as any[]) {
              const bQty = Number(batch.quantity || 0);
              if (batch.productId && (batch.batchId || batch.batchNo) && bQty > 0) {
                const bf = batch.batchId
                  ? { _id: batch.batchId, businessId, productId: batch.productId }
                  : { businessId, productId: batch.productId, batchNo: batch.batchNo };
                const existingBatchDoc = await Batch.findOne(bf).session(session || null);
                if (existingBatchDoc) {
                  await atomicAdjustBatchStock({
                    businessId,
                    productId: batch.productId,
                    batchId: existingBatchDoc._id,
                    delta: -bQty,
                    allowNegative: true,
                    session,
                  });
                }
              }
            }
          } else {
            for (const item of existingPurchase.lineItems as any[]) {
              const oldStockQty = getEffectiveStockQty(item);
              if (item.productId && (item.batchId || item.batchNo) && oldStockQty > 0) {
                const bf = item.batchId
                  ? { _id: item.batchId, businessId, productId: item.productId }
                  : { businessId, productId: item.productId, batchNo: item.batchNo };
                const existingBatchDoc = await Batch.findOne(bf).session(session || null);
                if (existingBatchDoc) {
                  await atomicAdjustBatchStock({
                    businessId,
                    productId: item.productId,
                    batchId: existingBatchDoc._id,
                    delta: -oldStockQty,
                    allowNegative: true,
                    session,
                  });
                }
              }
            }
          }
        }

        // Add new stock
        for (const item of totals.lineItems as any[]) {
          const newStockQty = getEffectiveStockQty(item);
          if (item.productId && newStockQty > 0) {
            await atomicAdjustProductStock({
              businessId,
              productId: item.productId,
              delta: newStockQty,
              allowNegative: true,
              session,
            });
          }
        }

        // Sync new batches inside the same transaction
        await syncPurchaseBatches({
          businessId,
          userId: req.user!.userId,
          billNumber,
          billDate: updatedBillDate,
          purchaseBillId: purchaseId,
          supplierId,
          supplierName: supplierSnapshot?.name,
          batchesArray: newBatchesArray,
          lineItems: totals.lineItems,
          session,
        });

        // Only reject if this edit *reduced* stock below 0 (not if stock stayed >= pre-edit balance)
        if (!allowNegative) {
          for (const item of existingPurchase.lineItems as any[]) {
            if (!item.productId) continue;
            const pCheck: any = await Product.findById(item.productId).select('name unit currentStock').session(session || null).lean();
            const preVal = preProdStocks.get(String(item.productId)) ?? 0;
            const postVal = Number(pCheck?.currentStock || 0);
            if (pCheck && postVal < -0.0001 && postVal < preVal - 0.0001) {
              throw new InventoryValidationError(
                `Cannot reduce stock for "${pCheck.name}" because ${Math.abs(Math.round(pCheck.currentStock * 100) / 100)} ${pCheck.unit || 'Meter'} has already been sold/consumed.`
              );
            }
          }
          for (const b of (existingPurchase.batches || []) as any[]) {
            if (!b.productId || !b.batchNo) continue;
            const bf = b.batchId
              ? { _id: b.batchId, businessId, productId: b.productId }
              : { businessId, productId: b.productId, batchNo: b.batchNo };
            const bCheck: any = await Batch.findOne(bf).select('batchNo currentStock').session(session || null).lean();
            const preVal = bCheck ? (preBatchStocks.get(String(bCheck._id)) ?? 0) : 0;
            const postVal = Number(bCheck?.currentStock || 0);
            if (bCheck && postVal < -0.0001 && postVal < preVal - 0.0001) {
              throw new InventoryValidationError(
                `Cannot rename/reduce batch "${bCheck.batchNo}" because it has already been sold or issued (${bCheck.currentStock} short). Update or unlink the dependent sales invoice first.`
              );
            }
          }
        }
      }

      return await PurchaseBill.findOneAndUpdate(
        { _id: purchaseId, businessId },
        {
          purchaseType: purchaseType || existingPurchase.purchaseType,
          billNumber,
          billDate: updatedBillDate,
          dueDate: dueDate === '' ? undefined : dueDate,
          supplierId: supplierId || undefined,
          supplierSnapshot: supplierSnapshot || { name: 'Walk-in Supplier' },
          isInterState: !!isInterState,
          lineItems: totals.lineItems,
          batches: newBatchesArray,
          subtotal: totals.subtotal,
          totalDiscount: totals.totalDiscount,
          totalTaxableAmount: totals.totalTaxableAmount,
          totalCGST: totals.totalCGST,
          totalSGST: totals.totalSGST,
          totalIGST: totals.totalIGST,
          totalGST: totals.totalGST,
          grandTotal: totals.grandTotal,
          additionalDiscount: Number(additionalDiscount) || 0,
          shippingCharge: Number(shippingCharge) || 0,
          shippingGstRate: Number(shippingGstRate) || 0,
          roundOff: Number(roundOff) || 0,
          amountPaid: paid,
          balance,
          paymentMode: paymentMode || 'Cash',
          bankId: paymentBankId === '' ? null : (paymentBankId || existingPurchase.bankId),
          paymentDate: paymentDate ? new Date(paymentDate) : undefined,
          status: status || (paid + 0.05 >= totals.grandTotal ? 'paid' : paid > 0 ? 'partial' : 'received'),
          notes,
        },
        { new: true, session: session || undefined }
      );
    });

    // Sync Ledger
    await AccountingService.reversePurchaseBill(existingPurchase);
    await AccountingService.recordPurchaseBill(updatedPurchase);

    res.json({ message: 'Purchase bill updated', purchase: updatedPurchase });
  } catch (e: any) {
    const code = e instanceof InventoryValidationError ? e.statusCode : 500;
    res.status(code).json({ message: e.message });
  }
};

// PUT /api/v1/purchases/:id/status
export const updatePurchaseStatus = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { status, amountPaid, paymentMode, paymentBankId, paymentDate, paymentAmount } = req.body;
    const purchase = await PurchaseBill.findOne({ _id: req.params['id'], businessId: req.user!.businessId });
    if (!purchase) { res.status(404).json({ message: 'Purchase not found' }); return; }

    if (status) purchase.status = status;
    
    // Only process payment if an actual payment was made
    if (paymentAmount !== undefined && Number(paymentAmount) > 0) {
      const pAmt = Number(paymentAmount);
      purchase.amountPaid = Math.round(((purchase.amountPaid || 0) + pAmt) * 100) / 100;
      purchase.balance = Math.round((purchase.grandTotal - purchase.amountPaid) * 100) / 100;
      if (paymentMode) purchase.paymentMode = paymentMode;
      if (purchase.amountPaid + 0.05 >= purchase.grandTotal) purchase.status = 'paid';
      else if (purchase.amountPaid > 0) purchase.status = 'partial';
      
      // Record the specific payment in the ledger tied to purchase._id so edits/reversals stay deduplicated
      if (purchase.supplierId) {
        await AccountingService.recordSupplierPayment(
          purchase.businessId.toString(),
          purchase.supplierId.toString(),
          pAmt,
          paymentMode || 'Cash',
          paymentDate ? new Date(paymentDate) : new Date(),
          purchase.billNumber,
          `Payment against Bill #${purchase.billNumber}`,
          paymentBankId,
          purchase._id.toString()
        );
      }
    } else if (amountPaid !== undefined) {
      // Fallback for simple status updates without specific payment details
      purchase.amountPaid = Math.round(Number(amountPaid) * 100) / 100;
      purchase.balance = Math.round((purchase.grandTotal - purchase.amountPaid) * 100) / 100;
      if (paymentMode) purchase.paymentMode = paymentMode;
      if (purchase.amountPaid + 0.05 >= purchase.grandTotal) purchase.status = 'paid';
      else if (purchase.amountPaid > 0) purchase.status = 'partial';
    }

    await purchase.save();
    
    // We do NOT reverse and recreate the whole purchase ledger here if it's just a payment
    // But we need to ensure the supplier balance is synced
    if (purchase.supplierId) {
      await AccountingService.updateSupplierBalance(purchase.supplierId, purchase.businessId.toString());
    }

    res.json({ message: 'Purchase updated', purchase });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// DELETE /api/v1/purchases/:id  (soft cancel)
export const cancelPurchase = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const purchase = await PurchaseBill.findOne({ _id: req.params['id'], businessId });
    if (!purchase) { res.status(404).json({ message: 'Purchase bill not found' }); return; }
    
    if (purchase.status === 'cancelled') {
      res.status(400).json({ message: 'Purchase bill is already cancelled' }); return;
    }

    // Reverse stock for all line items (purchase added stock, so we remove it)
    for (const item of purchase.lineItems) {
      const stockQty = getEffectiveStockQty(item);
      if (item.productId && stockQty > 0) {
        try {
          await Product.findByIdAndUpdate(item.productId, {
            $inc: { currentStock: -stockQty },
          });
        } catch (stockErr) {
          console.error(`Failed to reverse stock for product ${item.productId}:`, stockErr);
        }
      }
    }

    // Reverse batch stock
    const hasBatchQuantities = (purchase.batches || []).some((b: any) => b.quantity > 0);
    if (hasBatchQuantities) {
      for (const batch of (purchase.batches || [])) {
        if (batch.productId && batch.batchNo && batch.quantity) {
          try {
            await Batch.findOneAndUpdate(
              { businessId, productId: batch.productId, batchNo: batch.batchNo },
              { $inc: { currentStock: -batch.quantity } }
            );
          } catch (batchErr) {
            console.error(`Failed to reverse batch stock for ${batch.batchNo}:`, batchErr);
          }
        }
      }
    } else {
      for (const item of purchase.lineItems) {
        const stockQty = getEffectiveStockQty(item);
        if (item.productId && item.batchNo && stockQty > 0) {
          try {
            await Batch.findOneAndUpdate(
              { businessId, productId: item.productId, batchNo: item.batchNo },
              { $inc: { currentStock: -stockQty } }
            );
          } catch (batchErr) {
            console.error(`Failed to reverse batch stock for ${item.batchNo}:`, batchErr);
          }
        }
      }
    }

    purchase.status = 'cancelled' as any;
    await purchase.save();

    // Sync Ledger
    await AccountingService.reversePurchaseBill(purchase);

    res.json({ message: 'Purchase bill cancelled', purchase });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// DELETE /api/v1/purchases/:id/hard  (hard delete)
export const hardDeletePurchase = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const purchase = await PurchaseBill.findOne({ _id: req.params['id'], businessId: req.user!.businessId });
    if (!purchase) { res.status(404).json({ message: 'Purchase bill not found' }); return; }

    if (purchase.status !== 'cancelled') {
      res.status(400).json({ message: 'Only cancelled purchase bills can be deleted' });
      return;
    }

    await PurchaseBill.deleteOne({ _id: purchase._id });

    res.json({ message: 'Purchase bill permanently deleted' });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// GET /api/v1/purchases/analytics/summary
export const getPurchaseSummary = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const now = new Date();
    const { period } = req.query as any;
    
    let startDate = new Date(now.getFullYear(), now.getMonth(), 1);
    if (period === 'today') startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    else if (period === 'week') { startDate = new Date(now); startDate.setDate(now.getDate() - now.getDay()); startDate.setHours(0,0,0,0); }
    else if (period === 'year') startDate = new Date(now.getFullYear(), 0, 1);

    const [monthPurchases, outstanding, totalPaid] = await Promise.all([
      PurchaseBill.aggregate([
        { $match: { businessId: new (require('mongoose').Types.ObjectId)(businessId), billDate: { $gte: startDate }, status: { $ne: 'cancelled' } } },
        { $group: { _id: null, total: { $sum: '$grandTotal' }, count: { $sum: 1 } } },
      ]),
      Supplier.aggregate([
        { $match: { businessId: new (require('mongoose').Types.ObjectId)(businessId), currentBalance: { $lt: 0 } } },
        { $group: { _id: null, total: { $sum: { $abs: '$currentBalance' } } } },
      ]),
      PurchaseBill.aggregate([
        { $match: { businessId: new (require('mongoose').Types.ObjectId)(businessId), status: { $ne: 'cancelled' } } },
        { $group: { _id: null, total: { $sum: '$amountPaid' } } },
      ]),
    ]);

    res.json({
      monthPurchases: monthPurchases[0]?.total || 0,
      monthPurchaseCount: monthPurchases[0]?.count || 0,
      outstanding: outstanding[0]?.total || 0,
      totalPaid: totalPaid[0]?.total || 0,
    });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// GET /api/v1/purchases/last-prices
export const getLastPurchasePrices = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { supplierId, productId } = req.query;
    if (!supplierId || !productId) {
      res.status(400).json({ message: 'Supplier ID and Product ID are required' });
      return;
    }
    const businessId = req.user!.businessId;
    const purchases = await PurchaseBill.find({
      businessId,
      supplierId: supplierId as string,
      'lineItems.productId': productId as string,
      status: { $ne: 'cancelled' }
    })
      .sort({ billDate: -1 })
      .limit(5)
      .select('billDate billNumber lineItems');

    const history = purchases.map(p => {
      const item = p.lineItems.find(i => i.productId?.toString() === productId.toString());
      return {
        date: p.billDate,
        billNumber: p.billNumber,
        rate: item?.rate || 0
      };
    });

    res.json({ prices: history });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// GET /api/v1/purchases/due-alerts
// Returns persistent due alerts for unpaid/partial purchase bills whose dueDate <= today,
// plus all pending bills with daysLeft calculation. Alerts never clear until paid or cancelled.
export const getPurchaseDueAlerts = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const bills = await PurchaseBill.find({
      businessId,
      status: { $nin: ['paid', 'cancelled', 'draft'] },
      balance: { $gt: 0.05 },
    })
      .populate('supplierId', 'name mobile currentBalance')
      .sort({ dueDate: 1, billDate: 1 })
      .lean();

    const mapped = bills.map((b: any) => {
      const effectiveDue = b.dueDate ? new Date(b.dueDate) : new Date(b.billDate);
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
        _id: b._id,
        billNumber: b.billNumber,
        billDate: b.billDate,
        dueDate: effectiveDue,
        supplierId: b.supplierId?._id || b.supplierId || null,
        supplier: b.supplierId && typeof b.supplierId === 'object' ? b.supplierId : null,
        supplierName: b.supplierId?.name || b.supplierSnapshot?.name || 'Unknown Supplier',
        grandTotal: b.grandTotal || 0,
        amountPaid: b.amountPaid || 0,
        balance: b.balance || 0,
        status: b.status,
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
