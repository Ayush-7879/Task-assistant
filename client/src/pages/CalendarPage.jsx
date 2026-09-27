import { useCallback, useEffect, useMemo, useState } from "react";
import api, { errorMessage } from "../api/axios.js";
import TaskForm from "../components/TaskForm.jsx";
import { useOnTasksChanged } from "../pwa.js";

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

  useEffect(() => { load(); }, [load]);
  useOnTasksChanged(load);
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
    load();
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
          <h1 className="text-xl font-semibold text-ink sm:text-2xl">{monthLabel}</h1>
          <div className="flex gap-2">
            <button onClick={() => step(-1)} aria-label="Previous month" className={navBtn}>‹</button>
            <button onClick={goToday} className={navBtn}>Today</button>
            <button onClick={() => step(1)} aria-label="Next month" className={navBtn}>›</button>
          </div>
        </div>

        {error && (
          <p role="alert" className="mt-4 flex items-center justify-between rounded-lg bg-high-soft px-3 py-2 text-sm text-high">
            {error}
            <button onClick={load} className="min-h-10 px-2 font-medium underline">Retry</button>
          </p>
        )}

        <div className={`mt-3 overflow-hidden rounded-xl border border-line bg-surface shadow-sm sm:mt-4 ${loading ? "opacity-70" : ""}`}>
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
                  className={`group min-h-14 cursor-pointer border-b border-r border-line p-1 sm:min-h-28 sm:cursor-default ${
                    inMonth ? "" : "bg-canvas/60"
                  } ${i % 7 === 6 ? "border-r-0" : ""} ${isSelected ? "bg-brand-soft/60 sm:bg-transparent" : ""}`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`mx-auto flex h-7 w-7 items-center justify-center rounded-full text-xs sm:mx-0 sm:h-6 sm:w-6 ${
                        k === todayKey ? "bg-brand font-semibold text-on-brand" : inMonth ? "text-ink" : "text-muted"
                      } ${isSelected && k !== todayKey ? "ring-2 ring-brand sm:ring-0" : ""}`}
                    >
                      {day.getDate()}
                    </span>
                    <button
                      onClick={(e) => { e.stopPropagation(); addOn(day); }}
                      aria-label={`Add task on ${k}`}
                      className="hidden rounded px-1 text-sm text-muted opacity-0 hover:bg-canvas hover:text-ink focus:opacity-100 group-hover:opacity-100 sm:block"
                    >
                      +
                    </button>
                  </div>

                  {/* Phones: small priority dots. The full list is in the agenda below. */}
                  {list.length > 0 && (
                    <div className="mt-1 flex flex-wrap justify-center gap-0.5 sm:hidden" aria-label={`${list.length} tasks`}>
                      {list.slice(0, 3).map((t) => (
                        <span key={t.id} className={`h-1.5 w-1.5 rounded-full ${dot[t.priority] || dot.medium} ${t.status === "completed" ? "opacity-40" : ""}`} />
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
                          className={`block w-full truncate rounded px-1 py-0.5 text-left text-xs ${chip[t.priority] || chip.medium} ${
                            t.status === "completed" ? "line-through opacity-60" : ""
                          }`}
                        >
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
        <section className="mt-4 sm:hidden" aria-label={`Tasks on ${selectedLabel}`}>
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
                    <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${dot[t.priority] || dot.medium}`} />
                    <span className="min-w-0 flex-1">
                      <span className={`block break-words text-sm font-medium ${t.status === "completed" ? "text-muted line-through" : "text-ink"}`}>
                        {t.title}
                      </span>
                      <span className="mt-0.5 block text-xs text-muted">
                        {timeOf(t.dueAt)}
                        {t.category ? ` · ${t.category.name}` : ""}
                        {t.status === "completed" ? " · Done" : ""}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {!loading && !error && tasks.length === 0 && (
          <p className="mt-3 hidden text-center text-sm text-muted sm:block">
            No tasks with a due date this month. Hover a day and press + to add one.
          </p>
        )}
        <p className="mt-3 text-xs text-muted">Only tasks with a due date appear here. Times are shown in your local time zone.</p>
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
