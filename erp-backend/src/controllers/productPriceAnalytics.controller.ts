import { Response } from 'express';
import mongoose from 'mongoose';
import { AuthRequest } from '../middlewares/auth.middleware';
import Product from '../models/Product.model';
import Batch from '../models/Batch.model';
import Invoice from '../models/Invoice.model';
import PurchaseBill from '../models/PurchaseBill.model';
import {
  buildProductPriceAnalytics,
  ProductEnrichmentMaps,
} from '../utils/productPriceAnalytics';

// GET /api/v1/reports/management/product-price-analytics
export const getProductPriceAnalytics = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const businessId = new mongoose.Types.ObjectId(req.user!.businessId);
    const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);

    const [products, batches, recentInvoices, purchases] = await Promise.all([
      Product.find({ businessId, isActive: true }).lean(),
      Batch.find({ businessId, isActive: true })
        .select('productId batchNo shadeNo location supplierName currentStock')
        .lean(),
      Invoice.find({
        businessId,
        status: { $nin: ['cancelled', 'draft'] },
        invoiceDate: { $gte: ninetyDaysAgo },
      })
        .select('lineItems')
        .lean(),
      PurchaseBill.find({
        businessId,
        status: { $ne: 'cancelled' },
      })
        .select('billDate lineItems')
        .lean(),
    ]);

    const maps: ProductEnrichmentMaps = {
      batchesByProduct: new Map(),
      soldQtyByProduct: new Map(),
      purchaseDatesByProduct: new Map(),
    };

    for (const b of batches as any[]) {
      const pid = String(b.productId);
      let entry = maps.batchesByProduct.get(pid);
      if (!entry) {
        entry = { batchNos: [], shades: [], locations: [], suppliers: [] };
        maps.batchesByProduct.set(pid, entry);
      }
      if (b.batchNo && !entry.batchNos.includes(b.batchNo)) entry.batchNos.push(b.batchNo);
      if (b.shadeNo && !entry.shades.includes(b.shadeNo)) entry.shades.push(b.shadeNo);
      if (b.location && !entry.locations.includes(b.location)) entry.locations.push(b.location);
      if (b.supplierName && !entry.suppliers.includes(b.supplierName))
        entry.suppliers.push(b.supplierName);
    }

    for (const inv of recentInvoices as any[]) {
      for (const item of inv.lineItems || []) {
        if (!item.productId) continue;
        const pid = String(item.productId);
        const qty = Number(item.convertedQty ?? item.quantity ?? 0);
        maps.soldQtyByProduct.set(pid, (maps.soldQtyByProduct.get(pid) || 0) + qty);
      }
    }

    for (const bill of purchases as any[]) {
      const bMs = bill.billDate ? new Date(bill.billDate).getTime() : NaN;
      if (isNaN(bMs)) continue;
      for (const item of bill.lineItems || []) {
        if (!item.productId) continue;
        const pid = String(item.productId);
        const arr = maps.purchaseDatesByProduct.get(pid) || [];
        arr.push(bMs);
        maps.purchaseDatesByProduct.set(pid, arr);
      }
    }

    const result = buildProductPriceAnalytics({
      products,
      maps,
      query: req.query as any,
      userRole: req.user?.role,
    });

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};
