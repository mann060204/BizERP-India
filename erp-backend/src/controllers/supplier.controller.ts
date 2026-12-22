import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth.middleware';
import Supplier from '../models/Supplier.model';
import AccountLedger from '../models/AccountLedger.model';
import { AccountingService } from '../services/accounting.service';

// GET /api/v1/suppliers
export const getSuppliers = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { search, page = '1', limit = '50' } = req.query as any;
    const businessId = req.user!.businessId;
    const query: any = { businessId, isActive: true };
    if (search) {
      const escaped = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.$or = [
        { name: { $regex: escaped, $options: 'i' } },
        { mobile: { $regex: escaped, $options: 'i' } },
        { email: { $regex: escaped, $options: 'i' } },
        { gstin: { $regex: escaped, $options: 'i' } },
        { tradeName: { $regex: escaped, $options: 'i' } },
        { partyCode: { $regex: escaped, $options: 'i' } },
        { category: { $regex: escaped, $options: 'i' } },
        { udyamNo: { $regex: escaped, $options: 'i' } },
        { 'address.city': { $regex: escaped, $options: 'i' } },
        { 'address.state': { $regex: escaped, $options: 'i' } },
        { 'address.street': { $regex: escaped, $options: 'i' } },
        { 'address.pinCode': { $regex: escaped, $options: 'i' } },
      ];
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const [suppliers, total] = await Promise.all([
      Supplier.find(query).sort({ name: 1 }).skip(skip).limit(parseInt(limit)).lean(),
      Supplier.countDocuments(query),
    ]);
    res.json({ suppliers, total, page: parseInt(page), pages: Math.ceil(total / parseInt(limit)) });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// GET /api/v1/suppliers/:id
export const getSupplier = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const supplier = await Supplier.findOne({ _id: req.params['id'], businessId: req.user!.businessId }).lean();
    if (!supplier) { res.status(404).json({ message: 'Supplier not found' }); return; }
    res.json({ supplier });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// POST /api/v1/suppliers
export const createSupplier = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { name, mobile } = req.body;
    
    const orConditions: any[] = [];
    if (name) orConditions.push({ name: { $regex: new RegExp(`^${name.trim()}$`, 'i') } });
    if (mobile && mobile.trim() !== '') orConditions.push({ mobile: mobile.trim() });
    
    if (orConditions.length > 0) {
      const existing = await Supplier.findOne({
        businessId: req.user!.businessId,
        isActive: true,
        $or: orConditions
      });
      
      if (existing) {
        res.status(400).json({ message: 'A supplier with this Name or Mobile No. already exists.' });
        return;
      }
    }

    const supplier = await Supplier.create({ ...req.body, businessId: req.user!.businessId });
    await AccountingService.updateSupplierBalance(supplier._id, supplier.businessId.toString());
    res.status(201).json({ message: 'Supplier created', supplier });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// POST /api/v1/suppliers/bulk
export const bulkCreateSuppliers = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { suppliers } = req.body;
    if (!Array.isArray(suppliers) || suppliers.length === 0) {
      res.status(400).json({ message: 'suppliers array is required' });
      return;
    }
    const businessId = req.user!.businessId;
    const created: any[] = [];
    const errors: any[] = [];

    for (let i = 0; i < suppliers.length; i++) {
      const s = suppliers[i];
      try {
        if (!s.name || !s.name.trim()) {
          errors.push({ row: i + 1, message: 'Name is required' });
          continue;
        }
        const doc = await Supplier.create({
          businessId,
          name: s.name,
          mobile: s.mobile || '',
          mobileCode: s.mobileCode || '+91',
          email: s.email || '',
          gstin: s.gstin || '',
          pan: s.pan || s.panNo || '',
          tradeName: s.tradeName || '',
          gstType: s.gstType || '',
          phoneNo: s.phoneNo || '',
          contactPerson: s.contactPerson || '',
          contactPersonNumber: s.contactPersonNumber || '',
          contactPersonCode: s.contactPersonCode || '+91',
          note: s.note || '',
          priceCategory: s.priceCategory || 'Retail',
          creditLimit: Number(s.creditLimit) || 0,
          creditDays: s.creditDays !== undefined ? Number(s.creditDays) : 30,
          creditAllowed: s.creditAllowed !== false,
          openingBalance: Number(s.openingBalance) || 0,
          currentBalance: Number(s.openingBalance) || 0,
          balanceType: s.balanceType || 'Credit',
          partyCode: s.partyCode || '',
          category: s.category || 'Fabric & Upholstery',
          stateCode: s.stateCode || '',
          udyamNo: s.udyamNo || '',
          msmeRegistered: Boolean(s.msmeRegistered),
          msmeCategory: s.msmeCategory || 'Micro',
          tdsApplicable: Boolean(s.tdsApplicable),
          tdsSection: s.tdsSection || '194Q',
          address: {
            street: s.address?.street || s.street || '',
            city: s.address?.city || s.city || '',
            state: s.address?.state || s.state || '',
            pinCode: s.address?.pinCode || s.address?.pincode || s.pinCode || s.pincode || '',
            country: s.address?.country || s.country || 'India',
          },
          bankDetails: {
            accountHolderName: s.bankDetails?.accountHolderName || s.accountHolderName || '',
            bankName: s.bankDetails?.bankName || s.bankName || '',
            accountNumber: s.bankDetails?.accountNumber || s.accountNumber || '',
            ifsc: s.bankDetails?.ifsc || s.ifsc || '',
            branchName: s.bankDetails?.branchName || s.branchName || '',
            upiId: s.bankDetails?.upiId || s.upiId || '',
          },
          documentType: s.documentType || '',
          documentNo: s.documentNo || '',
          tags: s.tags || [],
          isActive: true,
        });
        await AccountingService.updateSupplierBalance(doc._id, businessId);
        created.push(doc);
      } catch (err: any) {
        errors.push({ row: i + 1, name: s.name, message: err.message });
      }
    }

    res.status(201).json({
      message: `${created.length} suppliers created${errors.length ? `, ${errors.length} failed` : ''}`,
      created: created.length,
      errors,
    });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// PUT /api/v1/suppliers/:id
export const updateSupplier = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { name, mobile } = req.body;
    
    const orConditions: any[] = [];
    if (name) orConditions.push({ name: { $regex: new RegExp(`^${name.trim()}$`, 'i') } });
    if (mobile && mobile.trim() !== '') orConditions.push({ mobile: mobile.trim() });
    
    if (orConditions.length > 0) {
      const existing = await Supplier.findOne({
        _id: { $ne: req.params['id'] },
        businessId: req.user!.businessId,
        isActive: true,
        $or: orConditions
      });
      
      if (existing) {
        res.status(400).json({ message: 'Another supplier with this Name or Mobile No. already exists.' });
        return;
      }
    }

    const supplier = await Supplier.findOneAndUpdate(
      { _id: req.params['id'], businessId: req.user!.businessId },
      req.body,
      { new: true, runValidators: true }
    );
    if (!supplier) { res.status(404).json({ message: 'Supplier not found' }); return; }
    await AccountingService.updateSupplierBalance(supplier._id, supplier.businessId.toString());
    res.json({ message: 'Supplier updated', supplier });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// DELETE /api/v1/suppliers/:id
export const deleteSupplier = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    await Supplier.findOneAndUpdate(
      { _id: req.params['id'], businessId: req.user!.businessId },
      { isActive: false }
    );
    res.json({ message: 'Supplier deleted' });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// GET /api/v1/suppliers/:id/ledger
export const getSupplierLedger = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const supplierId = req.params['id'] as string;
    
    const currentBalance = await AccountingService.updateSupplierBalance(supplierId, businessId);
    
    const ledger = await AccountLedger.find({ businessId, supplierId }).sort({ date: -1, createdAt: -1 }).lean();
    res.json({ ledger, currentBalance });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// POST /api/v1/suppliers/:id/payments
export const recordPayment = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const supplierId = req.params['id'] as string;
    const { amount, paymentMode, date, referenceNo, notes, bankId } = req.body;
    
    if (!amount || amount <= 0) { res.status(400).json({ message: 'Valid amount is required' }); return; }
    
    const newBalance = await AccountingService.recordSupplierPayment(
      businessId, 
      supplierId, 
      Number(amount), 
      paymentMode || 'Cash', 
      date ? new Date(date) : new Date(), 
      referenceNo || '', 
      notes || '',
      bankId === '' ? undefined : bankId
    );
    
    res.json({ message: 'Payment recorded successfully', newBalance });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};
// POST /api/v1/suppliers/:id/adjustments
export const addLedgerAdjustment = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const supplierId = req.params['id'] as string;
    const { amount, type, date, description } = req.body;

    if (!amount || amount <= 0 || !['Debit', 'Credit'].includes(type)) {
      res.status(400).json({ message: 'Valid amount and type (Debit/Credit) are required' });
      return;
    }

    const newBalance = await AccountingService.addManualAdjustment(
      businessId,
      supplierId,
      'Supplier',
      type,
      Number(amount),
      date ? new Date(date) : new Date(),
      description || 'Manual Adjustment'
    );

    res.json({ message: 'Adjustment added successfully', newBalance });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// PUT /api/v1/suppliers/:id/ledger/:ledgerId
export const updateSupplierLedgerEntry = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const { ledgerId } = req.params;
    const { amount, date, description } = req.body;

    const newBalance = await AccountingService.updateLedgerEntry(businessId, ledgerId as string, {
      amount: amount ? Number(amount) : undefined,
      date: date ? new Date(date) : undefined,
      description
    });

    res.json({ message: 'Ledger entry updated successfully', newBalance });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// DELETE /api/v1/suppliers/:id/ledger/:ledgerId
export const deleteSupplierLedgerEntry = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const { ledgerId } = req.params;

    const newBalance = await AccountingService.deleteLedgerEntry(businessId, ledgerId as string);

    res.json({ message: 'Ledger entry deleted successfully', newBalance });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};
