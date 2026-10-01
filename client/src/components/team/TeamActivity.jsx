import { useCallback, useEffect, useState } from "react";
import api, { errorMessage } from "../../api/axios.js";
import { card, fmtWhen } from "./ui.jsx";

// A small coloured dot per kind of event, so the list can be scanned quickly.
const DOT = {
  task_created: "bg-medium", task_assigned: "bg-office", task_updated: "bg-line-strong", task_deleted: "bg-high",
  status_changed: "bg-gold", task_completed: "bg-low", priority_changed: "bg-gold", comment_added: "bg-home",
  file_uploaded: "bg-home", member_added: "bg-low", member_removed: "bg-high", member_left: "bg-high", role_changed: "bg-office",
  team_created: "bg-low", goal_created: "bg-office", goal_deleted: "bg-high", event_created: "bg-office",
  help_requested: "bg-gold", help_assigned: "bg-office", help_progress: "bg-medium", help_resolved: "bg-low",
  blocker_reported: "bg-high", blocker_resolved: "bg-low", discussion_started: "bg-home", discussion_reply: "bg-home",
  discussion_pinned: "bg-gold", discussion_resolved: "bg-low", resource_added: "bg-home", announcement: "bg-gold",
  goal_member_added: "bg-office", milestone_created: "bg-office", milestone_completed: "bg-low", progress_updated: "bg-medium",
};

export default function TeamActivity({ team, version, onOpenTask }) {
  const [items, setItems] = useState(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get(`/teams/${team.id}/activity`, { params: { limit: 30 } });
      setItems(data.items);
      setMore(data.hasMore);
      setError("");
    } catch (err) {
      setError(errorMessage(err));
      setItems((i) => i ?? []);
    }
  }, [team.id]);
  useEffect(() => { load(); }, [load, version]);

  const loadMore = async () => {
    setBusy(true);
    try {
      const { data } = await api.get(`/teams/${team.id}/activity`, { params: { limit: 30, before: items[items.length - 1].id } });
      setItems((list) => [...list, ...data.items]);
      setMore(data.hasMore);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={card} aria-label="Activity">
      <h2 className="text-sm font-semibold text-ink">Activity</h2>
      {error && <p role="alert" className="mt-3 rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}
      {items === null && <p className="py-8 text-center text-sm text-muted">Loading activity...</p>}
      {items && items.length === 0 && !error && <p className="mt-3 text-sm text-muted">Nothing has happened yet.</p>}
      {items && items.length > 0 && (
        <ul className="mt-3 divide-y divide-line">
          {items.map((a) => (
            <li key={a.id} className="flex items-start gap-3 py-2.5">
              <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${DOT[a.type] || "bg-line-strong"}`} aria-hidden="true" />
              <div className="min-w-0 flex-1 text-sm text-ink">
                <b className="font-semibold">{a.actor}</b>{" "}
                {a.taskId && a.type !== "task_deleted" ? (
                  <button onClick={() => onOpenTask(a.taskId)} className="break-words text-left hover:underline">{a.text}</button>
                ) : (
                  <span className="break-words">{a.text}</span>
                )}
                <span className="block text-xs text-muted">{fmtWhen(a.createdAt)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
      {more && <div className="mt-3 text-center"><button onClick={loadMore} disabled={busy} className="min-h-10 rounded-lg border border-line px-4 text-sm font-medium text-ink hover:bg-canvas disabled:opacity-60">{busy ? "Loading..." : "Load more"}</button></div>}
    </section>
  );
}
