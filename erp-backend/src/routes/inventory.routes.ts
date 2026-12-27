import { Router } from 'express';
import { getInventoryLevels, adjustInventory, getAdjustments, autoSequenceBatches, getBatchAlerts, getBatchLogs, listBatches, saveBatch, updateBatch, deleteBatch, cutOrSplitBatch, bulkImportInventory } from '../controllers/inventory.controller';
import { protect, checkLockedFY } from '../middlewares/auth.middleware';
import { noStoreStockCache } from '../middlewares/cache.middleware';

const router = Router();
router.use(protect);
router.use(checkLockedFY);

router.get('/', noStoreStockCache, getInventoryLevels);
router.post('/adjust', adjustInventory);
router.get('/adjustments', noStoreStockCache, getAdjustments);
router.post('/auto-sequence', autoSequenceBatches);
router.get('/batch-alerts', noStoreStockCache, getBatchAlerts);
router.get('/batch-logs', noStoreStockCache, getBatchLogs);
router.get('/batches', noStoreStockCache, listBatches);
router.post('/batches', saveBatch);
router.put('/batches/:id', updateBatch);
router.post('/batches/:id/cut', cutOrSplitBatch);
router.delete('/batches/:id', deleteBatch);
router.post('/bulk-import', bulkImportInventory);

export default router;
