import Task from "../models/Task.js";
import User from "../models/User.js";
import { isValidTimeZone } from "../utils/time.js";
import { taskScope, scoped } from "../utils/companyScope.js";
import { localDate, addDays, weekdayName } from "../utils/localDate.js";

// Phase 9: smart recommendations. Plain rules over the user's own tasks, so they are instant,
// free, and never touch the AI rate limit.

const DAY = 86400000;

async function userTimeZone(userId) {
  const user = await User.findById(userId).select("timezone");
  return user && isValidTimeZone(user.timezone) ? user.timezone : "UTC";
}

const brief = (t) => ({ id: String(t._id), title: t.title, priority: t.priority, dueAt: t.dueAt ? t.dueAt.toISOString() : null });
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Higher score = do it sooner.
function score(t, now, today, tz) {
  const why = [];
  let s = 0;
  if (t.dueAt && t.dueAt < now) {
    const days = Math.min(10, Math.floor((now - t.dueAt) / DAY));
    s += 100 + days;
    why.push("It is overdue");
  } else if (t.dueAt && localDate(t.dueAt, tz) === today) {
    s += 60;
    why.push("It is due today");
  } else if (t.dueAt && t.dueAt - now < 2 * DAY) {
    s += 30;
    why.push("It is due within 2 days");
  }
  if (t.priority === "high") {
    s += 25;
    why.push("High priority");
  } else if (t.priority === "medium") s += 10;
  if (t.status === "in_progress") {
    s += 15;
    why.push("Already in progress");
  }
  if (t.estimatedMinutes && t.estimatedMinutes <= 30) {
    s += 5;
    why.push("Quick to finish");
  }
  return { s, why };
}

export async function recommendations(req, res) {
  const userId = req.user.id;
  const tz = await userTimeZone(userId);
  const now = new Date();
  const today = localDate(now, tz);

  const open = await Task.find(scoped({ user: userId, status: { $ne: "completed" } }, await taskScope(req)))
    .select("title priority status dueAt estimatedMinutes updatedAt")
    .limit(500);

  if (open.length === 0) {
    return res.json({ next: null, items: [{ type: "clear", severity: "info", message: "No open tasks. Add something or enjoy the free time.", tasks: [] }] });
  }

  const items = [];

  // 1. Overdue
  const overdue = open.filter((t) => t.dueAt && t.dueAt < now).sort((a, b) => a.dueAt - b.dueAt);
  if (overdue.length) {
    items.push({
      type: "overdue",
      severity: "high",
      message: `${plural(overdue.length, "task is", "tasks are")} overdue. Finish them, or move the due date if the plan changed.`,
      tasks: overdue.slice(0, 5).map(brief),
    });
  }

  // 2. Due today
  const dueToday = open.filter((t) => t.dueAt && t.dueAt >= now && localDate(t.dueAt, tz) === today);
  if (dueToday.length) {
    items.push({
      type: "due_today",
      severity: "medium",
      message: `${plural(dueToday.length, "task is", "tasks are")} still due today.`,
      tasks: dueToday.slice(0, 5).map(brief),
    });
  }

  // 3. Busy days in the next 7 days
  const perDay = new Map();
  for (const t of open) {
    if (!t.dueAt || t.dueAt < now) continue;
    const d = localDate(t.dueAt, tz);
    if (d > addDays(today, 6)) continue;
    const row = perDay.get(d) || { count: 0, minutes: 0 };
    row.count += 1;
    row.minutes += t.estimatedMinutes || 0;
    perDay.set(d, row);
  }
  for (const [d, row] of [...perDay.entries()].sort()) {
    if (row.count >= 5 || row.minutes > 480) {
      const label = d === today ? "Today" : d === addDays(today, 1) ? "Tomorrow" : weekdayName(d);
      const hours = row.minutes ? ` (about ${Math.round(row.minutes / 6) / 10} hours of estimated work)` : "";
      items.push({
        type: "busy_day",
        severity: "medium",
        message: `${label} looks heavy: ${plural(row.count, "task", "tasks")} due${hours}. Consider moving something to a lighter day.`,
        tasks: [],
      });
    }
  }

  // 4. High-priority tasks with no due date
  const noDueHigh = open.filter((t) => t.priority === "high" && !t.dueAt);
  if (noDueHigh.length) {
    items.push({
      type: "no_due_date",
      severity: "medium",
      message: `${plural(noDueHigh.length, "high-priority task has", "high-priority tasks have")} no due date, so no reminder will fire. Give them one.`,
      tasks: noDueHigh.slice(0, 5).map(brief),
    });
  }

  // 5. Soon-due tasks without an estimate (the day planner works better with estimates)
  const noEstimate = open.filter((t) => t.dueAt && t.dueAt >= now && t.dueAt - now < 3 * DAY && !t.estimatedMinutes);
  if (noEstimate.length >= 2) {
    items.push({
      type: "no_estimate",
      severity: "low",
      message: `${plural(noEstimate.length, "task due soon has", "tasks due soon have")} no time estimate. Add estimates for a more accurate day plan.`,
      tasks: noEstimate.slice(0, 5).map(brief),
    });
  }

  // 6. Stale tasks
  const stale = open.filter((t) => t.status === "pending" && now - t.updatedAt > 14 * DAY && !(t.dueAt && t.dueAt < now));
  if (stale.length) {
    items.push({
      type: "stale",
      severity: "low",
      message: `${plural(stale.length, "task hasn't", "tasks haven't")} been touched in over 2 weeks. Do them, schedule them, or delete them.`,
      tasks: stale.slice(0, 5).map(brief),
    });
  }

  // Best task to start with
  let best = null;
  for (const t of open) {
    const { s, why } = score(t, now, today, tz);
    if (!best || s > best.s) best = { t, s, why };
  }

  const order = { high: 0, medium: 1, low: 2, info: 3 };
  items.sort((a, b) => order[a.severity] - order[b.severity]);

  res.json({
    next: best ? { ...brief(best.t), estimatedMinutes: best.t.estimatedMinutes, why: best.why } : null,
    items,
  });
}
