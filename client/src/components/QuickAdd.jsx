import { useState } from "react";
import api, { errorMessage } from "../api/axios.js";
import { useSpeech } from "../hooks/useSpeech.js";

const AUTO_KEY = "ta_auto_save";

const readAuto = () => {
  try {
    return localStorage.getItem(AUTO_KEY) !== "off"; // on by default
  } catch {
    return true;
  }
};

// Type or speak a sentence. By default the AI saves the task straight away
// (with Undo and Edit). Turn "Save automatically" off to review a draft first.
// On phones the input takes the full first row and the buttons sit on the second row.
export default function QuickAdd({ onDraft, onCreated }) {
  const [text, setText] = useState("");
  const [lang, setLang] = useState("en-IN");
  const [auto, setAuto] = useState(readAuto);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const speech = useSpeech();

  const toggleAuto = (e) => {
    setAuto(e.target.checked);
    try {
      localStorage.setItem(AUTO_KEY, e.target.checked ? "on" : "off");
    } catch {
      /* storage unavailable: setting just won't persist */
    }
  };

  const run = async (sentence, autoSave) => {
    if (!sentence.trim() || busy) return;
    setError("");
    setBusy(true);
    try {
      const { data } = await api.post("/ai/parse-task", { text: sentence });
      const { draft, clarification } = data;

      // Not enough information, or review mode: let the user check the draft.
      if (clarification || !autoSave) {
        onDraft(draft, clarification);
      } else {
        const { data: task } = await api.post("/tasks", {
          title: draft.title,
          description: draft.description,
          priority: draft.priority,
          category: draft.category?.id || null,
          dueAt: draft.dueAt,
          estimatedMinutes: draft.estimatedMinutes,
          createdVia: "ai",
        });
        onCreated(task);
      }
      setText("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const submit = (e) => {
    e.preventDefault();
    run(text, auto);
  };

  // When you finish speaking, the task is created without pressing anything.
  const toggleMic = () =>
    speech.listening ? speech.stop() : speech.start(lang, setText, (final) => run(final, auto));

  return (
    <form onSubmit={submit} className="rounded-xl border border-line bg-surface shadow-sm p-3">
      <div className="flex flex-wrap gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder='Type or say: "I have to go to the gym"'
          aria-label="Describe a task"
          maxLength={500}
          className="min-h-11 w-full min-w-0 rounded-lg border border-line px-3 py-2 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 sm:min-h-0 sm:w-auto sm:flex-1"
        />
        {speech.supported && (
          <>
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value)}
              aria-label="Voice language"
              className="min-h-11 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 text-sm sm:min-h-0 sm:flex-none"
            >
              <option value="en-IN">English (India)</option>
              <option value="hi-IN">Hindi</option>
              <option value="en-US">English (US)</option>
            </select>
            <button
              type="button"
              onClick={toggleMic}
              aria-pressed={speech.listening}
              className={`min-h-11 rounded-lg border px-4 text-sm font-medium sm:min-h-0 sm:px-3 ${
                speech.listening ? "border-high bg-high-soft text-high" : "border-line text-ink hover:bg-canvas"
              }`}
            >
              {speech.listening ? "Stop" : "Speak"}
            </button>
          </>
        )}
        <button
          type="submit"
          disabled={busy || !text.trim()}
          className={`min-h-11 rounded-lg bg-brand px-5 py-2 text-sm font-medium text-on-brand hover:bg-brand-dark disabled:opacity-50 sm:min-h-0 sm:px-4 ${
            speech.supported ? "" : "flex-1 sm:flex-none"
          }`}
        >
          {busy ? "Adding..." : "Add"}
        </button>
      </div>

      <label className="mt-2 flex min-h-8 items-center gap-2 text-xs text-muted">
        <input type="checkbox" checked={auto} onChange={toggleAuto} className="h-4 w-4 accent-brand" />
        Save automatically (turn off to review each task first)
      </label>

      {speech.listening && <p className="mt-2 text-xs text-brand">Listening... speak now.</p>}
      {(error || speech.error) && (
        <p role="alert" className="mt-2 text-sm text-high">{error || speech.error}</p>
      )}
      {!speech.supported && <p className="mt-2 text-xs text-muted">Voice input needs Chrome or Edge.</p>}
    </form>
  );
}
