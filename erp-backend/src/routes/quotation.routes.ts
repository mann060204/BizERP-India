import { Router } from 'express';
import { protect, checkLockedFY } from '../middlewares/auth.middleware';
import {
  getQuotations,
  getQuotation,
  createQuotation,
  updateQuotation,
  deleteQuotation,
  getNextQuotationNumber,
  convertToInvoice,
  getQuotationSummary,
  markQuotationLost,
  scheduleQuotationFollowUp,
  getPendingQuotationFollowUps,
  getCustomerLastQuotationPrice,
} from '../controllers/quotation.controller';

const router = Router();

router.use(protect);
router.use(checkLockedFY);

router.get('/summary', getQuotationSummary);
router.get('/next-number', getNextQuotationNumber);
router.get('/pending-followups', getPendingQuotationFollowUps);
router.get('/last-price', getCustomerLastQuotationPrice);
router.get('/', getQuotations);
router.get('/:id', getQuotation);
router.post('/', createQuotation);
router.post('/:id/convert', convertToInvoice);
router.post('/:id/lost', markQuotationLost);
router.post('/:id/follow-up', scheduleQuotationFollowUp);
router.put('/:id', updateQuotation);
router.delete('/:id', deleteQuotation);

export default router;
