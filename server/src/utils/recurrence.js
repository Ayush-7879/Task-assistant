import Task from "../models/Task.js";

const DAY = 86400000;
const HORIZON_DAYS = 30; // occurrences are created this far ahead and topped up whenever the list is opened
const MAX_PER_RUN = 45;

export const REPEATS = ["none", "daily", "weekdays", "weekly", "monthly"];

// The due time of the occurrence after "date" (same clock time).
export function nextDue(date, freq) {
  const d = new Date(date);
  if (freq === "weekly") return new Date(d.getTime() + 7 * DAY);
  if (freq === "monthly") {
    const day = d.getUTCDate();
    const n = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1, d.getUTCHours(), d.getUTCMinutes()));
    const last = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() + 1, 0)).getUTCDate();
    n.setUTCDate(Math.min(day, last));
    return n;
  }
  let n = new Date(d.getTime() + DAY);
  if (freq === "weekdays") while ([0, 6].includes(n.getUTCDay())) n = new Date(n.getTime() + DAY);
  return n;
}

// Create the copies of "template" after its last known due date, up to the horizon (or the end date).
async function fill(template, lastDue) {
  const stop = Math.min(Date.now() + HORIZON_DAYS * DAY, template.repeatUntil ? new Date(template.repeatUntil).getTime() : Infinity);
  const docs = [];
  let due = nextDue(lastDue, template.repeat);
  while (due.getTime() <= stop && docs.length < MAX_PER_RUN) {
    docs.push({
      user: template.user,
      company: template.company,
      category: template.category,
      title: template.title,
      description: template.description,
      priority: template.priority,
      place: template.place,
      estimatedMinutes: template.estimatedMinutes,
      remindBefore: template.remindBefore,
      subtasks: (template.subtasks || []).map((s) => ({ title: s.title, done: false, priority: s.priority, estimatedMinutes: s.estimatedMinutes })),
      repeat: template.repeat,
      repeatUntil: template.repeatUntil,
      seriesId: template.seriesId,
      dueAt: due,
    });
    due = nextDue(due, template.repeat);
  }
  if (docs.length) await Task.insertMany(docs);
}

// Make a task the first one of a repeating series.
export async function startSeries(task) {
  if (!task.dueAt || !task.repeat || task.repeat === "none") return;
  if (!task.seriesId) await Task.updateOne({ _id: task._id }, { $set: { seriesId: task._id } });
  task.seriesId = task.seriesId || task._id;
  await fill(task, task.dueAt);
}

// Keep every repeating series of this person filled up to the horizon.
export async function topUpSeries(userId) {
  const last = await Task.aggregate([
    { $match: { user: userId, seriesId: { $ne: null }, team: null } },
    { $sort: { dueAt: 1 } },
    { $group: { _id: "$seriesId", doc: { $last: "$$ROOT" } } },
  ]);
  for (const g of last) {
    const t = g.doc;
    if (t.repeat && t.repeat !== "none" && t.dueAt && t.dueAt.getTime() < Date.now() + HORIZON_DAYS * DAY) {
      await fill(t, t.dueAt);
    }
  }
}
