import { useEffect, useRef, useState } from "react";
import api, { errorMessage } from "../api/axios.js";
import { useSpeech } from "../hooks/useSpeech.js";
import { formatDue } from "../utils/dates.js";

const SUGGESTIONS = ["What's pending today?", "What do I have tomorrow?", "Which tasks are overdue?", "Make a 3-day study plan for OS"];
// Shown only after tapping "More".
const MORE_SUGGESTIONS = ["What should I do first?", "What is due this week?", "Show high priority tasks", "Plan my day"];

const ttsSupported = typeof window !== "undefined" && "speechSynthesis" in window;

const GREETING = {
  role: "assistant",
  greeting: true,
  content: "Hi. Ask about your tasks, tell me what you need to do, ask for a reminder, or say a task is done.",
};

// One line under an assistant message describing what it did. Delete requests get buttons.
function ActionLine({ a, onDelete, onKeep }) {
  const when = (iso) => formatDue(iso);
  switch (a.kind) {
    case "created":
      return <><span className="font-medium text-brand-dark">Added:</span> {a.title} ({when(a.dueAt)})</>;
    case "completed":
      return <><span className="font-medium text-brand-dark">Marked done:</span> {a.title}</>;
    case "reminder":
      return <><span className="font-medium text-brand-dark">Reminder set:</span> {a.title} ({when(a.remindAt)})</>;
    case "deleted":
      return <><span className="font-medium text-high">Deleted:</span> {a.title}</>;
    case "delete_skipped":
      return <><span className="font-medium text-muted">Not deleted:</span> {a.title}</>;
    case "delete_request":
      return (
        <span className="flex flex-wrap items-center gap-2">
          <span><span className="font-medium text-high">Delete</span> "{a.title}"?</span>
          <button onClick={onDelete} className="min-h-9 rounded-md bg-high px-3 text-xs font-medium text-on-high">Delete</button>
          <button onClick={onKeep} className="min-h-9 rounded-md border border-line px-3 text-xs">Keep</button>
        </span>
      );
    default:
      return null;
  }
}

// Chat with your tasks. Voice in, optional voice out. The conversation is saved on the server.
export default function Chat() {
  const [messages, setMessages] = useState([GREETING]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [error, setError] = useState("");
  const [lang, setLang] = useState("en-IN");
  const [readAloud, setReadAloud] = useState(false);
  const speech = useSpeech();
  const endRef = useRef(null);
  const busyRef = useRef(false);

  // Bring back the saved conversation.
  useEffect(() => {
    let cancelled = false;
    api
      .get("/chat/history")
      .then(({ data }) => {
        if (!cancelled && data.length) {
          setMessages([GREETING, ...data.map((m) => ({ role: m.role, content: m.content, actions: m.actions }))]);
        }
      })
      .catch(() => {
        /* no saved history yet, or offline: start with the greeting */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, busy]);

  const clearChat = async () => {
    if (!window.confirm("Clear this whole conversation? Your tasks are not affected.")) return;
    try {
      await api.delete("/chat/history");
      setMessages([GREETING]);
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const setActionKind = (msgIndex, taskId, kind) =>
    setMessages((list) =>
      list.map((m, i) =>
        i === msgIndex ? { ...m, actions: m.actions.map((a) => (a.taskId === taskId ? { ...a, kind } : a)) } : m
      )
    );

  const confirmDelete = async (msgIndex, action) => {
    setError("");
    try {
      await api.delete(`/tasks/${action.taskId}`);
      setActionKind(msgIndex, action.taskId, "deleted");
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  useEffect(() => () => ttsSupported && window.speechSynthesis.cancel(), []);

  const speak = (text) => {
    if (!ttsSupported) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    window.speechSynthesis.speak(u);
  };

  const send = async (text, history) => {
    const content = text.trim();
    if (!content || busyRef.current) return;
    busyRef.current = true;
    setError("");
    setBusy(true);
    setInput("");

    const next = [...history, { role: "user", content }];
    setMessages(next);
    try {
      // Only the last 10 plain messages go to the server.
      const payload = next
        .filter((m) => !m.greeting)
        .slice(-10)
        .map(({ role, content }) => ({ role, content }));
      const { data } = await api.post("/ai/chat", { messages: payload });
      setMessages([...next, { role: "assistant", content: data.reply, actions: data.actions, proposed: data.proposed }]);
      if (readAloud) speak(data.reply);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const onSubmit = (e) => {
    e.preventDefault();
    send(input, messages);
  };

  const toggleMic = () =>
    speech.listening ? speech.stop() : speech.start(lang, setInput, (final) => send(final, messages));

  const addProposed = async (index, chosen) => {
    setError("");
    try {
      const results = await Promise.all(
        chosen.map((t) =>
          api.post("/tasks", {
            title: t.title,
            description: t.description,
            priority: t.priority,
            category: t.category?.id || null,
            dueAt: t.dueAt,
            estimatedMinutes: t.estimatedMinutes,
            createdVia: "ai",
          })
        )
      );
      setMessages((list) =>
        list.map((m, i) =>
          i === index
            ? {
                ...m,
                proposed: [],
                actions: [
                  ...(m.actions || []),
                  ...results.map((r) => ({ kind: "created", taskId: r.data.id, title: r.data.title, dueAt: r.data.dueAt })),
                ],
              }
            : m
        )
      );
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    // The top bar and tab bar come from AppShell. The min-height keeps the message box at the bottom.
    <div className="flex min-h-[calc(100dvh-8rem)] flex-col md:min-h-[calc(100dvh-4.5rem)]">
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-4 py-4 sm:px-6">
        <ul className="flex-1 space-y-3 pb-4">
          {messages.map((m, i) => (
            <li key={i} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                  m.role === "user" ? "bg-brand text-on-brand" : "border border-line bg-surface text-ink"
                }`}
              >
                <p className="whitespace-pre-wrap">{m.content}</p>

                {m.actions?.length > 0 && (
                  <ul className="mt-2 space-y-1 border-t border-line pt-2 text-xs text-muted">
                    {m.actions.map((a, k) => (
                      <li key={`${a.kind}-${a.taskId}-${k}`}>
                        <ActionLine a={a} onDelete={() => confirmDelete(i, a)} onKeep={() => setActionKind(i, a.taskId, "delete_skipped")} />
                      </li>
                    ))}
                  </ul>
                )}

                {m.proposed?.length > 0 && <Proposed items={m.proposed} onAdd={(chosen) => addProposed(i, chosen)} />}
              </div>
            </li>
          ))}

          {busy && (
            <li className="flex justify-start">
              <div className="rounded-2xl border border-line bg-surface px-4 py-2.5 text-sm text-muted">Thinking...</div>
            </li>
          )}
          <div ref={endRef} />
        </ul>

        {/* Always shown, before and after every answer. */}
        <div className="mb-3 flex flex-wrap gap-2">
          {(showMore ? [...SUGGESTIONS, ...MORE_SUGGESTIONS] : SUGGESTIONS).map((s) => (
            <button
              key={s}
              onClick={() => send(s, messages)}
              disabled={busy}
              className="min-h-10 shrink-0 rounded-full border border-line bg-surface px-4 py-1.5 text-xs text-ink hover:bg-brand-soft disabled:opacity-50"
            >
              {s}
            </button>
          ))}
          <button
            onClick={() => setShowMore((v) => !v)}
            aria-expanded={showMore}
            className="min-h-10 shrink-0 rounded-full border border-brand px-4 py-1.5 text-xs font-medium text-brand hover:bg-brand-soft"
          >
            {showMore ? "Less" : "More"}
          </button>
        </div>

        {(error || speech.error) && (
          <p role="alert" className="mb-2 rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error || speech.error}</p>
        )}
        {speech.listening && <p className="mb-2 text-xs text-brand">Listening... speak now.</p>}

        <form onSubmit={onSubmit} className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] space-y-2 bg-canvas pb-3 pt-1 md:bottom-0">
          <div className="flex gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder='Ask something, or say "I have to go to the gym"'
              aria-label="Message"
              maxLength={1000}
              className="min-h-11 min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-2.5 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
            />
            {speech.supported && (
              <button
                type="button"
                onClick={toggleMic}
                aria-pressed={speech.listening}
                className={`min-h-11 rounded-lg border px-3 text-sm font-medium ${
                  speech.listening ? "border-high bg-high-soft text-high" : "border-line bg-surface hover:bg-canvas"
                }`}
              >
                {speech.listening ? "Stop" : "Speak"}
              </button>
            )}
            <button
              type="submit"
              disabled={busy || !input.trim()}
              className="min-h-11 rounded-lg bg-brand px-4 text-sm font-medium text-on-brand hover:bg-brand-dark disabled:opacity-50"
            >
              Send
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-muted">
            {speech.supported && (
              <label className="flex items-center gap-2">
                Voice language
                <select value={lang} onChange={(e) => setLang(e.target.value)} className="rounded-md border border-line bg-surface px-1.5 py-1">
                  <option value="en-IN">English (India)</option>
                  <option value="hi-IN">Hindi</option>
                  <option value="en-US">English (US)</option>
                </select>
              </label>
            )}
            {ttsSupported && (
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={readAloud}
                  onChange={(e) => {
                    setReadAloud(e.target.checked);
                    if (!e.target.checked) window.speechSynthesis.cancel();
                  }}
                  className="h-3.5 w-3.5 accent-brand"
                />
                Read replies aloud
              </label>
            )}
            {messages.length > 1 && (
              <button type="button" onClick={clearChat} className="ml-auto min-h-9 rounded-md px-2 text-xs text-muted hover:bg-high-soft hover:text-high">
                Clear chat
              </button>
            )}
          </div>
        </form>
      </main>
    </div>
  );
}

// Suggested tasks (study plan, breakdown). Nothing is saved until you click Add.
function Proposed({ items, onAdd }) {
  const [on, setOn] = useState(() => items.map(() => true));
  const [busy, setBusy] = useState(false);
  const chosen = items.filter((_, i) => on[i]);

  const add = async () => {
    setBusy(true);
    await onAdd(chosen);
    setBusy(false);
  };

  return (
    <div className="mt-3 border-t border-line pt-2">
      <p className="mb-1 text-xs font-medium text-muted">Suggested tasks</p>
      <ul className="space-y-1">
        {items.map((t, i) => (
          <li key={i}>
            <label className="flex cursor-pointer items-start gap-2 text-xs">
              <input
                type="checkbox"
                checked={on[i]}
                onChange={() => setOn(on.map((v, idx) => (idx === i ? !v : v)))}
                className="mt-0.5 h-3.5 w-3.5 accent-brand"
              />
              <span>
                {t.title}
                <span className="text-muted"> ({formatDue(t.dueAt)})</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <button
        onClick={add}
        disabled={busy || chosen.length === 0}
        className="mt-2 rounded-lg bg-brand px-3 py-1.5 text-xs font-medium text-on-brand hover:bg-brand-dark disabled:opacity-50"
      >
        {busy ? "Adding..." : `Add ${chosen.length} task${chosen.length === 1 ? "" : "s"}`}
      </button>
    </div>
  );
}
