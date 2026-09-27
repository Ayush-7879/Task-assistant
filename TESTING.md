# Testing

Two kinds of checks: automated tests for the server (run with one command), and a manual checklist for the screens.

## 1. Automated tests

You need MongoDB running (the same one the app uses) and `npm install` done in `server`.

```
cd server
npm test
```

That is all. There are no extra packages: the tests use Node's built-in test runner.

**Your real data is safe.** The tests create their own database called `task_assistant_test_<number>` and delete it when they finish. They refuse to run against any database whose name does not contain "test". To use a different MongoDB (for example Atlas), set `MONGODB_TEST_URI` in `server/.env`, for example `mongodb+srv://.../task_assistant_test`.

**No AI key needed.** The AI and chat tests talk to a small fake AI that the tests start themselves, so they are fast, free and give the same result every time. They check what our server does with the AI's answer, not how clever the AI is.

**No real push service needed either.** The push tests point subscriptions at a small fake HTTP server the tests start themselves (not Chrome's or Firefox's real push servers), so they run offline and don't need a browser.

Run one file, or one test by name:

```
node --test tests/chat.test.js
node --test --test-name-pattern="7 PM"
```

### What is covered

| File | Plan step | What it checks |
| --- | --- | --- |
| `auth.test.js` | Authentication | Register, login, hashed passwords, duplicate email, wrong password, bad / expired / tampered tokens, every private route needs a login |
| `tasks.test.js` | Task CRUD, invalid input | Create, read, edit, complete, reopen, delete, filters, search, ordering, validation errors, categories, users cannot touch each other's tasks |
| `reminders.test.js` | Reminder scheduling | When an alert appears (due soon, overdue), reminder windows, snooze, re-arming after a date change, no alerts for completed or undated tasks |
| `push.test.js` | Push notifications | Public-key endpoint on/off, subscribe/unsubscribe (auth, validation, ownership, replacing a device instead of duplicating it), sending a push and cleaning up a subscription the browser has thrown away (410) |
| `ai.test.js` | AI parsing | Sentence to task with the right time zone, missing AI setup, non-JSON or wrong-shape answers, bad key, outage, rate limit, task breakdown, priorities, summary |
| `chat.test.js` | Chat-to-action | "Go to the gym" creates a task, "Remind me to submit assignment tomorrow at 7 PM" gives the right time, complete and delete (with confirmation), ids that are not yours are ignored, saved chat history |
| `insights.test.js` | Dashboard | Statistics, streak, on-time rate, recommendations, the AI day planner (clock layout, no overlaps, working hours) |
| `security.test.js` | Security and errors | Broken or huge request bodies, database failure returns a generic 500 with no details, security headers, allowed origin, injection attempts |

If a test fails, the output shows which line failed and what it expected. Send me that text and I will fix it.

## 2. Manual checklist (tick as you go)

Start both servers (`npm run dev` in `server` and in `client`). Use a fresh account for a clean run.

### Login and accounts
- [ ] Register a new account. You land on the task screen.
- [ ] Refresh the page. You stay logged in.
- [ ] Log out. You return to the login page.
- [ ] Log in with a wrong password. You see "Invalid email or password".
- [ ] Register with a 5-character password. It is refused.
- [ ] In a private window, register a second user. They see none of the first user's tasks.

### Tasks
- [ ] Create a task with New task. It appears in the list.
- [ ] Edit it, tick it done, untick it, delete it (Delete asks you to confirm).
- [ ] Search, and try the All, Pending, Completed, Today and Upcoming buttons.
- [ ] A task with a past due date shows "Overdue" in red.
- [ ] Add and remove a category. Its tasks stay.

### Chat and AI (needs your AI key in `server/.env`)
- [ ] Quick add: type "Kal 10 baje DBMS assignment complete karna hai". A task appears due tomorrow at 10:00.
- [ ] Assistant: "I have to go to the gym". The task appears on the Tasks page.
- [ ] Assistant: "Remind me to submit assignment tomorrow at 7 PM". A task is created due tomorrow 19:00.
- [ ] Assistant: "I finished the gym task". It is marked done.
- [ ] Assistant: "Delete the gym task". Delete and Keep buttons appear. Nothing is deleted until you press Delete.
- [ ] Refresh the Assistant page. The conversation is still there. Clear chat empties it.
- [ ] Planner: Plan my day gives time blocks inside your working hours with no overlaps.
- [ ] With the AI lines empty in `.env`, the app says "AI is not set up" and normal task creation still works.

### Reminders and notifications
- [ ] Create a task due in 3 minutes. Within a minute the bell shows a count.
- [ ] Turn on notifications when asked. A pop-up appears.
- [ ] Snooze 10 min hides the alert. Done completes the task.
- [ ] When the time passes, the task moves to Overdue.

### Push notifications (needs `VAPID_*` in `server/.env` and `VITE_VAPID_PUBLIC_KEY` in `client/.env`; needs the production build — `npm run build && npm run preview` in `client`)
- [ ] The bell shows "Get alerts even with the app closed." with a **Turn on** button.
- [ ] Turning it on asks for notification permission, then the button changes to **Turn off**.
- [ ] Close every tab. Create a task due in a couple of minutes. Within a minute, a system notification appears with the app fully closed.
- [ ] Tapping the notification opens (or focuses) the app.
- [ ] **Turn off** stops further push alerts on that device; the bell's pop-up alerts still work as before.
- [ ] With `VAPID_*` left empty in `server/.env`, the bell shows no push option, and everything else is unaffected.

### Screens
- [ ] Dashboard numbers match your tasks (complete one and refresh: "Done today" goes up).
- [ ] Calendar shows a task on the right day.
- [ ] Sun/moon button switches light and dark, and the choice stays after a refresh.

### Phone and install
- [ ] Narrow the browser window (or use your phone). The bottom tab bar and the + button appear.
- [ ] Forms slide up from the bottom. Tapping a field does not zoom the page on iPhone.
- [ ] `npm run build` then `npm run preview` in `client`: the Install button appears in Chrome or Edge.
- [ ] After installing, the app opens full screen from its icon.

### Errors
- [ ] Stop the server and refresh: the page says it cannot reach the API, and works again after you restart.
- [ ] Give the AI a wrong key: you see a clear message, not a crash.

## 3. Trying the API by hand

Open `server/tests/api.http` in VS Code with the "REST Client" extension (or copy the requests into Thunder Client or Postman). Run Register first, paste the token into the `@token` line at the top, then try the others.

## Final demo (the plan's end-to-end example)

1. Log in.
2. Assistant: "Add gym task for today". The task appears on the Tasks page.
3. Set a reminder for a few minutes from now.
4. The reminder arrives (bell and pop-up).
5. Mark the task completed.
