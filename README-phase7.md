# Phase 7 — Reminders and notifications

## 1. Install

```
cd server
npm install
```

This adds `nodemailer`, used only for the optional email reminders. Then restart the server (`rs` in nodemon).

## 2. Try it

1. Log in. A bell icon is in the top bar.
2. Click the bell, then **Turn on notifications**, and allow them in the browser.
3. Create a task due in 3 minutes. In the form, "Remind me" defaults to 30 minutes before, so it shows as due soon straight away.
4. Within a minute the bell shows a count and a browser pop-up appears. Open the bell to see it under "Due soon".
5. Click **Snooze 10 min**: the alert disappears and returns after 10 minutes with a new pop-up.
6. Wait until the due time passes: it moves to "Overdue" and you get an overdue pop-up.
7. Click **Done** to complete the task from the bell.

The page checks for alerts every minute and whenever you return to the tab. Pop-ups appear while the app is open in a browser tab.

## 3. Optional email reminders

Fill these in `server/.env` (not `.env.example`) and restart the server. Leave them empty to skip email.

```
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=<your email address>
SMTP_PASS=<an app password, not your normal password>
SMTP_FROM=<your email address>
```

For Gmail, turn on 2-step verification and create an App Password in your Google account. Enter it yourself in `.env` and never share it.

When email is on, the server prints `Email reminders are on.` at start-up. It emails the account's registered address once when a task enters its reminder window, and once when it becomes overdue (only if it went overdue in the last 24 hours). Editing a task's due date or reminder time re-arms its reminders.

## Done-check

- A task due in 3 minutes shows in the bell within a minute and triggers a pop-up.
- Snooze hides it for 10 minutes.
- A past-due task shows under Overdue, and Done clears it.
- A task with no due date never appears in the bell.
- Another user's tasks never appear in your bell.

## API added

| Method | URL |
| --- | --- |
| GET | /api/reminders/upcoming |
| POST | /api/reminders/:taskId/snooze `{minutes}` |

Tasks also accept `remindBefore` (minutes before the due time, 0 to 10080).

## Limit

Browser pop-ups only work while the app is open in a tab. Alerts with the tab closed need a push-notification setup, which can be added later.
