import { Router } from 'express';
import {
  getReminders,
  createReminder,
  updateReminder,
  markReminderDone,
  deleteReminder,
} from '../controllers/reminder.controller';
import { protect } from '../middlewares/auth.middleware';

const router = Router();
router.use(protect);

router.get('/', getReminders);
router.post('/', createReminder);
router.put('/:id', updateReminder);
router.patch('/:id/done', markReminderDone);
router.delete('/:id', deleteReminder);

export default router;
