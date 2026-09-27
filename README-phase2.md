# Phase 2 — MongoDB and task API

## 1. MongoDB

Choose one:

- **Local:** install MongoDB Community Server (mongodb.com/try/download/community). Keep "Install as a Service" ticked so it runs automatically. Default address: `mongodb://127.0.0.1:27017`. Test it in MongoDB Compass with that address.
- **Cloud (no install):** create a free MongoDB Atlas cluster, add a database user, allow your IP, and copy the connection string.

## 2. Configure

Copy `server/.env.example` to `server/.env` (a new file, not the example). Set:

```
MONGODB_URI=mongodb://127.0.0.1:27017/task_assistant
```

For Atlas, paste your Atlas connection string instead, adding `/task_assistant` before the `?`. Real passwords go only in `.env`, never in `.env.example`.

The old `DB_HOST`, `DB_USER` and `DB_PASSWORD` lines are no longer used.

## 3. Install and seed

```
cd server
npm install
npm run db:setup
```

Expected output ends with `Database is ready.`

## 4. Run and test

```
npm run dev
```

You should see `MongoDB connected: task_assistant` and `API running on http://localhost:5000`.

- http://localhost:5000/api/health/db  ->  `{"status":"ok","database":"task_assistant","tasks":2}`
- http://localhost:5000/api/tasks      ->  the two sample tasks

Test the rest in Thunder Client (VS Code extension) or Postman:

| Method | URL | Body (JSON) |
| --- | --- | --- |
| POST | /api/tasks | `{"title":"Test task","priority":"high","dueAt":"2026-10-01T10:00:00Z"}` |
| PUT | /api/tasks/<id> | `{"title":"Renamed","status":"in_progress"}` |
| PATCH | /api/tasks/<id>/complete | (none) |
| GET | /api/tasks?status=pending&q=dbms | |
| DELETE | /api/tasks/<id> | |

Use an `id` from the GET response. Dates are stored in UTC. Until Phase 3 every request acts as the demo user.

## Cleanup

Delete these two unused files from `server/src/db`: `pool.js` and `schema.sql` (left over from the MySQL version).

## Phase 2 done-check

- `npm run db:setup` succeeds.
- Tasks created through the API show up in MongoDB Compass under `task_assistant` > `tasks`.
- An empty title returns 400 and an unknown id returns 404.
