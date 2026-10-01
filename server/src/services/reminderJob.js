// Optional email reminders, plus real push notifications (Phase 10) that
// still arrive with the app fully closed. Both run once a minute while the
// server is up, independently of each other.
import "dotenv/config";
import Task from "../models/Task.js";
import * as pushService from "./pushService.js";
import { isValidTimeZone } from "../utils/time.js";
import { localDateTime } from "../utils/localDate.js";
import { overdueSteps } from "../utils/stepOverdue.js";
import { teamDeadlineTick, goalDeadlineTick } from "./teamService.js";

const MINUTE = 60 * 1000;
let transporter = null;

const emailConfigured = () => Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

async function getTransporter() {
  if (transporter) return transporter;
  // Loaded lazily so the app still starts if the package is not installed.
  const { default: nodemailer } = await import("nodemailer");
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === "true",
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  return transporter;
}

// Shown in the task owner's own time zone (IST by default), e.g. "28 Sept 2026, 10:00 am IST".
const fmt = (date, timeZone) => {
  const tz = isValidTimeZone(timeZone) ? timeZone : "Asia/Kolkata";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: tz, timeZoneName: "short",
  }).format(date);
};

async function send(task, subject, text) {
  const mail = await getTransporter();
  await mail.sendMail({
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
    to: task.user.email,
    subject,
    text,
  });
}

async function emailTick() {
  const now = new Date();

  // Due soon: inside the task's reminder window, not emailed yet.
  const dueSoon = await Task.find({
    status: { $ne: "completed" },
    dueAt: { $gt: now },
    emailedDueSoonAt: null,
    $expr: { $lte: ["$dueAt", { $add: [now, { $multiply: [{ $ifNull: ["$remindBefore", 30] }, MINUTE] }] }] },
  })
    .populate("user", "email name timezone")
    .limit(50);

  for (const t of dueSoon) {
    if (!t.user?.email) continue;
    try {
      await send(t, `Due soon: ${t.title}`, `Hi ${t.user.name},\n\n"${t.title}" is due at ${fmt(t.dueAt, t.user.timezone)}.\n\nAI Task Assistant`);
      t.emailedDueSoonAt = new Date();
      await t.save();
    } catch (err) {
      console.error("Reminder email failed:", err.message);
    }
  }

  // Overdue: once, only for tasks that became overdue in the last 24 hours.
  const overdue = await Task.find({
    status: { $ne: "completed" },
    dueAt: { $lt: now, $gt: new Date(now.getTime() - 24 * 60 * MINUTE) },
    emailedOverdueAt: null,
  })
    .populate("user", "email name timezone")
    .limit(50);

  for (const t of overdue) {
    if (!t.user?.email) continue;
    try {
      await send(t, `Overdue: ${t.title}`, `Hi ${t.user.name},\n\n"${t.title}" was due at ${fmt(t.dueAt, t.user.timezone)} and is not marked as done.\n\nAI Task Assistant`);
      t.emailedOverdueAt = new Date();
      await t.save();
    } catch (err) {
      console.error("Overdue email failed:", err.message);
    }
  }
}

// Same due-soon / overdue rules as GET /api/reminders/upcoming (so a push
// arrives exactly when the bell would show the alert), but tracked with its
// own "already sent" flags and its own delivery channel: a real push, which
// (unlike the bell) still reaches the user with every tab closed.
async function pushTick() {
  const now = new Date();

  const dueSoon = await Task.find({
    status: { $ne: "completed" },
    dueAt: { $gt: now },
    pushedDueSoonAt: null,
    $or: [{ snoozedUntil: null }, { snoozedUntil: { $lte: now } }],
    $expr: { $lte: ["$dueAt", { $add: [now, { $multiply: [{ $ifNull: ["$remindBefore", 30] }, MINUTE] }] }] },
  }).limit(100);

  for (const t of dueSoon) {
    try {
      const minutesLeft = Math.max(1, Math.ceil((t.dueAt.getTime() - now.getTime()) / MINUTE));
      const sent = await pushService.sendToUser(t.user, {
        title: `Due soon: ${t.title}`,
        body: `Due in ${minutesLeft} min`,
        url: "/tasks",
        tag: `soon:${t._id}`,
      });
      if (sent > 0) {
        t.pushedDueSoonAt = now;
        await t.save();
      }
    } catch (err) {
      console.error("Push (due soon) failed:", err.message);
    }
  }

  const overdue = await Task.find({
    status: { $ne: "completed" },
    dueAt: { $lt: now, $gt: new Date(now.getTime() - 24 * 60 * MINUTE) },
    pushedOverdueAt: null,
    $or: [{ snoozedUntil: null }, { snoozedUntil: { $lte: now } }],
  }).limit(100);

  for (const t of overdue) {
    try {
      const minutesLate = Math.round((now.getTime() - t.dueAt.getTime()) / MINUTE);
      const sent = await pushService.sendToUser(t.user, {
        title: `Overdue: ${t.title}`,
        body: `Was due ${minutesLate} min ago`,
        url: "/tasks",
        tag: `late:${t._id}`,
      });
      if (sent > 0) {
        t.pushedOverdueAt = now;
        await t.save();
      }
    } catch (err) {
      console.error("Push (overdue) failed:", err.message);
    }
  }

  // Steps inside a task: one push per step, when it becomes overdue and is still not ticked.
  const withLateSteps = await Task.find({
    status: { $ne: "completed" },
    subtasks: { $elemMatch: { done: false, dueAt: { $lt: now }, overdueNotifiedAt: null } },
  })
    .populate("user", "timezone")
    .limit(100);

  for (const t of withLateSteps) {
    if (!t.user) continue;
    const tz = isValidTimeZone(t.user.timezone) ? t.user.timezone : "Asia/Kolkata";
    // A step becomes overdue at midnight; hold the push until 8 in the morning.
    if (Number(localDateTime(now, tz).slice(11, 13)) < 8) continue;
    let changed = false;
    for (const { step, key } of overdueSteps(t, tz, now)) {
      if (step.overdueNotifiedAt) continue;
      try {
        const sent = await pushService.sendToUser(t.user._id, {
          title: `Step overdue: ${step.title}`,
          body: `${t.title} - was due ${fmt(step.dueAt, tz)}`,
          url: "/tasks",
          tag: key,
        });
        if (sent > 0) {
          step.overdueNotifiedAt = now;
          changed = true;
        }
      } catch (err) {
        console.error("Push (step overdue) failed:", err.message);
      }
    }
    if (changed) await t.save();
  }
}

export function startReminderJob() {
  if (emailConfigured()) {
    console.log("Email reminders are on.");
  } else {
    console.log("Email reminders are off (SMTP settings not set). In-app alerts still work.");
  }
  if (pushService.configured()) {
    console.log("Push notifications are on.");
  } else {
    console.log("Push notifications are off (VAPID settings not set). In-app alerts still work.");
  }

  let running = false;
  setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await teamDeadlineTick(); // team deadline and overdue notifications (in the app, plus push when it is on)
      await goalDeadlineTick(); // goal and milestone deadlines
      if (emailConfigured()) await emailTick();
      if (pushService.configured()) await pushTick();
    } catch (err) {
      console.error("Reminder job error:", err.message);
    } finally {
      running = false;
    }
  }, MINUTE);
}
