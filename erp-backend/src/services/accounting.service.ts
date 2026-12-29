import mongoose from 'mongoose';
import Account from '../models/Account.model';
import AccountLedger from '../models/AccountLedger.model';
import Bank from '../models/Bank.model';
import Customer from '../models/Customer.model';
import Supplier from '../models/Supplier.model';
import Business from '../models/Business.model';
import PaymentMode from '../models/PaymentMode.model';
import { escapeLedgerRegex, findDuplicatePartyPaymentLedgerIds } from '../utils/ledgerHelpers';

export class AccountingService {
  /**
   * Safely removes duplicate legacy "Payment against Invoice/Bill" ledger rows
   * whenever the corresponding document already has canonical "Payment Received/Made" rows.
   */
  static async deduplicatePartyLedgerPayments(
    businessId: string,
    partyKind: 'customer' | 'supplier',
    entityId: string
  ): Promise<number> {
    if (!entityId) return 0;
    const filter =
      partyKind === 'customer'
        ? { businessId, customerId: entityId, referenceType: 'Payment' }
        : { businessId, supplierId: entityId, referenceType: 'Payment' };

    const paymentLedgers = await AccountLedger.find(filter)
      .select('_id description referenceType referenceId voucherNo debit credit')
      .lean();
    if (paymentLedgers.length <= 1) return 0;

    let docSummaries: Array<{ _id: string; docNumber: string; settledAmount: number }> = [];
    if (partyKind === 'customer') {
      const InvoiceModel = mongoose.models.Invoice || mongoose.model('Invoice');
      const docs = await InvoiceModel.find({ businessId, customerId: entityId, status: { $ne: 'cancelled' } })
        .select('_id invoiceNumber amountReceived')
        .lean();
      docSummaries = docs.map((d: any) => ({
        _id: String(d._id),
        docNumber: String(d.invoiceNumber || ''),
        settledAmount: Number(d.amountReceived || 0),
      }));
    } else {
      const PurchaseBillModel = mongoose.models.PurchaseBill || mongoose.model('PurchaseBill');
      const docs = await PurchaseBillModel.find({ businessId, supplierId: entityId, status: { $ne: 'cancelled' } })
        .select('_id billNumber amountPaid')
        .lean();
      docSummaries = docs.map((d: any) => ({
        _id: String(d._id),
        docNumber: String(d.billNumber || ''),
        settledAmount: Number(d.amountPaid || 0),
      }));
    }

    const dupIds = findDuplicatePartyPaymentLedgerIds(
      partyKind,
      paymentLedgers.map((l: any) => ({ ...l, _id: String(l._id) })),
      docSummaries
    );
    if (dupIds.length === 0) return 0;

    await AccountLedger.deleteMany({ businessId, _id: { $in: dupIds } });
    return dupIds.length;
  }

  /**
   * Deduplicates all customer or supplier ledger payment duplicates across a business.
   */
  static async deduplicateBusinessLedgerPayments(
    businessId: string,
    partyKind: 'customer' | 'supplier'
  ): Promise<number> {
    const field = partyKind === 'customer' ? 'customerId' : 'supplierId';
    const distinctIds = await AccountLedger.distinct(field, {
      businessId,
      referenceType: 'Payment',
      [field]: { $exists: true, $ne: null },
    });
    let removed = 0;
    for (const id of distinctIds) {
      if (id) {
        removed += await this.deduplicatePartyLedgerPayments(businessId, partyKind, String(id));
      }
    }
    return removed;
  }

  /**
   * Recalculates and updates the real-time balance of a Customer based on their Ledger
   */
  static async updateCustomerBalance(customerId: string | mongoose.Types.ObjectId, businessId: string) {
    const customer = await Customer.findOne({ _id: customerId, businessId }).select('openingBalance balanceType currentBalance');
    if (!customer) return 0;

    await this.deduplicatePartyLedgerPayments(businessId, 'customer', customer._id.toString());

    const ledgers = await AccountLedger.find({ customerId, businessId })
      .sort({ date: 1, createdAt: 1 })
      .select('_id debit credit closingBalance')
      .lean();

    // Debit means Customer owes us money. Credit means we owe Customer money.
    let balance = customer.balanceType === 'Credit' ? -customer.openingBalance : customer.openingBalance;
    const bulkOps: any[] = [];

    for (const entry of ledgers as any[]) {
      balance += Number(entry.debit || 0);
      balance -= Number(entry.credit || 0);

      if (entry.closingBalance !== balance) {
        bulkOps.push({
          updateOne: {
            filter: { _id: entry._id },
            update: { $set: { closingBalance: balance } },
          },
        });
      }
    }

    if (bulkOps.length > 0) {
      await AccountLedger.bulkWrite(bulkOps, { ordered: false });
    }

    if (customer.currentBalance !== balance) {
      customer.currentBalance = balance;
      await customer.save();
    }
    return balance;
  }

  /**
   * Recalculates and updates the real-time balance of a Supplier based on their Ledger
   */
  static async updateSupplierBalance(supplierId: string | mongoose.Types.ObjectId, businessId: string) {
    const supplier = await Supplier.findOne({ _id: supplierId, businessId }).select('openingBalance balanceType currentBalance');
    if (!supplier) return 0;

    await this.deduplicatePartyLedgerPayments(businessId, 'supplier', supplier._id.toString());

    const ledgers = await AccountLedger.find({ supplierId, businessId })
      .sort({ date: 1, createdAt: 1 })
      .select('_id debit credit closingBalance')
      .lean();

    // Credit means we owe Supplier money. Debit means Supplier owes us money.
    let balance = supplier.balanceType === 'Debit' ? supplier.openingBalance : -supplier.openingBalance;
    const bulkOps: any[] = [];

    for (const entry of ledgers as any[]) {
      balance += Number(entry.debit || 0);
      balance -= Number(entry.credit || 0);

      if (entry.closingBalance !== balance) {
        bulkOps.push({
          updateOne: {
            filter: { _id: entry._id },
            update: { $set: { closingBalance: balance } },
          },
        });
      }
    }

    if (bulkOps.length > 0) {
      await AccountLedger.bulkWrite(bulkOps, { ordered: false });
    }

    if (supplier.currentBalance !== balance) {
      supplier.currentBalance = balance;
      await supplier.save();
    }
    return balance;
  }

  /**
   * Ensures any active Bank created in Master -> Banks has a matching Bank Account doc.
   */
  static async syncMasterBanksToAccounts(businessId: string): Promise<void> {
    const masterBanks = await Bank.find({ businessId, isActive: { $ne: false } }).lean();
    if (masterBanks.length === 0) return;

    const existingBankAccounts = await Account.find({ businessId, type: 'Bank' }).lean();
    for (const mb of masterBanks as any[]) {
      const acctNo = String(mb.accountNumber || '').trim();
      const bName = String(mb.bankName || '').trim();
      const aName = String(mb.accountName || '').trim();
      const alreadyExists = existingBankAccounts.some((a: any) => {
        if (acctNo && String(a.accountNumber || '').trim() === acctNo) return true;
        return bName && aName && String(a.bankName || '').trim().toLowerCase() === bName.toLowerCase()
          && String(a.name || '').trim().toLowerCase() === aName.toLowerCase();
      });
      if (!alreadyExists) {
        const opening = Number(mb.openingBalance || 0);
        const created = await Account.create({
          businessId,
          name: aName || bName || 'Bank Account',
          bankName: bName || aName || 'Bank',
          accountNumber: acctNo || undefined,
          type: 'Bank',
          openingBalance: Math.abs(opening),
          balanceType: opening >= 0 ? 'Dr' : 'Cr',
          currentBalance: opening,
          isActive: true,
        });
        existingBankAccounts.push(created.toObject());
      }
    }
  }

  /**
   * Finds a valid Bank Account for the business, automatically recovering from:
   *  - Master -> Banks IDs (auto-syncing to Account if needed)
   *  - Financial-year-cloned old Account IDs (matching by accountNumber or name)
   *  - Dangling/deleted PaymentMode linkedAccountId references (self-healing to default bank)
   */
  static async findOrRecoverBankAccount(
    businessId: string,
    candidateId: string | null | undefined,
    paymentMode: string,
    allowMissing: boolean = false
  ): Promise<any | null> {
    if (candidateId && mongoose.Types.ObjectId.isValid(String(candidateId))) {
      const direct = await Account.findOne({ _id: candidateId, businessId });
      if (direct) return direct;

      // Candidate might be a Bank doc ID from Master -> Banks
      const masterBank: any = await Bank.findOne({ _id: candidateId, businessId }).lean();
      if (masterBank) {
        await this.syncMasterBanksToAccounts(businessId);
        const acctNo = String(masterBank.accountNumber || '').trim();
        const byMaster = await Account.findOne({
          businessId,
          type: 'Bank',
          ...(acctNo
            ? { accountNumber: acctNo }
            : { name: masterBank.accountName || masterBank.bankName }),
        });
        if (byMaster) return byMaster;
      }

      // Candidate might belong to a previous FY businessId before switching FY
      const foreignAcct: any = await Account.findById(candidateId).lean();
      if (foreignAcct && foreignAcct.type === 'Bank') {
        const matchConditions: any[] = [];
        if (foreignAcct.accountNumber) matchConditions.push({ accountNumber: foreignAcct.accountNumber });
        if (foreignAcct.name) matchConditions.push({ name: foreignAcct.name });
        if (matchConditions.length > 0) {
          const matchedLocal = await Account.findOne({
            businessId,
            type: 'Bank',
            isActive: true,
            $or: matchConditions,
          });
          if (matchedLocal) {
            await PaymentMode.updateMany(
              { businessId, linkedAccountId: candidateId },
              { $set: { linkedAccountId: matchedLocal._id } }
            ).catch(() => {});
            return matchedLocal;
          }
        }
      }
    }

    // Ensure Master -> Banks entries are synced before checking defaults
    await this.syncMasterBanksToAccounts(businessId);

    const modeLower = (paymentMode || '').toLowerCase().trim();
    let flagFilter: any = { businessId, type: 'Bank', isActive: true };
    if (modeLower === 'upi') flagFilter.isDefaultUpi = true;
    else if (['neft', 'rtgs', 'bank transfer', 'bank'].includes(modeLower)) flagFilter.isDefaultNeft = true;
    else if (['cheque', 'check'].includes(modeLower)) flagFilter.isDefaultCheque = true;
    else flagFilter = { businessId, type: 'Bank', isActive: true, $or: [{ isDefaultUpi: true }, { isDefaultNeft: true }] };

    const defaultAcct =
      (await Account.findOne(flagFilter)) ||
      (await Account.findOne({ businessId, type: 'Bank', isActive: true }).sort({ createdAt: 1 }));

    if (defaultAcct) {
      if (candidateId && mongoose.Types.ObjectId.isValid(String(candidateId))) {
        // Clear dangling dead reference on PaymentMode so future saves pick cleanly
        await PaymentMode.updateMany(
          { businessId, linkedAccountId: candidateId },
          { $set: { linkedAccountId: null } }
        ).catch(() => {});
      }
      return defaultAcct;
    }

    if (allowMissing) return null;

    throw new Error(
      `No active bank account found for payment mode "${paymentMode}". ` +
      `Please add a bank account under Accounts → Bank or link one in Settings → Payment Modes.`
    );
  }

  /**
   * Resolves which Account should be hit for a given payment mode.
   *
   * Resolution priority:
   *   1. Explicit bankId if valid and exists (or recoverable)
   *   2. PaymentMode master doc linkedAccountId (validated against live Accounts)
   *   3. Account default flags (isDefaultUpi / isDefaultNeft / isDefaultCheque) or synced Master Bank
   */
  static async resolvePaymentAccount(
    businessId: string,
    paymentMode: string,
    explicitBankId?: string,
    allowMissingBank: boolean = false
  ): Promise<{ ledgerType: 'CASH' | 'BANK'; accountId: string | null }> {
    const modeLower = (paymentMode || 'cash').toLowerCase().trim();
    const cleanExplicitBankId = explicitBankId && mongoose.Types.ObjectId.isValid(String(explicitBankId))
      ? String(explicitBankId)
      : undefined;

    // 1. Check PaymentMode master
    const modeDoc = await PaymentMode.findOne({
      businessId,
      name: { $regex: new RegExp(`^${escapeLedgerRegex(modeLower)}$`, 'i') },
      isActive: true,
    });

    if (modeDoc) {
      if (modeDoc.ledgerType === 'CASH' && !cleanExplicitBankId) {
        return { ledgerType: 'CASH', accountId: modeDoc.linkedAccountId?.toString() || null };
      }
      const candidateId = cleanExplicitBankId || modeDoc.linkedAccountId?.toString() || null;
      const bankAccount = await this.findOrRecoverBankAccount(businessId, candidateId, paymentMode, allowMissingBank);
      return { ledgerType: 'BANK', accountId: bankAccount ? bankAccount._id.toString() : null };
    }

    // 2. Legacy fallback — Cash vs explicitBankId vs defaults
    if (modeLower === 'cash' && !cleanExplicitBankId) {
      return { ledgerType: 'CASH', accountId: null };
    }

    const bankAccount = await this.findOrRecoverBankAccount(businessId, cleanExplicitBankId, paymentMode, allowMissingBank);
    return { ledgerType: 'BANK', accountId: bankAccount ? bankAccount._id.toString() : null };
  }

  /**
   * Helper to update Cash or specific Bank balance based on payment received or made.
   */
  static async updateCashOrBankBalance(
    businessId: string,
    amount: number,
    paymentMode: string,
    bankId?: string,
    isReceiving: boolean = true,
    description: string = 'Payment',
    referenceType: string = 'Payment',
    referenceId?: string,
    txnDate?: Date,
    allowMissingBankOnReversal: boolean = false
  ) {
    if (!amount) return;
    const change = isReceiving ? amount : -amount;
    const ledgerDate = txnDate || new Date();

    const resolved = await this.resolvePaymentAccount(businessId, paymentMode, bankId, allowMissingBankOnReversal);

    if (resolved.ledgerType === 'CASH') {
      await Business.findByIdAndUpdate(businessId, { $inc: { cashInHand: change } });

      const cashAcct = await Account.findOne({ businessId, type: 'Cash', isActive: true });
      if (cashAcct) {
        cashAcct.currentBalance = (cashAcct.currentBalance || 0) + change;
        await cashAcct.save();
        await AccountLedger.create({
          businessId,
          accountId: cashAcct._id,
          date: ledgerDate,
          description,
          debit: isReceiving ? amount : 0,
          credit: !isReceiving ? amount : 0,
          referenceType,
          referenceId,
          closingBalance: cashAcct.currentBalance,
          voucherType: referenceType === 'Payment' ? 'Payment' : referenceType === 'Expense' ? 'Expense' : 'Receipt',
          voucherNo: referenceId || undefined,
        });
      }
    } else {
      if (!resolved.accountId) {
        if (allowMissingBankOnReversal) return;
        throw new Error(
          `No active bank account found for payment mode "${paymentMode}". ` +
          `Please add a bank account under Accounts → Bank or link one in Settings → Payment Modes.`
        );
      }
      const account = await this.findOrRecoverBankAccount(businessId, resolved.accountId, paymentMode, allowMissingBankOnReversal);
      if (!account) {
        if (allowMissingBankOnReversal) return;
        throw new Error(
          `No active bank account found for payment mode "${paymentMode}". ` +
          `Please add a bank account under Accounts → Bank or link one in Settings → Payment Modes.`
        );
      }

      if (account.balanceType === 'Dr') {
        account.currentBalance += change;
      } else {
        account.currentBalance -= change;
      }
      await account.save();

      await AccountLedger.create({
        businessId,
        accountId: account._id,
        date: ledgerDate,
        description,
        debit: isReceiving ? amount : 0,
        credit: !isReceiving ? amount : 0,
        referenceType,
        referenceId,
        closingBalance: account.currentBalance,
        voucherType: referenceType === 'Payment' ? 'Payment' : referenceType === 'Expense' ? 'Expense' : 'Receipt',
        voucherNo: referenceId || undefined,
      });
    }
  }

  /**
   * Records a Sales Invoice into the Customer's Ledger
   */
  static async recordSalesInvoice(invoice: any) {
    if (!invoice.customerId) return;
    const invoiceDate = invoice.invoiceDate ? new Date(invoice.invoiceDate) : new Date();

    // 1. Debit Customer for Invoice Amount
    await AccountLedger.create({
      businessId: invoice.businessId,
      customerId: invoice.customerId,
      date: invoiceDate,
      description: `Sales Invoice #${invoice.invoiceNumber}`,
      debit: invoice.grandTotal,
      credit: 0,
      referenceType: 'Invoice',
      referenceId: invoice._id.toString(),
      voucherType: 'Sale',
      voucherNo: invoice.invoiceNumber,
      partyName: invoice.customerSnapshot?.name || ''
    });

    // 2. If payment was received instantly, Credit Customer
    if (invoice.paymentHistory && invoice.paymentHistory.length > 0) {
      for (const payment of invoice.paymentHistory) {
        const payDate = payment.date ? new Date(payment.date) : invoiceDate;
        await AccountLedger.create({
          businessId: invoice.businessId,
          customerId: invoice.customerId,
          date: payDate,
          description: `Payment Received (Inv #${invoice.invoiceNumber}) - ${payment.mode} ${payment.txnId ? '(Txn: ' + payment.txnId + ')' : ''}`,
          debit: 0,
          credit: payment.amount,
          referenceType: 'Payment',
          referenceId: invoice._id.toString(),
          voucherType: 'Receipt',
          voucherNo: invoice.invoiceNumber,
          partyName: invoice.customerSnapshot?.name || ''
        });
        await this.updateCashOrBankBalance(
          invoice.businessId.toString(), payment.amount, payment.mode, payment.bankId, true,
          `Payment Received (Inv #${invoice.invoiceNumber})`, 'Payment', invoice._id.toString(),
          payDate
        );
      }
    } else if (invoice.amountReceived > 0) {
      await AccountLedger.create({
        businessId: invoice.businessId,
        customerId: invoice.customerId,
        date: invoiceDate,
        description: `Payment Received (Inv #${invoice.invoiceNumber}) - ${invoice.paymentMode}`,
        debit: 0,
        credit: invoice.amountReceived,
        referenceType: 'Payment',
        referenceId: invoice._id.toString(),
        voucherType: 'Receipt',
        voucherNo: invoice.invoiceNumber,
        partyName: invoice.customerSnapshot?.name || ''
      });
      await this.updateCashOrBankBalance(
        invoice.businessId.toString(), invoice.amountReceived, invoice.paymentMode || 'Cash', invoice.paymentBankId || invoice.bankId, true,
        `Payment Received (Inv #${invoice.invoiceNumber})`, 'Payment', invoice._id.toString(),
        invoiceDate
      );
    }

    await this.updateCustomerBalance(invoice.customerId, invoice.businessId.toString());
  }

  /**
   * Reverses a Sales Invoice from the Customer's Ledger
   */
  static async reverseInvoice(invoice: any) {
    if (!invoice.customerId) return;
    const invNoPattern = invoice.invoiceNumber
      ? new RegExp(`^Payment against Invoice #${escapeLedgerRegex(invoice.invoiceNumber)}(\\s|$)`, 'i')
      : null;

    await AccountLedger.deleteMany({
      businessId: invoice.businessId,
      customerId: invoice.customerId,
      referenceType: { $in: ['Invoice', 'Payment'] },
      $or: [
        { referenceId: invoice._id.toString() },
        ...(invNoPattern ? [{ referenceType: 'Payment', description: { $regex: invNoPattern } }] : []),
      ],
    });
    
    // Reverse Cash/Bank
    const invoiceDate = invoice.invoiceDate ? new Date(invoice.invoiceDate) : new Date();
    if (invoice.paymentHistory && invoice.paymentHistory.length > 0) {
      for (const payment of invoice.paymentHistory) {
        await this.updateCashOrBankBalance(
          invoice.businessId.toString(), payment.amount, payment.mode, payment.bankId, false,
          `Reversal: Payment Received (Inv #${invoice.invoiceNumber})`, 'Payment', invoice._id.toString(),
          payment.date ? new Date(payment.date) : invoiceDate,
          true
        );
      }
    } else if (invoice.amountReceived > 0) {
      await this.updateCashOrBankBalance(
        invoice.businessId.toString(), invoice.amountReceived, invoice.paymentMode || 'Cash', invoice.paymentBankId || invoice.bankId, false,
        `Reversal: Payment Received (Inv #${invoice.invoiceNumber})`, 'Payment', invoice._id.toString(),
        invoiceDate,
        true
      );
    }
    
    await this.updateCustomerBalance(invoice.customerId, invoice.businessId.toString());
  }

  /**
   * Records a Purchase Bill into the Supplier's Ledger
   */
  static async recordPurchaseBill(bill: any) {
    if (!bill.supplierId) return;
    const billDate = bill.billDate ? new Date(bill.billDate) : new Date();

    // 1. Credit Supplier for Bill Amount (we owe them)
    await AccountLedger.create({
      businessId: bill.businessId,
      supplierId: bill.supplierId,
      date: billDate,
      description: `Purchase Bill #${bill.billNumber}`,
      debit: 0,
      credit: bill.grandTotal,
      referenceType: 'Purchase',
      referenceId: bill._id.toString(),
      voucherType: 'Purchase',
      voucherNo: bill.billNumber,
      partyName: bill.supplierSnapshot?.name || ''
    });

    // 2. If we paid instantly, Debit Supplier (reduces our liability)
    if (bill.amountPaid > 0) {
      const payDate = bill.paymentDate ? new Date(bill.paymentDate) : billDate;
      await AccountLedger.create({
        businessId: bill.businessId,
        supplierId: bill.supplierId,
        date: payDate,
        description: `Payment Made (Bill #${bill.billNumber}) - ${bill.paymentMode}`,
        debit: bill.amountPaid,
        credit: 0,
        referenceType: 'Payment',
        referenceId: bill._id.toString(),
        voucherType: 'Payment',
        voucherNo: bill.billNumber,
        partyName: bill.supplierSnapshot?.name || ''
      });
      await this.updateCashOrBankBalance(
        bill.businessId.toString(), bill.amountPaid, bill.paymentMode || 'Cash', bill.bankId || bill.paymentBankId, false,
        `Payment Made (Bill #${bill.billNumber})`, 'Payment', bill._id.toString(),
        payDate
      );
    }

    await this.updateSupplierBalance(bill.supplierId, bill.businessId.toString());
  }

  /**
   * Reverses a Purchase Bill from the Supplier's Ledger
   */
  static async reversePurchaseBill(bill: any) {
    if (!bill.supplierId) return;
    const billNoPattern = bill.billNumber
      ? new RegExp(`^Payment against Bill #${escapeLedgerRegex(bill.billNumber)}(\\s|$)`, 'i')
      : null;

    await AccountLedger.deleteMany({
      businessId: bill.businessId,
      supplierId: bill.supplierId,
      referenceType: { $in: ['Purchase', 'Payment'] },
      $or: [
        { referenceId: bill._id.toString() },
        ...(billNoPattern ? [{ referenceType: 'Payment', description: { $regex: billNoPattern } }] : []),
      ],
    });
    
    const billDate = bill.billDate ? new Date(bill.billDate) : new Date();
    // Reverse Cash/Bank (For purchase, we originally paid, so to reverse we add the cash back)
    if (bill.amountPaid > 0) {
      await this.updateCashOrBankBalance(
        bill.businessId.toString(), bill.amountPaid, bill.paymentMode || 'Cash', bill.bankId || bill.paymentBankId, true,
        `Reversal: Payment Made (Bill #${bill.billNumber})`, 'Payment', bill._id.toString(),
        bill.paymentDate ? new Date(bill.paymentDate) : billDate,
        true
      );
    }
    
    await this.updateSupplierBalance(bill.supplierId, bill.businessId.toString());
  }

  /**
   * Records a Purchase Return (Debit Note) into the Supplier's Ledger.
   * A purchase return REDUCES our liability to the supplier (Debit Supplier).
   */
  static async recordPurchaseReturn(returnDoc: any) {
    if (!returnDoc.supplierId) return;
    const returnDate = returnDoc.returnDate ? new Date(returnDoc.returnDate) : new Date();

    await AccountLedger.create({
      businessId: returnDoc.businessId,
      supplierId: returnDoc.supplierId,
      date: returnDate,
      description: `Purchase Return (Debit Note) #${returnDoc.returnNumber}`,
      debit: returnDoc.grandTotal,
      credit: 0,
      referenceType: 'PurchaseReturn',
      referenceId: returnDoc._id.toString(),
      voucherType: 'PurchaseReturn',
      voucherNo: returnDoc.returnNumber,
      partyName: returnDoc.supplierSnapshot?.name || ''
    });

    await this.updateSupplierBalance(returnDoc.supplierId, returnDoc.businessId.toString());
  }

  /**
   * Reverses a Purchase Return from the Supplier's Ledger
   */
  static async reversePurchaseReturn(returnDoc: any) {
    if (!returnDoc.supplierId) return;
    await AccountLedger.deleteMany({
      businessId: returnDoc.businessId,
      referenceId: returnDoc._id.toString(),
      referenceType: 'PurchaseReturn'
    });
    await this.updateSupplierBalance(returnDoc.supplierId, returnDoc.businessId.toString());
  }

  /**
   * Records a Sales Return (Credit Note) into the Customer's Ledger.
   * A sales return REDUCES what the customer owes us (Credit Customer).
   */
  static async recordSalesReturn(returnDoc: any) {
    if (!returnDoc.customerId) return;
    const returnDate = returnDoc.returnDate ? new Date(returnDoc.returnDate) : new Date();

    await AccountLedger.create({
      businessId: returnDoc.businessId,
      customerId: returnDoc.customerId,
      date: returnDate,
      description: `Sales Return (Credit Note) #${returnDoc.returnNumber}`,
      debit: 0,
      credit: returnDoc.grandTotal,
      referenceType: 'SalesReturn',
      referenceId: returnDoc._id.toString(),
      voucherType: 'SalesReturn',
      voucherNo: returnDoc.returnNumber,
      partyName: returnDoc.customerSnapshot?.name || ''
    });

    await this.updateCustomerBalance(returnDoc.customerId, returnDoc.businessId.toString());
  }

  /**
   * Reverses a Sales Return from the Customer's Ledger
   */
  static async reverseSalesReturn(returnDoc: any) {
    if (!returnDoc.customerId) return;
    await AccountLedger.deleteMany({
      businessId: returnDoc.businessId,
      referenceId: returnDoc._id.toString(),
      referenceType: 'SalesReturn'
    });
    await this.updateCustomerBalance(returnDoc.customerId, returnDoc.businessId.toString());
  }

  /**
   * Records an Expense into the General Ledger.
   * Creates a ledger entry and updates cash/bank balance.
   * FIXED: Uses bankAccountId (correct field) instead of bankId.
   */
  static async recordExpense(expense: any) {
    const expenseDate = expense.date ? new Date(expense.date) : new Date();

    // Create a general ledger entry for the expense
    await AccountLedger.create({
      businessId: expense.businessId,
      accountId: expense.accountId || undefined,
      date: expenseDate,
      description: `Expense: ${expense.category || 'General'} - ${expense.description || expense.notes || ''}`.trim(),
      debit: expense.amount,
      credit: 0,
      referenceType: 'Expense',
      referenceId: expense._id.toString(),
      voucherType: 'Expense',
      voucherNo: expense.voucherNo || expense._id.toString().slice(-6),
      partyName: expense.paidTo || expense.vendorName || ''
    });

    // Update cash or bank — use bankAccountId (the correct field on Expense model)
    if (expense.amount > 0) {
      await this.updateCashOrBankBalance(
        expense.businessId.toString(),
        expense.amount,
        expense.paymentMode || 'Cash',
        expense.bankAccountId?.toString(),  // FIXED: was expense.bankId (wrong field)
        false,
        `Expense: ${expense.category || 'General'}`,
        'Expense',
        expense._id.toString(),
        expenseDate
      );
    }
  }

  /**
   * Reverses an Expense from the General Ledger
   * FIXED: Uses bankAccountId (correct field) instead of bankId.
   */
  static async reverseExpense(expense: any) {
    await AccountLedger.deleteMany({
      businessId: expense.businessId,
      referenceId: expense._id.toString(),
      referenceType: 'Expense'
    });

    // Reverse cash or bank
    const expenseDate = expense.date ? new Date(expense.date) : new Date();
    if (expense.amount > 0) {
      await this.updateCashOrBankBalance(
        expense.businessId.toString(),
        expense.amount,
        expense.paymentMode || 'Cash',
        expense.bankAccountId?.toString(),  // FIXED: was expense.bankId
        true,
        `Reversal: Expense ${expense.category || ''}`,
        'Expense',
        expense._id.toString(),
        expenseDate,
        true
      );
    }
  }

  /**
   * Records a generic Payment Received from a Customer
   */
  static async recordCustomerPayment(
    businessId: string,
    customerId: string,
    amount: number,
    paymentMode: string,
    date: Date,
    referenceNo: string,
    notes: string,
    bankId?: string,
    ledgerReferenceId?: string
  ) {
    const customerDoc = await Customer.findOne({ _id: customerId, businessId });
    await AccountLedger.create({
      businessId,
      customerId,
      date: date,
      description: notes || `Payment Received - ${paymentMode} ${referenceNo ? '(Ref: ' + referenceNo + ')' : ''}`,
      debit: 0,
      credit: amount, // Credit customer because they paid us
      referenceType: 'Payment',
      referenceId: ledgerReferenceId || referenceNo,
      voucherType: 'Receipt',
      voucherNo: referenceNo || undefined,
      partyName: customerDoc?.name || ''
    });
    await this.updateCashOrBankBalance(businessId, amount, paymentMode || 'Cash', bankId, true,
      `Payment Received from ${customerDoc?.name || 'Customer'}`, 'Payment', ledgerReferenceId || referenceNo,
      date
    );
    return await this.updateCustomerBalance(customerId, businessId);
  }

  /**
   * Records a generic Payment Made to a Supplier
   */
  static async recordSupplierPayment(
    businessId: string,
    supplierId: string,
    amount: number,
    paymentMode: string,
    date: Date,
    referenceNo: string,
    notes: string,
    bankId?: string,
    ledgerReferenceId?: string
  ) {
    const supplierDoc = await Supplier.findOne({ _id: supplierId, businessId });
    await AccountLedger.create({
      businessId,
      supplierId,
      date: date,
      description: notes || `Payment Made - ${paymentMode} ${referenceNo ? '(Ref: ' + referenceNo + ')' : ''}`,
      debit: amount, // Debit supplier because we paid them
      credit: 0,
      referenceType: 'Payment',
      referenceId: ledgerReferenceId || referenceNo,
      voucherType: 'Payment',
      voucherNo: referenceNo || undefined,
      partyName: supplierDoc?.name || ''
    });
    await this.updateCashOrBankBalance(businessId, amount, paymentMode || 'Cash', bankId, false,
      `Payment Made to ${supplierDoc?.name || 'Supplier'}`, 'Payment', ledgerReferenceId || referenceNo,
      date
    );
    return await this.updateSupplierBalance(supplierId, businessId);
  }


  /**
   * Records a manual Adjustment (Debit or Credit) to a Customer or Supplier ledger
   */
  static async addManualAdjustment(businessId: string, entityId: string, entityType: 'Customer' | 'Supplier', type: 'Debit' | 'Credit', amount: number, date: Date, description: string) {
    if (amount <= 0) throw new Error('Amount must be greater than 0');

    await AccountLedger.create({
      businessId,
      [entityType === 'Customer' ? 'customerId' : 'supplierId']: entityId,
      date,
      description,
      debit: type === 'Debit' ? amount : 0,
      credit: type === 'Credit' ? amount : 0,
      referenceType: 'Adjustment',
      referenceId: '',
      voucherType: 'Adjustment'
    });

    if (entityType === 'Customer') {
      return await this.updateCustomerBalance(entityId, businessId);
    } else {
      return await this.updateSupplierBalance(entityId, businessId);
    }
  }

  /**
   * Edits an existing Payment or Adjustment ledger entry
   */
  static async updateLedgerEntry(businessId: string, ledgerId: string, updates: { date?: Date, description?: string, amount?: number }) {
    const entry = await AccountLedger.findOne({ _id: ledgerId, businessId });
    if (!entry) throw new Error('Ledger entry not found');

    if (!['Payment', 'Adjustment'].includes(entry.referenceType || '')) {
      throw new Error('Only manual Payments or Adjustments can be edited directly');
    }

    if (updates.date) entry.date = updates.date;
    if (updates.description) entry.description = updates.description;
    
    if (updates.amount !== undefined && updates.amount > 0) {
      const isDebit = entry.debit > 0;
      const oldAmount = isDebit ? entry.debit : entry.credit;
      const amountDiff = updates.amount - oldAmount;

      if (isDebit) entry.debit = updates.amount;
      else entry.credit = updates.amount;

      // Note: We don't adjust cash/bank automatically for edits to avoid complex cascading issues.
      // If bank adjustment is needed, it should be done via accounts.
    }

    await entry.save();

    if (entry.customerId) {
      return await this.updateCustomerBalance(entry.customerId, businessId);
    } else if (entry.supplierId) {
      return await this.updateSupplierBalance(entry.supplierId, businessId);
    }
    return 0;
  }

  /**
   * Deletes an existing Payment or Adjustment ledger entry
   */
  static async deleteLedgerEntry(businessId: string, ledgerId: string) {
    const entry = await AccountLedger.findOne({ _id: ledgerId, businessId });
    if (!entry) throw new Error('Ledger entry not found');

    if (!['Payment', 'Adjustment'].includes(entry.referenceType || '')) {
      throw new Error('Only manual Payments or Adjustments can be deleted directly');
    }

    await AccountLedger.deleteOne({ _id: ledgerId, businessId });

    if (entry.customerId) {
      return await this.updateCustomerBalance(entry.customerId, businessId);
    } else if (entry.supplierId) {
      return await this.updateSupplierBalance(entry.supplierId, businessId);
    }
    return 0;
  }

}
