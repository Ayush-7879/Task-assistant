import { isValidTimeZone } from "./time.js";
import { localDate } from "./localDate.js";

// Steps of a task that are late: not ticked, and their day has passed in the owner's time zone.
// (A step planned for earlier today is not late yet.) Each one gets a key that is used as the
// notification tag, so the push and the in-page pop-up for the same step never show twice.
export function overdueSteps(task, timeZone, now = new Date()) {
  const tz = isValidTimeZone(timeZone) ? timeZone : "Asia/Kolkata";
  const today = localDate(now, tz);
  const out = [];
  task.subtasks.forEach((step, index) => {
    if (step.done || !step.dueAt || localDate(step.dueAt, tz) >= today) return;
    out.push({ step, index, key: `step:${task._id}:${index}:${step.dueAt.getTime()}` });
  });
  return out;
}
