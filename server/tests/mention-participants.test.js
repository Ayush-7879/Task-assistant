import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { createHarness } from "./helpers.js";

const t = await createHarness();
after(() => t.stop());

describe("@mention adds a person to the task", () => {
  it("a mentioned team member becomes a participant", async () => {
    const lead = await t.register("lead");
    const guest = await t.register("guest");
    const team = (await t.call("POST", "/api/teams", { token: lead.token, body: { name: "Crew", memberIds: [guest.user.profileId] } })).body;
    const [inv] = (await t.call("GET", "/api/invites", { token: guest.token })).body;
    await t.call("POST", `/api/invites/${inv.id}/accept`, { token: guest.token });

    const task = (await t.call("POST", `/api/teams/${team.id}/tasks`, { token: lead.token, body: { title: "Ship it", assigneeId: lead.id } })).body;
    assert.deepEqual(task.participants ?? [], []);

    const first = guest.user.name.split(" ")[0];
    const c = await t.call("POST", `/api/teams/${team.id}/tasks/${task.id}/comments`, { token: lead.token, body: { text: `@${guest.user.name.replace(/\s+/g, "")} please look` } });
    assert.equal(c.status, 201);
    assert.equal(c.body.mentions.length, 1, first);

    const after = await t.call("GET", `/api/teams/${team.id}/tasks/${task.id}`, { token: lead.token });
    assert.equal(after.body.task.participants.length, 1);
    assert.equal(after.body.task.participants[0].id, guest.id);

    // Mentioning them again does not add them twice.
    await t.call("POST", `/api/teams/${team.id}/tasks/${task.id}/comments`, { token: lead.token, body: { text: `@${guest.user.name.replace(/\s+/g, "")} again` } });
    const again = await t.call("GET", `/api/teams/${team.id}/tasks/${task.id}`, { token: lead.token });
    assert.equal(again.body.task.participants.length, 1);
  });

  it("@name in the description at creation adds the person straight away", async () => {
    const lead = await t.register("lead2");
    const guest = await t.register("guest2");
    const team = (await t.call("POST", "/api/teams", { token: lead.token, body: { name: "Crew2", memberIds: [guest.user.profileId] } })).body;
    const [inv] = (await t.call("GET", "/api/invites", { token: guest.token })).body;
    await t.call("POST", `/api/invites/${inv.id}/accept`, { token: guest.token });

    const handle = guest.user.name.replace(/\s+/g, "");
    const made = await t.call("POST", `/api/teams/${team.id}/tasks`, { token: lead.token, body: { title: "Plan", description: `Work with @${handle}`, assigneeId: lead.id } });
    assert.equal(made.status, 201);
    assert.equal(made.body.participants.length, 1);
    assert.equal(made.body.participants[0].id, guest.id);

    const bell = await t.call("GET", "/api/notifications", { token: guest.token });
    assert.ok(JSON.stringify(bell.body).includes("added you to a task"));

  });
});
