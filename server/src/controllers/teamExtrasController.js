// The rest of the team features: dashboard numbers, goals, calendar events, activity history and the AI team assistant.
import mongoose from "mongoose";
import { z } from "zod";
import Task from "../models/Task.js";
import Goal from "../models/Goal.js";
import Support from "../models/Support.js";
import TeamEvent, { EVENT_KINDS } from "../models/TeamEvent.js";
import Activity from "../models/Activity.js";
import { loadTeam, fail, forbidden, badRequest } from "./teamController.js";
import { viewsOf } from "./teamTaskController.js";
import { POPULATE, STATUS_LABEL, perm, timeZoneOf, teamStats, memberList, logActivity } from "../services/teamService.js";
import { localDate, localDateTime, addDays } from "../utils/localDate.js";
import { zonedToUtc } from "../utils/time.js";
import { teamAssist } from "../services/aiService.js";
import { AiError } from "../services/aiService.js";

const objectId = z.string().refine((v) => mongoose.isValidObjectId(v), "Invalid id");
const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-10-01");

async function teamViews(ctx, userId) {
  const tasks = await Task.find({ team: ctx.team._id }).populate(POPULATE).sort({ dueAt: 1, createdAt: -1 }).limit(1000);
  return viewsOf(ctx, tasks, userId);
}

// ---- Dashboard -------------------------------------------------------------------------------

// GET /api/teams/:id/overview - every number is worked out from the team's real tasks
export async function overview(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const since = new Date(Date.now() - 30 * 86400000);
  const [views, members, goals, acts, helped, openHelp, openBlockers] = await Promise.all([
    teamViews(ctx, req.user.id),
    memberList(ctx.team),
    Goal.countDocuments({ team: ctx.team._id }),
    Activity.aggregate([{ $match: { team: ctx.team._id, actor: { $ne: null }, createdAt: { $gte: since } } }, { $group: { _id: "$actor", n: { $sum: 1 } } }]),
    Support.aggregate([{ $match: { team: ctx.team._id, status: "resolved", assignee: { $ne: null } } }, { $group: { _id: "$assignee", n: { $sum: 1 } } }]),
    Support.countDocuments({ team: ctx.team._id, kind: { $ne: "blocker" }, status: { $ne: "resolved" } }),
    Support.countDocuments({ team: ctx.team._id, kind: "blocker", status: { $ne: "resolved" } }),
  ]);
  const stats = teamStats(views, members);
  // What each person has done lately: actions in the team over 30 days, and requests they helped to resolve.
  const n = (rows) => new Map(rows.map((r) => [String(r._id), r.n]));
  const a = n(acts);
  const h = n(helped);
  for (const w of stats.workload) {
    w.activity30d = a.get(w.userId) || 0;
    w.helped = h.get(w.userId) || 0;
  }
  res.json({ ...stats, goals, support: { open: openHelp, blockers: openBlockers } });
}

// ---- Calendar: task deadlines plus meetings, events and reminders ----------------------------

const eventSchema = z
  .object({
    title: z.string().trim().min(1, "Give the event a title").max(120),
    kind: z.enum(EVENT_KINDS).default("meeting"),
    startsAt: z.coerce.date(),
    endsAt: z.coerce.date().nullable().optional(),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .refine((v) => !v.endsAt || v.endsAt >= v.startsAt, "The end must not be before the start");

const eventView = (e, names) => ({
  id: String(e._id),
  title: e.title,
  kind: e.kind,
  startsAt: e.startsAt,
  endsAt: e.endsAt,
  notes: e.notes,
  createdBy: names.get(String(e.createdBy)) || "Former member",
  createdById: String(e.createdBy),
});

// GET /api/teams/:id/calendar?from=YYYY-MM-DD&to=YYYY-MM-DD
export async function calendar(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const q = z.object({ from: dateString, to: dateString }).refine((v) => v.to >= v.from, "The end date must not be before the start date").safeParse(req.query);
  if (!q.success) return badRequest(res, q.error);
  const tz = await timeZoneOf(req.user.id);
  const start = zonedToUtc(`${q.data.from}T00:00`, tz);
  const end = zonedToUtc(`${addDays(q.data.to, 1)}T00:00`, tz);
  if (!start || !end || end - start > 70 * 86400000) return fail(res, 400, "VALIDATION_ERROR", "Choose a period of up to 70 days");

  const [tasks, events, members] = await Promise.all([
    Task.find({ team: ctx.team._id, dueAt: { $gte: start, $lt: end } }).populate(POPULATE).sort({ dueAt: 1 }).limit(500),
    TeamEvent.find({ team: ctx.team._id, startsAt: { $gte: start, $lt: end } }).sort({ startsAt: 1 }).limit(300),
    memberList(ctx.team),
  ]);
  const names = new Map(members.map((m) => [m.userId, m.name]));
  res.json({ tasks: await viewsOf(ctx, tasks, req.user.id), events: events.map((e) => eventView(e, names)) });
}

export async function createEvent(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  if (!perm.manageEvents(ctx.me.role)) return forbidden(res, "Only a Leader or Manager can add events");
  const parsed = eventSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const e = await TeamEvent.create({ team: ctx.team._id, ...parsed.data, endsAt: parsed.data.endsAt ?? null, notes: parsed.data.notes || null, createdBy: req.user.id });
  await logActivity({ team: ctx.team, actor: req.user.id, type: "event_created", text: `added the ${e.kind} “${e.title}” to the calendar` });
  const members = await memberList(ctx.team);
  res.status(201).json(eventView(e, new Map(members.map((m) => [m.userId, m.name]))));
}

export async function deleteEvent(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const e = mongoose.isValidObjectId(req.params.eventId) ? await TeamEvent.findOne({ _id: req.params.eventId, team: ctx.team._id }) : null;
  if (!e) return fail(res, 404, "NOT_FOUND", "Event not found");
  if (String(e.createdBy) !== String(req.user.id) && !perm.manageTasks(ctx.me.role)) return forbidden(res, "Only the person who added an event, or a Leader, can remove it");
  await e.deleteOne();
  res.json({ ok: true });
}

// ---- Activity history ------------------------------------------------------------------------

// GET /api/teams/:id/activity?limit=50&before=<id>
export async function activity(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const q = z.object({ limit: z.coerce.number().int().min(1).max(100).default(40), before: objectId.optional() }).safeParse(req.query);
  if (!q.success) return badRequest(res, q.error);
  const filter = { team: ctx.team._id };
  if (q.data.before) filter._id = { $lt: q.data.before };
  const rows = await Activity.find(filter).populate("actor", "name").sort({ _id: -1 }).limit(q.data.limit);
  res.json({
    items: rows.map((a) => ({ id: String(a._id), type: a.type, text: a.text, createdAt: a.createdAt, actor: a.actor?.name || "Someone", taskId: a.task ? String(a.task) : null })),
    hasMore: rows.length === q.data.limit,
  });
}

// ---- AI team assistant -----------------------------------------------------------------------

const ACTIONS = {
  summary: "Project summary",
  pending: "Pending tasks",
  overdue: "Overdue tasks",
  daily_report: "Daily report",
  weekly_report: "Weekly report",
  next_task: "Suggested next task",
  workload: "Workload analysis",
};

const PRIORITY_RANK = { urgent: 0, high: 1, medium: 2, low: 3 };

const minutes = (ms) => Math.round(ms / 60000);
const hm = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);

// A short, plain version of a task for the assistant and the screen.
const compact = (t, tz) => ({
  id: t.id,
  title: t.title,
  assignee: t.assignee?.name || "Unassigned",
  status: STATUS_LABEL[t.status],
  priority: t.priority,
  due: t.dueAt ? localDateTime(new Date(t.dueAt), tz) : null,
  overdue: t.overdue,
  goal: t.goal?.title || null,
  timeTracked: hm(minutes(t.timer.totalMs)),
});

// Everything the assistant is allowed to use. It is built from the team's real tasks on every request.
function gather(views, stats, tz, myId, teamName, recent) {
  const now = new Date();
  const today = localDate(now, tz);
  const dayOf = (d) => (d ? localDate(new Date(d), tz) : null);
  const weekAgo = addDays(today, -6);
  const open = views.filter((t) => t.status !== "completed");
  const mine = open.filter((t) => t.assignee?.id === myId && t.status !== "review");
  const score = (t) => (t.overdue ? 0 : 10) + (PRIORITY_RANK[t.priority] ?? 2) * 3 + (t.dueAt ? Math.min(9, Math.max(0, (new Date(t.dueAt) - now) / 86400000)) : 10);
  return {
    team: teamName,
    today,
    totals: { total: stats.total, completed: stats.completed, inProgress: stats.inProgress, toDo: stats.pending, inReview: stats.review, overdue: stats.overdue, progressPercent: stats.progress },
    dueToday: stats.deadlines.today.count,
    dueTomorrow: stats.deadlines.tomorrow.count,
    workload: stats.workload.map((w) => ({ name: w.name, role: w.role, activeTasks: w.active, completed: w.completed, overdue: w.overdue, progressPercent: w.progress, manyActiveTasks: w.highLoad })),
    overdueTasks: open.filter((t) => t.overdue).map((t) => compact(t, tz)),
    toDoTasks: open.filter((t) => t.status === "pending").map((t) => compact(t, tz)),
    inProgressTasks: open.filter((t) => t.status === "in_progress").map((t) => compact(t, tz)),
    inReviewTasks: open.filter((t) => t.status === "review").map((t) => compact(t, tz)),
    completedToday: views.filter((t) => t.status === "completed" && dayOf(t.completedAt) === today).map((t) => compact(t, tz)),
    completedLast7Days: views.filter((t) => t.status === "completed" && dayOf(t.completedAt) && dayOf(t.completedAt) >= weekAgo).map((t) => compact(t, tz)),
    createdLast7Days: views.filter((t) => dayOf(t.createdAt) >= weekAgo).length,
    dueNext7Days: open.filter((t) => t.dueAt && !t.overdue && dayOf(t.dueAt) <= addDays(today, 7)).map((t) => compact(t, tz)),
    yourOpenTasksRanked: [...mine].sort((a, b) => score(a) - score(b)).slice(0, 8).map((t) => compact(t, tz)),
    recentActivity: recent,
  };
}

const list = (items, empty) => (items.length ? items.map((t) => `- ${t.title} (${t.assignee}, ${t.priority}${t.due ? `, due ${t.due}` : ""})`).join("\n") : empty);

// The same answers worked out with plain code, used when the AI service is not available.
function computed(kind, d) {
  const t = d.totals;
  switch (kind) {
    case "summary":
      return `${d.team} has ${t.total} tasks. ${t.completed} completed (${t.progressPercent}%), ${t.inProgress} in progress, ${t.toDo} to do and ${t.inReview} in review. ${t.overdue} ${t.overdue === 1 ? "is" : "are"} overdue, ${d.dueToday} due today and ${d.dueTomorrow} due tomorrow.`;
    case "pending":
      return d.toDoTasks.length ? `${d.toDoTasks.length} ${d.toDoTasks.length === 1 ? "task is" : "tasks are"} waiting to be started:\n${list(d.toDoTasks)}` : "No tasks are waiting to be started.";
    case "overdue":
      return d.overdueTasks.length ? `${d.overdueTasks.length} ${d.overdueTasks.length === 1 ? "task is" : "tasks are"} overdue:\n${list(d.overdueTasks)}` : "No tasks are overdue.";
    case "daily_report":
      return [
        `Daily report for ${d.team} - ${d.today}`,
        `Completed today: ${d.completedToday.length}`,
        list(d.completedToday, "- none"),
        `In progress: ${d.inProgressTasks.length}. In review: ${d.inReviewTasks.length}. Overdue: ${d.overdueTasks.length}. Due tomorrow: ${d.dueTomorrow}.`,
      ].join("\n");
    case "weekly_report":
      return [
        `Weekly report for ${d.team} (last 7 days up to ${d.today})`,
        `Created: ${d.createdLast7Days} tasks. Completed: ${d.completedLast7Days.length}. Overall progress: ${t.progressPercent}%.`,
        `Completed this week:\n${list(d.completedLast7Days, "- none")}`,
        `Overdue now: ${d.overdueTasks.length}. Due in the next 7 days: ${d.dueNext7Days.length}.`,
      ].join("\n");
    case "next_task": {
      const n = d.yourOpenTasksRanked[0];
      return n
        ? `Suggested next task for you: ${n.title} (${n.priority} priority${n.due ? `, due ${n.due}` : ""}${n.overdue ? ", overdue" : ""}). Other open tasks, in order:\n${list(d.yourOpenTasksRanked.slice(1, 4), "- none")}`
        : "You have no open tasks in this project.";
    }
    case "workload":
      return d.workload.length
        ? d.workload.map((w) => `- ${w.name}: ${w.activeTasks} active, ${w.completed} completed, ${w.overdue} overdue${w.manyActiveTasks ? " (many active tasks at the moment)" : ""}`).join("\n")
        : "There are no members yet.";
    default:
      return "";
  }
}

// POST /api/teams/:id/assistant { action }
export async function assistant(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const parsed = z.object({ action: z.enum(Object.keys(ACTIONS)) }).safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "VALIDATION_ERROR", "Choose what you want the assistant to do");
  const { action } = parsed.data;

  const tz = await timeZoneOf(req.user.id);
  const [views, members, recentRows] = await Promise.all([
    teamViews(ctx, req.user.id),
    memberList(ctx.team),
    Activity.find({ team: ctx.team._id }).populate("actor", "name").sort({ _id: -1 }).limit(15),
  ]);
  const stats = teamStats(views, members);
  const data = gather(views, stats, tz, String(req.user.id), ctx.team.name, recentRows.map((a) => `${a.actor?.name || "Someone"} ${a.text}`));

  // Lists are exact, so they are never left to the AI. Summaries, reports and advice are written by the AI from the data.
  const items = { pending: data.toDoTasks, overdue: data.overdueTasks, next_task: data.yourOpenTasksRanked.slice(0, 3) }[action];
  let text = computed(action, data);
  let source = "computed";
  if (!["pending", "overdue"].includes(action)) {
    try {
      text = await teamAssist({ kind: action, data, timeZone: tz });
      source = "ai";
    } catch (err) {
      if (!(err instanceof AiError)) throw err; // not configured, busy or down: the computed answer is still correct
    }
  }
  res.json({ action, title: ACTIONS[action], text, source, items: items || [], workload: action === "workload" ? stats.workload : undefined });
}
