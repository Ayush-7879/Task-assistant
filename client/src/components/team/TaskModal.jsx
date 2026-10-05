import { useEffect, useRef, useState } from "react";
import api, { errorMessage } from "../../api/axios.js";
import Modal from "../Modal.jsx";
import { toInputValue, fromInputValue } from "../../utils/dates.js";
import { btnGhost, btnPrimary, can, inputCls, PRIORITY, STATUS, STATUS_ORDER } from "./ui.jsx";
import { useSpeech } from "../../hooks/useSpeech.js";
import { MentionTextarea } from "./Comments.jsx";
import { readFileAsBase64, FILE_HINT, checkFile } from "./files.js";

// Words in a title that suggest a date, a time or a priority (so the AI is only asked when it can help).
const HINT = /\b(today|tomorrow|tonight|tmrw|kal|aaj|parso|next|this|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun|noon|morning|evening|night|baje|priority|urgent|high|low|medium|important|asap|jaldi|january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\b|\d{1,2}[:/.-]\d{1,2}|\bat\s*\d|\d\s*(am|pm)\b|\bin\s+\d+\s*(min|hour|day|week)/i;

// Turns spoken tags into @mentions: "mention Ankit", "tag Ankit Sharma", "at the rate Ankit" or "@ Ankit" -> "@Ankit".
// Only names of people in this team are changed, so a normal "at the office" stays as spoken.
function voiceMentions(text, members) {
  const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const firstOf = (m) => m.name.split(/\s+/)[0];
  const tag = (m) => {
    const same = members.filter((x) => norm(firstOf(x)) === norm(firstOf(m))).length;
    return `@${same > 1 ? m.name.replace(/\s+/g, "") : firstOf(m)}`;
  };
  const word = "[\\p{L}][\\p{L}\\p{N}_.-]*";
  const re = new RegExp(`(?:@\\s*|\\b(?:at the rate(?: of)?|at|mention|tag)\\s+)(${word})(?:\\s+(${word}))?`, "giu");
  return text.replace(re, (all, a, b) => {
    if (b) {
      const full = members.find((m) => norm(m.name) === norm(a + b));
      if (full) return tag(full);
    }
    // A first name shared by two people is not guessed: say the full name ("mention Rahul Verma").
    const matches = members.filter((m) => norm(firstOf(m)) === norm(a));
    return matches.length === 1 ? tag(matches[0]) + (b ? ` ${b}` : "") : all;
  });
}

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
  // When creating, a Leader can pick several people: each one gets their own copy of the task.
  const [picked, setPicked] = useState(() => (me ? [me.userId] : []));
  const multi = leader && !editing;
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  // Say or type a sentence ("Review the design tomorrow 5pm, high priority"): the AI fills in the form below.
  const speech = useSpeech();
  const [lang, setLang] = useState("en-IN");
  const [filling, setFilling] = useState(false);
  const [voiceNote, setVoiceNote] = useState("");

  // Speak the description too. When you stop speaking, the task saves by itself (same switch as the home page:
  // "Save automatically"). It only saves if the title is filled in; otherwise the words just stay in the box.
  // One microphone for both boxes: "title" fills the whole form with AI, "description" only fills the description.
  // The single Speak button (next to the title) types into the box you clicked last.
  const [speakingField, setSpeakingField] = useState("");
  const [lastField, setLastField] = useState("title");
  const formRef = useRef(null);
  const descBase = useRef("");
  const [auto, setAuto] = useState(() => {
    try { return localStorage.getItem("ta_auto_save") !== "off"; } catch { return true; }
  });
  const toggleAuto = (e) => {
    setAuto(e.target.checked);
    try { localStorage.setItem("ta_auto_save", e.target.checked ? "on" : "off"); } catch { /* setting just will not persist */ }
  };
  const toggleDescMic = () => {
    if (speech.listening) return speech.stop();
    descBase.current = form.description ? `${form.description.trimEnd()} ` : "";
    setSpeakingField("description");
    speech.start(
      lang,
      // Say "mention Ankit" or "at the rate Ankit": it is written as @Ankit.
      (text) => setForm((f) => ({ ...f, description: descBase.current + voiceMentions(text, team.members) })),
      () => {
        setSpeakingField("");
        const titleBox = formRef.current?.elements?.namedItem("title");
        if (auto && titleBox?.value.trim()) setTimeout(() => formRef.current?.requestSubmit(), 250);
      },
    );
  };

  const fillFrom = async (sentence) => {
    if (!sentence.trim() || filling) return;
    setFilling(true);
    setError("");
    setVoiceNote("");
    try {
      const { data } = await api.post("/ai/parse-task", { text: sentence });
      const d = data.draft || {};
      setForm((f) => ({
        ...f,
        title: d.title || f.title,
        description: d.description || f.description,
        priority: d.priority || f.priority,
        dueAt: d.dueAt ? toInputValue(d.dueAt) : f.dueAt,
        estimatedMinutes: d.estimatedMinutes || f.estimatedMinutes,
      }));
      setVoiceNote(data.clarification || "Filled in from what you said. Check the details below.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setFilling(false);
    }
  };
  // When you stop speaking, the form is filled without pressing anything.
  const toggleMic = () => {
    if (speech.listening) return speech.stop();
    if (lastField === "description") return toggleDescMic();
    setSpeakingField("title");
    speech.start(lang, (text) => setForm((f) => ({ ...f, title: text })), (final) => { setSpeakingField(""); fillFrom(final); });
  };

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  useEffect(() => {
    if (!menuOpen) return;
    const away = (e) => !menuRef.current?.contains(e.target) && setMenuOpen(false);
    const esc = (e) => e.key === "Escape" && (e.stopPropagation(), setMenuOpen(false));
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc, true);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc, true); };
  }, [menuOpen]);
  const summary = !picked.length
    ? "Select people"
    : picked.length <= 2
      ? team.members.filter((m) => picked.includes(m.userId)).map((m) => (m.isMe ? "You" : m.name)).join(", ")
      : `${picked.length} people selected`;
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
      // A title like "Review design tomorrow 5pm high priority" also sets the date and priority,
      // unless they were already chosen above.
      let { title, priority, dueAt, estimatedMinutes } = form;
      if (!editing && !voiceNote && HINT.test(title) && (!dueAt || priority === "medium")) {
        try {
          const { data } = await api.post("/ai/parse-task", { text: title });
          const d = data.draft || {};
          if (d.title) title = d.title;
          if (d.dueAt && !dueAt) dueAt = toInputValue(d.dueAt);
          if (d.priority && priority === "medium") priority = d.priority;
          if (d.estimatedMinutes && !estimatedMinutes) estimatedMinutes = d.estimatedMinutes;
        } catch {
          /* the AI is optional here: save the task as typed */
        }
      }
      const body = {
        title,
        description: form.description || null,
        priority,
        dueAt: fromInputValue(dueAt),
        estimatedMinutes: estimatedMinutes ? Number(estimatedMinutes) : null,
      };
      if (leader) {
        body.assigneeId = form.assigneeId;
        body.goalId = form.goalId || null;
      }
      let saved;
      let all = [];
      if (editing) {
        saved = (await api.put(`/teams/${team.id}/tasks/${task.id}`, body)).data;
        all = [saved];
      } else {
        if (leader && form.status !== "pending") body.status = form.status;
        const people = multi ? picked : [body.assigneeId];
        for (const id of people) {
          const made = (await api.post(`/teams/${team.id}/tasks`, { ...body, ...(multi && { assigneeId: id }) })).data;
          all.push(made);
          saved ||= made;
        }
      }
      // Files picked here go up once each task exists.
      const failed = [];
      for (const t of all) {
        for (const f of files) {
          try {
            await api.post(`/teams/${team.id}/tasks/${t.id}/attachments`, { name: f.name, data: await readFileAsBase64(f) }, { timeout: 60000 });
          } catch (err) {
            failed.push(`${f.name}: ${errorMessage(err)}`);
          }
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
      <form ref={formRef} onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-medium">
          Task title
          <span className="mt-1 flex gap-2">
            <input className={`${inputCls} !mt-0 min-w-0 flex-1`} name="title" value={form.title} onChange={set} onFocus={() => setLastField("title")} required maxLength={255} autoFocus placeholder={speech.supported && !editing ? 'Type, or press Speak: "Review design tomorrow 5pm, high priority"' : "What needs to be done?"} />
            {!editing && speech.supported && (
              <>
                <select value={lang} onChange={(e) => setLang(e.target.value)} aria-label="Voice language" className="min-h-11 w-24 shrink-0 rounded-lg border border-line bg-surface px-1 text-xs font-normal sm:w-auto sm:px-2 sm:text-sm">
                  <option value="en-IN">English</option>
                  <option value="hi-IN">Hindi</option>
                  <option value="en-US">English (US)</option>
                </select>
                <button
                  type="button"
                  onClick={toggleMic}
                  aria-pressed={speech.listening}
                  disabled={filling}
                  className={`min-h-11 shrink-0 rounded-lg border px-3 text-sm font-medium ${speech.listening ? "border-high bg-high-soft text-high" : "border-line bg-surface text-ink hover:bg-canvas"} disabled:opacity-60`}
                >
                  {speech.listening ? "Stop" : filling ? "Filling..." : lastField === "description" ? "Speak description" : "Speak"}
                </button>
              </>
            )}
          </span>
          {!editing && speech.listening && speakingField === "title" && <span className="mt-1 block text-xs font-normal text-brand">Listening... say the task, date and priority.</span>}
          {!editing && voiceNote && <span className="mt-1 block text-xs font-normal text-muted">{voiceNote}</span>}
          {!editing && speech.error && <span role="alert" className="mt-1 block text-xs font-normal text-high">{speech.error}</span>}
        </label>

        <div className="block text-sm font-medium">
          <span className="flex items-center justify-between gap-2">
            <label htmlFor="task-description">Description</label>
          </span>
          <MentionTextarea members={team.members} className={inputCls} id="task-description" name="description" rows={3} value={form.description} onChange={set} onFocus={() => setLastField("description")} maxLength={5000} placeholder="Type @ to add a team member to this task" />
          {!editing && speech.listening && speakingField === "description" && <span className="mt-1 block text-xs font-normal text-brand">Listening... say the description. To tag someone say "mention" and their name.</span>}
          {!editing && speech.supported && !speech.listening && lastField === "description" && <span className="mt-1 block text-xs font-normal text-muted">The Speak button above will type here.</span>}
          {!editing && speech.supported && (
            <span className="mt-2 flex min-h-8 items-center gap-2 text-xs font-normal text-muted">
              <input type="checkbox" checked={auto} onChange={toggleAuto} className="h-4 w-4 accent-brand" />
              Save the task automatically when I stop speaking the description
            </span>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {multi ? (
            <div className="relative text-sm font-medium" ref={menuRef}>
              Assigned to
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                aria-haspopup="listbox"
                aria-expanded={menuOpen}
                className={`${inputCls} flex items-center justify-between gap-2 text-left font-normal`}
              >
                <span className={`min-w-0 flex-1 truncate ${picked.length ? "text-ink" : "text-muted"}`}>{summary}</span>
                <svg className="shrink-0 text-muted" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
              </button>
              {menuOpen && (
                <div className="absolute left-0 right-0 z-20 mt-1 overflow-hidden rounded-lg border border-line bg-surface shadow-lg">
                  <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2 text-xs">
                    <span className="text-muted">{picked.length} selected</span>
                    <span className="flex gap-3">
                      <button type="button" onClick={() => setPicked(team.members.map((m) => m.userId))} className="font-medium text-brand underline">Select all</button>
                      <button type="button" onClick={() => setPicked([])} disabled={!picked.length} className="font-medium text-muted underline hover:text-high disabled:opacity-50">Clear</button>
                    </span>
                  </div>
                  <ul className="max-h-48 divide-y divide-line overflow-y-auto" role="listbox" aria-multiselectable="true" aria-label="Assigned to">
                    {team.members.map((m) => (
                      <li key={m.userId}>
                        <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-1.5 font-normal hover:bg-canvas">
                          <input type="checkbox" checked={picked.includes(m.userId)} onChange={() => toggle(m.userId)} className="h-4 w-4 accent-brand" />
                          <span className="min-w-0 flex-1 truncate text-ink">{m.name}{m.isMe ? " (you)" : ""}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                  <div className="border-t border-line p-2">
                    <button type="button" onClick={() => setMenuOpen(false)} className="min-h-9 w-full rounded-md bg-brand text-xs font-medium text-on-brand hover:bg-brand-dark">Done</button>
                  </div>
                </div>
              )}
              {picked.length > 1 && <span className="mt-1 block text-xs font-normal text-muted">Each person gets their own copy of this task.</span>}
            </div>
          ) : (
            <label className="block text-sm font-medium">
              Assigned to
              <select className={inputCls} name="assigneeId" value={form.assigneeId} onChange={set} disabled={!leader}>
                {team.members.map((m) => (
                  <option key={m.userId} value={m.userId}>{m.name}{m.isMe ? " (you)" : ""}</option>
                ))}
              </select>
              {!leader && <span className="mt-1 block text-xs font-normal text-muted">Only a Leader can assign tasks to others.</span>}
            </label>
          )}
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
          <button type="submit" disabled={busy || !form.title.trim() || (multi && !picked.length)} className={`${btnPrimary} flex-1 sm:flex-none`}>
            {busy ? "Saving..." : editing ? "Save changes" : multi && picked.length > 1 ? `Create ${picked.length} tasks` : "Create task"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
