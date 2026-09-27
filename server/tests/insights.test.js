import { describe, it, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { createHarness, isoIn, MIN, HOUR, DAY, localDate, addDays } from "./helpers.js";

// Dashboard numbers, recommendations and the AI day planner.
const t = await createHarness();
after(() => t.stop());
beforeEach(() => t.ai.reset());

const TZ = "?tz=Asia/Kolkata";
const tomorrow = () => addDays(localDate(new Date()), 1);
// 10:00 in Asia/Kolkata on a given date, as an ISO string (10:00 IST = 04:30 UTC).
const tenAmIst = (date) => `${date}T04:30:00.000Z`;

describe("dashboard statistics", () => {
  it("a brand-new account shows zeros, not errors", async () => {
    const u = await t.register("statsnew");
    const res = await t.call("GET", `/api/stats/overview${TZ}`, { token: u.token });
    assert.equal(res.status, 200);
    assert.equal(res.body.total, 0);
    assert.deepEqual(res.body.status, { pending: 0, in_progress: 0, completed: 0 });
    assert.deepEqual(res.body.completed, { today: 0, week: 0, month: 0 });
    assert.equal(res.body.overdue, 0);
    assert.equal(res.body.streak, 0);
    assert.equal(res.body.onTimeRate, null);
  });

  it("counts done today, the streak, overdue and open work by priority", async () => {
    const u = await t.register("statscount");
    const finished = await t.makeTask(u.token, { title: "Finish me", priority: "high" });
    await t.makeTask(u.token, { title: "Late one", priority: "medium", dueAt: isoIn(-2 * HOUR) });
    await t.makeTask(u.token, { title: "Open low", priority: "low" });
    await t.call("PATCH", `/api/tasks/${finished.id}/complete`, { token: u.token });

    const { body } = await t.call("GET", `/api/stats/overview${TZ}`, { token: u.token });
    assert.equal(body.total, 3);
    assert.equal(body.status.completed, 1);
    assert.equal(body.completed.today, 1);
    assert.ok(body.completed.week >= 1 && body.completed.month >= 1);
    assert.equal(body.streak, 1);
    assert.equal(body.overdue, 1);
    assert.deepEqual(body.priority, { high: 0, medium: 1, low: 1 }); // open tasks only
  });

  it("on-time rate compares completion time with the due time", async () => {
    const u = await t.register("ontime");
    const early = await t.makeTask(u.token, { dueAt: isoIn(1 * DAY) });
    const late = await t.makeTask(u.token, { dueAt: isoIn(-1 * HOUR) });
    await t.call("PATCH", `/api/tasks/${early.id}/complete`, { token: u.token });
    await t.call("PATCH", `/api/tasks/${late.id}/complete`, { token: u.token });
    const { body } = await t.call("GET", `/api/stats/overview${TZ}`, { token: u.token });
    assert.equal(body.onTimeSample, 2);
    assert.equal(body.onTimeRate, 50);
  });

  it("an unknown time zone does not break the request", async () => {
    const u = await t.register("badtz");
    const res = await t.call("GET", "/api/stats/overview?tz=Not/AZone", { token: u.token });
    assert.equal(res.status, 200);
  });

  it("the trend has one entry per day and limits how far back it goes", async () => {
    const u = await t.register("trend");
    await t.makeTask(u.token);
    const week = await t.call("GET", `/api/stats/trend${TZ}&days=7`, { token: u.token });
    assert.equal(week.body.length, 7);
    assert.equal(week.body.at(-1).date, localDate(new Date()));
    assert.equal(week.body.at(-1).created, 1);
    const huge = await t.call("GET", `/api/stats/trend${TZ}&days=500`, { token: u.token });
    assert.equal(huge.body.length, 90);
  });

  it("groups tasks by category, including uncategorised ones", async () => {
    const u = await t.register("bycat");
    const cat = (await t.call("POST", "/api/categories", { token: u.token, body: { name: "Health" } })).body;
    await t.makeTask(u.token, { category: cat.id });
    await t.makeTask(u.token, { category: cat.id });
    await t.makeTask(u.token);
    const res = await t.call("GET", "/api/stats/by-category", { token: u.token });
    const byName = Object.fromEntries(res.body.map((r) => [r.name, r.count]));
    assert.equal(byName.Health, 2);
    assert.equal(byName.Uncategorized, 1);
    assert.equal(res.body[0].name, "Health"); // biggest first
  });

  it("never counts another user's tasks", async () => {
    const a = await t.register("statsA");
    const b = await t.register("statsB");
    await t.makeTask(a.token);
    const { body } = await t.call("GET", `/api/stats/overview${TZ}`, { token: b.token });
    assert.equal(body.total, 0);
  });
});

describe("recommendations", () => {
  it("an empty account has nothing to recommend", async () => {
    const u = await t.register("recempty");
    const { body } = await t.call("GET", "/api/recommendations", { token: u.token });
    assert.equal(body.next, null);
    assert.equal(body.items[0].type, "clear");
  });

  it("puts overdue work first and picks it as the task to start with", async () => {
    const u = await t.register("recoverdue");
    const late = await t.makeTask(u.token, { title: "Overdue report", priority: "low", dueAt: isoIn(-3 * HOUR) });
    await t.makeTask(u.token, { title: "Important but later", priority: "high", dueAt: isoIn(2 * DAY) });
    const { body } = await t.call("GET", "/api/recommendations", { token: u.token });
    assert.equal(body.items[0].type, "overdue");
    assert.equal(body.items[0].severity, "high");
    assert.equal(body.items[0].tasks[0].id, late.id);
    assert.equal(body.next.id, late.id);
    assert.ok(body.next.why.includes("It is overdue"));
  });

  it("warns about high-priority tasks that have no due date", async () => {
    const u = await t.register("recnodue");
    await t.makeTask(u.token, { title: "Big thing", priority: "high" });
    const { body } = await t.call("GET", "/api/recommendations", { token: u.token });
    assert.ok(body.items.some((i) => i.type === "no_due_date"));
  });

  it("warns when one day is packed", async () => {
    const u = await t.register("recbusy");
    for (let i = 0; i < 5; i += 1) await t.makeTask(u.token, { title: `Busy ${i}`, dueAt: tenAmIst(tomorrow()) });
    const { body } = await t.call("GET", "/api/recommendations", { token: u.token });
    const busy = body.items.find((i) => i.type === "busy_day");
    assert.ok(busy, "expected a heavy-day warning");
    assert.match(busy.message, /Tomorrow/);
  });

  it("flags tasks that have not been touched for over two weeks", async () => {
    const u = await t.register("recstale");
    const task = await t.makeTask(u.token, { title: "Forgotten" });
    await t.models.Task.collection.updateOne(
      { _id: new t.mongoose.Types.ObjectId(task.id) },
      { $set: { updatedAt: new Date(Date.now() - 20 * DAY) } }
    );
    const { body } = await t.call("GET", "/api/recommendations", { token: u.token });
    assert.ok(body.items.some((i) => i.type === "stale"));
  });

  it("only looks at your own tasks", async () => {
    const a = await t.register("recA");
    const b = await t.register("recB");
    await t.makeTask(a.token, { title: "A overdue", dueAt: isoIn(-HOUR) });
    const { body } = await t.call("GET", "/api/recommendations", { token: b.token });
    assert.equal(body.next, null);
  });
});

describe("AI day planner", () => {
  // The fake AI plans every task it is sent, 30 minutes each, in the order received.
  const planEverything = (minutes = 30) => (request) => ({
    plan: JSON.parse(request.messages.at(-1).content).map((x) => ({ id: x.id, minutes, reason: "Because." })),
    tip: "You can do this.",
  });

  it("lays the chosen tasks out on the clock without overlaps, inside your working hours", async () => {
    const u = await t.register("plan");
    const t1 = await t.makeTask(u.token, { title: "First" });
    const t2 = await t.makeTask(u.token, { title: "Second" });
    t.ai.reply(() => ({
      plan: [
        { id: t1.id, minutes: 30, reason: "Start here" },
        { id: t2.id, minutes: 45, reason: "Then this" },
        { id: "64b0000000000000000000ff", minutes: 60, reason: "Not a real task" },
      ],
      tip: "Go.",
    }));

    const res = await t.call("POST", "/api/ai/plan", { token: u.token, body: { day: "tomorrow", startHour: 9, endHour: 18 } });
    assert.equal(res.status, 200);
    assert.equal(res.body.items.length, 2); // the invented id is ignored
    assert.equal(res.body.items[0].startAt, `${tomorrow()}T03:30:00.000Z`); // 09:00 in Asia/Kolkata
    assert.equal(res.body.items[0].endAt, `${tomorrow()}T04:00:00.000Z`);
    assert.equal(res.body.items[1].startAt, `${tomorrow()}T04:10:00.000Z`); // 10-minute break
    assert.equal(res.body.items[1].endAt, `${tomorrow()}T04:55:00.000Z`);
    assert.equal(res.body.availableMinutes, 540);
    assert.equal(res.body.tip, "Go.");
    assert.equal(res.body.timeZone, "Asia/Kolkata");
  });

  it("never plans past the end of the working day, and lists due tasks that did not fit", async () => {
    const u = await t.register("planfull");
    await t.makeTask(u.token, { title: "Huge" });
    await t.makeTask(u.token, { title: "Due tomorrow", dueAt: tenAmIst(tomorrow()) });
    t.ai.reply(planEverything(300)); // two blocks of 300 minutes cannot fit in 540

    const res = await t.call("POST", "/api/ai/plan", { token: u.token, body: { day: "tomorrow", startHour: 9, endHour: 18 } });
    assert.equal(res.body.items.length, 1);
    assert.ok(new Date(res.body.items[0].endAt) <= new Date(res.body.window.end));
    assert.deepEqual(res.body.deferred.map((d) => d.title), ["Due tomorrow"]);
  });

  it("only sends your own open tasks to the AI", async () => {
    const a = await t.register("planA");
    const b = await t.register("planB");
    await t.makeTask(a.token, { title: "Mine" });
    await t.makeTask(b.token, { title: "Not mine" });
    t.ai.reply(planEverything());
    await t.call("POST", "/api/ai/plan", { token: a.token, body: { day: "tomorrow" } });
    assert.deepEqual(t.ai.lastUserJson().map((x) => x.title), ["Mine"]);
  });

  it("does not call the AI when there is nothing to plan", async () => {
    const u = await t.register("plannone");
    const res = await t.call("POST", "/api/ai/plan", { token: u.token, body: { day: "tomorrow" } });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.items, []);
    assert.match(res.body.note, /no open tasks/i);
    assert.equal(t.ai.requests.length, 0);
  });

  it("rejects working hours that end before they start", async () => {
    const u = await t.register("planbad");
    const res = await t.call("POST", "/api/ai/plan", { token: u.token, body: { startHour: 18, endHour: 9 } });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "VALIDATION_ERROR");
  });

  it("says so when today's working window has already passed", async (ctx) => {
    const hourNow = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
    if (hourNow < 1) return ctx.skip("Only possible after 01:00 in Asia/Kolkata");
    const u = await t.register("planpast");
    await t.makeTask(u.token);
    const res = await t.call("POST", "/api/ai/plan", { token: u.token, body: { day: "today", startHour: 0, endHour: 1 } });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.items, []);
    assert.match(res.body.note, /already passed/i);
    assert.equal(t.ai.requests.length, 0);
  });
});
