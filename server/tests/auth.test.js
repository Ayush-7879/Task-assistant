import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { createHarness } from "./helpers.js";

const t = await createHarness();
after(() => t.stop());

describe("registration", () => {
  it("creates an account and returns a token, without leaking the password", async () => {
    const res = await t.call("POST", "/api/auth/register", {
      body: { name: "Asha", email: "Asha@Test.dev", password: "Password123!" },
    });
    assert.equal(res.status, 201);
    assert.equal(typeof res.body.token, "string");
    assert.equal(res.body.user.email, "asha@test.dev"); // stored in lower case
    assert.equal(res.body.user.name, "Asha");
    assert.equal(res.body.user.timezone, "Asia/Kolkata");
    assert.ok(!("passwordHash" in res.body.user) && !("password" in res.body.user));
    assert.ok(!res.text.includes("Password123!"));
  });

  it("stores only a bcrypt hash of the password", async () => {
    const u = await t.register("hash");
    const stored = await t.models.User.findOne({ email: u.email }).select("+passwordHash");
    assert.match(stored.passwordHash, /^\$2[aby]\$/);
    assert.notEqual(stored.passwordHash, u.password);
  });

  it("rejects a password shorter than 8 characters", async () => {
    const res = await t.call("POST", "/api/auth/register", { body: { name: "A", email: "short@test.dev", password: "abc" } });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "VALIDATION_ERROR");
  });

  it("rejects a bad email and a missing name", async () => {
    const badEmail = await t.call("POST", "/api/auth/register", { body: { name: "A", email: "not-an-email", password: "Password123!" } });
    assert.equal(badEmail.status, 400);
    const noName = await t.call("POST", "/api/auth/register", { body: { email: "x@test.dev", password: "Password123!" } });
    assert.equal(noName.status, 400);
  });

  it("rejects a duplicate email, even in a different letter case", async () => {
    await t.call("POST", "/api/auth/register", { body: { name: "D", email: "dup@test.dev", password: "Password123!" } });
    const again = await t.call("POST", "/api/auth/register", { body: { name: "D2", email: "DUP@test.dev", password: "Password123!" } });
    assert.equal(again.status, 409);
    assert.equal(again.body.error.code, "EMAIL_TAKEN");
  });
});

describe("login", () => {
  it("logs in with the right password", async () => {
    const u = await t.register("login");
    const res = await t.call("POST", "/api/auth/login", { body: { email: u.email, password: u.password } });
    assert.equal(res.status, 200);
    assert.equal(typeof res.body.token, "string");
    assert.equal(res.body.user.email, u.email);
  });

  it("gives the same error for a wrong password and an unknown email", async () => {
    const u = await t.register("wrongpw");
    const wrong = await t.call("POST", "/api/auth/login", { body: { email: u.email, password: "not-the-password" } });
    const unknown = await t.call("POST", "/api/auth/login", { body: { email: "nobody@test.dev", password: "Password123!" } });
    assert.equal(wrong.status, 401);
    assert.equal(unknown.status, 401);
    assert.equal(wrong.body.error.message, "Invalid email or password");
    assert.equal(unknown.body.error.message, wrong.body.error.message); // does not reveal which emails exist
  });

  it("does not accept a MongoDB operator instead of an email or password", async () => {
    const res = await t.call("POST", "/api/auth/login", { body: { email: { $ne: null }, password: { $ne: null } } });
    assert.equal(res.status, 400);
  });
});

describe("tokens and protected routes", () => {
  it("/me returns the logged-in user", async () => {
    const u = await t.register("me");
    const res = await t.call("GET", "/api/auth/me", { token: u.token });
    assert.equal(res.status, 200);
    assert.equal(res.body.user.email, u.email);
  });

  it("rejects a missing, garbage, wrongly signed, tampered or expired token", async () => {
    const u = await t.register("badtoken");

    const none = await t.call("GET", "/api/auth/me");
    assert.equal(none.status, 401);
    assert.equal(none.body.error.code, "UNAUTHORIZED");

    const garbage = await t.call("GET", "/api/auth/me", { token: "not.a.token" });
    assert.equal(garbage.status, 401);
    assert.equal(garbage.body.error.code, "INVALID_TOKEN");

    const wrongSecret = jwt.sign({ sub: u.id }, "some-other-secret-value-1234567");
    assert.equal((await t.call("GET", "/api/auth/me", { token: wrongSecret })).status, 401);

    const tampered = u.token.slice(0, -3) + (u.token.endsWith("aaa") ? "bbb" : "aaa");
    assert.equal((await t.call("GET", "/api/auth/me", { token: tampered })).status, 401);

    const expired = jwt.sign({ sub: u.id }, process.env.JWT_SECRET, { expiresIn: -10 });
    assert.equal((await t.call("GET", "/api/auth/me", { token: expired })).status, 401);
  });

  it("rejects a valid token for an account that no longer exists", async () => {
    const u = await t.register("gone");
    await t.models.User.deleteOne({ _id: u.id });
    const res = await t.call("GET", "/api/auth/me", { token: u.token });
    assert.equal(res.status, 401);
  });

  it("every private route needs a login", async () => {
    const routes = [
      ["GET", "/api/tasks"],
      ["POST", "/api/tasks"],
      ["GET", "/api/categories"],
      ["GET", "/api/reminders/upcoming"],
      ["GET", "/api/stats/overview"],
      ["GET", "/api/recommendations"],
      ["GET", "/api/chat/history"],
      ["DELETE", "/api/chat/history"],
      ["POST", "/api/ai/chat"],
      ["POST", "/api/ai/plan"],
      ["POST", "/api/ai/parse-task"],
      ["GET", "/api/ai/summary"],
    ];
    for (const [method, path] of routes) {
      const res = await t.call(method, path, { body: method === "GET" ? undefined : {} });
      assert.equal(res.status, 401, `${method} ${path} should need a login`);
    }
  });

  it("the health check is public", async () => {
    const res = await t.call("GET", "/api/health");
    assert.equal(res.status, 200);
    assert.equal(res.body.status, "ok");
  });
});
