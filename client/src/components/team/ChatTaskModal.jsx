import { useState } from "react";
import api, { errorMessage } from "../../api/axios.js";
import Modal from "../Modal.jsx";
import { PRIORITY, btnGhost, btnPrimary, can, inputCls } from "./ui.jsx";

// Makes a team task out of a chat message. The task is a normal team task (same rules as the + Task button) marked as coming from the Discussion.
export default function ChatTaskModal({ team, message, channel, me, onClose, onCreated }) {
  const leader = can.manageTasks(me.role);
  const firstMention = message.mentions.find((id) => team.members.some((m) => m.userId === id));
  const [form, setForm] = useState({
    // "@AishaKhan please..." reads better as "Aisha Khan please..."
    title: message.text
      .replace(/@([\p{L}\p{N}_.-]+)/gu, (all, tag) => team.members.find((m) => m.name.replace(/\s+/g, "").toLowerCase() === tag.toLowerCase())?.name || tag)
      .replace(/\s+/g, " ")
      .slice(0, 120)
      .trim() || "Follow up",
    assigneeId: leader && firstMention ? firstMention : me.userId,
    priority: "medium",
    dueAt: "",
    description: `${message.text}\n\nSource: Discussion (#${channel}, ${message.author.name})`.slice(0, 5000),
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { data: task } = await api.post(`/teams/${team.id}/tasks`, {
        title: form.title,
        description: form.description || null,
        assigneeId: form.assigneeId,
        priority: form.priority,
        dueAt: form.dueAt ? new Date(form.dueAt).toISOString() : null,
        source: "discussion",
      });
      const { data: updated } = await api.post(`/teams/${team.id}/chat/messages/${message.id}/task`, { taskId: task.id });
      onCreated(updated);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal title="Create task from message" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <blockquote className="rounded-lg border-l-2 border-gold bg-canvas px-3 py-2 text-sm text-muted">
          <b className="font-semibold text-ink">{message.author.name}</b>: {message.text.length > 160 ? `${message.text.slice(0, 160)}...` : message.text}
        </blockquote>
        <label className="block text-sm font-medium">
          Task title
          <input className={inputCls} name="title" value={form.title} onChange={set} required maxLength={255} autoFocus />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium">
            Assigned to
            <select className={inputCls} name="assigneeId" value={form.assigneeId} onChange={set} disabled={!leader}>
              {team.members.filter((m) => leader || m.isMe).map((m) => <option key={m.userId} value={m.userId}>{m.name}{m.isMe ? " (you)" : ""}</option>)}
            </select>
            {!leader && <span className="mt-1 block text-xs font-normal text-muted">Only a Leader can give a task to someone else.</span>}
          </label>
          <label className="block text-sm font-medium">
            Priority
            <select className={inputCls} name="priority" value={form.priority} onChange={set}>
              {Object.entries(PRIORITY).map(([id, p]) => <option key={id} value={id}>{p.label}</option>)}
            </select>
          </label>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium">
            Due date <span className="font-normal text-muted">(optional)</span>
            <input className={inputCls} type="datetime-local" name="dueAt" value={form.dueAt} onChange={set} />
          </label>
          <div className="text-sm font-medium">
            Source
            <p className="mt-1 flex min-h-11 items-center rounded-lg border border-line bg-canvas px-3 text-sm font-normal text-muted">Discussion - #{channel}</p>
          </div>
        </div>
        <label className="block text-sm font-medium">
          Description
          <textarea className={inputCls} name="description" rows={4} value={form.description} onChange={set} maxLength={5000} />
        </label>
        {error && <p role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}
        <div className="flex gap-2 sm:justify-end">
          <button type="button" onClick={onClose} className={`${btnGhost} flex-1 sm:flex-none`}>Cancel</button>
          <button type="submit" disabled={busy || !form.title.trim()} className={`${btnPrimary} flex-1 sm:flex-none`}>{busy ? "Creating..." : "Create task"}</button>
        </div>
      </form>
    </Modal>
  );
}
