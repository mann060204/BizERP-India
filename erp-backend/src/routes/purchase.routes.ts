import { Router } from 'express';
import {
  getPurchases, getPurchase, createPurchase, updatePurchase,
  updatePurchaseStatus, cancelPurchase, hardDeletePurchase,
  getPurchaseSummary, getLastPurchasePrices, getPurchaseDueAlerts
} from '../controllers/purchase.controller';
import { protect, checkLockedFY } from '../middlewares/auth.middleware';
import { CACHE_TTL, cacheResponse } from '../middlewares/cache.middleware';

const router = Router();
router.use(protect);
router.use(checkLockedFY);

router.get('/analytics/summary', cacheResponse('purchases', CACHE_TTL.PURCHASES), getPurchaseSummary);
router.get('/due-alerts', cacheResponse('purchases', CACHE_TTL.PURCHASES), getPurchaseDueAlerts);
router.get('/last-prices', cacheResponse('purchases', CACHE_TTL.PURCHASES), getLastPurchasePrices);
router.get('/', cacheResponse('purchases', CACHE_TTL.PURCHASES), getPurchases);
router.get('/:id', cacheResponse('purchases', CACHE_TTL.PURCHASES), getPurchase);
router.post('/', createPurchase);
router.put('/:id', updatePurchase);
router.put('/:id/status', updatePurchaseStatus);
router.delete('/:id', cancelPurchase);
router.delete('/:id/hard', hardDeletePurchase);

export default router;
