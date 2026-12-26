import { Router } from 'express';
import { getCustomers, getCustomer, createCustomer, updateCustomer, deleteCustomer, createBulkCustomers, getCustomerLedger, recordPayment, addLedgerAdjustment, updateCustomerLedgerEntry, deleteCustomerLedgerEntry } from '../controllers/customer.controller';
import { protect, checkLockedFY } from '../middlewares/auth.middleware';
import { CACHE_TTL, cacheResponse } from '../middlewares/cache.middleware';

const router = Router();
router.use(protect);
router.use(checkLockedFY);

router.post('/bulk', createBulkCustomers);
router.get('/', cacheResponse('customers', CACHE_TTL.CUSTOMERS), getCustomers);
router.get('/:id', cacheResponse('customers', CACHE_TTL.CUSTOMERS), getCustomer);
router.get('/:id/ledger', cacheResponse('customers', CACHE_TTL.CUSTOMERS), getCustomerLedger);
router.post('/:id/payments', recordPayment);
router.post('/:id/adjustments', addLedgerAdjustment);
router.put('/:id/ledger/:ledgerId', updateCustomerLedgerEntry);
router.delete('/:id/ledger/:ledgerId', deleteCustomerLedgerEntry);

router.post('/', createCustomer);
router.put('/:id', updateCustomer);
router.delete('/:id', deleteCustomer);

export default router;
