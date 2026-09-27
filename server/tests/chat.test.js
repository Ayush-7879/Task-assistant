import { describe, it, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { createHarness, DAY, localDate, addDays } from "./helpers.js";

// Chat-to-action flows from the implementation plan. The fake AI decides what the "user meant";
// these tests check that our server does the right thing with it, safely.
const t = await createHarness();
after(() => t.stop());
beforeEach(() => t.ai.reset());

const say = (token, text, history = []) =>
  t.call("POST", "/api/ai/chat", { token, body: { messages: [...history, { role: "user", content: text }] } });

// A time in Asia/Kolkata written the way the AI writes it: "YYYY-MM-DDTHH:mm".
const istLocal = (date) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(date);
  const v = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${v.year}-${v.month}-${v.day}T${v.hour}:${v.minute}`;
};

const tomorrowIst = () => addDays(localDate(new Date()), 1);

describe("create a task from a message", () => {
  it('"I have to go to the gym" saves a real task that shows up in the task list', async () => {
    const u = await t.register("gym");
    t.ai.reply({ intent: "CREATE_TASK", reply: "Added: go to the gym.", create: [{ title: "Go to the gym" }] });

    const res = await say(u.token, "After speaking I have to go to the gym");
    assert.equal(res.status, 200);
    assert.equal(res.body.intent, "CREATE_TASK");
    assert.equal(res.body.actions[0].kind, "created");
    assert.equal(res.body.actions[0].title, "Go to the gym");

    const row = await t.models.Task.findOne({ user: u.id });
    assert.equal(row.title, "Go to the gym");
    assert.equal(row.createdVia, "ai");
    assert.equal(row.status, "pending");

    const list = await t.call("GET", "/api/tasks", { token: u.token }); // what the dashboard shows
    assert.deepEqual(list.body.map((x) => x.title), ["Go to the gym"]);
  });

  it("saves at most 5 tasks from one message", async () => {
    const u = await t.register("cap");
    t.ai.reply({ reply: "Added.", create: Array.from({ length: 8 }, (_, i) => ({ title: `Task ${i + 1}` })) });
    await say(u.token, "add lots of tasks");
    assert.equal(await t.models.Task.countDocuments({ user: u.id }), 5);
  });

  it("suggestions are only proposed, never saved", async () => {
    const u = await t.register("propose");
    t.ai.reply({ reply: "Here is a plan.", propose: [{ title: "Read chapter 1" }, { title: "Read chapter 2" }] });
    const res = await say(u.token, "make a study plan");
    assert.equal(res.body.proposed.length, 2);
    assert.equal(await t.models.Task.countDocuments({ user: u.id }), 0);
  });

  it("an unknown intent falls back to general chat", async () => {
    const u = await t.register("intent");
    t.ai.reply({ intent: "TAKE_OVER_THE_WORLD", reply: "Hello!" });
    const res = await say(u.token, "hi");
    assert.equal(res.body.intent, "GENERAL_CHAT");
    assert.deepEqual(res.body.actions, []);
  });
});

describe("reminders from chat", () => {
  it('"Remind me to submit assignment tomorrow at 7 PM" creates the task with the right reminder time', async () => {
    const u = await t.register("remind");
    t.ai.reply({
      intent: "CREATE_REMINDER",
      reply: "I will remind you tomorrow at 7 PM.",
      remind: [{ taskId: null, title: "Submit assignment", remindLocal: `${tomorrowIst()}T19:00` }],
    });

    const res = await say(u.token, "Remind me to submit assignment tomorrow at 7 PM");
    assert.equal(res.status, 200);
    assert.equal(res.body.actions[0].kind, "reminder");

    const row = await t.models.Task.findOne({ user: u.id });
    assert.equal(row.title, "Submit assignment");
    assert.equal(row.dueAt.toISOString(), `${tomorrowIst()}T13:30:00.000Z`); // 19:00 IST
    assert.equal(row.remindBefore, 0); // the alert fires at that time

    // ...and it is delivered: once that time is reached, the alert shows up for this user.
    await t.models.Task.updateOne({ _id: row._id }, { $set: { dueAt: new Date(Date.now() - 30 * 1000) } });
    const alerts = await t.call("GET", "/api/reminders/upcoming", { token: u.token });
    assert.ok(alerts.body.overdue.some((x) => x.id === String(row._id)));
  });

  it("a reminder on an existing task with a due time becomes 'remind me before it is due'", async () => {
    const u = await t.register("remindbefore");
    const due = new Date(Math.floor((Date.now() + 2 * DAY) / 60000) * 60000); // whole minute
    const task = await t.makeTask(u.token, { title: "DBMS assignment", dueAt: due.toISOString() });
    const remindAt = new Date(due.getTime() - 60 * 60000);
    t.ai.reply({ intent: "CREATE_REMINDER", reply: "Reminder set.", remind: [{ taskId: task.id, remindLocal: istLocal(remindAt) }] });

    await say(u.token, "remind me about the DBMS assignment 1 hour before");
    const row = await t.models.Task.findById(task.id);
    assert.equal(row.remindBefore, 60);
    assert.equal(row.dueAt.toISOString(), due.toISOString()); // the due time is unchanged
    assert.equal(await t.models.Task.countDocuments({ user: u.id }), 1); // no extra task
  });

  it("a reminder on a task with no due time sets the due time to the reminder time", async () => {
    const u = await t.register("remindnodue");
    const task = await t.makeTask(u.token, { title: "Call mom" });
    t.ai.reply({ reply: "Done.", remind: [{ taskId: task.id, remindLocal: `${tomorrowIst()}T09:00` }] });
    await say(u.token, "remind me to call mom tomorrow at 9");
    const row = await t.models.Task.findById(task.id);
    assert.equal(row.dueAt.toISOString(), `${tomorrowIst()}T03:30:00.000Z`);
    assert.equal(row.remindBefore, 0);
  });

  it("a reminder time in the past is refused, with an explanation", async () => {
    const u = await t.register("remindpast");
    const yesterday = addDays(localDate(new Date()), -1);
    t.ai.reply({ reply: "OK.", remind: [{ taskId: null, title: "Too late", remindLocal: `${yesterday}T10:00` }] });
    const res = await say(u.token, "remind me yesterday at 10");
    assert.match(res.body.reply, /already passed/i);
    assert.equal(await t.models.Task.countDocuments({ user: u.id }), 0);
  });

  it("an unreadable reminder time is ignored", async () => {
    const u = await t.register("remindbad");
    t.ai.reply({ reply: "OK.", remind: [{ taskId: null, title: "Nope", remindLocal: "sometime soon" }] });
    const res = await say(u.token, "remind me sometime");
    assert.equal(res.status, 200);
    assert.equal(await t.models.Task.countDocuments({ user: u.id }), 0);
  });
});

describe("complete and delete from chat", () => {
  it("marks your task done", async () => {
    const u = await t.register("chatdone");
    const task = await t.makeTask(u.token, { title: "DBMS assignment" });
    t.ai.reply({ intent: "COMPLETE_TASK", reply: "Nice work.", complete: [{ id: task.id }] });
    const res = await say(u.token, "I finished the DBMS assignment");
    assert.equal(res.body.actions[0].kind, "completed");
    const row = await t.models.Task.findById(task.id);
    assert.equal(row.status, "completed");
    assert.ok(row.completedAt);
  });

  it("delete is only a request: nothing is deleted until you confirm", async () => {
    const u = await t.register("chatdel");
    const task = await t.makeTask(u.token, { title: "Old task" });
    t.ai.reply({ intent: "DELETE_TASK", reply: "Do you want to delete it?", remove: [{ id: task.id }] });
    const res = await say(u.token, "delete the old task");
    assert.equal(res.body.actions[0].kind, "delete_request");
    assert.equal(res.body.actions[0].taskId, task.id);
    assert.ok(await t.models.Task.findById(task.id), "the task must still exist");

    // The Delete button in the chat calls the normal delete route.
    assert.equal((await t.call("DELETE", `/api/tasks/${task.id}`, { token: u.token })).status, 204);
    assert.equal(await t.models.Task.findById(task.id), null);
  });

  it("ignores ids that are not yours or do not exist", async () => {
    const a = await t.register("ownerX");
    const b = await t.register("attackerY");
    const victim = await t.makeTask(a.token, { title: "A's task" });
    t.ai.reply({
      reply: "Done.",
      complete: [{ id: victim.id }, { id: "64b0000000000000000000ff" }, { id: "not-an-id" }],
      remove: [{ id: victim.id }],
      remind: [{ taskId: victim.id, remindLocal: `${tomorrowIst()}T10:00` }],
    });

    const res = await say(b.token, "do things to a task that is not mine");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.actions, []); // nothing was done

    const row = await t.models.Task.findById(victim.id);
    assert.equal(row.status, "pending");
    assert.equal(row.dueAt, null);
    assert.equal(await t.models.Task.countDocuments({ user: b.id }), 0);
  });

  it("only your own tasks are sent to the AI as context", async () => {
    const a = await t.register("ctxA");
    const b = await t.register("ctxB");
    await t.makeTask(a.token, { title: "Alpha private" });
    await t.makeTask(b.token, { title: "Bravo private" });
    t.ai.reply({ reply: "Hi." });
    await say(a.token, "what is pending?");
    const system = t.ai.requests.at(-1).messages[0].content;
    assert.match(system, /Alpha private/);
    assert.doesNotMatch(system, /Bravo private/);
  });
});

describe("input checks", () => {
  it("needs a message from the user", async () => {
    const u = await t.register("empty");
    assert.equal((await t.call("POST", "/api/ai/chat", { token: u.token, body: { messages: [] } })).status, 400);
    assert.equal((await t.call("POST", "/api/ai/chat", { token: u.token, body: {} })).status, 400);
    assert.equal(
      (await t.call("POST", "/api/ai/chat", { token: u.token, body: { messages: [{ role: "assistant", content: "hi" }] } })).status,
      400
    );
    assert.equal((await say(u.token, "   ")).status, 400);
    assert.equal((await say(u.token, "x".repeat(1501))).status, 400);
    const tooMany = Array.from({ length: 13 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: "hi" }));
    assert.equal((await t.call("POST", "/api/ai/chat", { token: u.token, body: { messages: tooMany } })).status, 400);
    assert.equal(t.ai.requests.length, 0);
  });

  it("an AI failure saves nothing", async () => {
    const u = await t.register("failsave");
    t.ai.reply({ __raw: "oops, not JSON" });
    const res = await say(u.token, "add a task");
    assert.equal(res.status, 502);
    assert.equal(await t.models.Task.countDocuments({ user: u.id }), 0);
    assert.equal(await t.models.ChatMessage.countDocuments({ user: u.id }), 0);
  });
});

describe("saved chat history", () => {
  it("keeps the conversation in order, with what the assistant did", async () => {
    const u = await t.register("history");
    t.ai.reply({ reply: "Added.", create: [{ title: "Go to the gym" }] });
    await say(u.token, "I have to go to the gym");
    t.ai.reply({ reply: "Sure, anything else?" });
    await say(u.token, "thanks");

    const res = await t.call("GET", "/api/chat/history", { token: u.token });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.map((m) => m.role), ["user", "assistant", "user", "assistant"]);
    assert.equal(res.body[0].content, "I have to go to the gym");
    assert.equal(res.body[1].actions[0].kind, "created");
    assert.equal(res.body[1].actions[0].title, "Go to the gym");
  });

  it("a delete request later shows what happened to the task", async () => {
    const u = await t.register("histdel");
    const task = await t.makeTask(u.token, { title: "Remove me" });
    t.ai.reply({ reply: "Delete it?", remove: [{ id: task.id }] });
    await say(u.token, "delete remove me");

    let history = await t.call("GET", "/api/chat/history", { token: u.token });
    assert.equal(history.body[1].actions[0].kind, "delete_skipped"); // still exists, not confirmed

    await t.call("DELETE", `/api/tasks/${task.id}`, { token: u.token });
    history = await t.call("GET", "/api/chat/history", { token: u.token });
    assert.equal(history.body[1].actions[0].kind, "deleted");
  });

  it("history is private to each user", async () => {
    const a = await t.register("privA");
    const b = await t.register("privB");
    t.ai.reply({ reply: "Hi A." });
    await say(a.token, "secret message from A");
    const res = await t.call("GET", "/api/chat/history", { token: b.token });
    assert.deepEqual(res.body, []);
  });

  it("clearing the chat removes only your messages, not your tasks", async () => {
    const a = await t.register("clearA");
    const b = await t.register("clearB");
    t.ai.reply({ reply: "Added.", create: [{ title: "Keep this task" }] });
    await say(a.token, "add keep this task");
    t.ai.reply({ reply: "Hello B." });
    await say(b.token, "hello");

    assert.equal((await t.call("DELETE", "/api/chat/history", { token: a.token })).status, 204);
    assert.deepEqual((await t.call("GET", "/api/chat/history", { token: a.token })).body, []);
    assert.equal((await t.call("GET", "/api/chat/history", { token: b.token })).body.length, 2);
    assert.equal(await t.models.Task.countDocuments({ user: a.id }), 1);
  });
});
