import { useRef, useState } from "react";
import Modal from "./Modal.jsx";
import { toInputValue, fromInputValue } from "../utils/dates.js";
import { useSpeech } from "../hooks/useSpeech.js";

const field =
  "mt-1 min-h-11 w-full rounded-lg border border-line bg-surface px-3 py-2 text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20";

export default function TaskForm({ task, categories, notice, onSave, onClose }) {
  const [form, setForm] = useState({
    title: task?.title || "",
    description: task?.description || "",
    priority: task?.priority || "medium",
    category: task?.category?.id || "",
    dueAt: toInputValue(task?.dueAt),
    estimatedMinutes: task?.estimatedMinutes || "",
    remindBefore: String(task?.remindBefore ?? 30),
    repeat: task?.repeat || "none",
    repeatUntil: task?.repeatUntil ? String(task.repeatUntil).slice(0, 10) : "",
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const set = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  // Speak the title or the description (new tasks only). When you stop speaking the description,
  // the task saves by itself, using the same "Save automatically" switch as the home page.
  const isNew = !task?.id && !task?.draft;
  const speech = useSpeech();
  const [lang, setLang] = useState("en-IN");
  const [speakingField, setSpeakingField] = useState("");
  const [lastField, setLastField] = useState("title"); // the single Speak button types into the box you clicked last
  const formRef = useRef(null);
  const base = useRef("");
  const [auto, setAuto] = useState(() => {
    try { return localStorage.getItem("ta_auto_save") !== "off"; } catch { return true; }
  });
  const toggleAuto = (e) => {
    setAuto(e.target.checked);
    try { localStorage.setItem("ta_auto_save", e.target.checked ? "on" : "off"); } catch { /* setting just will not persist */ }
  };
  const speak = (name) => {
    if (speech.listening) return speech.stop();
    base.current = form[name] ? `${form[name].trimEnd()} ` : "";
    setSpeakingField(name);
    speech.start(
      lang,
      (text) => setForm((f) => ({ ...f, [name]: base.current + text })),
      () => {
        setSpeakingField("");
        const titleBox = formRef.current?.elements?.namedItem("title");
        if (name === "description" && auto && titleBox?.value.trim()) setTimeout(() => formRef.current?.requestSubmit(), 250);
      },
    );
  };
  const micBtn =
    isNew && speech.supported ? (
      <button
        type="button"
        onClick={() => speak(lastField)}
        aria-pressed={speech.listening}
        className={`min-h-9 rounded-lg border px-3 text-xs font-medium ${
          speech.listening ? "border-high bg-high-soft text-high" : "border-line bg-surface text-ink hover:bg-canvas"
        }`}
      >
        {speech.listening ? "Stop" : lastField === "description" ? "Speak description" : "Speak"}
      </button>
    ) : null;

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await onSave({
        title: form.title,
        description: form.description || null,
        priority: form.priority,
        category: form.category || null,
        dueAt: fromInputValue(form.dueAt),
        estimatedMinutes: form.estimatedMinutes ? Number(form.estimatedMinutes) : null,
        remindBefore: Number(form.remindBefore),
        // A repeating task repeats from its due time, so it needs one. Changing it later changes only this day's task.
        repeat: form.dueAt ? form.repeat : "none",
        repeatUntil: form.dueAt && form.repeat !== "none" && form.repeatUntil ? new Date(`${form.repeatUntil}T23:59:59`).toISOString() : null,
      });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal title={task?.draft ? "Review AI draft" : task?.id ? "Edit task" : "New task"} onClose={onClose}>
      <form ref={formRef} onSubmit={submit} className="space-y-4">
        {notice && <p className="rounded-lg bg-brand-soft px-3 py-2 text-sm text-brand-dark">{notice}</p>}
        {error && <p role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}

        {isNew && speech.supported && (
          <div className="flex items-center justify-end gap-2 text-xs text-muted">
            Voice language
            <select value={lang} onChange={(e) => setLang(e.target.value)} aria-label="Voice language" className="min-h-9 rounded-lg border border-line bg-surface px-2 text-sm text-ink">
              <option value="en-IN">English (India)</option>
              <option value="hi-IN">Hindi</option>
              <option value="en-US">English (US)</option>
            </select>
          </div>
        )}

        <div className="text-sm font-medium">
          <span className="flex items-center justify-between gap-2">
            <label htmlFor="task-title">Title</label>
            {micBtn}
          </span>
          <input id="task-title" className={field} name="title" value={form.title} onChange={set} onFocus={() => setLastField("title")} required maxLength={255} autoFocus />
        </div>

        <div className="text-sm font-medium">
          <span className="flex items-center justify-between gap-2">
            <label htmlFor="task-description">Description</label>
          </span>
          <textarea id="task-description" className={field} name="description" rows={3} value={form.description} onChange={set} onFocus={() => setLastField("description")} maxLength={5000} />
          {isNew && speech.listening && <span className="mt-1 block text-xs font-normal text-brand">Listening... speak now.</span>}
          {isNew && speech.supported && !speech.listening && lastField === "description" && <span className="mt-1 block text-xs font-normal text-muted">The Speak button above will type here.</span>}
          {isNew && speech.error && <span role="alert" className="mt-1 block text-xs font-normal text-high">{speech.error}</span>}
          {isNew && speech.supported && (
            <span className="mt-2 flex min-h-8 items-center gap-2 text-xs font-normal text-muted">
              <input type="checkbox" checked={auto} onChange={toggleAuto} className="h-4 w-4 accent-brand" />
              Save the task automatically when I stop speaking the description
            </span>
          )}
        </div>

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

        {!task?.seriesId && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-sm font-medium">
              Repeat
              <select className={field} name="repeat" value={form.repeat} onChange={set} disabled={!form.dueAt}>
                <option value="none">Does not repeat</option>
                <option value="daily">Every day</option>
                <option value="weekdays">Every weekday (Mon-Fri)</option>
                <option value="weekly">Every week</option>
                <option value="monthly">Every month</option>
              </select>
            </label>
            {form.repeat !== "none" && form.dueAt && (
              <label className="block text-sm font-medium">
                Repeat until (optional)
                <input className={field} type="date" name="repeatUntil" value={form.repeatUntil} onChange={set} min={form.dueAt.slice(0, 10)} />
              </label>
            )}
            {!form.dueAt && <span className="text-xs font-normal text-muted sm:col-span-2">Set a due date and time first, then choose how it repeats.</span>}
          </div>
        )}
        {task?.seriesId && <p className="text-xs text-muted">This task repeats ({task.repeat}). Changes here apply to this day only.</p>}

        <div className="flex gap-2 pt-2 sm:justify-end">
          <button type="button" onClick={onClose} className="min-h-11 flex-1 rounded-lg border border-line px-4 py-2 text-sm hover:bg-canvas sm:flex-none">
            Cancel
          </button>
          <button type="submit" disabled={busy} className="min-h-11 flex-1 rounded-lg bg-brand px-4 py-2 text-sm font-medium text-on-brand hover:bg-brand-dark disabled:opacity-60 sm:flex-none">
            {busy ? "Saving..." : "Save task"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
