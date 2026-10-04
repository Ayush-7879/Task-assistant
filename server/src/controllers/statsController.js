import mongoose from "mongoose";
import Task from "../models/Task.js";
import Category from "../models/Category.js";
import { taskScope, scoped } from "../utils/companyScope.js";
import { zonedToUtc, isValidTimeZone } from "../utils/time.js";

// Phase 8: dashboard statistics. Every query is scoped to the logged-in user.
// Day boundaries use the time zone the browser sends as ?tz=Asia/Calcutta.

const userOid = (req) => new mongoose.Types.ObjectId(req.user.id);
const getTz = (req) => (isValidTimeZone(String(req.query.tz || "")) ? String(req.query.tz) : "UTC");

// "YYYY-MM-DD" of an instant in a time zone.
const localDate = (date, tz) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);

// Calendar-day arithmetic on "YYYY-MM-DD" strings (no time zone involved).
function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

const startOfLocalDay = (dateStr, tz) => zonedToUtc(`${dateStr}T00:00`, tz);

function mondayOf(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  return addDays(dateStr, -((dow + 6) % 7));
}

const dayExpr = (field, tz) => ({ $dateToString: { format: "%Y-%m-%d", date: field, timezone: tz } });

export async function overview(req, res) {
  const user = userOid(req);
  const scope = await taskScope(req);
  const tz = getTz(req);
  const now = new Date();
  const today = localDate(now, tz);

  const todayStart = startOfLocalDay(today, tz);
  const weekStart = startOfLocalDay(mondayOf(today), tz);
  const monthStart = startOfLocalDay(`${today.slice(0, 7)}-01`, tz);
  const ninetyDaysAgo = new Date(now.getTime() - 90 * 86400000);
  const streakFrom = new Date(now.getTime() - 400 * 86400000);

  const done = { user, status: "completed" };
  const S = (f) => scoped(f, scope); // the Main profile sees everything, a company only its own

  const [byStatus, byPriority, overdue, doneToday, doneWeek, doneMonth, timing, doneDays, dueToday] =
    await Promise.all([
      Task.aggregate([{ $match: S({ user }) }, { $group: { _id: "$status", n: { $sum: 1 } } }]),
      Task.aggregate([
        { $match: S({ user, status: { $ne: "completed" } }) },
        { $group: { _id: "$priority", n: { $sum: 1 } } },
      ]),
      Task.countDocuments(S({ user, status: { $ne: "completed" }, dueAt: { $lt: now } })),
      Task.countDocuments(S({ ...done, completedAt: { $gte: todayStart } })),
      Task.countDocuments(S({ ...done, completedAt: { $gte: weekStart } })),
      Task.countDocuments(S({ ...done, completedAt: { $gte: monthStart } })),
      Task.aggregate([
        { $match: S({ ...done, dueAt: { $ne: null }, completedAt: { $gte: ninetyDaysAgo } }) },
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            onTime: { $sum: { $cond: [{ $lte: ["$completedAt", "$dueAt"] }, 1, 0] } },
          },
        },
      ]),
      Task.aggregate([
        { $match: S({ ...done, completedAt: { $gte: streakFrom } }) },
        { $group: { _id: dayExpr("$completedAt", tz) } },
      ]),
      Task.countDocuments(S({
        user,
        status: { $ne: "completed" },
        dueAt: { $gte: todayStart, $lt: startOfLocalDay(addDays(today, 1), tz) },
      })),
    ]);

  const status = { pending: 0, in_progress: 0, completed: 0 };
  for (const r of byStatus) status[r._id] = r.n;
  status.in_progress += status.review || 0; // a team task waiting for review is still work in progress
  delete status.review;
  const priority = { high: 0, medium: 0, low: 0 };
  for (const r of byPriority) priority[r._id] = r.n;

  // Streak: consecutive days with at least one completed task, ending today.
  // If nothing is done yet today, the streak still counts up to yesterday.
  const days = new Set(doneDays.map((r) => r._id));
  let cursor = days.has(today) ? today : addDays(today, -1);
  let streak = 0;
  while (days.has(cursor)) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }

  const t = timing[0];
  res.json({
    total: status.pending + status.in_progress + status.completed,
    status,
    priority,
    overdue,
    dueToday,
    completed: { today: doneToday, week: doneWeek, month: doneMonth },
    onTimeRate: t && t.total > 0 ? Math.round((t.onTime / t.total) * 100) : null,
    onTimeSample: t ? t.total : 0,
    streak,
  });
}

export async function trend(req, res) {
  const user = userOid(req);
  const scope = await taskScope(req);
  const tz = getTz(req);
  const n = Math.min(Math.max(parseInt(req.query.days, 10) || 14, 1), 90);
  const today = localDate(new Date(), tz);
  const labels = Array.from({ length: n }, (_, i) => addDays(today, i - (n - 1)));
  const from = startOfLocalDay(labels[0], tz);

  const [created, completed] = await Promise.all([
    Task.aggregate([
      { $match: scoped({ user, createdAt: { $gte: from } }, scope) },
      { $group: { _id: dayExpr("$createdAt", tz), n: { $sum: 1 } } },
    ]),
    Task.aggregate([
      { $match: scoped({ user, status: "completed", completedAt: { $gte: from } }, scope) },
      { $group: { _id: dayExpr("$completedAt", tz), n: { $sum: 1 } } },
    ]),
  ]);

  const c = Object.fromEntries(created.map((r) => [r._id, r.n]));
  const d = Object.fromEntries(completed.map((r) => [r._id, r.n]));
  res.json(labels.map((date) => ({ date, created: c[date] || 0, completed: d[date] || 0 })));
}

export async function byCategory(req, res) {
  const user = userOid(req);
  const groups = await Task.aggregate([
    { $match: scoped({ user }, await taskScope(req)) },
    {
      $group: {
        _id: "$category",
        count: { $sum: 1 },
        open: { $sum: { $cond: [{ $ne: ["$status", "completed"] }, 1, 0] } },
      },
    },
  ]);

  const ids = groups.map((g) => g._id).filter(Boolean);
  const cats = await Category.find({ _id: { $in: ids }, user }).select("name color");
  const byId = Object.fromEntries(cats.map((c) => [String(c._id), c]));

  const rows = groups
    .map((g) => {
      const cat = g._id ? byId[String(g._id)] : null;
      return {
        id: cat ? String(cat._id) : null,
        name: cat ? cat.name : "Uncategorized",
        color: cat?.color || null,
        count: g.count,
        open: g.open,
      };
    })
    .sort((a, b) => b.count - a.count);
  res.json(rows);
}
