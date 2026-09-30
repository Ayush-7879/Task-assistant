import { useCallback, useEffect, useMemo, useState } from "react";
import api, { errorMessage } from "../api/axios.js";
import TaskForm from "../components/TaskForm.jsx";
import { useOnTasksChanged } from "../pwa.js";
import { ATTENDANCE } from "../utils/place.js";
import { PlaceIcon, PlaceMark, TONE } from "../components/PlaceMark.jsx";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const chip = {
  high: "bg-high-soft text-high",
  medium: "bg-medium-soft text-medium",
  low: "bg-low-soft text-low",
};
const dot = { high: "bg-high", medium: "bg-medium", low: "bg-low" };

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

// What the dropdown can show: the month grid, or one of three separate task lists.
const LISTS = [
  { id: "calendar", label: "Calendar (all tasks)" },
  { id: "upcoming", label: "Upcoming", hint: "Not finished and due from now on, earliest first.", empty: "Nothing is coming up." },
  { id: "pending", label: "Pending", hint: "Tasks that are still to do, earliest date first.", empty: "Nothing is pending." },
  { id: "completed", label: "Completed", hint: "Every task you have finished, newest first.", empty: "No completed tasks yet." },
  { id: "previous", label: "Previous", hint: "Every task whose date has passed, newest first.", empty: "No previous tasks." },
];

const dateTimeOf = (iso) =>
  new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso));

const timeOf = (iso) => new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date(iso));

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
  const [show, setShow] = useState("calendar"); // what the dropdown has chosen
  const view = show === "calendar" ? "calendar" : "tasks";
  const [all, setAll] = useState(null); // every task, for the separate lists
  const [att, setAtt] = useState({}); // attendance by day: { "2026-10-01": "office" | "wfh" }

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

  const loadAll = useCallback(async () => {
    if (view === "calendar") return;
    setError("");
    try {
      const { data } = await api.get("/tasks");
      setAll(data);
    } catch (err) {
      setError(errorMessage(err));
      setAll((a) => a ?? []);
    }
  }, [view]);

  // Pending: not finished yet. Completed: finished. Previous: the date has passed, finished or not.
  const lists = useMemo(() => {
    const tasks = all || [];
    const time = (v) => (v ? new Date(v).getTime() : 0);
    const nowMs = Date.now();
    return {
      upcoming: tasks.filter((t) => t.status !== "completed" && t.dueAt && time(t.dueAt) >= nowMs).sort((a, b) => time(a.dueAt) - time(b.dueAt)),
      pending: tasks.filter((t) => t.status !== "completed").sort((a, b) => (time(a.dueAt) || Infinity) - (time(b.dueAt) || Infinity)),
      completed: tasks.filter((t) => t.status === "completed").sort((a, b) => time(b.completedAt || b.dueAt) - time(a.completedAt || a.dueAt)),
      previous: tasks.filter((t) => t.dueAt && time(t.dueAt) < nowMs).sort((a, b) => time(b.dueAt) - time(a.dueAt)),
    };
  }, [all]);

  const reload = useCallback(() => { load(); loadAll(); }, [load, loadAll]);

  // Attendance for the days the grid shows.
  useEffect(() => {
    api
      .get("/attendance", { params: { from: key(grid[0]), to: key(grid[41]) } })
      .then(({ data }) => setAtt(Object.fromEntries(data.map((r) => [r.date, r.mode]))))
      .catch(() => {});
  }, [grid]);

  // Tap the same button again to clear the day.
  const markDay = async (day, mode) => {
    const before = att[day];
    const next = before === mode ? null : mode;
    setAtt((a) => {
      const copy = { ...a };
      if (next) copy[day] = next;
      else delete copy[day];
      return copy;
    });
    try {
      if (next) await api.put(`/attendance/${day}`, { mode: next });
      else await api.delete(`/attendance/${day}`);
    } catch (err) {
      setAtt((a) => {
        const copy = { ...a };
        if (before) copy[day] = before;
        else delete copy[day];
        return copy;
      });
      setError(errorMessage(err));
    }
  };

  // How many office and home days in the month being shown.
  const monthCount = useMemo(() => {
    const prefix = `${cursor.year}-${String(cursor.month + 1).padStart(2, "0")}-`;
    const days = Object.entries(att).filter(([d]) => d.startsWith(prefix));
    return { office: days.filter(([, m]) => m === "office").length, wfh: days.filter(([, m]) => m === "wfh").length };
  }, [att, cursor]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadAll(); }, [loadAll]);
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

  const selectedDate = fromKey(selected);
  const selectedList = byDay[selected] || [];
  const selectedLabel = new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long" }).format(selectedDate);

  const navBtn = "flex h-11 min-w-11 items-center justify-center rounded-lg border border-line bg-surface px-3 text-sm hover:bg-canvas sm:h-auto sm:min-w-0 sm:py-2";

  return (
    <div>
      <main className="mx-auto max-w-5xl px-4 py-4 sm:py-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-semibold text-ink sm:text-2xl">
            {view === "calendar" ? monthLabel : LISTS.find((l) => l.id === show).label}
          </h1>
          <div className={view === "calendar" ? "flex gap-2" : "hidden"}>
            <button onClick={() => step(-1)} aria-label="Previous month" className={navBtn}>‹</button>
            <button onClick={goToday} className={navBtn}>Today</button>
            <button onClick={() => step(1)} aria-label="Next month" className={navBtn}>›</button>
          </div>
        </div>

        {error && (
          <p role="alert" className="mt-4 flex items-center justify-between rounded-lg bg-high-soft px-3 py-2 text-sm text-high">
            {error}
            <button onClick={reload} className="min-h-10 px-2 font-medium underline">Retry</button>
          </p>
        )}

        <div className="mt-3 flex items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-sm font-medium text-muted">
            <span className="hidden sm:inline">Show</span>
            <select
              value={show}
              onChange={(e) => setShow(e.target.value)}
              aria-label="Show"
              className="min-h-10 rounded-lg border border-line bg-surface px-3 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
            >
              {LISTS.map((l) => (
                <option key={l.id} value={l.id}>{l.label}</option>
              ))}
            </select>
          </label>
        </div>

        {view === "calendar" && (
          <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
            <span className="flex items-center gap-1.5">
              <span className="rounded bg-low-soft px-1.5 py-0.5 font-medium text-low">✓ Completed</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="rounded bg-medium-soft px-1.5 py-0.5 font-medium text-medium">Pending</span>
              <span>(coloured by priority)</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="flex items-center gap-1"><PlaceMark place="home" /> Home task</span>
              <span className="flex items-center gap-1"><PlaceMark place="office" /> Office task</span>
            </span>
          </p>
        )}

        {/* Attendance for the day that is selected */}
        {view === "calendar" && (() => {
          const marked = monthCount.office + monthCount.wfh;
          return (
            <section className="mt-3 rounded-xl border border-line bg-surface p-3 shadow-sm sm:p-4" aria-label="Attendance">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
                <h2 className="text-sm font-semibold text-ink">Attendance</h2>
                <p className="text-xs text-muted">{selectedLabel}</p>
              </div>

              <div className="mt-2 grid grid-cols-2 gap-2">
                {Object.entries(ATTENDANCE).map(([mode, info]) => {
                  const on = att[selected] === mode;
                  const tone = TONE[info.kind];
                  return (
                    <button
                      key={mode}
                      onClick={() => markDay(selected, mode)}
                      aria-pressed={on}
                      className={`flex min-h-14 items-center gap-3 rounded-xl border px-3 py-2 text-left transition ${
                        on ? `${tone.solid} ${tone.border} text-on-brand shadow-sm` : `border-line bg-surface text-ink ${tone.hover}`
                      }`}
                    >
                      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${on ? "bg-white/25" : `${tone.soft} ${tone.fg}`}`}>
                        <PlaceIcon kind={info.kind} className="h-5 w-5" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold leading-tight">{info.label}</span>
                        <span className={`block truncate text-xs ${on ? "opacity-90" : "text-muted"}`}>{on ? "Tap to clear" : info.sub}</span>
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* This month at a glance */}
              <div className="mt-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-ink">{monthLabel}</span>
                  <span className="text-muted">{marked ? `${marked} ${marked === 1 ? "day" : "days"} marked` : "No days marked yet"}</span>
                </div>
                <div className="mt-1.5 flex h-2 overflow-hidden rounded-full bg-canvas" role="img" aria-label={`${monthCount.office} office days, ${monthCount.wfh} work from home days`}>
                  {monthCount.office > 0 && <span className={`${TONE.office.solid}`} style={{ width: `${(monthCount.office / marked) * 100}%` }} />}
                  {monthCount.wfh > 0 && <span className={`${TONE.home.solid}`} style={{ width: `${(monthCount.wfh / marked) * 100}%` }} />}
                </div>
                <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                  <span className={`flex items-center gap-1.5 font-medium ${TONE.office.fg}`}>
                    <PlaceIcon kind="office" className="h-3.5 w-3.5" /> {monthCount.office} office
                  </span>
                  <span className={`flex items-center gap-1.5 font-medium ${TONE.home.fg}`}>
                    <PlaceIcon kind="home" className="h-3.5 w-3.5" /> {monthCount.wfh} work from home
                  </span>
                </div>
              </div>
            </section>
          );
        })()}

        {view === "tasks" && (() => {
          const current = LISTS.find((l) => l.id === show);
          const items = lists[show];
          return (
            <section className="mt-3 rounded-xl border border-line bg-surface p-3 shadow-sm sm:p-4" aria-label={current.label}>
              <p className="text-xs text-muted">{current.hint}{all ? ` ${items.length} ${items.length === 1 ? "task" : "tasks"}.` : ""}</p>

              {all === null && <p className="py-10 text-center text-sm text-muted">Loading tasks...</p>}
              {all && items.length === 0 && !error && (
                <p className="mt-2 rounded-xl border border-dashed border-line py-8 text-center text-sm text-muted">{current.empty}</p>
              )}
              {items.length > 0 && (
                <ul className="mt-2 divide-y divide-line">
                  {items.map((t) => {
                    const isDone = t.status === "completed";
                    const late = !isDone && t.dueAt && new Date(t.dueAt) < now;
                    return (
                      <li key={t.id}>
                        <button onClick={() => setEditing(t)} className="flex w-full items-start gap-3 rounded-lg px-1 py-2.5 text-left hover:bg-canvas">
                          <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${dot[t.priority] || dot.medium}`} />
                          <span className="min-w-0 flex-1">
                            <span className={`block break-words text-sm font-medium ${isDone ? "text-muted line-through" : "text-ink"}`}>
                              <PlaceMark place={t.place} className="mr-1.5" />
                              {t.title}
                            </span>
                            <span className="mt-0.5 block text-xs text-muted">
                              {t.dueAt ? `Due ${dateTimeOf(t.dueAt)}` : "No due date"}
                              {t.category ? ` · ${t.category.name}` : ""}
                            </span>
                            {isDone && t.completedAt && <span className="mt-0.5 block text-xs text-low">Completed {dateTimeOf(t.completedAt)}</span>}
                          </span>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
                              isDone ? "bg-low-soft text-low" : late ? "bg-high-soft text-high" : "bg-medium-soft text-medium"
                            }`}
                          >
                            {isDone ? "Done" : late ? "Overdue" : "Pending"}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })()}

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
                  onClick={() => setSelected(k)}
                  className={`group relative min-h-14 cursor-pointer border-b border-r border-line p-1 sm:min-h-28 sm:cursor-default ${
                    inMonth ? "" : "bg-canvas/60"
                  } ${i % 7 === 6 ? "border-r-0" : ""} ${isSelected ? "bg-brand-soft/60 sm:bg-brand-soft/40 sm:ring-2 sm:ring-inset sm:ring-brand/40" : ""}`}
                >
                  {att[k] && <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-1 ${TONE[ATTENDANCE[att[k]].kind].solid}`} />}
                  <div className="flex items-center justify-between">
                    <span
                      className={`mx-auto flex h-7 w-7 items-center justify-center rounded-full text-xs sm:mx-0 sm:h-6 sm:w-6 ${
                        k === todayKey ? "bg-brand font-semibold text-on-brand" : inMonth ? "text-ink" : "text-muted"
                      } ${isSelected && k !== todayKey ? "ring-2 ring-brand sm:ring-0" : ""}`}
                    >
                      {day.getDate()}
                    </span>
                    <div className="hidden items-center gap-1 sm:flex">
                      {att[k] && (
                        <span
                          title={ATTENDANCE[att[k]].label}
                          aria-label={ATTENDANCE[att[k]].label}
                          className={`flex h-5 w-5 items-center justify-center rounded-md ${TONE[ATTENDANCE[att[k]].kind].soft} ${TONE[ATTENDANCE[att[k]].kind].fg}`}
                        >
                          <PlaceIcon kind={ATTENDANCE[att[k]].kind} className="h-3.5 w-3.5" />
                        </span>
                      )}
                      <button
                        onClick={(e) => { e.stopPropagation(); addOn(day); }}
                        aria-label={`Add task on ${k}`}
                        className="rounded px-1 text-sm text-muted opacity-0 hover:bg-canvas hover:text-ink focus:opacity-100 group-hover:opacity-100"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {/* Phones: attendance sign under the date */}
                  {att[k] && (
                    <div className={`mt-0.5 flex justify-center sm:hidden ${TONE[ATTENDANCE[att[k]].kind].fg}`} aria-label={ATTENDANCE[att[k]].label}>
                      <PlaceIcon kind={ATTENDANCE[att[k]].kind} className="h-3.5 w-3.5" />
                    </div>
                  )}

                  {/* Phones: small priority dots. The full list is in the agenda below. */}
                  {list.length > 0 && (
                    <div className="mt-1 flex flex-wrap justify-center gap-0.5 sm:hidden" aria-label={`${list.length} tasks`}>
                      {list.slice(0, 3).map((t) => (
                        <span key={t.id} className={`h-1.5 w-1.5 rounded-full ${t.status === "completed" ? "bg-low" : dot[t.priority] || dot.medium}`} />
                      ))}
                      {list.length > 3 && <span className="text-[9px] leading-none text-muted">+{list.length - 3}</span>}
                    </div>
                  )}

                  {/* Larger screens: task chips in the cell */}
                  <ul className="mt-1 hidden space-y-0.5 sm:block">
                    {list.slice(0, 3).map((t) => (
                      <li key={t.id}>
                        <button
                          onClick={(e) => { e.stopPropagation(); setEditing(t); }}
                          title={t.title}
                          className={`block w-full truncate rounded px-1 py-0.5 text-left text-xs ${
                            t.status === "completed" ? "bg-low-soft text-low" : chip[t.priority] || chip.medium
                          }`}
                        >
                          {t.status === "completed" ? "✓ " : ""}
                          <PlaceIcon kind={t.place || "home"} className="mr-1 inline h-3 w-3 align-[-1px]" />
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

        {/* Phones: agenda for the selected day */}
        <section className={view === "calendar" ? "mt-4 sm:hidden" : "hidden"} aria-label={`Tasks on ${selectedLabel}`}>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink">{selectedLabel}</h2>
            <button
              onClick={() => addOn(selectedDate)}
              className="min-h-10 rounded-lg bg-ink px-4 text-sm font-medium text-on-ink active:bg-brand"
            >
              Add task
            </button>
          </div>
          {selectedList.length === 0 ? (
            <p className="mt-2 rounded-xl border border-dashed border-line py-6 text-center text-sm text-muted">
              Nothing due this day.
            </p>
          ) : (
            <ul className="mt-2 space-y-2">
              {selectedList.map((t) => (
                <li key={t.id}>
                  <button
                    onClick={() => setEditing(t)}
                    className="flex w-full items-start gap-3 rounded-xl border border-line bg-surface shadow-sm p-3 text-left"
                  >
                    <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${t.status === "completed" ? "bg-low" : dot[t.priority] || dot.medium}`} />
                    <span className="min-w-0 flex-1">
                      <span className={`block break-words text-sm font-medium ${t.status === "completed" ? "text-muted line-through" : "text-ink"}`}>
                        <PlaceMark place={t.place} className="mr-1.5" />
                        {t.title}
                      </span>
                      <span className="mt-0.5 block text-xs text-muted">
                        {timeOf(t.dueAt)}
                        {t.category ? ` · ${t.category.name}` : ""}
                      </span>
                    </span>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${t.status === "completed" ? "bg-low-soft text-low" : "bg-medium-soft text-medium"}`}>
                      {t.status === "completed" ? "✓ Completed" : "Pending"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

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
