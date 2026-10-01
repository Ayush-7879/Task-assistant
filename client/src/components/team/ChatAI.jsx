import { useState } from "react";
import api, { errorMessage } from "../../api/axios.js";
import Modal from "../Modal.jsx";
import { PRIORITY, btnGhost, btnPrimary, can, selectCls } from "./ui.jsx";

const ACTIONS = [
  ["summarize", "Summarize discussion"],
  ["actions", "Extract action items"],
  ["questions", "Find unresolved questions"],
  ["tasks", "Create tasks from action items"],
];

// The AI reads the latest messages of the channel and proposes. Nothing becomes a task until the person ticks it and presses Create.
export default function ChatAI({ team, channel, me, onClose, onChanged }) {
  const leader = can.manageTasks(me.role);
  const [kind, setKind] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [items, setItems] = useState([]);
  const [creating, setCreating] = useState(false);
  const [made, setMade] = useState(null);

  const run = async (id) => {
    setKind(id);
    setBusy(true);
    setError("");
    setResult(null);
    setItems([]);
    setMade(null);
    try {
      const { data } = await api.post(`/teams/${team.id}/chat/${channel}/ai`, { action: id === "tasks" ? "actions" : id }, { timeout: 60000 });
      setResult(data);
      setItems(data.actionItems.map((a, i) => ({ ...a, key: i, checked: true, assigneeId: leader ? a.assigneeId || me.userId : me.userId })));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const chosen = items.filter((i) => i.checked);
  const createTasks = async () => {
    setCreating(true);
    setError("");
    const done = new Set();
    const failed = [];
    for (const i of chosen) {
      try {
        await api.post(`/teams/${team.id}/tasks`, {
          title: i.task.slice(0, 255),
          description: `Source: Discussion (AI action item from #${channel})`,
          assigneeId: i.assigneeId,
          priority: i.priority,
          source: "discussion",
        });
        done.add(i.key);
      } catch (err) {
        failed.push(`${i.task}: ${errorMessage(err)}`);
      }
    }
    setCreating(false);
    if (done.size) onChanged();
    setMade(done.size);
    setItems((all) => all.filter((i) => !done.has(i.key)));
    if (failed.length) setError(failed.join(" | "));
  };

  const patch = (key, p) => setItems((all) => all.map((i) => (i.key === key ? { ...i, ...p } : i)));

  return (
    <Modal title="AI assistant" onClose={onClose} wide>
      <div className="space-y-4">
        <p className="text-sm text-muted">Reads the latest messages of <b className="text-ink">#{channel}</b> and suggests. You decide what happens next.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {ACTIONS.map(([id, label]) => (
            <button key={id} onClick={() => run(id)} disabled={busy} aria-pressed={kind === id} className={`${btnGhost} justify-center ${kind === id ? "border-brand bg-brand-soft" : ""}`}>{label}</button>
          ))}
        </div>

        {busy && <p className="py-6 text-center text-sm text-muted" role="status">Reading the discussion...</p>}
        {error && <p role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}
        {made !== null && made > 0 && <p role="status" className="rounded-lg bg-low-soft px-3 py-2 text-sm text-low">{made} {made === 1 ? "task" : "tasks"} created. Find {made === 1 ? "it" : "them"} in the Tasks tab.</p>}

        {result && !busy && !(made > 0 && items.length === 0) && (
          <div className="space-y-4 rounded-xl border border-line bg-canvas/60 p-4">
            <p className="text-xs text-muted">Based on the latest {result.messagesRead} messages.</p>

            {kind === "summarize" && (
              <section>
                <h3 className="text-sm font-semibold text-ink">Discussion Summary</h3>
                {result.summary.length ? <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink">{result.summary.map((s, i) => <li key={i}>{s}</li>)}</ul> : <p className="mt-1 text-sm text-muted">Nothing to summarize yet.</p>}
              </section>
            )}

            {kind === "questions" && (
              <section>
                <h3 className="text-sm font-semibold text-ink">Unresolved questions</h3>
                {result.questions.length ? <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink">{result.questions.map((s, i) => <li key={i}>{s}</li>)}</ul> : <p className="mt-1 text-sm text-muted">No open questions found.</p>}
              </section>
            )}

            {(kind === "actions" || kind === "tasks") && (
              <section>
                <h3 className="text-sm font-semibold text-ink">{kind === "tasks" ? "Review the tasks to create" : "Action Items"}</h3>
                {items.length === 0 && made === null && <p className="mt-1 text-sm text-muted">No action items found.</p>}
                {items.length > 0 && (
                  <ul className="mt-2 space-y-2">
                    {items.map((i) => (
                      <li key={i.key} className="rounded-lg border border-line bg-surface p-3">
                        <label className="flex items-start gap-2 text-sm text-ink">
                          <input type="checkbox" checked={i.checked} onChange={(e) => patch(i.key, { checked: e.target.checked })} className="mt-1 h-4 w-4" />
                          <span className="min-w-0 flex-1 break-words">{i.task}</span>
                        </label>
                        <div className="mt-2 flex flex-wrap items-center gap-2 pl-6 text-xs text-muted">
                          {leader ? (
                            <select value={i.assigneeId} onChange={(e) => patch(i.key, { assigneeId: e.target.value })} aria-label="Assigned to" className={`${selectCls} min-h-8 py-0 text-xs`}>
                              {team.members.map((m) => <option key={m.userId} value={m.userId}>{m.name}</option>)}
                            </select>
                          ) : (
                            <span>{i.assignee && i.assignee !== team.members.find((m) => m.isMe)?.name ? `${i.assignee} was suggested; ` : ""}assigned to you</span>
                          )}
                          <select value={i.priority} onChange={(e) => patch(i.key, { priority: e.target.value })} aria-label="Priority" className={`${selectCls} min-h-8 py-0 text-xs`}>
                            {Object.entries(PRIORITY).map(([id, p]) => <option key={id} value={id}>{p.label}</option>)}
                          </select>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                {items.length > 0 && (
                  <div className="mt-3 flex justify-end">
                    <button onClick={createTasks} disabled={creating || chosen.length === 0} className={btnPrimary}>{creating ? "Creating..." : `Create ${chosen.length} ${chosen.length === 1 ? "task" : "tasks"}`}</button>
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
