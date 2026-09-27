# Phase 8 — Dashboard and Calendar

No new packages. Restart the server (`rs` in nodemon) so the new routes load. The client picks up the new pages on its own.

## Try it

1. Log in. The task screen now has **Calendar** and **Dashboard** buttons (and both pages have a top nav).
2. **Dashboard:** shows done today, due today, overdue, streak, a created-vs-completed chart (7, 14 or 30 days), on-time completion rate, and breakdowns by priority, status and category.
3. **Calendar:** month grid, Monday first. Tasks with a due date appear on their day, coloured by priority. Click a task to edit it. Hover a day and press **+** to add a task due at 9:00 that day. Use the arrows and **Today** to move between months.

## Done-check

- Stats match the task list: complete a task and refresh, "Done today" goes up by one.
- A new account shows zeros and a friendly message, not errors.
- Another user's tasks never appear in your stats or calendar.
- A task due 26 Sep 10:00 appears on 26 Sep in the calendar (your local time zone, IST).
- Streak: completing a task today keeps or extends the streak. With none done yet today, the streak still counts up to yesterday.

## API added

| Method | URL |
| --- | --- |
| GET | /api/stats/overview?tz=Asia/Calcutta |
| GET | /api/stats/trend?tz=Asia/Calcutta&days=14 |
| GET | /api/stats/by-category |

The calendar reuses `GET /api/tasks?from=&to=`. A `{user, completedAt}` index was added to the Task model for the stats queries.

## Notes

- Day boundaries use the time zone the browser sends, so "today" and the streak follow your local midnight.
- The on-time rate covers tasks completed in the last 90 days that had a due date.
- Charts are plain SVG, so nothing extra is installed.
