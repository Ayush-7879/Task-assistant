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

const action = "min-h-10 rounded-md px-3 text-sm sm:min-h-0 sm:px-2 sm:py-1";

export default function TaskCard({ task, onToggle, onEdit, onDelete, onBreakdown, onToggleSubtask }) {
  const [confirming, setConfirming] = useState(false);
  const done = task.status === "completed";
  const overdue = isOverdue(task);
  const isTeam = Boolean(task.team); // team tasks follow the team's rules and are changed on the team page

  return (
    // On phones the action buttons wrap onto their own row under the text; from sm up they sit on the right.
    <li className={`flex flex-wrap items-start gap-x-3 gap-y-1 rounded-xl border border-l-[3px] border-line bg-surface p-3 shadow-sm transition hover:shadow-md sm:p-4 ${STRIPE[task.priority] || ""}`}>
      <label className="-m-2 flex shrink-0 cursor-pointer items-center justify-center p-2">
        <input
          type="checkbox"
          checked={done}
          disabled={isTeam}
          onChange={() => onToggle(task)}
          aria-label={isTeam ? "Team task: update it on the team page" : done ? "Mark as pending" : "Mark as completed"}
          className="h-6 w-6 cursor-pointer rounded border-line accent-brand disabled:cursor-not-allowed disabled:opacity-50 sm:h-5 sm:w-5"
        />
      </label>

      <div className="min-w-0 flex-1">
        <p className={`break-words font-medium ${done ? "text-muted line-through" : "text-ink"}`}>{task.title}</p>
        {task.description && <p className="mt-0.5 line-clamp-2 text-sm text-muted">{task.description}</p>}

        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          <span className={`rounded-full px-2 py-0.5 font-medium capitalize ${PRIORITY[task.priority]}`}>
            {task.priority}
          </span>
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
          {task.status === "in_progress" && (
            <span className="rounded-full bg-brand-soft px-2 py-0.5 font-medium text-brand-dark">In progress</span>
          )}
        </div>

        {task.subtasks?.length > 0 && (
          <ul className="mt-3 space-y-1 border-t border-line pt-2">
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
            Team task - open in team
          </Link>
        ) : confirming ? (
          <>
            <button onClick={() => onDelete(task)} className={`${action} font-medium text-high hover:bg-high-soft`}>
              Delete
            </button>
            <button onClick={() => setConfirming(false)} className={`${action} text-muted hover:bg-canvas`}>
              Keep
            </button>
          </>
        ) : (
          <>
            {!done && (
              <button onClick={() => onBreakdown(task)} className={`${action} text-brand hover:bg-brand-soft`}>
                {task.subtasks?.length > 0 ? "Steps" : "Break down"}
              </button>
            )}
            <button onClick={() => onEdit(task)} className={`${action} text-muted hover:bg-canvas hover:text-ink`}>
              Edit
            </button>
            <button onClick={() => setConfirming(true)} className={`${action} text-muted hover:bg-high-soft hover:text-high`}>
              Delete
            </button>
          </>
        )}
      </div>
    </li>
  );
}
