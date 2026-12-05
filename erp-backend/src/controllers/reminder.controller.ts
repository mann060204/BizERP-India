import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth.middleware';
import Reminder from '../models/Reminder.model';

function getServerLocalYMD(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// GET /api/v1/reminders
export const getReminders = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const todayYMD = (req.query.today as string) || getServerLocalYMD();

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
      title, reminderDate, reminderTime, partyType, partyName, category, notes, ringtone,
    } = req.body;

    if (!title?.trim()) {
      res.status(400).json({ message: 'Reminder title is required' });
      return;
    }
    if (!reminderDate) {
      res.status(400).json({ message: 'Reminder date is required' });
      return;
    }

    const reminder = await Reminder.create({
      businessId: req.user!.businessId,
      createdBy: req.user!.userId,
      title: title.trim(),
      reminderDate,
      reminderTime: reminderTime || '09:00',
      partyType: partyType || 'General',
      partyName: partyName?.trim() || undefined,
      category: category || 'General',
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
      title, reminderDate, reminderTime, partyType, partyName, category, notes, ringtone, status,
    } = req.body;

    const updateDoc: any = {};
    if (title !== undefined) updateDoc.title = String(title).trim();
    if (reminderDate !== undefined) updateDoc.reminderDate = reminderDate;
    if (reminderTime !== undefined) updateDoc.reminderTime = reminderTime || '09:00';
    if (partyType !== undefined) updateDoc.partyType = partyType;
    if (partyName !== undefined) updateDoc.partyName = String(partyName).trim();
    if (category !== undefined) updateDoc.category = category;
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
    const reminder = await Reminder.findOneAndUpdate(
      { _id: req.params.id, businessId: req.user!.businessId },
      {
        $set: {
          status: nextStatus,
          completedAt: nextStatus === 'done' ? new Date() : undefined,
        },
      },
      { new: true }
    );

    if (!reminder) {
      res.status(404).json({ message: 'Reminder not found' });
      return;
    }

    res.json({ message: nextStatus === 'done' ? 'Reminder marked done' : 'Reminder reopened', reminder });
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
