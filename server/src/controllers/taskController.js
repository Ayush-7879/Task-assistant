import mongoose from "mongoose";
import { z } from "zod";
import Task from "../models/Task.js";
import Category from "../models/Category.js";
import User from "../models/User.js";
import Company from "../models/Company.js";
import { isValidTimeZone, zonedToUtc } from "../utils/time.js";
import { addDays } from "../utils/localDate.js";
import { buildXlsx, buildPdf } from "../services/exportService.js";
import { buildTableXlsx, buildTablePdf } from "../services/taskTableExport.js";
import { taskScope, scoped } from "../utils/companyScope.js";
import { REPEATS, startSeries, topUpSeries } from "../utils/recurrence.js";

// The logged-in user id comes from the JWT (see middleware/auth.js).
const getUserId = (req) => req.user.id;

const objectId = z.string().refine((v) => mongoose.isValidObjectId(v), "Invalid id");

const taskFields = {
  title: z.string().trim().min(1, "Title is required").max(255),
  description: z.string().max(5000).nullable().optional(),
  priority: z.enum(["low", "medium", "high"]).optional(),
  status: z.enum(["pending", "in_progress", "completed"]).optional(),
  place: z.enum(["home", "office"]).nullable().optional(),
  startedAt: z.coerce.date().nullable().optional(),
  heldAt: z.coerce.date().nullable().optional(),
  team: objectId.nullable().optional(), // only honoured when a task is created
  dueAt: z.coerce.date().nullable().optional(),
  repeat: z.enum(REPEATS).optional(),
  repeatUntil: z.coerce.date().nullable().optional(),
  category: objectId.nullable().optional(),
  estimatedMinutes: z.coerce.number().int().positive().nullable().optional(),
  subtasks: z
    .array(
      z
        .object({
          title: z.string().trim().min(1).max(200),
          done: z.boolean().default(false),
          dueAt: z.coerce.date().nullable().optional(),
          priority: z.enum(["low", "medium", "high"]).optional(),
          estimatedMinutes: z.coerce.number().int().positive().max(1440).nullable().optional(),
          startedAt: z.coerce.date().nullable().optional(),
          heldAt: z.coerce.date().nullable().optional(),
          completedAt: z.coerce.date().nullable().optional(),
          overdueNotifiedAt: z.coerce.date().nullable().optional(),
        })
        // The end time is stamped when a step is ticked and cleared when it is unticked.
        .transform((s) => ({
          ...s,
          completedAt: s.done ? s.completedAt ?? new Date() : null,
          ...(s.done ? { heldAt: null } : {}),
        }))
    )
    .max(30)
    .optional(),
  createdVia: z.enum(["manual", "ai"]).optional(),
  remindBefore: z.coerce.number().int().min(0).max(10080).optional(),
};

const createSchema = z.object(taskFields);
const updateSchema = z.object(taskFields).partial();

const badRequest = (res, error) =>
  res.status(400).json({
    error: {
      code: "VALIDATION_ERROR",
      message: error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "),
    },
  });

const notFound = (res) =>
  res.status(404).json({ error: { code: "NOT_FOUND", message: "Task not found" } });

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// The Main profile may use any of the person's categories; a company only its own.
async function categoryAllowed(categoryId, userId, company = null) {
  if (categoryId == null) return true;
  return Boolean(await Category.exists({ _id: categoryId, user: userId, ...(company ? { company } : {}) }));
}

// A task that belongs to a team follows the team's rules (who may edit, the review step), so it is
// changed from the team page only.
const teamLocked = (res) =>
  res.status(403).json({ error: { code: "TEAM_TASK", message: "This is a project task. Change it from the project page." } });
const isTeamTask = (id, userId) => Task.exists({ _id: id, user: userId, team: { $ne: null } });

const withCategory = (query) => query.populate("category", "name color");

export async function listTasks(req, res) {
  const userId = getUserId(req);
  const { status, priority, category, q, from, to } = req.query;
  const filter = { user: userId };

  if (status) filter.status = String(status);
  if (priority) filter.priority = String(priority);
  if (category && mongoose.isValidObjectId(category)) filter.category = category;
  if (q) {
    const rx = new RegExp(escapeRegex(String(q)), "i");
    filter.$or = [{ title: rx }, { description: rx }];
  }
  if (from || to) {
    filter.dueAt = {};
    if (from) filter.dueAt.$gte = new Date(from);
    if (to) filter.dueAt.$lte = new Date(to);
  }

  await topUpSeries(new mongoose.Types.ObjectId(userId));
  const tasks = await withCategory(Task.find(scoped(filter, await taskScope(req))).sort({ dueAt: 1, _id: -1 }));
  // Tasks without a due date go last.
  tasks.sort((a, b) => (a.dueAt ? 0 : 1) - (b.dueAt ? 0 : 1));
  res.json(tasks);
}

// ---- Export: tasks whose due date falls in a period, as an Excel or PDF file ----------------------

const exportQuery = z
  .object({
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a start date").default("2000-01-01"),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose an end date").default("2099-12-31"),
    // all=1: every task of every year (with or without a due date). The period is then ignored.
    all: z.enum(["0", "1"]).default("0"),
    status: z.enum(["all", "upcoming", "pending", "completed"]).default("all"),
    format: z.enum(["xlsx", "pdf"]).default("xlsx"),
    // Optional: only these tasks (comma-separated ids), for "share the ones I ticked".
    ids: z
      .string()
      .optional()
      .transform((v) => (v ? v.split(",").filter(Boolean) : null))
      .refine((v) => v === null || (v.length <= 2000 && v.every((id) => mongoose.isValidObjectId(id))), "Invalid task selection"),
  })
  .refine((v) => !Number.isNaN(Date.parse(`${v.from}T00:00:00Z`)) && !Number.isNaN(Date.parse(`${v.to}T00:00:00Z`)), "Invalid date")
  .refine((v) => v.to >= v.from, "The end date must not be before the start date")
  .refine((v) => v.all === "1" || (Date.parse(`${v.to}T00:00:00Z`) - Date.parse(`${v.from}T00:00:00Z`)) / 86400000 <= 3660, "Choose a period of up to 10 years, or use All years");

const CONTENT_TYPE = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
};

export async function exportTasks(req, res) {
  const parsed = exportQuery.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({ error: { code: "VALIDATION_ERROR", message: parsed.error.issues[0].message } });
  }
  const { status, format, ids } = parsed.data;
  const everything = parsed.data.all === "1";
  let { from, to } = parsed.data;
  const userId = getUserId(req);

  const user = await User.findById(userId).select("name timezone");
  const tz = user && isValidTimeZone(user.timezone) ? user.timezone : "Asia/Kolkata";
  const start = zonedToUtc(`${from}T00:00`, tz);
  const end = zonedToUtc(`${addDays(to, 1)}T00:00`, tz); // up to the end of the last day

  // Ticked tasks are matched by id (still only this user's); otherwise by period and status.
  const filter = ids ? { user: userId, _id: { $in: ids } } : everything ? { user: userId } : { user: userId, dueAt: { $gte: start, $lt: end } };
  if (!ids && status === "completed") filter.status = "completed";
  if (!ids && status === "pending") filter.status = { $ne: "completed" };
  if (!ids && status === "upcoming") {
    // Not done, and due from now on (inside the chosen period).
    filter.status = { $ne: "completed" };
    filter.dueAt = { $gte: new Date(Math.max(everything ? 0 : start.getTime(), Date.now())), ...(everything ? {} : { $lt: end }) };
  }

  const tasks = await withCategory(Task.find(scoped(filter, await taskScope(req))).sort({ dueAt: 1, _id: 1 }).limit(10000)).lean();
  if (everything || ids) {
    // The report header shows the span the tasks actually cover.
    const dates = tasks.map((t) => t.dueAt).filter(Boolean).map((d) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d)).sort();
    if (dates.length) {
      from = dates[0];
      to = dates[dates.length - 1];
    } else {
      from = to = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    }
  }
  // The report heading carries the company name when a company is chosen; the Main profile has none.
  const company = req.company ? await Company.findOne({ _id: req.company, user: userId }).select("name").lean() : null;
  const meta = {
    tz,
    from,
    to,
    owner: user?.name || "You",
    companyName: company?.name || null,
    filterLabel: ids ? `Selected tasks (${tasks.length})` : everything && status === "all" ? "All tasks, all years" : status === "all" ? "All tasks" : status === "completed" ? "Completed tasks" : status === "upcoming" ? "Upcoming tasks" : "Pending tasks",
  };
  const file = format === "pdf" ? await buildPdf({ tasks, meta }) : await buildXlsx({ tasks, meta });

  res.setHeader("Content-Type", CONTENT_TYPE[format]);
  res.setHeader("Content-Disposition", `attachment; filename="${everything ? "tasks_all_years" : `tasks_${from}_to_${to}`}.${format}"`);
  res.send(file);
}

// ---- Select-and-export: a plain table of the tasks the user ticked (or all of them), as CSV, Excel or PDF -------

const tableSchema = z.object({
  format: z.enum(["xlsx", "pdf"], { message: "Choose Excel or PDF" }),
  // Omitted = every task of this user (in the chosen company). Otherwise exactly these tasks.
  ids: z.array(objectId).min(1, "Select at least one task").max(5000, "Select up to 5000 tasks at a time").optional(),
});
const TABLE_TYPE = CONTENT_TYPE;

export async function exportTable(req, res) {
  const parsed = tableSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const { format, ids } = parsed.data;
  const userId = getUserId(req);
  const [user, company] = await Promise.all([
    User.findById(userId).select("name timezone"),
    req.company ? Company.findOne({ _id: req.company, user: userId }).select("name").lean() : null,
  ]);
  const tz = user && isValidTimeZone(user.timezone) ? user.timezone : "Asia/Kolkata";
  const filter = ids ? { user: userId, _id: { $in: [...new Set(ids)] } } : { user: userId };
  const tasks = await Task.find(scoped(filter, await taskScope(req)))
    .populate("category", "name")
    .populate("user", "name")
    .sort({ dueAt: 1, _id: 1 })
    .limit(10000)
    .lean();
  if (ids && tasks.length === 0) {
    return res.status(404).json({ error: { code: "NOT_FOUND", message: "The selected tasks were not found. They may have been deleted." } });
  }
  tasks.sort((a, b) => (a.dueAt ? 0 : 1) - (b.dueAt ? 0 : 1));

  const meta = { tz, owner: user?.name || "You", companyName: company?.name || null, label: ids ? "Selected tasks" : "All tasks" };
  const build = format === "pdf" ? buildTablePdf : buildTableXlsx;
  const file = await build({ tasks, meta });
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

  res.setHeader("Content-Type", TABLE_TYPE[format]);
  res.setHeader("Content-Disposition", `attachment; filename="tasks_export_${today}.${format}"`);
  res.setHeader("X-Export-Count", String(tasks.length));
  res.send(file);
}

// ---- Bulk actions on several tasks at once ---------------------------------------------------------------

const bulkSchema = z.object({
  action: z.enum(["complete", "pending", "delete"], { message: "Choose complete, pending or delete" }),
  ids: z.array(objectId).min(1, "Select at least one task").max(500, "Select up to 500 tasks at a time"),
});

// POST /api/tasks/bulk { action, ids }. Only the user's own personal tasks are changed; project tasks follow
// the project's rules and are skipped (and counted).
export async function bulkTasks(req, res) {
  const parsed = bulkSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const { action } = parsed.data;
  const ids = [...new Set(parsed.data.ids)];
  const own = scoped({ user: getUserId(req), _id: { $in: ids }, team: null }, await taskScope(req));

  let affected;
  if (action === "delete") {
    affected = (await Task.deleteMany(own)).deletedCount;
  } else if (action === "complete") {
    affected = (await Task.updateMany({ ...own, status: { $ne: "completed" } }, { $set: { status: "completed", completedAt: new Date() } })).matchedCount;
  } else {
    affected = (await Task.updateMany({ ...own, status: "completed" }, { $set: { status: "pending", completedAt: null } })).matchedCount;
  }
  const skipped = await Task.countDocuments(scoped({ user: getUserId(req), _id: { $in: ids }, team: { $ne: null } }, await taskScope(req)));
  res.json({ action, requested: ids.length, affected, skipped });
}

export async function getTask(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return notFound(res);
  const task = await withCategory(Task.findOne({ _id: req.params.id, user: getUserId(req) }));
  if (!task) return notFound(res);
  res.json(task);
}

export async function createTask(req, res) {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const userId = getUserId(req);
  const d = parsed.data;

  if (!(await categoryAllowed(d.category, userId, req.company))) {
    return res.status(400).json({ error: { code: "INVALID_CATEGORY", message: "Category not found" } });
  }
  if (d.team) return teamLocked(res); // team tasks are created on the team page, where roles are checked

  const task = await Task.create({
    ...d,
    user: userId,
    company: req.company, // the company chosen in the header (null = Main profile)
    completedAt: d.status === "completed" ? new Date() : null,
  });
  if (task.repeat !== "none" && !task.dueAt) {
    await Task.updateOne({ _id: task._id }, { $set: { repeat: "none" } }); // a repeating task needs a due time to repeat from
  } else {
    await startSeries(task);
  }
  res.status(201).json(await withCategory(Task.findById(task._id)));
}

export async function updateTask(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return notFound(res);
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const userId = getUserId(req);
  const d = parsed.data;
  delete d.team; // a task cannot be moved into or out of a team after it is created
  if (await isTeamTask(req.params.id, userId)) return teamLocked(res);

  if (Object.keys(d).length === 0) {
    return res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Nothing to update" } });
  }
  if (d.category !== undefined && !(await categoryAllowed(d.category, userId, req.company))) {
    return res.status(400).json({ error: { code: "INVALID_CATEGORY", message: "Category not found" } });
  }
  if (d.status !== undefined) {
    d.completedAt = d.status === "completed" ? new Date() : null;
  }
  // When every step is done the task is completed too. If a step is unticked again, a task that was
  // completed this way goes back to pending. Choosing a status by hand in the same request wins.
  if (d.subtasks !== undefined && d.status === undefined) {
    const before = await Task.findOne({ _id: req.params.id, user: userId }).select("status subtasks");
    if (!before) return notFound(res);
    const allDone = (list) => list.length > 0 && list.every((s) => s.done);
    if (allDone(d.subtasks) && before.status !== "completed") {
      d.status = "completed";
      d.completedAt = new Date();
    } else if (d.subtasks.length > 0 && !allDone(d.subtasks) && before.status === "completed" && allDone(before.subtasks)) {
      d.status = "pending";
      d.completedAt = null;
    }
  }
  // A changed due date (or reminder lead time) means reminders should fire again.
  if (d.dueAt !== undefined || d.remindBefore !== undefined) {
    const before = await Task.findOne({ _id: req.params.id, user: userId }).select("dueAt remindBefore");
    if (!before) return notFound(res);
    const oldDue = before.dueAt ? before.dueAt.getTime() : null;
    const newDue = d.dueAt === undefined ? oldDue : d.dueAt ? d.dueAt.getTime() : null;
    const newLead = d.remindBefore === undefined ? before.remindBefore : d.remindBefore;
    if (oldDue !== newDue || before.remindBefore !== newLead) {
      d.snoozedUntil = null;
      d.emailedDueSoonAt = null;
      d.emailedOverdueAt = null;
      d.pushedDueSoonAt = null;
      d.pushedOverdueAt = null;
    }
  }

  const task = await withCategory(
    Task.findOneAndUpdate({ _id: req.params.id, user: userId }, { $set: d }, { new: true })
  );
  if (!task) return notFound(res);
  if (d.repeat && d.repeat !== "none" && !task.seriesId) await startSeries(task); // an existing task was made repeating
  res.json(task);
}

export async function completeTask(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return notFound(res);
  if (await isTeamTask(req.params.id, getUserId(req))) return teamLocked(res);
  const task = await withCategory(
    Task.findOneAndUpdate(
      { _id: req.params.id, user: getUserId(req) },
      { $set: { status: "completed", completedAt: new Date(), heldAt: null } },
      { new: true }
    )
  );
  if (!task) return notFound(res);
  res.json(task);
}

export async function deleteTask(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return notFound(res);
  if (await isTeamTask(req.params.id, getUserId(req))) return teamLocked(res);
  const mine = { _id: req.params.id, user: getUserId(req) };
  // ?series=1 on a repeating task: this one and every later one that is not completed.
  if (req.query.series === "1") {
    const t = await Task.findOne(mine).select("seriesId dueAt");
    if (t?.seriesId) {
      await Task.deleteMany({
        user: getUserId(req),
        seriesId: t.seriesId,
        $or: [{ _id: t._id }, { dueAt: { $gte: t.dueAt }, status: { $ne: "completed" } }],
      });
      // The series ends before the deleted day, so opening the list never makes those days again.
      await Task.updateMany({ user: getUserId(req), seriesId: t.seriesId }, { $set: { repeatUntil: new Date(t.dueAt.getTime() - 1) } });
      return res.status(204).end();
    }
  }
  const result = await Task.deleteOne(mine);
  if (result.deletedCount === 0) return notFound(res);
  res.status(204).end();
}
