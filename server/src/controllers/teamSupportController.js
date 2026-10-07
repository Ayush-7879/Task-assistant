// Help requests ("Need Help"), direct requests ("Ask a Teammate") and goal blockers.
import mongoose from "mongoose";
import { z } from "zod";
import Support, { SUPPORT_KINDS, SUPPORT_STATUS } from "../models/Support.js";
import Task from "../models/Task.js";
import Goal from "../models/Goal.js";
import Attachment from "../models/Attachment.js";
import User from "../models/User.js";
import { loadTeam, fail, forbidden, badRequest } from "./teamController.js";
import { PRIORITIES, perm, logActivity, notify } from "../services/teamService.js";
import { saveAttachment, attachmentView, listAttachments, findAttachment, sendAttachment } from "../services/filesService.js";

const objectId = z.string().refine((v) => mongoose.isValidObjectId(v), "Invalid id");
const POPULATE = [
  { path: "requester", select: "name profileId" },
  { path: "assignee", select: "name profileId" },
  { path: "task", select: "title" },
  { path: "goal", select: "title owner" },
];

async function loadSupport(ctx, req, res) {
  const s = mongoose.isValidObjectId(req.params.sid) ? await Support.findOne({ _id: req.params.sid, team: ctx.team._id }).populate(POPULATE) : null;
  if (!s) fail(res, 404, "NOT_FOUND", "Request not found");
  return s;
}

function view(s, roles, files = 0) {
  const person = (u) => {
    if (!u) return null;
    const id = String(u._id);
    const info = roles.get(id);
    return { id, name: u.name || "Unknown", profileId: u.profileId || null, role: info?.role || null, title: info?.role === "member" ? info.title : null };
  };
  return {
    id: String(s._id),
    kind: s.kind,
    title: s.title,
    description: s.description,
    priority: s.priority,
    status: s.status,
    resolution: s.resolution,
    requester: person(s.requester),
    assignee: person(s.assignee),
    task: s.task ? { id: String(s.task._id), title: s.task.title } : null,
    goal: s.goal ? { id: String(s.goal._id), title: s.goal.title } : null,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
    resolvedAt: s.resolvedAt,
    files,
  };
}

export { view as supportView, POPULATE as SUPPORT_POPULATE };

const rolesOf = (team) => new Map(team.members.map((m) => [String(m.user), { role: m.role, title: m.title || null }]));

async function fileCounts(ids) {
  const rows = await Attachment.aggregate([{ $match: { support: { $in: ids } } }, { $group: { _id: "$support", n: { $sum: 1 } } }]);
  return new Map(rows.map((r) => [String(r._id), r.n]));
}

const leadersAndManagers = (team) => team.members.filter((m) => perm.moderate(m.role)).map((m) => m.user);
const nameOf = async (id) => (await User.findById(id).select("name"))?.name || "Someone";

// ---- Read ------------------------------------------------------------------------------------

// GET /api/teams/:id/support?kind=&status=&mine=1&goal=
export async function listSupport(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const q = z
    .object({ kind: z.enum(SUPPORT_KINDS).optional(), status: z.enum(SUPPORT_STATUS).optional(), mine: z.enum(["1"]).optional(), goal: objectId.optional() })
    .safeParse(req.query);
  if (!q.success) return badRequest(res, q.error);
  const me = req.user.id;

  const filter = { team: ctx.team._id };
  if (q.data.kind) filter.kind = q.data.kind;
  if (q.data.status) filter.status = q.data.status;
  if (q.data.goal) filter.goal = q.data.goal;
  if (q.data.mine) filter.$or = [{ requester: me }, { assignee: me }];

  const [rows, all] = await Promise.all([
    Support.find(filter).populate(POPULATE).sort({ createdAt: -1 }).limit(300),
    Support.find({ team: ctx.team._id }).select("kind status").lean(),
  ]);
  const files = await fileCounts(rows.map((r) => r._id));
  const roles = rolesOf(ctx.team);
  const by = (fn) => all.filter(fn).length;
  res.json({
    counts: {
      open: by((s) => s.status === "open"),
      in_progress: by((s) => s.status === "in_progress"),
      resolved: by((s) => s.status === "resolved"),
      help: by((s) => s.kind === "help"),
      ask: by((s) => s.kind === "ask"),
      blocker: by((s) => s.kind === "blocker"),
      blockersOpen: by((s) => s.kind === "blocker" && s.status !== "resolved"),
    },
    items: rows.map((s) => view(s, roles, files.get(String(s._id)) || 0)),
  });
}

// GET /api/teams/:id/support/:sid
export async function getSupport(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const s = await loadSupport(ctx, req, res);
  if (!s) return;
  const files = await listAttachments({ support: s._id }, req.user.id);
  res.json({ request: view(s, rolesOf(ctx.team), files.length), files });
}

// ---- Create ----------------------------------------------------------------------------------

const createSchema = z.object({
  kind: z.enum(SUPPORT_KINDS),
  title: z.string().trim().min(1, "Give the request a title").max(120),
  description: z.string().trim().max(2000).nullable().optional(),
  priority: z.enum(PRIORITIES).default("medium"),
  taskId: objectId.nullable().optional(),
  goalId: objectId.nullable().optional(),
  assigneeId: objectId.nullable().optional(), // who to ask (Ask a Teammate)
});

// POST /api/teams/:id/support
export async function createSupport(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const d = parsed.data;
  const me = String(req.user.id);

  if (d.kind === "ask") {
    if (!d.assigneeId) return fail(res, 400, "VALIDATION_ERROR", "Choose the teammate you want to ask");
    if (d.assigneeId === me) return fail(res, 400, "VALIDATION_ERROR", "Choose a teammate other than yourself");
    if (!ctx.team.members.some((m) => String(m.user) === d.assigneeId)) return fail(res, 400, "VALIDATION_ERROR", "That person is not in this project");
  } else if (d.assigneeId) {
    return fail(res, 400, "VALIDATION_ERROR", "Only a Leader can give a request to someone. Use Ask a Teammate to ask a person directly.");
  }
  if (d.kind === "blocker" && !d.goalId) return fail(res, 400, "VALIDATION_ERROR", "A blocker belongs to a goal");
  const goal = d.goalId ? await Goal.findOne({ _id: d.goalId, team: ctx.team._id }) : null;
  if (d.goalId && !goal) return fail(res, 400, "VALIDATION_ERROR", "That goal is not in this project");
  if (d.taskId && !(await Task.exists({ _id: d.taskId, team: ctx.team._id }))) return fail(res, 400, "VALIDATION_ERROR", "That task is not in this project");

  const s = await Support.create({
    team: ctx.team._id,
    kind: d.kind,
    title: d.title,
    description: d.description || null,
    priority: d.priority,
    task: d.taskId || null,
    goal: goal?._id || null,
    requester: me,
    assignee: d.kind === "ask" ? d.assigneeId : null,
  });
  await s.populate(POPULATE);
  const who = await nameOf(me);

  if (d.kind === "ask") {
    const target = await nameOf(d.assigneeId);
    await logActivity({ team: ctx.team, actor: me, type: "help_requested", text: `asked ${target} for help: “${s.title}”` });
    await notify({ users: [d.assigneeId], actor: me, team: ctx.team, type: "help", title: `${who} asked you for help`, message: s.title, push: true });
  } else if (d.kind === "help") {
    await logActivity({ team: ctx.team, actor: me, type: "help_requested", text: `asked for help: “${s.title}”` });
    await notify({ users: leadersAndManagers(ctx.team), actor: me, team: ctx.team, type: "help", title: `${who} needs help`, message: s.title });
  } else {
    await logActivity({ team: ctx.team, actor: me, type: "blocker_reported", goal, text: `reported a blocker on “${goal.title}”: “${s.title}”` });
    await notify({ users: [...leadersAndManagers(ctx.team), goal.owner], actor: me, team: ctx.team, type: "blocker", title: `Blocker reported on ${goal.title}`, message: `${who}: ${s.title}`, push: true });
  }
  res.status(201).json(view(s, rolesOf(ctx.team)));
}

// ---- Change -----------------------------------------------------------------------------------

const updateSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    description: z.string().trim().max(2000).nullable(),
    priority: z.enum(PRIORITIES),
    status: z.enum(SUPPORT_STATUS),
    assigneeId: objectId.nullable(),
    resolution: z.string().trim().max(1000).nullable(),
  })
  .partial();

// Who may move a request from one status to another.
function allowedMove({ from, to, isRequester, isAssignee, leader }) {
  if (from === to) return false;
  if (leader) return true;
  if (from === "open" && to === "in_progress") return isAssignee;
  if (from === "open" && to === "resolved") return isRequester || isAssignee;
  if (from === "in_progress" && to === "resolved") return isRequester || isAssignee;
  if (from === "in_progress" && to === "open") return isAssignee;
  if (from === "resolved") return isRequester; // reopen
  return false;
}

// PUT /api/teams/:id/support/:sid
export async function updateSupport(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const s = await loadSupport(ctx, req, res);
  if (!s) return;
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const d = parsed.data;
  if (Object.keys(d).length === 0) return fail(res, 400, "VALIDATION_ERROR", "Nothing to update");

  const me = String(req.user.id);
  const leader = perm.assignHelp(ctx.me.role);
  const isRequester = String(s.requester._id) === me;
  const isAssignee = Boolean(s.assignee) && String(s.assignee._id) === me;

  if ((d.title !== undefined || d.description !== undefined || d.priority !== undefined) && !(isRequester || leader)) {
    return forbidden(res, "Only the person who asked, or a Leader, can change the details");
  }
  if (d.assigneeId !== undefined) {
    if (!leader) return forbidden(res, "Only a Leader can assign a request to someone");
    if (d.assigneeId && !ctx.team.members.some((m) => String(m.user) === d.assigneeId)) return fail(res, 400, "VALIDATION_ERROR", "That person is not in this project");
    if (!d.assigneeId && s.kind === "ask") return fail(res, 400, "VALIDATION_ERROR", "A request to a teammate has to stay with a person");
  }
  if (d.status !== undefined && !allowedMove({ from: s.status, to: d.status, isRequester, isAssignee, leader })) {
    return forbidden(res, "You cannot move this request to that status");
  }

  const was = { status: s.status, assignee: s.assignee ? String(s.assignee._id) : null };
  if (d.title !== undefined) s.title = d.title;
  if (d.description !== undefined) s.description = d.description || null;
  if (d.priority !== undefined) s.priority = d.priority;
  if (d.assigneeId !== undefined) s.assignee = d.assigneeId;
  if (d.status !== undefined) {
    s.status = d.status;
    s.resolvedAt = d.status === "resolved" ? new Date() : null;
    if (d.status !== "resolved") s.resolution = null;
  }
  if (d.resolution !== undefined && s.status === "resolved") s.resolution = d.resolution || null;
  await s.save();
  await s.populate(POPULATE);

  const who = await nameOf(me);
  const requester = String(s.requester._id);
  const goal = s.goal?._id || null;
  const isBlocker = s.kind === "blocker";

  if (d.assigneeId !== undefined && d.assigneeId !== was.assignee && d.assigneeId) {
    const target = await nameOf(d.assigneeId);
    await logActivity({ team: ctx.team, actor: me, type: "help_assigned", goal, text: `assigned “${s.title}” to ${target}` });
    await notify({ users: [d.assigneeId], actor: me, team: ctx.team, type: isBlocker ? "blocker" : "help", title: isBlocker ? "A blocker was given to you" : "A help request was given to you", message: s.title, push: true });
  }
  if (d.status !== undefined && d.status !== was.status) {
    if (d.status === "in_progress") {
      await logActivity({ team: ctx.team, actor: me, type: "help_progress", goal, text: `is helping with “${s.title}”` });
      await notify({ users: [requester], actor: me, team: ctx.team, type: isBlocker ? "blocker" : "help", title: `${who} is working on your request`, message: s.title });
    } else if (d.status === "resolved") {
      await logActivity({ team: ctx.team, actor: me, type: isBlocker ? "blocker_resolved" : "help_resolved", goal, text: isBlocker ? `resolved the blocker “${s.title}”` : `resolved “${s.title}”` });
      await notify({ users: [requester, s.goal?.owner], actor: me, team: ctx.team, type: isBlocker ? "blocker" : "help", title: isBlocker ? "A blocker was resolved" : "Your request was resolved", message: `${who}: ${s.title}` });
    } else {
      await logActivity({ team: ctx.team, actor: me, type: "help_progress", goal, text: `reopened “${s.title}”` });
    }
  }
  res.json(view(s, rolesOf(ctx.team), await Attachment.countDocuments({ support: s._id })));
}

// POST /api/teams/:id/support/:sid/take - any teammate picks up an open request nobody has yet
export async function takeSupport(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const s = await loadSupport(ctx, req, res);
  if (!s) return;
  const me = String(req.user.id);
  if (s.kind === "ask") return fail(res, 400, "VALIDATION_ERROR", "This request was sent to a specific person");
  if (s.status !== "open" || s.assignee) return fail(res, 400, "VALIDATION_ERROR", "Someone is already on this request");
  if (String(s.requester._id) === me) return fail(res, 400, "VALIDATION_ERROR", "You cannot pick up your own request");
  s.assignee = me;
  s.status = "in_progress";
  await s.save();
  await s.populate(POPULATE);
  const who = await nameOf(me);
  await logActivity({ team: ctx.team, actor: me, type: "help_progress", goal: s.goal?._id || null, text: `is helping with “${s.title}”` });
  await notify({ users: [s.requester._id], actor: me, team: ctx.team, type: s.kind === "blocker" ? "blocker" : "help", title: `${who} is helping with your request`, message: s.title, push: true });
  res.json(view(s, rolesOf(ctx.team)));
}

// DELETE /api/teams/:id/support/:sid - the person who asked (until it is resolved), or a Leader
export async function deleteSupport(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const s = await loadSupport(ctx, req, res);
  if (!s) return;
  const mine = String(s.requester._id) === String(req.user.id);
  if (!(perm.assignHelp(ctx.me.role) || (mine && s.status !== "resolved"))) return forbidden(res, "Only the person who asked (before it is resolved), or a Leader, can delete this request");
  await Attachment.deleteMany({ support: s._id });
  await s.deleteOne();
  res.json({ ok: true });
}

// ---- Files on a request ----------------------------------------------------------------------

export async function uploadSupportFile(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const s = await loadSupport(ctx, req, res);
  if (!s) return;
  const { file, error } = await saveAttachment({ team: ctx.team._id, scope: { support: s._id }, body: req.body, userId: req.user.id });
  if (error) return fail(res, ...error);
  res.status(201).json(attachmentView(file, req.user.id, await nameOf(req.user.id)));
}

export async function downloadSupportFile(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const s = await loadSupport(ctx, req, res);
  if (!s) return;
  const file = await findAttachment({ support: s._id }, req.params.fileId, { withData: true });
  if (!file) return fail(res, 404, "NOT_FOUND", "File not found");
  sendAttachment(res, file);
}

export async function deleteSupportFile(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const s = await loadSupport(ctx, req, res);
  if (!s) return;
  const file = await findAttachment({ support: s._id }, req.params.fileId);
  if (!file) return fail(res, 404, "NOT_FOUND", "File not found");
  if (String(file.uploadedBy) !== String(req.user.id) && !perm.assignHelp(ctx.me.role)) return forbidden(res, "Only the person who uploaded a file, or a Leader, can remove it");
  await file.deleteOne();
  res.json({ ok: true });
}

