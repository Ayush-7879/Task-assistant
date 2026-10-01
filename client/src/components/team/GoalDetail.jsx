import { useCallback, useEffect, useState } from "react";
import api, { errorMessage } from "../../api/axios.js";
import Modal from "../Modal.jsx";
import { RoleBadge } from "../StatePill.jsx";
import { fromInputValue, toInputValue } from "../../utils/dates.js";
import { Confirm } from "./dialogs.jsx";
import { GoalForm } from "./GoalForm.jsx";
import { SupportDetail, SupportForm, SupportRow } from "./SupportPanel.jsx";
import {
  DeadlineBadge, MILESTONE, ProgressBar, StatusBadge, btnGhost, btnPrimary, can, fmtDay, fmtWhen, inputCls, selectCls,
} from "./ui.jsx";

const H = ({ children, right }) => (
  <div className="flex items-center justify-between gap-2">
    <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{children}</h3>
    {right}
  </div>
);

const Person = ({ p }) => (
  <span className="inline-flex flex-wrap items-center gap-1.5">
    <b className="font-medium text-ink">{p?.name}</b>
    <RoleBadge role={p?.role} title={p?.title} />
  </span>
);

function MilestoneForm({ team, goalId, milestone, onSaved, onClose }) {
  const [form, setForm] = useState({
    title: milestone?.title || "",
    description: milestone?.description || "",
    dueAt: toInputValue(milestone?.dueAt),
    ownerId: milestone?.owner?.id || "",
    status: milestone?.status || "pending",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (e) => setForm({ ...form, [e.target.name]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const body = { title: form.title, description: form.description || null, dueAt: fromInputValue(form.dueAt), ownerId: form.ownerId || null, status: form.status };
      if (milestone) await api.put(`/teams/${team.id}/goals/${goalId}/milestones/${milestone.id}`, body);
      else await api.post(`/teams/${team.id}/goals/${goalId}/milestones`, body);
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };
  return (
    <Modal title={milestone ? "Edit milestone" : "Add milestone"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-medium">Title<input className={inputCls} name="title" value={form.title} onChange={set} required maxLength={120} autoFocus /></label>
        <label className="block text-sm font-medium">Description<textarea className={inputCls} name="description" rows={2} value={form.description} onChange={set} maxLength={500} /></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium">Deadline<input className={inputCls} type="datetime-local" name="dueAt" value={form.dueAt} onChange={set} /></label>
          <label className="block text-sm font-medium">Responsible
            <select className={inputCls} name="ownerId" value={form.ownerId} onChange={set}>
              <option value="">Nobody yet</option>
              {team.members.map((m) => <option key={m.userId} value={m.userId}>{m.name}{m.isMe ? " (you)" : ""}</option>)}
            </select>
          </label>
          <label className="block text-sm font-medium">Status
            <select className={inputCls} name="status" value={form.status} onChange={set}>
              {Object.entries(MILESTONE).map(([id, s]) => <option key={id} value={id}>{s.label}</option>)}
            </select>
          </label>
        </div>
        {error && <p role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}
        <div className="flex gap-2 sm:justify-end">
          <button type="button" onClick={onClose} className={`${btnGhost} flex-1 sm:flex-none`}>Cancel</button>
          <button type="submit" disabled={busy || !form.title.trim()} className={`${btnPrimary} flex-1 sm:flex-none`}>{busy ? "Saving..." : "Save"}</button>
        </div>
      </form>
    </Modal>
  );
}

// Everything about one goal: progress, people, milestones, tasks, blockers, updates and history.
export default function GoalDetail({ team, id, onClose, onChanged, onOpenTask }) {
  const me = team.members.find((m) => m.isMe);
  const leader = can.manageGoals(me.role);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  const [modal, setModal] = useState(null); // "edit" | "delete" | "blocker" | { milestone } | { openBlocker }

  const load = useCallback(async () => {
    try {
      setData((await api.get(`/teams/${team.id}/goals/${id}`)).data);
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [team.id, id]);
  useEffect(() => { load(); }, [load]);

  const changed = () => { load(); onChanged(); };
  const run = async (name, fn) => {
    setBusy(name);
    setError("");
    try {
      const res = await fn();
      if (res?.data?.goal) setData(res.data);
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy("");
    }
  };
  const base = `/teams/${team.id}/goals/${id}`;

  if (!data) {
    return (
      <Modal title="Goal" onClose={onClose} wide>
        {error ? <p role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p> : <p className="py-10 text-center text-muted">Loading goal...</p>}
      </Modal>
    );
  }

  const g = data.goal;
  const now = Date.now();
  const soon = (d) => d && new Date(d) - now > 0 && new Date(d) - now <= 3 * 86400000;
  const tiles = [
    ["Overall progress", `${g.overall}%`, "text-ink"],
    ["Tasks completed", `${g.tasks.completed} / ${g.tasks.total}`, "text-low"],
    ["Milestones completed", `${g.milestones.completed} / ${g.milestones.total}`, "text-office"],
    ["Tasks remaining", g.tasks.remaining, g.tasks.remaining ? "text-medium" : "text-low"],
    ["Deadline", g.dueAt ? fmtDay(g.dueAt) : "None", "text-ink"],
    ["Days remaining", g.daysRemaining === null ? "-" : g.deadlineState === "done" ? "Done" : g.daysRemaining < 0 ? `${-g.daysRemaining} late` : g.daysRemaining, g.deadlineState === "overdue" ? "text-high" : g.deadlineState === "soon" ? "text-brand-dark" : "text-ink"],
  ];

  return (
    <Modal title="Goal" onClose={onClose} wide>
      <div className="space-y-6">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="break-words text-lg font-semibold text-ink">{g.title}</h2>
            <DeadlineBadge state={g.deadlineState} days={g.daysRemaining} />
          </div>
          {g.description && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted">{g.description}</p>}
        </div>

        {error && <p role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}

        {/* Progress */}
        <section className="space-y-3" aria-label="Progress">
          <ProgressBar value={g.overall} label={`${g.overall}% complete`} />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {tiles.map(([label, value, tone]) => (
              <div key={label} className="rounded-xl bg-canvas px-3 py-2 text-center">
                <p className={`text-lg font-semibold ${tone}`}>{value}</p>
                <p className="text-[11px] text-muted">{label}</p>
              </div>
            ))}
          </div>
          <p className="text-xs text-muted">Overall progress counts finished tasks and finished milestones together.</p>
        </section>

        {/* People */}
        <section className="space-y-2" aria-label="Goal members">
          <H>Owner and contributors</H>
          <div className="rounded-xl bg-canvas p-3 text-sm">
            <p className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand-dark">Owner</span>{g.owner ? <Person p={g.owner} /> : <span className="text-muted">No owner yet</span>}</p>
            {g.contributors.length > 0 && (
              <ul className="mt-2 space-y-1.5">
                {g.contributors.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-surface px-2 py-0.5 text-xs font-medium text-muted ring-1 ring-line">Contributor</span><Person p={c} /></li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Milestones */}
        <section className="space-y-2" aria-label="Milestones">
          <H right={leader && <button onClick={() => setModal({ milestone: null })} className={`${btnGhost} text-xs`}>+ Add milestone</button>}>Milestones ({g.milestones.completed}/{g.milestones.total})</H>
          {data.milestones.length === 0 ? (
            <p className="text-sm text-muted">{leader ? "Break the goal into smaller steps with their own deadlines." : "No milestones yet."}</p>
          ) : (
            <ul className="space-y-2">
              {data.milestones.map((m) => {
                const mine = m.owner?.id === me.userId;
                const s = MILESTONE[m.status];
                return (
                  <li key={m.id} className={`rounded-xl border p-3 ${m.late ? "border-high/50" : soon(m.dueAt) && m.status !== "completed" ? "border-gold/60" : "border-line"}`}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className={`min-w-0 flex-1 basis-40 break-words text-sm font-medium ${m.status === "completed" ? "text-muted line-through" : "text-ink"}`}>{m.title}</p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {m.late && <span className="rounded-full bg-high-soft px-2.5 py-0.5 text-xs font-semibold text-high">Overdue</span>}
                        {!m.late && m.status !== "completed" && soon(m.dueAt) && <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand-dark ring-1 ring-gold/50">Due soon</span>}
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.badge}`}>{s.label}</span>
                      </div>
                    </div>
                    {m.description && <p className="mt-1 break-words text-xs text-muted">{m.description}</p>}
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span>Deadline: <b className={m.late ? "text-high" : "text-ink"}>{m.dueAt ? fmtDay(m.dueAt) : "none"}</b></span>
                        <span>Responsible: {m.owner ? <b className="text-ink">{m.owner.name}</b> : "nobody yet"}</span>
                      </span>
                      <span className="flex flex-wrap items-center gap-2">
                        {(leader || mine) && (
                          <select value={m.status} onChange={(e) => run(`m-${m.id}`, () => api.put(`${base}/milestones/${m.id}`, { status: e.target.value }))} disabled={Boolean(busy)} aria-label={`Status of ${m.title}`} className={`${selectCls} min-h-8 py-0 text-xs`}>
                            {Object.entries(MILESTONE).map(([sid, st]) => <option key={sid} value={sid}>{st.label}</option>)}
                          </select>
                        )}
                        {leader && <button onClick={() => setModal({ milestone: m })} className="font-medium text-brand underline">Edit</button>}
                        {leader && <button onClick={() => run(`del-${m.id}`, () => api.delete(`${base}/milestones/${m.id}`))} disabled={Boolean(busy)} className="font-medium text-muted hover:text-high">Delete</button>}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Tasks */}
        <section className="space-y-2" aria-label="Linked tasks">
          <H>Tasks ({g.tasks.completed}/{g.tasks.total})</H>
          {data.tasks.length === 0 ? (
            <p className="text-sm text-muted">No tasks are linked yet. Set "Team goal" when you create or edit a task.</p>
          ) : (
            <ul className="space-y-1.5">
              {data.tasks.map((t) => (
                <li key={t.id}>
                  <button onClick={() => onOpenTask(t.id)} className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg bg-canvas px-3 py-2 text-left text-sm hover:shadow-sm">
                    <span className="min-w-0 flex-1 truncate font-medium text-ink">{t.title}</span>
                    <span className="flex items-center gap-2 text-xs text-muted">{t.assignee}{t.dueAt ? ` - ${fmtDay(t.dueAt)}` : ""}<StatusBadge status={t.status} /></span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Blockers */}
        <section className="space-y-2" aria-label="Blockers">
          <H right={<button onClick={() => setModal("blocker")} className={`${btnGhost} text-xs`}>+ Report blocker</button>}>Blockers ({g.openBlockers} open)</H>
          {data.blockers.length === 0 ? (
            <p className="text-sm text-muted">Nothing is blocking this goal. Report a problem here if something stops the work.</p>
          ) : (
            <ul className="space-y-2">
              {data.blockers.map((b) => <SupportRow key={b.id} r={b} onOpen={(sid) => setModal({ openBlocker: sid })} />)}
            </ul>
          )}
        </section>

        {/* Updates */}
        <section className="space-y-2" aria-label="Updates">
          <H>Progress updates ({data.updates.length})</H>
          <div>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} placeholder='Share progress, e.g. "Backend completed, now working on testing."' className={`${inputCls} mt-0`} />
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <span className="text-xs text-muted">{note.length}/500</span>
              <button onClick={() => run("update", async () => { const res = await api.post(`${base}/updates`, { text: note }); setNote(""); return res; })} disabled={Boolean(busy) || !note.trim()} className={btnPrimary}>
                {busy === "update" ? "Posting..." : "Post update"}
              </button>
            </div>
          </div>
          {data.updates.length > 0 && (
            <ul className="space-y-2">
              {data.updates.map((u) => (
                <li key={u.id} className="rounded-xl bg-canvas px-3 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5"><Person p={u.author} /><span>{fmtWhen(u.createdAt)}</span></span>
                    {(u.author?.id === me.userId || leader) && <button onClick={() => run(`u-${u.id}`, () => api.delete(`${base}/updates/${u.id}`))} disabled={Boolean(busy)} className="hover:text-high">Remove</button>}
                  </div>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink">{u.text}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* History */}
        {data.activity.length > 0 && (
          <details className="rounded-xl border border-line px-3 py-2">
            <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wide text-muted">Goal activity ({data.activity.length})</summary>
            <ul className="mt-2 space-y-1.5 text-sm">
              {data.activity.map((a) => (
                <li key={a.id} className="text-ink"><b className="font-medium">{a.actor}</b> {a.text} <span className="text-xs text-muted">- {fmtWhen(a.createdAt)}</span></li>
              ))}
            </ul>
          </details>
        )}

        {leader && (
          <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
            <button onClick={() => setModal("edit")} className={btnGhost}>Edit goal</button>
            <button onClick={() => setModal("delete")} className="min-h-10 rounded-lg border border-high/40 px-4 py-2 text-sm font-medium text-high hover:bg-high-soft">Delete goal</button>
          </div>
        )}
      </div>

      {modal === "edit" && <GoalForm team={team} goal={g} onClose={() => setModal(null)} onSaved={() => { setModal(null); changed(); }} />}
      {modal === "delete" && (
        <Confirm title="Delete goal?" text={`"${g.title}" will be deleted with its milestones, updates and blockers. Its tasks stay, just unlinked.`} action="Delete goal" busy={busy === "deleteGoal"} onClose={() => setModal(null)}
          onYes={async () => { setBusy("deleteGoal"); try { await api.delete(base); onChanged(); onClose(); } catch (err) { setError(errorMessage(err)); setModal(null); setBusy(""); } }} />
      )}
      {modal && modal.milestone !== undefined && <MilestoneForm team={team} goalId={id} milestone={modal.milestone} onClose={() => setModal(null)} onSaved={() => { setModal(null); changed(); }} />}
      {modal === "blocker" && <SupportForm team={team} kind="blocker" goal={{ id, title: g.title }} onClose={() => setModal(null)} onSaved={(d, opts) => { changed(); if (!opts?.keepOpen) setModal(null); }} />}
      {modal?.openBlocker && <SupportDetail team={team} id={modal.openBlocker} onClose={() => setModal(null)} onChanged={changed} />}
    </Modal>
  );
}
