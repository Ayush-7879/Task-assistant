import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import api, { errorMessage } from "../api/axios.js";
import Modal from "../components/Modal.jsx";
import TaskForm from "../components/TaskForm.jsx";
import Avatar from "../components/Avatar.jsx";
import { PlaceMark } from "../components/PlaceMark.jsx";
import ProfileIdsInput, { IdsError, idsErrorFrom, splitIds } from "../components/ProfileIdsInput.jsx";
import { RoleBadge, ROLE, StatePill, STATE } from "../components/StatePill.jsx";
import { formatDue } from "../utils/dates.js";

const card = "rounded-xl border border-line bg-surface p-4 shadow-sm sm:p-5";
const selectCls =
  "min-h-10 rounded-lg border border-line bg-surface px-3 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20";
const dot = { high: "bg-high", medium: "bg-medium", low: "bg-low" };

// What each role may do. The server checks every one of these again; this only decides which buttons show.
const canEdit = (role) => role === "leader";
const canAdd = (role) => role === "leader" || role === "manager";

function Confirm({ title, text, action, busy, onYes, onClose }) {
  return (
    <Modal title={title} onClose={onClose}>
      <p className="text-sm text-muted">{text}</p>
      <div className="mt-5 flex gap-2 sm:justify-end">
        <button onClick={onClose} className="min-h-11 flex-1 rounded-lg border border-line px-4 py-2 text-sm hover:bg-canvas sm:flex-none">Cancel</button>
        <button onClick={onYes} disabled={busy} className="min-h-11 flex-1 rounded-lg bg-high px-4 py-2 text-sm font-medium text-on-high hover:opacity-90 disabled:opacity-60 sm:flex-none">
          {busy ? "Please wait..." : action}
        </button>
      </div>
    </Modal>
  );
}

function Rename({ team, onSaved, onClose }) {
  const [name, setName] = useState(team.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { data } = await api.put(`/teams/${team.id}`, { name });
      onSaved(data);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };
  return (
    <Modal title="Edit team" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-medium">
          Team name
          <input className="mt-1 min-h-11 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20" value={name} maxLength={80} required autoFocus onChange={(e) => setName(e.target.value)} />
        </label>
        {error && <p role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}
        <div className="flex gap-2 sm:justify-end">
          <button type="button" onClick={onClose} className="min-h-11 flex-1 rounded-lg border border-line px-4 py-2 text-sm hover:bg-canvas sm:flex-none">Cancel</button>
          <button type="submit" disabled={busy || !name.trim()} className="min-h-11 flex-1 rounded-lg bg-ink px-5 py-2 text-sm font-medium text-on-ink hover:bg-brand disabled:opacity-60 sm:flex-none">{busy ? "Saving..." : "Save"}</button>
        </div>
      </form>
    </Modal>
  );
}

// ---- Members ---------------------------------------------------------------------------------

function Members({ team, onTeam, onLeave }) {
  const role = team.myRole;
  const [ids, setIds] = useState("");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState(null);
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState(null); // member being removed
  const [busy, setBusy] = useState(false);

  const add = async (e) => {
    e.preventDefault();
    setAdding(true);
    setAddError(null);
    try {
      const { data } = await api.post(`/teams/${team.id}/members`, { profileIds: splitIds(ids) });
      onTeam(data);
      setIds("");
    } catch (err) {
      setAddError(idsErrorFrom(err, "Could not add them"));
    } finally {
      setAdding(false);
    }
  };

  const setRole = async (m, next, title) => {
    setError("");
    try {
      const body = { role: next };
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
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">Members <span className="font-normal text-muted">({team.members.length})</span></h2>
      </div>

      {error && <p role="alert" className="mt-3 rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}

      <ul className="mt-3 divide-y divide-line">
        {team.members.map((m) => (
          <li key={m.userId} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
            <Avatar user={{ name: m.name }} className="h-9 w-9 text-xs" />
            <div className="min-w-0 flex-1 basis-40">
              <p className="truncate text-sm font-medium text-ink">
                {m.name} {m.isMe && <span className="text-xs font-normal text-muted">(you)</span>}
              </p>
              <p className="font-mono text-xs text-muted">{m.profileId}</p>
            </div>

            {canEdit(role) ? (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={m.role}
                  onChange={(e) => setRole(m, e.target.value)}
                  aria-label={`Role of ${m.name}`}
                  className={selectCls}
                >
                  {Object.entries(ROLE).map(([id, r]) => (
                    <option key={id} value={id}>{r.label}</option>
                  ))}
                </select>
                {m.role === "member" && (
                  <input
                    key={`${m.userId}-${m.title || ""}`}
                    defaultValue={m.title || ""}
                    maxLength={40}
                    placeholder="Post, e.g. Designer"
                    aria-label={`Post of ${m.name}`}
                    onBlur={(e) => e.target.value.trim() !== (m.title || "") && setRole(m, "member", e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                    className="min-h-10 w-40 rounded-lg border border-line bg-surface px-3 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                  />
                )}
              </div>
            ) : (
              <RoleBadge role={m.role} title={m.title} />
            )}

            {(canEdit(role) || m.isMe) && (
              <button
                onClick={() => setRemoving(m)}
                className="min-h-10 rounded-md px-2 text-xs font-medium text-muted hover:bg-high-soft hover:text-high"
              >
                {m.isMe ? "Leave" : "Remove"}
              </button>
            )}
          </li>
        ))}
      </ul>

      {canAdd(role) ? (
        <form onSubmit={add} className="mt-4 space-y-3 border-t border-line pt-4">
          <ProfileIdsInput value={ids} onChange={setIds} label="Add members by Profile ID" />
          <IdsError error={addError} />
          <div className="flex justify-end">
            <button type="submit" disabled={adding || splitIds(ids).length === 0} className="min-h-11 rounded-lg bg-ink px-5 py-2 text-sm font-medium text-on-ink hover:bg-brand disabled:opacity-60">
              {adding ? "Adding..." : "Add members"}
            </button>
          </div>
        </form>
      ) : (
        <p className="mt-4 border-t border-line pt-3 text-xs text-muted">Only a Leader or Manager can add people.</p>
      )}

      {removing && (
        <Confirm
          title={removing.isMe ? "Leave team?" : "Remove member?"}
          text={removing.isMe ? `You will no longer see ${team.name} or its tasks.` : `${removing.name} will no longer see ${team.name}. Their tasks stay in the list.`}
          action={removing.isMe ? "Leave" : "Remove"}
          busy={busy}
          onYes={remove}
          onClose={() => setRemoving(null)}
        />
      )}
    </section>
  );
}

// ---- Tasks -----------------------------------------------------------------------------------

function TaskRow({ t, onChanged, setError }) {
  const running = t.status === "in_progress" && !t.heldAt;
  const finished = t.status === "completed";
  const now = () => new Date().toISOString();

  const act = async (fn) => {
    setError("");
    try {
      await fn();
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const start = () => act(() => api.put(`/tasks/${t.id}`, { status: "in_progress", startedAt: t.startedAt || now(), heldAt: null }));
  const hold = () => act(() => api.put(`/tasks/${t.id}`, { status: "in_progress", startedAt: t.startedAt || now(), heldAt: now() }));
  const end = () => act(() => api.patch(`/tasks/${t.id}/complete`));

  const btn = "min-h-9 rounded-lg border px-3 text-xs font-semibold disabled:opacity-40";
  const stripe = (STATE[t.state] || STATE.notstarted).stripe;

  return (
    <li className={`rounded-xl border border-l-[3px] border-line bg-surface p-3 shadow-sm ${stripe}`}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <p className={`min-w-0 flex-1 basis-48 break-words text-sm font-medium ${finished ? "text-muted line-through" : "text-ink"}`}>
          <PlaceMark place={t.place} className="mr-1.5" />
          {t.title}
        </p>
        <StatePill state={t.state} />
      </div>

      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          Added by <b className="font-medium text-ink">{t.addedBy.name}</b> {t.mine && "(you)"}
          <RoleBadge role={t.addedBy.role} title={t.addedBy.title} />
        </span>
        <span className="flex items-center gap-1.5">
          <span className={`h-2 w-2 rounded-full ${dot[t.priority] || dot.medium}`} />
          <span className="capitalize">{t.priority}</span>
        </span>
        <span className={t.state === "overdue" ? "font-medium text-high" : ""}>
          {t.dueAt ? `${t.state === "overdue" ? "Overdue: " : "Due "}${formatDue(t.dueAt)}` : "No due date"}
        </span>
        {t.steps.total > 0 && <span>{t.steps.done}/{t.steps.total} steps</span>}
      </div>

      {t.mine ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          <button onClick={start} disabled={finished || running} className={`${btn} ${running ? STATE.start.on : STATE.start.idle}`}>
            {t.heldAt && !finished ? "Resume" : "Start"}
          </button>
          <button onClick={hold} disabled={finished || !running} className={`${btn} ${t.heldAt && !finished ? STATE.hold.on : STATE.hold.idle}`}>
            Hold
          </button>
          <button onClick={end} disabled={finished} className={`${btn} ${finished ? STATE.end.on : STATE.end.idle}`}>
            End
          </button>
        </div>
      ) : null}
    </li>
  );
}

function Tasks({ team }) {
  const [member, setMember] = useState("");
  const [state, setState] = useState("");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [categories, setCategories] = useState([]);
  const [adding, setAdding] = useState(false);

  // Only the newest request may fill the list, so a slow older answer (another filter) never overwrites it.
  const latest = useRef(0);
  const load = useCallback(async () => {
    const mine = ++latest.current;
    try {
      const params = {};
      if (member) params.member = member;
      if (state) params.state = state;
      const { data } = await api.get(`/teams/${team.id}/tasks`, { params });
      if (mine === latest.current) {
        setError("");
        setData(data);
      }
    } catch (err) {
      if (mine !== latest.current) return;
      setError(errorMessage(err));
      setData((d) => d ?? { counts: {}, total: 0, tasks: [] });
    }
  }, [team.id, member, state]);

  // Reload when someone's role or post changes, so the "added by" badges stay correct.
  const rolesKey = team.members.map((m) => `${m.userId}:${m.role}:${m.title || ""}`).join("|");
  useEffect(() => { load(); }, [load, rolesKey]);
  useEffect(() => {
    api.get("/categories").then((r) => setCategories(r.data)).catch(() => {});
  }, []);

  const save = async (payload) => {
    try {
      await api.post("/tasks", { ...payload, team: team.id });
    } catch (err) {
      throw new Error(errorMessage(err));
    }
    setAdding(false);
    load();
  };

  const chips = [
    { id: "", label: "All", count: data?.total },
    ...["start", "hold", "end", "overdue"].map((s) => ({ id: s, label: STATE[s].label, count: data?.counts?.[s], dot: STATE[s].dot })),
  ];

  return (
    <section className={card} aria-label="Team tasks">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">Team tasks</h2>
        <button onClick={() => setAdding(true)} className="min-h-10 rounded-lg bg-ink px-4 py-2 text-sm font-medium text-on-ink hover:bg-brand">
          Add task
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-xs font-medium text-muted">
          Member
          <select value={member} onChange={(e) => setMember(e.target.value)} className={selectCls} aria-label="Filter by member">
            <option value="">Everyone</option>
            {team.members.map((m) => (
              <option key={m.userId} value={m.userId}>{m.name}{m.isMe ? " (you)" : ""}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="scroll-hide -mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label="Filter by state">
        {chips.map((c) => (
          <button
            key={c.id || "all"}
            onClick={() => setState(c.id)}
            aria-pressed={state === c.id}
            className={`flex min-h-10 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-medium ${
              state === c.id ? "bg-ink text-on-ink" : "border border-line bg-surface text-muted hover:bg-canvas"
            }`}
          >
            {c.dot && <span className={`h-2 w-2 rounded-full ${c.dot}`} aria-hidden="true" />}
            {c.label}
            {c.count !== undefined && <span className="text-xs opacity-75">{c.count}</span>}
          </button>
        ))}
      </div>

      {error && <p role="alert" className="mt-3 rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}
      {data === null && <p className="py-8 text-center text-sm text-muted">Loading tasks...</p>}
      {data && data.tasks.length === 0 && !error && (
        <p className="mt-3 rounded-xl border border-dashed border-line py-8 text-center text-sm text-muted">
          {member || state ? "No tasks match this filter." : "No tasks yet. Add the first one."}
        </p>
      )}
      {data && data.tasks.length > 0 && (
        <ul className="mt-3 space-y-2">
          {data.tasks.map((t) => (
            <TaskRow key={t.id} t={t} onChanged={load} setError={setError} />
          ))}
        </ul>
      )}

      {adding && <TaskForm task={null} categories={categories} notice={`This task is added to ${team.name}. Everyone in the team can see it.`} onSave={save} onClose={() => setAdding(false)} />}
    </section>
  );
}

// ---- Page ------------------------------------------------------------------------------------

export default function TeamDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [team, setTeam] = useState(null);
  const [error, setError] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setTeam(null);
    api.get(`/teams/${id}`).then((r) => setTeam(r.data)).catch((err) => setError(err.response?.status === 404 ? "Team not found, or you are not a member." : errorMessage(err)));
  }, [id]);

  const removeTeam = async () => {
    setBusy(true);
    try {
      await api.delete(`/teams/${id}`);
      navigate("/teams", { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setDeleting(false);
      setBusy(false);
    }
  };

  if (error && !team) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-10 text-center">
        <p className="text-ink">{error}</p>
        <Link to="/teams" className="mt-3 inline-block text-sm font-medium text-brand underline">Back to teams</Link>
      </main>
    );
  }
  if (!team) return <p className="py-16 text-center text-muted">Loading team...</p>;

  return (
    <div>
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-4 sm:py-6">
        <div>
          <Link to="/teams" className="text-xs font-medium text-muted hover:text-ink">&larr; All teams</Link>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-3">
              <h1 className="truncate text-xl font-semibold text-ink sm:text-2xl">{team.name}</h1>
              <RoleBadge role={team.myRole} title={team.myTitle} />
            </div>
            {canEdit(team.myRole) && (
              <div className="flex gap-2">
                <button onClick={() => setRenaming(true)} className="min-h-10 rounded-lg border border-line bg-surface px-4 text-sm font-medium text-ink hover:bg-canvas">Edit</button>
                <button onClick={() => setDeleting(true)} className="min-h-10 rounded-lg border border-high/40 px-4 text-sm font-medium text-high hover:bg-high-soft">Delete</button>
              </div>
            )}
          </div>
        </div>

        {error && <p role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}

        <Tasks team={team} />
        <Members team={team} onTeam={setTeam} onLeave={() => navigate("/teams", { replace: true })} />
      </main>

      {renaming && <Rename team={team} onSaved={(t) => { setTeam(t); setRenaming(false); }} onClose={() => setRenaming(false)} />}
      {deleting && (
        <Confirm
          title="Delete team?"
          text={`${team.name} will be deleted for everyone. Members keep their own tasks; the tasks just leave the team.`}
          action="Delete team"
          busy={busy}
          onYes={removeTeam}
          onClose={() => setDeleting(false)}
        />
      )}
    </div>
  );
}
