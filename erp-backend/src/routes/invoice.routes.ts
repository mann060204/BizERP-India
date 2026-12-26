import { Router } from 'express';
import {
  getInvoices, getInvoice, createInvoice, updateInvoice,
  updateInvoiceStatus, cancelInvoice, hardDeleteInvoice, getSalesSummary,
  getCustomerLastPrice, getPredictedInvoiceNumber, getPublicInvoice,
  getInvoiceDueAlerts
} from '../controllers/invoice.controller';
import { protect, checkLockedFY } from '../middlewares/auth.middleware';
import { CACHE_TTL, cacheResponse } from '../middlewares/cache.middleware';

const router = Router();

router.get('/public/:id', getPublicInvoice);

router.use(protect);
router.use(checkLockedFY);

router.get('/analytics/summary', cacheResponse('invoices', CACHE_TTL.INVOICES), getSalesSummary);
router.get('/due-alerts', cacheResponse('invoices', CACHE_TTL.INVOICES), getInvoiceDueAlerts);
router.get('/next-number', getPredictedInvoiceNumber);
router.get('/last-price', cacheResponse('invoices', CACHE_TTL.INVOICES), getCustomerLastPrice);
router.get('/', cacheResponse('invoices', CACHE_TTL.INVOICES), getInvoices);
router.get('/:id', cacheResponse('invoices', CACHE_TTL.INVOICES), getInvoice);
router.post('/', createInvoice);
router.put('/:id', updateInvoice);
router.put('/:id/status', updateInvoiceStatus);
router.delete('/:id/hard', hardDeleteInvoice);
router.delete('/:id', cancelInvoice);

export default router;
