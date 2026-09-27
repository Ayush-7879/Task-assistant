import mongoose from "mongoose";
import { z } from "zod";
import Task from "../models/Task.js";
import Category from "../models/Category.js";

// The logged-in user id comes from the JWT (see middleware/auth.js).
const getUserId = (req) => req.user.id;

const objectId = z.string().refine((v) => mongoose.isValidObjectId(v), "Invalid id");

const taskFields = {
  title: z.string().trim().min(1, "Title is required").max(255),
  description: z.string().max(5000).nullable().optional(),
  priority: z.enum(["low", "medium", "high"]).optional(),
  status: z.enum(["pending", "in_progress", "completed"]).optional(),
  dueAt: z.coerce.date().nullable().optional(),
  category: objectId.nullable().optional(),
  estimatedMinutes: z.coerce.number().int().positive().nullable().optional(),
  subtasks: z
    .array(z.object({ title: z.string().trim().min(1).max(200), done: z.boolean().default(false) }))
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

async function categoryAllowed(categoryId, userId) {
  if (categoryId == null) return true;
  return Boolean(await Category.exists({ _id: categoryId, user: userId }));
}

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

  const tasks = await withCategory(Task.find(filter).sort({ dueAt: 1, _id: -1 }));
  // Tasks without a due date go last.
  tasks.sort((a, b) => (a.dueAt ? 0 : 1) - (b.dueAt ? 0 : 1));
  res.json(tasks);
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

  if (!(await categoryAllowed(d.category, userId))) {
    return res.status(400).json({ error: { code: "INVALID_CATEGORY", message: "Category not found" } });
  }

  const task = await Task.create({
    ...d,
    user: userId,
    completedAt: d.status === "completed" ? new Date() : null,
  });
  res.status(201).json(await withCategory(Task.findById(task._id)));
}

export async function updateTask(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return notFound(res);
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const userId = getUserId(req);
  const d = parsed.data;

  if (Object.keys(d).length === 0) {
    return res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Nothing to update" } });
  }
  if (d.category !== undefined && !(await categoryAllowed(d.category, userId))) {
    return res.status(400).json({ error: { code: "INVALID_CATEGORY", message: "Category not found" } });
  }
  if (d.status !== undefined) {
    d.completedAt = d.status === "completed" ? new Date() : null;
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
  res.json(task);
}

export async function completeTask(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return notFound(res);
  const task = await withCategory(
    Task.findOneAndUpdate(
      { _id: req.params.id, user: getUserId(req) },
      { $set: { status: "completed", completedAt: new Date() } },
      { new: true }
    )
  );
  if (!task) return notFound(res);
  res.json(task);
}

export async function deleteTask(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return notFound(res);
  const result = await Task.deleteOne({ _id: req.params.id, user: getUserId(req) });
  if (result.deletedCount === 0) return notFound(res);
  res.status(204).end();
}
