import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth.middleware';
import Business from '../models/Business.model';
import { encryptSecret } from '../utils/secretCrypto';

export function sanitizeBusinessForClient(businessDoc: any) {
  if (!businessDoc) return null;
  const plain = typeof businessDoc.toObject === 'function' ? businessDoc.toObject() : { ...businessDoc };
  if (plain.emailSettings) {
    const hasPassword = Boolean(plain.emailSettings.encryptedPassword);
    const { encryptedPassword: _omitted, ...safeEmail } = plain.emailSettings;
    plain.emailSettings = { ...safeEmail, hasPassword };
  }
  return plain;
}

// GET /api/v1/business
export const getBusinessProfile = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const business = await Business.findById(req.user!.businessId);
    if (!business) { res.status(404).json({ message: 'Business not found' }); return; }
    res.json({ business: sanitizeBusinessForClient(business) });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// PUT /api/v1/business
export const updateBusinessProfile = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const body = req.body;
    const updateData: any = {};

    // Basic info
    if (body.name || body.businessName) updateData.businessName = body.name || body.businessName;
    if (body.ownerName) updateData.ownerName = body.ownerName;
    if (body.phone || body.mobile) updateData.mobile = body.phone || body.mobile;
    if (body.email !== undefined) updateData.email = body.email;
    if (body.gstin !== undefined) updateData.gstin = body.gstin;
    if (body.pan !== undefined) updateData.pan = body.pan;
    if (body.address !== undefined) updateData.address = body.address;
    if (body.logo !== undefined) updateData.logo = body.logo;
    if (body.financialYearStart !== undefined) updateData.financialYearStart = body.financialYearStart;
    if (body.termsAndConditions !== undefined) updateData.termsAndConditions = body.termsAndConditions;
    if (body.invoiceTemplate !== undefined) updateData.invoiceTemplate = body.invoiceTemplate;
    if (body.printColorTheme !== undefined) updateData.printColorTheme = body.printColorTheme;
    if (body.stampStyle !== undefined) updateData.stampStyle = body.stampStyle;
    if (body.stampColor !== undefined) updateData.stampColor = body.stampColor;
    if (body.whatsappMessages !== undefined) updateData.whatsappMessages = body.whatsappMessages;
    if (body.emailMessages !== undefined) updateData.emailMessages = body.emailMessages;
    if (body.emailSettings !== undefined) {
      const existing = await Business.findById(req.user!.businessId).select('emailSettings').lean();
      const incoming = body.emailSettings || {};
      let nextEncryptedPassword = existing?.emailSettings?.encryptedPassword || '';
      if (incoming.clearPassword) {
        nextEncryptedPassword = '';
      } else if (typeof incoming.password === 'string' && incoming.password.trim()) {
        nextEncryptedPassword = encryptSecret(incoming.password.trim());
      }
      updateData.emailSettings = {
        enabled: Boolean(incoming.enabled),
        provider: incoming.provider || 'gmail',
        host: String(incoming.host || 'smtp.gmail.com').trim(),
        port: Number(incoming.port) || 465,
        secure: incoming.secure !== undefined ? Boolean(incoming.secure) : Number(incoming.port || 465) === 465,
        user: String(incoming.user || '').trim(),
        encryptedPassword: nextEncryptedPassword,
        fromName: String(incoming.fromName || '').trim(),
        replyTo: String(incoming.replyTo || '').trim(),
      };
    }
    if (body.isCompositionScheme !== undefined) updateData.isCompositionScheme = body.isCompositionScheme;
    if (body.businessType !== undefined) updateData.businessType = body.businessType;
    if (body.enableManufacturing !== undefined) updateData.enableManufacturing = body.enableManufacturing;
    if (body.enableActualQty !== undefined) updateData.enableActualQty = body.enableActualQty;
    if (body.allowNegativeStock !== undefined) {
      if (req.user?.role !== 'admin') {
        res.status(403).json({ message: 'Only admin users can change the Allow Negative Stock setting' });
        return;
      }
      updateData.allowNegativeStock = Boolean(body.allowNegativeStock);
    }
    if (body.inventorySequencing !== undefined) updateData.inventorySequencing = body.inventorySequencing;
    if (body.defaultInvoiceTaxType !== undefined) updateData.defaultInvoiceTaxType = body.defaultInvoiceTaxType;
    if (body.defaultQuotationTaxType !== undefined) updateData.defaultQuotationTaxType = body.defaultQuotationTaxType;
    if (body.defaultPurchaseTaxType !== undefined) updateData.defaultPurchaseTaxType = body.defaultPurchaseTaxType;
    if (body.defaultPrintInvoiceDescription !== undefined) updateData.defaultPrintInvoiceDescription = !!body.defaultPrintInvoiceDescription;
    if (body.defaultPrintQuotationDescription !== undefined) updateData.defaultPrintQuotationDescription = !!body.defaultPrintQuotationDescription;
    if (body.defaultPlaceOfSupply !== undefined) updateData.defaultPlaceOfSupply = body.defaultPlaceOfSupply;

    // Invoice & document prefixes
    if (body.invoicePrefix !== undefined) updateData.invoicePrefix = body.invoicePrefix;
    if (body.nonGstInvoicePrefix !== undefined) updateData.nonGstInvoicePrefix = body.nonGstInvoicePrefix;
    if (body.quotationPrefix !== undefined) updateData.quotationPrefix = body.quotationPrefix;
    if (body.nonGstQuotationPrefix !== undefined) updateData.nonGstQuotationPrefix = body.nonGstQuotationPrefix;
    if (body.purchaseOrderPrefix !== undefined) updateData.purchaseOrderPrefix = body.purchaseOrderPrefix;
    if (body.salesReturnPrefix !== undefined) updateData.salesReturnPrefix = body.salesReturnPrefix;
    if (body.purchaseReturnPrefix !== undefined) updateData.purchaseReturnPrefix = body.purchaseReturnPrefix;

    // Bank details
    if (body.bankDetails !== undefined) updateData.bankDetails = body.bankDetails;

    // Master data — all arrays
    if (body.units !== undefined) updateData.units = body.units;
    if (body.expenseCategories !== undefined) updateData.expenseCategories = body.expenseCategories;
    if (body.holidays !== undefined) updateData.holidays = body.holidays;
    if (body.discountSchemes !== undefined) updateData.discountSchemes = body.discountSchemes;
    if (body.productGroups !== undefined) updateData.productGroups = body.productGroups;
    if (body.productBrands !== undefined) updateData.productBrands = body.productBrands;
    if (body.productCategories !== undefined) updateData.productCategories = body.productCategories;

    const business = await Business.findByIdAndUpdate(
      req.user!.businessId,
      { $set: updateData },
      { new: true, runValidators: true }
    );

    if (!business) { res.status(404).json({ message: 'Business not found' }); return; }
    res.json({
      message: 'Business profile updated successfully',
      business: sanitizeBusinessForClient(business),
    });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

// PUT /api/v1/business/sequences
export const updateSequences = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { sequences } = req.body; // Expecting an object or array of sequences
    
    // Construct $set update object for Map
    const updateData: any = {};
    for (const [key, config] of Object.entries(sequences)) {
      updateData[`documentSequences.${key}`] = config;
    }

    const business = await Business.findByIdAndUpdate(
      req.user!.businessId,
      { $set: updateData },
      { new: true, runValidators: true }
    );

    if (!business) { res.status(404).json({ message: 'Business not found' }); return; }
    res.json({ message: 'Sequences updated successfully', documentSequences: business.documentSequences });
  } catch (e: any) { res.status(500).json({ message: e.message }); }
};

