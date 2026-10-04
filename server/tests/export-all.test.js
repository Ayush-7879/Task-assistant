import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { createHarness, isoIn, DAY } from "./helpers.js";

const t = await createHarness();
after(() => t.stop());

describe("export all years", () => {
  it("exports every task of every year, including ones with no due date", async () => {
    const u = await t.register("exporter");
    await t.makeTask(u.token, { title: "old", dueAt: isoIn(-1200 * DAY) });
    await t.makeTask(u.token, { title: "recent", dueAt: isoIn(-5 * DAY) });
    await t.makeTask(u.token, { title: "no date" });
    await t.makeTask(u.token, { title: "future", dueAt: isoIn(900 * DAY) });

    for (const format of ["xlsx", "pdf"]) {
      const all = await t.call("GET", `/api/tasks/export?all=1&format=${format}`, { token: u.token });
      assert.equal(all.status, 200, `${format}: ${all.text.slice(0, 100)}`);
      assert.match(all.headers.get("content-disposition"), /tasks_all_years/);
      assert.ok(all.text.length > 500, "has content");
    }

    // A normal period still works and is limited in length.
    const month = await t.call("GET", "/api/tasks/export?from=2026-01-01&to=2026-01-31", { token: u.token });
    assert.equal(month.status, 200);
    const tooLong = await t.call("GET", "/api/tasks/export?from=2000-01-01&to=2030-01-01", { token: u.token });
    assert.equal(tooLong.status, 400);
    const filtered = await t.call("GET", "/api/tasks/export?all=1&status=completed&format=xlsx", { token: u.token });
    assert.equal(filtered.status, 200);
  });
});
