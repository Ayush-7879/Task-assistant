import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { createHarness, isoIn, MIN, HOUR, DAY } from "./helpers.js";

const t = await createHarness();
after(() => t.stop());

const inAlerts = (res, id) => [...res.body.upcoming, ...res.body.overdue].some((x) => x.id === id);

describe("when a reminder becomes visible", () => {
  it("a task due in 3 minutes shows as due soon (default reminder is 30 minutes before)", async () => {
    const u = await t.register("soon");
    const task = await t.makeTask(u.token, { title: "Submit assignment", dueAt: isoIn(3 * MIN) });
    const res = await t.call("GET", "/api/reminders/upcoming", { token: u.token });
    assert.equal(res.status, 200);
    const found = res.body.upcoming.find((x) => x.id === task.id);
    assert.ok(found, "task should be in the due-soon list");
    assert.ok(found.minutesLeft >= 1 && found.minutesLeft <= 3);
  });

  it("a task outside its reminder window is not shown yet", async () => {
    const u = await t.register("notyet");
    const task = await t.makeTask(u.token, { dueAt: isoIn(2 * HOUR), remindBefore: 30 });
    const res = await t.call("GET", "/api/reminders/upcoming", { token: u.token });
    assert.equal(inAlerts(res, task.id), false);
  });

  it("a longer reminder time brings the alert forward", async () => {
    const u = await t.register("early");
    const task = await t.makeTask(u.token, { dueAt: isoIn(2 * HOUR), remindBefore: 180 });
    const res = await t.call("GET", "/api/reminders/upcoming", { token: u.token });
    assert.ok(res.body.upcoming.some((x) => x.id === task.id));
  });

  it("a past-due task is listed as overdue", async () => {
    const u = await t.register("late");
    const task = await t.makeTask(u.token, { dueAt: isoIn(-30 * MIN) });
    const res = await t.call("GET", "/api/reminders/upcoming", { token: u.token });
    const found = res.body.overdue.find((x) => x.id === task.id);
    assert.ok(found);
    assert.ok(found.minutesLate >= 29);
  });

  it("a task with no due date never appears", async () => {
    const u = await t.register("nodue");
    const task = await t.makeTask(u.token);
    const res = await t.call("GET", "/api/reminders/upcoming", { token: u.token });
    assert.equal(inAlerts(res, task.id), false);
  });

  it("a completed task never appears", async () => {
    const u = await t.register("completed");
    const task = await t.makeTask(u.token, { dueAt: isoIn(-1 * HOUR) });
    await t.call("PATCH", `/api/tasks/${task.id}/complete`, { token: u.token });
    const res = await t.call("GET", "/api/reminders/upcoming", { token: u.token });
    assert.equal(inAlerts(res, task.id), false);
  });

  it("shows at most 20 overdue tasks", async () => {
    const u = await t.register("many");
    for (let i = 0; i < 22; i += 1) await t.makeTask(u.token, { title: `Late ${i}`, dueAt: isoIn(-(i + 1) * MIN) });
    const res = await t.call("GET", "/api/reminders/upcoming", { token: u.token });
    assert.equal(res.body.overdue.length, 20);
  });

  it("never shows another user's alerts", async () => {
    const a = await t.register("alertsA");
    const b = await t.register("alertsB");
    const task = await t.makeTask(a.token, { dueAt: isoIn(5 * MIN) });
    const res = await t.call("GET", "/api/reminders/upcoming", { token: b.token });
    assert.equal(inAlerts(res, task.id), false);
  });
});

describe("snooze", () => {
  it("hides the alert for the chosen time", async () => {
    const u = await t.register("snooze");
    const task = await t.makeTask(u.token, { dueAt: isoIn(5 * MIN) });

    const snooze = await t.call("POST", `/api/reminders/${task.id}/snooze`, { token: u.token, body: { minutes: 10 } });
    assert.equal(snooze.status, 200);
    const until = new Date(snooze.body.snoozedUntil).getTime();
    assert.ok(Math.abs(until - (Date.now() + 10 * MIN)) < 5000, "snoozed for about 10 minutes");

    const res = await t.call("GET", "/api/reminders/upcoming", { token: u.token });
    assert.equal(inAlerts(res, task.id), false);
  });

  it("the alert returns once the snooze has ended", async () => {
    const u = await t.register("snoozeover");
    const task = await t.makeTask(u.token, { dueAt: isoIn(5 * MIN) });
    await t.models.Task.updateOne({ _id: task.id }, { $set: { snoozedUntil: new Date(Date.now() - MIN) } });
    const res = await t.call("GET", "/api/reminders/upcoming", { token: u.token });
    assert.equal(inAlerts(res, task.id), true);
  });

  it("editing the due date cancels an active snooze", async () => {
    const u = await t.register("snoozeedit");
    const task = await t.makeTask(u.token, { dueAt: isoIn(5 * MIN) });
    await t.call("POST", `/api/reminders/${task.id}/snooze`, { token: u.token, body: { minutes: 60 } });
    await t.call("PUT", `/api/tasks/${task.id}`, { token: u.token, body: { dueAt: isoIn(6 * MIN) } });
    const res = await t.call("GET", "/api/reminders/upcoming", { token: u.token });
    assert.equal(inAlerts(res, task.id), true);
  });

  it("rejects invalid snooze requests", async () => {
    const u = await t.register("snoozebad");
    const task = await t.makeTask(u.token, { dueAt: isoIn(5 * MIN) });
    assert.equal((await t.call("POST", `/api/reminders/${task.id}/snooze`, { token: u.token, body: { minutes: 0 } })).status, 400);
    assert.equal((await t.call("POST", `/api/reminders/${task.id}/snooze`, { token: u.token, body: { minutes: 5000 } })).status, 400);
    assert.equal((await t.call("POST", "/api/reminders/not-an-id/snooze", { token: u.token, body: {} })).status, 400);
    assert.equal((await t.call("POST", "/api/reminders/64b000000000000000000001/snooze", { token: u.token, body: {} })).status, 404);
  });

  it("cannot snooze someone else's task", async () => {
    const a = await t.register("snoozeA");
    const b = await t.register("snoozeB");
    const task = await t.makeTask(a.token, { dueAt: isoIn(5 * MIN) });
    const res = await t.call("POST", `/api/reminders/${task.id}/snooze`, { token: b.token, body: { minutes: 10 } });
    assert.equal(res.status, 404);
    const row = await t.models.Task.findById(task.id);
    assert.equal(row.snoozedUntil, null);
  });
});

describe("far-away tasks", () => {
  it("a task due in 10 days is not an alert", async () => {
    const u = await t.register("far");
    const task = await t.makeTask(u.token, { dueAt: isoIn(10 * DAY), remindBefore: 10080 });
    const res = await t.call("GET", "/api/reminders/upcoming", { token: u.token });
    assert.equal(inAlerts(res, task.id), false);
  });
});
