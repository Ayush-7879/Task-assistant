import { useEffect, useState } from "react";
import api, { errorMessage } from "../../api/axios.js";
import Modal from "../Modal.jsx";
import { toInputValue, fromInputValue } from "../../utils/dates.js";
import { btnGhost, btnPrimary, can, inputCls, PRIORITY, STATUS, STATUS_ORDER } from "./ui.jsx";
import { readFileAsBase64, FILE_HINT, checkFile } from "./files.js";

// "+ Create Task" (and Edit for a Leader). A Leader can give the task to anyone; other people add tasks for themselves.
export default function TaskModal({ team, task, onSaved, onClose }) {
  const leader = can.manageTasks(team.myRole);
  const me = team.members.find((m) => m.isMe);
  const editing = Boolean(task);
  const [form, setForm] = useState({
    title: task?.title || "",
    description: task?.description || "",
    assigneeId: task?.assignee?.id || me?.userId || "",
    priority: task?.priority || "medium",
    dueAt: toInputValue(task?.dueAt),
    status: "pending",
    estimatedMinutes: task?.estimatedMinutes || "",
    goalId: task?.goalId || "",
  });
  const [goals, setGoals] = useState([]);
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (leader) api.get(`/teams/${team.id}/goals`).then((r) => setGoals(r.data)).catch(() => {});
  }, [team.id, leader]);

  const set = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const pickFiles = (e) => {
    const picked = [...e.target.files];
    e.target.value = "";
    const bad = picked.map(checkFile).find(Boolean);
    if (bad) return setError(bad);
    setError("");
    setFiles((f) => [...f, ...picked].slice(0, 10));
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const body = {
        title: form.title,
        description: form.description || null,
        priority: form.priority,
        dueAt: fromInputValue(form.dueAt),
        estimatedMinutes: form.estimatedMinutes ? Number(form.estimatedMinutes) : null,
      };
      if (leader) {
        body.assigneeId = form.assigneeId;
        body.goalId = form.goalId || null;
      }
      let saved;
      if (editing) {
        saved = (await api.put(`/teams/${team.id}/tasks/${task.id}`, body)).data;
      } else {
        if (leader && form.status !== "pending") body.status = form.status;
        saved = (await api.post(`/teams/${team.id}/tasks`, body)).data;
      }
      // Files picked here go up once the task exists.
      const failed = [];
      for (const f of files) {
        try {
          await api.post(`/teams/${team.id}/tasks/${saved.id}/attachments`, { name: f.name, data: await readFileAsBase64(f) }, { timeout: 60000 });
        } catch (err) {
          failed.push(`${f.name}: ${errorMessage(err)}`);
        }
      }
      if (failed.length) {
        setError(`The task was saved, but some files did not upload. ${failed.join("; ")}`);
        setBusy(false);
        onSaved(saved, { keepOpen: true });
        return;
      }
      onSaved(saved);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal title={editing ? "Edit task" : "Create task"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-medium">
          Task title
          <input className={inputCls} name="title" value={form.title} onChange={set} required maxLength={255} autoFocus placeholder="What needs to be done?" />
        </label>

        <label className="block text-sm font-medium">
          Description
          <textarea className={inputCls} name="description" rows={3} value={form.description} onChange={set} maxLength={5000} />
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium">
            Assigned to
            <select className={inputCls} name="assigneeId" value={form.assigneeId} onChange={set} disabled={!leader}>
              {team.members.map((m) => (
                <option key={m.userId} value={m.userId}>{m.name}{m.isMe ? " (you)" : ""}</option>
              ))}
            </select>
            {!leader && <span className="mt-1 block text-xs font-normal text-muted">Only a Leader can assign tasks to others.</span>}
          </label>
          <label className="block text-sm font-medium">
            Priority
            <select className={inputCls} name="priority" value={form.priority} onChange={set}>
              {Object.entries(PRIORITY).map(([id, p]) => (
                <option key={id} value={id}>{p.label}</option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium">
            Due date
            <input className={inputCls} type="datetime-local" name="dueAt" value={form.dueAt} onChange={set} />
          </label>
          <label className="block text-sm font-medium">
            Estimate (minutes)
            <input className={inputCls} type="number" min="1" name="estimatedMinutes" value={form.estimatedMinutes} onChange={set} />
          </label>
          {leader && !editing && (
            <label className="block text-sm font-medium">
              Status
              <select className={inputCls} name="status" value={form.status} onChange={set}>
                {STATUS_ORDER.map((s) => (
                  <option key={s} value={s}>{STATUS[s].label}</option>
                ))}
              </select>
            </label>
          )}
          {leader && (
            <label className="block text-sm font-medium">
              Team goal
              <select className={inputCls} name="goalId" value={form.goalId} onChange={set}>
                <option value="">None</option>
                {goals.map((g) => (
                  <option key={g.id} value={g.id}>{g.title}</option>
                ))}
              </select>
            </label>
          )}
        </div>

        {!editing && (
          <div className="text-sm font-medium">
            Attachments <span className="font-normal text-muted">(optional)</span>
            <label className="mt-1 flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-dashed border-line-strong px-3 py-2 text-sm text-muted hover:bg-canvas">
              Choose files
              <input type="file" multiple onChange={pickFiles} className="sr-only" />
            </label>
            <p className="mt-1 text-xs font-normal text-muted">{FILE_HINT}</p>
            {files.length > 0 && (
              <ul className="mt-2 space-y-1">
                {files.map((f, i) => (
                  <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-2 rounded-lg bg-canvas px-3 py-1.5 text-xs font-normal">
                    <span className="truncate">{f.name}</span>
                    <button type="button" onClick={() => setFiles(files.filter((_, k) => k !== i))} className="shrink-0 text-muted hover:text-high">Remove</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {error && <p role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}
        <div className="flex gap-2 pt-1 sm:justify-end">
          <button type="button" onClick={onClose} className={`${btnGhost} flex-1 sm:flex-none`}>Cancel</button>
          <button type="submit" disabled={busy || !form.title.trim()} className={`${btnPrimary} flex-1 sm:flex-none`}>
            {busy ? "Saving..." : editing ? "Save changes" : "Create task"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
