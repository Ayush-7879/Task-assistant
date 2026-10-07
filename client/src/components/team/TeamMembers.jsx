import { useState } from "react";
import api, { errorMessage } from "../../api/axios.js";
import Avatar from "../Avatar.jsx";
import { RoleBadge, ROLE } from "../StatePill.jsx";
import { Confirm } from "./dialogs.jsx";
import { can, card, isTop, selectCls } from "./ui.jsx";

// Members tab: each person with their role, and how many tasks they have. A Leader changes roles and removes people.
export default function TeamMembers({ team, stats, onTeam, onLeave, onAdd, onViewTasks }) {
  const role = team.myRole;
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);
  const work = new Map((stats?.workload || []).map((w) => [w.userId, w]));
  const [query, setQuery] = useState("");
  const cancelInvite = async (p) => {
    setError("");
    try {
      onTeam((await api.delete(`/teams/${team.id}/invites/${p.id}`)).data);
    } catch (err) {
      setError(errorMessage(err));
    }
  };
  const [open, setOpen] = useState(() => new Set());
  const toggle = (id) => setOpen((prev) => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });
  const order = Object.keys(ROLE);
  const q = query.trim().toLowerCase();
  const people = [...team.members]
    .sort((a, b) => (b.isMe - a.isMe) || (order.indexOf(a.role) - order.indexOf(b.role)) || a.name.localeCompare(b.name))
    .filter((m) => !q || `${m.name} ${m.profileId} ${m.title || ""} ${ROLE[m.role]?.label || ""}`.toLowerCase().includes(q));

  const setRole = async (m, next, title, access) => {
    setError("");
    try {
      const body = { role: next };
      if (access !== undefined) body.access = access;
      if (title !== undefined) body.title = title;
      const { data } = await api.put(`/teams/${team.id}/members/${m.userId}`, body);
      onTeam(data);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const remove = async () => {
    setBusy(true);
    setError("");
    try {
      const { data } = await api.delete(`/teams/${team.id}/members/${removing.userId}`);
      if (data.left) return onLeave();
      onTeam(data);
      setRemoving(null);
    } catch (err) {
      setError(errorMessage(err));
      setRemoving(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={card} aria-label="Members">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">Members <span className="font-normal text-muted">({team.members.length})</span></h2>
        {can.addMembers(role) && (
          <button onClick={onAdd} className="min-h-10 rounded-lg border border-line bg-surface px-3 text-sm font-medium text-ink hover:bg-canvas">+ Add Member</button>
        )}
      </div>

      {team.members.length > 5 && (
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name, role or ID"
          aria-label="Search members"
          className="mt-3 min-h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
        />
      )}

      {error && <p role="alert" className="mt-3 rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}

      <ul className="mt-3 divide-y divide-line">
        {people.length === 0 && <li className="py-6 text-center text-sm text-muted">No member matches "{query}".</li>}
        {people.map((m) => {
          const w = work.get(m.userId);
          const expanded = open.has(m.userId);
          return (
            <li key={m.userId} className="py-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <Avatar user={{ name: m.name }} className="h-10 w-10 text-sm" />
                <div className="min-w-0 flex-1 basis-40">
                  <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-ink">
                    <span className="truncate">{m.name}</span>
                    {m.isMe && <span className="text-xs font-normal text-muted">(you)</span>}
                    {w?.highLoad && <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand-dark" title="Many active tasks at the moment">Many active tasks</span>}
                  </p>
                  <p className="font-mono text-xs text-muted">{m.profileId}</p>
                </div>

                {isTop(team) && (role === "manager" || m.role !== "manager") ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <select value={m.role} onChange={(e) => setRole(m, e.target.value)} aria-label={`Role of ${m.name}`} className={selectCls}>
                      {Object.entries(ROLE).filter(([id]) => id !== "manager" || role === "manager").map(([id, r]) => (
                        <option key={id} value={id}>{r.label}</option>
                      ))}
                    </select>
                    {m.role !== "manager" && can.setAccess(role) && (
                      <select value={m.access || "edit"} onChange={(e) => setRole(m, m.role, undefined, e.target.value)} aria-label={`Access of ${m.name}`} className={selectCls} title="View = read only, Edit = can change tasks">
                        <option value="edit">View + Edit</option>
                        <option value="view">View only</option>
                      </select>
                    )}
                    {m.role === "member" && (
                      <input
                        key={`${m.userId}-${m.title || ""}`}
                        defaultValue={m.title || ""}
                        maxLength={40}
                        placeholder="Specify role, e.g. Designer"
                        aria-label={`Post of ${m.name}`}
                        onBlur={(e) => e.target.value.trim() !== (m.title || "") && setRole(m, "member", e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                        className="min-h-10 w-40 rounded-lg border border-line bg-surface px-3 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                      />
                    )}
                  </div>
                ) : (
                  <span className="flex items-center gap-1.5"><RoleBadge role={m.role} title={m.title} />{m.role !== "manager" && <span className="text-[11px] text-muted">{m.access === "view" ? "View only" : "View + Edit"}</span>}</span>
                )}

                {(isTop(team) || m.isMe) && (
                  <button onClick={() => setRemoving(m)} className="min-h-10 rounded-md px-2 text-xs font-medium text-muted hover:bg-high-soft hover:text-high">
                    {m.isMe ? "Leave" : "Remove"}
                  </button>
                )}
              </div>

              {w && (
                <div className="mt-2 sm:ml-[52px]" aria-label={`Progress of ${m.name}`}>
                  <button
                    onClick={() => toggle(m.userId)}
                    aria-expanded={expanded}
                    className="flex w-full items-center gap-3 rounded-lg px-1 py-1 text-left text-xs text-muted hover:bg-canvas"
                  >
                    <div className="h-1.5 w-24 shrink-0 overflow-hidden rounded-full bg-canvas ring-1 ring-line" role="img" aria-label={`${w.progress}% of tasks completed`}>
                      <div className="h-full rounded-full bg-low" style={{ width: `${w.progress}%` }} />
                    </div>
                    <span className="min-w-0 flex-1 truncate">
                      <b className="font-semibold text-ink">{w.progress}%</b> done - {w.completed}/{w.total} tasks
                      {w.overdue > 0 && <b className="font-semibold text-high"> - {w.overdue} overdue</b>}
                    </span>
                    <span className="shrink-0 font-medium text-brand">{expanded ? "Hide" : "Details"}</span>
                  </button>
                </div>
              )}

              {w && expanded && (
                <div className="mt-2 rounded-xl bg-canvas/60 p-2.5 sm:ml-[52px]">
                  <div className="grid grid-cols-3 gap-2 text-center sm:grid-cols-5">
                    {[
                      ["Assigned", w.total, "text-ink"],
                      ["Completed", w.completed, "text-low"],
                      ["In progress", w.inProgress, "text-medium"],
                      ["Pending", w.pending, "text-muted"],
                      ["Overdue", w.overdue, w.overdue ? "text-high" : "text-ink"],
                    ].map(([label, value, tone]) => (
                      <div key={label} className="rounded-lg bg-surface px-2 py-1.5 shadow-sm">
                        <p className={`text-base font-semibold ${tone}`}>{value}</p>
                        <p className="text-[11px] text-muted">{label}</p>
                      </div>
                    ))}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                    <span>
                      Last 30 days: <b className="font-semibold text-ink">{w.activity30d ?? 0}</b> {w.activity30d === 1 ? "action" : "actions"} in the team
                      {" - "}helped with <b className="font-semibold text-ink">{w.helped ?? 0}</b> {w.helped === 1 ? "request" : "requests"}
                    </span>
                    {onViewTasks && w.total > 0 && (
                      <button onClick={() => onViewTasks(m.userId)} className="font-medium text-brand underline">View tasks</button>
                    )}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {team.pendingInvites?.length > 0 && (
        <div className="mt-3 border-t border-line pt-3">
          <h3 className="text-sm font-semibold text-ink">Waiting for an answer</h3>
          <ul className="mt-1 divide-y divide-line">
            {team.pendingInvites.map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-2">
                <Avatar user={{ name: p.name }} className="h-9 w-9 text-xs" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink">{p.name}</p>
                  <p className="font-mono text-xs text-muted">{p.profileId}</p>
                </div>
                <span className="rounded-full bg-medium-soft px-2 py-0.5 text-xs font-medium text-medium">Invited</span>
                {can.addMembers(role) && (
                  <button onClick={() => cancelInvite(p)} className="min-h-10 rounded-md px-2 text-xs font-medium text-muted hover:bg-high-soft hover:text-high">Cancel</button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {!can.addMembers(role) && <p className="mt-3 border-t border-line pt-3 text-xs text-muted">Only a Leader or Manager can add people. A Manager has full authority and can set each person to View only or View + Edit.</p>}

      {removing && (
        <Confirm
          title={removing.isMe ? "Leave project?" : "Remove member?"}
          text={removing.isMe ? `You will no longer see ${team.name} or its tasks.` : `${removing.name} will no longer see ${team.name}. Their tasks stay in the project.`}
          action={removing.isMe ? "Leave" : "Remove"}
          busy={busy}
          onYes={remove}
          onClose={() => setRemoving(null)}
        />
      )}
    </section>
  );
}
