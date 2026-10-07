// The team discussion board, shared resources and leader announcements.
import mongoose from "mongoose";
import { z } from "zod";
import Discussion, { DISCUSSION_KINDS } from "../models/Discussion.js";
import Comment from "../models/Comment.js";
import Resource, { RESOURCE_KINDS } from "../models/Resource.js";
import Attachment from "../models/Attachment.js";
import Announcement from "../models/Announcement.js";
import User from "../models/User.js";
import { loadTeam, fail, forbidden, badRequest } from "./teamController.js";
import { perm, memberList, logActivity, notify, resolveMentions } from "../services/teamService.js";
import { saveAttachment, attachmentView, listAttachments, findAttachment, sendAttachment } from "../services/filesService.js";

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const rolesOf = (team) => new Map(team.members.map((m) => [String(m.user), { role: m.role, title: m.title || null }]));
const nameOf = async (id) => (await User.findById(id).select("name"))?.name || "Someone";

function person(u, roles) {
  if (!u) return null;
  const id = String(u._id || u);
  const info = roles.get(id);
  return { id, name: u.name || "Former member", role: info?.role || null, title: info?.role === "member" ? info.title : null };
}

// ---- Discussions -----------------------------------------------------------------------------

async function loadDiscussion(ctx, req, res) {
  const d = mongoose.isValidObjectId(req.params.did) ? await Discussion.findOne({ _id: req.params.did, team: ctx.team._id }).populate("author", "name") : null;
  if (!d) fail(res, 404, "NOT_FOUND", "Discussion not found");
  return d;
}

const discussionView = (d, roles, replies = 0) => ({
  id: String(d._id),
  title: d.title,
  body: d.body,
  kind: d.kind,
  pinned: d.pinned,
  resolved: d.resolved,
  resolvedAt: d.resolvedAt,
  author: person(d.author, roles),
  replies,
  createdAt: d.createdAt,
  lastActivityAt: d.lastActivityAt,
});

// GET /api/teams/:id/discussions?filter=all|open|resolved|pinned&q=
export async function listDiscussions(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const q = z.object({ filter: z.enum(["all", "open", "resolved", "pinned"]).default("all"), q: z.string().trim().max(80).optional() }).safeParse(req.query);
  if (!q.success) return badRequest(res, q.error);

  const filter = { team: ctx.team._id };
  if (q.data.filter === "open") filter.resolved = false;
  if (q.data.filter === "resolved") filter.resolved = true;
  if (q.data.filter === "pinned") filter.pinned = true;
  if (q.data.q) {
    const rx = new RegExp(escapeRegex(q.data.q), "i");
    filter.$or = [{ title: rx }, { body: rx }];
  }
  const [rows, total, open] = await Promise.all([
    Discussion.find(filter).populate("author", "name").sort({ pinned: -1, lastActivityAt: -1 }).limit(200),
    Discussion.countDocuments({ team: ctx.team._id }),
    Discussion.countDocuments({ team: ctx.team._id, resolved: false }),
  ]);
  const counts = await Comment.aggregate([{ $match: { discussion: { $in: rows.map((r) => r._id) } } }, { $group: { _id: "$discussion", n: { $sum: 1 } } }]);
  const byId = new Map(counts.map((c) => [String(c._id), c.n]));
  const roles = rolesOf(ctx.team);
  res.json({ total, open, items: rows.map((d) => discussionView(d, roles, byId.get(String(d._id)) || 0)) });
}

const discussionSchema = z.object({
  title: z.string().trim().min(1, "Give the discussion a title").max(140),
  body: z.string().trim().max(3000).nullable().optional(),
  kind: z.enum(DISCUSSION_KINDS).default("discussion"),
});

// POST /api/teams/:id/discussions
export async function createDiscussion(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const parsed = discussionSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const me = String(req.user.id);
  const d = await Discussion.create({ team: ctx.team._id, author: me, ...parsed.data, body: parsed.data.body || null });
  await d.populate("author", "name");
  await logActivity({ team: ctx.team, actor: me, type: "discussion_started", text: `started a discussion: “${d.title}”` });

  const members = await memberList(ctx.team);
  const mentions = resolveMentions(`${d.title} ${d.body || ""}`, members).filter((id) => id !== me);
  if (mentions.length) await notify({ users: mentions, actor: me, team: ctx.team, type: "mention", title: `${d.author.name} mentioned you`, message: `In the discussion “${d.title}”`, push: true });
  res.status(201).json(discussionView(d, rolesOf(ctx.team)));
}

// GET /api/teams/:id/discussions/:did - the topic and its replies
export async function getDiscussion(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const d = await loadDiscussion(ctx, req, res);
  if (!d) return;
  const roles = rolesOf(ctx.team);
  const replies = await Comment.find({ discussion: d._id }).populate("author", "name").sort({ createdAt: 1 }).limit(300);
  res.json({
    discussion: discussionView(d, roles, replies.length),
    replies: replies.map((c) => ({ id: String(c._id), text: c.text, createdAt: c.createdAt, mentions: c.mentions.map(String), author: person(c.author, roles) })),
  });
}

// POST /api/teams/:id/discussions/:did/replies { text }
export async function addReply(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const d = await loadDiscussion(ctx, req, res);
  if (!d) return;
  const parsed = z.object({ text: z.string().trim().min(1, "Write a reply first").max(1000, "A reply can be up to 1000 characters") }).safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);

  const me = String(req.user.id);
  const members = await memberList(ctx.team);
  const mentions = resolveMentions(parsed.data.text, members).filter((id) => id !== me);
  const c = await Comment.create({ team: ctx.team._id, discussion: d._id, author: me, text: parsed.data.text, mentions });
  d.lastActivityAt = new Date();
  await d.save();
  const who = members.find((m) => m.userId === me)?.name || "Someone";
  await logActivity({ team: ctx.team, actor: me, type: "discussion_reply", text: `replied in the discussion “${d.title}”` });
  await notify({ users: [d.author._id], actor: me, team: ctx.team, type: "discussion", title: `${who} replied to your discussion`, message: d.title });
  if (mentions.length) await notify({ users: mentions, actor: me, team: ctx.team, type: "mention", title: `${who} mentioned you`, message: `In the discussion “${d.title}”`, push: true });
  res.status(201).json({ id: String(c._id), text: c.text, createdAt: c.createdAt, mentions: mentions.map(String), author: person({ _id: me, name: who }, rolesOf(ctx.team)) });
}

const discussionUpdate = z.object({ title: z.string().trim().min(1).max(140), body: z.string().trim().max(3000).nullable(), kind: z.enum(DISCUSSION_KINDS), pinned: z.boolean(), resolved: z.boolean() }).partial();

// PUT /api/teams/:id/discussions/:did - the author edits and resolves; a Leader or Manager also pins and resolves
export async function updateDiscussion(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const d = await loadDiscussion(ctx, req, res);
  if (!d) return;
  const parsed = discussionUpdate.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const u = parsed.data;
  if (Object.keys(u).length === 0) return fail(res, 400, "VALIDATION_ERROR", "Nothing to update");
  const me = String(req.user.id);
  const mine = String(d.author._id) === me;
  const mod = perm.moderate(ctx.me.role);

  if ((u.title !== undefined || u.body !== undefined || u.kind !== undefined) && !(mine || mod)) return forbidden(res, "Only the author, a Leader or a Manager can edit a discussion");
  if (u.pinned !== undefined && !mod) return forbidden(res, "Only a Leader or Manager can pin a discussion");
  if (u.resolved !== undefined && !(mine || mod)) return forbidden(res, "Only the author, a Leader or a Manager can mark a discussion resolved");

  if (u.title !== undefined) d.title = u.title;
  if (u.body !== undefined) d.body = u.body || null;
  if (u.kind !== undefined) d.kind = u.kind;
  if (u.pinned !== undefined && u.pinned !== d.pinned) {
    d.pinned = u.pinned;
    await logActivity({ team: ctx.team, actor: me, type: "discussion_pinned", text: `${u.pinned ? "pinned" : "unpinned"} the discussion “${d.title}”` });
  }
  if (u.resolved !== undefined && u.resolved !== d.resolved) {
    d.resolved = u.resolved;
    d.resolvedBy = u.resolved ? me : null;
    d.resolvedAt = u.resolved ? new Date() : null;
    await logActivity({ team: ctx.team, actor: me, type: "discussion_resolved", text: `${u.resolved ? "marked as resolved" : "reopened"} the discussion “${d.title}”` });
  }
  await d.save();
  res.json(discussionView(d, rolesOf(ctx.team), await Comment.countDocuments({ discussion: d._id })));
}

// DELETE /api/teams/:id/discussions/:did
export async function deleteDiscussion(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const d = await loadDiscussion(ctx, req, res);
  if (!d) return;
  if (String(d.author._id) !== String(req.user.id) && !perm.moderate(ctx.me.role)) return forbidden(res, "Only the author, a Leader or a Manager can delete a discussion");
  await Comment.deleteMany({ discussion: d._id });
  await d.deleteOne();
  res.json({ ok: true });
}

// ---- Resources -------------------------------------------------------------------------------

async function loadResource(ctx, req, res) {
  const r = mongoose.isValidObjectId(req.params.rid) ? await Resource.findOne({ _id: req.params.rid, team: ctx.team._id }).populate("createdBy", "name") : null;
  if (!r) fail(res, 404, "NOT_FOUND", "Resource not found");
  return r;
}

const resourceView = (r, roles, files = 0) => ({
  id: String(r._id),
  title: r.title,
  kind: r.kind,
  url: r.url,
  description: r.description,
  body: r.body,
  createdBy: person(r.createdBy, roles),
  createdAt: r.createdAt,
  files,
});

// Only web links. Anything else (javascript:, data:, file:) is refused so a saved link can never run code.
const webUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => {
    try {
      const u = new URL(v);
      return u.protocol === "http:" || u.protocol === "https:";
    } catch {
      return false;
    }
  }, "Enter a web link starting with http:// or https://");

const resourceSchema = z
  .object({
    title: z.string().trim().min(1, "Give the resource a title").max(120),
    kind: z.enum(RESOURCE_KINDS).default("link"),
    url: webUrl.nullable().optional(),
    description: z.string().trim().max(500).nullable().optional(),
    body: z.string().trim().max(4000).nullable().optional(),
  })
  .superRefine((v, ctx) => {
    if ((v.kind === "link" || v.kind === "tutorial") && !v.url) ctx.addIssue({ code: "custom", path: ["url"], message: "Add the link" });
    if ((v.kind === "note" || v.kind === "solution") && !v.body) ctx.addIssue({ code: "custom", path: ["body"], message: "Write the note or solution" });
  });

// GET /api/teams/:id/resources?kind=&q=
export async function listResources(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const q = z.object({ kind: z.enum(RESOURCE_KINDS).optional(), q: z.string().trim().max(80).optional() }).safeParse(req.query);
  if (!q.success) return badRequest(res, q.error);
  const filter = { team: ctx.team._id };
  if (q.data.kind) filter.kind = q.data.kind;
  if (q.data.q) {
    const rx = new RegExp(escapeRegex(q.data.q), "i");
    filter.$or = [{ title: rx }, { description: rx }, { body: rx }];
  }
  const rows = await Resource.find(filter).populate("createdBy", "name").sort({ createdAt: -1 }).limit(300);
  const files = await Attachment.aggregate([{ $match: { resource: { $in: rows.map((r) => r._id) } } }, { $group: { _id: "$resource", n: { $sum: 1 } } }]);
  const byId = new Map(files.map((f) => [String(f._id), f.n]));
  const roles = rolesOf(ctx.team);
  res.json({ items: rows.map((r) => resourceView(r, roles, byId.get(String(r._id)) || 0)) });
}

// GET /api/teams/:id/resources/:rid
export async function getResource(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const r = await loadResource(ctx, req, res);
  if (!r) return;
  const files = await listAttachments({ resource: r._id }, req.user.id);
  res.json({ resource: resourceView(r, rolesOf(ctx.team), files.length), files });
}

// POST /api/teams/:id/resources
export async function createResource(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const parsed = resourceSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const d = parsed.data;
  const r = await Resource.create({ team: ctx.team._id, createdBy: req.user.id, title: d.title, kind: d.kind, url: d.url || null, description: d.description || null, body: d.body || null });
  await r.populate("createdBy", "name");
  await logActivity({ team: ctx.team, actor: req.user.id, type: "resource_added", text: `shared the ${d.kind} “${r.title}” in Project Resources` });
  res.status(201).json(resourceView(r, rolesOf(ctx.team)));
}

// PUT /api/teams/:id/resources/:rid - whoever shared it, or a Leader or Manager
export async function updateResource(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const r = await loadResource(ctx, req, res);
  if (!r) return;
  if (String(r.createdBy._id) !== String(req.user.id) && !perm.manageTasks(ctx.me.role)) return forbidden(res, "Only whoever shared a resource or a Leader can edit it");
  const parsed = resourceSchema.safeParse({ title: r.title, kind: r.kind, url: r.url, description: r.description, body: r.body, ...req.body });
  if (!parsed.success) return badRequest(res, parsed.error);
  const d = parsed.data;
  Object.assign(r, { title: d.title, kind: d.kind, url: d.url || null, description: d.description || null, body: d.body || null });
  await r.save();
  res.json(resourceView(r, rolesOf(ctx.team), await Attachment.countDocuments({ resource: r._id })));
}

// DELETE /api/teams/:id/resources/:rid
export async function deleteResource(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const r = await loadResource(ctx, req, res);
  if (!r) return;
  if (String(r.createdBy._id) !== String(req.user.id) && !perm.manageTasks(ctx.me.role)) return forbidden(res, "Only whoever shared a resource or a Leader can remove it");
  await Attachment.deleteMany({ resource: r._id });
  await r.deleteOne();
  res.json({ ok: true });
}

export async function uploadResourceFile(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const r = await loadResource(ctx, req, res);
  if (!r) return;
  const { file, error } = await saveAttachment({ team: ctx.team._id, scope: { resource: r._id }, body: req.body, userId: req.user.id });
  if (error) return fail(res, ...error);
  res.status(201).json(attachmentView(file, req.user.id, await nameOf(req.user.id)));
}

export async function downloadResourceFile(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const r = await loadResource(ctx, req, res);
  if (!r) return;
  const file = await findAttachment({ resource: r._id }, req.params.fileId, { withData: true });
  if (!file) return fail(res, 404, "NOT_FOUND", "File not found");
  sendAttachment(res, file);
}

export async function deleteResourceFile(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const r = await loadResource(ctx, req, res);
  if (!r) return;
  const file = await findAttachment({ resource: r._id }, req.params.fileId);
  if (!file) return fail(res, 404, "NOT_FOUND", "File not found");
  if (String(file.uploadedBy) !== String(req.user.id) && !perm.manageTasks(ctx.me.role)) return forbidden(res, "Only the person who uploaded a file or a Leader can remove it");
  await file.deleteOne();
  res.json({ ok: true });
}

// ---- Announcements (Leader to everyone) ------------------------------------------------------

// GET /api/teams/:id/announcements
export async function listAnnouncements(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const rows = await Announcement.find({ team: ctx.team._id }).populate("author", "name").sort({ createdAt: -1 }).limit(20);
  const roles = rolesOf(ctx.team);
  res.json(rows.map((a) => ({ id: String(a._id), title: a.title, body: a.body, createdAt: a.createdAt, author: person(a.author, roles) })));
}

// POST /api/teams/:id/announcements
export async function createAnnouncement(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  if (!perm.announce(ctx.me.role)) return forbidden(res, "Only a Leader can send project announcements");
  const parsed = z
    .object({ title: z.string().trim().min(1, "Give the announcement a title").max(120), body: z.string().trim().max(2000).nullable().optional() })
    .safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const me = String(req.user.id);
  const a = await Announcement.create({ team: ctx.team._id, author: me, title: parsed.data.title, body: parsed.data.body || null });
  await logActivity({ team: ctx.team, actor: me, type: "announcement", text: `sent an announcement: “${a.title}”` });
  await notify({ users: ctx.team.members.map((m) => m.user), actor: me, team: ctx.team, type: "announcement", title: `Announcement: ${a.title}`, message: a.body || `From ${await nameOf(me)}`, push: true });
  res.status(201).json({ id: String(a._id), title: a.title, body: a.body, createdAt: a.createdAt, author: person({ _id: me, name: await nameOf(me) }, rolesOf(ctx.team)) });
}

// DELETE /api/teams/:id/announcements/:aid
export async function deleteAnnouncement(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  if (!perm.announce(ctx.me.role)) return forbidden(res, "Only a Leader can remove announcements");
  const a = mongoose.isValidObjectId(req.params.aid) ? await Announcement.findOne({ _id: req.params.aid, team: ctx.team._id }) : null;
  if (!a) return fail(res, 404, "NOT_FOUND", "Announcement not found");
  await a.deleteOne();
  res.json({ ok: true });
}
