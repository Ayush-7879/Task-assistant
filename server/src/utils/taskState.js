// The state of a task in the team view: Start, Hold, End or Overdue (or "not started" before anything is done).
// End wins, then Overdue, then Hold, then Start.
export function taskState(t, now = new Date()) {
  if (t.status === "completed") return "end";
  if (t.dueAt && new Date(t.dueAt) < now) return "overdue";
  if (t.heldAt) return "hold";
  if (t.status === "in_progress" || t.startedAt) return "start";
  return "notstarted";
}

export const TASK_STATES = ["start", "hold", "end", "overdue", "notstarted"];
