import { useEffect, useState } from "react";
import Modal from "./Modal.jsx";
import api, { errorMessage } from "../api/axios.js";

export default function BreakdownModal({ task, onSaved, onClose }) {
  const [steps, setSteps] = useState(null); // [{ title, on }]
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .post(`/ai/breakdown/${task.id}`)
      .then(({ data }) => setSteps(data.steps.map((title) => ({ title, on: true }))))
      .catch((err) => setError(errorMessage(err)));
  }, [task.id]);

  const toggle = (i) => setSteps(steps.map((s, idx) => (idx === i ? { ...s, on: !s.on } : s)));
  const chosen = steps ? steps.filter((s) => s.on) : [];

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const subtasks = [
        ...(task.subtasks || []),
        ...chosen.map((s) => ({ title: s.title, done: false })),
      ];
      await api.put(`/tasks/${task.id}`, { subtasks });
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal title={`Break down: ${task.title}`} onClose={onClose}>
      {error && <p role="alert" className="mb-3 rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}
      {!steps && !error && <p className="py-6 text-center text-muted">Planning steps...</p>}

      {steps && (
        <>
          <ul className="space-y-2">
            {steps.map((s, i) => (
              <li key={i}>
                <label className="flex cursor-pointer items-start gap-2 text-sm">
                  <input type="checkbox" checked={s.on} onChange={() => toggle(i)} className="mt-0.5 h-4 w-4 accent-brand" />
                  {s.title}
                </label>
              </li>
            ))}
          </ul>
          <div className="mt-5 flex justify-end gap-2">
            <button onClick={onClose} className="rounded-lg border border-line px-4 py-2 text-sm hover:bg-canvas">Cancel</button>
            <button
              onClick={save}
              disabled={busy || chosen.length === 0}
              className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-on-ink hover:bg-brand disabled:opacity-50"
            >
              {busy ? "Saving..." : `Add ${chosen.length} step${chosen.length === 1 ? "" : "s"}`}
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
