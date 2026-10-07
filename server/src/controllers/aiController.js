import mongoose from "mongoose";
import { z } from "zod";
import Task from "../models/Task.js";
import Category from "../models/Category.js";
import DayPlan from "../models/DayPlan.js";
import User from "../models/User.js";
import { isValidTimeZone, zonedToUtc } from "../utils/time.js";
import { localDate, localDateTime, addDays } from "../utils/localDate.js";
import { saveTurn } from "./chatController.js";
import { taskScope, scoped } from "../utils/companyScope.js";
import {
  planDay,
  parseTaskText,
  breakDownTask,
  suggestPriorities,
  summarizeTasks,
  chatWithTasks,
} from "../services/aiService.js";

async function userTimeZone(userId) {
  const user = await User.findById(userId).select("timezone");
  return user && isValidTimeZone(user.timezone) ? user.timezone : "UTC";
}

const compact = (t) => ({
  id: String(t._id),
  title: t.title,
  priority: t.priority,
  status: t.status,
  dueAt: t.dueAt ? t.dueAt.toISOString() : null,
  estimatedMinutes: t.estimatedMinutes,
});

export async function parseTask(req, res) {
  const parsed = z.object({ text: z.string().trim().min(1).max(500) }).safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Say or type what you need to do (up to 500 characters)" } });
  }
  const userId = req.user.id;
  const [timeZone, categories] = await Promise.all([userTimeZone(userId), Category.find({ user: userId, company: req.company })]);

  const draft = await parseTaskText({
    text: parsed.data.text,
    timeZone,
    categoryNames: categories.map((c) => c.name),
  });
  const match = categories.find((c) => c.name === draft.categoryName);

  res.json({
    draft: {
      title: draft.title,
      description: draft.description,
      dueAt: draft.dueAt,
      priority: draft.priority,
      category: match ? { id: String(match._id), name: match.name, color: match.color } : null,
      estimatedMinutes: draft.estimatedMinutes,
    },
    clarification: draft.clarification,
  });
}

export async function breakdown(req, res) {
  const { id } = req.params;
  const task = mongoose.isValidObjectId(id) ? await Task.findOne({ _id: id, user: req.user.id }) : null;
  if (!task) return res.status(404).json({ error: { code: "NOT_FOUND", message: "Task not found" } });

  const steps = await breakDownTask({
    title: task.title,
    description: task.description,
    estimatedMinutes: task.estimatedMinutes,
    priority: task.priority,
    dueAt: task.dueAt,
    timeZone: await userTimeZone(req.user.id),
    // { fresh: true } means the user asked for a new plan in place of the saved steps.
    rejectedSteps: req.body?.fresh === true ? task.subtasks.map((s) => s.title) : [],
  });
  res.json({ steps });
}

export async function prioritize(req, res) {
  const userId = req.user.id;
  const tasks = await Task.find(scoped({ user: userId, status: { $ne: "completed" } }, await taskScope(req))).sort({ dueAt: 1 }).limit(50);
  if (tasks.length === 0) return res.json({ suggestions: [] });

  const suggestions = await suggestPriorities({ tasks: tasks.map(compact), timeZone: await userTimeZone(userId) });
  const byId = new Map(tasks.map((t) => [String(t._id), t]));
  res.json({
    suggestions: suggestions
      .map((s) => ({ ...s, title: byId.get(s.id).title, current: byId.get(s.id).priority }))
      .filter((s) => s.priority !== s.current),
  });
}

export async function summary(req, res) {
  const userId = req.user.id;
  const tasks = await Task.find(scoped({ user: userId, status: { $ne: "completed" } }, await taskScope(req))).sort({ dueAt: 1 }).limit(50);
  if (tasks.length === 0) return res.json({ summary: "You have no open tasks. Nothing is waiting for you." });

  res.json({ summary: await summarizeTasks({ tasks: tasks.map(compact), timeZone: await userTimeZone(userId) }) });
}

// ---- Phase 9: daily plan ----------------------------------------------------------------------

const planBodySchema = z
  .object({
    day: z.enum(["today", "tomorrow"]).default("today"),
    // Any day the user picks, as "YYYY-MM-DD" in their own time zone. Wins over "day".
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), "Invalid date").optional(),
    startHour: z.coerce.number().int().min(0).max(23).default(9),
    endHour: z.coerce.number().int().min(1).max(24).default(18),
  })
  .refine((v) => v.endHour > v.startHour, { message: "The day must end after it starts" });

const BREAK_MS = 10 * 60000; // gap between blocks
const QUARTER = 15 * 60000;

const hourToLocal = (date, hour) => (hour === 24 ? `${addDays(date, 1)}T00:00` : `${date}T${String(hour).padStart(2, "0")}:00`);

export async function plan(req, res) {
  const parsed = planBodySchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({ error: { code: "VALIDATION_ERROR", message: parsed.error.issues[0].message } });
  }
  const { day, date, startHour, endHour } = parsed.data;
  const userId = req.user.id;
  const timeZone = await userTimeZone(userId);

  const now = new Date();
  const today = localDate(now, timeZone);
  const dateLocal = date ?? (day === "tomorrow" ? addDays(today, 1) : today);
  const isToday = dateLocal === today;

  const windowStart = zonedToUtc(hourToLocal(dateLocal, startHour), timeZone);
  const windowEnd = zonedToUtc(hourToLocal(dateLocal, endHour), timeZone);
  // Today's plan starts from the next quarter hour, never in the past.
  let cursor = isToday ? new Date(Math.max(windowStart, Math.ceil(now.getTime() / QUARTER) * QUARTER)) : windowStart;

  const base = { date: dateLocal, timeZone, window: { start: windowStart.toISOString(), end: windowEnd.toISOString() } };

  if (dateLocal < today || cursor >= windowEnd) {
    return res.json({
      ...base,
      items: [],
      deferred: [],
      availableMinutes: 0,
      tip: null,
      note: isToday
        ? "The working window for today has already passed. Try planning tomorrow."
        : "That day has already passed. Pick today or a later date.",
    });
  }
  const availableMinutes = Math.floor((windowEnd - cursor) / 60000);

  const tasks = await Task.find(scoped({ user: userId, status: { $ne: "completed" } }, await taskScope(req)))
    .populate("category", "name color")
    .sort({ dueAt: 1 })
    .limit(40);
  if (tasks.length === 0) {
    return res.json({ ...base, items: [], deferred: [], availableMinutes, tip: null, note: "You have no open tasks to plan." });
  }

  const byId = new Map(tasks.map((t) => [String(t._id), t]));
  const input = tasks.map((t) => ({
    id: String(t._id),
    title: t.title,
    priority: t.priority,
    status: t.status,
    estimatedMinutes: t.estimatedMinutes,
    dueLocal: t.dueAt ? localDateTime(t.dueAt, timeZone) : null,
    overdue: Boolean(t.dueAt && t.dueAt < now),
  }));

  const result = await planDay({ tasks: input, timeZone, dateLocal, availableMinutes });

  // Lay the AI's ordered list out on the clock. Anything that does not fit is deferred.
  const items = [];
  const scheduled = new Set();
  for (const p of result.plan) {
    const t = byId.get(p.id);
    const end = new Date(cursor.getTime() + p.minutes * 60000);
    if (end > windowEnd) continue;
    items.push({
      id: p.id,
      title: t.title,
      priority: t.priority,
      dueAt: t.dueAt ? t.dueAt.toISOString() : null,
      category: t.category ? { id: String(t.category._id), name: t.category.name, color: t.category.color } : null,
      startAt: cursor.toISOString(),
      endAt: end.toISOString(),
      minutes: p.minutes,
      reason: p.reason,
    });
    scheduled.add(p.id);
    cursor = new Date(end.getTime() + BREAK_MS);
  }

  // Tasks that matter for this date but did not make it into the plan.
  const dayEnd = zonedToUtc(`${addDays(dateLocal, 1)}T00:00`, timeZone);
  const deferred = tasks
    .filter((t) => !scheduled.has(String(t._id)) && t.dueAt && t.dueAt < dayEnd)
    .slice(0, 10)
    .map((t) => ({ id: String(t._id), title: t.title, overdue: t.dueAt < now, dueAt: t.dueAt.toISOString() }));

  const payload = { ...base, items, deferred, availableMinutes, tip: result.tip, note: null };
  // Keep this day's plan: planning the same day again replaces it. Plans of days that are over are deleted.
  await DayPlan.findOneAndUpdate({ user: userId, company: req.company, date: dateLocal }, { $set: { startHour, endHour, plan: payload } }, { upsert: true });
  await cleanOldPlans(userId, today);
  res.json(payload);
}

async function cleanOldPlans(userId, today) {
  await DayPlan.deleteMany({ user: userId, date: { $lt: today } });
}

// GET /api/ai/plan?date=YYYY-MM-DD (default: today) - the saved plan for that day, or { plan: null }.
export async function savedPlan(req, res) {
  const userId = req.user.id;
  const timeZone = await userTimeZone(userId);
  const today = localDate(new Date(), timeZone);
  await cleanOldPlans(userId, today);
  const date = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(req.query.date || "") ? req.query.date : today;
  const row = date < today ? null : await DayPlan.findOne({ user: userId, company: req.company, date }).lean();
  if (!row) return res.json({ plan: null, date, startHour: null, endHour: null, doneIds: [] });

  // A task may have been completed or deleted since the plan was made.
  const ids = row.plan.items.map((i) => i.id);
  const tasks = await Task.find({ _id: { $in: ids } }).select("status").lean();
  const status = new Map(tasks.map((x) => [String(x._id), x.status]));
  const plan = { ...row.plan, items: row.plan.items.filter((i) => status.has(i.id)) };
  const doneIds = plan.items.filter((i) => status.get(i.id) === "completed").map((i) => i.id);
  res.json({ plan, date, startHour: row.startHour, endHour: row.endHour, doneIds });
}

const chatBodySchema = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(1500) }))
    .min(1)
    .max(12),
});

export async function chat(req, res) {
  const parsed = chatBodySchema.safeParse(req.body);
  if (!parsed.success || parsed.data.messages.at(-1).role !== "user") {
    return res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Send a message first" } });
  }
  const userId = req.user.id;
  const [timeZone, categories, tasks] = await Promise.all([
    userTimeZone(userId),
    Category.find({ user: userId, company: req.company }),
    Task.find(scoped({ user: userId, team: null, status: { $ne: "completed" } }, await taskScope(req))).sort({ dueAt: 1 }).limit(60),
  ]);

  const result = await chatWithTasks({
    messages: parsed.data.messages,
    tasks: tasks.map(compact),
    categoryNames: categories.map((c) => c.name),
    timeZone,
  });

  const byName = new Map(categories.map((c) => [c.name, c]));
  const toDraft = (t) => {
    const c = byName.get(t.categoryName);
    return {
      title: t.title,
      description: t.description,
      dueAt: t.dueAt,
      priority: t.priority,
      category: c ? { id: String(c._id), name: c.name, color: c.color } : null,
      estimatedMinutes: t.estimatedMinutes,
    };
  };

  // What the assistant did this turn. The AI only names task ids; every id is checked against the
  // user's own open tasks here, so it can never touch someone else's data or a made-up id.
  const actions = [];
  const notes = [];
  const owned = new Map(tasks.map((t) => [String(t._id), t]));
  const now = new Date();

  // 1. Tasks the user clearly asked to add are saved right away.
  for (const t of result.create) {
    const doc = await Task.create({
      user: userId,
      company: req.company,
      category: byName.get(t.categoryName)?._id ?? null,
      title: t.title,
      description: t.description,
      priority: t.priority,
      dueAt: t.dueAt ? new Date(t.dueAt) : null,
      estimatedMinutes: t.estimatedMinutes,
      createdVia: "ai",
    });
    actions.push({ kind: "created", taskId: doc._id, title: doc.title, dueAt: doc.dueAt });
  }

  // 2. Marking tasks done is easy to undo, so it happens straight away.
  const doneIds = [...new Set(result.complete)].filter((id) => owned.has(id));
  if (doneIds.length) {
    await Task.updateMany({ _id: { $in: doneIds }, user: userId }, { $set: { status: "completed", completedAt: now } });
    for (const id of doneIds) actions.push({ kind: "completed", taskId: id, title: owned.get(id).title });
  }

  // 3. Deleting cannot be undone, so it is only proposed. The chat shows Delete and Keep buttons.
  for (const id of [...new Set(result.remove)].filter((id) => owned.has(id))) {
    actions.push({ kind: "delete_request", taskId: id, title: owned.get(id).title });
  }

  // 4. Reminders are attached to tasks (a new task for a stand-alone reminder).
  const RESET = { snoozedUntil: null, emailedDueSoonAt: null, emailedOverdueAt: null };
  for (const r of result.remind) {
    if (r.remindAt <= now) {
      notes.push("That reminder time has already passed, so I did not set it.");
      continue;
    }
    const task = r.taskId ? owned.get(r.taskId) : null;
    if (r.taskId && !task) continue; // an id that is not one of this user's open tasks: do nothing
    if (task) {
      if (task.dueAt && r.remindAt < task.dueAt) {
        // Remind before the existing due time.
        const lead = Math.min(10080, Math.max(0, Math.round((task.dueAt - r.remindAt) / 60000)));
        await Task.updateOne({ _id: task._id, user: userId }, { $set: { remindBefore: lead, ...RESET } });
        actions.push({ kind: "reminder", taskId: task._id, title: task.title, dueAt: task.dueAt, remindAt: r.remindAt });
      } else {
        // No due time, or the reminder is at or after it: the reminder time becomes the due time.
        await Task.updateOne({ _id: task._id, user: userId }, { $set: { dueAt: r.remindAt, remindBefore: 0, ...RESET } });
        actions.push({ kind: "reminder", taskId: task._id, title: task.title, dueAt: r.remindAt, remindAt: r.remindAt });
      }
    } else {
      const doc = await Task.create({
        user: userId,
        company: req.company,
        title: r.title || "Reminder",
        dueAt: r.remindAt,
        remindBefore: 0,
        createdVia: "ai",
      });
      actions.push({ kind: "reminder", taskId: doc._id, title: doc.title, dueAt: doc.dueAt, remindAt: r.remindAt });
    }
  }

  const reply = notes.length ? `${result.reply} ${notes.join(" ")}` : result.reply;
  await saveTurn(userId, parsed.data.messages.at(-1).content, reply, actions, req.company);

  res.json({
    intent: result.intent,
    reply,
    actions: actions.map((a) => ({
      kind: a.kind,
      taskId: a.taskId ? String(a.taskId) : null,
      title: a.title,
      dueAt: a.dueAt ?? null,
      remindAt: a.remindAt ?? null,
    })),
    proposed: result.propose.map(toDraft),
  });
}
