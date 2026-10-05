// Emails about team tasks. Uses the same SMTP settings as the personal task reminders (SMTP_HOST, SMTP_USER, SMTP_PASS, SMTP_FROM).
// MAIL_DRY_RUN=1 writes the email to the server log instead of sending it (for trying things out).
// TEAM_EMAILS=off turns team emails off. A failed email never breaks the action that caused it.
import "dotenv/config";
import Task from "../models/Task.js";
import Team from "../models/Team.js";
import User from "../models/User.js";
import { isValidTimeZone } from "../utils/time.js";

// Which team notifications are also sent by email: everything about a task that was given to you or that you must act on, and being added to a team.
export const EMAIL_TYPES = new Set(["assigned", "deadline", "overdue", "review", "returned", "completed", "joined", "goal"]);

const configured = () => Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
export const emailEnabled = () => process.env.TEAM_EMAILS !== "off" && (process.env.MAIL_DRY_RUN === "1" || configured());

let transporter = null;
async function getTransporter() {
  if (transporter) return transporter;
  const { default: nodemailer } = await import("nodemailer"); // loaded when first needed
  transporter =
    process.env.MAIL_DRY_RUN === "1"
      ? nodemailer.createTransport({ jsonTransport: true })
      : nodemailer.createTransport({
          host: process.env.SMTP_HOST,
          port: Number(process.env.SMTP_PORT || 587),
          secure: process.env.SMTP_SECURE === "true",
          auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
        });
  return transporter;
}

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const PRIORITY = { low: "Low", medium: "Medium", high: "High", urgent: "Urgent" };
const STATUS = { pending: "To Do", in_progress: "In Progress", review: "Review", completed: "Completed" };

const when = (date, timeZone) =>
  new Intl.DateTimeFormat("en-IN", {
    day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit",
    timeZone: isValidTimeZone(timeZone) ? timeZone : "Asia/Kolkata", timeZoneName: "short",
  }).format(date);

const appUrl = () => (process.env.CLIENT_URL || "http://localhost:5173").split(",")[0].trim().replace(/\/$/, "");

// The email for one person about one team task.
export function buildTaskEmail({ title, message, team, task, user }) {
  const link = `${appUrl()}/teams/${team._id}${task ? `?task=${task._id}` : ""}`;
  const rows = task
    ? [
        ["Team", team.name],
        ["Task", task.title],
        ["Status", STATUS[task.status] || task.status],
        ["Priority", PRIORITY[task.priority] || task.priority],
        ["Due", task.dueAt ? when(task.dueAt, user.timezone) : "No deadline"],
      ]
    : [["Team", team.name]];
  const text = `Hi ${user.name},\n\n${title}${message ? `\n${message}` : ""}\n\n${rows.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\n${task ? "Open the task" : "Open the team"}: ${link}\n\n(You get this because you are in the team "${team.name}".)`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#0b1b33">
<p style="margin:0 0 4px">Hi ${esc(user.name)},</p>
<h2 style="margin:8px 0 4px;font-size:18px">${esc(title)}</h2>
${message ? `<p style="margin:0 0 12px;color:#5b677a">${esc(message)}</p>` : ""}
<table style="border-collapse:collapse;width:100%;font-size:14px;margin:12px 0">${rows
    .map(([k, v]) => `<tr><td style="padding:6px 10px;border-bottom:1px solid #e7e2d6;color:#5b677a;width:90px">${esc(k)}</td><td style="padding:6px 10px;border-bottom:1px solid #e7e2d6"><b>${esc(v)}</b></td></tr>`)
    .join("")}</table>
<p><a href="${esc(link)}" style="display:inline-block;background:#0b1b33;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-size:14px">${task ? "Open the task" : "Open the team"}</a></p>
<p style="font-size:12px;color:#5b677a">You get this because you are in the team "${esc(team.name)}".</p></div>`;
  return { subject: `[${team.name}] ${title}`, text, html };
}

// Sends the email for a notification to every person in `userIds`. Never throws.
export async function emailTaskNotification({ userIds, teamId, taskId = null, title, message }) {
  try {
    if (!emailEnabled() || userIds.length === 0) return;
    const [task, team, users] = await Promise.all([
      taskId ? Task.findById(taskId).select("title status priority dueAt") : null,
      Team.findById(teamId).select("name"),
      User.find({ _id: { $in: userIds } }).select("name email timezone"),
    ]);
    if ((taskId && !task) || !team) return;
    const mail = await getTransporter();
    for (const user of users) {
      if (!user.email) continue;
      const m = buildTaskEmail({ title, message, team, task, user });
      const info = await mail.sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER || "task-assistant@localhost", to: user.email, ...m });
      if (process.env.MAIL_DRY_RUN === "1") console.log(`[mail dry run] to ${user.email}: ${m.subject}`);
      else if (info?.rejected?.length) console.error("Team email rejected for", user.email);
    }
  } catch (err) {
    console.error("Team email failed:", err.message);
  }
}
