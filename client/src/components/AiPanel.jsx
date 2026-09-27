import { useState } from "react";
import Modal from "./Modal.jsx";
import api, { errorMessage } from "../api/axios.js";

const btn = "rounded-lg border border-line px-4 py-2 text-sm font-medium hover:bg-canvas disabled:opacity-50";

export default function AiPanel({ onApplied, onClose }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [summary, setSummary] = useState("");
  const [suggestions, setSuggestions] = useState(null);

  const run = async (name, fn) => {
    setBusy(name);
    setError("");
    try {
      await fn();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy("");
    }
  };

  const loadSummary = () =>
    run("summary", async () => {
      const { data } = await api.get("/ai/summary");
      setSummary(data.summary);
    });

  const loadSuggestions = () =>
    run("priorities", async () => {
      const { data } = await api.post("/ai/prioritize");
      setSuggestions(data.suggestions);
    });

  const apply = (s) =>
    run("apply", async () => {
      await api.put(`/tasks/${s.id}`, { priority: s.priority });
      setSuggestions((list) => list.filter((x) => x.id !== s.id));
      onApplied();
    });

  return (
    <Modal title="AI insights" onClose={onClose}>
      {error && <p role="alert" className="mb-3 rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}

      <div className="flex gap-2">
        <button className={btn} onClick={loadSummary} disabled={Boolean(busy)}>
          {busy === "summary" ? "Summarizing..." : "Summarize my tasks"}
        </button>
        <button className={btn} onClick={loadSuggestions} disabled={Boolean(busy)}>
          {busy === "priorities" ? "Thinking..." : "Suggest priorities"}
        </button>
      </div>

      {summary && <p className="mt-4 rounded-lg bg-brand-soft p-3 text-sm leading-relaxed text-ink">{summary}</p>}

      {suggestions && (
        <div className="mt-4">
          {suggestions.length === 0 ? (
            <p className="text-sm text-muted">Your priorities already look right.</p>
          ) : (
            <ul className="divide-y divide-line rounded-lg border border-line">
              {suggestions.map((s) => (
                <li key={s.id} className="flex items-start justify-between gap-3 px-3 py-2 text-sm">
                  <div>
                    <p className="font-medium">{s.title}</p>
                    <p className="text-muted">
                      {s.current} to <span className="font-medium text-ink">{s.priority}</span>. {s.reason}
                    </p>
                  </div>
                  <button onClick={() => apply(s)} className="shrink-0 rounded-md px-2 py-1 font-medium text-brand hover:bg-brand-soft">
                    Apply
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Modal>
  );
}
