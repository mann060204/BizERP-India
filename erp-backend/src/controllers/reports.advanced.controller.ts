import { Response } from 'express';
import mongoose from 'mongoose';
import { AuthRequest } from '../middlewares/auth.middleware';
import AccountLedger from '../models/AccountLedger.model';
import Account from '../models/Account.model';
import Invoice from '../models/Invoice.model';
import PurchaseBill from '../models/PurchaseBill.model';
import Product from '../models/Product.model';
import Expense from '../models/Expense.model';
import { getDashboardDateRange } from './reports.controller';
import { fetchReconciledCustomerDues, fetchReconciledSupplierDues } from '../utils/ledgerDueReconciliation';
import { AccountingService } from '../services/accounting.service';

// --- COST CALCULATION HELPERS ---
const getProductCostMap = async (businessId: mongoose.Types.ObjectId) => {
  const [products, purchaseBills] = await Promise.all([
    Product.find({ businessId }).lean(),
    PurchaseBill.find({ businessId, status: { $nin: ['cancelled', 'draft'] } }).sort({ billDate: -1 }).lean()
  ]);

  const costMap = new Map<string, number>();
  purchaseBills.forEach(bill => {
    bill.lineItems?.forEach(item => {
      const rate = Number(item.rate || (item.quantity > 0 ? item.taxableAmount / item.quantity : 0));
      if (rate > 0) {
        const pid = item.productId?.toString();
        const pname = (item.productName || '').toLowerCase().trim();
        if (pid && !costMap.has(pid)) costMap.set(pid, rate);
        if (pname && !costMap.has(pname)) costMap.set(pname, rate);
      }
    });
  });

  products.forEach((p: any) => {
    const pid = p._id.toString();
    const pname = (p.name || '').toLowerCase().trim();
    let cost = Number(p.purchasePrice || 0);
    if (cost <= 0) {
      cost = costMap.get(pid) || costMap.get(pname) || 0;
    }
    if (cost <= 0 && p.openingStock > 0 && p.openingStockValue > 0) {
      cost = p.openingStockValue / p.openingStock;
    }
    if (cost > 0) {
      costMap.set(pid, cost);
      if (pname) costMap.set(pname, cost);
    }
  });

  return costMap;
};

const calcInvoiceCost = (inv: any, costMap: Map<string, number>): number => {
  let cost = 0;
  inv.lineItems?.forEach((item: any) => {
    const pid = item.productId ? (item.productId as any)._id?.toString() || item.productId.toString() : '';
    const pname = (item.productName || '').toLowerCase().trim();
    const unitCost = (pid && costMap.get(pid)) || (pname && costMap.get(pname)) || 0;
    cost += unitCost * (item.quantity || 1);
  });
  return cost;
};

// =================================================
// PHASE 2: FINANCIAL REPORTS
// =================================================

export const getTrialBalance = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);

    const accounts = await Account.find({ businessId, isActive: true }).lean();
    const ledgers = await AccountLedger.aggregate([
      { $match: { businessId } },
      { $group: { _id: '$accountId', debit: { $sum: '$debit' }, credit: { $sum: '$credit' } } }
    ]);

    let totalDebit = 0;
    let totalCredit = 0;
    const ledgerMap = new Map(ledgers.map(l => [l._id?.toString(), l]));

    const data = accounts.map((acc: any) => {
      const ledger = ledgerMap.get(acc._id.toString()) || { debit: 0, credit: 0 };
      const opening = acc.openingBalance || 0;
      let netDebit = ledger.debit;
      let netCredit = ledger.credit;

      if (acc.balanceType === 'Dr') netDebit += opening;
      else netCredit += opening;

      let debitBalance = 0;
      let creditBalance = 0;

      if (netDebit > netCredit) {
        debitBalance = netDebit - netCredit;
        totalDebit += debitBalance;
      } else {
        creditBalance = netCredit - netDebit;
        totalCredit += creditBalance;
      }

      return {
        accountCode: acc._id.toString().slice(-6).toUpperCase(),
        accountName: acc.name,
        type: acc.type,
        debitBalance,
        creditBalance
      };
    }).filter(a => a.debitBalance > 0 || a.creditBalance > 0);

    res.status(200).json({
      success: true,
      data: {
        summary: {
          totalDebit,
          totalCredit,
          difference: Math.abs(totalDebit - totalCredit),
          totalAccounts: data.length
        },
        data
      }
    });
  } catch (e: any) { res.status(500).json({ success: false, message: e.message }); }
};

export const getGeneralLedger = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    
    const ledgers = await AccountLedger.aggregate([
      { $match: { businessId } },
      { $lookup: { from: 'accounts', localField: 'accountId', foreignField: '_id', as: 'account' } },
      { $unwind: { path: '$account', preserveNullAndEmptyArrays: true } },
      { $sort: { date: 1 } }
    ]);

    let totalDebit = 0;
    let totalCredit = 0;
    let runningBalance = 0;

    const data = ledgers.map((l: any) => {
      totalDebit += (l.debit || 0);
      totalCredit += (l.credit || 0);
      runningBalance += (l.debit || 0) - (l.credit || 0);

      return {
        date: l.date,
        voucherNumber: l.voucherNo || l.referenceId || l._id.toString().slice(-6).toUpperCase(),
        referenceType: l.referenceType,
        referenceId: l.referenceId,
        accountName: l.account?.name || 'Unknown',
        particulars: l.description,
        debit: l.debit || 0,
        credit: l.credit || 0,
        runningBalance
      };
    });

    res.status(200).json({
      success: true,
      data: {
        summary: {
          totalAccounts: new Set(ledgers.map((l: any) => l.accountId?.toString())).size,
          totalTransactions: ledgers.length,
          totalDebit,
          totalCredit
        },
        data: data.reverse() // Latest first for UI
      }
    });
  } catch (e: any) { res.status(500).json({ success: false, message: e.message }); }
};

export const getBankBook = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);

    const bankAccounts = await Account.find({ businessId, type: 'Bank' }).lean();
    const bankAccountIds = bankAccounts.map(a => a._id);

    const ledgers = await AccountLedger.aggregate([
      { $match: { businessId, accountId: { $in: bankAccountIds } } },
      { $lookup: { from: 'accounts', localField: 'accountId', foreignField: '_id', as: 'account' } },
      { $unwind: { path: '$account' } },
      { $sort: { date: 1 } }
    ]);

    let deposits = 0;
    let withdrawals = 0;
    let openingBalance = bankAccounts.reduce((sum, a) => sum + (a.openingBalance || 0), 0);
    let closingBalance = openingBalance;

    const data = ledgers.map((l: any) => {
      deposits += (l.debit || 0); // Assuming Debit is deposit for Bank
      withdrawals += (l.credit || 0);
      closingBalance += (l.debit || 0) - (l.credit || 0);

      return {
        date: l.date,
        transactionNumber: l.referenceId || l._id.toString().slice(-6).toUpperCase(),
        bankAccount: l.account.name,
        description: l.description,
        deposit: l.debit || 0,
        withdrawal: l.credit || 0,
        balance: closingBalance
      };
    });

    res.status(200).json({
      success: true,
      data: {
        summary: { openingBalance, deposits, withdrawals, closingBalance },
        data: data.reverse()
      }
    });
  } catch (e: any) { res.status(500).json({ success: false, message: e.message }); }
};

export const getBankLedgerDetailed = async (req: AuthRequest, res: Response) => {
  try {
    const businessIdStr = String(req.user!.businessId);
    const businessId = new mongoose.Types.ObjectId(businessIdStr);
    const { accountId, fromDate, toDate, search } = req.query as {
      accountId?: string;
      fromDate?: string;
      toDate?: string;
      search?: string;
    };

    await AccountingService.syncMasterBanksToAccounts(businessIdStr);

    const bankAccounts = await Account.find({ businessId, type: 'Bank' })
      .sort({ name: 1, createdAt: 1 })
      .lean();

    const bankIds = bankAccounts.map((a: any) => a._id);
    const allLedgers = bankIds.length > 0
      ? await AccountLedger.find({ businessId, accountId: { $in: bankIds } })
          .sort({ date: 1, createdAt: 1 })
          .lean()
      : [];

    const fromBound = fromDate ? new Date(`${fromDate}T00:00:00.000Z`) : null;
    const toBound = toDate ? new Date(`${toDate}T23:59:59.999Z`) : null;

    const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
    const ledgersByAcct = new Map<string, any[]>();
    for (const l of allLedgers as any[]) {
      const k = String(l.accountId);
      const list = ledgersByAcct.get(k) || [];
      list.push(l);
      ledgersByAcct.set(k, list);
    }

    const accountSummaries = bankAccounts.map((acc: any) => {
      const aid = String(acc._id);
      const rows = ledgersByAcct.get(aid) || [];
      const openingEntries = rows.filter((r: any) => r.referenceType === 'Opening');
      const movementRows = rows.filter((r: any) => r.referenceType !== 'Opening');

      let opening = openingEntries.length > 0
        ? openingEntries.reduce((s: number, r: any) => s + Number(r.debit || 0) - Number(r.credit || 0), 0)
        : (acc.balanceType === 'Cr' ? -Number(acc.openingBalance || 0) : Number(acc.openingBalance || 0));

      let totalDeposits = 0;
      let totalWithdrawals = 0;
      let periodTxCount = 0;

      for (const r of movementRows) {
        const d = new Date(r.date);
        const deb = Number(r.debit || 0);
        const cred = Number(r.credit || 0);
        if (fromBound && d < fromBound) {
          opening += deb - cred;
          continue;
        }
        if (toBound && d > toBound) {
          continue;
        }
        totalDeposits += deb;
        totalWithdrawals += cred;
        periodTxCount += 1;
      }

      opening = r2(opening);
      totalDeposits = r2(totalDeposits);
      totalWithdrawals = r2(totalWithdrawals);
      const closingBalance = r2(opening + totalDeposits - totalWithdrawals);

      return {
        _id: aid,
        name: acc.name,
        bankName: acc.bankName || '',
        accountNumber: acc.accountNumber || '',
        isActive: acc.isActive !== false,
        isDefaultUpi: Boolean(acc.isDefaultUpi),
        isDefaultNeft: Boolean(acc.isDefaultNeft),
        isDefaultCheque: Boolean(acc.isDefaultCheque),
        openingBalance: opening,
        totalDeposits,
        totalWithdrawals,
        closingBalance,
        txCount: periodTxCount,
      };
    });

    const selectedAccount =
      accountId && accountId !== 'all'
        ? accountSummaries.find((a) => a._id === String(accountId)) || null
        : null;

    const targetSummaries = selectedAccount ? [selectedAccount] : accountSummaries;
    const targetAccountMap = new Map(targetSummaries.map((a) => [a._id, a]));

    const openingBalanceTotal = r2(targetSummaries.reduce((s, a) => s + a.openingBalance, 0));

    // Per-account running balance tracker during statement walk
    const perAccountRunning = new Map<string, number>();
    for (const a of targetSummaries) {
      perAccountRunning.set(a._id, a.openingBalance);
    }

    let runningStatementBalance = openingBalanceTotal;
    const statementRows: any[] = [];

    for (const l of allLedgers as any[]) {
      if (l.referenceType === 'Opening') continue;
      const aid = String(l.accountId || '');
      const acctMeta = targetAccountMap.get(aid);
      if (!acctMeta) continue;

      const d = new Date(l.date);
      if (fromBound && d < fromBound) continue;
      if (toBound && d > toBound) continue;

      const deposit = r2(Number(l.debit || 0));
      const withdrawal = r2(Number(l.credit || 0));
      runningStatementBalance = r2(runningStatementBalance + deposit - withdrawal);
      const acctBal = r2((perAccountRunning.get(aid) ?? 0) + deposit - withdrawal);
      perAccountRunning.set(aid, acctBal);

      statementRows.push({
        _id: String(l._id),
        date: l.date,
        accountId: aid,
        accountName: acctMeta.name,
        bankName: acctMeta.bankName,
        accountNumber: acctMeta.accountNumber,
        voucherType: l.voucherType || l.referenceType || 'Transaction',
        voucherNo: l.voucherNo || (l.referenceId ? String(l.referenceId).slice(-8).toUpperCase() : '-'),
        referenceType: l.referenceType || '',
        referenceId: l.referenceId || '',
        partyName: l.partyName || '',
        description: l.description || '',
        deposit,
        withdrawal,
        balance: runningStatementBalance,
        accountBalance: acctBal,
      });
    }

    const q = String(search || '').trim().toLowerCase();
    const filteredRows = q
      ? statementRows.filter((r) =>
          [
            r.accountName,
            r.bankName,
            r.accountNumber,
            r.voucherType,
            r.voucherNo,
            r.partyName,
            r.description,
          ]
            .filter(Boolean)
            .some((v) => String(v).toLowerCase().includes(q))
        )
      : statementRows;

    const totalDeposits = q
      ? r2(filteredRows.reduce((s, r) => s + r.deposit, 0))
      : r2(targetSummaries.reduce((s, a) => s + a.totalDeposits, 0));
    const totalWithdrawals = q
      ? r2(filteredRows.reduce((s, r) => s + r.withdrawal, 0))
      : r2(targetSummaries.reduce((s, a) => s + a.totalWithdrawals, 0));
    const closingBalance = r2(targetSummaries.reduce((s, a) => s + a.closingBalance, 0));

    res.status(200).json({
      success: true,
      data: {
        accounts: accountSummaries,
        selectedAccount,
        summary: {
          openingBalance: openingBalanceTotal,
          totalDeposits,
          totalWithdrawals,
          closingBalance,
          transactionCount: filteredRows.length,
        },
        data: filteredRows,
      },
    });
  } catch (e: any) {
    res.status(500).json({ success: false, message: e.message });
  }
};

export const getBankReconciliation = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    
    const bankAccounts = await Account.find({ businessId, type: 'Bank' }).lean();
    const bankAccountIds = bankAccounts.map(a => a._id);

    const ledgers = await AccountLedger.find({ businessId, accountId: { $in: bankAccountIds } })
      .populate('accountId', 'name')
      .sort({ date: -1 })
      .lean();

    let bookBalance = bankAccounts.reduce((sum, a) => sum + (a.openingBalance || 0), 0);
    let unreconciledAmount = 0;
    let reconciledTransactions = 0;

    const data = ledgers.map((l: any) => {
      const amount = (l.debit || 0) - (l.credit || 0);
      bookBalance += amount;

      if (!l.reconciled) {
        unreconciledAmount += amount;
      } else {
        reconciledTransactions++;
      }

      return {
        transactionDate: l.date,
        referenceNumber: l.referenceId || l._id.toString().slice(-6).toUpperCase(),
        bankAmount: l.reconciled ? amount : 0,
        bookAmount: amount,
        difference: l.reconciled ? 0 : amount,
        status: l.reconciled ? 'Reconciled' : 'Unreconciled'
      };
    });

    res.status(200).json({
      success: true,
      data: {
        summary: {
          bankBalance: bookBalance - unreconciledAmount,
          bookBalance,
          unreconciledAmount: Math.abs(unreconciledAmount),
          reconciledTransactions
        },
        data
      }
    });
  } catch (e: any) { res.status(500).json({ success: false, message: e.message }); }
};

export const getCashFlowStatement = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);

    // Simplistic Cash Flow Simulation based on Account Types
    const ledgers = await AccountLedger.aggregate([
      { $match: { businessId } },
      { $lookup: { from: 'accounts', localField: 'accountId', foreignField: '_id', as: 'account' } },
      { $unwind: { path: '$account', preserveNullAndEmptyArrays: true } }
    ]);

    let operatingCashFlow = 0;
    let investingCashFlow = 0;
    let financingCashFlow = 0;

    ledgers.forEach((l: any) => {
      const net = (l.debit || 0) - (l.credit || 0);
      const type = l.account?.type || 'Income';

      if (type === 'Income' || type === 'Expense') operatingCashFlow += net;
      else if (type === 'Asset') investingCashFlow += net;
      else if (type === 'Capital' || type === 'Loan') financingCashFlow += net;
      else operatingCashFlow += net; // Default fallback
    });

    res.status(200).json({
      success: true,
      data: {
        summary: {
          operatingCashFlow,
          investingCashFlow,
          financingCashFlow,
          netCashFlow: operatingCashFlow + investingCashFlow + financingCashFlow
        },
        sections: [
          { category: 'Operating Activities', amount: operatingCashFlow },
          { category: 'Investing Activities', amount: investingCashFlow },
          { category: 'Financing Activities', amount: financingCashFlow }
        ]
      }
    });
  } catch (e: any) { res.status(500).json({ success: false, message: e.message }); }
};

export const getOutstandingReceivables = async (req: AuthRequest, res: Response) => {
  try {
    const reconciled = await fetchReconciledCustomerDues(req.user!.businessId);
    const totalReceivables = reconciled.summary.totalPendingAmount;
    const overdueAmount = reconciled.summary.overdueAmount;
    const dueTodayReceivables = reconciled.summary.dueTodayAmount;

    const data = reconciled.allPendingBills.map((inv: any) => ({
      _id: inv._id,
      invoiceId: inv._id,
      customerId: inv.customerId,
      customer: inv.customerName,
      invoice: inv.invoiceNumber,
      invoiceDate: inv.invoiceDate,
      dueDate: inv.dueDate,
      outstandingAmount: inv.balance,
      agingDays: inv.agingDays,
      daysLeft: inv.daysLeft,
      dueStatusLabel: inv.dueLabel,
    }));

    res.status(200).json({
      success: true,
      data: {
        summary: {
          totalReceivables,
          totalLedgerPending: reconciled.summary.totalLedgerPending,
          dueTodayReceivables,
          overdueAmount,
          currentReceivables: Math.max(0, totalReceivables - overdueAmount),
          collectionEfficiency: totalReceivables > 0 ? ((totalReceivables - overdueAmount) / totalReceivables) * 100 : 100,
        },
        data,
      },
    });
  } catch (e: any) { res.status(500).json({ success: false, message: e.message }); }
};

export const getOutstandingPayables = async (req: AuthRequest, res: Response) => {
  try {
    const reconciled = await fetchReconciledSupplierDues(req.user!.businessId);
    const totalPayables = reconciled.summary.totalPendingAmount;
    const overduePayables = reconciled.summary.overdueAmount;
    const dueTodayPayables = reconciled.summary.dueTodayAmount;

    const data = reconciled.allPendingBills.map((bill: any) => ({
      _id: bill._id,
      purchaseId: bill._id,
      supplierId: bill.supplierId,
      supplier: bill.supplierName,
      billNumber: bill.billNumber,
      billDate: bill.billDate,
      dueDate: bill.dueDate,
      outstandingAmount: bill.balance,
      agingDays: bill.agingDays,
      daysLeft: bill.daysLeft,
      dueStatusLabel: bill.dueLabel,
    }));

    res.status(200).json({
      success: true,
      data: {
        summary: {
          totalPayables,
          totalLedgerPending: reconciled.summary.totalLedgerPending,
          overduePayables,
          dueTodayPayables,
          currentPayables: Math.max(0, totalPayables - overduePayables),
          averagePaymentDays: data.length ? data.reduce((acc, b) => acc + b.agingDays, 0) / data.length : 0,
        },
        data,
      },
    });
  } catch (e: any) { res.status(500).json({ success: false, message: e.message }); }
};

// =================================================
// PHASE 3: ADVANCED INVENTORY REPORTS
// =================================================

export const getInventoryValuation = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    
    const Product = mongoose.models.Product || mongoose.model('Product');
    const Batch = mongoose.models.Batch || mongoose.model('Batch');

    const [products, batches] = await Promise.all([
      Product.find({ businessId, type: 'product', isActive: true }).lean(),
      Batch.find({ businessId, isActive: true, currentStock: { $gt: 0 } }).lean(),
    ]);

    const batchesByProduct = new Map<string, any[]>();
    for (const b of batches as any[]) {
      const pid = String(b.productId);
      const list = batchesByProduct.get(pid) || [];
      list.push(b);
      batchesByProduct.set(pid, list);
    }

    let totalInventoryQuantity = 0;
    let totalInventoryValue = 0;
    const data: any[] = [];

    for (const p of products as any[]) {
      const pBatches = batchesByProduct.get(String(p._id)) || [];
      if (pBatches.length > 0) {
        for (const b of pBatches) {
          const quantity = b.currentStock || 0;
          const unitCost = (b.purchaseRate && b.purchaseRate > 0 ? b.purchaseRate : p.purchasePrice) || p.sellingPrice || 0;
          const totalValue = quantity * unitCost;
          totalInventoryQuantity += quantity;
          totalInventoryValue += totalValue;
          data.push({
            itemCode: p.sku || p._id.toString().slice(-6).toUpperCase(),
            itemName: p.name,
            batchNo: b.batchNo || '-',
            shadeNo: b.shadeNo || '-',
            designNo: b.designNo || p.designNo || '-',
            shadeCode: b.shadeCode || p.shadeCode || '-',
            rack: b.rack || '-',
            location: b.location || p.location || '-',
            quantity,
            unitCost,
            totalValue,
          });
        }
      } else {
        const quantity = p.currentStock || 0;
        const unitCost = p.purchasePrice || p.sellingPrice || 0;
        const totalValue = quantity * unitCost;
        totalInventoryQuantity += quantity;
        totalInventoryValue += totalValue;
        data.push({
          itemCode: p.sku || p._id.toString().slice(-6).toUpperCase(),
          itemName: p.name,
          batchNo: p.batchNo || '-',
          shadeNo: '-',
          designNo: p.designNo || '-',
          shadeCode: p.shadeCode || '-',
          rack: '-',
          location: p.location || '-',
          quantity,
          unitCost,
          totalValue,
        });
      }
    }
    data.sort((a, b) => b.totalValue - a.totalValue);

    res.status(200).json({
      success: true,
      data: {
        summary: {
          totalInventoryQuantity,
          totalInventoryValue,
          averageCost: totalInventoryQuantity > 0 ? totalInventoryValue / totalInventoryQuantity : 0,
          totalSKUs: products.length
        },
        data
      }
    });
  } catch (e: any) { res.status(500).json({ success: false, message: e.message }); }
};

export const getStockMovement = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    const Product = mongoose.models.Product || mongoose.model('Product');
    const Batch = mongoose.models.Batch || mongoose.model('Batch');
    
    const [invoices, purchases, products, batches] = await Promise.all([
      Invoice.find({ businessId, status: { $nin: ['cancelled', 'draft'] } }).lean(),
      PurchaseBill.find({ businessId, status: { $nin: ['cancelled', 'draft'] } }).lean(),
      Product.find({ businessId }).select('designNo shadeCode location batchNo').lean(),
      Batch.find({ businessId }).select('productId batchNo shadeNo designNo shadeCode rack location').lean(),
    ]);

    const productMap = new Map<string, any>();
    (products as any[]).forEach((p) => productMap.set(String(p._id), p));
    const batchMap = new Map<string, any>();
    (batches as any[]).forEach((b) => batchMap.set(`${String(b.productId)}__${String(b.batchNo || '').trim()}`, b));

    const movements: any[] = [];
    
    invoices.forEach(inv => {
      inv.lineItems?.forEach((item: any) => {
        if (item.productId) {
          const pid = String(item.productId);
          const prod = productMap.get(pid);
          const bNo = item.batchNo || item.batches?.[0]?.batchNo || '';
          const bMeta = bNo ? batchMap.get(`${pid}__${String(bNo).trim()}`) : null;
          movements.push({
            date: inv.invoiceDate,
            item: item.productName,
            batchNo: bNo || prod?.batchNo || '-',
            shadeNo: bMeta?.shadeNo || '-',
            designNo: bMeta?.designNo || prod?.designNo || '-',
            shadeCode: bMeta?.shadeCode || prod?.shadeCode || '-',
            rack: bMeta?.rack || '-',
            location: bMeta?.location || prod?.location || '-',
            transactionType: 'Sale / Stock Out',
            quantityIn: 0,
            quantityOut: item.quantity,
            runningStock: 0
          });
        }
      });
    });

    purchases.forEach(bill => {
      bill.lineItems?.forEach((item: any) => {
        if (item.productId) {
          const pid = String(item.productId);
          const prod = productMap.get(pid);
          const bNo = item.batchNo || '';
          const bMeta = bNo ? batchMap.get(`${pid}__${String(bNo).trim()}`) : null;
          movements.push({
            date: bill.billDate,
            item: item.productName,
            batchNo: bNo || prod?.batchNo || '-',
            shadeNo: bMeta?.shadeNo || '-',
            designNo: bMeta?.designNo || prod?.designNo || '-',
            shadeCode: bMeta?.shadeCode || prod?.shadeCode || '-',
            rack: bMeta?.rack || '-',
            location: bMeta?.location || prod?.location || '-',
            transactionType: 'Purchase / Stock In',
            quantityIn: item.quantity,
            quantityOut: 0,
            runningStock: 0
          });
        }
      });
    });

    movements.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    let stockIn = 0;
    let stockOut = 0;
    movements.forEach(m => {
      stockIn += m.quantityIn;
      stockOut += m.quantityOut;
    });

    res.status(200).json({
      success: true,
      data: {
        summary: {
          openingStock: 0, // Requires baseline
          stockIn,
          stockOut,
          closingStock: stockIn - stockOut
        },
        data: movements
      }
    });
  } catch (e: any) { res.status(500).json({ success: false, message: e.message }); }
};

export const getWarehouseWiseStock = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    const Product = mongoose.models.Product || mongoose.model('Product');
    const Batch = mongoose.models.Batch || mongoose.model('Batch');

    const [products, batches] = await Promise.all([
      Product.find({ businessId, type: 'product', isActive: true }).lean(),
      Batch.find({ businessId, isActive: true, currentStock: { $gt: 0 } }).lean(),
    ]);

    const batchesByProduct = new Map<string, any[]>();
    for (const b of batches as any[]) {
      const pid = String(b.productId);
      const list = batchesByProduct.get(pid) || [];
      list.push(b);
      batchesByProduct.set(pid, list);
    }

    const warehouses = new Map<string, any>();
    const data: any[] = [];

    const addWarehouseEntry = (loc: string, item: string, qty: number, value: number, meta: any) => {
      if (!warehouses.has(loc)) {
        warehouses.set(loc, { warehouse: loc, items: 0, totalQty: 0, value: 0 });
      }
      const w = warehouses.get(loc);
      w.items++;
      w.totalQty += qty;
      w.value += value;
      data.push({
        warehouse: loc,
        location: loc,
        item,
        ...meta,
        quantity: qty,
        reserved: 0,
        available: qty,
        value,
      });
    };

    for (const p of products as any[]) {
      const pBatches = batchesByProduct.get(String(p._id)) || [];
      if (pBatches.length > 0) {
        for (const b of pBatches) {
          const loc = b.location || p.location || 'Main Warehouse';
          const qty = b.currentStock || 0;
          const rate = b.purchaseRate && b.purchaseRate > 0 ? b.purchaseRate : (p.purchasePrice || 0);
          addWarehouseEntry(loc, p.name, qty, qty * rate, {
            batchNo: b.batchNo || '-',
            shadeNo: b.shadeNo || '-',
            designNo: b.designNo || p.designNo || '-',
            shadeCode: b.shadeCode || p.shadeCode || '-',
            rack: b.rack || '-',
          });
        }
      } else {
        const loc = p.location || 'Main Warehouse';
        const qty = p.currentStock || 0;
        addWarehouseEntry(loc, p.name, qty, qty * (p.purchasePrice || 0), {
          batchNo: p.batchNo || '-',
          shadeNo: '-',
          designNo: p.designNo || '-',
          shadeCode: p.shadeCode || '-',
          rack: '-',
        });
      }
    }

    data.sort((a, b) => a.warehouse.localeCompare(b.warehouse));

    let totalInventory = 0;
    Array.from(warehouses.values()).forEach(w => totalInventory += w.totalQty);

    res.status(200).json({
      success: true,
      data: {
        summary: {
          warehousesCount: warehouses.size,
          totalInventory,
          reservedStock: 0,
          availableStock: totalInventory
        },
        data
      }
    });
  } catch (e: any) { res.status(500).json({ success: false, message: e.message }); }
};

export const getExpiryItems = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    
    // We check the Batch model for expirations
    const Batch = mongoose.models.Batch || mongoose.model('Batch');
    const batches = await Batch.find({ businessId, currentStock: { $gt: 0 } })
      .populate('productId', 'name designNo shadeCode location')
      .lean();

    let expiredItems = 0;
    let exp30 = 0;
    let exp60 = 0;
    let exp90 = 0;
    const now = new Date();

    const data = batches.map((b: any) => {
      if (!b.expiryDate) return null;
      
      const diff = Math.floor((new Date(b.expiryDate).getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
      
      if (diff < 0) expiredItems++;
      else if (diff <= 30) exp30++;
      else if (diff <= 60) exp60++;
      else if (diff <= 90) exp90++;

      return {
        item: b.productId?.name || 'Unknown',
        batchNumber: b.batchNo || b.batchNumber || '-',
        batchNo: b.batchNo || b.batchNumber || '-',
        shadeNo: b.shadeNo || '-',
        designNo: b.designNo || b.productId?.designNo || '-',
        shadeCode: b.shadeCode || b.productId?.shadeCode || '-',
        rack: b.rack || '-',
        location: b.location || b.productId?.location || '-',
        expiryDate: b.expiryDate,
        quantity: b.currentStock,
        daysRemaining: diff
      };
    }).filter(b => b !== null && (b as any).daysRemaining <= 180).sort((a: any, b: any) => a.daysRemaining - b.daysRemaining);

    res.status(200).json({
      success: true,
      data: {
        summary: {
          expiredItems,
          expiringWithin30Days: exp30,
          expiringWithin60Days: exp60,
          expiringWithin90Days: exp90
        },
        data
      }
    });
  } catch (e: any) { res.status(500).json({ success: false, message: e.message }); }
};

export const getDeadStock = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    const Product = mongoose.models.Product || mongoose.model('Product');

    // Advanced logic: Products with >0 stock but haven't been sold in >180 days.
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setDate(sixMonthsAgo.getDate() - 180);

    const activeInvoices = await Invoice.find({ businessId, invoiceDate: { $gte: sixMonthsAgo } }).lean();
    const soldProductIds = new Set();
    
    activeInvoices.forEach(inv => {
      inv.lineItems?.forEach(item => {
        if (item.productId) soldProductIds.add(item.productId.toString());
      });
    });

    const products = await Product.find({ businessId, type: 'product', currentStock: { $gt: 0 }, isActive: true }).lean();

    let deadStockCount = 0;
    let deadStockValue = 0;

    const data = products
      .filter((p: any) => !soldProductIds.has(p._id.toString()))
      .map((p: any) => {
        deadStockCount++;
        const val = (p.currentStock || 0) * (p.purchasePrice || 0);
        deadStockValue += val;

        return {
          item: p.name,
          currentStock: p.currentStock,
          lastSaleDate: null, // Would require deep lookup
          daysUnsold: '> 180',
          stockValue: val
        };
      }).sort((a, b) => b.stockValue - a.stockValue);

    res.status(200).json({
      success: true,
      data: {
        summary: {
          deadStockCount,
          deadStockValue,
          averageUnsoldDays: 180,
          inventoryBlocked: products.length ? (deadStockCount / products.length) * 100 : 0
        },
        data
      }
    });
  } catch (e: any) { res.status(500).json({ success: false, message: e.message }); }
};

// =================================================
// PHASE 4: ADVANCED SALES & PURCHASE REPORTS
// =================================================

export const getSalespersonPerformance = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    
    // Group invoices by 'soldBy'
    const [invoices, costMap] = await Promise.all([
      Invoice.find({ businessId, status: { $nin: ['cancelled', 'draft'] } }).lean(),
      getProductCostMap(businessId)
    ]);

    const salespeople = new Map<string, any>();

    invoices.forEach(inv => {
      const sp = inv.soldBy || 'Direct Sales';
      if (!salespeople.has(sp)) {
        salespeople.set(sp, { salesperson: sp, orders: 0, revenue: 0, profit: 0, received: 0 });
      }
      const s = salespeople.get(sp);
      s.orders++;
      s.revenue += inv.grandTotal;
      s.received += inv.amountReceived;
      
      const invCost = calcInvoiceCost(inv, costMap);
      const invProfit = invCost > 0 ? Math.max(0, (inv.totalTaxableAmount || inv.grandTotal) - invCost) : (inv.totalTaxableAmount || inv.grandTotal);
      s.profit += invProfit;
    });

    let totalSales = 0;
    let ordersClosed = invoices.length;
    let revenueGenerated = 0;

    const data = Array.from(salespeople.values()).map(s => {
      totalSales++;
      revenueGenerated += s.revenue;
      return {
        salesperson: s.salesperson,
        orders: s.orders,
        revenue: s.revenue,
        profit: s.profit,
        collectionPct: s.revenue > 0 ? (s.received / s.revenue) * 100 : 0
      };
    }).sort((a, b) => b.revenue - a.revenue);

    res.status(200).json({
      success: true,
      data: {
        summary: {
          totalSales,
          ordersClosed,
          revenueGenerated,
          averageDealSize: ordersClosed > 0 ? revenueGenerated / ordersClosed : 0
        },
        data
      }
    });
  } catch (e: any) { res.status(500).json({ success: false, message: e.message }); }
};

export const getSalesTrend = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    
    const [invoices, costMap] = await Promise.all([
      Invoice.find({ businessId, status: { $nin: ['cancelled', 'draft'] } }).lean(),
      getProductCostMap(businessId)
    ]);

    const trends = new Map<string, any>();
    
    invoices.forEach(inv => {
      const d = new Date(inv.invoiceDate);
      const month = `${d.getFullYear()}-${(d.getMonth() + 1).toString().padStart(2, '0')}`;
      if (!trends.has(month)) {
        trends.set(month, { month, revenue: 0, orders: 0, profit: 0 });
      }
      const t = trends.get(month);
      t.revenue += inv.grandTotal;
      t.orders++;
      const invCost = calcInvoiceCost(inv, costMap);
      const invProfit = invCost > 0 ? Math.max(0, (inv.totalTaxableAmount || inv.grandTotal) - invCost) : (inv.totalTaxableAmount || inv.grandTotal);
      t.profit += invProfit;
    });

    const data = Array.from(trends.values()).sort((a, b) => a.month.localeCompare(b.month));

    let totalRevenue = 0;
    let totalOrders = 0;

    data.forEach((t, i) => {
      totalRevenue += t.revenue;
      totalOrders += t.orders;
      if (i > 0) {
        const prev = data[i - 1].revenue;
        t.growthPct = prev > 0 ? ((t.revenue - prev) / prev) * 100 : 100;
      } else {
        t.growthPct = 0;
      }
    });

    res.status(200).json({
      success: true,
      data: {
        summary: {
          monthlyRevenue: data.length > 0 ? totalRevenue / data.length : 0,
          growthPct: data.length > 1 ? data[data.length - 1].growthPct : 0,
          ordersCount: totalOrders,
          averageOrderValue: totalOrders > 0 ? totalRevenue / totalOrders : 0
        },
        data: data.reverse() // Newest first
      }
    });
  } catch (e: any) { res.status(500).json({ success: false, message: e.message }); }
};

export const getTopCustomersAdvanced = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    
    const [invoices, costMap] = await Promise.all([
      Invoice.find({ businessId, status: { $nin: ['cancelled', 'draft'] } })
        .populate('customerId', 'name')
        .lean(),
      getProductCostMap(businessId)
    ]);

    const customers = new Map<string, any>();
    let totalRevenue = 0;
    let repeatCustomersCount = 0;

    invoices.forEach(inv => {
      const cid = inv.customerId ? (inv.customerId as any)._id?.toString() || inv.customerId.toString() : 'Cash';
      const cname = inv.customerSnapshot?.name || (inv.customerId as any)?.name || 'Cash Customer';
      if (!customers.has(cid)) {
        customers.set(cid, {
          id: cid,
          customer: cname,
          customerName: cname,
          name: cname,
          orders: 0,
          ordersCount: 0,
          invoiceCount: 0,
          totalOrders: 0,
          revenue: 0,
          totalSales: 0,
          totalRevenue: 0,
          profit: 0,
          outstanding: 0,
        });
      }
      const c = customers.get(cid);
      c.orders++;
      c.ordersCount++;
      c.invoiceCount++;
      c.totalOrders++;
      c.revenue += (inv.grandTotal || 0);
      c.totalSales += (inv.grandTotal || 0);
      c.totalRevenue += (inv.grandTotal || 0);
      c.outstanding += (inv.balance || 0);

      const invCost = calcInvoiceCost(inv, costMap);
      const invProfit = invCost > 0 ? Math.max(0, (inv.totalTaxableAmount || inv.grandTotal) - invCost) : (inv.totalTaxableAmount || inv.grandTotal);
      c.profit += invProfit;
      totalRevenue += (inv.grandTotal || 0);
    });

    Array.from(customers.values()).forEach(c => {
      if (c.orders > 1) repeatCustomersCount++;
    });

    const data = Array.from(customers.values()).sort((a, b) => b.revenue - a.revenue);

    res.status(200).json({
      success: true,
      data: {
        summary: {
          topCustomerRevenue: data.length > 0 ? data[0].revenue : 0,
          averageCustomerValue: customers.size > 0 ? totalRevenue / customers.size : 0,
          repeatPurchaseRate: customers.size > 0 ? (repeatCustomersCount / customers.size) * 100 : 0,
          revenueContribution: data.length > 0 && totalRevenue > 0 ? (data[0].revenue / totalRevenue) * 100 : 0
        },
        data: data.slice(0, 50) // Top 50
      }
    });
  } catch (e: any) { res.status(500).json({ success: false, message: e.message }); }
};

export const getTopSellingProducts = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    const { start, end } = getDashboardDateRange(req);

    const match: any = { businessId, status: { $nin: ['cancelled', 'draft'] } };
    if (req.query.period || (req.query.from && req.query.to)) {
      match.invoiceDate = { $gte: start, $lte: end };
    }

    const [invoices, costMap] = await Promise.all([
      Invoice.find(match).lean(),
      getProductCostMap(businessId)
    ]);

    const products = new Map<string, any>();

    invoices.forEach(inv => {
      inv.lineItems?.forEach(item => {
        const pid = item.productId ? (item.productId as any)._id?.toString() || item.productId.toString() : '';
        const pname = (item.productName || 'Misc').toLowerCase().trim();
        const key = pid || pname;
        if (!products.has(key)) {
          products.set(key, { product: item.productName || 'Unnamed Product', quantitySold: 0, revenue: 0, margin: 0, profit: 0 });
        }
        const p = products.get(key);
        const qty = Number(item.quantity || 1);
        const rev = Number(item.totalAmount || (item.rate * qty) || 0);
        const taxable = Number(item.taxableAmount || rev);
        const unitCost = (pid && costMap.get(pid)) || (pname && costMap.get(pname)) || 0;
        const totalItemCost = unitCost * qty;
        const itemProfit = totalItemCost > 0 ? Math.max(0, taxable - totalItemCost) : taxable;

        p.quantitySold += qty;
        p.revenue += rev;
        p.profit += itemProfit;
      });
    });

    const data = Array.from(products.values())
      .map(p => {
        p.margin = p.revenue > 0 ? (p.profit / p.revenue) * 100 : 0;
        return p;
      })
      .sort((a, b) => b.revenue - a.revenue);

    res.status(200).json({
      success: true,
      data: {
        summary: {
          bestSeller: data.length > 0 ? data[0].product : '-',
          quantitySold: data.length > 0 ? data[0].quantitySold : 0,
          revenue: data.length > 0 ? data[0].revenue : 0,
          profit: data.length > 0 ? data[0].profit : 0
        },
        data: data.slice(0, 50) // Top 50
      }
    });
  } catch (e: any) { res.status(500).json({ success: false, message: e.message }); }
};

export const getSupplierPerformance = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    
    const bills = await PurchaseBill.find({ businessId, status: { $nin: ['cancelled', 'draft'] } }).lean();

    const suppliers = new Map<string, any>();
    let totalPurchaseValue = 0;

    bills.forEach(bill => {
      const sid = bill.supplierId?.toString() || 'Cash';
      const sname = bill.supplierSnapshot?.name || 'Cash Supplier';
      if (!suppliers.has(sid)) {
        suppliers.set(sid, { supplier: sname, purchaseValue: 0, deliveries: 0, delayedDeliveries: 0, returnPct: 0 });
      }
      const s = suppliers.get(sid);
      s.deliveries++;
      s.purchaseValue += bill.grandTotal;
      totalPurchaseValue += bill.grandTotal;
      
      const dueDate = bill.dueDate || bill.billDate;
      const paymentHistory = (bill as any).paymentHistory || [];
      const lastPayment = paymentHistory.length > 0 ? paymentHistory[paymentHistory.length - 1].date : null;
      // Rough simulation of "delayed" based on overdue balance
      if (bill.balance > 0 && new Date() > new Date(dueDate)) {
        s.delayedDeliveries++;
      }
    });

    const data = Array.from(suppliers.values()).sort((a, b) => b.purchaseValue - a.purchaseValue);

    res.status(200).json({
      success: true,
      data: {
        summary: {
          totalSuppliers: suppliers.size,
          purchaseValue: totalPurchaseValue,
          onTimeDeliveryPct: 90, // Simulated static for now
          returnRatePct: 2       // Simulated static for now
        },
        data
      }
    });
  } catch (e: any) { res.status(500).json({ success: false, message: e.message }); }
};

export const getPurchaseTrend = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    
    const bills = await PurchaseBill.find({ businessId, status: { $nin: ['cancelled', 'draft'] } }).lean();

    const trends = new Map<string, any>();
    
    bills.forEach(bill => {
      const d = new Date(bill.billDate);
      const month = `${d.getFullYear()}-${(d.getMonth() + 1).toString().padStart(2, '0')}`;
      if (!trends.has(month)) {
        trends.set(month, { month, purchaseValue: 0, suppliers: new Set() });
      }
      const t = trends.get(month);
      t.purchaseValue += bill.grandTotal;
      if (bill.supplierId) t.suppliers.add(bill.supplierId.toString());
    });

    const data = Array.from(trends.values()).map(t => ({
      month: t.month,
      purchaseValue: t.purchaseValue,
      supplierCount: t.suppliers.size,
      growthPct: 0
    })).sort((a, b) => a.month.localeCompare(b.month));

    let totalPurchases = 0;

    data.forEach((t, i) => {
      totalPurchases += t.purchaseValue;
      if (i > 0) {
        const prev = data[i - 1].purchaseValue;
        t.growthPct = prev > 0 ? ((t.purchaseValue - prev) / prev) * 100 : 100;
      }
    });

    res.status(200).json({
      success: true,
      data: {
        summary: {
          monthlyPurchases: data.length > 0 ? totalPurchases / data.length : 0,
          supplierSpend: totalPurchases,
          purchaseGrowthPct: data.length > 1 ? data[data.length - 1].growthPct : 0,
          averageOrderValue: bills.length > 0 ? totalPurchases / bills.length : 0
        },
        data: data.reverse()
      }
    });
  } catch (e: any) { res.status(500).json({ success: false, message: e.message }); }
};

// =================================================
// PHASE 5: COMPLIANCE & MANAGEMENT REPORTS
// =================================================

import Budget from '../models/Budget.model';
import AuditLog from '../models/AuditLog.model';

export const getGSTAudit = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    
    // Simulate GST Audit by comparing Invoices (Output) and Purchases (Input)
    const invoices = await Invoice.find({ businessId, status: { $nin: ['cancelled', 'draft'] } }).lean();
    const purchases = await PurchaseBill.find({ businessId, status: { $nin: ['cancelled', 'draft'] } }).lean();

    const periods = new Map<string, any>();

    invoices.forEach(inv => {
      const d = new Date(inv.invoiceDate);
      const m = `${d.getFullYear()}-${(d.getMonth() + 1).toString().padStart(2, '0')}`;
      if (!periods.has(m)) periods.set(m, { period: m, taxableValue: 0, outputGST: 0, inputGST: 0 });
      const p = periods.get(m);
      p.taxableValue += inv.totalTaxableAmount;
      p.outputGST += inv.totalGST;
    });

    purchases.forEach(bill => {
      const d = new Date(bill.billDate);
      const m = `${d.getFullYear()}-${(d.getMonth() + 1).toString().padStart(2, '0')}`;
      if (!periods.has(m)) periods.set(m, { period: m, taxableValue: 0, outputGST: 0, inputGST: 0 });
      const p = periods.get(m);
      p.inputGST += bill.totalGST;
    });

    let totalCollected = 0;
    let totalPaid = 0;

    const data = Array.from(periods.values()).map(p => {
      totalCollected += p.outputGST;
      totalPaid += p.inputGST;
      return {
        taxPeriod: p.period,
        taxableValue: p.taxableValue,
        outputGST: p.outputGST,
        inputGST: p.inputGST,
        difference: p.outputGST - p.inputGST
      };
    }).sort((a, b) => b.taxPeriod.localeCompare(a.taxPeriod));

    res.status(200).json({
      success: true,
      data: {
        summary: {
          gstCollected: totalCollected,
          gstPaid: totalPaid,
          inputTaxCredit: totalPaid,
          netLiability: totalCollected > totalPaid ? totalCollected - totalPaid : 0
        },
        data
      }
    });
  } catch (e: any) { res.status(500).json({ success: false, message: e.message }); }
};

export const getEInvoiceRegister = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    
    // Using the newly added 'irn' and 'irnDate' fields
    const invoices = await Invoice.find({ businessId, irn: { $exists: true, $ne: null } })
      .populate('customerId', 'name')
      .lean();

    let generated = 0;
    let cancelled = 0;

    const data = invoices.map((inv: any) => {
      if (inv.status === 'cancelled') cancelled++;
      else generated++;

      return {
        _id: inv._id,
        invoiceId: inv._id,
        customerId: inv.customerId?._id || inv.customerId || null,
        invoiceNumber: inv.invoiceNumber,
        irn: inv.irn || '-',
        date: inv.irnDate || inv.invoiceDate,
        customer: inv.customerSnapshot?.name || '-',
        amount: inv.grandTotal,
        status: inv.status === 'cancelled' ? 'Cancelled' : 'Generated'
      };
    }).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    res.status(200).json({
      success: true,
      data: {
        summary: {
          totalEInvoices: data.length,
          irnGenerated: generated,
          cancelled,
          pending: 0 // Mock, typically would query non-IRN B2B > 5cr
        },
        data
      }
    });
  } catch (e: any) { res.status(500).json({ success: false, message: e.message }); }
};

export const getEwayBillRegister = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    
    // Using 'ewbNumber' and 'ewbStatus'
    const invoices = await Invoice.find({ businessId, ewbNumber: { $exists: true, $ne: null } }).lean();

    let active = 0;
    let expired = 0;
    let cancelled = 0;

    const data = invoices.map((inv: any) => {
      const status = inv.ewbStatus || 'Active';
      if (status === 'Active') active++;
      else if (status === 'Expired') expired++;
      else if (status === 'Cancelled') cancelled++;

      return {
        _id: inv._id,
        invoiceId: inv._id,
        customerId: inv.customerId || null,
        ewbNumber: inv.ewbNumber,
        invoiceNumber: inv.invoiceNumber,
        vehicleNumber: '-', // Field not yet implemented
        consignor: 'Self', // From Business model ideally
        consignee: inv.customerSnapshot?.name || '-',
        status
      };
    });

    res.status(200).json({
      success: true,
      data: {
        summary: { totalEWBs: data.length, active, expired, cancelled },
        data
      }
    });
  } catch (e: any) { res.status(500).json({ success: false, message: e.message }); }
};

export const getBusinessDashboardAdvanced = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    const { start, end } = getDashboardDateRange(req);

    // Filter transactions by the selected date range
    const [invoices, purchases, expenses, accounts, products, costMap] = await Promise.all([
      Invoice.find({ businessId, status: { $nin: ['cancelled', 'draft'] }, invoiceDate: { $gte: start, $lte: end } }).lean(),
      PurchaseBill.find({ businessId, status: { $nin: ['cancelled', 'draft'] }, billDate: { $gte: start, $lte: end } }).lean(),
      Expense.find({ businessId, date: { $gte: start, $lte: end } }).lean(),
      Account.find({ businessId, type: { $in: ['Bank', 'Cash'] }, isActive: true }).lean(),
      Product.find({ businessId, type: 'product', isActive: true }).lean(),
      getProductCostMap(businessId)
    ]);

    const revenue = invoices.reduce((sum, i) => sum + (i.grandTotal || 0), 0);
    const purchasesTotal = purchases.reduce((sum, p) => sum + (p.grandTotal || 0), 0);
    const totalExpenses = expenses.reduce((sum, e) => sum + (e.totalWithTax || e.amount || 0), 0);
    const receivables = invoices.reduce((sum, i) => sum + (i.balance || 0), 0);
    const payables = purchases.reduce((sum, p) => sum + (p.balance || 0), 0);

    // Calculate real COGS and GST Liability
    let totalCogs = 0;
    let outputGst = 0;
    invoices.forEach(inv => {
      totalCogs += calcInvoiceCost(inv, costMap);
      outputGst += (inv.totalGST || ((inv.totalCGST || 0) + (inv.totalSGST || 0) + (inv.totalIGST || 0)));
    });

    let inputGst = 0;
    purchases.forEach(p => {
      inputGst += (p.totalGST || ((p.totalCGST || 0) + (p.totalSGST || 0) + (p.totalIGST || 0)));
    });
    expenses.forEach(e => {
      inputGst += (e.cgst || 0) + (e.sgst || 0) + (e.igst || 0);
    });

    const gstLiability = Math.max(0, outputGst - inputGst);

    // Profit: Gross Profit (Revenue - COGS) - Expenses
    let profit = 0;
    if (totalCogs > 0) {
      profit = revenue - totalCogs - totalExpenses;
    } else {
      profit = revenue - purchasesTotal - totalExpenses;
    }

    const inventoryValue = products.reduce((sum: number, p: any) => sum + ((p.currentStock || 0) * (p.purchasePrice || 0)), 0);
    const cashBalance = accounts.reduce((sum: number, a: any) => sum + (a.openingBalance || 0), 0);

    res.status(200).json({
      success: true,
      data: {
        kpis: {
          revenue,
          purchases: purchasesTotal,
          expenses: totalExpenses,
          profit,
          receivables,
          payables,
          gstLiability,
          inventoryValue,
          cashBalance
        }
      }
    });
  } catch (e: any) { res.status(500).json({ success: false, message: e.message }); }
};

export const getProfitabilityAnalysis = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    const { start, end } = getDashboardDateRange(req);

    const match: any = { businessId, status: { $nin: ['cancelled', 'draft'] } };
    if (req.query.period || (req.query.from && req.query.to)) {
      match.invoiceDate = { $gte: start, $lte: end };
    }

    const [invoices, costMap] = await Promise.all([
      Invoice.find(match).lean(),
      getProductCostMap(businessId)
    ]);

    let totalRevenue = 0;
    let totalCost = 0;

    invoices.forEach(inv => {
      totalRevenue += (inv.grandTotal || 0);
      const invCost = calcInvoiceCost(inv, costMap);
      totalCost += invCost;
    });

    const profit = totalRevenue - totalCost;

    res.status(200).json({
      success: true,
      data: {
        summary: {
          revenue: totalRevenue,
          cost: totalCost,
          profit,
          marginPct: totalRevenue > 0 ? (profit / totalRevenue) * 100 : 0
        },
        data: [] // Would typically break down by Product, Category etc.
      }
    });
  } catch (e: any) { res.status(500).json({ success: false, message: e.message }); }
};

export const getBudgetVsActual = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    
    // Uses the new Budget model
    const budgets = await Budget.find({ businessId }).populate('accountId', 'name').lean();

    let totalBudget = 0;
    let totalActual = 0;
    let positiveVar = 0;
    let negativeVar = 0;

    const data = budgets.map((b: any) => {
      totalBudget += b.budgetAmount;
      totalActual += b.actualAmount;
      const variance = b.budgetAmount - b.actualAmount;
      if (variance > 0) positiveVar++;
      else if (variance < 0) negativeVar++;

      return {
        account: b.accountId?.name || 'Unknown',
        budgetAmount: b.budgetAmount,
        actualAmount: b.actualAmount,
        variance,
        variancePct: b.budgetAmount > 0 ? (variance / b.budgetAmount) * 100 : 0
      };
    });

    res.status(200).json({
      success: true,
      data: {
        summary: {
          budgetAchievementPct: totalBudget > 0 ? (totalActual / totalBudget) * 100 : 0,
          positiveVariance: positiveVar,
          negativeVariance: negativeVar
        },
        data
      }
    });
  } catch (e: any) { res.status(500).json({ success: false, message: e.message }); }
};

export const getAuditTrail = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    
    // Uses the new AuditLog model
    const logs = await AuditLog.find({ businessId })
      .populate('userId', 'name email')
      .sort({ createdAt: -1 })
      .lean();

    let loginEvents = 0;
    let dataMods = 0;

    const data = logs.map((log: any) => {
      if (log.action === 'Login') loginEvents++;
      else dataMods++;

      return {
        dateTime: log.createdAt,
        user: log.userId?.name || log.userId?.email || 'System',
        module: log.module,
        action: log.action,
        oldValue: log.oldValue || '-',
        newValue: log.newValue || '-',
        ipAddress: log.ipAddress || '-'
      };
    });

    res.status(200).json({
      success: true,
      data: {
        summary: {
          totalActivities: data.length,
          loginEvents,
          dataModifications: dataMods,
          criticalChanges: 0
        },
        data
      }
    });
  } catch (e: any) { res.status(500).json({ success: false, message: e.message }); }
};

// =================================================
// DISCOUNT IMPACT ANALYSIS
// GET /reports/advanced/discount-impact
// =================================================

export const getDiscountImpact = async (req: AuthRequest, res: Response) => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    const { fromDate, toDate } = req.query as Record<string, string>;

    // Build date filter
    const dateFilter: any = {};
    if (fromDate) dateFilter.$gte = new Date(fromDate);
    if (toDate) {
      const to = new Date(toDate);
      to.setHours(23, 59, 59, 999);
      dateFilter.$lte = to;
    }

    const match: any = {
      businessId,
      status: { $nin: ['cancelled', 'draft'] },
    };
    if (Object.keys(dateFilter).length) match.invoiceDate = dateFilter;

    const invoices = await Invoice.find(match).lean();

    // Summary level
    let grossSales = 0;       // subtotal (before discount)
    let totalDiscount = 0;    // totalDiscount field
    let netSales = 0;         // grandTotal
    let totalGST = 0;

    // Customer breakdown
    const byCustomer = new Map<string, any>();
    // Product breakdown
    const byProduct = new Map<string, any>();
    // Category breakdown
    const byCategory = new Map<string, any>();
    // Salesperson breakdown
    const bySalesperson = new Map<string, any>();

    invoices.forEach((inv: any) => {
      grossSales += inv.subtotal || 0;
      totalDiscount += inv.totalDiscount || inv.discountAmount || 0;
      netSales += inv.grandTotal || 0;
      totalGST += inv.totalGST || 0;

      // Customer
      const cid = inv.customerId?.toString() || 'cash';
      const cname = inv.customerSnapshot?.name || 'Cash Customer';
      if (!byCustomer.has(cid)) {
        byCustomer.set(cid, { customerName: cname, grossSales: 0, discount: 0, netSales: 0, invoiceCount: 0 });
      }
      const c = byCustomer.get(cid);
      c.grossSales += inv.subtotal || 0;
      c.discount += inv.totalDiscount || inv.discountAmount || 0;
      c.netSales += inv.grandTotal || 0;
      c.invoiceCount++;

      // Salesperson
      const sp = inv.soldBy || 'Direct Sales';
      if (!bySalesperson.has(sp)) {
        bySalesperson.set(sp, { salesperson: sp, grossSales: 0, discount: 0, netSales: 0, invoiceCount: 0 });
      }
      const s = bySalesperson.get(sp);
      s.grossSales += inv.subtotal || 0;
      s.discount += inv.totalDiscount || inv.discountAmount || 0;
      s.netSales += inv.grandTotal || 0;
      s.invoiceCount++;

      // Product & Category level
      (inv.lineItems || []).forEach((item: any) => {
        const pid = item.productId?.toString() || item.productName;
        const itemDiscount = item.discountAmount || 0;
        const itemGross = (item.quantity || 0) * (item.rate || 0);
        const itemNet = item.taxableAmount || 0;
        const cat = item.tag || item.category || 'Uncategorised';

        if (!byProduct.has(pid)) {
          byProduct.set(pid, { productName: item.productName, grossSales: 0, discount: 0, netSales: 0, qtySold: 0 });
        }
        const p = byProduct.get(pid);
        p.grossSales += itemGross;
        p.discount += itemDiscount;
        p.netSales += itemNet;
        p.qtySold += item.quantity || 0;

        if (!byCategory.has(cat)) {
          byCategory.set(cat, { category: cat, grossSales: 0, discount: 0, netSales: 0 });
        }
        const cat2 = byCategory.get(cat);
        cat2.grossSales += itemGross;
        cat2.discount += itemDiscount;
        cat2.netSales += itemNet;
      });
    });

    const discountPct = grossSales > 0 ? (totalDiscount / grossSales) * 100 : 0;

    // Sort and add discountPct to each breakdown
    const addPct = (arr: any[]) => arr.map(r => ({
      ...r,
      discountPct: r.grossSales > 0 ? (r.discount / r.grossSales) * 100 : 0,
    }));

    res.status(200).json({
      success: true,
      data: {
        summary: {
          grossSales,
          totalDiscount,
          netSales,
          discountPct,
          totalGST,
          invoiceCount: invoices.length,
        },
        byCustomer: addPct(Array.from(byCustomer.values()).sort((a, b) => b.discount - a.discount)),
        byProduct: addPct(Array.from(byProduct.values()).sort((a, b) => b.discount - a.discount)),
        byCategory: addPct(Array.from(byCategory.values()).sort((a, b) => b.discount - a.discount)),
        bySalesperson: addPct(Array.from(bySalesperson.values()).sort((a, b) => b.discount - a.discount)),
      },
    });
  } catch (e: any) { res.status(500).json({ success: false, message: e.message }); }
};

