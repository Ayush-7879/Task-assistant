import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { createHarness } from "./helpers.js";

const t = await createHarness();
after(() => t.stop());

describe("steps and the task status", () => {
  it("the task is completed when every step is done, and reopened if one is unticked", async () => {
    const u = await t.register("steps");
    const task = await t.makeTask(u.token, { title: "Plan trip" });
    const put = (subtasks) => t.call("PUT", `/api/tasks/${task.id}`, { token: u.token, body: { subtasks } });

    let r = await put([{ title: "a", done: true }, { title: "b", done: false }]);
    assert.equal(r.body.status, "pending", "one step left: still pending");

    r = await put([{ title: "a", done: true }, { title: "b", done: true }]);
    assert.equal(r.body.status, "completed");
    assert.ok(r.body.completedAt);

    r = await put([{ title: "a", done: true }, { title: "b", done: false }]);
    assert.equal(r.body.status, "pending", "unticked again: reopened");
    assert.equal(r.body.completedAt, null);
  });

  it("deleting every step does not change the status, and a manual status wins", async () => {
    const u = await t.register("steps2");
    const task = await t.makeTask(u.token, { title: "Done by hand" });
    const put = (body) => t.call("PUT", `/api/tasks/${task.id}`, { token: u.token, body });

    await put({ status: "completed" });
    let r = await put({ subtasks: [] });
    assert.equal(r.body.status, "completed");

    r = await put({ subtasks: [{ title: "x", done: true }], status: "in_progress" });
    assert.equal(r.body.status, "in_progress", "an explicit status is respected");
  });

  it("a completed task with unfinished steps is not reopened by editing them", async () => {
    const u = await t.register("steps3");
    const task = await t.makeTask(u.token, { title: "Closed early" });
    const put = (body) => t.call("PUT", `/api/tasks/${task.id}`, { token: u.token, body });
    await put({ subtasks: [{ title: "a", done: false }] });
    await put({ status: "completed" });
    const r = await put({ subtasks: [{ title: "a", done: false }, { title: "b", done: false }] });
    assert.equal(r.body.status, "completed");
  });
});
