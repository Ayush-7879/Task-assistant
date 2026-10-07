import { useState } from "react";
import api, { errorMessage } from "../../api/axios.js";
import Modal from "../Modal.jsx";
import { fromInputValue, toInputValue } from "../../utils/dates.js";
import { btnGhost, btnPrimary, inputCls } from "./ui.jsx";

// Create or edit a goal, with its owner and contributors.
export function GoalForm({ team, goal, onSaved, onClose }) {
  const [form, setForm] = useState({
    title: goal?.title || "",
    description: goal?.description || "",
    dueAt: toInputValue(goal?.dueAt),
    ownerId: goal?.owner?.id || "",
  });
  const [contributors, setContributors] = useState(() => new Set((goal?.contributors || []).map((c) => c.id)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (e) => setForm({ ...form, [e.target.name]: e.target.value });
  const toggle = (id) =>
    setContributors((s) => {
      const n = new Set(s);
      if (!n.delete(id)) n.add(id);
      return n;
    });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const body = {
        title: form.title,
        description: form.description || null,
        dueAt: fromInputValue(form.dueAt),
        ownerId: form.ownerId || null,
        contributorIds: [...contributors].filter((id) => id !== form.ownerId),
      };
      const { data } = goal ? await api.put(`/teams/${team.id}/goals/${goal.id}`, body) : await api.post(`/teams/${team.id}/goals`, body);
      onSaved(data.goal);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal title={goal ? "Edit goal" : "New project goal"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-medium">Goal<input className={inputCls} name="title" value={form.title} onChange={set} required maxLength={120} autoFocus placeholder="e.g. Complete Module 1" /></label>
        <label className="block text-sm font-medium">Description<textarea className={inputCls} name="description" rows={2} value={form.description} onChange={set} maxLength={500} /></label>
        <label className="block text-sm font-medium">Deadline (optional)<input className={inputCls} type="datetime-local" name="dueAt" value={form.dueAt} onChange={set} /></label>
        <label className="block text-sm font-medium">
          Goal owner
          <select className={inputCls} name="ownerId" value={form.ownerId} onChange={set}>
            <option value="">No owner yet</option>
            {team.members.map((m) => (
              <option key={m.userId} value={m.userId}>{m.name}{m.isMe ? " (you)" : ""}</option>
            ))}
          </select>
        </label>
        <fieldset>
          <legend className="text-sm font-medium">Contributors</legend>
          <div className="mt-1 max-h-40 space-y-1 overflow-y-auto rounded-lg border border-line p-2">
            {team.members.filter((m) => m.userId !== form.ownerId).map((m) => (
              <label key={m.userId} className="flex min-h-9 cursor-pointer items-center gap-2 rounded px-1 text-sm hover:bg-canvas">
                <input type="checkbox" checked={contributors.has(m.userId)} onChange={() => toggle(m.userId)} className="h-4 w-4 accent-brand" />
                {m.name}{m.isMe ? " (you)" : ""}
              </label>
            ))}
          </div>
        </fieldset>
        <p className="text-xs text-muted">Progress comes from the tasks linked to the goal (set "Project goal" on a task) and from its milestones.</p>
        {error && <p role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}
        <div className="flex gap-2 sm:justify-end">
          <button type="button" onClick={onClose} className={`${btnGhost} flex-1 sm:flex-none`}>Cancel</button>
          <button type="submit" disabled={busy || !form.title.trim()} className={`${btnPrimary} flex-1 sm:flex-none`}>{busy ? "Saving..." : "Save"}</button>
        </div>
      </form>
    </Modal>
  );
}
