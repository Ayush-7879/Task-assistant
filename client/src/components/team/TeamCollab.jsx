import { useSearchParams } from "react-router-dom";
import TeamMembers from "./TeamMembers.jsx";
import SupportPanel from "./SupportPanel.jsx";
import DiscussionPanel from "./DiscussionPanel.jsx";
import ResourcesPanel from "./ResourcesPanel.jsx";
import { can } from "./ui.jsx";

const SUBS = [
  ["people", "Members"],
  ["help", "Help Requests"],
  ["discussion", "Discussion"],
  ["resources", "Resources"],
];

// The Members tab. Besides the people it now holds what the team does together: help requests,
// discussion and shared resources.
export default function TeamCollab({ team, stats, version, onTeam, onLeave, onAdd, onCreateTask, onViewTasks, onChanged }) {
  const [params, setParams] = useSearchParams();
  const sub = SUBS.some(([s]) => s === params.get("sub")) ? params.get("sub") : "people";
  const go = (s) => setParams((p) => { const n = new URLSearchParams(p); n.set("sub", s); return n; }, { replace: true });
  const badge = { help: (stats?.support?.open || 0) + (stats?.support?.blockers || 0) };

  return (
    <div className="space-y-4">
      <div className="scroll-hide -mx-4 overflow-x-auto px-4" role="tablist" aria-label="Members section">
        <div className="flex min-w-max gap-2">
          {SUBS.map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={sub === id}
              onClick={() => go(id)}
              className={`flex min-h-10 items-center gap-2 rounded-full px-4 text-sm font-medium ${sub === id ? "bg-brand text-on-brand" : "border border-line bg-surface text-muted hover:bg-canvas"}`}
            >
              {label}
              {badge[id] > 0 && <span className={`rounded-full px-1.5 text-[11px] font-semibold ${sub === id ? "bg-white/25" : "bg-brand-soft text-brand-dark"}`}>{badge[id]}</span>}
            </button>
          ))}
        </div>
      </div>

      {sub === "people" && (
        <>
          {can.manageTasks(team.myRole) && (
            <section className="rounded-xl border border-line bg-surface p-3 shadow-sm sm:p-4" aria-label="Leader controls">
              <h2 className="text-sm font-semibold text-ink">Leader controls</h2>
              <div className="mt-2 flex flex-wrap gap-2">
                <button onClick={onCreateTask} className="min-h-10 rounded-lg border border-line bg-surface px-3 text-sm font-medium text-ink hover:bg-canvas">Assign a task</button>
                <button onClick={() => go("help")} className="min-h-10 rounded-lg border border-line bg-surface px-3 text-sm font-medium text-ink hover:bg-canvas">
                  Help requests {stats?.support?.open ? `(${stats.support.open})` : ""}
                </button>
                <button onClick={() => { setParams((p) => { const n = new URLSearchParams(p); n.set("sub", "help"); n.set("kind", "blocker"); return n; }, { replace: true }); }} className={`min-h-10 rounded-lg border px-3 text-sm font-medium hover:bg-canvas ${stats?.support?.blockers ? "border-high/40 text-high" : "border-line text-ink"}`}>
                  Blockers {stats?.support?.blockers ? `(${stats.support.blockers})` : ""}
                </button>
                <button onClick={() => go("discussion")} className="min-h-10 rounded-lg border border-line bg-surface px-3 text-sm font-medium text-ink hover:bg-canvas">Manage discussions</button>
                <button onClick={() => go("resources")} className="min-h-10 rounded-lg border border-line bg-surface px-3 text-sm font-medium text-ink hover:bg-canvas">Manage resources</button>
              </div>
              <p className="mt-2 text-xs text-muted">Send a project announcement from the Overview tab.</p>
            </section>
          )}
          <TeamMembers team={team} stats={stats} onTeam={onTeam} onLeave={onLeave} onAdd={onAdd} onViewTasks={onViewTasks} />
        </>
      )}
      {sub === "help" && <SupportPanel team={team} version={version} onChanged={onChanged} initialKind={params.get("kind") || ""} key={params.get("kind") || "all"} />}
      {sub === "discussion" && <DiscussionPanel team={team} version={version} onChanged={onChanged} />}
      {sub === "resources" && <ResourcesPanel team={team} version={version} onChanged={onChanged} />}
    </div>
  );
}
