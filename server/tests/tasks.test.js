import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { createHarness, isoIn, HOUR, DAY } from "./helpers.js";

const t = await createHarness();
after(() => t.stop());

const A_ID = "64b000000000000000000001"; // a valid id that does not exist

describe("create and read", () => {
  it("creates a task with sensible defaults", async () => {
    const u = await t.register("create");
    const res = await t.call("POST", "/api/tasks", { token: u.token, body: { title: "Go to the gym" } });
    assert.equal(res.status, 201);
    assert.equal(res.body.title, "Go to the gym");
    assert.equal(res.body.status, "pending");
    assert.equal(res.body.priority, "medium");
    assert.equal(res.body.createdVia, "manual");
    assert.equal(res.body.dueAt, null);
    assert.equal(typeof res.body.id, "string");
    assert.ok(!("_id" in res.body) && !("__v" in res.body));
  });

  it("saves every field and returns it again", async () => {
    const u = await t.register("fields");
    const due = isoIn(2 * DAY);
    const created = await t.makeTask(u.token, {
      title: "Submit assignment",
      description: "DBMS unit 3",
      priority: "high",
      dueAt: due,
      estimatedMinutes: 90,
      remindBefore: 120,
    });
    const res = await t.call("GET", `/api/tasks/${created.id}`, { token: u.token });
    assert.equal(res.status, 200);
    assert.equal(res.body.description, "DBMS unit 3");
    assert.equal(res.body.priority, "high");
    assert.equal(new Date(res.body.dueAt).toISOString(), due);
    assert.equal(res.body.estimatedMinutes, 90);
    assert.equal(res.body.remindBefore, 120);
  });

  it("stores the task against the logged-in user", async () => {
    const u = await t.register("owner");
    const task = await t.makeTask(u.token);
    const row = await t.models.Task.findById(task.id);
    assert.equal(String(row.user), u.id);
  });
});

describe("invalid input is rejected", () => {
  const bad = [
    ["missing title", {}],
    ["empty title", { title: "   " }],
    ["title over 255 characters", { title: "x".repeat(256) }],
    ["unknown priority", { title: "x", priority: "urgent" }],
    ["unknown status", { title: "x", status: "done" }],
    ["due date that is not a date", { title: "x", dueAt: "next tuesday-ish" }],
    ["estimate of 0 minutes", { title: "x", estimatedMinutes: 0 }],
    ["reminder more than 7 days before", { title: "x", remindBefore: 20000 }],
    ["negative reminder", { title: "x", remindBefore: -5 }],
    ["category that is not an id", { title: "x", category: "study" }],
  ];
  for (const [name, body] of bad) {
    it(`create: ${name}`, async () => {
      const u = await t.register("invalid");
      const res = await t.call("POST", "/api/tasks", { token: u.token, body });
      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, "VALIDATION_ERROR");
    });
  }

  it("unknown or malformed ids return 404", async () => {
    const u = await t.register("ids");
    for (const id of ["abc", A_ID]) {
      assert.equal((await t.call("GET", `/api/tasks/${id}`, { token: u.token })).status, 404);
      assert.equal((await t.call("PUT", `/api/tasks/${id}`, { token: u.token, body: { title: "x" } })).status, 404);
      assert.equal((await t.call("PATCH", `/api/tasks/${id}/complete`, { token: u.token })).status, 404);
      assert.equal((await t.call("DELETE", `/api/tasks/${id}`, { token: u.token })).status, 404);
    }
  });

  it("an update with nothing to change is rejected", async () => {
    const u = await t.register("empty");
    const task = await t.makeTask(u.token);
    const res = await t.call("PUT", `/api/tasks/${task.id}`, { token: u.token, body: {} });
    assert.equal(res.status, 400);
  });
});

describe("update, complete, delete", () => {
  it("edits only the fields you send", async () => {
    const u = await t.register("edit");
    const task = await t.makeTask(u.token, { title: "Old", priority: "low" });
    const res = await t.call("PUT", `/api/tasks/${task.id}`, { token: u.token, body: { title: "New" } });
    assert.equal(res.status, 200);
    assert.equal(res.body.title, "New");
    assert.equal(res.body.priority, "low");
  });

  it("completing sets completedAt, and reopening clears it", async () => {
    const u = await t.register("complete");
    const task = await t.makeTask(u.token, { title: "Go to the gym" });

    const done = await t.call("PATCH", `/api/tasks/${task.id}/complete`, { token: u.token });
    assert.equal(done.status, 200);
    assert.equal(done.body.status, "completed");
    assert.ok(done.body.completedAt);

    const reopened = await t.call("PUT", `/api/tasks/${task.id}`, { token: u.token, body: { status: "pending" } });
    assert.equal(reopened.body.status, "pending");
    assert.equal(reopened.body.completedAt, null);
  });

  it("marking done through a status update also sets completedAt", async () => {
    const u = await t.register("statusdone");
    const task = await t.makeTask(u.token);
    const res = await t.call("PUT", `/api/tasks/${task.id}`, { token: u.token, body: { status: "completed" } });
    assert.ok(res.body.completedAt);
  });

  it("deletes a task, and a second delete says not found", async () => {
    const u = await t.register("delete");
    const task = await t.makeTask(u.token);
    assert.equal((await t.call("DELETE", `/api/tasks/${task.id}`, { token: u.token })).status, 204);
    assert.equal((await t.call("GET", `/api/tasks/${task.id}`, { token: u.token })).status, 404);
    assert.equal((await t.call("DELETE", `/api/tasks/${task.id}`, { token: u.token })).status, 404);
  });

  it("changing the due date re-arms reminders", async () => {
    const u = await t.register("rearm");
    const task = await t.makeTask(u.token, { dueAt: isoIn(HOUR) });
    await t.models.Task.updateOne(
      { _id: task.id },
      { $set: { snoozedUntil: new Date(Date.now() + HOUR), emailedDueSoonAt: new Date(), emailedOverdueAt: new Date() } }
    );
    await t.call("PUT", `/api/tasks/${task.id}`, { token: u.token, body: { dueAt: isoIn(3 * HOUR) } });
    const row = await t.models.Task.findById(task.id);
    assert.equal(row.snoozedUntil, null);
    assert.equal(row.emailedDueSoonAt, null);
    assert.equal(row.emailedOverdueAt, null);
  });
});

describe("listing and filters", () => {
  it("filters by status, priority and search text", async () => {
    const u = await t.register("filters");
    await t.makeTask(u.token, { title: "Study DBMS", priority: "high" });
    const done = await t.makeTask(u.token, { title: "Buy milk", priority: "low" });
    await t.call("PATCH", `/api/tasks/${done.id}/complete`, { token: u.token });

    const pending = await t.call("GET", "/api/tasks?status=pending", { token: u.token });
    assert.deepEqual(pending.body.map((x) => x.title), ["Study DBMS"]);

    const completed = await t.call("GET", "/api/tasks?status=completed", { token: u.token });
    assert.deepEqual(completed.body.map((x) => x.title), ["Buy milk"]);

    const high = await t.call("GET", "/api/tasks?priority=high", { token: u.token });
    assert.deepEqual(high.body.map((x) => x.title), ["Study DBMS"]);

    const search = await t.call("GET", "/api/tasks?q=dbms", { token: u.token }); // not case sensitive
    assert.deepEqual(search.body.map((x) => x.title), ["Study DBMS"]);
  });

  it("search treats special characters as plain text", async () => {
    const u = await t.register("regex");
    await t.makeTask(u.token, { title: "Call (mom)" });
    const res = await t.call("GET", `/api/tasks?q=${encodeURIComponent("(")}`, { token: u.token });
    assert.equal(res.status, 200);
    assert.equal(res.body.length, 1);
  });

  it("lists by due date, with undated tasks last", async () => {
    const u = await t.register("order");
    await t.makeTask(u.token, { title: "No date" });
    await t.makeTask(u.token, { title: "Later", dueAt: isoIn(3 * DAY) });
    await t.makeTask(u.token, { title: "Sooner", dueAt: isoIn(1 * DAY) });
    const res = await t.call("GET", "/api/tasks", { token: u.token });
    assert.deepEqual(res.body.map((x) => x.title), ["Sooner", "Later", "No date"]);
  });

  it("filters by a due-date range (used by Today, Upcoming and the calendar)", async () => {
    const u = await t.register("range");
    await t.makeTask(u.token, { title: "In range", dueAt: isoIn(1 * DAY) });
    await t.makeTask(u.token, { title: "Too late", dueAt: isoIn(5 * DAY) });
    const res = await t.call("GET", `/api/tasks?from=${encodeURIComponent(isoIn(0))}&to=${encodeURIComponent(isoIn(2 * DAY))}`, { token: u.token });
    assert.deepEqual(res.body.map((x) => x.title), ["In range"]);
  });

  it("does not let query operators change the search", async () => {
    const u = await t.register("operators");
    await t.makeTask(u.token, { title: "Still pending" });
    // ?status[$ne]=completed must NOT be read as a MongoDB "not equal" filter.
    const res = await t.call("GET", "/api/tasks?status[$ne]=completed", { token: u.token });
    assert.equal(res.status, 200);
    assert.equal(res.body.length, 0);
  });
});

describe("each user only sees their own tasks", () => {
  it("blocks reading, editing, completing and deleting someone else's task", async () => {
    const a = await t.register("ownerA");
    const b = await t.register("otherB");
    const task = await t.makeTask(a.token, { title: "A's private task" });

    assert.equal((await t.call("GET", `/api/tasks/${task.id}`, { token: b.token })).status, 404);
    assert.equal((await t.call("PUT", `/api/tasks/${task.id}`, { token: b.token, body: { title: "hacked" } })).status, 404);
    assert.equal((await t.call("PATCH", `/api/tasks/${task.id}/complete`, { token: b.token })).status, 404);
    assert.equal((await t.call("DELETE", `/api/tasks/${task.id}`, { token: b.token })).status, 404);

    const list = await t.call("GET", "/api/tasks", { token: b.token });
    assert.deepEqual(list.body, []);

    const still = await t.call("GET", `/api/tasks/${task.id}`, { token: a.token });
    assert.equal(still.body.title, "A's private task");
    assert.equal(still.body.status, "pending");
  });
});

describe("categories", () => {
  it("creates the starter categories on first load", async () => {
    const u = await t.register("cats");
    const res = await t.call("GET", "/api/categories", { token: u.token });
    assert.deepEqual(res.body.map((c) => c.name).sort(), ["Personal", "Study", "Work"]);
  });

  it("adds a category, rejects duplicates and bad colours", async () => {
    const u = await t.register("addcat");
    const ok = await t.call("POST", "/api/categories", { token: u.token, body: { name: "Health", color: "#3D7A5F" } });
    assert.equal(ok.status, 201);
    const dup = await t.call("POST", "/api/categories", { token: u.token, body: { name: "Health" } });
    assert.equal(dup.status, 409);
    const badColor = await t.call("POST", "/api/categories", { token: u.token, body: { name: "X", color: "green" } });
    assert.equal(badColor.status, 400);
  });

  it("attaches a category to a task, and refuses someone else's category", async () => {
    const a = await t.register("catOwner");
    const b = await t.register("catThief");
    const [study] = (await t.call("GET", "/api/categories", { token: a.token })).body.filter((c) => c.name === "Study");

    const own = await t.call("POST", "/api/tasks", { token: a.token, body: { title: "Revise", category: study.id } });
    assert.equal(own.status, 201);
    assert.equal(own.body.category.name, "Study");

    const stolen = await t.call("POST", "/api/tasks", { token: b.token, body: { title: "Sneaky", category: study.id } });
    assert.equal(stolen.status, 400);
    assert.equal(stolen.body.error.code, "INVALID_CATEGORY");

    const missing = await t.call("POST", "/api/tasks", { token: a.token, body: { title: "x", category: A_ID } });
    assert.equal(missing.status, 400);
  });

  it("removing a category keeps its tasks, without a category", async () => {
    const u = await t.register("rmcat");
    const cat = (await t.call("POST", "/api/categories", { token: u.token, body: { name: "Temp" } })).body;
    const task = (await t.call("POST", "/api/tasks", { token: u.token, body: { title: "Keep me", category: cat.id } })).body;

    assert.equal((await t.call("DELETE", `/api/categories/${cat.id}`, { token: u.token })).status, 204);
    const after = await t.call("GET", `/api/tasks/${task.id}`, { token: u.token });
    assert.equal(after.status, 200);
    assert.equal(after.body.category, null);
  });

  it("cannot delete another user's category", async () => {
    const a = await t.register("catA");
    const b = await t.register("catB");
    const cat = (await t.call("POST", "/api/categories", { token: a.token, body: { name: "Mine" } })).body;
    assert.equal((await t.call("DELETE", `/api/categories/${cat.id}`, { token: b.token })).status, 404);
  });
});
