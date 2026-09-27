// Shared test setup. Every test file calls createHarness() once.
//
// - Uses a SEPARATE test database (never your real one) and deletes it when the tests finish.
// - Starts the real Express app on a random port and talks to it with fetch.
// - Starts a tiny fake "AI provider", so the AI and chat tests are fast, free and repeatable.
import http from "node:http";

export const MIN = 60 * 1000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;

export const isoIn = (ms) => new Date(Date.now() + ms).toISOString();

// "YYYY-MM-DD" of a moment in a time zone (default: the app's default user time zone).
export const localDate = (date, timeZone = "Asia/Kolkata") =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);

export const addDays = (dateStr, n) => {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

function createFakeAi() {
  const state = { responder: null, requests: [] };

  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      let body = {};
      try {
        body = JSON.parse(raw);
      } catch {
        /* keep {} */
      }
      state.requests.push(body);
      const out = state.responder ? state.responder(body) : {};

      // { __status: 500 } makes the fake provider fail. { __raw: "text" } sends text that is not JSON.
      if (out && out.__status) {
        res.writeHead(out.__status, { "content-type": "application/json" });
        return res.end(JSON.stringify({ error: { message: out.__message || "provider error" } }));
      }
      const content = out && out.__raw !== undefined ? out.__raw : JSON.stringify(out);
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          id: "fake-1",
          object: "chat.completion",
          created: 0,
          model: "fake-model",
          choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content } }],
        })
      );
    });
  });

  return {
    start: () => new Promise((resolve) => server.listen(0, "127.0.0.1", resolve)),
    get baseUrl() {
      return `http://127.0.0.1:${server.address().port}/v1`;
    },
    // ai.reply({ ... }) or ai.reply((requestBody) => ({ ... }))
    reply(fnOrObject) {
      state.responder = typeof fnOrObject === "function" ? fnOrObject : () => fnOrObject;
    },
    get requests() {
      return state.requests;
    },
    // The JSON the app sent as the last message (the task list, for most AI calls).
    lastUserJson() {
      const last = state.requests.at(-1);
      return JSON.parse(last.messages.at(-1).content);
    },
    reset() {
      state.requests.length = 0;
      state.responder = null;
    },
    stop() {
      server.closeAllConnections?.();
      return new Promise((resolve) => server.close(resolve));
    },
  };
}

export async function createHarness() {
  const ai = createFakeAi();
  await ai.start();

  // The database is chosen BEFORE the app is loaded. It must have "test" in its name.
  const uri = process.env.MONGODB_TEST_URI || `mongodb://127.0.0.1:27017/task_assistant_test_${process.pid}`;
  const dbName = uri.split("?")[0].split("/").pop();
  if (!/test/i.test(dbName)) {
    throw new Error(`Refusing to run: the test database name "${dbName}" must contain "test". Check MONGODB_TEST_URI.`);
  }

  Object.assign(process.env, {
    MONGODB_URI: uri,
    JWT_SECRET: "test-secret-for-the-test-suite-0123456789",
    DISABLE_RATE_LIMIT: "1",
    CLIENT_URL: "http://localhost:5173",
    AI_BASE_URL: ai.baseUrl,
    AI_API_KEY: "test-key",
    AI_MODEL: "fake-model",
  });
  for (const key of ["SMTP_HOST", "SMTP_USER", "SMTP_PASS"]) delete process.env[key];
  // Push notifications default to "off" unless a test turns them on (see push.test.js).
  for (const key of ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"]) delete process.env[key];

  const { default: app } = await import("../src/app.js");
  const { connectDB, default: mongoose } = await import("../src/db/connect.js");
  await connectDB();
  // Build unique indexes now, so duplicate checks behave from the first test.
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));

  const [{ default: User }, { default: Task }, { default: Category }, { default: ChatMessage }, { default: PushSubscription }] =
    await Promise.all([
      import("../src/models/User.js"),
      import("../src/models/Task.js"),
      import("../src/models/Category.js"),
      import("../src/models/ChatMessage.js"),
      import("../src/models/PushSubscription.js"),
    ]);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  // call("GET", "/api/tasks", { token, body, headers }) -> { status, body, text, headers }
  async function call(method, path, { token, body, headers } = {}) {
    const res = await fetch(baseUrl + path, {
      method,
      headers: {
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* not JSON (for example a 204) */
    }
    return { status: res.status, body: json, text, headers: res.headers };
  }

  let counter = 0;
  async function register(label = "user", extra = {}) {
    counter += 1;
    const email = `${label}-${counter}-${process.pid}@test.dev`;
    const password = "Password123!";
    const res = await call("POST", "/api/auth/register", { body: { name: `Test ${label}`, email, password, ...extra } });
    if (res.status !== 201) throw new Error(`register failed: ${res.status} ${res.text}`);
    return { token: res.body.token, id: res.body.user.id, email, password, user: res.body.user };
  }

  // Create a task through the real API and return it.
  async function makeTask(token, fields = {}) {
    const res = await call("POST", "/api/tasks", { token, body: { title: "Test task", ...fields } });
    if (res.status !== 201) throw new Error(`makeTask failed: ${res.status} ${res.text}`);
    return res.body;
  }

  async function stop() {
    try {
      if (/test/i.test(mongoose.connection.name)) await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
      await ai.stop();
    }
  }

  return { call, register, makeTask, ai, models: { User, Task, Category, ChatMessage, PushSubscription }, mongoose, stop };
}
