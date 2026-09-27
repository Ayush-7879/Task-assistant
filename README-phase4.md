# Phase 4 — Task management (MVP)

No new packages. Restart the server (`rs` in the nodemon terminal) so it loads the new categories routes. The client reloads by itself.

## Try it

1. Log in. You see "Your tasks" with search and filters.
2. Click **Categories**: Study, Work and Personal are created on first load. Add or remove your own.
3. Click **New task**, fill the form and save. It appears in the list.
4. Tick the checkbox to complete it, untick to reopen. Use **Edit** and **Delete** (Delete asks you to confirm).
5. Use the search box and the status, priority and category filters.
6. Give a task a past due date: it shows "Overdue" in red.

## Done-check

- Create, edit, complete, reopen, filter and delete all work.
- Removing a category keeps its tasks, just without a category.
- A second user sees none of your tasks or categories.
- Tag this commit `v0.1-mvp` if you use Git.

## API added

| Method | URL |
| --- | --- |
| GET | /api/categories |
| POST | /api/categories `{name, color}` |
| DELETE | /api/categories/:id |

## Look and feel

Colors live in `client/src/index.css` under `@theme` (ink navy, warm ivory, muted teal). Change them there and the whole app follows.
