import { Router } from 'express';
import { protect, checkLockedFY } from '../middlewares/auth.middleware';
import {
  cancelCuttingJob,
  confirmCuttingJob,
  createCuttingJob,
  createCuttingStock,
  deleteCuttingStock,
  getCuttingJobById,
  getOptimizerResources,
  getSettings,
  listCuttingJobsAndReport,
  listCuttingStock,
  previewCuttingPlan,
  recalculateManualPlan,
  updateCuttingStock,
  updateSettings,
} from '../controllers/cuttingOptimizer.controller';

const router = Router();

router.use(protect);
router.use(checkLockedFY);

router.get('/settings', getSettings);
router.put('/settings', updateSettings);
router.get('/resources', getOptimizerResources);

router.route('/stock')
  .get(listCuttingStock)
  .post(createCuttingStock);

router.route('/stock/:id')
  .put(updateCuttingStock)
  .delete(deleteCuttingStock);

router.post('/preview', previewCuttingPlan);
router.post('/recalculate', recalculateManualPlan);

router.route('/jobs')
  .get(listCuttingJobsAndReport)
  .post(createCuttingJob);

router.get('/jobs/:id', getCuttingJobById);
router.post('/jobs/:id/confirm', confirmCuttingJob);
router.post('/jobs/:id/cancel', cancelCuttingJob);

export default router;
