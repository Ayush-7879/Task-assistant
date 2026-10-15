import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { createHarness, HOUR, DAY } from "./helpers.js";

const t = await createHarness();
after(() => t.stop());

const iso = (d) => new Date(d).toISOString();
const list = async (token) => (await t.call("GET", "/api/tasks", { token })).body;
const series = (tasks, id) => tasks.filter((x) => x.seriesId === id).sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt));
const create = (token, body) => t.call("POST", "/api/tasks", { token, body: { title: "Standup meeting", ...body } });

describe("repeating tasks", () => {
  it("every day: one task per day until the end date, same clock time", async () => {
    const u = await t.register("daily");
    const start = new Date(Date.now() + 2 * HOUR);
    const until = new Date(start.getTime() + 4 * DAY + HOUR);
    const first = await create(u.token, { dueAt: iso(start), repeat: "daily", repeatUntil: iso(until) });
    assert.equal(first.status, 201);
    assert.equal(first.body.repeat, "daily");
    assert.ok(first.body.seriesId);

    const all = series(await list(u.token), first.body.seriesId);
    assert.equal(all.length, 5);
    all.forEach((x, i) => assert.equal(iso(x.dueAt), iso(start.getTime() + i * DAY)));
    assert.ok(all.every((x) => x.title === "Standup meeting" && x.status === "pending"));
  });

  it("every weekday skips Saturday and Sunday", async () => {
    const u = await t.register("weekday");
    // the next Friday 04:00 UTC at least 2 days away
    const d = new Date(Date.now() + 2 * DAY);
    d.setUTCHours(4, 0, 0, 0);
    while (d.getUTCDay() !== 5) d.setUTCDate(d.getUTCDate() + 1);
    const until = new Date(d.getTime() + 6 * DAY + 12 * HOUR); // through the next Thursday
    const first = await create(u.token, { dueAt: iso(d), repeat: "weekdays", repeatUntil: iso(until) });
    const days = series(await list(u.token), first.body.seriesId).map((x) => new Date(x.dueAt).getUTCDay());
    assert.deepEqual(days, [5, 1, 2, 3, 4]);
  });

  it("every week and every month", async () => {
    const u = await t.register("weekly");
    const start = new Date(Date.now() + HOUR);
    const wk = await create(u.token, { dueAt: iso(start), repeat: "weekly", repeatUntil: iso(start.getTime() + 22 * DAY) });
    assert.equal(series(await list(u.token), wk.body.seriesId).length, 4);

    // a month-end task keeps its day: 31 Jan, 28 Feb, 31 Mar, 30 Apr (not 28 Mar, 28 Apr)
    const mo = await create(u.token, { dueAt: "2026-01-31T04:00:00.000Z", repeat: "monthly", repeatUntil: "2026-04-30T23:00:00.000Z" });
    const days = series(await list(u.token), mo.body.seriesId).map((x) => iso(x.dueAt).slice(0, 10));
    assert.deepEqual(days, ["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]);
  });

  it("a repeating task needs a due time, otherwise it is just one task", async () => {
    const u = await t.register("nodue");
    const r = await create(u.token, { repeat: "daily" });
    assert.equal(r.status, 201);
    assert.equal(r.body.repeat, "none");
    assert.equal(r.body.seriesId, null);
    assert.equal((await list(u.token)).length, 1);
  });

  it("refuses an unknown repeat value", async () => {
    const u = await t.register("badrepeat");
    const r = await create(u.token, { dueAt: iso(Date.now() + HOUR), repeat: "hourly" });
    assert.equal(r.status, 400);
  });

  it("completing one day does not touch the other days", async () => {
    const u = await t.register("complete");
    const start = new Date(Date.now() + HOUR);
    const first = await create(u.token, { dueAt: iso(start), repeat: "daily", repeatUntil: iso(start.getTime() + 2 * DAY + HOUR) });
    const done = await t.call("PATCH", `/api/tasks/${first.body.id}/complete`, { token: u.token });
    assert.equal(done.status, 200);
    const all = series(await list(u.token), first.body.seriesId);
    assert.deepEqual(all.map((x) => x.status), ["completed", "pending", "pending"]);
  });

  it("each day starts with its steps un-ticked", async () => {
    const u = await t.register("steps");
    const start = new Date(Date.now() + HOUR);
    const first = await create(u.token, {
      dueAt: iso(start),
      repeat: "daily",
      repeatUntil: iso(start.getTime() + DAY + HOUR),
      subtasks: [{ title: "Prepare notes", done: true }, { title: "Join call", done: true }],
    });
    const all = series(await list(u.token), first.body.seriesId);
    assert.equal(all.length, 2);
    assert.ok(all[1].subtasks.length === 2 && all[1].subtasks.every((s) => s.done === false));
  });

  it("with no end date it keeps about 30 days ahead, and the list tops it up later", async () => {
    const u = await t.register("open");
    const start = new Date(Date.now() + HOUR);
    const first = await create(u.token, { dueAt: iso(start), repeat: "daily" });
    const before = series(await list(u.token), first.body.seriesId);
    assert.ok(before.length >= 29 && before.length <= 31, `got ${before.length}`);
    const lastBefore = new Date(before.at(-1).dueAt).getTime();

    // time passes: move the whole series 20 days into the past, then open the list again
    await t.models.Task.updateMany({ seriesId: first.body.seriesId }, [
      { $set: { dueAt: { $subtract: ["$dueAt", 20 * DAY] }, seriesGeneratedUntil: { $subtract: ["$seriesGeneratedUntil", 20 * DAY] }, seriesStart: { $subtract: ["$seriesStart", 20 * DAY] } } },
    ]);
    const after = series(await list(u.token), first.body.seriesId);
    assert.ok(after.length > before.length, "the series was extended");
    const lastAfter = new Date(after.at(-1).dueAt).getTime();
    assert.ok(lastAfter > lastBefore - 20 * DAY + 15 * DAY);
    assert.equal(new Set(after.map((x) => iso(x.dueAt))).size, after.length, "no day appears twice");
    // calling again adds nothing more
    assert.equal(series(await list(u.token), first.body.seriesId).length, after.length);
  });

  it("an end date is never passed when the list tops the series up", async () => {
    const u = await t.register("ends");
    const start = new Date(Date.now() + HOUR);
    const first = await create(u.token, { dueAt: iso(start), repeat: "daily", repeatUntil: iso(start.getTime() + 3 * DAY + HOUR) });
    // time passes: every day and the end date are 40 days older
    await t.models.Task.updateMany({ seriesId: first.body.seriesId }, [
      { $set: { dueAt: { $subtract: ["$dueAt", 40 * DAY] }, repeatUntil: { $subtract: ["$repeatUntil", 40 * DAY] }, seriesGeneratedUntil: { $subtract: ["$seriesGeneratedUntil", 40 * DAY] }, seriesStart: { $subtract: ["$seriesStart", 40 * DAY] } } },
    ]);
    const all = series(await list(u.token), first.body.seriesId);
    assert.equal(all.length, 4, "nothing is made after the end date");
    assert.equal(series(await list(u.token), first.body.seriesId).length, 4);
  });

  it("deleting with 'this and all upcoming' keeps earlier and completed days", async () => {
    const u = await t.register("del");
    const start = new Date(Date.now() + HOUR);
    const first = await create(u.token, { dueAt: iso(start), repeat: "daily", repeatUntil: iso(start.getTime() + 5 * DAY + HOUR) });
    let all = series(await list(u.token), first.body.seriesId);
    assert.equal(all.length, 6);
    await t.call("PATCH", `/api/tasks/${all[4].id}/complete`, { token: u.token }); // day 5 done already
    const res = await t.call("DELETE", `/api/tasks/${all[2].id}?series=1`, { token: u.token });
    assert.equal(res.status, 204);
    all = series(await list(u.token), first.body.seriesId);
    // days 1, 2 stay (earlier); days 3, 4 and 6 are gone; the completed day 5 stays as a record
    assert.deepEqual(all.map((x) => x.status), ["pending", "pending", "completed"]);
    // and opening the list again never brings the deleted days back
    assert.equal(series(await list(u.token), first.body.seriesId).length, 3);
  });

  it("a plain delete removes only that day", async () => {
    const u = await t.register("del1");
    const start = new Date(Date.now() + HOUR);
    const first = await create(u.token, { dueAt: iso(start), repeat: "daily", repeatUntil: iso(start.getTime() + 2 * DAY + HOUR) });
    const all = series(await list(u.token), first.body.seriesId);
    await t.call("DELETE", `/api/tasks/${all[1].id}`, { token: u.token });
    assert.equal(series(await list(u.token), first.body.seriesId).length, 2);
  });

  it("a day deleted on its own does not come back, even the last one", async () => {
    const u = await t.register("lastday");
    const start = new Date(Date.now() + HOUR);
    const first = await create(u.token, { dueAt: iso(start), repeat: "daily", repeatUntil: iso(start.getTime() + 3 * DAY + HOUR) });
    let all = series(await list(u.token), first.body.seriesId);
    assert.equal(all.length, 4);
    await t.call("DELETE", `/api/tasks/${all[3].id}`, { token: u.token });
    all = series(await list(u.token), first.body.seriesId);
    assert.equal(all.length, 3);
    assert.equal(series(await list(u.token), first.body.seriesId).length, 3);
  });

  it("making an existing task repeat starts a series from it", async () => {
    const u = await t.register("later");
    const start = new Date(Date.now() + HOUR);
    const plain = await create(u.token, { dueAt: iso(start) });
    assert.equal(plain.body.seriesId, null);
    const upd = await t.call("PUT", `/api/tasks/${plain.body.id}`, { token: u.token, body: { repeat: "daily", repeatUntil: iso(start.getTime() + 2 * DAY + HOUR) } });
    assert.equal(upd.status, 200);
    assert.ok(upd.body.seriesId);
    assert.equal(series(await list(u.token), upd.body.seriesId).length, 3);
  });

  it("one person's series never shows in another person's list", async () => {
    const a = await t.register("ownerA");
    const b = await t.register("ownerB");
    const start = new Date(Date.now() + HOUR);
    await create(a.token, { dueAt: iso(start), repeat: "daily", repeatUntil: iso(start.getTime() + DAY + HOUR) });
    assert.equal((await list(b.token)).length, 0);
  });
});
