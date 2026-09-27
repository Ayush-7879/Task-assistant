# AI Personal Task Assistant

A personal to-do app with an AI assistant. Add tasks by typing or speaking (English, Hindi or Hinglish), get reminders, see your progress, and let the AI plan your day.

**Stack:** React 19 + Vite + Tailwind (client), Node.js + Express (server), MongoDB with Mongoose, any OpenAI-compatible AI provider, Web Push for background notifications.

## Features

- **Accounts:** register and log in with JWT. Each user only ever sees their own data.
- **Tasks:** create, edit, complete, delete, search and filter by status, priority and category. Custom categories, subtasks and time estimates.
- **AI quick add:** "Kal 10 baje DBMS assignment complete karna hai" becomes a task with a due time, priority and category. Voice input works in Chrome and Edge.
- **AI tools:** break a task into steps, summarize your tasks, suggest priorities, and chat with an assistant. In chat you can add tasks, set reminders ("remind me to study at 8 PM"), mark tasks done ("I finished the DBMS assignment") and delete tasks (it asks you to confirm first). The conversation is saved, so it is still there after a refresh.
- **Reminders:** a notification bell, browser pop-ups, snooze, overdue alerts, optional email reminders, and optional push notifications that still arrive with the app fully closed (Phase 10).
- **Dashboard:** done today, overdue, streak, on-time rate, created-vs-completed chart, and breakdowns by priority, status and category.
- **Calendar:** a month view of tasks by due date. Click a task to edit it, or press + on a day to add one.
- **Planner:** the AI lays out your day as time blocks inside your working hours, plus a "Start with this" pick and smart recommendations (overdue work, heavy days, missing due dates, stale tasks).

- **Premium look:** a deep navy and gold design with an ivory light theme and a dark theme. Use the sun/moon button in the top bar to switch. Until you choose, it follows your phone or computer setting, and your choice is remembered.
- **Mobile app feel:** a phone layout with a bottom tab bar, a floating add button, bottom-sheet forms and an agenda-style calendar. It installs to the home screen like an app (see "Use it on your phone").

## Requirements

- Node.js 20 or newer
- MongoDB: a local install (MongoDB Community Server) or a free MongoDB Atlas cluster
- An AI provider key, optional but needed for the AI features (see below)

## Setup

### 1. Server

```
cd server
npm install
```

Copy `.env.example` to `.env` (`copy` on Windows, `cp` on Mac and Linux) and fill it in:

| Setting | What to put |
| --- | --- |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/task_assistant` for local MongoDB, or your Atlas connection string with `/task_assistant` before the `?` |
| `JWT_SECRET` | A long random text, at least 16 characters |
| `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL` | Your AI provider (see below). Leave empty to run without AI |
| `SMTP_*` | Optional, for email reminders (see below) |
| `VAPID_*` | Optional, for push notifications (see below) |
| `PORT`, `CLIENT_URL` | Defaults are `5000` and `http://localhost:5173` |

Real keys and passwords go only in `.env`, never in `.env.example`. `.env` is ignored by Git.

Then:

```
npm run db:setup     # first time only, creates the database and sample data
npm run dev
```

You should see `MongoDB connected` and `API running on http://localhost:5000`. Check http://localhost:5000/api/health.

### 2. Client (new terminal)

```
cd client
npm install
copy .env.example .env      (Windows)   or   cp .env.example .env
npm run dev
```

Open http://localhost:5173, click Register, and create an account.

## AI provider

Any OpenAI-compatible provider works. Pick one and put its three values in `server/.env`:

| Provider | Cost | `AI_BASE_URL` |
| --- | --- | --- |
| Groq | Free tier with daily limits | `https://api.groq.com/openai/v1` |
| Google Gemini | Free tier | `https://generativelanguage.googleapis.com/v1beta/openai/` |
| Ollama | Free, runs on your PC | `http://localhost:11434/v1` (no key needed) |

Copy `AI_MODEL` from your provider's own model list, because names and limits change. Restart the server after editing `.env`.

Task titles and text you send to the AI go to the provider you choose. For fully private use, pick Ollama. AI calls are limited to 40 per hour per user. With the AI lines empty, the app shows "AI is not set up" and everything else still works.

## Email reminders (optional)

Fill in `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` and `SMTP_FROM` in `server/.env`. For Gmail, turn on 2-step verification and use an App Password, not your normal password. Run `npm run email:test` in `server` to send a test message. When email is on, the server prints `Email reminders are on.` at start-up.

Browser pop-ups only appear while the app is open in a tab.

## Push notifications (optional)

Real alerts that still arrive with every tab (and the installed app) fully closed — see `README-phase10.md` for the full write-up. Quick version:

```
cd server
npx web-push generate-vapid-keys
```

Put the two keys plus `VAPID_SUBJECT=mailto:you@example.com` in `server/.env`, and the public key alone in `client/.env` as `VITE_VAPID_PUBLIC_KEY`. Restart both servers, then turn it on from the bell icon (needs the production build — see "Use it on your phone" below). With the VAPID lines empty, the bell simply doesn't offer push, and pop-ups/email still work.

## Using the app

| Page | What it does |
| --- | --- |
| Tasks (`/`) | Your task list, quick add, voice, filters, AI insights, categories |
| Planner (`/planner`) | AI day plan and recommendations |
| Calendar (`/calendar`) | Month view of tasks by due date |
| Dashboard (`/dashboard`) | Progress stats and charts |
| Assistant (`/chat`) | Chat with the AI about your tasks |

## Use it on your phone

The layout adapts to the screen. On a phone you get a bottom tab bar (Tasks, Planner, Calendar, Stats, Assistant), a floating **+** button for new tasks, collapsible filters, forms that slide up as bottom sheets, and a calendar that shows dots on the month grid with the selected day's tasks listed underneath. On tablets and desktops you get the top navigation instead.

**Install it like an app**

- **Android (Chrome or Edge):** open the site, then tap **Install** in the banner, or use the browser menu and choose **Install app**.
- **iPhone (Safari):** tap **Share**, then **Add to Home Screen**.

It then opens full screen from its own icon. The app shell also opens without a connection, but your tasks always need a connection to load or save.

**Two things to know**

1. Installing, offline loading, system notifications and push all only work over **HTTPS** (or on `localhost`). Opening the dev server from your phone over plain `http://192.168...` shows the mobile layout but cannot install. To install it on your phone, deploy the app over HTTPS, or use an HTTPS tunnel while testing.
2. The service worker is only active in a production build. To try the installable version (and push notifications) on your computer:

```
cd client
npm run build
npm run preview
```

then open http://localhost:4173 in Chrome or Edge.

**Testing the layout from your phone on the same Wi-Fi (no install):** run the client with `npm run dev -- --host`, set `CLIENT_URL` in `server/.env` and `VITE_API_URL` in `client/.env` to your computer's address (for example `http://192.168.1.20:5173` and `http://192.168.1.20:5000/api`), and restart both.

Reminder pop-ups still need the app open in the background, unless you've turned on push notifications (see above), which work with the app fully closed.

## Testing

```
cd server
npm test
```

Runs the automated server tests (login, tasks, reminders, push, AI, chat, dashboard, security) against a temporary test database that is deleted afterwards. No AI key is needed. `TESTING.md` explains what is covered and has a manual checklist for the screens. `server/tests/api.http` is a ready-made set of API requests for the VS Code REST Client extension.

## API reference

All routes except register, login and health need the header `Authorization: Bearer <token>`.

| Area | Method and URL |
| --- | --- |
| Health | `GET /api/health`, `GET /api/health/db` |
| Auth | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me` |
| Tasks | `GET /api/tasks` (filters: `status`, `priority`, `category`, `q`, `from`, `to`), `POST /api/tasks`, `GET /api/tasks/:id`, `PUT /api/tasks/:id`, `PATCH /api/tasks/:id/complete`, `DELETE /api/tasks/:id` |
| Categories | `GET /api/categories`, `POST /api/categories`, `DELETE /api/categories/:id` |
| AI | `POST /api/ai/parse-task`, `POST /api/ai/breakdown/:id`, `POST /api/ai/prioritize`, `GET /api/ai/summary`, `POST /api/ai/chat`, `POST /api/ai/plan` |
| Chat history | `GET /api/chat/history`, `DELETE /api/chat/history` |
| Reminders | `GET /api/reminders/upcoming`, `POST /api/reminders/:id/snooze` |
| Push | `GET /api/push/public-key`, `POST /api/push/subscribe`, `POST /api/push/unsubscribe` |
| Stats | `GET /api/stats/overview`, `GET /api/stats/trend`, `GET /api/stats/by-category` |
| Recommendations | `GET /api/recommendations` |

## Project structure

```
server/src/   routes/  controllers/  services/  models/  middleware/  db/  utils/  app.js  index.js
server/tests/ automated tests (npm test)
client/src/   pages/   components/   api/       hooks/   context/     utils/  App.jsx  main.jsx  pwa.js
client/public/   manifest.webmanifest  sw.js (service worker)  app icons
```

`components/AppShell.jsx` wraps every signed-in page with the top bar (`AppHeader.jsx`) and the phone tab bar (`BottomNav.jsx`).

## Scripts

| Where | Command | Purpose |
| --- | --- | --- |
| server | `npm run dev` | Start the API with auto-restart (type `rs` to restart) |
| server | `npm start` | Start the API without auto-restart |
| server | `npm run db:setup` | Create the database and sample data |
| server | `npm run email:test` | Send a test reminder email |
| server | `npx web-push generate-vapid-keys` | Generate a VAPID keypair for push notifications |
| server | `npm test` | Run the automated tests |
| client | `npm run dev` | Start the app at http://localhost:5173 |
| client | `npm run build` | Build the client for production |

## Troubleshooting

- **The page says "Cannot reach API":** the server isn't running, or `CLIENT_URL` in `server/.env` doesn't match the address in your browser.
- **The server exits at start-up:** `JWT_SECRET` is missing or shorter than 16 characters, or MongoDB isn't running (check `MONGODB_URI`).
- **"AI is not set up":** fill in the three AI lines in `server/.env` and restart the server.
- **AI provider errors:** check that `AI_MODEL` is a real model name from your provider and the key is correct. Gemini's `AI_BASE_URL` must end with a slash.
- **No pop-up reminders:** allow notifications in the browser and keep the app open in a tab.
- **The bell has no "Turn on notifications even when closed" option:** the server's `VAPID_*` lines in `.env` are empty, or `client/.env`'s `VITE_VAPID_PUBLIC_KEY` doesn't match — restart both after fixing either.
- **Push "Turn on" says to build and preview first:** push needs the production service worker; run `npm run build && npm run preview` in `client` and use that URL (see "Use it on your phone").
- **A change in `.env` has no effect:** restart the server.

## How the newest features are built

**Dashboard (Phase 8).** The client sends its time zone with each request. `statsController.js` runs MongoDB aggregations on the user's tasks and groups them by local day, so "today" and the streak follow local midnight. The streak counts consecutive days with a completed task, and still counts up to yesterday if nothing is done yet today. The on-time rate covers due-dated tasks completed in the last 90 days. Charts are plain SVG, so no chart library is needed.

**Calendar (Phase 8).** `CalendarPage.jsx` builds a Monday-first 6-week grid, loads tasks with `GET /api/tasks?from=&to=` for the visible range, and groups them by local day. It reuses the existing task form for editing and adding.

**Recommendations (Phase 9).** `recommendationController.js` applies plain rules to open tasks: overdue, due today, heavy days (5 or more tasks, or over 8 hours of estimates), high priority with no due date, due soon with no estimate, and untouched for 14 days. The "Start with this" task is the one with the highest score from due date, priority, status and size. It uses no AI, so it is instant and does not count toward the AI limit.

**Day planner (Phase 9).** `POST /api/ai/plan` sends the open tasks to the AI, which returns only the chosen tasks, their order, minutes and a reason. The server then does the clock arithmetic: it starts from the next quarter hour when planning today, adds 10-minute gaps, drops anything that would run past the end of the working window, and lists due tasks that did not fit. The AI's output is validated, so unknown or repeated task ids are ignored.

**Push notifications (Phase 10).** The client subscribes through the browser's `PushManager` using a VAPID key pair and hands the resulting subscription to `POST /api/push/subscribe`, stored one row per device in `PushSubscription`. Every minute, `reminderJob.js` runs the same due-soon/overdue/snooze rules the bell uses and sends a push through `pushService.js` (built on the `web-push` package) to every device the user has enabled, tracked by two new task fields (`pushedDueSoonAt`, `pushedOverdueAt`) so each alert goes out once. The service worker (`sw.js`) shows the notification on a `push` event and focuses or opens the app on tap. See `README-phase10.md` for the full write-up.

## Phase notes

The app was built in phases. The original step-by-step notes are still in the folder: `README-phase2.md` (MongoDB and task API), `README-phase3.md` (auth), `README-phase4.md` (task screen), `README-phase5.md` (AI), `README-phase7.md` (reminders), `README-phase8.md` (dashboard and calendar), `README-phase9.md` (planner) and `README-phase10.md` (push notifications). Everything they describe is covered above.
