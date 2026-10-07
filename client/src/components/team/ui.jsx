import { useEffect, useState } from "react";
import { STATE } from "../StatePill.jsx";

// Status, priority and timer badges shared by every team screen. Class names are written out in full so Tailwind sees them.
export const STATUS = {
  pending: { label: "To Do", badge: "bg-canvas text-muted ring-1 ring-line", dot: "bg-line-strong" },
  in_progress: { label: "In Progress", badge: "bg-medium-soft text-medium", dot: "bg-medium" },
  review: { label: "Review", badge: "bg-office-soft text-office", dot: "bg-office" },
  completed: { label: "Completed", badge: "bg-low-soft text-low", dot: "bg-low" },
};
export const STATUS_ORDER = ["pending", "in_progress", "review", "completed"];

export const PRIORITY = {
  low: { label: "Low", badge: "bg-low-soft text-low", dot: "bg-low" },
  medium: { label: "Medium", badge: "bg-medium-soft text-medium", dot: "bg-medium" },
  high: { label: "High", badge: "bg-high-soft text-high", dot: "bg-high" },
  urgent: { label: "Urgent", badge: "bg-high text-on-high", dot: "bg-high" },
};

// The clock on a task. These reuse the Start / Hold / End colours: emerald, gold, maroon.
export const TIMER = {
  idle: { label: "Not started", badge: "bg-canvas text-muted ring-1 ring-line" },
  running: { label: "Running", badge: STATE.start.pill },
  hold: { label: "On hold", badge: STATE.hold.pill },
  ended: { label: "Ended", badge: STATE.end.pill },
};

const pill = "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold";

export function StatusBadge({ status }) {
  const s = STATUS[status] || STATUS.pending;
  return (
    <span className={`${pill} ${s.badge}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} aria-hidden="true" />
      {s.label}
    </span>
  );
}

export function PriorityBadge({ priority }) {
  const p = PRIORITY[priority] || PRIORITY.medium;
  return <span className={`${pill} ${p.badge}`}>{p.label}</span>;
}

export function TimerBadge({ state }) {
  const t = TIMER[state] || TIMER.idle;
  return (
    <span className={`${pill} ${t.badge}`}>
      {state === "running" && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-low" aria-hidden="true" />}
      {t.label}
    </span>
  );
}

export const OverdueBadge = () => <span className={`${pill} bg-high-soft text-high`}>Overdue</span>;

// "1 h 05 min", "12 min 30 s", "40 s"
export function fmtDuration(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h) return `${h} h ${String(m).padStart(2, "0")} min`;
  if (m) return `${m} min ${String(s % 60).padStart(2, "0")} s`;
  return `${s} s`;
}

export const fmtWhen = (iso) =>
  iso
    ? new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso))
    : "-";

export const fmtDay = (iso) =>
  iso ? new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short" }).format(new Date(iso)) : "No date";

// A number that goes up once a second while "active" is true (for the running timer).
export function useTick(active) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

// Time spent so far, counting the stretch that is running right now. "receivedAt" is when the data arrived.
export function liveMs(timer, receivedAt, now) {
  return timer.totalMs + (timer.state === "running" ? Math.max(0, now - receivedAt) : 0);
}

// What each role may do. The server checks all of it again; this only decides which buttons to show.
const admin = (role) => role === "leader" || role === "manager"; // a Manager has every Leader power and more
export const can = {
  manageTasks: admin,
  review: (role) => admin(role) || role === "reviewer",
  addMembers: admin,
  manageGoals: admin,
  manageEvents: admin,
  setAccess: (role) => role === "manager", // View / Edit for each person
};

// View-only people can read but not change anything. A Manager always has full access.
// Manager-only powers: rename/delete the project, change roles, remove members, delete tasks. A project with no Manager yet lets its Leader do these.
export const isTop = (team) => team.myRole === "manager" || (team.myRole === "leader" && !team.members.some((m) => m.role === "manager"));

export const readOnly = (member) => Boolean(member) && member.role !== "manager" && member.access === "view";

// The statuses a person may move a task to, mirroring the server rules.
export function moves({ status, role, isAssignee }) {
  if (can.manageTasks(role)) return STATUS_ORDER.filter((s) => s !== status);
  const out = new Set();
  if (can.review(role)) {
    if (status === "review") ["completed", "in_progress"].forEach((s) => out.add(s));
    if (status === "completed") out.add("in_progress");
  }
  if (isAssignee) {
    const own = { pending: ["in_progress", "review"], in_progress: ["pending", "review"], review: ["in_progress"], completed: [] };
    own[status].forEach((s) => out.add(s));
  }
  return STATUS_ORDER.filter((s) => out.has(s));
}

export const card = "rounded-xl border border-line bg-surface p-4 shadow-sm sm:p-5";
export const selectCls =
  "min-h-10 rounded-lg border border-line bg-surface px-3 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20";
export const inputCls =
  "mt-1 min-h-11 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20";
export const btnPrimary = "min-h-10 rounded-lg bg-brand px-4 py-2 text-sm font-medium text-on-brand hover:bg-brand-dark disabled:opacity-60";
export const btnGhost = "min-h-10 rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-canvas disabled:opacity-60";

// ---- Help requests and blockers -------------------------------------------------------------

export const SUPPORT_KIND = {
  help: { label: "Need Help", badge: "bg-brand-soft text-brand-dark" },
  ask: { label: "Ask a Teammate", badge: "bg-home-soft text-home" },
  blocker: { label: "Blocker", badge: "bg-high-soft text-high" },
};

// An "Ask a Teammate" request reads Pending / Accepted; the others read Open / In Progress.
const SUPPORT_STATUS = {
  open: { label: "Open", ask: "Pending", badge: "bg-brand-soft text-brand-dark", dot: "bg-gold" },
  in_progress: { label: "In Progress", ask: "Accepted", badge: "bg-medium-soft text-medium", dot: "bg-medium" },
  resolved: { label: "Resolved", ask: "Resolved", badge: "bg-low-soft text-low", dot: "bg-low" },
};

export function SupportStatusBadge({ status, kind }) {
  const m = SUPPORT_STATUS[status] || SUPPORT_STATUS.open;
  return (
    <span className={`${pill} ${m.badge}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${m.dot}`} aria-hidden="true" />
      {kind === "ask" ? m.ask : m.label}
    </span>
  );
}

export function SupportKindBadge({ kind }) {
  const k = SUPPORT_KIND[kind] || SUPPORT_KIND.help;
  return <span className={`${pill} ${k.badge}`}>{k.label}</span>;
}

// ---- Goal deadlines -------------------------------------------------------------------------

const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

// Close or passed deadlines stand out: gold when 3 days or less are left, crimson when overdue.
export function DeadlineBadge({ state, days }) {
  if (!state || state === "none") return null;
  if (state === "done") return <span className={`${pill} bg-low-soft text-low`}>Done</span>;
  if (state === "overdue") {
    return <span className={`${pill} bg-high-soft text-high`}>{days < 0 ? `Overdue by ${plural(-days, "day")}` : "Overdue today"}</span>;
  }
  if (state === "soon") {
    const text = days <= 0 ? "Due today" : days === 1 ? "Due tomorrow" : `Due in ${plural(days, "day")}`;
    return <span className={`${pill} bg-brand-soft text-brand-dark ring-1 ring-gold/50`}>{text}</span>;
  }
  return <span className={`${pill} bg-canvas text-muted ring-1 ring-line`}>{plural(days, "day")} left</span>;
}

export const MILESTONE = {
  pending: { label: "Pending", badge: "bg-canvas text-muted ring-1 ring-line" },
  in_progress: { label: "In Progress", badge: "bg-medium-soft text-medium" },
  completed: { label: "Completed", badge: "bg-low-soft text-low" },
};

export function ProgressBar({ value, tone = "bg-low", label }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-canvas" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className={`h-full rounded-full transition-all ${tone}`} style={{ width: `${value}%` }} />
    </div>
  );
}
