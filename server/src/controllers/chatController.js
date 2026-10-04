import Task from "../models/Task.js";
import ChatMessage from "../models/ChatMessage.js";

const SHOW = 60; // messages sent back when the chat opens
const KEEP = 200; // messages kept per user

export async function history(req, res) {
  const userId = req.user.id;
  const rows = await ChatMessage.find({ user: userId, company: req.company }).sort({ createdAt: -1 }).limit(SHOW).lean();
  rows.reverse();

  // A delete request only makes sense at the moment it is asked. Later, show what happened to the task.
  const pendingIds = rows.flatMap((m) => m.actions.filter((a) => a.kind === "delete_request").map((a) => a.taskId));
  const stillThere = new Set(
    pendingIds.length
      ? (await Task.find({ _id: { $in: pendingIds }, user: userId }).select("_id")).map((t) => String(t._id))
      : []
  );

  res.json(
    rows.map((m) => ({
      id: String(m._id),
      role: m.role,
      content: m.content,
      createdAt: m.createdAt,
      actions: m.actions.map((a) => ({
        kind: a.kind === "delete_request" ? (stillThere.has(String(a.taskId)) ? "delete_skipped" : "deleted") : a.kind,
        taskId: a.taskId ? String(a.taskId) : null,
        title: a.title,
        dueAt: a.dueAt,
        remindAt: a.remindAt,
      })),
    }))
  );
}

export async function clearHistory(req, res) {
  await ChatMessage.deleteMany({ user: req.user.id, company: req.company });
  res.status(204).end();
}

// Called by the AI controller after a chat turn succeeds.
export async function saveTurn(userId, userText, reply, actions, company = null) {
  // Explicit times keep the two lines in order (they are saved at the same moment).
  const t = Date.now();
  await ChatMessage.create([
    { user: userId, company, role: "user", content: userText.slice(0, 2000), createdAt: new Date(t) },
    { user: userId, company, role: "assistant", content: reply.slice(0, 2000), actions, createdAt: new Date(t + 1) },
  ]);
  const extra = await ChatMessage.find({ user: userId, company }).sort({ createdAt: -1 }).skip(KEEP).select("_id");
  if (extra.length) await ChatMessage.deleteMany({ _id: { $in: extra.map((m) => m._id) } });
}
