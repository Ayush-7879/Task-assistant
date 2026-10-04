import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { createHarness } from "./helpers.js";

const t = await createHarness();
after(() => t.stop());

const body = (u, extra = {}) => ({ reason: "not_useful", comment: "Too many things", password: u.password, confirm: "DELETE", ...extra });

describe("delete account", () => {
  it("needs a reason, the password and the word DELETE, and changes nothing until then", async () => {
    const u = await t.register("keep");
    const post = (b) => t.call("POST", "/api/auth/delete-account", { token: u.token, body: b });

    assert.equal((await post({ password: u.password, confirm: "DELETE" })).status, 400, "no reason");
    assert.equal((await post(body(u, { reason: "bogus" }))).status, 400, "unknown reason");
    assert.equal((await post(body(u, { confirm: "delete me" }))).status, 400, "not typed DELETE");
    const wrong = await post(body(u, { password: "wrong-password" }));
    assert.equal(wrong.status, 400);
    assert.equal(wrong.body.error.code, "BAD_CREDENTIALS");

    assert.equal((await t.call("GET", "/api/auth/me", { token: u.token })).status, 200, "account still there");
    assert.equal(await t.models.User.countDocuments({ email: u.email }), 1);
  });

  it("saves the feedback, then deletes the account and its data for good", async () => {
    const u = await t.register("gone");
    await t.makeTask(u.token, { title: "my private task" });
    const before = await t.models.Task.countDocuments({ user: u.id });
    assert.equal(before, 1);

    const res = await t.call("POST", "/api/auth/delete-account", { token: u.token, body: body(u) });
    assert.equal(res.status, 200);

    assert.equal(await t.models.User.countDocuments({ _id: u.id }), 0);
    assert.equal(await t.models.Task.countDocuments({ user: u.id }), 0);
    const fb = await t.mongoose.model("AccountFeedback").find({});
    assert.ok(fb.some((f) => f.reason === "not_useful" && f.comment === "Too many things"));
    assert.equal(JSON.stringify(fb).includes(u.email), false, "feedback holds no email");

    // The old login no longer works.
    const login = await t.call("POST", "/api/auth/login", { body: { email: u.email, password: u.password } });
    assert.equal(login.status, 401);
  });

  it("a team carries on for the others: a new Leader, and the team screens still load", async () => {
    const lead = await t.register("leaving-lead");
    const mate = await t.register("stays");
    const team = (await t.call("POST", "/api/teams", { token: lead.token, body: { name: "Carry on", memberIds: [mate.user.profileId] } })).body;
    const [inv] = (await t.call("GET", "/api/invites", { token: mate.token })).body;
    await t.call("POST", `/api/invites/${inv.id}/accept`, { token: mate.token });

    const T = `/api/teams/${team.id}`;
    await t.call("POST", `${T}/tasks`, { token: lead.token, body: { title: "Shared", assigneeId: mate.id } });
    const own = (await t.call("POST", `${T}/tasks`, { token: lead.token, body: { title: "Leader's own", assigneeId: lead.id } })).body;
    await t.call("POST", `${T}/tasks/${own.id}/comments`, { token: lead.token, body: { text: "a comment" } });
    await t.call("POST", `${T}/goals`, { token: lead.token, body: { title: "A goal" } });
    await t.call("POST", `${T}/discussions`, { token: lead.token, body: { title: "A question", body: "details" } });
    await t.call("POST", `${T}/support`, { token: lead.token, body: { kind: "blocker", title: "Stuck", description: "help" } });

    const res = await t.call("POST", "/api/auth/delete-account", { token: lead.token, body: body(lead) });
    assert.equal(res.status, 200);

    const detail = await t.call("GET", T, { token: mate.token });
    assert.equal(detail.status, 200);
    assert.equal(detail.body.members.length, 1);
    assert.equal(detail.body.members[0].role, "leader", "the remaining member leads");

    for (const path of ["overview", "activity", "tasks", "goals", "discussions", "support", "calendar", "chat/channels"]) {
      const r = await t.call("GET", `${T}/${path}`, { token: mate.token });
      assert.ok(r.status < 500, `${path} returned ${r.status}: ${r.text.slice(0, 120)}`);
    }
    const tasks = await t.call("GET", `${T}/tasks`, { token: mate.token });
    const titles = JSON.stringify(tasks.body);
    assert.ok(titles.includes("Shared"));
    assert.ok(!titles.includes("Leader's own"), "the leaver's own task is gone");
  });

  it("a team with only that person is deleted with it", async () => {
    const solo = await t.register("solo");
    const team = (await t.call("POST", "/api/teams", { token: solo.token, body: { name: "Just me", memberIds: [] } })).body;
    await t.call("POST", `/api/teams/${team.id}/tasks`, { token: solo.token, body: { title: "x", assigneeId: solo.id } });
    assert.equal((await t.call("POST", "/api/auth/delete-account", { token: solo.token, body: body(solo) })).status, 200);
    assert.equal(await t.mongoose.model("Team").countDocuments({ _id: team.id }), 0);
    assert.equal(await t.models.Task.countDocuments({ team: team.id }), 0);
  });

  it("clear-data deletes only what was chosen and keeps the account", async () => {
    const u = await t.register("clearer");
    const mate = await t.register("clear-mate");
    await t.makeTask(u.token, { title: "personal one" });
    await t.makeTask(u.token, { title: "personal two" });
    const team = (await t.call("POST", "/api/teams", { token: u.token, body: { name: "Mine", memberIds: [mate.user.profileId] } })).body;
    const [inv] = (await t.call("GET", "/api/invites", { token: mate.token })).body;
    await t.call("POST", `/api/invites/${inv.id}/accept`, { token: mate.token });
    await t.call("POST", `/api/teams/${team.id}/tasks`, { token: u.token, body: { title: "team task", assigneeId: u.id } });

    const counts = await t.call("GET", "/api/auth/my-data", { token: u.token });
    assert.deepEqual(counts.body, { tasks: 2, projects: 1 });

    const post = (b) => t.call("POST", "/api/auth/clear-data", { token: u.token, body: b });
    assert.equal((await post({ tasks: true, projects: false })).status, 400, "needs DELETE");
    assert.equal((await post({ tasks: false, projects: false, confirm: "DELETE" })).status, 400, "nothing chosen");

    // Only tasks.
    assert.equal((await post({ tasks: true, confirm: "DELETE" })).status, 200);
    assert.deepEqual((await t.call("GET", "/api/auth/my-data", { token: u.token })).body, { tasks: 0, projects: 1 });

    // Then projects: the account is still there.
    assert.equal((await post({ projects: true, confirm: "DELETE" })).status, 200);
    assert.deepEqual((await t.call("GET", "/api/auth/my-data", { token: u.token })).body, { tasks: 0, projects: 0 });
    assert.equal((await t.call("GET", "/api/auth/me", { token: u.token })).status, 200);
    assert.equal((await t.call("GET", `/api/teams/${team.id}`, { token: mate.token })).status, 200, "the others keep the project");
  });
});
