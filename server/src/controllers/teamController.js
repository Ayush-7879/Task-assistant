import mongoose from "mongoose";
import { z } from "zod";
import Team, { ROLES } from "../models/Team.js";
import User from "../models/User.js";
import Task from "../models/Task.js";
import { PROFILE_ID_RE, normalizeProfileId } from "../utils/profileId.js";
import { logActivity, notify } from "../services/teamService.js";

// ---- Permissions -----------------------------------------------------------------------------
// Every rule lives here on the server. The screens only hide buttons; they are not the protection.

const can = {
  editTeam: (role) => role === "leader", // rename, delete
  manageMembers: (role) => role === "leader" || role === "manager", // add people
  removeMembers: (role) => role === "leader",
  changeRoles: (role) => role === "leader",
  // Leaders and Managers see every member's tasks. Team Members see the team's tasks too (only this team's).
  seeAllTasks: () => true,
};

export const fail = (res, status, code, message, details) =>
  res.status(status).json({ error: { code, message, ...(details && { details }) } });
export const notFound = (res) => fail(res, 404, "NOT_FOUND", "Team not found");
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
  return { team, me };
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
  if (problems.alreadyInTeam.length) parts.push(`Already in this team: ${problems.alreadyInTeam.join(", ")}`);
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
      joinedAt: m.joinedAt,
      isMe: String(m.user) === String(myId),
    }))
    .sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role) || a.name.localeCompare(b.name));
  const me = members.find((m) => m.isMe);
  return { id: String(team._id), name: team.name, createdAt: team.createdAt, myRole: me?.role, myTitle: me?.title || null, members };
}

// ---- Teams -----------------------------------------------------------------------------------

// GET /api/teams - the teams I am in
export async function listTeams(req, res) {
  const teams = await Team.find({ "members.user": req.user.id }).sort({ updatedAt: -1 });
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
    .object({ name: z.string().trim().min(1, "Give the team a name").max(80), memberIds: idsField.default([]) })
    .safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const { name, memberIds } = parsed.data;

  const { users, message, problems } = await resolveProfileIds(memberIds, { selfId: req.user.id });
  if (problems) return fail(res, 400, "INVALID_PROFILE_IDS", message, problems);

  const team = await Team.create({
    name,
    createdBy: req.user.id,
    members: [{ user: req.user.id, role: "leader" }, ...users.map((u) => ({ user: u._id, role: "member" }))],
  });
  await logActivity({ team, actor: req.user.id, type: "team_created", text: `created the team “${team.name}”` });
  for (const u of users) await logActivity({ team, actor: req.user.id, type: "member_added", text: `added ${u.name} to the team` });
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
  if (!can.editTeam(ctx.me.role)) return forbidden(res, "Only a Leader can edit the team");
  const parsed = z.object({ name: z.string().trim().min(1, "Give the team a name").max(80) }).safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  ctx.team.name = parsed.data.name;
  await ctx.team.save();
  res.json(await teamDetail(ctx.team, req.user.id));
}

// DELETE /api/teams/:id - Leader only. Members keep their tasks; the tasks just leave the team.
export async function deleteTeam(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  if (!can.editTeam(ctx.me.role)) return forbidden(res, "Only a Leader can delete the team");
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

  const alreadyIn = new Set(ctx.team.members.map((m) => String(m.user)));
  const { users, message, problems } = await resolveProfileIds(parsed.data.profileIds, { selfId: req.user.id, alreadyIn });
  if (problems) return fail(res, 400, "INVALID_PROFILE_IDS", message, problems);

  for (const u of users) ctx.team.members.push({ user: u._id, role: "member" });
  await ctx.team.save();
  for (const u of users) await logActivity({ team: ctx.team, actor: req.user.id, type: "member_added", text: `added ${u.name} to the team` });
  const adder = (await User.findById(req.user.id).select("name"))?.name || "A team Leader";
  await notify({ users: users.map((u) => u._id), actor: req.user.id, team: ctx.team, type: "joined", title: `You were added to the team ${ctx.team.name}`, message: `${adder} added you to the team`, push: true });
  res.status(201).json(await teamDetail(ctx.team, req.user.id));
}

const leaderCount = (team) => team.members.filter((m) => m.role === "leader").length;

// PUT /api/teams/:id/members/:userId { role } - Leader only. The team always keeps at least one Leader.
export async function changeRole(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  if (!can.changeRoles(ctx.me.role)) return forbidden(res, "Only a Leader can change roles");
  const parsed = z
    .object({
      role: z.enum(ROLES),
      title: z.string().trim().max(40, "The post can be up to 40 characters").nullable().optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "VALIDATION_ERROR", parsed.error.issues[0]?.message || "Choose Leader, Manager or Other");

  const target = ctx.team.members.find((m) => String(m.user) === req.params.userId);
  if (!target) return fail(res, 404, "NOT_FOUND", "That person is not in this team");
  if (target.role === "leader" && parsed.data.role !== "leader" && leaderCount(ctx.team) <= 1) {
    return fail(res, 400, "LAST_LEADER", "The team needs at least one Leader. Make someone else a Leader first.");
  }
  const was = target.role;
  target.role = parsed.data.role;
  // The post belongs to the "Other" role only. A Leader or Manager is shown by that role.
  if (parsed.data.role !== "member") target.title = null;
  else if (parsed.data.title !== undefined) target.title = parsed.data.title || null;
  await ctx.team.save();
  if (was !== target.role) {
    const who = await User.findById(req.params.userId).select("name");
    const label = { leader: "Leader", manager: "Manager", reviewer: "Reviewer", member: "Other" }[target.role];
    await logActivity({ team: ctx.team, actor: req.user.id, type: "role_changed", text: `made ${who?.name || "a member"} ${label === "Other" ? "an Other member" : `a ${label}`}` });
  }
  res.json(await teamDetail(ctx.team, req.user.id));
}

// DELETE /api/teams/:id/members/:userId - a Leader removes anyone; anyone can remove themselves (leave).
export async function removeMember(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const self = req.params.userId === String(req.user.id);
  if (!self && !can.removeMembers(ctx.me.role)) return forbidden(res, "Only a Leader can remove members");

  const target = ctx.team.members.find((m) => String(m.user) === req.params.userId);
  if (!target) return fail(res, 404, "NOT_FOUND", "That person is not in this team");
  if (target.role === "leader" && leaderCount(ctx.team) <= 1) {
    return fail(res, 400, "LAST_LEADER", "The team needs at least one Leader. Make someone else a Leader first, or delete the team.");
  }
  ctx.team.members = ctx.team.members.filter((m) => String(m.user) !== req.params.userId);
  await ctx.team.save();
  const gone = await User.findById(req.params.userId).select("name");
  await logActivity({ team: ctx.team, actor: req.user.id, type: self ? "member_left" : "member_removed", text: self ? "left the team" : `removed ${gone?.name || "a member"} from the team` });
  res.json(self ? { ok: true, left: true } : await teamDetail(ctx.team, req.user.id));
}
