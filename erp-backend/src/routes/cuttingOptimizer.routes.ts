import { Router } from 'express';
import { protect, checkLockedFY } from '../middlewares/auth.middleware';
import {
  cancelCuttingJob,
  confirmCuttingJob,
  createCuttingJob,
  getCuttingJobById,
  getOptimizerResources,
  getSettings,
  listCuttingJobsAndReport,
  previewCuttingPlan,
  recalculateManualPlan,
  updateSettings,
} from '../controllers/cuttingOptimizer.controller';

const router = Router();

router.use(protect);
router.use(checkLockedFY);

router.get('/settings', getSettings);
router.put('/settings', updateSettings);
router.get('/resources', getOptimizerResources);

router.post('/preview', previewCuttingPlan);
router.post('/recalculate', recalculateManualPlan);

router.route('/jobs')
  .get(listCuttingJobsAndReport)
  .post(createCuttingJob);

router.get('/jobs/:id', getCuttingJobById);
router.post('/jobs/:id/confirm', confirmCuttingJob);
router.post('/jobs/:id/cancel', cancelCuttingJob);

export default router;
