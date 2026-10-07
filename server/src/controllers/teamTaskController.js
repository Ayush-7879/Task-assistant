// Team tasks: create and assign, change status, time tracking, comments with @mentions, file attachments.
// Every rule is checked here on the server (see perm in teamService.js).
import mongoose from "mongoose";
import { z } from "zod";
import Team from "../models/Team.js";
import Task from "../models/Task.js";
import User from "../models/User.js";
import Goal from "../models/Goal.js";
import Comment from "../models/Comment.js";
import Activity from "../models/Activity.js";
import Attachment from "../models/Attachment.js";
import { buildTableXlsx, buildTablePdf } from "../services/taskTableExport.js";
import { saveAttachment, attachmentView, findAttachment, sendAttachment } from "../services/filesService.js";
import { loadTeam, fail, forbidden, notFound, badRequest } from "./teamController.js";
import {
  PRIORITIES, STATUSES, STATUS_LABEL, POPULATE, perm,
  timeZoneOf, memberLookup, taskView, stopTimer, logActivity, notify, resolveMentions, memberList, touchTask, notifyManagers, canEdit, fieldLabel,
} from "../services/teamService.js";

const objectId = z.string().refine((v) => mongoose.isValidObjectId(v), "Invalid id");
const DUE_GROUPS = ["overdue", "today", "tomorrow", "upcoming", "none"];

// The task named in the URL, but only if it belongs to this team.
// Anyone @mentioned in the task's title or description (other than the person responsible) is added to the task
// and told about it. Used when a task is created or its text is edited.
async function addMentioned({ ctx, task, text, me, members }) {
  const mentioned = resolveMentions(text || "", members).filter((id) => id !== me);
  const have = new Set([String(task.user?._id || task.user), ...(task.participants || []).map((p) => String(p._id || p))]);
  const added = mentioned.filter((id) => !have.has(id));
  if (!added.length) return;
  await Task.updateOne({ _id: task._id }, { $addToSet: { participants: { $each: added } } });
  task.participants = [...have].slice(1).concat(added);
  await task.populate({ path: "participants", select: "name profileId" });
  const who = (id) => members.find((m) => m.userId === String(id))?.name || "someone";
  await logActivity({ team: ctx.team, actor: me, type: "task_participant_added", task, text: `added ${added.map(who).join(", ")} to “${task.title}”` });
  await notify({ users: added, actor: me, team: ctx.team, task, type: "mention", title: `${who(me)} added you to a task`, message: `“${task.title}”`, push: true });
}

async function loadTask(ctx, req, res) {
  const { taskId } = req.params;
  const task = mongoose.isValidObjectId(taskId)
    ? await Task.findOne({ _id: taskId, team: ctx.team._id }).populate(POPULATE)
    : null;
  if (!task) {
    fail(res, 404, "NOT_FOUND", "Task not found");
    return null;
  }
  return task;
}

const isAssignee = (task, userId) => String(task.user?._id || task.user) === String(userId);

async function counts(ids) {
  const [files, comments] = await Promise.all([
    Attachment.aggregate([{ $match: { task: { $in: ids } } }, { $group: { _id: "$task", n: { $sum: 1 } } }]),
    Comment.aggregate([{ $match: { task: { $in: ids } } }, { $group: { _id: "$task", n: { $sum: 1 } } }]),
  ]);
  return { files: new Map(files.map((r) => [String(r._id), r.n])), comments: new Map(comments.map((r) => [String(r._id), r.n])) };
}

export async function viewsOf(ctx, tasks, userId) {
  const tz = await timeZoneOf(userId);
  const lookup = memberLookup(ctx.team);
  const now = new Date();
  const c = await counts(tasks.map((t) => t._id));
  return tasks.map((t) => ({
    ...taskView(t, lookup, { now, tz, attachments: c.files.get(String(t._id)) || 0 }),
    comments: c.comments.get(String(t._id)) || 0,
  }));
}

// ---- List, create, read ----------------------------------------------------------------------

// GET /api/teams/:id/tasks?assignee=&status=&priority=&due=
export async function listTeamTasks(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const q = z
    .object({
      assignee: objectId.optional(),
      status: z.enum(STATUSES).optional(),
      priority: z.enum(PRIORITIES).optional(),
      due: z.enum(DUE_GROUPS).optional(),
    })
    .safeParse(req.query);
  if (!q.success) return badRequest(res, q.error);

  const filter = { team: ctx.team._id };
  if (q.data.assignee) filter.user = q.data.assignee;
  if (q.data.status) filter.status = q.data.status;
  if (q.data.priority) filter.priority = q.data.priority;

  const tasks = await Task.find(filter).populate(POPULATE).sort({ dueAt: 1, createdAt: -1 }).limit(500);
  let views = await viewsOf(ctx, tasks, req.user.id);
  if (q.data.due) views = views.filter((t) => t.dueGroup === q.data.due);
  res.json({ total: views.length, tasks: views });
}

const createSchema = z.object({
  title: z.string().trim().min(1, "Give the task a title").max(255),
  description: z.string().trim().max(5000).nullable().optional(),
  assigneeId: objectId.optional(),
  priority: z.enum(PRIORITIES).default("medium"),
  dueAt: z.coerce.date().nullable().optional(),
  status: z.enum(STATUSES).optional(),
  estimatedMinutes: z.coerce.number().int().positive().max(100000).nullable().optional(),
  goalId: objectId.nullable().optional(),
  source: z.enum(["discussion"]).nullable().optional(),
});

async function checkGoal(ctx, goalId) {
  return !goalId || Boolean(await Goal.exists({ _id: goalId, team: ctx.team._id }));
}

// POST /api/teams/:id/tasks - a Leader can give a task to anyone; everyone else adds tasks for themselves
export async function createTeamTask(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const d = parsed.data;
  const leader = perm.manageTasks(ctx.me.role);
  const me = String(req.user.id);

  const assigneeId = d.assigneeId || me;
  if (assigneeId !== me && !leader) return forbidden(res, "Only a Leader can assign a task to someone else");
  if (!ctx.team.members.some((m) => String(m.user) === assigneeId)) return fail(res, 400, "VALIDATION_ERROR", "The assignee must be a member of this project");
  if (d.status && d.status !== "pending" && !leader) return forbidden(res, "Only a Leader can set the status when creating a task");
  if (d.goalId && !leader) return forbidden(res, "Only a Leader can link a task to a goal");
  if (!(await checkGoal(ctx, d.goalId))) return fail(res, 400, "VALIDATION_ERROR", "That goal is not in this project");

  const now = new Date();
  const status = d.status || "pending";
  const task = await Task.create({
    user: assigneeId,
    createdBy: me,
    team: ctx.team._id,
    title: d.title,
    description: d.description || null,
    priority: d.priority,
    dueAt: d.dueAt ?? null,
    estimatedMinutes: d.estimatedMinutes ?? null,
    goal: d.goalId || null,
    source: d.source || null,
    status,
    startedAt: status === "pending" ? null : now,
    endedAt: status === "review" || status === "completed" ? now : null,
    completedAt: status === "completed" ? now : null,
    createdVia: "manual",
  });
  await task.populate(POPULATE);

  const members = await memberList(ctx.team);
  const who = (id) => members.find((m) => m.userId === String(id))?.name || "someone";
  await logActivity({ team: ctx.team, actor: me, type: "task_created", task, goal: task.goal, text: `created the task “${task.title}”` });
  if (assigneeId !== me) {
    await logActivity({ team: ctx.team, actor: me, type: "task_assigned", task, text: `assigned “${task.title}” to ${who(assigneeId)}` });
    await notify({
      users: [assigneeId],
      actor: me,
      team: ctx.team,
      task,
      type: "assigned",
      title: "New task assigned to you",
      message: `${who(me)} assigned you “${task.title}”`,
      push: true,
    });
  }
  await addMentioned({ ctx, task, text: `${task.title}\n${task.description || ""}`, me, members });
  res.status(201).json((await viewsOf(ctx, [task], me))[0]);
}

// GET /api/teams/:id/tasks/:taskId - the task with its files and its own history
export async function getTeamTask(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const task = await loadTask(ctx, req, res);
  if (!task) return;

  const [files, history] = await Promise.all([
    Attachment.find({ task: task._id }).populate("uploadedBy", "name").sort({ createdAt: 1 }),
    Activity.find({ task: task._id }).populate("actor", "name").sort({ createdAt: -1 }).limit(30),
  ]);
  res.json({
    task: (await viewsOf(ctx, [task], req.user.id))[0],
    files: files.map((f) => attachmentView(f, req.user.id)),
    history: history.map((h) => ({ id: String(h._id), type: h.type, text: h.text, createdAt: h.createdAt, actor: h.actor?.name || "Someone" })),
  });
}

// ---- Edit and delete (Leader) ----------------------------------------------------------------

const updateSchema = z
  .object({
    title: z.string().trim().min(1, "Give the task a title").max(255),
    description: z.string().trim().max(5000).nullable(),
    assigneeId: objectId,
    priority: z.enum(PRIORITIES),
    dueAt: z.coerce.date().nullable(),
    estimatedMinutes: z.coerce.number().int().positive().max(100000).nullable(),
    goalId: objectId.nullable(),
  })
  .partial();

// PUT /api/teams/:id/tasks/:taskId
export async function updateTeamTask(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  if (!canEdit(ctx.me)) return forbidden(res, "You have View access only. Ask a Manager for Edit access.");
  const task = await loadTask(ctx, req, res);
  if (!task) return;
  const full = perm.manageTasks(ctx.me.role);
  const mine = isAssignee(task, req.user.id) || (task.participants || []).some((p) => String(p._id || p) === String(req.user.id));
  if (!full && !mine) return forbidden(res, "You can edit only the tasks you are working on");
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const d = parsed.data;
  if (Object.keys(d).length === 0) return fail(res, 400, "VALIDATION_ERROR", "Nothing to update");
  if (!full && (d.assigneeId !== undefined || d.goalId !== undefined)) return forbidden(res, "Only a Leader or Manager can change who is responsible or the goal");
  if (d.assigneeId && !ctx.team.members.some((m) => String(m.user) === d.assigneeId)) return fail(res, 400, "VALIDATION_ERROR", "The assignee must be a member of this project");
  if (!(await checkGoal(ctx, d.goalId))) return fail(res, 400, "VALIDATION_ERROR", "That goal is not in this project");

  const me = String(req.user.id);
  const members = await memberList(ctx.team);
  const who = (id) => members.find((m) => m.userId === String(id))?.name || "someone";
  const before = {
    priority: task.priority, assignee: String(task.user._id), title: task.title, due: task.dueAt?.getTime() ?? null,
    description: task.description || null, estimatedMinutes: task.estimatedMinutes ?? null, goal: task.goal ? String(task.goal._id || task.goal) : null,
  };
  const tz = await timeZoneOf(me);
  const day = (v) => (v ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: tz }).format(new Date(v)) : "none");
  const clip = (v) => { const t = String(v ?? "").replace(/\s+/g, " ").trim(); return t.length > 40 ? `${t.slice(0, 37)}...` : t || "empty"; };

  if (d.title !== undefined) task.title = d.title;
  if (d.description !== undefined) task.description = d.description || null;
  if (d.priority !== undefined) task.priority = d.priority;
  if (d.dueAt !== undefined) task.dueAt = d.dueAt;
  if (d.estimatedMinutes !== undefined) task.estimatedMinutes = d.estimatedMinutes;
  if (d.goalId !== undefined) task.goal = d.goalId;
  if (d.assigneeId !== undefined) task.user = d.assigneeId;
  await task.save();
  await task.populate(POPULATE);

  if (d.assigneeId !== undefined && d.assigneeId !== before.assignee) {
    await logActivity({ team: ctx.team, actor: me, type: "task_assigned", task, text: `assigned “${task.title}” to ${who(d.assigneeId)}` });
    await notify({ users: [d.assigneeId], actor: me, team: ctx.team, task, type: "assigned", title: "New task assigned to you", message: `${who(me)} assigned you “${task.title}”`, push: true });
  }
  if (d.title !== undefined || d.description !== undefined) {
    await addMentioned({ ctx, task, text: `${task.title}
${task.description || ""}`, me, members });
  }

  // One history line that says exactly what changed: old value -> new value.
  const changes = [];
  if (d.title !== undefined && d.title !== before.title) changes.push(`${fieldLabel("title")} from “${clip(before.title)}” to “${clip(task.title)}”`);
  if (d.description !== undefined && (d.description || null) !== before.description) changes.push("the description");
  if (d.priority !== undefined && d.priority !== before.priority) changes.push(`${fieldLabel("priority")} from ${before.priority} to ${task.priority}`);
  if (d.dueAt !== undefined && (d.dueAt?.getTime() ?? null) !== before.due) changes.push(`${fieldLabel("dueAt")} from ${day(before.due)} to ${day(task.dueAt)}`);
  if (d.estimatedMinutes !== undefined && d.estimatedMinutes !== before.estimatedMinutes) changes.push(`${fieldLabel("estimatedMinutes")} from ${before.estimatedMinutes ?? "none"} to ${task.estimatedMinutes ?? "none"} min`);
  if (d.assigneeId !== undefined && d.assigneeId !== before.assignee) changes.push(`${fieldLabel("assignee")} from ${who(before.assignee)} to ${who(d.assigneeId)}`);
  if (d.goalId !== undefined && (d.goalId || null) !== before.goal) changes.push("the goal");
  if (changes.length) {
    const summary = `changed ${changes.join("; ")}`;
    await logActivity({ team: ctx.team, actor: me, type: "task_edited", task, text: `edited “${clip(task.title)}”: ${summary}`.slice(0, 400) });
    await touchTask(task, me);
    await task.populate({ path: "lastModifiedBy", select: "name profileId" });
    if (ctx.me.role !== "manager") await notifyManagers({ team: ctx.team, task, actor: me, text: summary });
  }
  res.json((await viewsOf(ctx, [task], me))[0]);
}

// DELETE /api/teams/:id/tasks/:taskId
export async function deleteTeamTask(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  if (!ctx.top) return forbidden(res, "Only the Manager can delete project tasks");
  const task = await loadTask(ctx, req, res);
  if (!task) return;
  await Promise.all([Comment.deleteMany({ task: task._id }), Attachment.deleteMany({ task: task._id })]);
  await logActivity({ team: ctx.team, actor: req.user.id, type: "task_deleted", text: `deleted the task “${task.title}”` });
  await task.deleteOne();
  res.json({ ok: true });
}

// ---- Status: To Do -> In Progress -> Review -> Completed -------------------------------------

// Who may move a task from one status to another.
function allowedMove({ from, to, role, assignee }) {
  if (from === to) return false;
  if (perm.manageTasks(role)) return true; // Leader: any move
  if (perm.review(role) && ((from === "review" && (to === "completed" || to === "in_progress")) || (from === "completed" && to === "in_progress"))) return true;
  const own = { pending: ["in_progress", "review"], in_progress: ["pending", "review"], review: ["in_progress"], completed: [] };
  return assignee && own[from].includes(to);
}

async function applyStatus(ctx, task, to, actorId, { text } = {}) {
  const now = new Date();
  const from = task.status;
  if (to === "completed") {
    stopTimer(task, now);
    task.endedAt ||= now;
    task.completedAt = now;
    task.heldAt = null;
  } else if (to === "review") {
    stopTimer(task, now);
    task.endedAt = now;
    task.completedAt = null;
    task.heldAt = null;
  } else if (to === "in_progress") {
    task.endedAt = null;
    task.completedAt = null;
    task.heldAt = null;
    task.startedAt ||= now;
  } else {
    stopTimer(task, now);
    task.endedAt = null;
    task.completedAt = null;
  }
  task.status = to;
  await task.save();

  const members = await memberList(ctx.team);
  const who = (id) => members.find((m) => m.userId === String(id))?.name || "someone";
  await logActivity({
    team: ctx.team,
    actor: actorId,
    type: to === "completed" ? "task_completed" : "status_changed",
    task,
    goal: to === "completed" ? task.goal?._id || task.goal : null,
    text: text || `moved “${task.title}” from ${STATUS_LABEL[from]} to ${STATUS_LABEL[to]}`,
  });

  await touchTask(task, actorId);
  if (to !== "review" && to !== "completed" && ctx.me.role !== "manager") {
    await notifyManagers({ team: ctx.team, task, actor: actorId, text: `moved from ${STATUS_LABEL[from]} to ${STATUS_LABEL[to]}` });
  }
  const assignee = String(task.user._id || task.user);
  const creator = String(task.createdBy?._id || task.createdBy || assignee);
  if (to === "review") {
    const reviewers = ctx.team.members.filter((m) => perm.review(m.role)).map((m) => m.user);
    await notify({ users: reviewers, actor: actorId, team: ctx.team, task, type: "review", title: "Task ready for review", message: `${who(assignee)} sent “${task.title}” for review`, push: true });
  }
  if (to === "completed") {
    await notify({ users: [assignee, creator], actor: actorId, team: ctx.team, task, type: "completed", title: "Task completed", message: `“${task.title}” was marked completed by ${who(actorId)}` });
  }
  if (from === "review" && to === "in_progress") {
    await notify({ users: [assignee], actor: actorId, team: ctx.team, task, type: "returned", title: "Task sent back", message: `${who(actorId)} sent “${task.title}” back for more work`, push: true });
  }
}

// POST /api/teams/:id/tasks/:taskId/status { status }
export async function setTaskStatus(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const task = await loadTask(ctx, req, res);
  if (!task) return;
  const parsed = z.object({ status: z.enum(STATUSES) }).safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "VALIDATION_ERROR", "Choose To Do, In Progress, Review or Completed");

  const to = parsed.data.status;
  if (task.status === to) return res.json((await viewsOf(ctx, [task], req.user.id))[0]);
  if (!allowedMove({ from: task.status, to, role: ctx.me.role, assignee: isAssignee(task, req.user.id) })) {
    const msg =
      to === "completed" ? "Only a Leader, Manager or Reviewer can complete a task after review" : "You cannot move this task to that status";
    return forbidden(res, msg);
  }
  await applyStatus(ctx, task, to, req.user.id);
  res.json((await viewsOf(ctx, [task], req.user.id))[0]);
}

// ---- Time tracking: Start / Hold / End -------------------------------------------------------

// POST /api/teams/:id/tasks/:taskId/timer { action: "start" | "hold" | "end" } - the assignee only
export async function timerAction(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const task = await loadTask(ctx, req, res);
  if (!task) return;
  const parsed = z.object({ action: z.enum(["start", "hold", "end"]) }).safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "VALIDATION_ERROR", "Choose start, hold or end");
  if (!isAssignee(task, req.user.id)) return forbidden(res, "Only the person responsible for the task can track its time");

  const now = new Date();
  const { action } = parsed.data;
  const me = String(req.user.id);

  if (action === "start") {
    if (task.status === "completed") return fail(res, 400, "VALIDATION_ERROR", "This task is completed. Ask a Leader to reopen it.");
    if (task.timerStartedAt) return fail(res, 400, "VALIDATION_ERROR", "The timer is already running");
    const resumed = Boolean(task.heldAt);
    const wasReview = task.status === "review";
    task.status = "in_progress";
    task.startedAt ||= now;
    task.timerStartedAt = now;
    task.heldAt = null;
    task.endedAt = null;
    await task.save();
    await logActivity({ team: ctx.team, actor: me, type: "status_changed", task, text: `${resumed ? "resumed" : wasReview ? "restarted work on" : "started"} “${task.title}”` });
  } else if (action === "hold") {
    if (!task.timerStartedAt) return fail(res, 400, "VALIDATION_ERROR", "The timer is not running");
    stopTimer(task, now);
    task.heldAt = now;
    await task.save();
    await logActivity({ team: ctx.team, actor: me, type: "status_changed", task, text: `put “${task.title}” on hold` });
  } else {
    if (task.status === "completed" || task.status === "review") return fail(res, 400, "VALIDATION_ERROR", "This task has already been ended");
    if (!task.startedAt) return fail(res, 400, "VALIDATION_ERROR", "Start the task before ending it");
    await applyStatus(ctx, task, "review", me, { text: `finished “${task.title}” and sent it for review` });
  }
  res.json((await viewsOf(ctx, [task], me))[0]);
}

// ---- Comments and @mentions ------------------------------------------------------------------

// GET /api/teams/:id/tasks/:taskId/comments
export async function listComments(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const task = await loadTask(ctx, req, res);
  if (!task) return;
  const [rows, members] = await Promise.all([Comment.find({ task: task._id }).sort({ createdAt: 1 }).limit(300), memberList(ctx.team)]);
  const byId = new Map(members.map((m) => [m.userId, m]));
  res.json(
    rows.map((c) => {
      const a = byId.get(String(c.author));
      return {
        id: String(c._id),
        text: c.text,
        createdAt: c.createdAt,
        mentions: c.mentions.map(String),
        author: { id: String(c.author), name: a?.name || "Former member", role: a?.role || null, title: a?.title || null },
      };
    })
  );
}

// POST /api/teams/:id/tasks/:taskId/comments { text }
export async function addComment(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const task = await loadTask(ctx, req, res);
  if (!task) return;
  const parsed = z.object({ text: z.string().trim().min(1, "Write a comment first").max(1000, "A comment can be up to 1000 characters") }).safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);

  const members = await memberList(ctx.team);
  const me = String(req.user.id);
  const mentions = resolveMentions(parsed.data.text, members).filter((id) => id !== me);
  const comment = await Comment.create({ team: ctx.team._id, task: task._id, author: me, text: parsed.data.text, mentions });
  const author = members.find((m) => m.userId === me);

  // Anyone @mentioned (other than the person responsible) is added to the task.
  const have = new Set([String(task.user?._id || task.user), ...(task.participants || []).map((p) => String(p._id || p))]);
  const added = mentions.filter((id) => !have.has(id));
  if (added.length) {
    await Task.updateOne({ _id: task._id }, { $addToSet: { participants: { $each: added } } });
    const names = added.map((id) => members.find((m) => m.userId === id)?.name || "someone");
    await logActivity({ team: ctx.team, actor: me, type: "task_participant_added", task, text: `added ${names.join(", ")} to “${task.title}”` });
  }

  await logActivity({ team: ctx.team, actor: me, type: "comment_added", task, text: `commented on “${task.title}”` });
  if (mentions.length) {
    const snippet = parsed.data.text.length > 120 ? `${parsed.data.text.slice(0, 117)}...` : parsed.data.text;
    await notify({ users: mentions, actor: me, team: ctx.team, task, type: "mention", title: `${author?.name || "Someone"} mentioned you`, message: `On “${task.title}”: ${snippet}`, push: true });
  }
  res.status(201).json({
    id: String(comment._id),
    text: comment.text,
    createdAt: comment.createdAt,
    mentions: mentions.map(String),
    author: { id: me, name: author?.name || "You", role: author?.role || null, title: author?.title || null },
  });
}

// ---- File attachments (the file rules live in services/filesService.js) ----------------------

// POST /api/teams/:id/tasks/:taskId/attachments { name, data: <base64> }
export async function uploadAttachment(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const task = await loadTask(ctx, req, res);
  if (!task) return;
  const { file, error } = await saveAttachment({ team: ctx.team._id, scope: { task: task._id }, body: req.body, userId: req.user.id });
  if (error) return fail(res, ...error);
  await touchTask(task, req.user.id);
  await logActivity({ team: ctx.team, actor: req.user.id, type: "file_uploaded", task, text: `uploaded “${file.name}” to “${task.title}”` });
  const me = await User.findById(req.user.id).select("name");
  res.status(201).json(attachmentView(file, req.user.id, me?.name || "You"));
}

// GET /api/teams/:id/tasks/:taskId/attachments/:fileId - downloads the file
export async function downloadAttachment(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const task = await loadTask(ctx, req, res);
  if (!task) return;
  const file = await findAttachment({ task: task._id }, req.params.fileId, { withData: true });
  if (!file) return fail(res, 404, "NOT_FOUND", "File not found");
  sendAttachment(res, file);
}

// DELETE /api/teams/:id/tasks/:taskId/attachments/:fileId - the person who uploaded it, or a Leader
export async function deleteAttachment(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const task = await loadTask(ctx, req, res);
  if (!task) return;
  const file = await findAttachment({ task: task._id }, req.params.fileId);
  if (!file) return fail(res, 404, "NOT_FOUND", "File not found");
  if (String(file.uploadedBy) !== String(req.user.id) && !perm.manageTasks(ctx.me.role)) return forbidden(res, "Only the person who uploaded a file, or a Leader, can remove it");
  await file.deleteOne();
  res.json({ ok: true });
}

export { notFound };

// ---- Export the tasks of a project as CSV, Excel or PDF --------------------------------------

// POST /api/teams/:id/export { format } - every member can export (read only), same columns as the task list export.
export async function exportTeamTasks(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const parsed = z.object({ format: z.enum(["xlsx", "pdf"], { message: "Choose Excel or PDF" }) }).safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const { format } = parsed.data;

  const me = await User.findById(req.user.id).select("name");
  const tz = await timeZoneOf(req.user.id);
  const tasks = await Task.find({ team: ctx.team._id })
    .populate("user", "name")
    .populate("category", "name")
    .sort({ dueAt: 1, _id: 1 })
    .limit(10000)
    .lean();
  tasks.sort((a, b) => (a.dueAt ? 0 : 1) - (b.dueAt ? 0 : 1));

  const meta = { tz, owner: me?.name || "You", companyName: ctx.team.name, label: `Project: ${ctx.team.name}` };
  const build = format === "pdf" ? buildTablePdf : buildTableXlsx;
  const file = await build({ tasks, meta });
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const slug = ctx.team.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "project";

  const types = { xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", pdf: "application/pdf" };
  res.setHeader("Content-Type", types[format]);
  res.setHeader("Content-Disposition", `attachment; filename="${slug}_tasks_${today}.${format}"`);
  res.setHeader("X-Export-Count", String(tasks.length));
  res.send(file);
}

// POST /api/teams/export { format, all?: true, ids?: [projectId] } - the tasks of several projects in one file.
// Only projects I am a member of are included, whatever ids are sent.
export async function exportProjectsTasks(req, res) {
  const parsed = z
    .object({
      format: z.enum(["xlsx", "pdf"], { message: "Choose Excel or PDF" }),
      all: z.boolean().optional(),
      ids: z.array(objectId).max(200).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const { format, all, ids = [] } = parsed.data;
  if (!all && ids.length === 0) return fail(res, 400, "VALIDATION", "Pick at least one project");

  const mine = { "members.user": req.user.id, ...(all ? {} : { _id: { $in: ids } }) };
  const teams = await Team.find(mine).select("name").lean();
  if (teams.length === 0) return notFound(res);
  const names = new Map(teams.map((t) => [String(t._id), t.name]));

  const me = await User.findById(req.user.id).select("name");
  const tz = await timeZoneOf(req.user.id);
  const tasks = await Task.find({ team: { $in: teams.map((t) => t._id) } })
    .populate("user", "name")
    .populate("category", "name")
    .sort({ team: 1, dueAt: 1, _id: 1 })
    .limit(10000)
    .lean();
  tasks.forEach((t) => { t.projectName = names.get(String(t.team)) || ""; });

  const single = teams.length === 1;
  const label = single ? `Project: ${teams[0].name}` : all ? `All projects (${teams.length})` : `${teams.length} projects`;
  const meta = { tz, owner: me?.name || "You", companyName: single ? teams[0].name : "", label, showProject: !single };
  const build = format === "pdf" ? buildTablePdf : buildTableXlsx;
  const file = await build({ tasks, meta });
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const slug = single ? teams[0].name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "project" : all ? "all-projects" : "projects";

  const types = { xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", pdf: "application/pdf" };
  res.setHeader("Content-Type", types[format]);
  res.setHeader("Content-Disposition", `attachment; filename="${slug}_tasks_${today}.${format}"`);
  res.setHeader("X-Export-Count", String(tasks.length));
  res.setHeader("X-Export-Projects", String(teams.length));
  res.send(file);
}
