import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api, { errorMessage } from "../api/axios.js";
import { useAuth } from "../context/AuthContext.jsx";
import Modal from "../components/Modal.jsx";
import CopyButton from "../components/CopyButton.jsx";
import ProfileIdsInput, { IdsError, idsErrorFrom, splitIds } from "../components/ProfileIdsInput.jsx";
import { RoleBadge } from "../components/StatePill.jsx";
import { STATUS, fmtWhen } from "../components/team/ui.jsx";
import ProjectExport from "../components/ProjectExport.jsx";

const field =
  "mt-1 min-h-11 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20";

function CreateTeam({ onClose }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [ids, setIds] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { data } = await api.post("/teams", { name, memberIds: splitIds(ids) });
      navigate(`/teams/${data.id}`);
    } catch (err) {
      setError(idsErrorFrom(err, "Could not create the project"));
      setBusy(false);
    }
  };

  return (
    <Modal title="Create project" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-medium">
          Project name
          <input className={field} value={name} maxLength={80} required autoFocus onChange={(e) => setName(e.target.value)} placeholder="e.g. Website Redesign" />
        </label>

        <ProfileIdsInput
          value={ids}
          onChange={setIds}
          label="Add people by Profile ID"
          hint="Ask each person for the ID on their Profile page. They join after they approve your invitation."
        />

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-canvas px-3 py-2 text-xs text-muted">
          <span>
            Your ID: <span className="font-mono font-semibold text-ink">{user.profileId || "..."}</span> - you join as <b className="text-ink">Leader</b>.
          </span>
          {user.profileId && <CopyButton text={user.profileId} />}
        </div>

        <IdsError error={error} />

        <div className="flex gap-2 pt-1 sm:justify-end">
          <button type="button" onClick={onClose} className="min-h-11 flex-1 rounded-lg border border-line px-4 py-2 text-sm hover:bg-canvas sm:flex-none">Cancel</button>
          <button type="submit" disabled={busy || !name.trim()} className="min-h-11 flex-1 rounded-lg bg-brand px-5 py-2 text-sm font-medium text-on-brand hover:bg-brand-dark disabled:opacity-60 sm:flex-none">
            {busy ? "Creating..." : "Create project"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// One invitation: who invited me, to which team, and the team's tasks, so I can approve or reject.
function InviteCard({ invite, busy, onAnswer }) {
  const by = invite.invitedBy;
  return (
    <li className="rounded-xl border border-gold/50 bg-surface p-4 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-brand-dark">Invitation to join a project</p>
      <h2 className="mt-1 break-words text-lg font-semibold text-ink">{invite.teamName}</h2>
      <dl className="mt-2 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-muted">Invited by</dt>
        <dd className="font-medium text-ink">{by.name}</dd>
        {by.email && (<><dt className="text-muted">Email</dt><dd className="break-all text-ink">{by.email}</dd></>)}
        <dt className="text-muted">Project</dt>
        <dd className="text-ink">{invite.memberCount} {invite.memberCount === 1 ? "member" : "members"} - {invite.taskCount} {invite.taskCount === 1 ? "task" : "tasks"}</dd>
        <dt className="text-muted">Sent</dt>
        <dd className="text-ink">{fmtWhen(invite.invitedAt)}</dd>
      </dl>

      <div className="mt-3">
        <p className="text-xs font-semibold text-ink">Tasks in this project</p>
        {invite.tasks.length === 0 ? (
          <p className="mt-1 text-xs text-muted">No tasks yet.</p>
        ) : (
          <ul className="mt-1 divide-y divide-line rounded-lg border border-line">
            {invite.tasks.map((t) => (
              <li key={t.id} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                <span className="min-w-0 flex-1 truncate text-ink">{t.title}</span>
                {t.dueAt && <span className="shrink-0 text-xs text-muted">{fmtWhen(t.dueAt)}</span>}
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${STATUS[t.status]?.badge || ""}`}>{STATUS[t.status]?.label || t.status}</span>
              </li>
            ))}
          </ul>
        )}
        {invite.taskCount > invite.tasks.length && <p className="mt-1 text-xs text-muted">and {invite.taskCount - invite.tasks.length} more</p>}
      </div>

      <div className="mt-4 flex gap-2 sm:justify-end">
        <button onClick={() => onAnswer(invite, false)} disabled={busy} className="min-h-11 flex-1 rounded-lg border border-high/40 px-4 text-sm font-medium text-high hover:bg-high-soft disabled:opacity-60 sm:flex-none">Reject</button>
        <button onClick={() => onAnswer(invite, true)} disabled={busy} className="min-h-11 flex-1 rounded-lg bg-brand px-5 text-sm font-medium text-on-brand hover:bg-brand-dark disabled:opacity-60 sm:flex-none">Approve</button>
      </div>
    </li>
  );
}


export default function Teams() {
  const [teams, setTeams] = useState(null);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [invites, setInvites] = useState([]);
  const [answering, setAnswering] = useState(null); // id of the invitation being answered
  const navigate = useNavigate();

  const loadTeams = () => api.get("/teams").then((r) => setTeams(r.data)).catch((err) => { setError(errorMessage(err)); setTeams([]); });
  useEffect(() => {
    loadTeams();
    api.get("/invites").then((r) => setInvites(r.data)).catch(() => {});
  }, []);

  const answer = async (invite, accept) => {
    setAnswering(invite.id);
    setError("");
    try {
      await api.post(`/invites/${invite.id}/${accept ? "accept" : "reject"}`);
      setInvites((list) => list.filter((i) => i.id !== invite.id));
      if (accept) navigate(`/teams/${invite.teamId}`);
      else setAnswering(null);
    } catch (err) {
      setError(errorMessage(err));
      setAnswering(null);
      api.get("/invites").then((r) => setInvites(r.data)).catch(() => {});
    }
  };

  return (
    <div>
      <main className="mx-auto max-w-5xl px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-xl font-semibold text-ink sm:text-2xl">Projects</h1>
          <div className="flex items-center gap-2">
            {teams && teams.length > 0 && <ProjectExport projects={teams} />}
            <button onClick={() => setCreating(true)} className="min-h-11 rounded-lg bg-brand px-4 py-2 text-sm font-medium text-on-brand hover:bg-brand-dark">
              Create project
            </button>
          </div>
        </div>
        <p className="mt-1 text-sm text-muted">Work together: see what everyone in the project is doing and where each task stands.</p>

        {invites.length > 0 && (
          <ul className="mt-4 space-y-3" aria-label="Project invitations">
            {invites.map((i) => <InviteCard key={i.id} invite={i} busy={answering === i.id} onAnswer={answer} />)}
          </ul>
        )}

        {error && <p role="alert" className="mt-4 rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}
        {teams === null && <p className="py-10 text-center text-muted">Loading projects...</p>}

        {teams && teams.length === 0 && invites.length === 0 && !error && (
          <div className="mt-6 rounded-xl border border-dashed border-line px-4 py-12 text-center">
            <p className="font-medium text-ink">You are not in any project yet</p>
            <p className="mt-1 text-sm text-muted">Create one and add people with their Profile IDs.</p>
            <button onClick={() => setCreating(true)} className="mt-4 min-h-11 rounded-lg border border-line px-5 py-2 text-sm font-medium text-ink hover:bg-canvas">
              Create your first project
            </button>
          </div>
        )}

        {teams && teams.length > 0 && (
          <ul className="mt-4 grid gap-2 md:grid-cols-2">
            {teams.map((t) => (
              <li key={t.id}>
                <Link
                  to={`/teams/${t.id}`}
                  className="flex items-center gap-3 rounded-xl border border-line bg-surface p-4 shadow-sm transition hover:shadow-md"
                >
                  <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-soft font-display text-lg font-semibold text-brand-dark">
                    {t.name.trim()[0]?.toUpperCase() || "T"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-ink">{t.name}</span>
                    <span className="mt-0.5 block text-xs text-muted">{t.memberCount} {t.memberCount === 1 ? "member" : "members"}</span>
                  </span>
                  <RoleBadge role={t.myRole} title={t.myTitle} />
                  <svg className="shrink-0 text-muted" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m9 6 6 6-6 6" />
                  </svg>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>

      {creating && <CreateTeam onClose={() => setCreating(false)} />}
    </div>
  );
}
