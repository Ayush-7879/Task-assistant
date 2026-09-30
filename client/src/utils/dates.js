// ISO string -> value for <input type="datetime-local"> in the user's local time.
export function toInputValue(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// datetime-local value -> ISO (UTC) string, or null when empty.
export function fromInputValue(value) {
  return value ? new Date(value).toISOString() : null;
}

export function formatDue(iso) {
  if (!iso) return "No due date";
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

export const isOverdue = (task) =>
  task.status !== "completed" && task.dueAt && new Date(task.dueAt) < new Date();

// A step inside a task: late when it is not ticked and its day has passed. A step planned for
// earlier today is not late yet, so a fresh plan does not turn red hour by hour.
export function isStepOverdue(step) {
  if (step.done || !step.dueAt) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return new Date(step.dueAt) < today;
}
