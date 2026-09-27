import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { createHarness } from "./helpers.js";

const t = await createHarness();
after(() => t.stop());

describe("safe error handling", () => {
  it("unknown routes return a JSON 404", async () => {
    const res = await t.call("GET", "/api/does-not-exist");
    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, "NOT_FOUND");
  });

  it("a broken JSON body is a clear 400, not a crash", async () => {
    const res = await t.call("POST", "/api/auth/login", { body: "{ this is not json", headers: { "content-type": "application/json" } });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "INVALID_JSON");
    assert.ok(!/SyntaxError|node_modules|at .*\.js/.test(res.text), "no stack trace in the response");
  });

  it("a huge request body is refused", async () => {
    const res = await t.call("POST", "/api/auth/login", { body: { email: "a@test.dev", password: "x".repeat(300_000) } });
    assert.equal(res.status, 413);
    assert.equal(res.body.error.code, "PAYLOAD_TOO_LARGE");
  });

  it("a database failure returns a generic 500 and does not leak details", async () => {
    const u = await t.register("dberror");
    const originalFind = t.models.Task.find;
    const originalLog = console.error;
    t.models.Task.find = () => {
      throw new Error("secret database failure at mongodb://user:password@host");
    };
    console.error = () => {}; // the server logs this on purpose; keep the test output clean
    try {
      const res = await t.call("GET", "/api/tasks", { token: u.token });
      assert.equal(res.status, 500);
      assert.equal(res.body.error.code, "SERVER_ERROR");
      assert.equal(res.body.error.message, "Something went wrong");
      assert.ok(!res.text.includes("secret database failure"));
      assert.ok(!res.text.includes("mongodb://"));
    } finally {
      t.models.Task.find = originalFind;
      console.error = originalLog;
    }
    // ...and the server keeps working afterwards.
    assert.equal((await t.call("GET", "/api/tasks", { token: u.token })).status, 200);
  });

  it("errors always have the same shape", async () => {
    const u = await t.register("shape");
    const samples = [
      await t.call("GET", "/api/tasks"), // 401
      await t.call("GET", "/api/tasks/abc", { token: u.token }), // 404
      await t.call("POST", "/api/tasks", { token: u.token, body: {} }), // 400
    ];
    for (const res of samples) {
      assert.equal(typeof res.body.error.code, "string");
      assert.equal(typeof res.body.error.message, "string");
    }
  });
});

describe("headers and origins", () => {
  it("sends security headers and hides the framework", async () => {
    const res = await t.call("GET", "/api/health");
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.equal(res.headers.get("x-powered-by"), null);
  });

  it("allows the app's own origin and never a random one", async () => {
    const own = await t.call("GET", "/api/health", { headers: { origin: "http://localhost:5173" } });
    assert.equal(own.headers.get("access-control-allow-origin"), "http://localhost:5173");
    const evil = await t.call("GET", "/api/health", { headers: { origin: "http://evil.example" } });
    assert.notEqual(evil.headers.get("access-control-allow-origin"), "http://evil.example");
    assert.notEqual(evil.headers.get("access-control-allow-origin"), "*");
  });
});

describe("login is required in the right way", () => {
  it("does not accept the token in the URL or another auth scheme", async () => {
    const u = await t.register("scheme");
    assert.equal((await t.call("GET", `/api/tasks?token=${u.token}`)).status, 401);
    assert.equal((await t.call("GET", "/api/tasks", { headers: { authorization: `Basic ${u.token}` } })).status, 401);
    assert.equal((await t.call("GET", "/api/tasks", { headers: { authorization: "Bearer" } })).status, 401);
  });

  it("registering cannot set fields it should not, like another user's id", async () => {
    const res = await t.call("POST", "/api/auth/register", {
      body: { name: "Sneaky", email: "sneaky@test.dev", password: "Password123!", _id: "64b000000000000000000001", isAdmin: true },
    });
    assert.equal(res.status, 201);
    assert.notEqual(res.body.user.id, "64b000000000000000000001");
    assert.ok(!("isAdmin" in res.body.user));
  });

  it("a task cannot be created for another user by sending a user id", async () => {
    const a = await t.register("victim");
    const b = await t.register("forger");
    const res = await t.call("POST", "/api/tasks", { token: b.token, body: { title: "Forged", user: a.id } });
    assert.equal(res.status, 201);
    const row = await t.models.Task.findById(res.body.id);
    assert.equal(String(row.user), b.id);
  });
});
