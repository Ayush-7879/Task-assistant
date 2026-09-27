import mongoose from "mongoose";
import { z } from "zod";
import Task from "../models/Task.js";

const MINUTE = 60 * 1000;

// Tasks that are due soon (inside their reminder window) or already overdue.
// The page calls this every minute.
export async function upcoming(req, res) {
  const userId = req.user.id;
  const now = new Date();

  // Longest possible reminder window is 7 days; overdue tasks are capped below.
  const horizon = new Date(now.getTime() + 7 * 24 * 60 * MINUTE);
  const tasks = await Task.find({
    user: userId,
    status: { $ne: "completed" },
    dueAt: { $ne: null, $lte: horizon },
    $or: [{ snoozedUntil: null }, { snoozedUntil: { $lte: now } }],
  })
    .sort({ dueAt: 1 })
    .limit(200);

  const upcomingList = [];
  const overdueList = [];

  for (const t of tasks) {
    const msLeft = t.dueAt.getTime() - now.getTime();
    const base = { id: String(t._id), title: t.title, priority: t.priority, dueAt: t.dueAt, snoozedUntil: t.snoozedUntil };
    if (msLeft < 0) {
      overdueList.push({ ...base, minutesLate: Math.round(-msLeft / MINUTE) });
    } else if (msLeft <= (t.remindBefore ?? 30) * MINUTE) {
      upcomingList.push({ ...base, minutesLeft: Math.ceil(msLeft / MINUTE) });
    }
  }

  // Most recently overdue first, at most 20.
  overdueList.sort((a, b) => new Date(b.dueAt) - new Date(a.dueAt));
  res.json({ now, upcoming: upcomingList, overdue: overdueList.slice(0, 20) });
}

// Hide a task's alert for a while.
export async function snooze(req, res) {
  const { id } = req.params;
  const parsed = z.object({ minutes: z.coerce.number().int().min(1).max(1440).default(10) }).safeParse(req.body ?? {});
  if (!parsed.success || !mongoose.isValidObjectId(id)) {
    return res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Invalid snooze request" } });
  }
  const until = new Date(Date.now() + parsed.data.minutes * MINUTE);
  // Clearing the "already sent" flags too, so a push or email can fire again
  // once the snooze period ends (otherwise a task snoozed past its due-soon
  // window would never get its overdue alert).
  const task = await Task.findOneAndUpdate(
    { _id: id, user: req.user.id },
    { $set: { snoozedUntil: until, pushedDueSoonAt: null, pushedOverdueAt: null } },
    { new: true }
  );
  if (!task) return res.status(404).json({ error: { code: "NOT_FOUND", message: "Task not found" } });
  res.json({ id: String(task._id), snoozedUntil: until });
}
