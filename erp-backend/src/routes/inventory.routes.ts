import { Router } from 'express';
import { getInventoryLevels, adjustInventory, getAdjustments, autoSequenceBatches, getBatchAlerts, getBatchLogs, listBatches, saveBatch, updateBatch, deleteBatch, cutOrSplitBatch, bulkImportInventory } from '../controllers/inventory.controller';
import { protect, checkLockedFY } from '../middlewares/auth.middleware';
import { CACHE_TTL, cacheResponse } from '../middlewares/cache.middleware';

const router = Router();
router.use(protect);
router.use(checkLockedFY);

router.get('/', cacheResponse('inventory', CACHE_TTL.INVENTORY), getInventoryLevels);
router.post('/adjust', adjustInventory);
router.get('/adjustments', getAdjustments);
router.post('/auto-sequence', autoSequenceBatches);
router.get('/batch-alerts', cacheResponse('inventory', CACHE_TTL.INVENTORY), getBatchAlerts);
router.get('/batch-logs', cacheResponse('inventory', CACHE_TTL.INVENTORY), getBatchLogs);
router.get('/batches', cacheResponse('inventory', CACHE_TTL.INVENTORY), listBatches);
router.post('/batches', saveBatch);
router.put('/batches/:id', updateBatch);
router.post('/batches/:id/cut', cutOrSplitBatch);
router.delete('/batches/:id', deleteBatch);
router.post('/bulk-import', bulkImportInventory);

export default router;
