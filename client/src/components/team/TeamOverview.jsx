import AiAssistant from "./AiAssistant.jsx";
import Announcements from "./Announcements.jsx";
import { PriorityBadge, card, fmtDay } from "./ui.jsx";

const GROUPS = [
  ["overdue", "Overdue", "text-high", "border-l-high"],
  ["today", "Due Today", "text-brand-dark", "border-l-gold"],
  ["tomorrow", "Due Tomorrow", "text-medium", "border-l-medium"],
  ["upcoming", "Upcoming", "text-low", "border-l-low"],
];

// Overview tab: what is due when, then the AI Team Assistant.
export default function TeamOverview({ team, stats, version, onOpenTask }) {
  return (
    <div className="space-y-4">
      <Announcements team={team} version={version} />

      <section className={card} aria-label="Deadlines">
        <h2 className="text-sm font-semibold text-ink">Deadlines</h2>
        {!stats ? (
          <p className="py-6 text-center text-sm text-muted">Loading...</p>
        ) : (
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            {GROUPS.map(([id, label, tone, stripe]) => {
              const g = stats.deadlines[id];
              return (
                <div key={id} className={`rounded-xl border border-l-[3px] border-line bg-canvas/50 p-3 ${stripe}`}>
                  <div className="flex items-center justify-between">
                    <h3 className={`text-sm font-semibold ${tone}`}>{label}</h3>
                    <span className="rounded-full bg-surface px-2 py-0.5 text-xs font-semibold text-ink ring-1 ring-line">{g.count}</span>
                  </div>
                  {g.count === 0 ? (
                    <p className="mt-2 text-xs text-muted">Nothing here.</p>
                  ) : (
                    <ul className="mt-2 space-y-1.5">
                      {g.tasks.slice(0, 4).map((t) => (
                        <li key={t.id}>
                          <button onClick={() => onOpenTask(t.id)} className="flex w-full items-center justify-between gap-2 rounded-lg bg-surface px-2.5 py-1.5 text-left text-sm hover:shadow-sm">
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-medium text-ink">{t.title}</span>
                              <span className="block truncate text-xs text-muted">{t.assignee?.name} - {fmtDay(t.dueAt)}</span>
                            </span>
                            <PriorityBadge priority={t.priority} />
                          </button>
                        </li>
                      ))}
                      {g.count > 4 && <li className="px-1 text-xs text-muted">+ {g.count - 4} more in the Tasks tab</li>}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <AiAssistant team={team} onOpenTask={onOpenTask} />
    </div>
  );
}
