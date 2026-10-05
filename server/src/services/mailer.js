// One place that sends email for the whole app (task reminders and team emails).
//
// Render's free plan blocks the SMTP ports (25, 465, 587), so Gmail SMTP does not work there.
// Two HTTPS options (port 443, never blocked) are supported, checked in this order:
//   1. GAS_MAIL_URL + GAS_MAIL_SECRET: a Google Apps Script web app that sends through the owner's Gmail (no new account needed).
//   2. BREVO_API_KEY: Brevo's API.
// Otherwise the SMTP_* settings are used as before. MAIL_DRY_RUN=1 only builds the message (for trying things out).
import "dotenv/config";

export const usingBrevo = () => Boolean(process.env.BREVO_API_KEY);
export const usingGas = () => Boolean(process.env.GAS_MAIL_URL && process.env.GAS_MAIL_SECRET);
export const emailConfigured = () =>
  process.env.MAIL_DRY_RUN === "1" || usingGas() || usingBrevo() || Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

// "ITG Assistant <noreply@intechgenius.in>" -> { name, email }; a bare address works too.
export function parseSender(from) {
  const text = String(from || "").trim();
  const m = text.match(/^(.*)<([^>]+)>$/);
  if (m) return { name: m[1].replace(/^["'\s]+|["'\s]+$/g, "") || "ITG Assistant", email: m[2].trim() };
  return { name: "ITG Assistant", email: text };
}

export const defaultFrom = () => process.env.SMTP_FROM || process.env.SMTP_USER || "task-assistant@localhost";

let smtp = null;
async function smtpTransport() {
  if (smtp) return smtp;
  const { default: nodemailer } = await import("nodemailer"); // loaded when first needed
  smtp =
    process.env.MAIL_DRY_RUN === "1"
      ? nodemailer.createTransport({ jsonTransport: true })
      : nodemailer.createTransport({
          host: process.env.SMTP_HOST,
          port: Number(process.env.SMTP_PORT || 587),
          secure: process.env.SMTP_SECURE === "true",
          auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
        });
  return smtp;
}

async function sendWithGas({ from, to, subject, text, html }) {
  const res = await fetch(process.env.GAS_MAIL_URL, {
    method: "POST",
    redirect: "follow", // Apps Script answers through a redirect
    headers: { "content-type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ secret: process.env.GAS_MAIL_SECRET, to, subject, text: text || subject, html: html || "", name: parseSender(from).name }),
  });
  const body = (await res.text().catch(() => "")).trim();
  if (!res.ok || !body.startsWith("ok")) throw new Error(`Apps Script mail ${res.status}: ${body.slice(0, 160)}`);
  return { accepted: [to], rejected: [] };
}

async function sendWithBrevo({ from, to, subject, text, html }) {
  const sender = parseSender(from);
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": process.env.BREVO_API_KEY, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender,
      to: [{ email: to }],
      subject,
      ...(html ? { htmlContent: html } : {}),
      textContent: text || subject,
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Brevo ${res.status}: ${body.slice(0, 200)}`);
  }
  return { accepted: [to], rejected: [] };
}

// Sends one message. Throws if it could not be sent, so callers can log it.
export async function sendMail({ from = defaultFrom(), to, subject, text, html }) {
  if (process.env.MAIL_DRY_RUN !== "1" && usingGas()) return sendWithGas({ from, to, subject, text, html });
  if (process.env.MAIL_DRY_RUN !== "1" && usingBrevo()) return sendWithBrevo({ from, to, subject, text, html });
  const t = await smtpTransport();
  return t.sendMail({ from, to, subject, text, ...(html ? { html } : {}) });
}
