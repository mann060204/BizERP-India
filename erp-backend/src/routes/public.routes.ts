import { Router, Request, Response } from 'express';
import Invoice from '../models/Invoice.model';
import Quotation from '../models/Quotation.model';
import Business from '../models/Business.model';
import PurchaseOrder from '../models/PurchaseOrder.model';
import PurchaseBill from '../models/PurchaseBill.model';
import Estimation from '../models/Estimation.model';
import { AuthRequest, protect } from '../middlewares/auth.middleware';
import { verifyToken } from '../utils/jwt';
import {
  ShareDocType,
  sanitizePublicBusiness,
  sanitizePublicDocument,
  verifyDocumentShareToken,
} from '../utils/shareToken';

const router = Router();

function extractStaffUser(req: Request): { userId: string; businessId: string; role: string } | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  try {
    const decoded = verifyToken(authHeader.split(' ')[1]);
    if (decoded && decoded.businessId) return decoded;
    return null;
  } catch {
    return null;
  }
}

async function resolvePublicDocumentResponse(
  req: Request,
  res: Response,
  docType: ShareDocType,
  doc: any,
  responseKey: string
): Promise<void> {
  const requestedCopy =
    typeof req.query?.copy === 'string' && req.query.copy.trim()
      ? req.query.copy.trim()
      : 'Original Copy';

  const tokenParam = req.query?.token;
  const isCustomerTokenValid = verifyDocumentShareToken(
    tokenParam,
    docType,
    String(doc._id),
    String(doc.businessId),
    requestedCopy
  );

  const staffUser = !isCustomerTokenValid ? extractStaffUser(req) : null;
  const isAuthorizedStaff =
    Boolean(staffUser) && String(staffUser!.businessId) === String(doc.businessId);

  if (!isCustomerTokenValid && !isAuthorizedStaff) {
    res.status(401).json({
      message: `Unauthorized: Valid customer ${docType} link token or staff authentication required`,
    });
    return;
  }

  let business = null;
  if (doc.businessId) {
    business = await Business.findById(doc.businessId).catch(() => null);
  }

  if (isCustomerTokenValid && !isAuthorizedStaff) {
    res.json({
      [responseKey]: sanitizePublicDocument(doc),
      business: sanitizePublicBusiness(business),
      accessMode: 'customer',
      copyType: requestedCopy,
    });
    return;
  }

  res.json({ [responseKey]: doc, business, accessMode: 'staff' });
}

router.get('/invoice/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || id === 'undefined') {
      res.status(400).json({ message: 'Invalid Invoice ID' });
      return;
    }

    const invoice = await Invoice.findById(id)
      .populate('customerId', 'name mobile email gstin billingAddress')
      .populate('lineItems.productId', 'name printName description')
      .populate('createdBy', 'name');

    if (!invoice) {
      res.status(404).json({ message: 'Invoice not found' });
      return;
    }

    await resolvePublicDocumentResponse(req, res, 'invoice', invoice, 'invoice');
  } catch (e: any) {
    console.error('PUBLIC INVOICE ERR:', e);
    if (e.name === 'CastError') {
      res.status(404).json({ message: 'Invoice not found' });
    } else {
      res.status(500).json({ message: e.message });
    }
  }
});

router.get('/quotation/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || id === 'undefined') {
      res.status(400).json({ message: 'Invalid Quotation ID' });
      return;
    }

    const quotation = await Quotation.findById(id)
      .populate('customerId', 'name mobile email gstin billingAddress')
      .populate('lineItems.productId', 'name printName description')
      .populate('createdBy', 'name');

    if (!quotation) {
      res.status(404).json({ message: 'Quotation not found' });
      return;
    }

    await resolvePublicDocumentResponse(req, res, 'quotation', quotation, 'quotation');
  } catch (e: any) {
    console.error('PUBLIC QUOTATION ERR:', e);
    if (e.name === 'CastError') {
      res.status(404).json({ message: 'Quotation not found' });
    } else {
      res.status(500).json({ message: e.message });
    }
  }
});

router.get('/purchase-orders/:id', protect, async (req: AuthRequest, res) => {
  try {
    const { id } = req.params;
    if (!id || id === 'undefined') {
      res.status(400).json({ message: 'Invalid Purchase Order ID' });
      return;
    }

    const order = await PurchaseOrder.findOne({ _id: id, businessId: req.user!.businessId }).populate('createdBy', 'name');

    if (!order) {
      res.status(404).json({ message: 'Purchase Order not found' });
      return;
    }

    let business = null;
    if (order.businessId) {
      business = await Business.findById(order.businessId).catch(() => null);
    }

    res.json({ order, business });
  } catch (e: any) {
    console.error('PUBLIC PURCHASE ORDER ERR:', e);
    if (e.name === 'CastError') {
      res.status(404).json({ message: 'Purchase Order not found' });
    } else {
      res.status(500).json({ message: e.message });
    }
  }
});

router.get('/purchases/:id', protect, async (req: AuthRequest, res) => {
  try {
    const { id } = req.params;
    if (!id || id === 'undefined') {
      res.status(400).json({ message: 'Invalid Purchase Bill ID' });
      return;
    }

    const purchase = await PurchaseBill.findOne({ _id: id, businessId: req.user!.businessId }).populate('createdBy', 'name');

    if (!purchase) {
      res.status(404).json({ message: 'Purchase Bill not found' });
      return;
    }

    let business = null;
    if (purchase.businessId) {
      business = await Business.findById(purchase.businessId).catch(() => null);
    }

    res.json({ purchase, business });
  } catch (e: any) {
    console.error('PUBLIC PURCHASE BILL ERR:', e);
    if (e.name === 'CastError') {
      res.status(404).json({ message: 'Purchase Bill not found' });
    } else {
      res.status(500).json({ message: e.message });
    }
  }
});

router.get('/estimation/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || id === 'undefined') {
      res.status(400).json({ message: 'Invalid Estimate ID' });
      return;
    }

    const estimation = await Estimation.findById(id)
      .populate('customerId', 'name mobile email gstin billingAddress')
      .populate('createdBy', 'name');

    if (!estimation) {
      res.status(404).json({ message: 'Estimate not found' });
      return;
    }

    await resolvePublicDocumentResponse(req, res, 'estimation', estimation, 'estimation');
  } catch (e: any) {
    console.error('PUBLIC ESTIMATION ERR:', e);
    if (e.name === 'CastError') {
      res.status(404).json({ message: 'Estimate not found' });
    } else {
      res.status(500).json({ message: e.message });
    }
  }
});

export default router;
