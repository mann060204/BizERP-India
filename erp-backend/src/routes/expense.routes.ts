import { Router } from 'express';
import { getExpenses, createExpense, deleteExpense, updateExpense, getExpenseSummary } from '../controllers/expense.controller';
import { protect, checkLockedFY } from '../middlewares/auth.middleware';
import { CACHE_TTL, cacheResponse } from '../middlewares/cache.middleware';

const router = Router();
router.use(protect);
router.use(checkLockedFY);

router.get('/analytics/summary', cacheResponse('expenses', CACHE_TTL.ACCOUNTS), getExpenseSummary);
router.get('/', cacheResponse('expenses', CACHE_TTL.ACCOUNTS), getExpenses);
router.post('/', createExpense);
router.put('/:id', updateExpense);
router.delete('/:id', deleteExpense);

export default router;
