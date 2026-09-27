# Phase 9 — AI daily planning and smart recommendations

No new packages. Restart the server (`rs` in nodemon). AI planning needs the AI lines from Phase 5 in `server/.env`. Recommendations work without AI.

## Try it

1. Open **Planner** (top nav, or the button on the task screen).
2. **Plan my day:** pick Today or Tomorrow and your working hours, then click **Plan my day**. You get time blocks with a short reason for each task, plus a tip. Tasks that are due but didn't fit appear under "Didn't fit in this plan". Click **Mark done** on any block.
3. **Start with this:** the single best task to do next, with the reasons (overdue, due today, high priority, quick to finish).
4. **Recommendation cards:** overdue tasks, tasks due today, heavy days in the next 7 days, high-priority tasks with no due date, due-soon tasks without an estimate, and tasks untouched for 2 weeks.

## How it works

- The AI only chooses which tasks to do, in what order, and for how many minutes. The server places them on the clock (starting from the next quarter hour if planning today, with 10-minute gaps) and drops anything that would run past your end time.
- Task titles are sent to your AI provider, same as the other AI features. Use Ollama for fully private use.
- Recommendations are plain rules on your own tasks: instant, free, and they don't use your 40-per-hour AI limit. The plan does.
- Add time estimates to your tasks for better plans.

## Done-check

- With several open tasks, Plan my day returns blocks in order, none overlapping, all inside your working hours.
- Planning "today" after your end hour shows "The working window for today has already passed".
- With the AI lines empty, the plan shows "AI is not set up", and the recommendations still load.
- A new account with no tasks shows "No open tasks" and no errors.
- Another user's tasks never appear.

## API added

| Method | URL |
| --- | --- |
| POST | /api/ai/plan `{day: "today" or "tomorrow", startHour, endHour}` |
| GET | /api/recommendations |

## Limit

Plan blocks are a suggestion shown on the Planner page. They are not saved to your tasks or calendar, and re-planning may give a different order.
