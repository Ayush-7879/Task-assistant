import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import api, { errorMessage } from "../api/axios.js";
import TaskForm from "../components/TaskForm.jsx";
import { useOnTasksChanged } from "../pwa.js";
import { PlaceIcon, PlaceMark } from "../components/PlaceMark.jsx";
import { EXTRA_PLACES, dayPlace } from "../utils/place.js";

const CUSTOM_KEY = "ta_custom_places";
const readCustom = () => {
  try {
    const v = JSON.parse(localStorage.getItem(CUSTOM_KEY) || "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 8) : [];
  } catch {
    return [];
  }
};

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
// Local "YYYY-MM-DD" (browser time zone) for a Date.
const key = (d) => {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

const fromKey = (k) => {
  const [y, m, d] = k.split("-").map(Number);
  return new Date(y, m - 1, d);
};

// Monday-first grid of 6 weeks that contains the given month.
function buildGrid(year, month) {
  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7;
  const start = new Date(year, month, 1 - offset);
  return Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
}

// Status look: Completed = green + check, Overdue = red + "!", Pending = amber + clock.
const STATE = {
  done: { label: "Completed", chip: "bg-low-soft text-low", dot: "bg-low", sign: "✓" },
  late: { label: "Overdue", chip: "bg-high-soft text-high", dot: "bg-high", sign: "!" },
  pending: { label: "Pending", chip: "bg-medium-soft text-medium", dot: "bg-medium", sign: "◷" },
};
const stateOf = (t) => (t.status === "completed" ? STATE.done : t.dueAt && new Date(t.dueAt) < new Date() ? STATE.late : STATE.pending);

export default function CalendarPage() {
  const now = new Date();
  const todayKey = key(now);
  const [cursor, setCursor] = useState({ year: now.getFullYear(), month: now.getMonth() });
  const [selected, setSelected] = useState(todayKey); // day shown in the phone agenda
  const [tasks, setTasks] = useState([]);
  const [categories, setCategories] = useState([]);
  const [editing, setEditing] = useState(null); // task, or {dueAt} for a new one
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const view = "calendar";
  const [att, setAtt] = useState({}); // where each day was spent: { "2026-10-01": "wfh" | "office" | "school" | ... }
  const [brush, setBrush] = useState(null); // an extra place picked in the circle box: a tap on a day sets it
  const [custom, setCustom] = useState(readCustom);
  const [boxOpen, setBoxOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newPlace, setNewPlace] = useState("");
  const boxRef = useRef(null);
  const grid = useMemo(() => buildGrid(cursor.year, cursor.month), [cursor]);

  const load = useCallback(async () => {
    setError("");
    setLoading(true);
    try {
      const from = grid[0];
      const to = new Date(grid[41].getFullYear(), grid[41].getMonth(), grid[41].getDate(), 23, 59, 59, 999);
      const { data } = await api.get("/tasks", { params: { from: from.toISOString(), to: to.toISOString() } });
      setTasks(data);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [grid]);

  const reload = load;

  useEffect(() => {
    api
      .get("/attendance", { params: { from: key(grid[0]), to: key(grid[41]) } })
      .then(({ data }) => setAtt(Object.fromEntries(data.map((r) => [r.date, r.mode]))))
      .catch(() => {});
  }, [grid]);

  // Save a day's place (null clears it). The screen changes first and goes back if saving fails.
  const setDay = async (day, mode) => {
    const before = att[day];
    const put = (m) => setAtt((a) => { const c = { ...a }; if (m) c[day] = m; else delete c[day]; return c; });
    put(mode);
    try {
      if (mode) await api.put(`/attendance/${day}`, { mode });
      else await api.delete(`/attendance/${day}`);
    } catch (err) {
      put(before);
      setError(errorMessage(err));
    }
  };

  // A click on an empty day marks it Home. After that the day only changes when you click the place badge itself
  // (Home -> Office -> empty); clicking elsewhere on the day just selects it. With a place picked in the circle
  // box, one click on a day sets that place instead.
  const tapDay = (day) => {
    setSelected(day);
    if (brush) {
      setDay(day, att[day] === brush ? null : brush);
      return;
    }
    if (!att[day]) setDay(day, "wfh");
  };
  const cyclePlace = (day) => {
    setSelected(day);
    const now = att[day];
    setDay(day, now === "wfh" ? "office" : now === "office" ? null : "wfh");
  };

  useEffect(() => {
    if (!boxOpen) return;
    const away = (e) => !boxRef.current?.contains(e.target) && setBoxOpen(false);
    const esc = (e) => e.key === "Escape" && setBoxOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [boxOpen]);

  const saveCustom = (next) => {
    setCustom(next);
    try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(next)); } catch { /* not saved on this device */ }
  };
  const addCustom = (e) => {
    e.preventDefault();
    const name = newPlace.trim().slice(0, 24);
    if (!name) return;
    saveCustom([...custom.filter((c) => c.toLowerCase() !== name.toLowerCase()), name].slice(-8));
    setNewPlace("");
    setAdding(false);
    setBrush(name);
    setBoxOpen(false);
  };
  const removeCustom = (name) => {
    saveCustom(custom.filter((c) => c !== name));
    if (brush === name) setBrush(null);
  };
  const choose = (id) => {
    setBrush(brush === id ? null : id);
    setBoxOpen(false);
  };


  useEffect(() => { load(); }, [load]);
  useOnTasksChanged(reload);
  useEffect(() => {
    api.get("/categories").then((r) => setCategories(r.data)).catch(() => {});
  }, []);

  const byDay = useMemo(() => {
    const map = {};
    for (const t of tasks) {
      if (!t.dueAt) continue;
      (map[key(new Date(t.dueAt))] ||= []).push(t);
    }
    for (const list of Object.values(map)) list.sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt));
    return map;
  }, [tasks]);

  const step = (n) => {
    const d = new Date(cursor.year, cursor.month + n, 1);
    setCursor({ year: d.getFullYear(), month: d.getMonth() });
    // Keep the phone agenda on a day that belongs to the month being shown.
    const isCurrentMonth = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
    setSelected(isCurrentMonth ? todayKey : key(d));
  };

  const goToday = () => {
    setCursor({ year: now.getFullYear(), month: now.getMonth() });
    setSelected(todayKey);
  };

  const addOn = (day) => {
    const d = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9, 0);
    setEditing({ dueAt: d.toISOString() });
  };

  const save = async (payload) => {
    try {
      if (editing?.id) await api.put(`/tasks/${editing.id}`, payload);
      else await api.post("/tasks", payload);
    } catch (err) {
      throw new Error(errorMessage(err));
    }
    setEditing(null);
    reload();
  };

  const monthLabel = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(
    new Date(cursor.year, cursor.month, 1)
  );

  const navBtn = "flex h-11 min-w-11 items-center justify-center rounded-lg border border-line bg-surface px-3 text-sm hover:bg-canvas sm:h-auto sm:min-w-0 sm:py-2";

  return (
    <div>
      <main className="mx-auto max-w-7xl px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-semibold text-ink sm:text-2xl">
            {monthLabel}
          </h1>
          <div className="flex items-center gap-2">
            <div className="relative" ref={boxRef}>
            <button
              type="button"
              onClick={() => setBoxOpen((o) => !o)}
              aria-haspopup="dialog"
              aria-expanded={boxOpen}
              aria-label="More places"
              title="More places: School, Lunch, Travel..."
              className={`flex h-11 w-11 items-center justify-center rounded-full border text-lg shadow-sm sm:h-10 sm:w-10 ${
                brush ? "border-brand bg-brand text-on-brand" : "border-line bg-surface text-ink hover:bg-canvas"
              }`}
            >
              {brush ? dayPlace(brush).emoji : "＋"}
            </button>
            {boxOpen && (
              <div role="dialog" aria-label="More places" className="absolute left-0 top-full z-30 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-line bg-surface p-3 shadow-lg">
                <p className="text-sm font-semibold text-ink">Mark a day as</p>
                <p className="mt-0.5 text-xs text-muted">Pick one, then tap days on the calendar.</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {[...EXTRA_PLACES, ...custom].map((id) => {
                    const info = dayPlace(id);
                    const on = brush === id;
                    return (
                      <span key={id} className="inline-flex items-center">
                        <button
                          type="button"
                          onClick={() => choose(id)}
                          aria-pressed={on}
                          className={`min-h-9 rounded-full border px-3 text-xs font-medium ${on ? "border-brand bg-brand text-on-brand" : "border-line bg-surface text-ink hover:bg-canvas"}`}
                        >
                          {info.emoji} {info.label}
                        </button>
                        {custom.includes(id) && (
                          <button type="button" onClick={() => removeCustom(id)} aria-label={`Remove ${id}`} className="ml-0.5 h-6 w-6 rounded-full text-xs text-muted hover:bg-high-soft hover:text-high">×</button>
                        )}
                      </span>
                    );
                  })}
                </div>
                {adding ? (
                  <form onSubmit={addCustom} className="mt-2 flex items-center gap-1">
                    <input value={newPlace} onChange={(e) => setNewPlace(e.target.value)} maxLength={24} autoFocus placeholder="e.g. Library" aria-label="Name of the place" className="min-h-9 min-w-0 flex-1 rounded-lg border border-line px-2 text-xs focus:border-brand focus:outline-none" />
                    <button type="submit" disabled={!newPlace.trim()} className="min-h-9 rounded-lg bg-brand px-3 text-xs font-medium text-on-brand disabled:opacity-50">Add</button>
                    <button type="button" onClick={() => setAdding(false)} className="min-h-9 px-2 text-xs text-muted">Cancel</button>
                  </form>
                ) : (
                  <button type="button" onClick={() => setAdding(true)} className="mt-2 min-h-9 w-full rounded-lg border border-dashed border-line-strong text-xs font-medium text-muted hover:bg-canvas">+ Your own</button>
                )}
                {brush && (
                  <button type="button" onClick={() => { setBrush(null); setBoxOpen(false); }} className="mt-2 w-full text-center text-xs font-medium text-brand-dark underline">
                    Stop marking {dayPlace(brush).label} (back to Home / Office)
                  </button>
                )}
              </div>
            )}
            </div>
            <button onClick={() => step(-1)} aria-label="Previous month" className={navBtn}>‹</button>
            <button onClick={goToday} className={navBtn}>Today</button>
            <button onClick={() => step(1)} aria-label="Next month" className={navBtn}>›</button>
          </div>
        </div>

        {brush && (
          <p className="mt-2 text-xs text-brand-dark">
            {dayPlace(brush).emoji} <b>{dayPlace(brush).label}</b> is on: tap days to mark them (tap again to clear).{" "}
            <button type="button" onClick={() => setBrush(null)} className="font-medium underline">Turn off</button>
          </p>
        )}

        {error && (
          <p role="alert" className="mt-4 flex items-center justify-between rounded-lg bg-high-soft px-3 py-2 text-sm text-high">
            {error}
            <button onClick={reload} className="min-h-10 px-2 font-medium underline">Retry</button>
          </p>
        )}

        <section className="mt-3 rounded-xl border border-line bg-surface p-3 shadow-sm" aria-label="Calendar guide">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted" aria-label="Task signs">
            {Object.values(STATE).map((st) => (
              <span key={st.label} className={`rounded px-1.5 py-0.5 font-medium ${st.chip}`}>{st.sign} {st.label}</span>
            ))}
            <span className="flex items-center gap-1"><PlaceMark place="office" /> Office task</span>
            <span className="flex items-center gap-1"><PlaceMark place="home" /> Home task</span>
          </div>
        </section>

        <div className={`mt-3 overflow-hidden rounded-xl border border-line bg-surface shadow-sm sm:mt-4 ${loading ? "opacity-70" : ""} ${view === "calendar" ? "" : "hidden"}`}>
          <div className="grid grid-cols-7 border-b border-line bg-canvas text-center text-[11px] font-medium uppercase tracking-wide text-muted sm:text-xs">
            {WEEKDAYS.map((w) => (
              <div key={w} className="py-2">{w}</div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {grid.map((day, i) => {
              const k = key(day);
              const inMonth = day.getMonth() === cursor.month;
              const list = byDay[k] || [];
              const isSelected = k === selected;
              return (
                <div
                  key={k}
                  onClick={() => tapDay(k)}
                  className={`group relative min-h-14 cursor-pointer select-none border-b border-r border-line p-1 sm:min-h-28 ${
                    inMonth ? "" : "bg-canvas/60"
                  } ${i % 7 === 6 ? "border-r-0" : ""} ${isSelected ? "bg-brand-soft/60 sm:bg-brand-soft/40 sm:ring-2 sm:ring-inset sm:ring-brand/40" : ""}`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`mx-auto flex h-7 w-7 items-center justify-center rounded-full text-xs sm:mx-0 sm:h-6 sm:w-6 ${
                        k === todayKey ? "bg-brand font-semibold text-on-brand" : inMonth ? "text-ink" : "text-muted"
                      } ${isSelected && k !== todayKey ? "ring-2 ring-brand sm:ring-0" : ""}`}
                    >
                      {day.getDate()}
                    </span>
                      <div className="hidden items-center gap-1 sm:flex">
                      <button
                        onClick={(e) => { e.stopPropagation(); addOn(day); }}
                        aria-label={`Add task on ${k}`}
                        className="rounded px-1 text-sm text-muted opacity-0 hover:bg-canvas hover:text-ink focus:opacity-100 group-hover:opacity-100"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {att[k] && (
                    <>
                      <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-1 ${dayPlace(att[k]).bar}`} />
                      <div className="mt-0.5 flex justify-center sm:justify-start">
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); cyclePlace(k); }}
                          title={att[k] === "wfh" ? "Home - click to change to Office" : att[k] === "office" ? "Office - click to clear" : dayPlace(att[k]).label}
                          aria-label={`${dayPlace(att[k]).label} on ${k}: click to change`}
                          className={`inline-flex max-w-full cursor-pointer items-center gap-1 rounded px-1 text-[11px] font-medium leading-5 transition hover:brightness-95 active:scale-95 ${dayPlace(att[k]).tint}`}
                        >
                          <span aria-hidden="true">{dayPlace(att[k]).emoji}</span>
                          <span className="hidden truncate sm:inline">{dayPlace(att[k]).label}</span>
                          <span className="sr-only sm:hidden">{dayPlace(att[k]).label}</span>
                        </button>
                      </div>
                    </>
                  )}

                  {/* Phones: one small badge per task: status sign + home/office icon */}
                  {list.length > 0 && (
                    <div className="mt-1 flex flex-wrap justify-center gap-0.5 sm:hidden" aria-label={`${list.length} tasks`}>
                      {list.slice(0, 4).map((t) => (
                        <span key={t.id} title={`${stateOf(t).label} - ${t.title}`} className={`inline-flex items-center gap-px rounded px-0.5 text-[10px] font-bold leading-4 ${stateOf(t).chip}`}>
                          {stateOf(t).sign}
                          {t.place === "office" && <PlaceIcon kind="office" className="h-2.5 w-2.5" />}
                        </span>
                      ))}
                      {list.length > 4 && <span className="text-[9px] leading-none text-muted">+{list.length - 4}</span>}
                    </div>
                  )}

                  {/* Larger screens: task chips in the cell */}
                  <ul className="mt-1 hidden space-y-0.5 sm:block">
                    {list.slice(0, 3).map((t) => (
                      <li key={t.id}>
                        <button
                          onClick={(e) => { e.stopPropagation(); setEditing(t); }}
                          title={t.title}
                          className={`block w-full truncate rounded px-1 py-0.5 text-left text-xs ${stateOf(t).chip} ${t.status === "completed" ? "line-through" : ""}`}
                        >
                          <span className="mr-1 font-semibold" aria-label={stateOf(t).label}>{stateOf(t).sign}</span>
                          {t.place === "office" && <PlaceIcon kind="office" className="mr-1 inline h-3 w-3 align-[-1px]" />}
                          {t.title}
                        </button>
                      </li>
                    ))}
                    {list.length > 3 && <li className="px-1 text-xs text-muted">+{list.length - 3} more</li>}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>

        {view === "calendar" && !loading && !error && Object.keys(byDay).length === 0 && (
          <p className="mt-3 hidden text-center text-sm text-muted sm:block">
            No tasks with a due date this month. Hover a day and press + to add one.
          </p>
        )}
      </main>

      {editing && (
        <TaskForm
          task={editing}
          categories={categories}
          onSave={save}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
