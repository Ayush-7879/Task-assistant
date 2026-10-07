// Shared rules and helpers for the team features: who may do what, how a team task is shown, the numbers
// on the team dashboard, the activity history and notifications.
import Task from "../models/Task.js";
import User from "../models/User.js";
import Activity from "../models/Activity.js";
import Notification from "../models/Notification.js";
import Goal from "../models/Goal.js";
import Milestone from "../models/Milestone.js";
import * as pushService from "./pushService.js";
import { EMAIL_TYPES, emailTaskNotification } from "./mailService.js";
import { localDate, addDays } from "../utils/localDate.js";
import { isValidTimeZone } from "../utils/time.js";

export const STATUSES = ["pending", "in_progress", "review", "completed"];
export const PRIORITIES = ["low", "medium", "high", "urgent"];
export const STATUS_LABEL = { pending: "To Do", in_progress: "In Progress", review: "Review", completed: "Completed" };

// What each role may do. The server checks these on every request; the screens only hide buttons.
const admin = (role) => role === "leader" || role === "manager"; // a Manager has every Leader power and more
export const perm = {
  manageTasks: admin, // edit, delete, assign to others, set any status
  review: (role) => admin(role) || role === "reviewer", // approve or send back
  manageGoals: admin,
  manageEvents: admin,
  moderate: admin, // pin or remove discussions, remove resources
  announce: admin,
  assignHelp: admin, // give a help request or blocker to someone
};

// View or Edit. A Manager always has full access; everyone else can be set to "view" (read only) by a Manager.
export const canEdit = (me) => me?.role === "manager" || (me?.access || "edit") !== "view";

const FIELD_NAMES = { title: "title", description: "description", priority: "priority", dueAt: "due date", estimatedMinutes: "estimate", assignee: "responsible person", goal: "goal" };
export const fieldLabel = (f) => FIELD_NAMES[f] || f;
export async function timeZoneOf(userId) {
  const u = await User.findById(userId).select("timezone");
  return u && isValidTimeZone(u.timezone) ? u.timezone : "Asia/Kolkata";
}

// ---- Time tracking ---------------------------------------------------------------------------

// idle: not started, running: timer is on, hold: paused, ended: the assignee pressed End (or it is completed)
export function timerInfo(t, now = new Date()) {
  const running = Boolean(t.timerStartedAt);
  const extra = running ? Math.max(0, now.getTime() - new Date(t.timerStartedAt).getTime()) : 0;
  let state = "idle";
  if (running) state = "running";
  else if (t.status === "completed" || t.status === "review") state = t.endedAt || t.startedAt ? "ended" : "idle";
  else if (t.heldAt && t.status === "in_progress") state = "hold";
  return {
    state,
    startedAt: t.startedAt || null,
    endedAt: t.endedAt || null,
    heldAt: t.heldAt || null,
    runningSince: t.timerStartedAt || null,
    totalMs: (t.timeSpentMs || 0) + extra,
  };
}

// Adds the running stretch to the saved time and stops the clock. Call before saving.
export function stopTimer(t, now = new Date()) {
  if (t.timerStartedAt) {
    t.timeSpentMs = (t.timeSpentMs || 0) + Math.max(0, now.getTime() - new Date(t.timerStartedAt).getTime());
    t.timerStartedAt = null;
  }
}

// The people in a team with their name, ID, role and post. One query, used by several features.
export async function memberList(team) {
  const users = await User.find({ _id: { $in: team.members.map((m) => m.user) } }).select("name profileId");
  const byId = new Map(users.map((u) => [String(u._id), u]));
  return team.members.map((m) => ({
    userId: String(m.user),
    name: byId.get(String(m.user))?.name || "Unknown",
    profileId: byId.get(String(m.user))?.profileId || null,
    role: m.role,
    title: m.role === "member" ? m.title || null : null,
  }));
}

// ---- How a task looks to the screens ---------------------------------------------------------

export function dueGroup(dueAt, status, now, tz) {
  if (!dueAt || status === "completed") return "none";
  if (new Date(dueAt) < now) return "overdue";
  const day = localDate(new Date(dueAt), tz);
  const today = localDate(now, tz);
  if (day === today) return "today";
  if (day === addDays(today, 1)) return "tomorrow";
  return "upcoming";
}

// team: a Team document (for each member's role and post). Populate user, createdBy and goal first.
export function memberLookup(team) {
  return new Map(team.members.map((m) => [String(m.user), { role: m.role, title: m.title || null }]));
}

export function taskView(t, lookup, { now = new Date(), tz = "Asia/Kolkata", attachments = 0 } = {}) {
  const person = (u) => {
    if (!u) return null;
    const id = String(u._id || u);
    const info = lookup.get(id);
    return { id, name: u.name || "Unknown", profileId: u.profileId || null, role: info?.role || null, title: info?.role === "member" ? info.title : null };
  };
  const assignee = person(t.user);
  return {
    id: String(t._id),
    title: t.title,
    description: t.description,
    priority: t.priority,
    status: t.status,
    dueAt: t.dueAt,
    estimatedMinutes: t.estimatedMinutes,
    createdAt: t.createdAt,
    completedAt: t.completedAt,
    assignee,
    participants: (t.participants || []).map(person).filter(Boolean),
    lastModified: t.lastModifiedBy && t.lastModifiedAt ? { by: person(t.lastModifiedBy), at: t.lastModifiedAt } : null,
    createdBy: person(t.createdBy) || assignee, // older team tasks were created by the person they belong to
    goal: t.goal && t.goal.title ? { id: String(t.goal._id), title: t.goal.title } : null,
    goalId: t.goal ? String(t.goal._id || t.goal) : null,
    timer: timerInfo(t, now),
    overdue: t.status !== "completed" && Boolean(t.dueAt) && new Date(t.dueAt) < now,
    dueGroup: dueGroup(t.dueAt, t.status, now, tz),
    attachments,
    now: now.toISOString(),
  };
}

export const POPULATE = [
  { path: "user", select: "name profileId" },
  { path: "createdBy", select: "name profileId" },
  { path: "lastModifiedBy", select: "name profileId" },
  { path: "goal", select: "title" },
  { path: "participants", select: "name profileId" },
];

// ---- Numbers for the team dashboard and the workload view ------------------------------------

export function teamStats(views, memberList) {
  const count = (fn) => views.filter(fn).length;
  const total = views.length;
  const completed = count((t) => t.status === "completed");
  const groups = { overdue: [], today: [], tomorrow: [], upcoming: [] };
  for (const t of [...views].sort((a, b) => new Date(a.dueAt || 0) - new Date(b.dueAt || 0))) {
    if (groups[t.dueGroup]) groups[t.dueGroup].push(t);
  }

  const workload = memberList.map((m) => {
    const mine = views.filter((t) => t.assignee?.id === m.userId);
    const done = mine.filter((t) => t.status === "completed").length;
    return {
      ...m,
      total: mine.length,
      active: mine.length - done,
      completed: done,
      inProgress: mine.filter((t) => t.status === "in_progress").length,
      pending: mine.filter((t) => t.status === "pending" || t.status === "review").length,
      overdue: mine.filter((t) => t.overdue).length,
      progress: mine.length ? Math.round((done / mine.length) * 100) : 0,
    };
  });
  // A plain count, nothing about performance: many active tasks at the same time.
  const avg = workload.length ? workload.reduce((s, w) => s + w.active, 0) / workload.length : 0;
  for (const w of workload) w.highLoad = w.active >= 5 && w.active > avg * 1.5;

  return {
    total,
    completed,
    inProgress: count((t) => t.status === "in_progress"),
    pending: count((t) => t.status === "pending"),
    review: count((t) => t.status === "review"),
    overdue: count((t) => t.overdue),
    progress: total ? Math.round((completed / total) * 100) : 0,
    deadlines: Object.fromEntries(Object.entries(groups).map(([k, list]) => [k, { count: list.length, tasks: list.slice(0, 8) }])),
    workload,
  };
}

// ---- Goal progress ---------------------------------------------------------------------------

const dayNumber = (dateStr) => Date.parse(`${dateStr}T00:00:00Z`);

// Overall progress counts finished tasks and finished milestones together, one item one vote.
// deadlineState: none | ok | soon (3 days or less) | overdue | done
export function goalStats({ tasks, milestones, dueAt, now = new Date(), tz = "Asia/Kolkata" }) {
  const tasksDone = tasks.filter((t) => t.status === "completed").length;
  const milestonesDone = milestones.filter((m) => m.status === "completed").length;
  const total = tasks.length + milestones.length;
  const overall = total ? Math.round(((tasksDone + milestonesDone) / total) * 100) : 0;

  let daysRemaining = null;
  let deadlineState = overall === 100 && total > 0 ? "done" : "none";
  if (dueAt) {
    daysRemaining = Math.round((dayNumber(localDate(new Date(dueAt), tz)) - dayNumber(localDate(now, tz))) / 86400000);
    if (deadlineState !== "done") deadlineState = new Date(dueAt) < now ? "overdue" : daysRemaining <= 3 ? "soon" : "ok";
  }
  return {
    overall,
    tasks: { total: tasks.length, completed: tasksDone, remaining: tasks.length - tasksDone },
    milestones: { total: milestones.length, completed: milestonesDone, remaining: milestones.length - milestonesDone },
    daysRemaining,
    deadlineState,
  };
}

// ---- Mentions in comments --------------------------------------------------------------------

// "@Ankit" matches a member whose first name is Ankit; "@AnkitSharma" (no space) matches the full name.
// The comment box inserts the full-name form, so two people with the same first name can still be told apart.
export function resolveMentions(text, members) {
  const found = new Set();
  const norm = (s) => String(s).toLowerCase().replace(/\s+/g, "");
  for (const [, raw] of String(text).matchAll(/@([\p{L}\p{N}_.-]+)/gu)) {
    const token = raw.toLowerCase().replace(/[.\-_]+$/, "");
    const exact = members.filter((m) => norm(m.name) === token || (m.profileId && m.profileId.toLowerCase() === token));
    const matches = exact.length ? exact : members.filter((m) => norm(m.name.split(/\s+/)[0]) === token);
    for (const m of matches) found.add(m.userId);
  }
  return [...found];
}

// ---- Activity history and notifications ------------------------------------------------------

export async function logActivity({ team, actor, type, text, task = null, goal = null }) {
  try {
    await Activity.create({
      team: team._id || team,
      actor: actor?._id || actor || null,
      type,
      text,
      task: task?._id || task || null,
      goal: goal?._id || goal || null,
      taskTitle: task?.title || null,
    });
  } catch (err) {
    console.error("Activity log failed:", err.message); // history must never break the action itself
  }
}

// Remembers who changed a team task last, so a Manager can see it on the task.
export async function touchTask(task, actor) {
  const at = new Date();
  task.lastModifiedAt = at;
  await Task.updateOne({ _id: task._id }, { $set: { lastModifiedBy: actor?._id || actor, lastModifiedAt: at } });
}

// Tells every Manager (except the person who did it) that someone else changed a task.
export async function notifyManagers({ team, task, actor, text }) {
  const actorId = String(actor?._id || actor);
  const managers = team.members.filter((m) => m.role === "manager" && String(m.user) !== actorId).map((m) => m.user);
  if (!managers.length) return;
  const who = await User.findById(actorId).select("name");
  await notify({ users: managers, actor: actorId, team, task, type: "changed", title: `${who?.name || "Someone"} changed a task`, message: `“${task.title}”: ${text}`.slice(0, 390), push: true });
}

// Tells people about something. The person who did it is not told about their own action, and a
// dedupeKey makes sure the same alert is only ever created once per person.
export async function notify({ users, actor = null, team, task = null, type, title, message = "", dedupeKey, push = false, linkTo }) {
  const link = linkTo || `/teams/${team._id || team}${task ? `?task=${task._id || task}` : ""}`;
  const ids = [...new Set(users.filter(Boolean).map(String))].filter((u) => u !== String(actor?._id || actor || ""));
  const created = [];
  for (const user of ids) {
    try {
      await Notification.create({ user, team: team._id || team, task: task?._id || task || null, type, title, message, link, ...(dedupeKey && { dedupeKey }) });
    } catch (err) {
      if (err.code === 11000) continue; // already told
      console.error("Notification failed:", err.message);
      continue;
    }
    created.push(user);
    if (push) {
      pushService.sendToUser(user, { title, body: message || title, url: link, tag: `project:${type}:${task?._id || team._id}` }).catch(() => {});
    }
  }
  // Task news also goes to each person's email. Not waited for, so a slow mail server never slows the action.
  if (created.length && EMAIL_TYPES.has(type) && (task || type === "joined" || type === "goal")) {
    emailTaskNotification({ userIds: created, teamId: team._id || team, taskId: task ? task._id || task : null, title, message });
  }
}

// ---- Reminder job part: deadlines and overdue tasks ------------------------------------------

const HOUR = 3600000;
const span = (ms) => {
  const h = Math.round(ms / HOUR);
  return h < 48 ? `${Math.max(1, h)} h` : `${Math.round(h / 24)} days`;
};

export async function teamDeadlineTick(now = new Date()) {
  const open = { team: { $ne: null }, status: { $ne: "completed" } };

  const soon = await Task.find({ ...open, dueAt: { $gt: now, $lte: new Date(now.getTime() + 24 * HOUR) } }).select("title user team dueAt").limit(200);
  for (const t of soon) {
    await notify({
      users: [t.user],
      team: t.team,
      task: t,
      type: "deadline",
      title: `Due soon: ${t.title}`,
      message: `Due in ${span(t.dueAt - now)}`,
      dedupeKey: `soon:${t._id}:${t.dueAt.getTime()}`,
      push: true,
    });
  }

  const late = await Task.find({ ...open, dueAt: { $lt: now, $gt: new Date(now.getTime() - 7 * 24 * HOUR) } }).select("title user createdBy team dueAt").limit(200);
  for (const t of late) {
    await notify({
      users: [t.user, t.createdBy],
      team: t.team,
      task: t,
      type: "overdue",
      title: `Overdue: ${t.title}`,
      message: `Overdue by ${span(now - t.dueAt)}`,
      dedupeKey: `late:${t._id}:${t.dueAt.getTime()}`,
      push: true,
    });
  }
}

// Goals and milestones: a reminder when the deadline is 3 days away or less, and again when it has passed.
// The people told are the ones responsible. Each reminder is created only once.
export async function goalDeadlineTick(now = new Date()) {
  const window = { $ne: null, $lte: new Date(now.getTime() + 72 * HOUR), $gt: new Date(now.getTime() - 7 * 24 * HOUR) };

  const goals = await Goal.find({ dueAt: window }).limit(200);
  for (const g of goals) {
    const [tasks, milestones] = await Promise.all([Task.find({ goal: g._id }).select("status").lean(), Milestone.find({ goal: g._id }).select("status").lean()]);
    const stats = goalStats({ tasks, milestones, dueAt: g.dueAt, now });
    if (stats.deadlineState === "done") continue;
    const late = g.dueAt < now;
    await notify({
      users: [g.owner, ...g.contributors, ...(g.owner ? [] : [g.createdBy])],
      team: g.team,
      type: "goal",
      title: late ? `Goal overdue: ${g.title}` : `Goal due soon: ${g.title}`,
      message: `${stats.overall}% done - ${late ? `overdue by ${span(now - g.dueAt)}` : `due in ${span(g.dueAt - now)}`}`,
      dedupeKey: `goal-${late ? "late" : "soon"}:${g._id}:${g.dueAt.getTime()}`,
      push: true,
    });
  }

  const milestones = await Milestone.find({ status: { $ne: "completed" }, dueAt: window }).populate("goal", "owner title createdBy").limit(300);
  for (const m of milestones) {
    const late = m.dueAt < now;
    await notify({
      users: [m.owner || m.goal?.owner || m.goal?.createdBy],
      team: m.team,
      type: "goal",
      title: late ? `Milestone overdue: ${m.title}` : `Milestone due soon: ${m.title}`,
      message: `${m.goal?.title || "Goal"} - ${late ? `overdue by ${span(now - m.dueAt)}` : `due in ${span(m.dueAt - now)}`}`,
      dedupeKey: `ms-${late ? "late" : "soon"}:${m._id}:${m.dueAt.getTime()}`,
      push: true,
    });
  }
}
