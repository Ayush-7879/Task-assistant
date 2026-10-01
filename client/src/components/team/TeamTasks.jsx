import { useCallback, useEffect, useRef, useState } from "react";
import api, { errorMessage } from "../../api/axios.js";
import { RoleBadge } from "../StatePill.jsx";
import { formatDue } from "../../utils/dates.js";
import { OverdueBadge, PRIORITY, PriorityBadge, STATUS, STATUS_ORDER, StatusBadge, TimerBadge, card, fmtDuration, selectCls } from "./ui.jsx";

const DUE = [
  ["", "Any due date"],
  ["overdue", "Overdue"],
  ["today", "Due today"],
  ["tomorrow", "Due tomorrow"],
  ["upcoming", "Upcoming"],
  ["none", "No due date"],
];

export function TaskRow({ t, onOpen }) {
  const timerOn = t.timer.state !== "idle";
  return (
    <li>
      <button onClick={() => onOpen(t.id)} className="w-full rounded-xl border border-line bg-surface p-3 text-left shadow-sm transition hover:shadow-md">
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
          <p className={`min-w-0 flex-1 basis-48 break-words text-sm font-medium ${t.status === "completed" ? "text-muted line-through" : "text-ink"}`}>{t.title}</p>
          <div className="flex flex-wrap items-center gap-1.5">
            {t.overdue && <OverdueBadge />}
            <PriorityBadge priority={t.priority} />
            <StatusBadge status={t.status} />
          </div>
        </div>
        <div className="mt-2 grid gap-x-4 gap-y-1 text-xs text-muted sm:grid-cols-2">
          <span className="flex flex-wrap items-center gap-1.5">
            Created by <b className="font-medium text-ink">{t.createdBy?.name}</b>
            <RoleBadge role={t.createdBy?.role} title={t.createdBy?.title} />
          </span>
          <span className="flex flex-wrap items-center gap-1.5">
            Responsible <b className="font-medium text-ink">{t.assignee?.name}</b>
            <RoleBadge role={t.assignee?.role} title={t.assignee?.title} />
          </span>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
          <span className={t.overdue ? "font-medium text-high" : ""}>{t.dueAt ? `${t.overdue ? "Overdue: " : "Due "}${formatDue(t.dueAt)}` : "No due date"}</span>
          {timerOn && (
            <span className="flex items-center gap-1.5">
              <TimerBadge state={t.timer.state} />
              {fmtDuration(t.timer.totalMs)}
            </span>
          )}
          {t.goal && <span>Goal: {t.goal.title}</span>}
          {t.attachments > 0 && <span>{t.attachments} file{t.attachments === 1 ? "" : "s"}</span>}
          {t.comments > 0 && <span>{t.comments} comment{t.comments === 1 ? "" : "s"}</span>}
        </div>
      </button>
    </li>
  );
}

// The Tasks tab: filters on top, the list below. Clicking a task opens its details.
export default function TeamTasks({ team, version, onOpen, initialAssignee = "" }) {
  const [filters, setFilters] = useState({ assignee: initialAssignee, status: "", priority: "", due: "" });
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const latest = useRef(0);

  const load = useCallback(async () => {
    const mine = ++latest.current; // only the newest answer may fill the list
    try {
      const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
      const { data } = await api.get(`/teams/${team.id}/tasks`, { params });
      if (mine !== latest.current) return;
      setError("");
      setData(data);
    } catch (err) {
      if (mine !== latest.current) return;
      setError(errorMessage(err));
      setData((d) => d ?? { total: 0, tasks: [] });
    }
  }, [team.id, filters]);

  useEffect(() => { load(); }, [load, version]);

  const set = (e) => setFilters({ ...filters, [e.target.name]: e.target.value });
  const active = Object.values(filters).some(Boolean);

  return (
    <section className={card} aria-label="Tasks">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <select name="assignee" value={filters.assignee} onChange={set} className={selectCls} aria-label="Filter by assignee">
          <option value="">Everyone</option>
          {team.members.map((m) => (
            <option key={m.userId} value={m.userId}>{m.name}{m.isMe ? " (you)" : ""}</option>
          ))}
        </select>
        <select name="status" value={filters.status} onChange={set} className={selectCls} aria-label="Filter by status">
          <option value="">Any status</option>
          {STATUS_ORDER.map((s) => (
            <option key={s} value={s}>{STATUS[s].label}</option>
          ))}
        </select>
        <select name="priority" value={filters.priority} onChange={set} className={selectCls} aria-label="Filter by priority">
          <option value="">Any priority</option>
          {Object.entries(PRIORITY).map(([id, p]) => (
            <option key={id} value={id}>{p.label}</option>
          ))}
        </select>
        <select name="due" value={filters.due} onChange={set} className={selectCls} aria-label="Filter by due date">
          {DUE.map(([id, label]) => (
            <option key={id} value={id}>{label}</option>
          ))}
        </select>
      </div>
      {active && (
        <button onClick={() => setFilters({ assignee: "", status: "", priority: "", due: "" })} className="mt-2 text-xs font-medium text-brand underline">
          Clear filters
        </button>
      )}

      {error && <p role="alert" className="mt-3 rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}
      {data === null && <p className="py-8 text-center text-sm text-muted">Loading tasks...</p>}
      {data && data.tasks.length === 0 && !error && (
        <p className="mt-3 rounded-xl border border-dashed border-line py-8 text-center text-sm text-muted">
          {active ? "No tasks match these filters." : "No tasks yet. Use + Create Task to add the first one."}
        </p>
      )}
      {data && data.tasks.length > 0 && (
        <>
          <p className="mt-3 text-xs text-muted">{data.total} {data.total === 1 ? "task" : "tasks"}</p>
          <ul className="mt-2 space-y-2">
            {data.tasks.map((t) => (
              <TaskRow key={t.id} t={t} onOpen={onOpen} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
