import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api, { errorMessage } from "../api/axios.js";
import { useAuth } from "../context/AuthContext.jsx";
import Modal from "../components/Modal.jsx";
import CopyButton from "../components/CopyButton.jsx";
import ProfileIdsInput, { IdsError, idsErrorFrom, splitIds } from "../components/ProfileIdsInput.jsx";
import { RoleBadge } from "../components/StatePill.jsx";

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
      setError(idsErrorFrom(err, "Could not create the team"));
      setBusy(false);
    }
  };

  return (
    <Modal title="Create team" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-medium">
          Team name
          <input className={field} value={name} maxLength={80} required autoFocus onChange={(e) => setName(e.target.value)} placeholder="e.g. Design team" />
        </label>

        <ProfileIdsInput
          value={ids}
          onChange={setIds}
          label="Add people by Profile ID"
          hint="Ask each person for the ID on their Profile page. You can add more people later."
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
          <button type="submit" disabled={busy || !name.trim()} className="min-h-11 flex-1 rounded-lg bg-ink px-5 py-2 text-sm font-medium text-on-ink hover:bg-brand disabled:opacity-60 sm:flex-none">
            {busy ? "Creating..." : "Create team"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export default function Teams() {
  const [teams, setTeams] = useState(null);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    api.get("/teams").then((r) => setTeams(r.data)).catch((err) => { setError(errorMessage(err)); setTeams([]); });
  }, []);

  return (
    <div>
      <main className="mx-auto max-w-3xl px-4 py-4 sm:py-6">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-xl font-semibold text-ink sm:text-2xl">Teams</h1>
          <button onClick={() => setCreating(true)} className="min-h-11 rounded-lg bg-ink px-4 py-2 text-sm font-medium text-on-ink hover:bg-brand">
            Create team
          </button>
        </div>
        <p className="mt-1 text-sm text-muted">Work together: see what everyone in the team is doing and where each task stands.</p>

        {error && <p role="alert" className="mt-4 rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}
        {teams === null && <p className="py-10 text-center text-muted">Loading teams...</p>}

        {teams && teams.length === 0 && !error && (
          <div className="mt-6 rounded-xl border border-dashed border-line px-4 py-12 text-center">
            <p className="font-medium text-ink">You are not in any team yet</p>
            <p className="mt-1 text-sm text-muted">Create one and add people with their Profile IDs.</p>
            <button onClick={() => setCreating(true)} className="mt-4 min-h-11 rounded-lg border border-line px-5 py-2 text-sm font-medium text-ink hover:bg-canvas">
              Create your first team
            </button>
          </div>
        )}

        {teams && teams.length > 0 && (
          <ul className="mt-4 space-y-2">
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
