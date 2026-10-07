import { useCallback, useEffect, useState } from "react";
import api, { errorMessage } from "../api/axios.js";
import { useOnTasksChanged } from "../pwa.js";
import TaskForm from "../components/TaskForm.jsx";

const tone = {
  high: "border-high/40 bg-high-soft text-high",
  medium: "border-medium/40 bg-medium-soft text-medium",
  low: "border-low/40 bg-low-soft text-low",
  info: "border-line bg-canvas text-muted",
};
const dot = { high: "bg-high", medium: "bg-medium", low: "bg-low" };
const field =
  "min-h-11 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20";

const fmtTime = (iso, timeZone) =>
  new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", timeZone }).format(new Date(iso));

const fmtDay = (iso) =>
  new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short" }).format(new Date(iso));

// Today's date as "YYYY-MM-DD" in the browser's local time, for <input type="date">.
const todayValue = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const fmtMinutes = (m) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`);

export default function Planner() {
  const [recs, setRecs] = useState(null);
  const [recError, setRecError] = useState("");

  const [opts, setOpts] = useState(() => ({ date: todayValue(), startHour: 9, endHour: 18 }));
  const [plan, setPlan] = useState(null);
  const [planning, setPlanning] = useState(false);
  const [planError, setPlanError] = useState("");
  const [done, setDone] = useState(() => new Set());
  const [busyId, setBusyId] = useState("");
  const [editing, setEditing] = useState(null); // full task being edited
  const [categories, setCategories] = useState([]);

  const loadRecs = useCallback(async () => {
    setRecError("");
    try {
      const { data } = await api.get("/recommendations");
      setRecs(data);
    } catch (err) {
      setRecError(errorMessage(err));
    }
  }, []);

  useEffect(() => { loadRecs(); }, [loadRecs]);
  useOnTasksChanged(loadRecs);

  // Each day keeps its own saved plan. Open the planner (or pick a date) and that day's plan is there.
  // Plans of days that are over are deleted by the server.
  const showSaved = useCallback(async (date) => {
    try {
      const { data } = await api.get("/ai/plan", { params: date ? { date } : {} });
      setPlan(data.plan);
      setDone(new Set(data.doneIds));
      setPlanError("");
      setOpts((o) => ({ ...o, date: data.date, ...(data.startHour != null && { startHour: data.startHour, endHour: data.endHour }) }));
    } catch (err) {
      setPlanError(errorMessage(err));
    }
  }, []);

  useEffect(() => { showSaved(); }, [showSaved]);

  const setOpt = (e) => {
    const value = e.target.name === "date" ? e.target.value : Number(e.target.value);
    setOpts((o) => ({ ...o, [e.target.name]: value }));
    if (e.target.name === "date" && value) showSaved(value);
  };

  const makePlan = async () => {
    setPlanning(true);
    setPlanError("");
    try {
      const { data } = await api.post("/ai/plan", opts);
      setPlan(data);
      setDone(new Set());
    } catch (err) {
      setPlanError(errorMessage(err));
    } finally {
      setPlanning(false);
    }
  };

  const complete = async (id) => {
    setBusyId(id);
    try {
      await api.patch(`/tasks/${id}/complete`);
      setDone((s) => new Set(s).add(id));
      loadRecs();
    } catch (err) {
      setPlanError(errorMessage(err));
    } finally {
      setBusyId("");
    }
  };

  // Open the normal task form for a planned task.
  const edit = async (id) => {
    setBusyId(id);
    setPlanError("");
    try {
      const [task, cats] = await Promise.all([api.get(`/tasks/${id}`), api.get("/categories")]);
      setCategories(cats.data);
      setEditing(task.data);
    } catch (err) {
      setPlanError(errorMessage(err));
    } finally {
      setBusyId("");
    }
  };

  const saveEdit = async (payload) => {
    let saved;
    try {
      saved = (await api.put(`/tasks/${editing.id}`, payload)).data;
    } catch (err) {
      throw new Error(errorMessage(err));
    }
    // Show the new title and priority in the plan straight away. Times change on the next Re-plan.
    setPlan((p) => p && { ...p, items: p.items.map((i) => (i.id === saved.id ? { ...i, title: saved.title, priority: saved.priority, category: saved.category } : i)) });
    setEditing(null);
    loadRecs();
  };

  const invalidHours = opts.endHour <= opts.startHour;
  const totalMinutes = plan ? plan.items.reduce((s, i) => s + i.minutes, 0) : 0;

  return (
    <div>
      <main className="mx-auto max-w-6xl px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
        <h1 className="text-xl font-semibold text-ink sm:text-2xl">Planner</h1>

        <div className="mt-4 grid gap-4 lg:grid-cols-5">
          {/* ---- Day plan ---- */}
          <section className="rounded-xl border border-line bg-surface shadow-sm p-4 lg:col-span-3">
            <h2 className="text-sm font-semibold text-ink">Plan my day</h2>
            <p className="mt-1 text-xs text-muted">
              The AI picks what to work on and in what order. Times are laid out inside your working hours.
            </p>

            <div className="mt-3 flex flex-wrap items-end gap-2">
              <label className="text-xs font-medium text-muted">
                Date
                <input type="date" name="date" value={opts.date} min={todayValue()} onChange={setOpt} className={`${field} mt-1 block`} />
              </label>
              <label className="text-xs font-medium text-muted">
                From
                <select name="startHour" value={opts.startHour} onChange={setOpt} className={`${field} mt-1 block`}>
                  {Array.from({ length: 24 }, (_, h) => (
                    <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-medium text-muted">
                Until
                <select name="endHour" value={opts.endHour} onChange={setOpt} className={`${field} mt-1 block`}>
                  {Array.from({ length: 24 }, (_, i) => i + 1).map((h) => (
                    <option key={h} value={h}>{String(h % 24).padStart(2, "0")}:00</option>
                  ))}
                </select>
              </label>
              <button
                onClick={makePlan}
                disabled={planning || invalidHours || !opts.date}
                className="min-h-11 w-full rounded-lg bg-brand px-4 py-2 text-sm font-medium text-on-brand hover:bg-brand-dark disabled:opacity-60 sm:w-auto"
              >
                {planning ? "Planning..." : plan ? "Re-plan" : "Plan my day"}
              </button>
            </div>
            {invalidHours && <p className="mt-2 text-xs text-high">The day must end after it starts.</p>}

            {planError && (
              <p role="alert" className="mt-3 rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{planError}</p>
            )}

            {plan?.note && <p className="mt-4 rounded-lg bg-canvas px-3 py-3 text-sm text-muted">{plan.note}</p>}

            {plan && !plan.note && plan.items.length === 0 && (
              <p className="mt-4 rounded-lg bg-canvas px-3 py-3 text-sm text-muted">
                The AI didn't find anything that needs to be done in this window.
              </p>
            )}

            {plan && plan.items.length > 0 && (
              <>
                <p className="mt-4 text-xs text-muted">
                  {fmtDay(plan.window.start)} · {plan.items.length} {plan.items.length === 1 ? "task" : "tasks"} · {fmtMinutes(totalMinutes)} of{" "}
                  {fmtMinutes(plan.availableMinutes)} available
                </p>
                <ol className="mt-2 space-y-2">
                  {plan.items.map((i) => {
                    const isDone = done.has(i.id);
                    return (
                      <li key={i.id} className={`flex flex-wrap gap-x-3 gap-y-2 rounded-lg border border-line p-3 ${isDone ? "opacity-60" : ""}`}>
                        <div className="w-20 shrink-0 text-xs text-muted sm:w-24">
                          <p className="font-medium text-ink">{fmtTime(i.startAt, plan.timeZone)}</p>
                          <p>to {fmtTime(i.endAt, plan.timeZone)}</p>
                          <p className="mt-1">{fmtMinutes(i.minutes)}</p>
                        </div>
                        <div className="min-w-0 flex-1 basis-40">
                          <p className={`flex items-center gap-2 text-sm font-medium text-ink ${isDone ? "line-through" : ""}`}>
                            <span className={`inline-block h-2 w-2 shrink-0 rounded-full ${dot[i.priority] || dot.medium}`} />
                            <span className="truncate">{i.title}</span>
                          </p>
                          {i.reason && <p className="mt-1 text-xs text-muted">{i.reason}</p>}
                          {i.category && <p className="mt-1 text-xs text-muted">{i.category.name}</p>}
                        </div>
                        <div className="flex shrink-0 gap-2 max-sm:w-full">
                          <button
                            onClick={() => complete(i.id)}
                            disabled={isDone || busyId === i.id}
                            className="min-h-10 rounded-md border border-line px-3 text-xs font-medium text-brand hover:bg-brand-soft disabled:opacity-50 max-sm:flex-1"
                          >
                            {isDone ? "Done" : busyId === i.id ? "..." : "Mark done"}
                          </button>
                          <button
                            onClick={() => edit(i.id)}
                            disabled={busyId === i.id}
                            className="min-h-10 rounded-md border border-line px-3 text-xs font-medium text-muted hover:bg-canvas hover:text-ink disabled:opacity-50 max-sm:flex-1"
                          >
                            Edit
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </>
            )}

            {plan?.tip && <p className="mt-3 rounded-lg bg-brand-soft px-3 py-2 text-sm text-brand-dark">{plan.tip}</p>}

            {plan && plan.deferred.length > 0 && (
              <div className="mt-4 rounded-lg border border-medium/40 bg-medium-soft px-3 py-2">
                <p className="text-sm font-medium text-medium">Didn't fit in this plan</p>
                <ul className="mt-1 space-y-0.5 text-xs text-ink">
                  {plan.deferred.map((d) => (
                    <li key={d.id}>
                      {d.title} <span className="text-muted">({d.overdue ? "overdue" : `due ${fmtDay(d.dueAt)}`})</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-1 text-xs text-muted">Widen your working hours, or move these to another day.</p>
              </div>
            )}
          </section>

          {/* ---- Recommendations ---- */}
          <section className="space-y-3 lg:col-span-2">
            {recError && (
              <p role="alert" className="flex items-center justify-between rounded-lg bg-high-soft px-3 py-2 text-sm text-high">
                {recError}
                <button onClick={loadRecs} className="font-medium underline">Retry</button>
              </p>
            )}
            {!recs && !recError && <p className="py-6 text-center text-sm text-muted">Loading suggestions...</p>}

            {recs?.next && (
              <div className="rounded-xl border border-brand/30 bg-brand-soft p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-brand-dark">Start with this</p>
                <p className="mt-1 text-base font-semibold text-ink">{recs.next.title}</p>
                <p className="mt-1 text-xs text-muted">
                  {recs.next.dueAt ? `Due ${fmtDay(recs.next.dueAt)} ${fmtTime(recs.next.dueAt)}` : "No due date"}
                  {recs.next.estimatedMinutes ? ` · ${fmtMinutes(recs.next.estimatedMinutes)}` : ""}
                </p>
                {recs.next.why.length > 0 && <p className="mt-2 text-xs text-ink">{recs.next.why.join(" · ")}</p>}
                <button
                  onClick={() => complete(recs.next.id)}
                  disabled={busyId === recs.next.id}
                  className="mt-3 min-h-10 rounded-md bg-brand px-4 py-1.5 text-xs font-medium text-on-brand hover:bg-brand-dark disabled:opacity-60"
                >
                  Mark done
                </button>
                <button
                  onClick={() => edit(recs.next.id)}
                  disabled={busyId === recs.next.id}
                  className="ml-2 mt-3 min-h-10 rounded-md border border-line bg-surface px-4 py-1.5 text-xs font-medium text-ink hover:bg-canvas disabled:opacity-60"
                >
                  Edit
                </button>
              </div>
            )}

            {recs?.items.map((r, idx) => (
              <div key={`${r.type}-${idx}`} className={`rounded-xl border p-3 ${tone[r.severity] || tone.info}`}>
                <p className="text-sm text-ink">{r.message}</p>
                {r.tasks.length > 0 && (
                  <ul className="mt-2 space-y-0.5 text-xs text-muted">
                    {r.tasks.map((t) => (
                      <li key={t.id} className="truncate">• {t.title}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}

            {recs && recs.items.length === 0 && (
              <p className="rounded-xl border border-dashed border-line py-6 text-center text-sm text-muted">
                Nothing needs attention right now.
              </p>
            )}
          </section>
        </div>
      </main>

      {editing && <TaskForm task={editing} categories={categories} onSave={saveEdit} onClose={() => setEditing(null)} />}
    </div>
  );
}
