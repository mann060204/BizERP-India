import { Router } from 'express';
import { getBusinessProfile, updateBusinessProfile, updateSequences } from '../controllers/business.controller';
import { sendDirectEmail, testEmailConnection } from '../controllers/email.controller';
import { exportData, eraseData, importData } from '../controllers/data.controller';
import { startNewYear, getAvailableYears, switchYear, deleteYear, renameYear } from '../controllers/financialYear.controller';
import { protect, authorize } from '../middlewares/auth.middleware';
import { CACHE_TTL, cacheResponse } from '../middlewares/cache.middleware';

const router = Router();
router.use(protect);

router.get('/', cacheResponse('business', CACHE_TTL.BUSINESS), getBusinessProfile);
// Only admins should be able to update the business profile
router.put('/', authorize('admin'), updateBusinessProfile);
router.put('/sequences', authorize('admin'), updateSequences);
router.post('/send-email', sendDirectEmail);
router.post('/email/test', authorize('admin'), testEmailConnection);

// Data Management
router.get('/data/export', authorize('admin'), exportData);
router.delete('/data/erase', authorize('admin'), eraseData);
router.post('/data/import', authorize('admin'), importData);

// Financial Year Management
router.post('/financial-year/start', authorize('admin'), startNewYear);
router.put('/financial-year/rename', authorize('admin'), renameYear);
router.get('/financial-year/available', cacheResponse('business', CACHE_TTL.BUSINESS), getAvailableYears);
router.post('/financial-year/switch', switchYear);
router.delete('/financial-year/:id', authorize('admin'), deleteYear);

export default router;
