import mongoose from "mongoose";
import { z } from "zod";
import Mom from "../models/Mom.js";
import MomImage from "../models/MomImage.js";
import Task from "../models/Task.js";
import { AiError, momAssist } from "../services/aiService.js";
import { timeZoneOf } from "../services/teamService.js";
import { zonedToUtc } from "../utils/time.js";
import { ownCompany } from "../utils/companyScope.js";

const MAX_IMAGE = 2 * 1024 * 1024; // 2 MB after the browser has shrunk the photo
const MAX_IMAGES = 8;
const IMAGE_TYPES = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif" };
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

const fail = (res, status, code, message) => res.status(status).json({ error: { code, message } });
const notFound = (res) => fail(res, 404, "NOT_FOUND", "Meeting not found");

const text = (max) => z.string().max(max).optional();
const fields = {
  title: z.string().trim().min(1, "Give the meeting a title").max(160),
  meetingAt: z.coerce.date().optional(),
  location: text(120),
  attendees: z.array(z.string().trim().min(1).max(80)).max(40).optional(),
  agenda: text(3000),
  notes: text(20000),
  summary: text(2500),
  keyPoints: z.array(z.string().trim().min(1).max(300)).max(10).optional(),
  decisions: z.array(z.string().trim().min(1).max(300)).max(10).optional(),
  actionItems: z
    .array(
      z.object({
        id: z.string().optional(),
        text: z.string().trim().min(1).max(200),
        owner: z.string().trim().max(80).optional(),
        dueDate: z.string().max(10).optional(),
        done: z.boolean().optional(),
      })
    )
    .max(30)
    .optional(),
  pinned: z.boolean().optional(),
};
const createSchema = z.object(fields);
const updateSchema = z.object(fields).partial();

const mine = (req) => ({ user: req.user.id, ...ownCompany(req) });

const imageView = (i) => ({ id: String(i._id), name: i.name, caption: i.caption, mime: i.mime, size: i.size, createdAt: i.createdAt });

// What the screens receive. Pictures are listed (never their bytes).
function view(m, images = []) {
  return {
    id: String(m._id),
    title: m.title,
    meetingAt: m.meetingAt,
    location: m.location,
    attendees: m.attendees,
    agenda: m.agenda,
    notes: m.notes,
    summary: m.summary,
    keyPoints: m.keyPoints,
    decisions: m.decisions,
    actionItems: m.actionItems.map((a) => ({
      id: String(a._id),
      text: a.text,
      owner: a.owner,
      dueDate: a.dueDate,
      done: a.done,
      task: a.task ? String(a.task) : null,
    })),
    pinned: m.pinned,
    aiAt: m.aiAt,
    createdAt: m.createdAt,
    updatedAt: m.updatedAt,
    images: images.map(imageView),
  };
}

const viewWithImages = async (m) => view(m, await MomImage.find({ mom: m._id }).sort({ createdAt: 1 }));

// Sends the 404 itself and returns null when the meeting is not this person's.
async function load(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    notFound(res);
    return null;
  }
  const m = await Mom.findOne({ _id: req.params.id, ...mine(req) });
  if (!m) notFound(res);
  return m;
}

// Keeps the ids of action items that already exist (so a task link survives an edit).
function mergeActions(current, incoming) {
  const byId = new Map(current.map((a) => [String(a._id), a]));
  return incoming.map((a) => {
    const old = a.id && byId.get(a.id);
    return {
      ...(old ? { _id: old._id, task: old.task } : {}),
      text: a.text,
      owner: a.owner || "",
      dueDate: DATE_ONLY.test(a.dueDate || "") ? a.dueDate : "",
      done: Boolean(a.done),
    };
  });
}

// GET /api/moms?q=
export async function list(req, res) {
  const filter = mine(req);
  const q = String(req.query.q || "").trim().slice(0, 80);
  if (q) {
    const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [{ title: rx }, { notes: rx }, { summary: rx }, { attendees: rx }, { location: rx }];
  }
  const rows = await Mom.find(filter).sort({ pinned: -1, meetingAt: -1 }).limit(200);
  const counts = await MomImage.aggregate([{ $match: { mom: { $in: rows.map((r) => r._id) } } }, { $group: { _id: "$mom", n: { $sum: 1 } } }]);
  const imageCount = new Map(counts.map((c) => [String(c._id), c.n]));
  res.json(
    rows.map((m) => ({
      id: String(m._id),
      title: m.title,
      meetingAt: m.meetingAt,
      location: m.location,
      attendees: m.attendees,
      pinned: m.pinned,
      hasSummary: Boolean(m.summary),
      preview: (m.summary || m.notes || m.agenda || "").slice(0, 140),
      images: imageCount.get(String(m._id)) || 0,
      actionsOpen: m.actionItems.filter((a) => !a.done).length,
      actionsTotal: m.actionItems.length,
    }))
  );
}

// GET /api/moms/:id
export async function get(req, res) {
  const m = await load(req, res);
  if (m) res.json(await viewWithImages(m));
}

// POST /api/moms
export async function create(req, res) {
  const p = createSchema.safeParse(req.body);
  if (!p.success) return fail(res, 400, "VALIDATION_ERROR", p.error.issues.map((i) => i.message).join("; "));
  const { actionItems = [], ...rest } = p.data;
  const m = await Mom.create({ ...rest, actionItems: mergeActions([], actionItems), ...mine(req) });
  res.status(201).json(view(m));
}

// PUT /api/moms/:id
export async function update(req, res) {
  const m = await load(req, res);
  if (!m) return;
  const p = updateSchema.safeParse(req.body);
  if (!p.success) return fail(res, 400, "VALIDATION_ERROR", p.error.issues.map((i) => i.message).join("; "));
  const { actionItems, ...rest } = p.data;
  Object.assign(m, rest);
  if (actionItems) m.actionItems = mergeActions(m.actionItems, actionItems);
  await m.save();
  res.json(await viewWithImages(m));
}

// DELETE /api/moms/:id
export async function remove(req, res) {
  const m = await load(req, res);
  if (!m) return;
  await MomImage.deleteMany({ mom: m._id });
  await m.deleteOne();
  res.status(204).end();
}

// POST /api/moms/:id/ai - writes summary, key points, decisions and action items from the notes
export async function assist(req, res) {
  const m = await load(req, res);
  if (!m) return;
  if ((m.notes || "").trim().length < 20) return fail(res, 400, "NOT_ENOUGH", "Write a few lines of notes first, then ask for the summary");
  try {
    const out = await momAssist({
      title: m.title,
      agenda: m.agenda,
      attendees: m.attendees,
      notes: m.notes,
      timeZone: await timeZoneOf(req.user.id),
    });
    m.summary = out.summary;
    m.keyPoints = out.keyPoints;
    m.decisions = out.decisions;
    // New suggestions are added after what is already there; the same sentence is never added twice.
    const have = new Set(m.actionItems.map((a) => a.text.toLowerCase()));
    for (const a of out.actionItems) {
      if (have.has(a.text.toLowerCase())) continue;
      m.actionItems.push({ text: a.text, owner: a.owner || "", dueDate: DATE_ONLY.test(a.dueDate || "") ? a.dueDate : "" });
    }
    m.aiAt = new Date();
    await m.save();
    res.json(await viewWithImages(m));
  } catch (err) {
    if (err instanceof AiError) return fail(res, err.status, err.code, err.message);
    throw err;
  }
}

// POST /api/moms/:id/actions/:aid/task - turns an action item into one of your own tasks
export async function actionToTask(req, res) {
  const m = await load(req, res);
  if (!m) return;
  const a = mongoose.isValidObjectId(req.params.aid) ? m.actionItems.id(req.params.aid) : null;
  if (!a) return fail(res, 404, "NOT_FOUND", "Action item not found");
  if (a.task && (await Task.exists({ _id: a.task, user: req.user.id }))) return fail(res, 400, "ALREADY_TASK", "This action item is already a task");
  const tz = await timeZoneOf(req.user.id);
  const task = await Task.create({
    user: req.user.id,
    company: req.company,
    title: a.text,
    description: `From meeting: ${m.title}${a.owner ? `\nOwner: ${a.owner}` : ""}`,
    dueAt: a.dueDate ? zonedToUtc(`${a.dueDate} 18:00`, tz) : null,
  });
  a.task = task._id;
  await m.save();
  res.status(201).json({ taskId: String(task._id), actionItemId: String(a._id) });
}

// ---- Pictures ----

// POST /api/moms/:id/images { name, data (base64), caption }
export async function addImage(req, res) {
  const m = await load(req, res);
  if (!m) return;
  const p = z.object({ name: z.string().trim().min(1).max(200), data: z.string().min(1), caption: z.string().max(200).optional() }).safeParse(req.body);
  if (!p.success) return fail(res, 400, "VALIDATION_ERROR", "Choose a picture");
  const name = p.data.name.replace(/[\\/\u0000-\u001f]/g, "_").slice(-160);
  const ext = name.includes(".") ? name.split(".").pop().toLowerCase() : "";
  if (!IMAGE_TYPES[ext]) return fail(res, 400, "BAD_FILE_TYPE", "Only PNG, JPG, WEBP or GIF pictures can be added");
  const buffer = Buffer.from(p.data.data.replace(/^data:[^,]*,/, ""), "base64");
  if (!buffer.length) return fail(res, 400, "VALIDATION_ERROR", "The picture is empty");
  if (buffer.length > MAX_IMAGE) return fail(res, 413, "FILE_TOO_LARGE", "Pictures can be up to 2 MB");
  if ((await MomImage.countDocuments({ mom: m._id })) >= MAX_IMAGES) return fail(res, 400, "TOO_MANY_FILES", `Up to ${MAX_IMAGES} pictures per meeting`);
  const img = await MomImage.create({ mom: m._id, user: req.user.id, name, caption: p.data.caption || "", mime: IMAGE_TYPES[ext], size: buffer.length, data: buffer });
  res.status(201).json(imageView(img));
}

// GET /api/moms/:id/images/:imageId (the picture itself)
export async function getImage(req, res) {
  const m = await load(req, res);
  if (!m) return;
  if (!mongoose.isValidObjectId(req.params.imageId)) return notFound(res);
  const img = await MomImage.findOne({ _id: req.params.imageId, mom: m._id }).select("+data");
  if (!img) return notFound(res);
  res.set({ "Content-Type": img.mime, "Content-Length": img.data.length, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" });
  res.send(img.data);
}

// PATCH /api/moms/:id/images/:imageId { caption }
export async function captionImage(req, res) {
  const m = await load(req, res);
  if (!m) return;
  const p = z.object({ caption: z.string().trim().max(200) }).safeParse(req.body);
  if (!p.success) return fail(res, 400, "VALIDATION_ERROR", "Caption is too long");
  if (!mongoose.isValidObjectId(req.params.imageId)) return notFound(res);
  const img = await MomImage.findOneAndUpdate({ _id: req.params.imageId, mom: m._id }, { caption: p.data.caption }, { new: true });
  if (!img) return notFound(res);
  res.json(imageView(img));
}

// DELETE /api/moms/:id/images/:imageId
export async function removeImage(req, res) {
  const m = await load(req, res);
  if (!m) return;
  if (!mongoose.isValidObjectId(req.params.imageId)) return notFound(res);
  await MomImage.deleteOne({ _id: req.params.imageId, mom: m._id });
  res.status(204).end();
}
