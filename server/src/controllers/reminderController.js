import mongoose from "mongoose";
import { z } from "zod";
import Task from "../models/Task.js";
import User from "../models/User.js";
import { taskScope, scoped } from "../utils/companyScope.js";
import { overdueSteps } from "../utils/stepOverdue.js";

const MINUTE = 60 * 1000;

// Tasks that are due soon (inside their reminder window) or already overdue.
// The page calls this every 20 seconds, and also at the exact moment named by nextAt.
export async function upcoming(req, res) {
  const userId = req.user.id;
  const now = new Date();

  // Longest possible reminder window is 7 days; overdue tasks are capped below.
  const horizon = new Date(now.getTime() + 7 * 24 * 60 * MINUTE);
  const scope = await taskScope(req);
  const tasks = await Task.find(scoped({
    user: userId,
    status: { $ne: "completed" }, heldAt: null, dueAt: { $ne: null, $lte: horizon },
    $or: [{ snoozedUntil: null }, { snoozedUntil: { $lte: now } }],
  }, scope))
    .sort({ dueAt: 1 })
    .limit(200);

  const upcomingList = [];
  const overdueList = [];
  // The next moment an alert changes: a reminder window opens, a due-soon task turns overdue, or a snooze ends.
  // The page sets a timer for it, so the alarm and beep come exactly then instead of at the next check.
  let nextAt = null;
  const soonest = (ms) => {
    if (ms > now.getTime() && (nextAt === null || ms < nextAt)) nextAt = ms;
  };

  for (const t of tasks) {
    const msLeft = t.dueAt.getTime() - now.getTime();
    const window = (t.remindBefore ?? 30) * MINUTE;
    const base = { id: String(t._id), title: t.title, priority: t.priority, dueAt: t.dueAt, snoozedUntil: t.snoozedUntil };
    if (msLeft < 0) {
      overdueList.push({ ...base, minutesLate: Math.round(-msLeft / MINUTE) });
    } else if (msLeft <= window) {
      upcomingList.push({ ...base, minutesLeft: Math.ceil(msLeft / MINUTE) });
      soonest(t.dueAt.getTime()); // it becomes overdue at the due time
    } else {
      soonest(t.dueAt.getTime() - window); // its reminder window opens
    }
  }
  const nextSnooze = await Task.findOne(scoped({ user: userId, status: { $ne: "completed" }, heldAt: null, dueAt: { $ne: null }, snoozedUntil: { $gt: now } }, scope))
    .sort({ snoozedUntil: 1 })
    .select("snoozedUntil");
  if (nextSnooze) soonest(nextSnooze.snoozedUntil.getTime());

  // Most recently overdue first, at most 20.
  overdueList.sort((a, b) => new Date(b.dueAt) - new Date(a.dueAt));

  // Overdue steps that have not had their push yet. The page shows one pop-up for each.
  const [user, withSteps] = await Promise.all([
    User.findById(userId).select("timezone"),
    Task.find(scoped({
      user: userId,
      status: { $ne: "completed" }, heldAt: null,
      subtasks: { $elemMatch: { done: false, dueAt: { $lt: now }, overdueNotifiedAt: null } },
    }, scope)).limit(50),
  ]);
  const steps = withSteps
    .flatMap((t) =>
      overdueSteps(t, user?.timezone, now)
        .filter(({ step }) => !step.overdueNotifiedAt)
        .map(({ step, key }) => ({ key, taskId: String(t._id), taskTitle: t.title, title: step.title, dueAt: step.dueAt }))
    )
    .slice(0, 20);

  res.json({ now, nextAt: nextAt === null ? null : new Date(nextAt), upcoming: upcomingList, overdue: overdueList.slice(0, 20), steps });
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
