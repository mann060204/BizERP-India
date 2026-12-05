import express from 'express';
import { protect, checkLockedFY } from '../middlewares/auth.middleware';
import {
  getNextEstimateNumber,
  getEstimations,
  getEstimation,
  createEstimation,
  updateEstimation,
  deleteEstimation,
  convertEstimationToQuotation,
} from '../controllers/estimation.controller';

const router = express.Router();

router.use(protect);
router.use(checkLockedFY);

router.get('/next-number', getNextEstimateNumber);
router.get('/', getEstimations);
router.get('/:id', getEstimation);
router.post('/', createEstimation);
router.put('/:id', updateEstimation);
router.delete('/:id', deleteEstimation);
router.post('/:id/convert-to-quotation', convertEstimationToQuotation);

export default router;
