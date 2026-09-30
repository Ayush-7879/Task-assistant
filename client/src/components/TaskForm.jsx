import { useState } from "react";
import Modal from "./Modal.jsx";
import { toInputValue, fromInputValue } from "../utils/dates.js";
import { PlaceIcon, TONE } from "./PlaceMark.jsx";
import { PLACES } from "../utils/place.js";

const field =
  "mt-1 min-h-11 w-full rounded-lg border border-line bg-surface px-3 py-2 text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20";

export default function TaskForm({ task, categories, notice, onSave, onClose }) {
  const [form, setForm] = useState({
    title: task?.title || "",
    description: task?.description || "",
    priority: task?.priority || "medium",
    place: task?.place || "home",
    category: task?.category?.id || "",
    dueAt: toInputValue(task?.dueAt),
    estimatedMinutes: task?.estimatedMinutes || "",
    remindBefore: String(task?.remindBefore ?? 30),
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const set = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await onSave({
        title: form.title,
        description: form.description || null,
        priority: form.priority,
        place: form.place || "home",
        category: form.category || null,
        dueAt: fromInputValue(form.dueAt),
        estimatedMinutes: form.estimatedMinutes ? Number(form.estimatedMinutes) : null,
        remindBefore: Number(form.remindBefore),
      });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal title={task?.draft ? "Review AI draft" : task?.id ? "Edit task" : "New task"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {notice && <p className="rounded-lg bg-brand-soft px-3 py-2 text-sm text-brand-dark">{notice}</p>}
        {error && <p role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}

        <label className="block text-sm font-medium">
          Title
          <input className={field} name="title" value={form.title} onChange={set} required maxLength={255} autoFocus />
        </label>

        <label className="block text-sm font-medium">
          Description
          <textarea className={field} name="description" rows={3} value={form.description} onChange={set} maxLength={5000} />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm font-medium">
            Priority
            <select className={field} name="priority" value={form.priority} onChange={set}>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </label>
          <label className="block text-sm font-medium">
            Category
            <select className={field} name="category" value={form.category} onChange={set}>
              <option value="">None</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
        </div>

        <div>
          <p className="text-sm font-medium">Where</p>
          <div className="mt-1 grid grid-cols-2 gap-2" role="group" aria-label="Where is this task done">
            {Object.entries(PLACES).map(([id, info]) => {
              const on = form.place === id;
              const tone = TONE[info.kind];
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setForm({ ...form, place: id })}
                  className={`flex min-h-11 items-center justify-center gap-2 rounded-lg border px-3 text-sm font-medium ${
                    on ? `${tone.border} ${tone.soft} ${tone.fg} ring-1 ring-current/30` : "border-line bg-surface text-muted hover:bg-canvas"
                  }`}
                >
                  <PlaceIcon kind={info.kind} className="h-4 w-4" />
                  {info.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium">
            Due
            <input className={field} type="datetime-local" name="dueAt" value={form.dueAt} onChange={set} />
          </label>
          <label className="block text-sm font-medium">
            Estimate (minutes)
            <input className={field} type="number" min="1" name="estimatedMinutes" value={form.estimatedMinutes} onChange={set} />
          </label>
        </div>

        <label className="block text-sm font-medium">
          Remind me
          <select className={field} name="remindBefore" value={form.remindBefore} onChange={set} disabled={!form.dueAt}>
            <option value="0">At the due time</option>
            <option value="5">5 minutes before</option>
            <option value="15">15 minutes before</option>
            <option value="30">30 minutes before</option>
            <option value="60">1 hour before</option>
            <option value="120">2 hours before</option>
            <option value="1440">1 day before</option>
          </select>
          {!form.dueAt && <span className="mt-1 block text-xs font-normal text-muted">Set a due date to get reminders.</span>}
        </label>

        <div className="flex gap-2 pt-2 sm:justify-end">
          <button type="button" onClick={onClose} className="min-h-11 flex-1 rounded-lg border border-line px-4 py-2 text-sm hover:bg-canvas sm:flex-none">
            Cancel
          </button>
          <button type="submit" disabled={busy} className="min-h-11 flex-1 rounded-lg bg-ink px-4 py-2 text-sm font-medium text-on-ink hover:bg-brand disabled:opacity-60 sm:flex-none">
            {busy ? "Saving..." : "Save task"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
