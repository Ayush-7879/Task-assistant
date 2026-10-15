import { useState } from "react";
import { Link } from "react-router-dom";
import { formatDue, isOverdue, isStepOverdue } from "../utils/dates.js";

const PRIORITY = {
  high: "bg-high-soft text-high",
  medium: "bg-medium-soft text-medium",
  low: "bg-low-soft text-low",
  urgent: "bg-high text-on-high",
};

// Thin coloured edge on the left of each task card.
const STRIPE = { urgent: "border-l-high", high: "border-l-high", medium: "border-l-medium", low: "border-l-low" };

const STATUS_LABEL = { pending: "To do", in_progress: "In progress", review: "In review", completed: "Completed" };

const action = "min-h-10 rounded-md px-3 text-sm sm:min-h-0 sm:px-2 sm:py-1";

export default function TaskCard({ task, onToggle, onEdit, onDelete, onBreakdown, onToggleSubtask, selected = false, onSelect }) {
  const done = task.status === "completed";
  const held = !done && Boolean(task.heldAt) && !task.team; // on hold: shown with a pause sign until it is reopened
  const overdue = isOverdue(task) && !held;
  const isTeam = Boolean(task.team); // team tasks follow the team's rules and are changed on the team page
  const [open, setOpen] = useState(false); // click the task to see everything about it

  const toggleOpen = () => {
    if (window.getSelection?.().toString()) return; // the user is selecting text, not clicking
    setOpen((v) => !v);
  };
  const onKey = (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setOpen((v) => !v);
    }
  };

  const details = [
    ["Status", STATUS_LABEL[task.status] || task.status],
    ["Priority", task.priority ? task.priority[0].toUpperCase() + task.priority.slice(1) : null],
    ["Category", task.category?.name],
    ["Due", task.dueAt ? formatDue(task.dueAt) : "No due date"],
    ["Reminder", task.dueAt && task.remindBefore != null ? (task.remindBefore === 0 ? "At the due time" : `${task.remindBefore} min before`) : null],
    ["Estimated time", task.estimatedMinutes ? `${task.estimatedMinutes} min` : null],
    ["Started", task.startedAt ? formatDue(task.startedAt) : null],
    ["Completed", task.completedAt ? formatDue(task.completedAt) : null],
    ["Created", task.createdAt ? formatDue(task.createdAt) : null],
    ["Added by", task.createdVia === "ai" ? "AI assistant" : null],
  ].filter(([, v]) => v);

  return (
    // On phones the action buttons wrap onto their own row under the text; from sm up they sit on the right.
    <li className={`flex min-w-0 max-w-full flex-wrap items-start gap-x-3 gap-y-1 overflow-hidden rounded-xl border border-l-[3px] border-line bg-surface p-3 shadow-sm transition hover:shadow-md sm:p-4 ${STRIPE[task.priority] || ""} ${selected ? "bg-brand-soft/40 ring-2 ring-brand/40" : ""}`}>
      {onSelect && (
        <label className="-m-2 flex shrink-0 cursor-pointer items-center justify-center p-2" title="Select this task">
          <input
            type="checkbox"
            checked={selected}
            onChange={() => onSelect(task.id)}
            aria-label={`Select task: ${task.title}`}
            className="h-5 w-5 cursor-pointer rounded accent-brand"
          />
        </label>
      )}
      {!onSelect && (
      <span className="-m-2 flex shrink-0 items-center justify-center p-2">
        <button
          type="button"
          role="checkbox"
          aria-checked={done ? true : held ? "mixed" : false}
          disabled={isTeam}
          onClick={() => onToggle(task)}
          title={isTeam ? "Project task: update it on the project page" : done ? "Completed - click to put on hold" : held ? "On hold - click to reopen" : "Click to mark as completed"}
          aria-label={isTeam ? "Project task: update it on the project page" : done ? "Completed. Click to put on hold" : held ? "On hold. Click to reopen" : "Mark as completed"}
          className={`flex h-6 w-6 items-center justify-center rounded border-2 transition active:scale-90 disabled:cursor-not-allowed disabled:opacity-50 sm:h-5 sm:w-5 ${
            done ? "border-brand bg-brand text-on-brand" : held ? "border-gold bg-gold/20 text-gold" : "border-line-strong bg-surface hover:border-brand"
          }`}
        >
          {done && (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7" /></svg>
          )}
          {held && (
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
          )}
        </button>
      </span>
      )}

      <div className="min-w-0 flex-1 cursor-pointer" onClick={toggleOpen}>
        <div className="flex items-start justify-between gap-2">
          <p
            role="button"
            tabIndex={0}
            aria-expanded={open}
            onKeyDown={onKey}
            title={open ? "Hide details" : "Show details"}
            className={`break-words font-medium ${done ? "text-muted line-through" : "text-ink"}`}
          >
            {task.title}
          </p>
          <svg className={`mt-1 h-4 w-4 shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M6 9l6 6 6-6" />
          </svg>
        </div>
        {task.description && <p className={open ? "mt-0.5 whitespace-pre-wrap break-words text-sm text-muted" : "mt-0.5 line-clamp-2 text-sm text-muted"}>{task.description}</p>}

        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          <span className={`rounded-full px-2 py-0.5 font-medium capitalize ${PRIORITY[task.priority]}`}>
            {task.priority}
          </span>
          {task.seriesId && task.repeat !== "none" && (
            <span className="rounded-full bg-brand-soft px-2 py-0.5 font-medium text-brand-dark">Repeats {task.repeat === "weekdays" ? "Mon-Fri" : task.repeat}</span>
          )}
          {task.category && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-2 py-0.5 text-muted">
              <span className="h-2 w-2 rounded-full" style={{ background: task.category.color }} />
              {task.category.name}
            </span>
          )}
          <span className={overdue ? "font-medium text-high" : "text-muted"}>
            {overdue ? "Overdue: " : ""}
            {formatDue(task.dueAt)}
          </span>
          {held && <span className="rounded-full bg-gold/20 px-2 py-0.5 font-medium text-ink">On hold</span>}
          {task.status === "in_progress" && (
            <span className="rounded-full bg-brand-soft px-2 py-0.5 font-medium text-brand-dark">In progress</span>
          )}
        </div>

        {open && (
          <dl
            className="mt-3 grid gap-2 rounded-xl border border-line bg-canvas/60 p-2.5 text-sm [grid-template-columns:repeat(auto-fill,minmax(8.5rem,1fr))]"
            onClick={(e) => e.stopPropagation()}
          >
            {details.map(([label, value]) => (
              <div key={label} className="min-w-0 rounded-lg bg-surface px-3 py-2 shadow-[0_1px_0_rgba(0,0,0,0.03)] ring-1 ring-line/70">
                <dt className="text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">{label}</dt>
                <dd className={`mt-0.5 break-words font-semibold ${label === "Due" && overdue ? "text-high" : "text-ink"}`}>{value}</dd>
              </div>
            ))}
          </dl>
        )}

        {task.subtasks?.length > 0 && (
          <ul className="mt-3 space-y-1 border-t border-line pt-2" onClick={(e) => e.stopPropagation()}>
            {task.subtasks.map((st, i) => (
              <li key={i}>
                <label className="flex min-h-8 cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={st.done}
                    onChange={() => onToggleSubtask(task, i)}
                    className="h-5 w-5 accent-brand sm:h-4 sm:w-4"
                  />
                  <span className={st.done ? "text-muted line-through" : "text-ink"}>{st.title}</span>
                </label>
                {(st.startedAt || st.completedAt) && (
                  <div className="mb-1 ml-7 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted sm:ml-6">
                    {st.startedAt && <span className="font-medium text-low">Started: {formatDue(st.startedAt)}</span>}
                    {st.heldAt && !st.done && <span className="font-medium text-brand">On hold since {formatDue(st.heldAt)}</span>}
                    {st.completedAt && <span className="font-medium text-ended">Ended: {formatDue(st.completedAt)}</span>}
                  </div>
                )}
                {(st.dueAt || st.estimatedMinutes) && (
                  <div className="mb-1 ml-7 flex flex-wrap items-center gap-2 text-xs text-muted sm:ml-6">
                    <span className={`rounded-full px-2 py-0.5 font-medium capitalize ${PRIORITY[st.priority] || PRIORITY.medium}`}>
                      {st.priority || "medium"}
                    </span>
                    {st.dueAt && (
                      <span className={isStepOverdue(st) ? "font-medium text-high" : ""}>
                        {isStepOverdue(st) ? "Overdue: " : ""}
                        {formatDue(st.dueAt)}
                      </span>
                    )}
                    {st.estimatedMinutes && <span>{st.estimatedMinutes} min</span>}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex w-full shrink-0 items-center justify-end gap-1 border-t border-line pt-1 text-sm sm:w-auto sm:border-0 sm:pt-0">
        {isTeam ? (
          <Link to={`/teams/${task.team}?task=${task.id}`} className={`${action} font-medium text-brand hover:bg-brand-soft`}>
            Project task - open in project
          </Link>
        ) : (
          <>
            {!done && (
              <button onClick={() => onBreakdown(task)} className={`${action} text-brand hover:bg-brand-soft`}>
                {task.subtasks?.length > 0 ? "Steps" : "Break down"}
              </button>
            )}
            <button onClick={() => onEdit(task)} className={`${action} text-brand hover:bg-brand-soft`}>
              Edit
            </button>
            <button onClick={() => onDelete(task)} className={`${action} text-muted hover:bg-high-soft hover:text-high`}>
              Delete
            </button>
          </>
        )}
      </div>
    </li>
  );
}
