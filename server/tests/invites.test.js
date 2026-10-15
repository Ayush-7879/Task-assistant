import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { createHarness } from "./helpers.js";

const t = await createHarness();
after(() => t.stop());

describe("team invitations", () => {
  it("a person is only added after they approve", async () => {
    const leader = await t.register("lead");
    const guest = await t.register("guest");

    const made = await t.call("POST", "/api/teams", { token: leader.token, body: { name: "Design", memberIds: [guest.user.profileId] } });
    assert.equal(made.status, 201);
    assert.equal(made.body.members.length, 1, "only the creator is a member so far");
    assert.equal(made.body.pendingInvites.length, 1);
    const teamId = made.body.id;

    // Not in the team yet: it is not even visible.
    assert.equal((await t.call("GET", `/api/teams/${teamId}`, { token: guest.token })).status, 404);

    // The invitation shows who invited them and the team's tasks.
    await t.call("POST", `/api/teams/${teamId}/tasks`, { token: leader.token, body: { title: "Logo", assigneeId: leader.id } });
    const list = await t.call("GET", "/api/invites", { token: guest.token });
    assert.equal(list.body.length, 1);
    assert.equal(list.body[0].teamName, "Design");
    assert.equal(list.body[0].invitedBy.email, leader.email);
    assert.equal(list.body[0].invitedBy.name, leader.user.name);

    // The invitation also reached them as a notification.
    const bell = await t.call("GET", "/api/notifications", { token: guest.token });
    assert.ok(JSON.stringify(bell.body).includes("Invitation to join the project Design"));

    // Someone else cannot answer it.
    const other = await t.register("other");
    assert.equal((await t.call("POST", `/api/invites/${list.body[0].id}/accept`, { token: other.token })).status, 404);

    const ok = await t.call("POST", `/api/invites/${list.body[0].id}/accept`, { token: guest.token });
    assert.equal(ok.status, 200);
    assert.equal((await t.call("GET", `/api/teams/${teamId}`, { token: guest.token })).body.members.length, 2);

    // A second tap does not add them twice.
    assert.equal((await t.call("POST", `/api/invites/${list.body[0].id}/accept`, { token: guest.token })).status, 404);
    assert.equal((await t.call("GET", "/api/invites", { token: guest.token })).body.length, 0);
  });

  it("a rejected invitation adds nobody and can be sent again", async () => {
    const leader = await t.register("lead2");
    const guest = await t.register("guest2");
    const made = await t.call("POST", "/api/teams", { token: leader.token, body: { name: "Ops", memberIds: [] } });
    const teamId = made.body.id;

    const add = await t.call("POST", `/api/teams/${teamId}/members`, { token: leader.token, body: { profileIds: [guest.user.profileId] } });
    assert.equal(add.status, 201);
    assert.equal(add.body.members.length, 1);

    // Asking the same person again while they have not answered is refused.
    const again = await t.call("POST", `/api/teams/${teamId}/members`, { token: leader.token, body: { profileIds: [guest.user.profileId] } });
    assert.equal(again.status, 400);

    const [inv] = (await t.call("GET", "/api/invites", { token: guest.token })).body;
    assert.equal((await t.call("POST", `/api/invites/${inv.id}/reject`, { token: guest.token })).status, 200);
    assert.equal((await t.call("GET", `/api/teams/${teamId}`, { token: guest.token })).status, 404);

    const resend = await t.call("POST", `/api/teams/${teamId}/members`, { token: leader.token, body: { profileIds: [guest.user.profileId] } });
    assert.equal(resend.status, 201);
    assert.equal(resend.body.pendingInvites.length, 1);

    // The Leader can withdraw it.
    const cancel = await t.call("DELETE", `/api/teams/${teamId}/invites/${resend.body.pendingInvites[0].id}`, { token: leader.token });
    assert.equal(cancel.status, 200);
    assert.equal(cancel.body.pendingInvites.length, 0);
  });
});
