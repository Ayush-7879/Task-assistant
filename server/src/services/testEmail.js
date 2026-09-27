// Run with: npm run email:test
// Sends one test email to SMTP_USER so you can check your SMTP settings.
import "dotenv/config";
import nodemailer from "nodemailer";

const { SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env;

if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
  console.error("SMTP_HOST, SMTP_USER and SMTP_PASS must be set in server/.env");
  process.exit(1);
}

const mail = nodemailer.createTransport({
  host: SMTP_HOST,
  port: Number(SMTP_PORT || 587),
  secure: SMTP_SECURE === "true",
  auth: { user: SMTP_USER, pass: SMTP_PASS },
});

try {
  await mail.sendMail({
    from: SMTP_FROM || SMTP_USER,
    to: SMTP_USER,
    subject: "AI Task Assistant: test email",
    text: "Email reminders are set up correctly.",
  });
  console.log(`Test email sent to ${SMTP_USER}. Check your inbox (and spam).`);
} catch (err) {
  console.error("Could not send:", err.message);
  if (/Invalid login|535|Username and Password/i.test(err.message)) {
    console.error("For Gmail, use an App Password (needs 2-step verification), not your normal password.");
  }
  process.exit(1);
}
