// Team chat inside the Discussion section: channels, messages, replies, reactions, pins, files, typing, who is online and unread counts.
import mongoose from "mongoose";
import { z } from "zod";
import TeamMessage, { CHANNELS, CHANNEL_KEYS } from "../models/TeamMessage.js";
import ChatRead from "../models/ChatRead.js";
import Attachment from "../models/Attachment.js";
import Task from "../models/Task.js";
import { loadTeam, fail, forbidden, badRequest } from "./teamController.js";
import { perm, memberList, notify, resolveMentions, timeZoneOf } from "../services/teamService.js";
import { saveAttachment, attachmentView, findAttachment, sendAttachment } from "../services/filesService.js";
import { discussionAssist, AiError } from "../services/aiService.js";

export const EMOJIS = ["👍", "❤️", "😂", "🎉", "👀", "✅"];
const ONLINE_MS = 25000; // somebody who asked for the chat in the last 25 seconds is online
const TYPING_MS = 5000;
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const objectId = z.string().refine((v) => mongoose.isValidObjectId(v), "Invalid id");

// Who is online and who is typing only matters for a few seconds, so it is kept in memory, not in the database.
const seen = new Map(); // "team:user" -> time
const typing = new Map(); // "team:channel" -> Map(user -> time)
const touch = (team, user) => seen.set(`${team._id}:${user}`, Date.now());
const onlineIds = (team) => team.members.map((m) => String(m.user)).filter((u) => Date.now() - (seen.get(`${team._id}:${u}`) || 0) < ONLINE_MS);
function typingIds(team, channel, except) {
  const map = typing.get(`${team._id}:${channel}`);
  if (!map) return [];
  const now = Date.now();
  for (const [u, t] of map) if (now - t > TYPING_MS) map.delete(u);
  return [...map.keys()].filter((u) => u !== String(except));
}

const channelOf = (req, res) => {
  if (!CHANNEL_KEYS.includes(req.params.channel)) {
    fail(res, 404, "NOT_FOUND", "Channel not found");
    return null;
  }
  return req.params.channel;
};
const canPost = (role, channel) => channel !== "announcements" || perm.moderate(role);

async function loadMessage(ctx, req, res) {
  const m = mongoose.isValidObjectId(req.params.mid) ? await TeamMessage.findOne({ _id: req.params.mid, team: ctx.team._id }) : null;
  if (!m) fail(res, 404, "NOT_FOUND", "Message not found");
  return m;
}

// ---- How a message looks to the screen -------------------------------------------------------

async function views(ctx, rows, userId) {
  if (rows.length === 0) return [];
  const members = await memberList(ctx.team);
  const info = new Map(members.map((m) => [m.userId, m]));
  const person = (id) => {
    const m = info.get(String(id));
    return m ? { id: m.userId, name: m.name, role: m.role, title: m.title } : { id: String(id), name: "Former member", role: null, title: null };
  };
  const ids = rows.map((r) => r._id);
  const [files, replies, tasks] = await Promise.all([
    Attachment.find({ message: { $in: ids } }).populate("uploadedBy", "name").sort({ createdAt: 1 }),
    TeamMessage.find({ _id: { $in: rows.map((r) => r.replyTo).filter(Boolean) } }).select("author text deleted"),
    Task.find({ _id: { $in: rows.map((r) => r.task).filter(Boolean) } }).select("title status"),
  ]);
  const filesBy = new Map();
  for (const f of files) filesBy.set(String(f.message), [...(filesBy.get(String(f.message)) || []), attachmentView(f, userId)]);
  const replyBy = new Map(replies.map((r) => [String(r._id), r]));
  const taskBy = new Map(tasks.map((t) => [String(t._id), t]));

  return rows.map((m) => {
    const reply = m.replyTo ? replyBy.get(String(m.replyTo)) : null;
    const task = m.task ? taskBy.get(String(m.task)) : null;
    return {
      id: String(m._id),
      channel: m.channel,
      author: person(m.author),
      text: m.deleted ? "" : m.text,
      deleted: m.deleted,
      createdAt: m.createdAt,
      updatedAt: m.updatedAt,
      edited: Boolean(m.editedAt) && !m.deleted,
      replyTo: m.replyTo ? { id: String(m.replyTo), gone: !reply || reply.deleted, author: reply ? person(reply.author).name : null, text: reply && !reply.deleted ? reply.text.slice(0, 140) : "" } : null,
      mentions: m.mentions.map(String),
      reactions: m.reactions
        .filter((r) => r.users.length)
        .map((r) => ({ emoji: r.emoji, count: r.users.length, mine: r.users.some((u) => String(u) === String(userId)), by: r.users.slice(0, 8).map((u) => person(u).name) })),
      pinned: m.pinned,
      pinnedBy: m.pinned && m.pinnedBy ? person(m.pinnedBy).name : null,
      task: task ? { id: String(task._id), title: task.title, status: task.status } : null,
      files: m.deleted ? [] : filesBy.get(String(m._id)) || [],
    };
  });
}

const snippet = (t) => (t.length > 90 ? `${t.slice(0, 90)}...` : t);

// ---- Channels and presence -------------------------------------------------------------------

// GET /api/teams/:id/chat/channels - the channel list with unread counts and who is online
export async function listChannels(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const me = String(req.user.id);
  touch(ctx.team, me);
  const [reads, last] = await Promise.all([
    ChatRead.find({ team: ctx.team._id, user: me }),
    TeamMessage.aggregate([{ $match: { team: ctx.team._id, deleted: false } }, { $group: { _id: "$channel", at: { $max: "$createdAt" } } }]),
  ]);
  const readAt = new Map(reads.map((r) => [r.channel, r.readAt]));
  const lastAt = new Map(last.map((l) => [l._id, l.at]));
  const unread = await Promise.all(
    CHANNELS.map((c) =>
      TeamMessage.countDocuments({ team: ctx.team._id, channel: c.key, deleted: false, author: { $ne: me }, createdAt: { $gt: readAt.get(c.key) || ctx.me.joinedAt || new Date(0) } })
    )
  );
  res.json({
    channels: CHANNELS.map((c, i) => ({ ...c, unread: unread[i], lastMessageAt: lastAt.get(c.key) || null, canPost: canPost(ctx.me.role, c.key) })),
    online: onlineIds(ctx.team),
    memberCount: ctx.team.members.length,
  });
}

// ---- Messages --------------------------------------------------------------------------------

const listSchema = z.object({
  since: z.coerce.date().optional(),
  before: z.coerce.date().optional(),
  q: z.string().trim().max(100).optional(),
  read: z.enum(["0", "1"]).optional(),
});

// GET /api/teams/:id/chat/:channel/messages
//   (nothing)  the latest 100       since=<time>  everything new or changed since       before=<time>  an older page       q=<text>  search
export async function listMessages(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const channel = channelOf(req, res);
  if (!channel) return;
  const parsed = listSchema.safeParse(req.query);
  if (!parsed.success) return badRequest(res, parsed.error);
  const { since, before, q, read } = parsed.data;
  const me = String(req.user.id);
  touch(ctx.team, me);

  const base = { team: ctx.team._id, channel };
  let rows;
  let hasMore = false;
  if (q) {
    rows = await TeamMessage.find({ ...base, deleted: false, text: new RegExp(escapeRegex(q), "i") }).sort({ createdAt: -1 }).limit(50);
    rows.reverse();
  } else if (since) {
    rows = await TeamMessage.find({ ...base, updatedAt: { $gt: since } }).sort({ createdAt: 1 }).limit(200);
  } else {
    const limit = before ? 50 : 100;
    rows = await TeamMessage.find({ ...base, ...(before && { createdAt: { $lt: before } }) }).sort({ createdAt: -1 }).limit(limit + 1);
    hasMore = rows.length > limit;
    rows = rows.slice(0, limit).reverse();
  }

  if (read === "1") await ChatRead.updateOne({ team: ctx.team._id, user: me, channel }, { $set: { readAt: new Date() } }, { upsert: true });

  const pins = q || before ? undefined : await TeamMessage.find({ ...base, pinned: true, deleted: false }).sort({ pinnedAt: -1 }).limit(10);
  const names = new Map((await memberList(ctx.team)).map((m) => [m.userId, m.name]));
  res.json({
    messages: await views(ctx, rows, me),
    pins: pins ? await views(ctx, pins, me) : undefined,
    typing: typingIds(ctx.team, channel, me).map((u) => names.get(u) || "Someone"),
    online: onlineIds(ctx.team),
    hasMore,
    serverTime: new Date().toISOString(),
  });
}

const sendSchema = z.object({
  text: z.string().trim().max(2000, "A message can be up to 2000 characters").default(""),
  replyTo: objectId.nullable().optional(),
  file: z.object({ name: z.string(), data: z.string() }).nullable().optional(),
});

// POST /api/teams/:id/chat/:channel/messages
export async function sendMessage(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const channel = channelOf(req, res);
  if (!channel) return;
  if (!canPost(ctx.me.role, channel)) return forbidden(res, "Only a Leader or Manager can post in Announcements");
  const parsed = sendSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const { text, replyTo, file } = parsed.data;
  if (!text && !file) return fail(res, 400, "VALIDATION_ERROR", "Write a message or attach a file");
  const me = String(req.user.id);
  touch(ctx.team, me);

  let parent = null;
  if (replyTo) {
    parent = await TeamMessage.findOne({ _id: replyTo, team: ctx.team._id, channel });
    if (!parent) return fail(res, 400, "VALIDATION_ERROR", "The message you are replying to is not in this channel");
  }
  const members = await memberList(ctx.team);
  const mentions = resolveMentions(text, members);
  const msg = await TeamMessage.create({ team: ctx.team._id, channel, author: me, text, replyTo: parent?._id || null, mentions });

  if (file) {
    const { error } = await saveAttachment({ team: ctx.team._id, scope: { message: msg._id }, body: file, userId: me });
    if (error) {
      await msg.deleteOne();
      return fail(res, ...error);
    }
  }
  const author = members.find((m) => m.userId === me)?.name || "Someone";
  const where = `#${channel}`;
  await notify({ users: mentions, actor: me, team: ctx.team, type: "mention", title: `${author} mentioned you in ${where}`, message: snippet(text), push: true });
  if (parent) await notify({ users: [parent.author].filter((u) => !mentions.includes(String(u))), actor: me, team: ctx.team, type: "discussion", title: `${author} replied to you in ${where}`, message: snippet(text) });
  typing.get(`${ctx.team._id}:${channel}`)?.delete(me);
  await ChatRead.updateOne({ team: ctx.team._id, user: me, channel }, { $set: { readAt: new Date() } }, { upsert: true });

  res.status(201).json((await views(ctx, [msg], me))[0]);
}

// PUT /api/teams/:id/chat/messages/:mid { text } - the author edits
export async function editMessage(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const m = await loadMessage(ctx, req, res);
  if (!m) return;
  const parsed = z.object({ text: z.string().trim().min(1, "A message cannot be empty").max(2000) }).safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const me = String(req.user.id);
  if (String(m.author) !== me) return forbidden(res, "You can only edit your own messages");
  if (m.deleted) return fail(res, 400, "VALIDATION_ERROR", "This message was deleted");
  const members = await memberList(ctx.team);
  const mentions = resolveMentions(parsed.data.text, members);
  const fresh = mentions.filter((u) => !m.mentions.map(String).includes(u));
  m.text = parsed.data.text;
  m.mentions = mentions;
  m.editedAt = new Date();
  await m.save();
  const author = members.find((x) => x.userId === me)?.name || "Someone";
  await notify({ users: fresh, actor: me, team: ctx.team, type: "mention", title: `${author} mentioned you in #${m.channel}`, message: snippet(m.text), push: true });
  res.json((await views(ctx, [m], me))[0]);
}

// DELETE /api/teams/:id/chat/messages/:mid - the author, or a Leader or Manager
export async function deleteMessage(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const m = await loadMessage(ctx, req, res);
  if (!m) return;
  const me = String(req.user.id);
  if (String(m.author) !== me && !perm.moderate(ctx.me.role)) return forbidden(res, "You can only delete your own messages");
  m.deleted = true;
  m.text = "";
  m.mentions = [];
  m.reactions = [];
  m.pinned = false;
  m.pinnedBy = null;
  m.pinnedAt = null;
  await m.save();
  await Attachment.deleteMany({ message: m._id });
  res.json((await views(ctx, [m], me))[0]);
}

// POST /api/teams/:id/chat/messages/:mid/react { emoji } - adds your reaction, or takes it back if you already reacted
export async function reactMessage(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const m = await loadMessage(ctx, req, res);
  if (!m) return;
  const parsed = z.object({ emoji: z.enum(EMOJIS) }).safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "VALIDATION_ERROR", "Choose one of the offered emoji");
  if (m.deleted) return fail(res, 400, "VALIDATION_ERROR", "This message was deleted");
  const me = String(req.user.id);
  let r = m.reactions.find((x) => x.emoji === parsed.data.emoji);
  if (!r) {
    m.reactions.push({ emoji: parsed.data.emoji, users: [] });
    r = m.reactions[m.reactions.length - 1];
  }
  const has = r.users.some((u) => String(u) === me);
  r.users = has ? r.users.filter((u) => String(u) !== me) : [...r.users, me];
  m.reactions = m.reactions.filter((x) => x.users.length);
  m.markModified("reactions");
  await m.save();
  res.json((await views(ctx, [m], me))[0]);
}

// POST /api/teams/:id/chat/messages/:mid/pin { pinned }
export async function pinMessage(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const m = await loadMessage(ctx, req, res);
  if (!m) return;
  const parsed = z.object({ pinned: z.boolean() }).safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const me = String(req.user.id);
  if (!perm.moderate(ctx.me.role) && String(m.author) !== me) return forbidden(res, "Only a Leader, a Manager or the author can pin a message");
  if (m.deleted) return fail(res, 400, "VALIDATION_ERROR", "This message was deleted");
  m.pinned = parsed.data.pinned;
  m.pinnedBy = parsed.data.pinned ? me : null;
  m.pinnedAt = parsed.data.pinned ? new Date() : null;
  await m.save();
  res.json((await views(ctx, [m], me))[0]);
}

// POST /api/teams/:id/chat/:channel/typing
export async function setTyping(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const channel = channelOf(req, res);
  if (!channel) return;
  const key = `${ctx.team._id}:${channel}`;
  if (!typing.has(key)) typing.set(key, new Map());
  typing.get(key).set(String(req.user.id), Date.now());
  touch(ctx.team, req.user.id);
  res.status(204).end();
}

// GET /api/teams/:id/chat/messages/:mid/attachments/:fileId
export async function downloadFile(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const m = await loadMessage(ctx, req, res);
  if (!m) return;
  const file = await findAttachment({ message: m._id }, req.params.fileId, { withData: true });
  if (!file) return fail(res, 404, "NOT_FOUND", "File not found");
  return sendAttachment(res, file);
}

// POST /api/teams/:id/chat/messages/:mid/task { taskId } - remembers which task was made from this message
export async function linkTask(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const m = await loadMessage(ctx, req, res);
  if (!m) return;
  const parsed = z.object({ taskId: objectId }).safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  const me = String(req.user.id);
  const task = await Task.findOne({ _id: parsed.data.taskId, team: ctx.team._id, createdBy: me, source: "discussion" });
  if (!task) return fail(res, 400, "VALIDATION_ERROR", "That task was not made from the Discussion by you");
  m.task = task._id;
  await m.save();
  res.json((await views(ctx, [m], me))[0]);
}

// POST /api/teams/:id/chat/:channel/ai { action } - summary, action items or open questions from the latest messages
export async function assist(req, res) {
  const ctx = await loadTeam(req, res);
  if (!ctx) return;
  const channel = channelOf(req, res);
  if (!channel) return;
  const parsed = z.object({ action: z.enum(["summarize", "actions", "questions"]) }).safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "VALIDATION_ERROR", "Choose what the assistant should do");
  const rows = await TeamMessage.find({ team: ctx.team._id, channel, deleted: false, text: { $ne: "" } }).sort({ createdAt: -1 }).limit(80);
  if (rows.length < 2) return fail(res, 400, "NOT_ENOUGH", "There are not enough messages in this channel yet");
  rows.reverse();
  const members = await memberList(ctx.team);
  const names = new Map(members.map((m) => [m.userId, m.name]));
  try {
    const out = await discussionAssist({
      kind: parsed.data.action,
      channel,
      messages: rows.map((r) => ({ author: names.get(String(r.author)) || "Someone", text: r.text })),
      members: members.map((m) => m.name),
      timeZone: await timeZoneOf(req.user.id),
    });
    // Only real members can be named as the person responsible; anything else is left for the Leader to decide.
    const byName = new Map(members.map((m) => [m.name.toLowerCase(), m]));
    res.json({
      action: parsed.data.action,
      messagesRead: rows.length,
      summary: out.summary,
      questions: out.questions,
      actionItems: out.actionItems.map((a) => {
        const m = a.assignee ? byName.get(a.assignee.toLowerCase()) : null;
        return { task: a.task, priority: a.priority || "medium", assigneeId: m?.userId || null, assignee: m?.name || null };
      }),
    });
  } catch (err) {
    if (err instanceof AiError) return fail(res, err.status, err.code, err.message);
    throw err;
  }
}
