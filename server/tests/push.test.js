import { describe, it, after, before } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import { createHarness } from "./helpers.js";

const t = await createHarness();
after(() => t.stop());

// A valid-looking (but fake) browser push subscription. web-push encrypts
// the payload against p256dh/auth before it ever sends a request, so these
// have to be real curve points/bytes, not arbitrary strings.
function fakeBrowserKeys() {
  const ecdh = crypto.createECDH("prime256v1");
  ecdh.generateKeys();
  const b64url = (buf) => buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return { p256dh: b64url(ecdh.getPublicKey()), auth: b64url(crypto.randomBytes(16)) };
}

// A push service double: records what it received and answers with
// whatever status the test asked for (a real push service would answer
// 201 on success, or 404/410 once the browser has thrown the subscription away).
function createFakePushService() {
  let nextStatus = 201;
  const received = [];
  const server = http.createServer((req, res) => {
    received.push({ url: req.url, method: req.method });
    res.writeHead(nextStatus);
    res.end();
  });
  return {
    start: () => new Promise((resolve) => server.listen(0, "127.0.0.1", resolve)),
    endpointFor: (path) => `http://127.0.0.1:${server.address().port}${path}`,
    setNextStatus: (code) => (nextStatus = code),
    get received() {
      return received;
    },
    stop: () => new Promise((resolve) => server.close(resolve)),
  };
}

describe("GET /api/push/public-key", () => {
  it("requires login", async () => {
    const res = await t.call("GET", "/api/push/public-key");
    assert.equal(res.status, 401);
  });

  it("reports push as not configured when no VAPID keys are set", async () => {
    for (const key of ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"]) delete process.env[key];
    const u = await t.register("nokeys");
    const res = await t.call("GET", "/api/push/public-key", { token: u.token });
    assert.equal(res.status, 200);
    assert.equal(res.body.configured, false);
    assert.equal(res.body.publicKey, null);
  });

  it("returns the public key once VAPID keys are set", async () => {
    const keys = crypto.createECDH("prime256v1");
    keys.generateKeys();
    const b64url = (buf) => buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    process.env.VAPID_PUBLIC_KEY = b64url(keys.getPublicKey());
    process.env.VAPID_PRIVATE_KEY = b64url(crypto.randomBytes(32));
    process.env.VAPID_SUBJECT = "mailto:test@example.com";

    const u = await t.register("withkeys");
    const res = await t.call("GET", "/api/push/public-key", { token: u.token });
    assert.equal(res.status, 200);
    assert.equal(res.body.configured, true);
    assert.equal(res.body.publicKey, process.env.VAPID_PUBLIC_KEY);
  });
});

describe("POST /api/push/subscribe and /unsubscribe", () => {
  it("requires login", async () => {
    const res = await t.call("POST", "/api/push/subscribe", { body: { endpoint: "https://example.com/x", keys: fakeBrowserKeys() } });
    assert.equal(res.status, 401);
  });

  it("rejects a malformed subscription", async () => {
    const u = await t.register("badsub");
    const res = await t.call("POST", "/api/push/subscribe", { token: u.token, body: { endpoint: "not-a-url" } });
    assert.equal(res.status, 400);
  });

  it("saves a subscription for the logged-in user", async () => {
    const u = await t.register("sub1");
    const body = { endpoint: "https://push.example.com/sub-1", keys: fakeBrowserKeys() };
    const res = await t.call("POST", "/api/push/subscribe", { token: u.token, body });
    assert.equal(res.status, 201);

    const row = await t.models.PushSubscription.findOne({ endpoint: body.endpoint });
    assert.ok(row, "subscription should be saved");
    assert.equal(String(row.user), u.id);
  });

  it("subscribing again with the same endpoint replaces it instead of duplicating", async () => {
    const u = await t.register("sub2");
    const endpoint = "https://push.example.com/sub-2";
    await t.call("POST", "/api/push/subscribe", { token: u.token, body: { endpoint, keys: fakeBrowserKeys() } });
    const newKeys = fakeBrowserKeys();
    await t.call("POST", "/api/push/subscribe", { token: u.token, body: { endpoint, keys: newKeys } });

    const rows = await t.models.PushSubscription.find({ endpoint });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].keys.p256dh, newKeys.p256dh);
  });

  it("unsubscribe removes the subscription", async () => {
    const u = await t.register("unsub");
    const endpoint = "https://push.example.com/unsub-1";
    await t.call("POST", "/api/push/subscribe", { token: u.token, body: { endpoint, keys: fakeBrowserKeys() } });
    const res = await t.call("POST", "/api/push/unsubscribe", { token: u.token, body: { endpoint } });
    assert.equal(res.status, 200);
    assert.equal(await t.models.PushSubscription.exists({ endpoint }), null);
  });

  it("cannot unsubscribe someone else's device", async () => {
    const a = await t.register("ownerA");
    const b = await t.register("ownerB");
    const endpoint = "https://push.example.com/owned-by-a";
    await t.call("POST", "/api/push/subscribe", { token: a.token, body: { endpoint, keys: fakeBrowserKeys() } });
    await t.call("POST", "/api/push/unsubscribe", { token: b.token, body: { endpoint } });
    assert.ok(await t.models.PushSubscription.exists({ endpoint }), "the other user's subscription must stay");
  });
});

describe("pushService.sendToUser", () => {
  let fake;
  let pushService;

  before(async () => {
    fake = createFakePushService();
    await fake.start();
    pushService = await import("../src/services/pushService.js");
  });
  after(() => fake.stop());

  it("does nothing when push is not configured", async () => {
    for (const key of ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"]) delete process.env[key];
    const u = await t.register("sendnokeys");
    await t.models.PushSubscription.create({
      user: u.id,
      endpoint: fake.endpointFor("/never-called"),
      keys: fakeBrowserKeys(),
    });
    const sent = await pushService.sendToUser(u.id, { title: "t", body: "b" });
    assert.equal(sent, 0);
    assert.equal(fake.received.length, 0);
  });

  it("sends a real request to each of the user's subscriptions once configured", async () => {
    const keys = crypto.createECDH("prime256v1");
    keys.generateKeys();
    const b64url = (buf) => buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    process.env.VAPID_PUBLIC_KEY = b64url(keys.getPublicKey());
    process.env.VAPID_PRIVATE_KEY = b64url(crypto.randomBytes(32));
    process.env.VAPID_SUBJECT = "mailto:test@example.com";

    const u = await t.register("sendok");
    fake.setNextStatus(201);
    const path = "/ok-" + Math.random().toString(36).slice(2);
    await t.models.PushSubscription.create({ user: u.id, endpoint: fake.endpointFor(path), keys: fakeBrowserKeys() });

    const before = fake.received.length;
    const sent = await pushService.sendToUser(u.id, { title: "Due soon", body: "test" });
    assert.equal(sent, 1);
    assert.equal(fake.received.length, before + 1);
    assert.ok(fake.received.at(-1).url.startsWith(path));
  });

  it("drops a subscription the browser reports as gone (410)", async () => {
    const u = await t.register("sendgone");
    const path = "/gone-" + Math.random().toString(36).slice(2);
    await t.models.PushSubscription.create({ user: u.id, endpoint: fake.endpointFor(path), keys: fakeBrowserKeys() });

    fake.setNextStatus(410);
    const sent = await pushService.sendToUser(u.id, { title: "x", body: "y" });
    assert.equal(sent, 0);
    assert.equal(await t.models.PushSubscription.exists({ endpoint: fake.endpointFor(path) }), null);
    fake.setNextStatus(201);
  });

  it("a user with no subscriptions is a no-op", async () => {
    const u = await t.register("nosubs");
    const sent = await pushService.sendToUser(u.id, { title: "x", body: "y" });
    assert.equal(sent, 0);
  });
});
