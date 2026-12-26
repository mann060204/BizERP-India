import { Router } from 'express';
import {
  getReminders,
  createReminder,
  updateReminder,
  markReminderDone,
  deleteReminder,
} from '../controllers/reminder.controller';
import { protect } from '../middlewares/auth.middleware';
import { CACHE_TTL, cacheResponse } from '../middlewares/cache.middleware';

const router = Router();
router.use(protect);

router.get('/', cacheResponse('reminders', CACHE_TTL.REMINDERS), getReminders);
router.post('/', createReminder);
router.put('/:id', updateReminder);
router.patch('/:id/done', markReminderDone);
router.delete('/:id', deleteReminder);

export default router;
