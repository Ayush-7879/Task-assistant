import { useCallback, useEffect, useState } from "react";
import api, { errorMessage } from "../../api/axios.js";
import GoalDetail from "./GoalDetail.jsx";
import { GoalForm } from "./GoalForm.jsx";
import { DeadlineBadge, ProgressBar, btnPrimary, can, card, fmtDay } from "./ui.jsx";

// Goals tab: a card per goal with its progress, deadline and owner. Open one for everything about it.
export default function TeamGoals({ team, version, onOpenTask, onChanged }) {
  const leader = can.manageGoals(team.myRole);
  const [goals, setGoals] = useState(null);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState(null);

  const load = useCallback(async () => {
    try {
      setGoals((await api.get(`/teams/${team.id}/goals`)).data);
      setError("");
    } catch (err) {
      setError(errorMessage(err));
      setGoals((g) => g ?? []);
    }
  }, [team.id]);
  useEffect(() => { load(); }, [load, version]);
  const changed = () => { load(); onChanged(); };

  return (
    <section className={card} aria-label="Project goals">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">Project goals</h2>
        {leader && <button onClick={() => setCreating(true)} className={btnPrimary}>+ New goal</button>}
      </div>
      {error && <p role="alert" className="mt-3 rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}
      {goals === null && <p className="py-8 text-center text-sm text-muted">Loading goals...</p>}
      {goals && goals.length === 0 && !error && (
        <p className="mt-3 rounded-xl border border-dashed border-line py-8 text-center text-sm text-muted">
          {leader ? "No goals yet. Create one, for example \"Complete Module 1\", then add milestones and link tasks to it." : "The Leader has not set any project goals yet."}
        </p>
      )}
      {goals && goals.length > 0 && (
        <ul className="mt-3 space-y-3">
          {goals.map((g) => (
            <li key={g.id}>
              <button
                onClick={() => setOpen(g.id)}
                className={`w-full rounded-xl border bg-surface p-3 text-left shadow-sm transition hover:shadow-md sm:p-4 ${g.deadlineState === "overdue" ? "border-high/50" : g.deadlineState === "soon" ? "border-gold/60" : "border-line"}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <h3 className="break-words text-sm font-semibold text-ink">{g.title}</h3>
                    {g.description && <p className="mt-0.5 line-clamp-2 break-words text-xs text-muted">{g.description}</p>}
                  </div>
                  <span className="text-xl font-semibold text-ink">{g.overall}%</span>
                </div>
                <div className="mt-2"><ProgressBar value={g.overall} label={`${g.overall}% complete`} /></div>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted">
                  <span>Tasks <b className="text-ink">{g.tasks.completed}/{g.tasks.total}</b></span>
                  <span>Milestones <b className="text-ink">{g.milestones.completed}/{g.milestones.total}</b></span>
                  <span><b className="text-ink">{g.tasks.remaining}</b> {g.tasks.remaining === 1 ? "task" : "tasks"} left</span>
                  {g.dueAt && <span>Deadline <b className="text-ink">{fmtDay(g.dueAt)}</b></span>}
                  <DeadlineBadge state={g.deadlineState} days={g.daysRemaining} />
                  {g.openBlockers > 0 && <span className="rounded-full bg-high-soft px-2.5 py-0.5 font-semibold text-high">{g.openBlockers} open {g.openBlockers === 1 ? "blocker" : "blockers"}</span>}
                </div>
                {(g.owner || g.contributors.length > 0) && (
                  <p className="mt-2 text-xs text-muted">
                    {g.owner && <>Owner <b className="text-ink">{g.owner.name}</b></>}
                    {g.contributors.length > 0 && <>{g.owner ? " - " : ""}with {g.contributors.map((c) => c.name).join(", ")}</>}
                  </p>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
      {creating && <GoalForm team={team} onClose={() => setCreating(false)} onSaved={(g) => { setCreating(false); changed(); setOpen(g.id); }} />}
      {open && <GoalDetail team={team} id={open} onClose={() => setOpen(null)} onChanged={changed} onOpenTask={onOpenTask} />}
    </section>
  );
}
