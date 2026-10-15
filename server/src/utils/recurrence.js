import Task from "../models/Task.js";

const DAY = 86400000;
const HORIZON_DAYS = 30; // occurrences are created this far ahead and topped up whenever the list is opened
const MAX_PER_RUN = 45;

export const REPEATS = ["none", "daily", "weekdays", "weekly", "monthly"];

// "origin" + n months, keeping the origin's clock time and clamping the day (31 Jan -> 28 Feb -> 31 Mar).
function addMonths(origin, n) {
  const o = new Date(origin);
  const first = new Date(Date.UTC(o.getUTCFullYear(), o.getUTCMonth() + n, 1, o.getUTCHours(), o.getUTCMinutes(), o.getUTCSeconds()));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(o.getUTCDate(), last));
  return first;
}

// The due time of the occurrence after "date" (same clock time). "origin" is the series' first due time.
export function nextDue(date, freq, origin = date) {
  const d = new Date(date);
  if (freq === "weekly") return new Date(d.getTime() + 7 * DAY);
  if (freq === "monthly") {
    const o = new Date(origin);
    const months = (d.getUTCFullYear() - o.getUTCFullYear()) * 12 + (d.getUTCMonth() - o.getUTCMonth()) + 1;
    return addMonths(o, months);
  }
  let n = new Date(d.getTime() + DAY);
  if (freq === "weekdays") while ([0, 6].includes(n.getUTCDay())) n = new Date(n.getTime() + DAY);
  return n;
}

// Create the copies of "template" after "lastDue", up to the horizon (or the end date).
async function fill(template, lastDue, origin) {
  const stop = Math.min(Date.now() + HORIZON_DAYS * DAY, template.repeatUntil ? new Date(template.repeatUntil).getTime() : Infinity);
  const docs = [];
  let due = nextDue(lastDue, template.repeat, origin);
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
      seriesStart: origin,
      dueAt: due,
    });
    due = nextDue(due, template.repeat, origin);
  }
  if (!docs.length) return;
  await Task.insertMany(docs);
  // Remember how far the series has been made, on every day of it.
  await Task.updateMany({ seriesId: template.seriesId, user: template.user }, { $set: { seriesGeneratedUntil: docs.at(-1).dueAt } });
}

// Make a task the first one of a repeating series.
export async function startSeries(task) {
  if (!task.dueAt || !task.repeat || task.repeat === "none") return;
  const seriesId = task.seriesId || task._id;
  await Task.updateOne({ _id: task._id }, { $set: { seriesId, seriesStart: task.dueAt, seriesGeneratedUntil: task.dueAt } });
  task.seriesId = seriesId;
  task.seriesStart = task.dueAt;
  await fill(task, task.dueAt, task.dueAt);
}

// Keep every repeating series of this person filled up to the horizon.
export async function topUpSeries(userId) {
  const groups = await Task.aggregate([
    { $match: { user: userId, seriesId: { $ne: null }, team: null } },
    { $sort: { dueAt: 1 } },
    { $group: { _id: "$seriesId", doc: { $last: "$$ROOT" }, firstDue: { $first: "$dueAt" }, madeUntil: { $max: "$seriesGeneratedUntil" } } },
  ]);
  for (const g of groups) {
    const t = g.doc;
    if (!t.repeat || t.repeat === "none" || !t.dueAt) continue;
    const lastDue = g.madeUntil || t.dueAt; // days made earlier are not made again, even if the user deleted them
    if (lastDue.getTime() < Date.now() + HORIZON_DAYS * DAY) await fill(t, lastDue, t.seriesStart || g.firstDue);
  }
}
