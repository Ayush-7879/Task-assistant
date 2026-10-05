import { useEffect, useState } from "react";
import Modal from "./Modal.jsx";
import api, { errorMessage } from "../api/axios.js";
import { toInputValue, fromInputValue, formatDue, isStepOverdue } from "../utils/dates.js";

const field =
  "min-h-10 w-full rounded-lg border border-line bg-surface px-3 py-1.5 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20";

const PRIORITY = {
  high: "bg-high-soft text-high",
  medium: "bg-medium-soft text-medium",
  low: "bg-low-soft text-low",
};

const rowBtn = "min-h-10 shrink-0 rounded-md px-2 text-sm sm:min-h-0 sm:py-1";

const trackBtn = "min-h-9 rounded-lg border px-3 text-xs font-semibold sm:min-h-7";

// One colour per state: emerald while running, gold on hold, dark maroon when ended. The button of
// the current state is filled; the others are outlined. "stripe" colours the left edge of the box.
const TRACK = {
  start: { idle: "border-low text-low hover:bg-low-soft disabled:opacity-40", on: "border-low bg-low text-surface", stripe: "border-l-low", text: "text-low" },
  hold: { idle: "border-brand text-brand hover:bg-brand-soft disabled:opacity-40", on: "border-brand bg-brand text-on-brand", stripe: "border-l-brand", text: "text-brand" },
  end: { idle: "border-ended text-ended hover:bg-ended-soft disabled:opacity-40", on: "border-ended bg-ended text-surface", stripe: "border-l-ended", text: "text-ended" },
};

const stateOf = (s) => (s.done ? "end" : s.heldAt ? "hold" : s.startedAt ? "start" : null);
const trackClass = (s, name) => `${trackBtn} ${stateOf(s) === name ? TRACK[name].on : TRACK[name].idle}`;

const now = () => new Date().toISOString();

const toStep = (s) => ({
  title: s.title || "",
  done: Boolean(s.done),
  dueAt: s.dueAt || null,
  priority: s.priority || "medium",
  estimatedMinutes: s.estimatedMinutes ?? "",
  startedAt: s.startedAt || null,
  heldAt: s.heldAt || null,
  completedAt: s.completedAt || null,
  overdueNotifiedAt: s.overdueNotifiedAt || null,
});

// What is sent to the server: blank steps are dropped, the time becomes a whole number or null.
const toSubtasks = (steps) =>
  steps
    .map((s) => ({ ...s, title: s.title.trim(), estimatedMinutes: Math.round(Number(s.estimatedMinutes)) || null }))
    .filter((s) => s.title);

// Steps for one task. They are planned once and saved on the task, so the same plan comes back every
// time it is opened. It only changes when the user edits it or asks for a new plan.
export default function BreakdownModal({ task, onChanged, onSaved, onClose }) {
  const [steps, setSteps] = useState(() => (task.subtasks?.length ? task.subtasks.map(toStep) : null));
  const [error, setError] = useState("");
  const [planning, setPlanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [editing, setEditing] = useState(null); // index of the step whose fields are open
  const [selecting, setSelecting] = useState(false); // choose several steps to delete at once
  const [picked, setPicked] = useState(() => new Set()); // indexes of the chosen steps
  const [askDelete, setAskDelete] = useState(false);

  // Ask the AI for a plan and save it straight away, so it stays the same next time.
  const plan = async (fresh, isCurrent = () => true) => {
    setPlanning(true);
    setError("");
    try {
      const { data } = await api.post(`/ai/breakdown/${task.id}`, { fresh });
      if (!isCurrent()) return;
      const planned = data.steps.map(toStep);
      await api.put(`/tasks/${task.id}`, { subtasks: toSubtasks(planned) });
      if (!isCurrent()) return;
      setSteps(planned);
      onChanged();
    } catch (err) {
      if (isCurrent()) setError(errorMessage(err));
    } finally {
      if (isCurrent()) setPlanning(false);
    }
  };

  useEffect(() => {
    if (task.subtasks?.length) return;
    let current = true;
    plan(false, () => current);
    return () => {
      current = false;
    };
  }, [task.id]);

  const update = (i, patch) => setSteps(steps.map((s, idx) => (idx === i ? { ...s, ...patch } : s)));
  // Start, Hold, End and the tick are saved straight away, so the times are never lost.
  const track = async (i, patch) => {
    const next = steps.map((s, idx) => (idx === i ? { ...s, ...patch } : s));
    setSteps(next);
    setError("");
    try {
      await api.put(`/tasks/${task.id}`, { subtasks: toSubtasks(next) });
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  // Ticking a step records when it ended; unticking clears it.
  const toggleDone = (i) => {
    const done = !steps[i].done;
    track(i, { done, completedAt: done ? now() : null, heldAt: null });
  };
  const remove = (i) => {
    setEditing(null);
    setSteps(steps.filter((_, idx) => idx !== i));
  };
  const startSelecting = () => {
    setEditing(null);
    setPicked(new Set());
    setAskDelete(false);
    setSelecting(true);
  };
  const stopSelecting = () => {
    setSelecting(false);
    setPicked(new Set());
    setAskDelete(false);
  };
  const togglePick = (i) => {
    setAskDelete(false);
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(i)) n.delete(i);
      else n.add(i);
      return n;
    });
  };
  const allPicked = steps && steps.length > 0 && picked.size === steps.length;
  const toggleAll = () => {
    setAskDelete(false);
    setPicked(allPicked ? new Set() : new Set(steps.map((_, i) => i)));
  };
  const deletePicked = () => {
    setSteps(steps.filter((_, i) => !picked.has(i)));
    stopSelecting();
  };

  const add = () => {
    setEditing(steps.length);
    setSteps([...steps, toStep({})]);
  };

  const replace = () => {
    setConfirming(false);
    setEditing(null);
    plan(true);
  };

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await api.put(`/tasks/${task.id}`, { subtasks: toSubtasks(steps) });
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  const doneCount = steps ? steps.filter((s) => s.done).length : 0;

  return (
    <Modal title={`Steps: ${task.title}`} onClose={onClose}>
      {error && <p role="alert" className="mb-3 rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}
      {planning && <p className="py-6 text-center text-muted">Planning steps...</p>}
      {!planning && !steps && error && (
        <div className="flex justify-end">
          <button onClick={() => plan(false)} className="rounded-lg border border-line px-4 py-2 text-sm hover:bg-canvas">Try again</button>
        </div>
      )}

      {!planning && steps && (
        <>
          {selecting ? (
            <div className="mb-2 flex flex-wrap items-center gap-2 rounded-lg bg-canvas px-3 py-2 text-sm">
              <label className="flex min-h-9 cursor-pointer items-center gap-2 font-medium text-ink">
                <input type="checkbox" checked={allPicked} onChange={toggleAll} disabled={steps.length === 0} className="h-5 w-5 accent-brand" />
                Select all
              </label>
              <span className="text-xs text-muted">{picked.size} of {steps.length} selected</span>
              <span className="ml-auto flex flex-wrap items-center gap-2">
                {askDelete ? (
                  <>
                    <span className="text-xs text-muted">Delete {picked.size} {picked.size === 1 ? "step" : "steps"}?</span>
                    <button onClick={deletePicked} className="min-h-9 rounded-lg bg-high px-3 text-xs font-semibold text-white hover:opacity-90">Yes, delete</button>
                    <button onClick={() => setAskDelete(false)} className="min-h-9 rounded-lg px-3 text-xs text-muted hover:bg-surface">No</button>
                  </>
                ) : (
                  <>
                    <button onClick={() => setAskDelete(true)} disabled={picked.size === 0} className="min-h-9 rounded-lg border border-high/40 px-3 text-xs font-semibold text-high hover:bg-high-soft disabled:opacity-40">
                      Delete selected ({picked.size})
                    </button>
                    <button onClick={stopSelecting} className="min-h-9 rounded-lg px-3 text-xs text-muted hover:bg-surface">Cancel</button>
                  </>
                )}
              </span>
            </div>
          ) : (
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-xs text-muted">
                {doneCount} of {steps.length} done. Start, Hold and End save the time by themselves.
                {steps.length > 0 && doneCount === steps.length && <b className="text-low"> All steps done: the task is completed.</b>}
              </p>
              {steps.length > 0 && (
                <button onClick={startSelecting} className="min-h-9 shrink-0 rounded-md px-2 text-xs font-medium text-brand hover:bg-brand-soft">Select</button>
              )}
            </div>
          )}
          <ol className="space-y-2">
            {steps.map((s, i) => (
              <li key={i} className={`rounded-xl border border-l-[3px] border-line p-2.5 ${TRACK[stateOf(s)]?.stripe || ""}`}>
                <div className="flex items-start gap-2">
                  {selecting ? (
                    <input
                      type="checkbox"
                      checked={picked.has(i)}
                      onChange={() => togglePick(i)}
                      aria-label={`Select step ${i + 1}`}
                      className="mt-2.5 h-5 w-5 shrink-0 cursor-pointer accent-high sm:mt-1"
                    />
                  ) : (
                    <input
                      type="checkbox"
                      checked={s.done}
                      onChange={() => toggleDone(i)}
                      aria-label={`Step ${i + 1} done`}
                      className="mt-2.5 h-5 w-5 shrink-0 cursor-pointer accent-brand sm:mt-1"
                    />
                  )}
                  {editing === i ? (
                    <input
                      value={s.title}
                      onChange={(e) => update(i, { title: e.target.value })}
                      maxLength={200}
                      placeholder={`Step ${i + 1}`}
                      aria-label={`Step ${i + 1}`}
                      autoFocus
                      className={field}
                    />
                  ) : (
                    <div className="min-w-0 flex-1 py-1.5 sm:py-0.5">
                      <p className={`break-words text-sm ${s.done ? "text-muted line-through" : "text-ink"}`}>
                        {s.title || `Step ${i + 1}`}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <button
                          onClick={() => track(i, { startedAt: s.startedAt || now(), heldAt: null })}
                          disabled={s.done || (s.startedAt && !s.heldAt)}
                          className={trackClass(s, "start")}
                        >
                          {s.heldAt ? "Resume" : "Start"}
                        </button>
                        <button
                          onClick={() => track(i, { heldAt: now() })}
                          disabled={s.done || !s.startedAt || Boolean(s.heldAt)}
                          className={trackClass(s, "hold")}
                        >
                          Hold
                        </button>
                        <button
                          onClick={() => track(i, { done: true, completedAt: now(), heldAt: null })}
                          disabled={s.done}
                          className={trackClass(s, "end")}
                        >
                          End
                        </button>
                      </div>
                      {(s.startedAt || s.completedAt) && (
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                          {s.startedAt && <span className={`font-medium ${TRACK.start.text}`}>Started: {formatDue(s.startedAt)}</span>}
                          {s.heldAt && !s.done && <span className={`font-medium ${TRACK.hold.text}`}>On hold since {formatDue(s.heldAt)}</span>}
                          {s.completedAt && <span className={`font-medium ${TRACK.end.text}`}>Ended: {formatDue(s.completedAt)}</span>}
                        </div>
                      )}
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                        <span className={`rounded-full px-2 py-0.5 font-medium capitalize ${PRIORITY[s.priority]}`}>{s.priority}</span>
                        {isStepOverdue(s) ? (
                          <span className="font-medium text-high">Overdue: {formatDue(s.dueAt)}</span>
                        ) : (
                          <span>{s.dueAt ? formatDue(s.dueAt) : "No date"}</span>
                        )}
                        {s.estimatedMinutes && <span>{s.estimatedMinutes} min</span>}
                      </div>
                    </div>
                  )}
                  {!selecting && <button
                    onClick={() => setEditing(editing === i ? null : i)}
                    aria-label={editing === i ? `Finish editing step ${i + 1}` : `Edit step ${i + 1}`}
                    className={`${rowBtn} text-brand hover:bg-brand-soft`}
                  >
                    {editing === i ? "Done" : "Edit"}
                  </button>}
                  {!selecting && <button
                    onClick={() => remove(i)}
                    aria-label={`Delete step ${i + 1}`}
                    className={`${rowBtn} text-muted hover:bg-high-soft hover:text-high`}
                  >
                    Delete
                  </button>}
                </div>

                {editing === i && (
                  <div className="mt-2 grid grid-cols-2 gap-2 pl-7 text-xs text-muted sm:grid-cols-[1fr_7rem_6rem]">
                    <label className="col-span-2 sm:col-span-3">
                      Started
                      <input
                        type="datetime-local"
                        value={toInputValue(s.startedAt)}
                        onChange={(e) => update(i, { startedAt: fromInputValue(e.target.value) })}
                        className={field}
                      />
                    </label>
                    <label className="col-span-2 sm:col-span-1">
                      Due date
                      <input
                        type="datetime-local"
                        value={toInputValue(s.dueAt)}
                        // A new date means the step can send its overdue alert again.
                        onChange={(e) => update(i, { dueAt: fromInputValue(e.target.value), overdueNotifiedAt: null })}
                        className={field}
                      />
                    </label>
                    <label>
                      Priority
                      <select value={s.priority} onChange={(e) => update(i, { priority: e.target.value })} className={field}>
                        <option value="high">High</option>
                        <option value="medium">Medium</option>
                        <option value="low">Low</option>
                      </select>
                    </label>
                    <label>
                      Minutes
                      <input
                        type="number"
                        min="1"
                        max="1440"
                        value={s.estimatedMinutes}
                        onChange={(e) => update(i, { estimatedMinutes: e.target.value })}
                        className={field}
                      />
                    </label>
                  </div>
                )}
              </li>
            ))}
          </ol>

          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <button onClick={add} disabled={steps.length >= 30} className="rounded-md px-2 py-1 text-brand hover:bg-brand-soft disabled:opacity-50">
              + Add step
            </button>
            {confirming ? (
              <>
                <span className="text-muted">Replace these steps with a new plan?</span>
                <button onClick={replace} className="rounded-md px-2 py-1 font-medium text-high hover:bg-high-soft">Replace</button>
                <button onClick={() => setConfirming(false)} className="rounded-md px-2 py-1 text-muted hover:bg-canvas">Keep</button>
              </>
            ) : (
              <button onClick={() => setConfirming(true)} className="rounded-md px-2 py-1 text-muted hover:bg-canvas hover:text-ink">
                New plan
              </button>
            )}
          </div>

          <div className="mt-5 flex justify-end gap-2">
            <button onClick={onClose} className="rounded-lg border border-line px-4 py-2 text-sm hover:bg-canvas">Cancel</button>
            <button
              onClick={save}
              disabled={busy}
              className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-on-brand hover:bg-brand-dark disabled:opacity-50"
            >
              {busy ? "Saving..." : "Save"}
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
