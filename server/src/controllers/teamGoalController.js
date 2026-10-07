// Team goals: owner and contributors, milestones, progress updates, blockers and the goal's own history.
import mongoose from "mongoose";
import { z } from "zod";
import Goal from "../models/Goal.js";
import Task from "../models/Task.js";
import Milestone, { MILESTONE_STATUS } from "../models/Milestone.js";
import GoalUpdate from "../models/GoalUpdate.js";
import Support from "../models/Support.js";
import Attachment from "../models/Attachment.js";
import Activity from "../models/Activity.js";
import User from "../models/User.js";
import { loadTeam, fail, forbidden, badRequest } from "./teamController.js";
import { supportView, SUPPORT_POPULATE } from "./teamSupportController.js";
import { perm, timeZoneOf, goalStats, logActivity, notify, memberList } from "../services/teamService.js";

const objectId = z.string().refine((v) => mongoose.isValidObjectId(v), "Invalid id");
const rolesOf = (team) => new Map(team.members.map((m) => [String(m.user), { role: m.role, title: m.title || null }]));

function person(id, names, roles) {
  if (!id) return null;
  const k = String(id);
  const info = roles.get(k);
  return { id: k, name: names.get(k) || "Former member", role: info?.role || null, title: info?.role === "member" ? info.title : null };
}

async function loadGoal(ctx, req, res) {
  const g = mongoose.isValidObjectId(req.params.gid) ? await Goal.findOne({ _id: req.params.gid, team: ctx.team._id }) : null;
  if (!g) fail(res, 404, "NOT_FOUND", "Goal not found");
  return g;
}

const isMember = (team, id) => team.members.some((m) => String(m.user) === String(id));

// The summary of a goal shown on its card.
function goalCard(g, { tasks, milestones, blockers }, names, roles, now, tz) {
  const stats = goalStats({ tasks, milestones, dueAt: g.dueAt, now, tz });
  return {
    id: String(g._id),
    title: g.title,
    description: g.description,
    dueAt: g.dueAt,
    createdAt: g.createdAt,
    owner: person(g.owner, names, roles),
    contributors: g.contributors.map((c) => person(c, names, roles)),
    progress: stats.overall, // kept under this name for the task form and older screens
    ...stats,
    openBlockers: blockers.filter((b) => b.status !== "resolved").length,
    blockers: blockers.length,
  };
}

// ---- Goals -----------------------------------------------------------------------------------

// GET /api/teams/:id/goals
export async function listGoals(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const tz = await timeZoneOf(req.user.id);
  const [goals, tasks, milestones, blockers, members] = await Promise.all([
    Goal.find({ team: ctx.team._id }).sort({ createdAt: -1 }),
    Task.find({ team: ctx.team._id, goal: { $ne: null } }).select("status goal").lean(),
    Milestone.find({ team: ctx.team._id }).select("status goal").lean(),
    Support.find({ team: ctx.team._id, kind: "blocker" }).select("status goal").lean(),
    memberList(ctx.team),
  ]);
  const names = new Map(members.map((m) => [m.userId, m.name]));
  const roles = rolesOf(ctx.team);
  const now = new Date();
  const of = (list, g) => list.filter((x) => String(x.goal) === String(g._id));
  res.json(goals.map((g) => goalCard(g, { tasks: of(tasks, g), milestones: of(milestones, g), blockers: of(blockers, g) }, names, roles, now, tz)));
}

const goalSchema = z.object({
  title: z.string().trim().min(1, "Give the goal a title").max(120),
  description: z.string().trim().max(500).nullable().optional(),
  dueAt: z.coerce.date().nullable().optional(),
  ownerId: objectId.nullable().optional(),
  contributorIds: z.array(objectId).max(50).optional(),
});

function checkPeople(team, d) {
  const ids = [d.ownerId, ...(d.contributorIds || [])].filter(Boolean);
  return ids.every((id) => isMember(team, id));
}

// POST /api/teams/:id/goals
export async function createGoal(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  if (!perm.manageGoals(ctx.me.role)) return forbidden(res, "Only a Leader can create project goals");
  const parsed = goalSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const d = parsed.data;
  if (!checkPeople(ctx.team, d)) return fail(res, 400, "VALIDATION_ERROR", "The owner and contributors must be members of this project");

  const me = String(req.user.id);
  const contributors = [...new Set(d.contributorIds || [])].filter((id) => id !== d.ownerId);
  const goal = await Goal.create({ team: ctx.team._id, title: d.title, description: d.description || null, dueAt: d.dueAt ?? null, owner: d.ownerId || null, contributors, createdBy: me });
  await logActivity({ team: ctx.team, actor: me, type: "goal_created", goal, text: `created the goal “${goal.title}”` });
  const members = await memberList(ctx.team);
  const name = (id) => members.find((m) => m.userId === String(id))?.name || "someone";
  if (goal.owner) await logActivity({ team: ctx.team, actor: me, type: "goal_member_added", goal, text: `made ${name(goal.owner)} the owner of “${goal.title}”` });
  for (const c of contributors) await logActivity({ team: ctx.team, actor: me, type: "goal_member_added", goal, text: `added ${name(c)} to “${goal.title}”` });
  await notify({ users: [goal.owner, ...contributors], actor: me, team: ctx.team, type: "goal", title: `You are on a new goal: ${goal.title}`, message: goal.owner && String(goal.owner) !== me ? `${name(goal.owner)} is the owner` : "", push: true });

  req.params.gid = String(goal._id);
  res.status(201);
  return sendGoal(ctx, req, res);
}

// PUT /api/teams/:id/goals/:gid
export async function updateGoal(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  if (!perm.manageGoals(ctx.me.role)) return forbidden(res, "Only a Leader can edit project goals");
  const goal = await loadGoal(ctx, req, res);
  if (!goal) return;
  const parsed = goalSchema.partial().safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const d = parsed.data;
  if (!checkPeople(ctx.team, d)) return fail(res, 400, "VALIDATION_ERROR", "The owner and contributors must be members of this project");

  const me = String(req.user.id);
  const members = await memberList(ctx.team);
  const name = (id) => members.find((m) => m.userId === String(id))?.name || "someone";
  const before = { owner: goal.owner ? String(goal.owner) : null, contributors: goal.contributors.map(String) };

  if (d.title !== undefined) goal.title = d.title;
  if (d.description !== undefined) goal.description = d.description || null;
  if (d.dueAt !== undefined) goal.dueAt = d.dueAt;
  if (d.ownerId !== undefined) goal.owner = d.ownerId;
  if (d.contributorIds !== undefined) goal.contributors = [...new Set(d.contributorIds)].filter((id) => id !== (d.ownerId !== undefined ? d.ownerId : before.owner));
  await goal.save();

  const added = [];
  if (d.ownerId !== undefined && d.ownerId && d.ownerId !== before.owner) {
    added.push(d.ownerId);
    await logActivity({ team: ctx.team, actor: me, type: "goal_member_added", goal, text: `made ${name(d.ownerId)} the owner of “${goal.title}”` });
  }
  for (const c of goal.contributors.map(String).filter((c) => !before.contributors.includes(c))) {
    added.push(c);
    await logActivity({ team: ctx.team, actor: me, type: "goal_member_added", goal, text: `added ${name(c)} to “${goal.title}”` });
  }
  if (added.length) await notify({ users: added, actor: me, team: ctx.team, type: "goal", title: `You were added to the goal: ${goal.title}`, push: true });

  return sendGoal(ctx, req, res);
}

// DELETE /api/teams/:id/goals/:gid - the tasks stay, only unlinked
export async function deleteGoal(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  if (!ctx.top) return forbidden(res, "Only the Manager can delete project goals");
  const goal = await loadGoal(ctx, req, res);
  if (!goal) return;
  const blockers = await Support.find({ goal: goal._id }).select("_id");
  await Promise.all([
    Task.updateMany({ goal: goal._id }, { $set: { goal: null } }),
    Milestone.deleteMany({ goal: goal._id }),
    GoalUpdate.deleteMany({ goal: goal._id }),
    Attachment.deleteMany({ support: { $in: blockers.map((b) => b._id) } }),
    Support.deleteMany({ goal: goal._id }),
  ]);
  await logActivity({ team: ctx.team, actor: req.user.id, type: "goal_deleted", text: `deleted the goal “${goal.title}”` });
  await goal.deleteOne();
  res.json({ ok: true });
}

// GET /api/teams/:id/goals/:gid - everything about one goal
export async function getGoal(req, res) {
  const ctx = await loadTeam(req, res);
  if (ctx) await sendGoal(ctx, req, res);
}

// Sends the goal after a change too, so the screen always shows the goal as the server has it.
async function sendGoal(ctx, req, res) {
  const goal = await loadGoal(ctx, req, res);
  if (!goal) return;
  const tz = await timeZoneOf(req.user.id);
  const now = new Date();
  const [tasks, milestones, blockers, updates, history, members] = await Promise.all([
    Task.find({ goal: goal._id }).populate("user", "name").sort({ dueAt: 1, createdAt: 1 }).limit(200),
    Milestone.find({ goal: goal._id }).sort({ dueAt: 1, createdAt: 1 }),
    Support.find({ goal: goal._id, kind: "blocker" }).populate(SUPPORT_POPULATE).sort({ createdAt: -1 }),
    GoalUpdate.find({ goal: goal._id }).sort({ createdAt: -1 }).limit(40),
    Activity.find({ goal: goal._id }).populate("actor", "name").sort({ createdAt: -1 }).limit(40),
    memberList(ctx.team),
  ]);
  const names = new Map(members.map((m) => [m.userId, m.name]));
  const roles = rolesOf(ctx.team);
  const card = goalCard(goal, { tasks, milestones, blockers }, names, roles, now, tz);

  res.json({
    goal: card,
    milestones: milestones.map((m) => ({
      id: String(m._id),
      title: m.title,
      description: m.description,
      dueAt: m.dueAt,
      status: m.status,
      completedAt: m.completedAt,
      owner: person(m.owner, names, roles),
      late: m.status !== "completed" && Boolean(m.dueAt) && m.dueAt < now,
    })),
    tasks: tasks.map((t) => ({ id: String(t._id), title: t.title, status: t.status, dueAt: t.dueAt, assignee: t.user?.name || "Unknown", overdue: t.status !== "completed" && Boolean(t.dueAt) && t.dueAt < now })),
    blockers: blockers.map((b) => supportView(b, roles)),
    updates: updates.map((u) => ({ id: String(u._id), text: u.text, createdAt: u.createdAt, author: person(u.author, names, roles) })),
    activity: history.map((a) => ({ id: String(a._id), type: a.type, text: a.text, createdAt: a.createdAt, actor: a.actor?.name || "Someone" })),
  });
}

// ---- Milestones ------------------------------------------------------------------------------

const milestoneSchema = z.object({
  title: z.string().trim().min(1, "Give the milestone a title").max(120),
  description: z.string().trim().max(500).nullable().optional(),
  dueAt: z.coerce.date().nullable().optional(),
  ownerId: objectId.nullable().optional(),
  status: z.enum(MILESTONE_STATUS).optional(),
});

async function loadMilestone(goal, req, res) {
  const m = mongoose.isValidObjectId(req.params.mid) ? await Milestone.findOne({ _id: req.params.mid, goal: goal._id }) : null;
  if (!m) fail(res, 404, "NOT_FOUND", "Milestone not found");
  return m;
}

// POST /api/teams/:id/goals/:gid/milestones
export async function createMilestone(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  if (!perm.manageGoals(ctx.me.role)) return forbidden(res, "Only a Leader can add milestones");
  const goal = await loadGoal(ctx, req, res);
  if (!goal) return;
  const parsed = milestoneSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const d = parsed.data;
  if (d.ownerId && !isMember(ctx.team, d.ownerId)) return fail(res, 400, "VALIDATION_ERROR", "The responsible person must be a member of this project");

  const me = String(req.user.id);
  const status = d.status || "pending";
  const m = await Milestone.create({
    team: ctx.team._id, goal: goal._id, title: d.title, description: d.description || null, dueAt: d.dueAt ?? null, owner: d.ownerId || null,
    status, completedAt: status === "completed" ? new Date() : null, createdBy: me,
  });
  await logActivity({ team: ctx.team, actor: me, type: "milestone_created", goal, text: `added the milestone “${m.title}” to “${goal.title}”` });
  if (m.owner) await notify({ users: [m.owner], actor: me, team: ctx.team, type: "goal", title: `You are responsible for a milestone: ${m.title}`, message: goal.title, push: true });
  return sendGoal(ctx, req, res);
}

// PUT /api/teams/:id/goals/:gid/milestones/:mid - a Leader changes anything; the responsible person changes the status
export async function updateMilestone(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const goal = await loadGoal(ctx, req, res);
  if (!goal) return;
  const m = await loadMilestone(goal, req, res);
  if (!m) return;
  const parsed = milestoneSchema.partial().safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const d = parsed.data;
  if (Object.keys(d).length === 0) return fail(res, 400, "VALIDATION_ERROR", "Nothing to update");

  const me = String(req.user.id);
  const leader = perm.manageGoals(ctx.me.role);
  const responsible = Boolean(m.owner) && String(m.owner) === me;
  const onlyStatus = Object.keys(d).every((k) => k === "status");
  if (!leader && !(responsible && onlyStatus)) return forbidden(res, leader ? "You cannot change this milestone" : "Only a Leader can edit a milestone. The person responsible can change its status.");
  if (d.ownerId && !isMember(ctx.team, d.ownerId)) return fail(res, 400, "VALIDATION_ERROR", "The responsible person must be a member of this project");

  const wasDone = m.status === "completed";
  const oldOwner = m.owner ? String(m.owner) : null;
  if (d.title !== undefined) m.title = d.title;
  if (d.description !== undefined) m.description = d.description || null;
  if (d.dueAt !== undefined) m.dueAt = d.dueAt;
  if (d.ownerId !== undefined) m.owner = d.ownerId;
  if (d.status !== undefined) {
    m.status = d.status;
    m.completedAt = d.status === "completed" ? new Date() : null;
  }
  await m.save();

  if (d.status === "completed" && !wasDone) {
    await logActivity({ team: ctx.team, actor: me, type: "milestone_completed", goal, text: `completed the milestone “${m.title}” of “${goal.title}”` });
    await notify({ users: [goal.owner], actor: me, team: ctx.team, type: "goal", title: `Milestone completed: ${m.title}`, message: goal.title });
  }
  if (d.ownerId && d.ownerId !== oldOwner) await notify({ users: [d.ownerId], actor: me, team: ctx.team, type: "goal", title: `You are responsible for a milestone: ${m.title}`, message: goal.title, push: true });
  return sendGoal(ctx, req, res);
}

// DELETE /api/teams/:id/goals/:gid/milestones/:mid
export async function deleteMilestone(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  if (!perm.manageGoals(ctx.me.role)) return forbidden(res, "Only a Leader can remove milestones");
  const goal = await loadGoal(ctx, req, res);
  if (!goal) return;
  const m = await loadMilestone(goal, req, res);
  if (!m) return;
  await m.deleteOne();
  return sendGoal(ctx, req, res);
}

// ---- Progress updates ------------------------------------------------------------------------

// POST /api/teams/:id/goals/:gid/updates { text } - any member
export async function postUpdate(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const goal = await loadGoal(ctx, req, res);
  if (!goal) return;
  const parsed = z.object({ text: z.string().trim().min(1, "Write the update first").max(500, "An update can be up to 500 characters") }).safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const me = String(req.user.id);
  const u = await GoalUpdate.create({ team: ctx.team._id, goal: goal._id, author: me, text: parsed.data.text });
  const who = (await User.findById(me).select("name"))?.name || "Someone";
  await logActivity({ team: ctx.team, actor: me, type: "progress_updated", goal, text: `posted a progress update on “${goal.title}”` });
  await notify({ users: [goal.owner, ...goal.contributors], actor: me, team: ctx.team, type: "goal", title: `${who} posted an update on ${goal.title}`, message: u.text });
  return sendGoal(ctx, req, res);
}

// DELETE /api/teams/:id/goals/:gid/updates/:uid - the author or a Leader
export async function deleteUpdate(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const goal = await loadGoal(ctx, req, res);
  if (!goal) return;
  const u = mongoose.isValidObjectId(req.params.uid) ? await GoalUpdate.findOne({ _id: req.params.uid, goal: goal._id }) : null;
  if (!u) return fail(res, 404, "NOT_FOUND", "Update not found");
  if (String(u.author) !== String(req.user.id) && !perm.manageGoals(ctx.me.role)) return forbidden(res, "Only the author or a Leader can remove an update");
  await u.deleteOne();
  return sendGoal(ctx, req, res);
}
