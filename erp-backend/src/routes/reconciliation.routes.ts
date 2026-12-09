import { Router } from 'express';
import { protect, checkLockedFY } from '../middlewares/auth.middleware';
import {
  getUpiReconciliationReport,
  importBankStatement,
  reconcileUpiTransaction,
  updateUpiPaymentDetails,
} from '../controllers/upiReconciliation.controller';

const router = Router();

router.use(protect);
router.use(checkLockedFY);

router.get('/upi', getUpiReconciliationReport);
router.post('/upi/statement-import', importBankStatement);
router.post('/upi/match', reconcileUpiTransaction);
router.patch('/upi/:id', updateUpiPaymentDetails);

export default router;
