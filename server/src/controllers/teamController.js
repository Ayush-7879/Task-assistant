import mongoose from "mongoose";
import { z } from "zod";
import Team, { ROLES } from "../models/Team.js";
import User from "../models/User.js";
import Task from "../models/Task.js";
import TeamInvite from "../models/TeamInvite.js";
import { PROFILE_ID_RE, normalizeProfileId } from "../utils/profileId.js";
import { teamScope } from "../utils/companyScope.js";
import { logActivity, notify } from "../services/teamService.js";

// ---- Permissions -----------------------------------------------------------------------------
// Every rule lives here on the server. The screens only hide buttons; they are not the protection.

const can = {
  editTeam: (role) => role === "leader" || role === "manager", // rename, delete
  manageMembers: (role) => role === "leader" || role === "manager", // add people
  removeMembers: (role) => role === "leader" || role === "manager",
  changeRoles: (role) => role === "leader" || role === "manager",
  // Leaders and Managers see every member's tasks. Team Members see the team's tasks too (only this team's).
  seeAllTasks: () => true,
};

export const fail = (res, status, code, message, details) =>
  res.status(status).json({ error: { code, message, ...(details && { details }) } });
export const notFound = (res) => fail(res, 404, "NOT_FOUND", "Project not found");
export const forbidden = (res, message = "You do not have permission to do that") => fail(res, 403, "FORBIDDEN", message);
export const badRequest = (res, error) =>
  fail(res, 400, "VALIDATION_ERROR", error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "));

// Loads the team for this request. Someone who is not in the team gets "not found", so the existence of
// other teams is never revealed. Returns { team, me } where me is this user's membership.
export async function loadTeam(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) return notFound(res), null;
  const team = await Team.findById(id);
  const me = team?.members.find((m) => String(m.user) === String(req.user.id));
  if (!team || !me) return notFound(res), null;
  // Manager-only powers. (An older project that has no Manager yet lets its Leader act as one.)
  const top = me.role === "manager" || (me.role === "leader" && !team.members.some((m) => m.role === "manager"));
  return { team, me, top };
}

// ---- Profile IDs typed by a person -----------------------------------------------------------

// Turns what was typed into users. Anything wrong is reported together, so it can be fixed in one go.
async function resolveProfileIds(rawIds, { selfId, alreadyIn = new Set() }) {
  const problems = { invalid: [], duplicate: [], notFound: [], self: [], alreadyInTeam: [] };
  const seen = new Set();
  const wanted = [];

  for (const raw of rawIds) {
    const id = normalizeProfileId(raw);
    if (!PROFILE_ID_RE.test(id)) {
      problems.invalid.push(String(raw).trim() || "(empty)");
    } else if (seen.has(id)) {
      if (!problems.duplicate.includes(id)) problems.duplicate.push(id);
    } else {
      seen.add(id);
      wanted.push(id);
    }
  }

  const found = wanted.length ? await User.find({ profileId: { $in: wanted } }).select("name profileId") : [];
  const byId = new Map(found.map((u) => [u.profileId, u]));
  const users = [];
  for (const id of wanted) {
    const u = byId.get(id);
    if (!u) problems.notFound.push(id);
    else if (String(u._id) === String(selfId)) problems.self.push(id);
    else if (alreadyIn.has(String(u._id))) problems.alreadyInTeam.push(id);
    else users.push(u);
  }

  const parts = [];
  if (problems.invalid.length) parts.push(`Not a valid Profile ID: ${problems.invalid.join(", ")}`);
  if (problems.duplicate.length) parts.push(`Entered more than once: ${problems.duplicate.join(", ")}`);
  if (problems.notFound.length) parts.push(`No user has this ID: ${problems.notFound.join(", ")}`);
  if (problems.self.length) parts.push(`${problems.self.join(", ")} is your own ID${alreadyIn.size ? " and you are already in this team" : " (you are added automatically)"}`);
  if (problems.alreadyInTeam.length) parts.push(`Already in this project or waiting to answer an invitation: ${problems.alreadyInTeam.join(", ")}`);
  return { users, message: parts.join(". "), problems: parts.length ? problems : null };
}

const idsField = z.array(z.string().max(40)).max(50, "Add up to 50 people at a time");

// ---- Shapes sent to the screens --------------------------------------------------------------

export async function teamDetail(team, myId) {
  const users = await User.find({ _id: { $in: team.members.map((m) => m.user) } }).select("name profileId");
  const byId = new Map(users.map((u) => [String(u._id), u]));
  const members = team.members
    .map((m) => ({
      userId: String(m.user),
      name: byId.get(String(m.user))?.name || "Unknown",
      profileId: byId.get(String(m.user))?.profileId || null,
      role: m.role,
      title: m.role === "member" ? m.title || null : null,
      access: m.role === "manager" ? "edit" : m.access || "edit",
      joinedAt: m.joinedAt,
      isMe: String(m.user) === String(myId),
    }))
    .sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role) || a.name.localeCompare(b.name));
  const me = members.find((m) => m.isMe);
  // People who were invited and have not answered yet.
  const waiting = await TeamInvite.find({ team: team._id, status: "pending" }).populate("user", "name profileId").sort({ createdAt: 1 });
  const pendingInvites = waiting.map((i) => ({ id: String(i._id), userId: String(i.user?._id), name: i.user?.name || "Unknown", profileId: i.user?.profileId || null, invitedAt: i.createdAt }));
  return { id: String(team._id), name: team.name, createdAt: team.createdAt, myRole: me?.role, myTitle: me?.title || null, myAccess: me?.access || "edit", members, pendingInvites };
}

// Nobody is added straight away: each person gets an invitation they can approve or reject.
async function sendInvites({ team, users, inviterId }) {
  if (!users.length) return;
  const inviter = await User.findById(inviterId).select("name");
  await TeamInvite.insertMany(users.map((u) => ({ team: team._id, user: u._id, invitedBy: inviterId })));
  for (const u of users) await logActivity({ team, actor: inviterId, type: "member_invited", text: `invited ${u.name} to the project` });
  await notify({
    users: users.map((u) => u._id), actor: inviterId, team, type: "invite", push: true, linkTo: "/teams",
    title: `Invitation to join the project ${team.name}`,
    message: `${inviter?.name || "A team Leader"} invited you. Approve or reject it on the Projects page.`,
  });
}

// ---- Teams -----------------------------------------------------------------------------------

// GET /api/teams - the teams I am in
export async function listTeams(req, res) {
  const teams = await Team.find(teamScope(req)).sort({ updatedAt: -1 }); // Main profile: all; a company: the ones placed in it
  res.json(
    teams.map((t) => ({
      id: String(t._id),
      name: t.name,
      memberCount: t.members.length,
      myRole: t.members.find((m) => String(m.user) === String(req.user.id))?.role,
      myTitle: t.members.find((m) => String(m.user) === String(req.user.id))?.title || null,
      createdAt: t.createdAt,
    }))
  );
}

// POST /api/teams { name, memberIds: ["USR-..."] } - I become the Leader
export async function createTeam(req, res) {
  const parsed = z
    .object({ name: z.string().trim().min(1, "Give the project a name").max(80), memberIds: idsField.default([]) })
    .safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const { name, memberIds } = parsed.data;

  const { users, message, problems } = await resolveProfileIds(memberIds, { selfId: req.user.id });
  if (problems) return fail(res, 400, "INVALID_PROFILE_IDS", message, problems);

  const team = await Team.create({
    name,
    createdBy: req.user.id,
    members: [{ user: req.user.id, role: "manager", company: req.company }],
  });
  await logActivity({ team, actor: req.user.id, type: "team_created", text: `created the project “${team.name}”` });
  await sendInvites({ team, users, inviterId: req.user.id });
  res.status(201).json(await teamDetail(team, req.user.id));
}

// GET /api/teams/:id
export async function getTeam(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  res.json(await teamDetail(ctx.team, req.user.id));
}

// PUT /api/teams/:id { name } - Leader only
export async function renameTeam(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  if (!ctx.top) return forbidden(res, "Only the Manager can edit the project");
  const parsed = z.object({ name: z.string().trim().min(1, "Give the project a name").max(80) }).safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  ctx.team.name = parsed.data.name;
  await ctx.team.save();
  res.json(await teamDetail(ctx.team, req.user.id));
}

// DELETE /api/teams/:id - Leader only. Members keep their tasks; the tasks just leave the team.
export async function deleteTeam(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  if (!ctx.top) return forbidden(res, "Only the Manager can delete the project");
  await Task.updateMany({ team: ctx.team._id }, { $set: { team: null } });
  await ctx.team.deleteOne();
  res.json({ ok: true });
}

// ---- Members ---------------------------------------------------------------------------------

// POST /api/teams/:id/members { profileIds: [...] } - Leader or Manager. New people join as Team Members.
export async function addMembers(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  if (!can.manageMembers(ctx.me.role)) return forbidden(res, "Only a Leader or Manager can add members");
  const parsed = z.object({ profileIds: idsField.min(1, "Enter at least one Profile ID") }).safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);

  const open = await TeamInvite.find({ team: ctx.team._id, status: "pending" }).select("user");
  const alreadyIn = new Set([...ctx.team.members.map((m) => String(m.user)), ...open.map((i) => String(i.user))]);
  const { users, message, problems } = await resolveProfileIds(parsed.data.profileIds, { selfId: req.user.id, alreadyIn });
  if (problems) return fail(res, 400, "INVALID_PROFILE_IDS", message, problems);

  await sendInvites({ team: ctx.team, users, inviterId: req.user.id });
  res.status(201).json(await teamDetail(ctx.team, req.user.id));
}

const leaderCount = (team) => team.members.filter((m) => m.role === "leader" || m.role === "manager").length; // people who can run the team

// PUT /api/teams/:id/members/:userId { role } - Leader only. The team always keeps at least one Leader.
export async function changeRole(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  if (!ctx.top) return forbidden(res, "Only the Manager can change roles");
  const parsed = z
    .object({
      role: z.enum(ROLES),
      access: z.enum(["view", "edit"]).optional(),
      title: z.string().trim().max(40, "The post can be up to 40 characters").nullable().optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "VALIDATION_ERROR", parsed.error.issues[0]?.message || "Choose Leader, Manager or Other");

  const target = ctx.team.members.find((m) => String(m.user) === req.params.userId);
  if (!target) return fail(res, 404, "NOT_FOUND", "That person is not in this project");
  if ((target.role === "leader" || target.role === "manager") && parsed.data.role !== "leader" && parsed.data.role !== "manager" && leaderCount(ctx.team) <= 1) {
    return fail(res, 400, "LAST_LEADER", "The project needs at least one Leader. Make someone else a Leader first.");
  }
  // Only a Manager can make someone a Manager, change a Manager, or switch a person between View and Edit.
  if (ctx.me.role !== "manager") {
    if (parsed.data.role === "manager" || target.role === "manager") return forbidden(res, "Only a Manager can do that");
    if (parsed.data.access !== undefined && parsed.data.access !== (target.access || "edit")) return forbidden(res, "Only a Manager can set View or Edit access");
  }
  const was = target.role;
  const wasAccess = target.access || "edit";
  target.role = parsed.data.role;
  if (parsed.data.access !== undefined) target.access = parsed.data.access;
  // The post belongs to the "Other" role only. A Leader or Manager is shown by that role.
  if (parsed.data.role !== "member") target.title = null;
  else if (parsed.data.title !== undefined) target.title = parsed.data.title || null;
  await ctx.team.save();
  if (was !== target.role) {
    const who = await User.findById(req.params.userId).select("name");
    const label = { leader: "Leader", manager: "Manager", reviewer: "Reviewer", member: "Team Member" }[target.role];
    await logActivity({ team: ctx.team, actor: req.user.id, type: "role_changed", text: `made ${who?.name || "a member"} ${`a ${label}`}` });
  }
  if (wasAccess !== (target.access || "edit")) {
    const who = await User.findById(req.params.userId).select("name");
    await logActivity({ team: ctx.team, actor: req.user.id, type: "access_changed", text: `set ${who?.name || "a member"} to ${target.access === "view" ? "View only" : "View and Edit"}` });
  }
  res.json(await teamDetail(ctx.team, req.user.id));
}

// DELETE /api/teams/:id/members/:userId - a Leader removes anyone; anyone can remove themselves (leave).
export async function removeMember(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const self = req.params.userId === String(req.user.id);
  if (!self && !ctx.top) return forbidden(res, "Only the Manager can remove members");

  const target = ctx.team.members.find((m) => String(m.user) === req.params.userId);
  if (!target) return fail(res, 404, "NOT_FOUND", "That person is not in this project");
  if ((target.role === "leader" || target.role === "manager") && leaderCount(ctx.team) <= 1) {
    return fail(res, 400, "LAST_LEADER", "The project needs at least one Leader. Make someone else a Leader first, or delete the project.");
  }
  ctx.team.members = ctx.team.members.filter((m) => String(m.user) !== req.params.userId);
  await ctx.team.save();
  const gone = await User.findById(req.params.userId).select("name");
  await logActivity({ team: ctx.team, actor: req.user.id, type: self ? "member_left" : "member_removed", text: self ? "left the project" : `removed ${gone?.name || "a member"} from the project` });
  res.json(self ? { ok: true, left: true } : await teamDetail(ctx.team, req.user.id));
}

// DELETE /api/teams/:id/invites/:inviteId - Leader or Manager withdraws an invitation that is still waiting
export async function cancelInvite(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  if (!can.manageMembers(ctx.me.role)) return forbidden(res, "Only a Leader or Manager can cancel invitations");
  if (!mongoose.isValidObjectId(req.params.inviteId)) return fail(res, 404, "NOT_FOUND", "Invitation not found");
  const invite = await TeamInvite.findOneAndDelete({ _id: req.params.inviteId, team: ctx.team._id, status: "pending" });
  if (!invite) return fail(res, 404, "NOT_FOUND", "Invitation not found");
  res.json(await teamDetail(ctx.team, req.user.id));
}

// ---- Invitations I received ------------------------------------------------------------------

// GET /api/invites - waiting invitations, with what the person needs to decide: team, who invited them, team tasks
export async function listMyInvites(req, res) {
  const invites = await TeamInvite.find({ user: req.user.id, status: "pending" })
    .sort({ createdAt: -1 })
    .populate("invitedBy", "name email profileId")
    .populate("team", "name members");
  const out = [];
  for (const i of invites) {
    if (!i.team) continue; // the team was deleted
    const tasks = await Task.find({ team: i.team._id }).sort({ dueAt: 1, createdAt: -1 }).limit(8).select("title status dueAt priority");
    const taskCount = await Task.countDocuments({ team: i.team._id });
    out.push({
      id: String(i._id),
      teamId: String(i.team._id),
      teamName: i.team.name,
      memberCount: i.team.members.length,
      invitedBy: { name: i.invitedBy?.name || "Unknown", email: i.invitedBy?.email || null, profileId: i.invitedBy?.profileId || null },
      invitedAt: i.createdAt,
      taskCount,
      tasks: tasks.map((t) => ({ id: String(t._id), title: t.title, status: t.status, dueAt: t.dueAt, priority: t.priority })),
    });
  }
  res.json(out);
}

async function respond(req, res, accept) {
  if (!mongoose.isValidObjectId(req.params.inviteId)) return fail(res, 404, "NOT_FOUND", "Invitation not found");
  // Changing the status first means two quick taps cannot add the person twice.
  const invite = await TeamInvite.findOneAndUpdate(
    { _id: req.params.inviteId, user: req.user.id, status: "pending" },
    { $set: { status: accept ? "accepted" : "rejected", respondedAt: new Date() } },
    { new: true }
  );
  if (!invite) return fail(res, 404, "NOT_FOUND", "This invitation is no longer waiting");
  const team = await Team.findById(invite.team);
  if (!team) return fail(res, 404, "NOT_FOUND", "That project no longer exists");
  const me = await User.findById(req.user.id).select("name");
  const who = me?.name || "A person";
  if (accept) {
    if (!team.members.some((m) => String(m.user) === String(req.user.id))) {
      team.members.push({ user: req.user.id, role: "member", company: req.company }); // shown in the company chosen now
      await team.save();
    }
    await logActivity({ team, actor: req.user.id, type: "member_added", text: `${who} accepted the invitation and joined` });
  } else {
    await logActivity({ team, actor: req.user.id, type: "member_invite_rejected", text: `${who} rejected the invitation` });
  }
  await notify({
    users: [invite.invitedBy], actor: req.user.id, team, type: "invite", push: true, linkTo: accept ? `/teams/${team._id}` : "/teams",
    title: `${who} ${accept ? "accepted" : "rejected"} your invitation`,
    message: `Project: ${team.name}`,
  });
  res.json({ ok: true, accepted: accept, teamId: String(team._id) });
}

// POST /api/invites/:inviteId/accept and /reject
export const acceptInvite = (req, res) => respond(req, res, true);
export const rejectInvite = (req, res) => respond(req, res, false);
