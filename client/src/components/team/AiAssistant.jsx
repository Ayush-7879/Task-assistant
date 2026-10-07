import { useState } from "react";
import api, { errorMessage } from "../../api/axios.js";
import { btnGhost, card } from "./ui.jsx";

const ACTIONS = [
  ["summary", "Summarize Project"],
  ["pending", "Show Pending Tasks"],
  ["overdue", "Show Overdue Tasks"],
  ["daily_report", "Generate Daily Report"],
  ["weekly_report", "Generate Weekly Report"],
  ["next_task", "Suggest Next Task"],
  ["workload", "Analyze Project Workload"],
];

// Every answer is built on the server from the team's real tasks; nothing here is written in advance.
export default function AiAssistant({ team, onOpenTask }) {
  const [busy, setBusy] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  const run = async (action) => {
    setBusy(action);
    setError("");
    try {
      const { data } = await api.post(`/teams/${team.id}/assistant`, { action }, { timeout: 60000 });
      setResult(data);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy("");
    }
  };

  return (
    <section className={card} aria-label="AI Project Assistant">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">AI Project Assistant</h2>
        <p className="text-xs text-muted">Answers come from this project's real tasks.</p>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {ACTIONS.map(([id, label]) => (
          <button key={id} onClick={() => run(id)} disabled={Boolean(busy)} className={`${btnGhost} text-xs sm:text-sm ${result?.action === id ? "ring-2 ring-brand/40" : ""}`}>
            {busy === id ? "Working..." : label}
          </button>
        ))}
      </div>

      {error && <p role="alert" className="mt-3 rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}

      {result && (
        <div className="mt-4 rounded-xl bg-canvas p-3 sm:p-4" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink">{result.title}</h3>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${result.source === "ai" ? "bg-brand-soft text-brand-dark" : "bg-surface text-muted ring-1 ring-line"}`}>
              {result.source === "ai" ? "Written by AI from your data" : "Worked out from your data"}
            </span>
          </div>
          <p className="mt-2 whitespace-pre-wrap break-words text-sm text-ink">{result.text}</p>
          {result.items?.length > 0 && (
            <ul className="mt-3 space-y-1.5">
              {result.items.map((t) => (
                <li key={t.id}>
                  <button onClick={() => onOpenTask(t.id)} className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg bg-surface px-3 py-2 text-left text-sm hover:shadow-sm">
                    <span className="min-w-0 flex-1 truncate font-medium text-ink">{t.title}</span>
                    <span className="text-xs text-muted">{t.assignee} - {t.priority}{t.due ? ` - due ${t.due}` : ""}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {result.workload && (
            <ul className="mt-3 space-y-1 text-sm">
              {result.workload.map((w) => (
                <li key={w.userId} className="flex flex-wrap justify-between gap-2 rounded-lg bg-surface px-3 py-1.5">
                  <span className="font-medium text-ink">{w.name}</span>
                  <span className="text-xs text-muted">{w.active} active - {w.completed} done - {w.overdue} overdue</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
