import Invoice from '../models/Invoice.model';
import { Request, Response } from 'express';
import mongoose from 'mongoose';
import Quotation from '../models/Quotation.model';
import Business from '../models/Business.model';
import Reminder from '../models/Reminder.model';
import User from '../models/User.model';
import AuditLog from '../models/AuditLog.model';
import { calculateInvoiceTotals } from '../services/gst.service';
import { generateSequenceNumber } from '../utils/sequenceGenerator';
import { AccountingService } from '../services/accounting.service';
import { applyInvoiceLineStockChange, validateInvoiceBatchStock } from './invoice.controller';
import {
  InventoryValidationError,
  isNegativeStockAllowed,
  runWithTransactionFallback,
} from '../utils/inventorySafety';
import {
  buildDocumentShareTokens,
  generateDocumentShareToken,
} from '../utils/shareToken';
import {
  computeConversionMetrics,
  isConvertedStatus,
  isLostStatus,
  LOST_QUOTATION_REASONS,
  LostQuotationReason,
} from '../utils/quotationMetrics';

function getTodayYMD(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/**
 * Idempotently syncs pending quotations (>7 days old) into the Reminders collection
 * without creating duplicate reminders for the same quotationId.
 */
export async function syncPendingQuotationReminders(businessId: string, fallbackUserId: string) {
  const sevenDaysAgo = new Date(Date.now() - 7 * 86_400_000);
  const pendingOld = await Quotation.find({
    businessId,
    status: { $in: ['Draft', 'Sent', 'Accepted'] },
    followUpStatus: { $ne: 'Completed' },
    quotationDate: { $lte: sevenDaysAgo },
  })
    .select('_id quotationNumber quotationDate customerSnapshot grandTotal soldBy createdBy followUpDate')
    .lean();

  if (pendingOld.length === 0) return [];

  const qIds = pendingOld.map((q: any) => q._id);
  const existingReminders = await Reminder.find({
    businessId,
    quotationId: { $in: qIds },
  })
    .select('quotationId status reminderDate')
    .lean();

  const existingSet = new Set(existingReminders.map((r: any) => String(r.quotationId)));
  const todayYMD = getTodayYMD();

  for (const q of pendingOld as any[]) {
    if (existingSet.has(String(q._id))) continue;
    const days = Math.max(7, Math.floor((Date.now() - new Date(q.quotationDate).getTime()) / 86_400_000));
    const dateStr = q.followUpDate
      ? new Date(q.followUpDate).toISOString().split('T')[0]
      : todayYMD;
    try {
      await Reminder.create({
        businessId,
        createdBy: q.createdBy || fallbackUserId,
        title: `Quotation Follow-up: ${q.quotationNumber} (${days}d pending)`,
        reminderDate: dateStr,
        reminderTime: '10:00',
        partyType: 'Customer',
        partyName: q.customerSnapshot?.name || 'Customer',
        category: 'Follow-up',
        amount: Number(q.grandTotal || 0),
        quotationId: q._id,
        quotationNumber: q.quotationNumber,
        salesperson: q.soldBy || 'Staff',
        notes: `Pending for ${days} days since ${new Date(q.quotationDate).toLocaleDateString('en-IN')}`,
        status: 'pending',
      });
    } catch {
      // Ignore duplicate key race cleanly
    }
  }

  return pendingOld;
}

export const getQuotations = async (req: Request, res: Response) => {
  try {
    const query: any = { businessId: (req as any).user.businessId };
    if (req.query.customerId) {
      query.customerId = req.query.customerId;
    }
    const quotations = await Quotation.find(query).sort({ quotationDate: -1, createdAt: -1 }).populate('customerId', 'name mobile').lean();
    const withTokens = quotations.map((q: any) => ({
      ...q,
      shareToken: generateDocumentShareToken('quotation', String(q._id), String(q.businessId), 'Original Copy'),
    }));
    res.json({ quotations: withTokens });
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
};

export const getQuotation = async (req: Request, res: Response) => {
  try {
    const quotation = await Quotation.findOne({ _id: req.params.id, businessId: (req as any).user.businessId });
    if (!quotation) return res.status(404).json({ message: 'Quotation not found' });
    const qObj = quotation.toObject();
    const idStr = String(quotation._id);
    const bizStr = String(quotation.businessId);
    res.json({
      quotation: {
        ...qObj,
        shareToken: generateDocumentShareToken('quotation', idStr, bizStr, 'Original Copy'),
        shareTokens: buildDocumentShareTokens('quotation', idStr, bizStr),
      },
    });
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
};

export const getQuotationSummary = async (req: Request, res: Response) => {
  try {
    const businessId = (req as any).user.businessId;
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const mongoose = require('mongoose');
    const [monthQuotations, todayQuotations] = await Promise.all([
      Quotation.aggregate([
        { $match: { businessId: new mongoose.Types.ObjectId(businessId), quotationDate: { $gte: startOfMonth }, status: { $ne: 'Cancelled' } } },
        { $group: { _id: null, total: { $sum: '$grandTotal' }, count: { $sum: 1 } } },
      ]),
      Quotation.aggregate([
        { $match: { businessId: new mongoose.Types.ObjectId(businessId), quotationDate: { $gte: startOfDay }, status: { $ne: 'Cancelled' } } },
        { $group: { _id: null, total: { $sum: '$grandTotal' }, count: { $sum: 1 } } },
      ]),
    ]);
    res.json({
      monthQuotations: monthQuotations[0]?.total || 0,
      monthQuotationCount: monthQuotations[0]?.count || 0,
      todayQuotations: todayQuotations[0]?.total || 0,
      totalReceived: 0,
      outstanding: 0,
    });
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
};

export const createQuotation = async (req: Request, res: Response) => {
  try {
    const businessId = (req as any).user.businessId;
    const data = { ...req.body };
    if (data.dueDate === '') data.dueDate = undefined;
    if (data.quotationDate === '') data.quotationDate = undefined;
    
    // Auto increment logic
    const business = await Business.findById(businessId);
    if (business) {
      const docKey = data.quotationType === 'NON-GST' ? 'PROFORMA_INVOICE' : 'QUOTATION';
      const seqConfig = business.documentSequences?.get(docKey);
      const nextNum = seqConfig?.nextNumber || 1;
      
      const updateData: any = {};
      updateData[`documentSequences.${docKey}.nextNumber`] = nextNum + 1;
      
      await Business.findByIdAndUpdate(businessId, { $set: updateData });
    }
    
    const userId = (req as any).user.userId;
    if (!data.soldBy) {
      const u = await User.findById(userId).select('name').lean();
      if (u?.name) data.soldBy = u.name;
    }

    if (!['Draft', 'Sent', 'Accepted', 'Rejected', 'Invoiced', 'Converted', 'Cancelled'].includes(data.status)) data.status = 'Draft';
      const quotation = new Quotation({ ...data, businessId, createdBy: userId });
    const createdQuotation = await quotation.save();
    res.status(201).json(createdQuotation);
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
};

export const updateQuotation = async (req: Request, res: Response) => {
  try {
    const businessId = (req as any).user.businessId;
    const userId = (req as any).user.userId;
    const updateData = { ...req.body };
    if (updateData.dueDate === '') updateData.dueDate = undefined;
    if (updateData.quotationDate === '') updateData.quotationDate = undefined;

    if (isLostStatus(updateData.status)) {
      if (!updateData.lostReason || !LOST_QUOTATION_REASONS.includes(updateData.lostReason)) {
        return res.status(400).json({ message: 'Please select a valid Lost / Cancelled reason' });
      }
      updateData.lostAt = new Date();
      updateData.followUpStatus = 'Completed';
    }

    const existing = await Quotation.findOne({ _id: req.params.id, businessId }).select('status').lean();
    if (!existing) return res.status(404).json({ message: 'Quotation not found' });

    const quotation = await Quotation.findOneAndUpdate(
      { _id: req.params.id, businessId },
      updateData,
      { new: true, runValidators: true }
    );
    if (!quotation) return res.status(404).json({ message: 'Quotation not found' });

    if (isLostStatus(quotation.status)) {
      await Reminder.updateMany({ businessId, quotationId: quotation._id }, { status: 'done', completedAt: new Date() });
    }
    if (existing.status !== quotation.status) {
      await AuditLog.create({
        businessId,
        userId,
        module: 'Quotation',
        action: 'StatusChange',
        documentId: String(quotation._id),
        oldValue: existing.status,
        newValue: JSON.stringify({ status: quotation.status, lostReason: quotation.lostReason || null }),
      }).catch(() => {});
    }

    res.json(quotation);
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
};

export const deleteQuotation = async (req: Request, res: Response) => {
  try {
    const businessId = (req as any).user.businessId;
    const userId = (req as any).user.userId;
    const lostReason: LostQuotationReason = LOST_QUOTATION_REASONS.includes(req.body?.lostReason)
      ? req.body.lostReason
      : 'Other';
    const quotation = await Quotation.findOneAndUpdate(
      { _id: req.params.id, businessId },
      {
        status: 'Cancelled',
        lostReason,
        lostRemarks: req.body?.lostRemarks ? String(req.body.lostRemarks).trim() : undefined,
        lostAt: new Date(),
        followUpStatus: 'Completed',
      },
      { new: true }
    );
    if (!quotation) return res.status(404).json({ message: 'Quotation not found' });
    await Reminder.updateMany({ businessId, quotationId: quotation._id }, { status: 'done', completedAt: new Date() });
    await AuditLog.create({
      businessId,
      userId,
      module: 'Quotation',
      action: 'Cancel',
      documentId: String(quotation._id),
      newValue: JSON.stringify({ status: 'Cancelled', lostReason }),
    }).catch(() => {});
    res.json({ message: 'Quotation cancelled', quotation });
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
};

export const getNextQuotationNumber = async (req: Request, res: Response) => {
  try {
    const businessId = (req as any).user.businessId;
    const type = req.query.type as string;
    const business = await Business.findById(businessId);
    if (!business) return res.status(404).json({ message: 'Business not found' });
    
    const docKey = type === 'NON-GST' ? 'PROFORMA_INVOICE' : 'QUOTATION';
    const seqConfig = business.documentSequences?.get(docKey);
    const nextNum = seqConfig?.nextNumber || 1;
    
    // Fallback formats
    const fallbackPrefix = type === 'NON-GST' ? (business.nonGstQuotationPrefix || 'EST') : (business.quotationPrefix || 'QTN');
    const format = seqConfig?.format || `${fallbackPrefix}-YYYY-SEQ`;
    
    const nextNumber = generateSequenceNumber(format, nextNum, business.financialYearStart || 4);
    res.json({ nextQuotationNumber: nextNumber });
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
};

export const convertToInvoice = async (req: Request, res: Response) => {
  try {
    const businessId = (req as any).user.businessId;
    const userId = (req as any).user.userId;
    const quotation = await Quotation.findOne({ _id: req.params.id, businessId });
    if (!quotation) return res.status(404).json({ message: 'Quotation not found' });

    // Prevent duplicate invoice conversions from the same quotation
    if (quotation.convertedInvoiceId || isConvertedStatus(quotation.status)) {
      return res.status(409).json({
        message: `Quotation ${quotation.quotationNumber} is already converted${quotation.convertedInvoiceNumber ? ` to Invoice ${quotation.convertedInvoiceNumber}` : ''}.`,
        convertedInvoiceId: quotation.convertedInvoiceId,
        convertedInvoiceNumber: quotation.convertedInvoiceNumber,
      });
    }

    const actor = await User.findById(userId).select('name').lean();
    const salespersonName = quotation.soldBy || actor?.name || 'Staff';

    const mappedLineItems = quotation.lineItems.map((item: any) => ({
      productId: item.productId,
      productName: item.productName,
      printName: item.printName,
      hsnCode: item.hsnCode,
      batchId: item.batchId,
      batchNo: item.batchNo,
      batches: Array.isArray(item.batches) ? item.batches.map((b: any) => ({
        batchId: b.batchId,
        batchNo: b.batchNo,
        quantity: b.quantity,
      })) : undefined,
      tag: item.tag,
      description: item.description,
      quantity: item.quantity,
      actualQty: item.actualQty,
      unit: item.unit,
      enteredUnit: item.enteredUnit,
      convertedQty: item.convertedQty,
      conversionRateUsed: item.conversionRateUsed,
      rate: item.rate,
      mrp: item.mrp,
      discount: item.discount,
      discountAmount: item.discountAmount,
      discountType: item.discountType,
      taxableAmount: item.taxableAmount,
      gstRate: item.gstRate,
      cess: item.cess,
      cgst: item.cgst,
      sgst: item.sgst,
      igst: item.igst,
      totalAmount: item.totalAmount,
    }));

    // Pre-validate stock before consuming an invoice sequence number
    const preErr = await validateInvoiceBatchStock(businessId, mappedLineItems);
    if (preErr) {
      return res.status(400).json({ message: preErr });
    }

    // Auto increment logic for invoice
    const business = await Business.findById(businessId);
    let nextNumber = '';
    const docKey = quotation.quotationType === 'NON-GST' ? 'NON_GST_INVOICE' : 'GST_INVOICE';
    if (business) {
      const seqConfig = business.documentSequences?.get(docKey);
      const nextNum = seqConfig?.nextNumber || 1;
      const fallbackPrefix = quotation.quotationType === 'NON-GST' ? (business.nonGstInvoicePrefix || 'NON-GST') : (business.invoicePrefix || 'INV');
      const format = seqConfig?.format || `${fallbackPrefix}-YYYY-SEQ`;
      nextNumber = generateSequenceNumber(format, nextNum, business.financialYearStart || 4);
    }

    const createdInvoice = await runWithTransactionFallback(async (session) => {
      const allowNegative = await isNegativeStockAllowed(businessId, session);
      const txBatchErr = await validateInvoiceBatchStock(businessId, mappedLineItems, [], session);
      if (txBatchErr) {
        throw new InventoryValidationError(txBatchErr, 400);
      }

      for (const item of mappedLineItems) {
        const hasStockQty =
          Number(item.quantity) > 0 ||
          Number(item.actualQty) > 0 ||
          (Array.isArray(item.batches) && item.batches.some((b: any) => Number(b?.quantity) > 0));
        if (item.productId && hasStockQty) {
          await applyInvoiceLineStockChange({
            businessId,
            userId,
            invoiceNumber: nextNumber,
            documentType: 'Invoice',
            item,
            direction: 'deduct',
            attachAudit: true,
            allowNegative,
            session,
          });
        }
      }

      if (business) {
        await Business.findByIdAndUpdate(
          businessId,
          { $inc: { [`documentSequences.${docKey}.nextNumber`]: 1 } },
          session ? { session } : undefined
        );
      }

      const invoiceData = {
        businessId,
        invoiceNumber: nextNumber,
        invoiceDate: new Date(),
        dueDate: quotation.dueDate,
        customerId: quotation.customerId,
        customerSnapshot: quotation.customerSnapshot,
        placeOfSupply: quotation.placeOfSupply,
        isInterState: quotation.isInterState,
        invoiceType: quotation.quotationType,
        sourceQuotationId: quotation._id,
        sourceQuotationNumber: quotation.quotationNumber,
        lineItems: mappedLineItems,
        subtotal: quotation.subtotal,
        totalDiscount: quotation.totalDiscount,
        discountAmount: quotation.discountAmount,
        totalTaxableAmount: quotation.totalTaxableAmount,
        totalCGST: quotation.totalCGST,
        totalSGST: quotation.totalSGST,
        totalIGST: quotation.totalIGST,
        totalGST: quotation.totalGST,
        shippingCharge: quotation.shippingCharge,
        shippingGstRate: quotation.shippingGstRate || 0,
        grandTotal: quotation.grandTotal,
        amountReceived: 0,
        balance: quotation.grandTotal,
        status: 'draft' as const,
        paymentMode: 'Cash' as const,
        billTo: quotation.billTo,
        contactNo: quotation.contactNo,
        soldBy: salespersonName,
        txnId: quotation.txnId,
        isReverseCharge: quotation.isReverseCharge,
        printDescription: !!quotation.printDescription,
        notes: quotation.notes,
        remarks: quotation.remarks,
        deliveryTerms: quotation.deliveryTerms,
        createdBy: userId,
      };

      const invoiceDoc = new Invoice(invoiceData);
      const savedInvoice = await invoiceDoc.save(session ? { session } : undefined);

      await Quotation.updateOne(
        { _id: quotation._id, businessId },
        {
          $set: {
            status: 'Converted',
            convertedInvoiceId: savedInvoice._id,
            convertedInvoiceNumber: savedInvoice.invoiceNumber,
            convertedAt: new Date(),
            convertedBy: userId,
            convertedByName: salespersonName,
            followUpStatus: 'Completed',
          },
        },
        session ? { session } : undefined
      );

      return savedInvoice;
    });

    await AccountingService.recordSalesInvoice(createdInvoice).catch((err) => {
      console.error('Ledger sync warning on convertToInvoice:', err);
    });

    await Reminder.updateMany(
      { businessId, quotationId: quotation._id, status: 'pending' },
      { status: 'done', completedAt: new Date() }
    );

    await AuditLog.create({
      businessId,
      userId,
      module: 'Quotation',
      action: 'ConvertToInvoice',
      documentId: String(quotation._id),
      newValue: JSON.stringify({
        quotationNumber: quotation.quotationNumber,
        convertedInvoiceId: createdInvoice._id,
        convertedInvoiceNumber: createdInvoice.invoiceNumber,
      }),
    }).catch(() => {});

    res.status(201).json(createdInvoice);
  } catch (error: any) {
    console.error('Error in convertToInvoice:', error);
    const code = error instanceof InventoryValidationError ? error.statusCode : 500;
    res.status(code).json({ message: error.message || 'Validation Failed' });
  }
};

// GET /api/v1/quotations/last-price
export const getCustomerLastQuotationPrice = async (req: Request, res: Response) => {
  try {
    const businessId = (req as any).user.businessId;
    const { customerId, productId } = req.query as { customerId?: string; productId?: string };
    if (!customerId || !productId) {
      return res.status(400).json({ message: 'customerId and productId are required' });
    }

    const quotations = await Quotation.find({
      businessId,
      customerId,
      'lineItems.productId': productId,
      status: { $nin: ['Cancelled', 'Rejected'] },
    })
      .sort({ quotationDate: -1, createdAt: -1 })
      .limit(5)
      .lean();

    if (!quotations || quotations.length === 0) {
      return res.json({ lastPrice: null, lastPrices: [] });
    }

    const lastPrices = quotations.map((q: any) => {
      const li = (q.lineItems || []).find((item: any) => String(item.productId) === String(productId));
      return {
        price: li?.rate || 0,
        date: q.quotationDate,
        quotationNumber: q.quotationNumber,
      };
    });

    res.json({
      lastPrice: lastPrices[0].price,
      quotationDate: lastPrices[0].date,
      lastPrices,
    });
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
};

/**
 * POST /api/v1/quotations/:id/lost
 * Marks a quotation as Rejected (Lost) or Cancelled with a mandatory lost reason.
 */
export const markQuotationLost = async (req: Request, res: Response) => {
  try {
    const businessId = (req as any).user.businessId;
    const userId = (req as any).user.userId;
    const { status = 'Cancelled', lostReason, lostRemarks } = req.body;

    if (!lostReason || !LOST_QUOTATION_REASONS.includes(lostReason)) {
      return res.status(400).json({ message: 'Please select a mandatory Lost / Cancelled reason' });
    }
    const targetStatus = status === 'Rejected' ? 'Rejected' : 'Cancelled';

    const quotation = await Quotation.findOne({ _id: req.params.id, businessId });
    if (!quotation) return res.status(404).json({ message: 'Quotation not found' });

    if (quotation.convertedInvoiceId || isConvertedStatus(quotation.status)) {
      return res.status(409).json({ message: 'Converted quotations cannot be marked as Lost / Cancelled' });
    }

    const oldStatus = quotation.status;
    quotation.status = targetStatus;
    quotation.lostReason = lostReason;
    quotation.lostRemarks = lostRemarks ? String(lostRemarks).trim() : undefined;
    quotation.lostAt = new Date();
    quotation.followUpStatus = 'Completed';
    await quotation.save();

    await Reminder.updateMany(
      { businessId, quotationId: quotation._id, status: 'pending' },
      { status: 'done', completedAt: new Date() }
    );

    await AuditLog.create({
      businessId,
      userId,
      module: 'Quotation',
      action: 'MarkLost',
      documentId: String(quotation._id),
      oldValue: oldStatus,
      newValue: JSON.stringify({ status: targetStatus, lostReason, lostRemarks: quotation.lostRemarks }),
    }).catch(() => {});

    res.json({ message: `Quotation marked as ${targetStatus}`, quotation });
  } catch (error: any) {
    res.status(500).json({ message: error.message || 'Failed to mark quotation lost' });
  }
};

/**
 * POST /api/v1/quotations/:id/follow-up
 * Schedules/reschedules a follow-up or marks follow-up completed, syncing non-duplicate Reminder.
 */
export const scheduleQuotationFollowUp = async (req: Request, res: Response) => {
  try {
    const businessId = (req as any).user.businessId;
    const userId = (req as any).user.userId;
    const { followUpDate, followUpRemarks, markCompleted } = req.body;

    const quotation = await Quotation.findOne({ _id: req.params.id, businessId });
    if (!quotation) return res.status(404).json({ message: 'Quotation not found' });

    if (markCompleted) {
      quotation.followUpStatus = 'Completed';
      if (followUpRemarks !== undefined) quotation.followUpRemarks = String(followUpRemarks).trim();
      await quotation.save();

      await Reminder.updateMany(
        { businessId, quotationId: quotation._id },
        { status: 'done', completedAt: new Date() }
      );
      return res.json({ message: 'Follow-up marked as completed', quotation });
    }

    const nextDate = followUpDate ? new Date(followUpDate) : new Date();
    if (isNaN(nextDate.getTime())) {
      return res.status(400).json({ message: 'Valid follow-up date is required' });
    }
    const ymd = nextDate.toISOString().split('T')[0];

    quotation.followUpDate = nextDate;
    quotation.followUpStatus = 'Scheduled';
    if (followUpRemarks !== undefined) quotation.followUpRemarks = String(followUpRemarks).trim();
    await quotation.save();

    const daysPending = Math.max(0, Math.floor((Date.now() - new Date(quotation.quotationDate).getTime()) / 86_400_000));
    await Reminder.findOneAndUpdate(
      { businessId, quotationId: quotation._id },
      {
        $set: {
          title: `Quotation Follow-up: ${quotation.quotationNumber} (${daysPending}d pending)`,
          reminderDate: ymd,
          reminderTime: '10:00',
          partyType: 'Customer',
          partyName: quotation.customerSnapshot?.name || 'Customer',
          category: 'Follow-up',
          amount: Number(quotation.grandTotal || 0),
          quotationNumber: quotation.quotationNumber,
          salesperson: quotation.soldBy || 'Staff',
          notes: quotation.followUpRemarks || `Pending quotation follow-up`,
          status: 'pending',
          completedAt: undefined,
        },
        $setOnInsert: {
          businessId,
          createdBy: userId,
          quotationId: quotation._id,
        },
      },
      { upsert: true, new: true }
    );

    res.json({ message: `Follow-up scheduled for ${ymd}`, quotation });
  } catch (error: any) {
    res.status(500).json({ message: error.message || 'Failed to update follow-up' });
  }
};

/**
 * GET /api/v1/quotations/pending-followups
 */
export const getPendingQuotationFollowUps = async (req: Request, res: Response) => {
  try {
    const businessId = (req as any).user.businessId;
    const userId = (req as any).user.userId;
    await syncPendingQuotationReminders(businessId, userId);

    const sevenDaysAgo = new Date(Date.now() - 7 * 86_400_000);
    const list = await Quotation.find({
      businessId,
      status: { $in: ['Draft', 'Sent', 'Accepted'] },
      quotationDate: { $lte: sevenDaysAgo },
    })
      .sort({ quotationDate: 1 })
      .lean();

    const followUps = list.map((q: any) => ({
      ...q,
      pendingDays: Math.max(0, Math.floor((Date.now() - new Date(q.quotationDate).getTime()) / 86_400_000)),
    }));

    res.json({ success: true, followUps });
  } catch (error: any) {
    res.status(500).json({ message: error.message || 'Failed to load pending follow-ups' });
  }
};

/**
 * GET /api/v1/reports/quotations/conversion
 */
export const getQuotationConversionReport = async (req: Request, res: Response) => {
  try {
    const businessId = (req as any).user.businessId;
    const {
      dateFrom,
      dateTo,
      month,
      year,
      salesperson,
      customerId,
      status,
      lostReason,
      search,
    } = req.query as Record<string, string>;

    const query: any = { businessId: new mongoose.Types.ObjectId(businessId) };

    if (dateFrom || dateTo) {
      query.quotationDate = {};
      if (dateFrom) query.quotationDate.$gte = new Date(`${dateFrom}T00:00:00.000Z`);
      if (dateTo) query.quotationDate.$lte = new Date(`${dateTo}T23:59:59.999Z`);
    } else if (year) {
      const yr = parseInt(year, 10);
      if (!isNaN(yr)) {
        if (month) {
          const mo = parseInt(month, 10);
          if (!isNaN(mo) && mo >= 1 && mo <= 12) {
            query.quotationDate = {
              $gte: new Date(Date.UTC(yr, mo - 1, 1)),
              $lte: new Date(Date.UTC(yr, mo, 0, 23, 59, 59, 999)),
            };
          }
        } else {
          query.quotationDate = {
            $gte: new Date(Date.UTC(yr, 0, 1)),
            $lte: new Date(Date.UTC(yr, 11, 31, 23, 59, 59, 999)),
          };
        }
      }
    }

    if (salesperson && salesperson !== 'ALL') {
      query.soldBy = salesperson;
    }
    if (customerId && customerId !== 'ALL' && mongoose.Types.ObjectId.isValid(customerId)) {
      query.customerId = new mongoose.Types.ObjectId(customerId);
    }
    if (status && status !== 'ALL') {
      if (status === 'CONVERTED_ALL') {
        query.status = { $in: ['Converted', 'Invoiced'] };
      } else if (status === 'LOST_ALL') {
        query.status = { $in: ['Rejected', 'Cancelled'] };
      } else if (status === 'PENDING_ALL') {
        query.status = { $in: ['Draft', 'Sent', 'Accepted'] };
      } else {
        query.status = status;
      }
    }
    if (lostReason && lostReason !== 'ALL') {
      query.lostReason = lostReason;
    }
    if (search?.trim()) {
      const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = { $regex: escaped, $options: 'i' };
      query.$or = [
        { quotationNumber: regex },
        { 'customerSnapshot.name': regex },
        { soldBy: regex },
        { convertedInvoiceNumber: regex },
        { lostReason: regex },
      ];
    }

    const [quotations, distinctSalespersons, distinctCustomers] = await Promise.all([
      Quotation.find(query)
        .populate('createdBy', 'name')
        .sort({ quotationDate: -1, createdAt: -1 })
        .lean(),
      Quotation.distinct('soldBy', { businessId }),
      Quotation.aggregate([
        { $match: { businessId: new mongoose.Types.ObjectId(businessId), customerId: { $exists: true, $ne: null } } },
        { $group: { _id: '$customerId', name: { $first: '$customerSnapshot.name' } } },
        { $sort: { name: 1 } },
      ]),
    ]);

    const normalized = quotations.map((q: any) => {
      const salespersonName = (q.soldBy || q.createdBy?.name || 'Unassigned').trim() || 'Unassigned';
      const pendingDays =
        !isConvertedStatus(q.status) && !isLostStatus(q.status) && q.quotationDate
          ? Math.max(0, Math.floor((Date.now() - new Date(q.quotationDate).getTime()) / 86_400_000))
          : 0;
      return {
        ...q,
        salespersonName,
        pendingDays,
      };
    });

    const summary = computeConversionMetrics(normalized);

    const buildGroupRows = (groupFn: (q: any) => string) => {
      const buckets = new Map<string, any[]>();
      for (const q of normalized) {
        const k = groupFn(q);
        if (!buckets.has(k)) buckets.set(k, []);
        buckets.get(k)!.push(q);
      }
      return Array.from(buckets.entries()).map(([label, list]) => ({
        label,
        ...computeConversionMetrics(list),
      }));
    };

    const salespersonRows = buildGroupRows((q) => q.salespersonName).sort((a, b) => b.totalCount - a.totalCount);
    const monthlyRows = buildGroupRows((q) => {
      const d = new Date(q.quotationDate || q.createdAt);
      return isNaN(d.getTime()) ? 'Unknown' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    }).sort((a, b) => b.label.localeCompare(a.label));
    const datewiseRows = buildGroupRows((q) => {
      const d = new Date(q.quotationDate || q.createdAt);
      return isNaN(d.getTime()) ? 'Unknown' : d.toISOString().split('T')[0];
    }).sort((a, b) => b.label.localeCompare(a.label));
    const customerRows = buildGroupRows((q) => q.customerSnapshot?.name || 'Cash Customer').sort(
      (a, b) => b.totalValue - a.totalValue
    );

    const lostItems = normalized.filter((q: any) => isLostStatus(q.status));
    const lostBuckets = new Map<string, { count: number; value: number }>();
    for (const q of lostItems) {
      const reasonKey = q.lostReason || 'Unspecified';
      const prev = lostBuckets.get(reasonKey) || { count: 0, value: 0 };
      prev.count += 1;
      prev.value += Number(q.grandTotal || 0);
      lostBuckets.set(reasonKey, prev);
    }
    const lostReasonRows = Array.from(lostBuckets.entries())
      .map(([reason, st]) => ({
        reason,
        count: st.count,
        value: Math.round(st.value * 100) / 100,
        sharePct: lostItems.length > 0 ? Math.round(((st.count / lostItems.length) * 100) * 100) / 100 : 0,
      }))
      .sort((a, b) => b.count - a.count);

    res.json({
      success: true,
      summary,
      salespersonRows,
      monthlyRows,
      datewiseRows,
      customerRows,
      lostReasonRows,
      quotations: normalized,
      filterOptions: {
        salespersons: distinctSalespersons.filter(Boolean),
        customers: distinctCustomers.map((c: any) => ({ _id: c._id, name: c.name })),
        lostReasons: LOST_QUOTATION_REASONS,
      },
    });
  } catch (error: any) {
    res.status(500).json({ message: error.message || 'Failed to generate quotation conversion report' });
  }
};

