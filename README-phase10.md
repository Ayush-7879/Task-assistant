# Phase 10 — Push notifications

Real alerts that still arrive even with every tab and the app fully closed, using the standard Web Push API. This is on top of (not instead of) the Phase 7 browser pop-ups and email reminders — those still work exactly as before.

## New package

```
cd server
npm install
```

(adds `web-push`, already listed in `server/package.json`).

## Set up VAPID keys (one time)

Web Push needs a keypair so the browser's push service (Chrome/Firefox's servers) can tell your server's messages apart from anyone else's.

```
cd server
npx web-push generate-vapid-keys
```

Put the two keys in `server/.env`:

```
VAPID_PUBLIC_KEY=...
VAPID_PRIVATE_KEY=...
VAPID_SUBJECT=mailto:you@example.com
```

Copy the **public** key only into `client/.env` as well:

```
VITE_VAPID_PUBLIC_KEY=...
```

Restart both servers after editing either `.env`. This project's `.env` files already have a working keypair generated for you, so push works out of the box — regenerate your own with the command above whenever you'd rather use a fresh one (for example before sharing the project).

## Try it

1. `cd client && npm run build && npm run preview`, then open **http://localhost:4173** in Chrome or Edge (push needs the installable, production build — same requirement as installing the app, see "Use it on your phone" in the main README).
2. Click the notification bell. If push is set up, you'll see "Get alerts even with the app closed." — click **Turn on** and allow notifications when the browser asks.
3. Close every tab of the app (or lock your phone, if installed). Create a task due in a couple of minutes, or wait for an existing task's reminder window. Within a minute a system notification arrives — no tab needs to be open.
4. Tapping the notification opens (or focuses) the app.
5. Click **Turn off** in the bell to stop alerts on that device.

## How it works

- The client subscribes through the browser's `PushManager`, using the VAPID public key, and sends the resulting subscription (`endpoint` + encryption keys) to `POST /api/push/subscribe`. It's stored in a new `PushSubscription` collection, one row per browser/device.
- Every minute, the same reminder job that sends emails (`reminderJob.js`) also checks for due-soon and overdue tasks and sends a push through `pushService.js` (a thin wrapper around the `web-push` package) to every device the user has enabled. This follows the exact same due-soon/overdue and snooze rules as the notification bell.
- Two new fields on the task (`pushedDueSoonAt`, `pushedOverdueAt`) make sure each alert is pushed only once, the same pattern Phase 7 already used for `emailedDueSoonAt`/`emailedOverdueAt`. Snoozing, or changing the due date or reminder lead time, clears them so the alert can fire again later.
- If the browser reports a subscription no longer exists (the user uninstalled the app, cleared site data, etc. — a 404 or 410 from the push service), it's deleted automatically so the server stops trying to reach it.
- Task titles never leave your server except to the push service itself (Google's or Mozilla's, depending on the browser) as an encrypted payload — no third-party AI or analytics provider sees them.

## Limits

- Needs HTTPS (or `localhost`), same as installing the app — see the HTTPS note in the main README's "Use it on your phone" section.
- A device stays subscribed until you turn it off, uninstall the app, or clear site data; there's no separate "disable per task" setting — it's all alerts, on or off, per device.
- No badge counts or notification grouping beyond what the browser does automatically.

## API added

| Method | URL | What it does |
| --- | --- | --- |
| GET | `/api/push/public-key` | `{ configured, publicKey }` — whether the server has VAPID keys set up |
| POST | `/api/push/subscribe` | Save (or replace) this browser's push subscription |
| POST | `/api/push/unsubscribe` | Remove this browser's push subscription |

## Done-check

- With VAPID keys unset, the bell shows no push option; the app works exactly as before.
- With VAPID keys set, "Turn on" in the bell asks for notification permission, then shows "Turn off".
- A task due inside its reminder window sends exactly one push per device, even across several reminder-job ticks.
- Snoozing a task, or pushing its due date out, lets it push again once the new window arrives.
- Turning notifications off in the bell (or uninstalling the app) stops alerts on that device; other devices are unaffected.
