import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth.middleware';
import Reminder from '../models/Reminder.model';
import { syncPendingQuotationReminders } from './quotation.controller';

function getServerLocalYMD(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addMonthsYMD(ymd: string, monthsToAdd: number): string {
  const [yStr, mStr, dStr] = ymd.split('-');
  const y = Number(yStr) || new Date().getFullYear();
  const m = Number(mStr) || 1;
  const d = Number(dStr) || 1;
  const targetMonthIdx = m - 1 + monthsToAdd;
  const targetYear = y + Math.floor(targetMonthIdx / 12);
  const normalizedMonthIdx = ((targetMonthIdx % 12) + 12) % 12;
  const maxDay = new Date(targetYear, normalizedMonthIdx + 1, 0).getDate();
  const clampedDay = Math.min(d, maxDay);
  return `${targetYear}-${String(normalizedMonthIdx + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

// GET /api/v1/reminders
export const getReminders = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const todayYMD = (req.query.today as string) || getServerLocalYMD();

    // Auto-sync >7 days pending quotations into non-duplicate Follow-up reminders
    await syncPendingQuotationReminders(businessId, req.user!.userId).catch(() => {});

    const reminders = await Reminder.find({ businessId })
      .sort({ status: 1, reminderDate: 1, reminderTime: 1, createdAt: -1 })
      .lean();

    const todayReminders = reminders.filter(
      (r) => r.status === 'pending' && r.reminderDate === todayYMD
    );
    const overdueReminders = reminders.filter(
      (r) => r.status === 'pending' && r.reminderDate < todayYMD
    );
    const activeReminders = reminders.filter(
      (r) => r.status === 'pending' && r.reminderDate <= todayYMD
    );

    res.json({
      reminders,
      todayReminders,
      overdueReminders,
      activeReminders,
      todayCount: todayReminders.length,
      activeCount: activeReminders.length,
    });
  } catch (e: any) {
    res.status(500).json({ message: e.message });
  }
};

// POST /api/v1/reminders
export const createReminder = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const {
      title,
      reminderDate,
      reminderTime,
      partyType,
      partyName,
      category,
      amount,
      consumerNo,
      recurrence,
      notes,
      ringtone,
    } = req.body;

    if (!title?.trim()) {
      res.status(400).json({ message: 'Reminder title is required' });
      return;
    }
    if (!reminderDate) {
      res.status(400).json({ message: 'Reminder date is required' });
      return;
    }

    const parsedAmount = amount !== undefined && amount !== '' && Number(amount) > 0 ? Number(amount) : undefined;

    const reminder = await Reminder.create({
      businessId: req.user!.businessId,
      createdBy: req.user!.userId,
      title: title.trim(),
      reminderDate,
      reminderTime: reminderTime || '09:00',
      partyType: partyType || 'General',
      partyName: partyName?.trim() || undefined,
      category: category || 'General',
      amount: parsedAmount,
      consumerNo: consumerNo?.trim() || undefined,
      recurrence: recurrence || 'none',
      notes: notes?.trim() || undefined,
      ringtone: ringtone || 'chime',
      status: 'pending',
    });

    res.status(201).json({ message: 'Reminder created', reminder });
  } catch (e: any) {
    res.status(500).json({ message: e.message });
  }
};

// PUT /api/v1/reminders/:id
export const updateReminder = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const {
      title,
      reminderDate,
      reminderTime,
      partyType,
      partyName,
      category,
      amount,
      consumerNo,
      recurrence,
      notes,
      ringtone,
      status,
    } = req.body;

    const updateDoc: any = {};
    if (title !== undefined) updateDoc.title = String(title).trim();
    if (reminderDate !== undefined) updateDoc.reminderDate = reminderDate;
    if (reminderTime !== undefined) updateDoc.reminderTime = reminderTime || '09:00';
    if (partyType !== undefined) updateDoc.partyType = partyType;
    if (partyName !== undefined) updateDoc.partyName = String(partyName).trim();
    if (category !== undefined) updateDoc.category = category;
    if (amount !== undefined) {
      updateDoc.amount = amount !== '' && amount !== null && Number(amount) > 0 ? Number(amount) : undefined;
    }
    if (consumerNo !== undefined) updateDoc.consumerNo = String(consumerNo).trim();
    if (recurrence !== undefined) updateDoc.recurrence = recurrence || 'none';
    if (notes !== undefined) updateDoc.notes = String(notes).trim();
    if (ringtone !== undefined) updateDoc.ringtone = ringtone;
    if (status !== undefined) {
      updateDoc.status = status;
      updateDoc.completedAt = status === 'done' ? new Date() : undefined;
    }

    const reminder = await Reminder.findOneAndUpdate(
      { _id: req.params.id, businessId: req.user!.businessId },
      { $set: updateDoc },
      { new: true }
    );

    if (!reminder) {
      res.status(404).json({ message: 'Reminder not found' });
      return;
    }

    res.json({ message: 'Reminder updated', reminder });
  } catch (e: any) {
    res.status(500).json({ message: e.message });
  }
};

// PATCH /api/v1/reminders/:id/done
export const markReminderDone = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const nextStatus = req.body?.status === 'pending' ? 'pending' : 'done';
    const existing = await Reminder.findOne({
      _id: req.params.id,
      businessId: req.user!.businessId,
    });

    if (!existing) {
      res.status(404).json({ message: 'Reminder not found' });
      return;
    }

    const wasPending = existing.status !== 'done';
    existing.status = nextStatus;
    existing.completedAt = nextStatus === 'done' ? new Date() : undefined;
    await existing.save();

    let nextReminder = null;
    if (wasPending && nextStatus === 'done' && existing.recurrence && existing.recurrence !== 'none') {
      const monthsMap: Record<string, number> = {
        monthly: 1,
        quarterly: 3,
        yearly: 12,
      };
      const monthsToAdd = monthsMap[existing.recurrence] || 0;
      if (monthsToAdd > 0) {
        nextReminder = await Reminder.create({
          businessId: existing.businessId,
          createdBy: req.user!.userId,
          title: existing.title,
          reminderDate: addMonthsYMD(existing.reminderDate, monthsToAdd),
          reminderTime: existing.reminderTime,
          partyType: existing.partyType,
          partyName: existing.partyName,
          category: existing.category,
          amount: existing.amount,
          consumerNo: existing.consumerNo,
          recurrence: existing.recurrence,
          notes: existing.notes,
          ringtone: existing.ringtone,
          status: 'pending',
        });
      }
    }

    res.json({
      message: nextStatus === 'done' ? 'Reminder marked done' : 'Reminder reopened',
      reminder: existing,
      nextReminder,
    });
  } catch (e: any) {
    res.status(500).json({ message: e.message });
  }
};

// DELETE /api/v1/reminders/:id
export const deleteReminder = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const reminder = await Reminder.findOneAndDelete({
      _id: req.params.id,
      businessId: req.user!.businessId,
    });
    if (!reminder) {
      res.status(404).json({ message: 'Reminder not found' });
      return;
    }
    res.json({ message: 'Reminder deleted' });
  } catch (e: any) {
    res.status(500).json({ message: e.message });
  }
};
