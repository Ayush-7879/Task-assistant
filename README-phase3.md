# Phase 3 — Authentication

## Setup

1. In `server/.env` set a long random secret (at least 16 characters):
   ```
   JWT_SECRET=<any long random text you make up>
   ```
   Keep it out of `.env.example` and never share it.
2. Restart the server (`npm run dev` in `server`). The client needs no new packages.

## Try it

1. Open http://localhost:5173. You are sent to the login page.
2. Click Register, create an account, and you land on the Home page.
3. Refresh: you stay logged in. Click Log out: you return to the login page.

## Done-check

- Open http://localhost:5000/api/tasks in the browser: it returns 401 (no token).
- Register a second user in a private window: they see 0 tasks while user A's tasks stay hidden.
- Wrong password shows "Invalid email or password".
- A password shorter than 8 characters is rejected.

## API added

| Method | URL | Notes |
| --- | --- | --- |
| POST | /api/auth/register | `{name, email, password}` returns `{token, user}` |
| POST | /api/auth/login | `{email, password}` returns `{token, user}` |
| GET | /api/auth/me | needs `Authorization: Bearer <token>` |

All `/api/tasks` routes now need that header.
