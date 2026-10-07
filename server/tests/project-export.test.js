import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { createHarness } from "./helpers.js";

const t = await createHarness();
after(() => t.stop());

describe("export tasks of several projects", () => {
  it("exports one project, a few projects or all of them, and never someone else's", async () => {
    const me = await t.register("pexp");
    const other = await t.register("pexp-other");
    const mk = async (token, name, titles) => {
      const r = await t.call("POST", "/api/teams", { token, body: { name, memberIds: [] } });
      assert.equal(r.status, 201, r.text);
      const id = JSON.parse(r.text).id;
      for (const title of titles) {
        const k = await t.call("POST", `/api/teams/${id}/tasks`, { token, body: { title } });
        assert.equal(k.status, 201, k.text);
      }
      return id;
    };
    const a = await mk(me.token, "Alpha", ["a1", "a2"]);
    const b = await mk(me.token, "Beta", ["b1"]);
    const c = await mk(me.token, "Gamma", ["c1", "c2", "c3"]);
    const foreign = await mk(other.token, "Secret", ["s1", "s2", "s3", "s4"]);

    const count = (r) => Number(r.headers.get("x-export-count"));
    for (const format of ["xlsx", "pdf"]) {
      const one = await t.call("POST", "/api/teams/export", { token: me.token, body: { format, ids: [a] } });
      assert.equal(one.status, 200, one.text.slice(0, 120));
      assert.equal(count(one), 2);
      assert.match(one.headers.get("content-disposition"), /alpha_tasks_/);

      const two = await t.call("POST", "/api/teams/export", { token: me.token, body: { format, ids: [a, c] } });
      assert.equal(two.status, 200);
      assert.equal(count(two), 5);
      assert.equal(two.headers.get("x-export-projects"), "2");

      const all = await t.call("POST", "/api/teams/export", { token: me.token, body: { format, all: true } });
      assert.equal(all.status, 200);
      assert.equal(count(all), 6);
      assert.match(all.headers.get("content-disposition"), /all-projects_tasks_/);
    }

    // Someone else's project is ignored, even when its id is sent.
    const sneaky = await t.call("POST", "/api/teams/export", { token: me.token, body: { format: "xlsx", ids: [b, foreign] } });
    assert.equal(sneaky.status, 200);
    assert.equal(count(sneaky), 1);
    const onlyForeign = await t.call("POST", "/api/teams/export", { token: me.token, body: { format: "xlsx", ids: [foreign] } });
    assert.equal(onlyForeign.status, 404);

    // Nothing picked, or a wrong format, is a clear error.
    const none = await t.call("POST", "/api/teams/export", { token: me.token, body: { format: "xlsx", ids: [] } });
    assert.equal(none.status, 400);
    const bad = await t.call("POST", "/api/teams/export", { token: me.token, body: { format: "csv", ids: [a] } });
    assert.equal(bad.status, 400);
  });
});
