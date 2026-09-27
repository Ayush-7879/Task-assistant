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
