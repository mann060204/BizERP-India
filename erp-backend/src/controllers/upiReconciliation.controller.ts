import { Response } from 'express';
import mongoose from 'mongoose';
import { AuthRequest } from '../middlewares/auth.middleware';
import PaymentTransaction from '../models/PaymentTransaction.model';
import BankStatementEntry from '../models/BankStatementEntry.model';
import Account from '../models/Account.model';
import User from '../models/User.model';
import AuditLog from '../models/AuditLog.model';
import {
  computeStatementHash,
  extractUtrFromText,
  normalizeUtr,
  scoreStatementToPayment,
  syncLegacyUpiTransactions,
} from '../utils/upiReconciliation';

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * GET /api/v1/reconciliation/upi
 * Returns UPI payment summary cards, paginated payment transactions, filter options, and bank statement rows.
 */
export const getUpiReconciliationReport = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    await syncLegacyUpiTransactions(businessId);

    const {
      dateFrom,
      dateTo,
      upiAccount,
      staffName,
      status,
      customerName,
      invoiceNumber,
      page = '1',
      limit = '50',
    } = req.query as Record<string, string>;

    const query: any = { businessId: new mongoose.Types.ObjectId(businessId) };

    if (dateFrom || dateTo) {
      query.paymentDate = {};
      if (dateFrom) query.paymentDate.$gte = new Date(`${dateFrom}T00:00:00.000Z`);
      if (dateTo) query.paymentDate.$lte = new Date(`${dateTo}T23:59:59.999Z`);
    }
    if (upiAccount && upiAccount !== 'ALL') {
      const escaped = upiAccount.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.$or = [
        { upiApp: { $regex: escaped, $options: 'i' } },
        { upiAccountName: { $regex: escaped, $options: 'i' } },
      ];
    }
    if (staffName && staffName !== 'ALL') {
      query.receivedByName = staffName;
    }
    if (status && status !== 'ALL') {
      query.reconciliationStatus = status;
    }
    if (customerName?.trim()) {
      const escaped = customerName.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.customerName = { $regex: escaped, $options: 'i' };
    }
    if (invoiceNumber?.trim()) {
      const escaped = invoiceNumber.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const invOr = [
        { invoiceNumber: { $regex: escaped, $options: 'i' } },
        { receiptNumber: { $regex: escaped, $options: 'i' } },
        { utrNumber: { $regex: escaped, $options: 'i' } },
      ];
      if (query.$or) {
        query.$and = [{ $or: query.$or }, { $or: invOr }];
        delete query.$or;
      } else {
        query.$or = invOr;
      }
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.max(1, Math.min(500, parseInt(limit, 10) || 50));

    const [summaryAgg, totalCount, transactions, statements, distinctAccounts, distinctStaff, bankAccounts, staffUsers] =
      await Promise.all([
        PaymentTransaction.aggregate([
          { $match: query },
          {
            $group: {
              _id: null,
              totalUpiReceived: { $sum: '$amount' },
              totalTransactions: { $sum: 1 },
              bankMatchedAmount: {
                $sum: { $cond: [{ $eq: ['$reconciliationStatus', 'Matched'] }, '$amount', 0] },
              },
              bankMatchedCount: {
                $sum: { $cond: [{ $eq: ['$reconciliationStatus', 'Matched'] }, 1, 0] },
              },
              pendingCheckAmount: {
                $sum: {
                  $cond: [{ $ne: ['$reconciliationStatus', 'Matched'] }, '$amount', 0],
                },
              },
              pendingCheckCount: {
                $sum: {
                  $cond: [{ $ne: ['$reconciliationStatus', 'Matched'] }, 1, 0],
                },
              },
              unmatchedAmount: {
                $sum: { $cond: [{ $eq: ['$reconciliationStatus', 'Unmatched'] }, '$amount', 0] },
              },
              unmatchedCount: {
                $sum: { $cond: [{ $eq: ['$reconciliationStatus', 'Unmatched'] }, 1, 0] },
              },
            },
          },
        ]),
        PaymentTransaction.countDocuments(query),
        PaymentTransaction.find(query)
          .populate('matchedStatementId', 'transactionDate utrNumber amount description upiAccount')
          .sort({ paymentDate: -1, createdAt: -1 })
          .skip((pageNum - 1) * limitNum)
          .limit(limitNum)
          .lean(),
        BankStatementEntry.find({ businessId })
          .populate('suggestedPaymentId', 'invoiceNumber receiptNumber customerName amount paymentDate utrNumber upiAccountName')
          .populate('matchedPaymentId', 'invoiceNumber receiptNumber customerName amount paymentDate utrNumber upiAccountName')
          .sort({ transactionDate: -1, createdAt: -1 })
          .limit(200)
          .lean(),
        PaymentTransaction.distinct('upiAccountName', { businessId }),
        PaymentTransaction.distinct('receivedByName', { businessId }),
        Account.find({ businessId, type: 'Bank', isActive: true }).select('name bankName accountNumber isDefaultUpi').lean(),
        User.find({ businessId, isActive: true }).select('name').lean(),
      ]);

    const s = summaryAgg[0] || {
      totalUpiReceived: 0,
      totalTransactions: 0,
      bankMatchedAmount: 0,
      bankMatchedCount: 0,
      pendingCheckAmount: 0,
      pendingCheckCount: 0,
      unmatchedAmount: 0,
      unmatchedCount: 0,
    };

    const upiAccountOptions = Array.from(
      new Set([
        'Google Pay',
        'PhonePe',
        'Paytm',
        'Shop QR',
        ...distinctAccounts.filter(Boolean),
        ...bankAccounts.map((b: any) => b.name || b.bankName).filter(Boolean),
      ])
    );

    const staffOptions = Array.from(
      new Set([
        ...distinctStaff.filter(Boolean),
        ...staffUsers.map((u: any) => u.name).filter(Boolean),
      ])
    );

    res.json({
      success: true,
      summary: {
        totalUpiReceived: round2(s.totalUpiReceived),
        totalTransactions: s.totalTransactions || 0,
        bankMatchedAmount: round2(s.bankMatchedAmount),
        bankMatchedCount: s.bankMatchedCount || 0,
        pendingCheckAmount: round2(s.pendingCheckAmount),
        pendingCheckCount: s.pendingCheckCount || 0,
        unmatchedAmount: round2(s.unmatchedAmount),
        unmatchedCount: s.unmatchedCount || 0,
      },
      transactions,
      statements,
      filterOptions: {
        upiAccounts: upiAccountOptions,
        staffMembers: staffOptions,
      },
      pagination: {
        page: pageNum,
        limit: limitNum,
        totalCount,
        totalPages: Math.max(1, Math.ceil(totalCount / limitNum)),
      },
    });
  } catch (e: any) {
    res.status(500).json({ message: e.message || 'Failed to load UPI reconciliation report' });
  }
};

/**
 * POST /api/v1/reconciliation/upi/statement-import
 * Imports bank statement rows (parsed from CSV/Excel), prevents duplicate imports,
 * and suggests candidate matches (without auto-matching amount-only rows).
 */
export const importBankStatement = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const userId = req.user!.userId;
    const { rows, defaultUpiAccount } = req.body;

    if (!Array.isArray(rows) || rows.length === 0) {
      res.status(400).json({ message: 'Please provide at least one bank statement row to import.' });
      return;
    }

    const importBatchId = `STMT-${Date.now()}`;
    const candidatePayments = await PaymentTransaction.find({
      businessId,
      reconciliationStatus: { $ne: 'Matched' },
    })
      .select('_id utrNumber amount paymentDate upiApp upiAccountName invoiceNumber customerName')
      .lean();

    const reservedPaymentIds = new Set<string>();
    const inserted: any[] = [];
    let duplicateSkippedCount = 0;
    let invalidSkippedCount = 0;
    let suggestedCount = 0;

    for (const raw of rows) {
      const amount = round2(Number(raw.amount ?? raw.credit ?? 0));
      if (!amount || amount <= 0) {
        invalidSkippedCount++;
        continue;
      }

      const txDate = raw.transactionDate ? new Date(raw.transactionDate) : new Date();
      if (isNaN(txDate.getTime())) {
        invalidSkippedCount++;
        continue;
      }

      const description = String(raw.description || raw.narration || raw.particulars || '').trim();
      const utrNumber = normalizeUtr(raw.utrNumber || raw.utr || raw.refNo) || extractUtrFromText(description);
      const upiAccount = String(raw.upiAccount || defaultUpiAccount || 'Bank Statement').trim();

      const statementHash = computeStatementHash({
        businessId,
        transactionDate: txDate,
        amount,
        utrNumber,
        description,
        upiAccount,
      });

      const dupExists = await BankStatementEntry.findOne({ businessId, statementHash }).select('_id').lean();
      if (dupExists) {
        duplicateSkippedCount++;
        continue;
      }

      // Find best non-matched candidate payment for suggestion
      let bestMatch: { payment: any; score: number; reason: string } | null = null;
      for (const pmt of candidatePayments as any[]) {
        const pmtId = String(pmt._id);
        if (reservedPaymentIds.has(pmtId)) continue;
        const scored = scoreStatementToPayment(
          { utrNumber, amount, transactionDate: txDate, upiAccount },
          {
            _id: pmtId,
            utrNumber: pmt.utrNumber,
            amount: pmt.amount,
            paymentDate: pmt.paymentDate,
            upiApp: pmt.upiApp,
            upiAccountName: pmt.upiAccountName,
          }
        );
        if (scored && (!bestMatch || scored.score > bestMatch.score)) {
          bestMatch = { payment: pmt, score: scored.score, reason: scored.reason };
        }
      }

      if (bestMatch) {
        reservedPaymentIds.add(String(bestMatch.payment._id));
        suggestedCount++;
      }

      try {
        const entry = await BankStatementEntry.create({
          businessId,
          importBatchId,
          transactionDate: txDate,
          utrNumber: utrNumber || undefined,
          description,
          amount,
          upiAccount,
          statementHash,
          status: bestMatch ? 'Suggested' : 'Unmatched',
          suggestedPaymentId: bestMatch ? bestMatch.payment._id : null,
          suggestionScore: bestMatch ? bestMatch.score : 0,
          suggestionReason: bestMatch ? bestMatch.reason : undefined,
          importedBy: userId,
        });
        inserted.push(entry);
      } catch (dupErr: any) {
        if (dupErr?.code === 11000) {
          duplicateSkippedCount++;
        } else {
          throw dupErr;
        }
      }
    }

    await AuditLog.create({
      businessId,
      userId,
      module: 'PaymentReconciliation',
      action: 'ImportBankStatement',
      documentId: importBatchId,
      newValue: JSON.stringify({
        importedCount: inserted.length,
        duplicateSkippedCount,
        suggestedCount,
      }),
    }).catch(() => {});

    res.status(201).json({
      message: `Imported ${inserted.length} row(s). Skipped ${duplicateSkippedCount} duplicate(s). Found ${suggestedCount} suggested match(es).`,
      importedCount: inserted.length,
      duplicateSkippedCount,
      invalidSkippedCount,
      suggestedCount,
      entries: inserted,
    });
  } catch (e: any) {
    res.status(500).json({ message: e.message || 'Failed to import bank statement' });
  }
};

/**
 * POST /api/v1/reconciliation/upi/match
 * Confirm, reject, or update reconciliation status manually with duplicate-match guard.
 */
export const reconcileUpiTransaction = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const userId = req.user!.userId;
    const { paymentId, statementId, action } = req.body as {
      paymentId?: string;
      statementId?: string;
      action: 'confirm' | 'reject' | 'mark_matched' | 'mark_unmatched' | 'mark_pending';
    };

    const userDoc = await User.findById(userId).select('name').lean();
    const actorName = userDoc?.name || 'Admin';

    if (action === 'reject' && statementId) {
      const stmt = await BankStatementEntry.findOne({ _id: statementId, businessId });
      if (!stmt) {
        res.status(404).json({ message: 'Bank statement entry not found' });
        return;
      }
      if (stmt.status === 'Matched') {
        res.status(409).json({ message: 'Cannot reject an already matched statement entry.' });
        return;
      }
      const oldVal = JSON.stringify({ status: stmt.status, suggestedPaymentId: stmt.suggestedPaymentId });
      stmt.status = 'Unmatched';
      stmt.suggestedPaymentId = null;
      stmt.suggestionScore = 0;
      stmt.suggestionReason = 'Suggestion rejected by user';
      await stmt.save();

      await AuditLog.create({
        businessId,
        userId,
        module: 'PaymentReconciliation',
        action: 'RejectSuggestion',
        documentId: String(stmt._id),
        oldValue: oldVal,
        newValue: JSON.stringify({ status: 'Unmatched' }),
      }).catch(() => {});

      res.json({ message: 'Suggested match rejected', statement: stmt });
      return;
    }

    if (!paymentId) {
      res.status(400).json({ message: 'paymentId is required' });
      return;
    }

    const payment = await PaymentTransaction.findOne({ _id: paymentId, businessId });
    if (!payment) {
      res.status(404).json({ message: 'Payment transaction not found' });
      return;
    }

    const oldSnapshot = JSON.stringify({
      reconciliationStatus: payment.reconciliationStatus,
      matchedStatementId: payment.matchedStatementId,
    });

    if (action === 'confirm' && statementId) {
      const stmt = await BankStatementEntry.findOne({ _id: statementId, businessId });
      if (!stmt) {
        res.status(404).json({ message: 'Bank statement entry not found' });
        return;
      }
      // Prevent duplicate matching
      if (payment.reconciliationStatus === 'Matched' && payment.matchedStatementId) {
        res.status(409).json({ message: 'This UPI payment is already matched to a bank transaction.' });
        return;
      }
      if (stmt.status === 'Matched' && stmt.matchedPaymentId) {
        res.status(409).json({ message: 'This bank statement entry is already matched to another payment.' });
        return;
      }

      payment.reconciliationStatus = 'Matched';
      payment.matchedStatementId = stmt._id as any;
      payment.matchConfidence = 'manual';
      payment.matchReason = stmt.suggestionReason || 'Confirmed against bank statement';
      payment.reconciledBy = userId as any;
      payment.reconciledByName = actorName;
      payment.reconciledAt = new Date();
      if (!payment.utrNumber && stmt.utrNumber) {
        payment.utrNumber = stmt.utrNumber;
      }
      await payment.save();

      stmt.status = 'Matched';
      stmt.matchedPaymentId = payment._id as any;
      stmt.suggestedPaymentId = null;
      await stmt.save();
    } else if (action === 'mark_matched') {
      if (payment.reconciliationStatus === 'Matched') {
        res.status(409).json({ message: 'Payment is already marked as Matched.' });
        return;
      }
      payment.reconciliationStatus = 'Matched';
      payment.matchConfidence = 'manual';
      payment.matchReason = 'Manually verified & matched';
      payment.reconciledBy = userId as any;
      payment.reconciledByName = actorName;
      payment.reconciledAt = new Date();
      await payment.save();
    } else if (action === 'mark_unmatched' || action === 'mark_pending') {
      if (payment.matchedStatementId) {
        await BankStatementEntry.findOneAndUpdate(
          { _id: payment.matchedStatementId, businessId },
          { status: 'Unmatched', matchedPaymentId: null }
        );
      }
      payment.reconciliationStatus = action === 'mark_unmatched' ? 'Unmatched' : 'Pending Verification';
      payment.matchedStatementId = null;
      payment.matchConfidence = null;
      payment.matchReason = action === 'mark_unmatched' ? 'Marked unmatched during check' : 'Reset to Pending Verification';
      payment.reconciledBy = userId as any;
      payment.reconciledByName = actorName;
      payment.reconciledAt = new Date();
      await payment.save();
    } else {
      res.status(400).json({ message: 'Invalid reconciliation action' });
      return;
    }

    await AuditLog.create({
      businessId,
      userId,
      module: 'PaymentReconciliation',
      action: `Reconcile:${action}`,
      documentId: String(payment._id),
      oldValue: oldSnapshot,
      newValue: JSON.stringify({
        reconciliationStatus: payment.reconciliationStatus,
        matchedStatementId: payment.matchedStatementId,
      }),
    }).catch(() => {});

    res.json({ message: 'Reconciliation updated', payment });
  } catch (e: any) {
    res.status(500).json({ message: e.message || 'Reconciliation failed' });
  }
};

/**
 * PATCH /api/v1/reconciliation/upi/:id
 * Allows adding or correcting UTR / UPI App / notes on an existing UPI transaction.
 */
export const updateUpiPaymentDetails = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const userId = req.user!.userId;
    const { utrNumber, upiApp, notes } = req.body;

    const payment = await PaymentTransaction.findOne({ _id: req.params.id, businessId });
    if (!payment) {
      res.status(404).json({ message: 'Payment transaction not found' });
      return;
    }

    const oldVal = JSON.stringify({
      utrNumber: payment.utrNumber,
      upiApp: payment.upiApp,
      notes: payment.notes,
    });

    if (utrNumber !== undefined) payment.utrNumber = normalizeUtr(utrNumber) || undefined;
    if (upiApp !== undefined) {
      payment.upiApp = String(upiApp).trim() || 'Shop QR';
      payment.upiAccountName = payment.upiApp;
    }
    if (notes !== undefined) payment.notes = String(notes).trim();
    await payment.save();

    await AuditLog.create({
      businessId,
      userId,
      module: 'PaymentReconciliation',
      action: 'UpdateUpiDetails',
      documentId: String(payment._id),
      oldValue: oldVal,
      newValue: JSON.stringify({
        utrNumber: payment.utrNumber,
        upiApp: payment.upiApp,
        notes: payment.notes,
      }),
    }).catch(() => {});

    res.json({ message: 'UPI payment details updated', payment });
  } catch (e: any) {
    res.status(500).json({ message: e.message || 'Failed to update payment details' });
  }
};
