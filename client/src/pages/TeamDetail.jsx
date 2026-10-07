import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import api, { errorMessage } from "../api/axios.js";
import { RoleBadge } from "../components/StatePill.jsx";
import { AddMembers, Confirm, RenameTeam } from "../components/team/dialogs.jsx";
import TaskModal from "../components/team/TaskModal.jsx";
import ProjectExport from "../components/ProjectExport.jsx";

import TaskDetail from "../components/team/TaskDetail.jsx";
import TeamOverview from "../components/team/TeamOverview.jsx";
import TeamTasks from "../components/team/TeamTasks.jsx";
import TeamCollab from "../components/team/TeamCollab.jsx";
import TeamCalendar from "../components/team/TeamCalendar.jsx";
import TeamGoals from "../components/team/TeamGoals.jsx";
import TeamActivity from "../components/team/TeamActivity.jsx";
import { btnGhost, btnPrimary, can, card, isTop } from "../components/team/ui.jsx";

const TABS = [
  ["overview", "Overview"],
  ["tasks", "Tasks"],
  ["members", "Members"],
  ["calendar", "Calendar"],
  ["goals", "Goals"],
  ["activity", "Activity"],
];

// Numbers on the dashboard. "Pending" is To Do; tasks waiting for a check are shown as "In Review".
const CARDS = [
  ["total", "Total Tasks", "text-ink"],
  ["completed", "Completed", "text-low"],
  ["inProgress", "In Progress", "text-medium"],
  ["pending", "Pending", "text-muted"],
  ["review", "In Review", "text-office"],
  ["overdue", "Overdue", "text-high"],
];

export default function TeamDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [team, setTeam] = useState(null);
  const [stats, setStats] = useState(null);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0); // bumped after a change so the open tab reloads
  const [modal, setModal] = useState(null); // "add" | "create" | "rename" | "delete" | { edit: task }
  const [busy, setBusy] = useState(false);

  const tab = TABS.some(([t]) => t === params.get("tab")) ? params.get("tab") : params.get("task") ? "tasks" : "overview";
  const openTaskId = params.get("task");

  const setTab = (t) => setParams((p) => { const n = new URLSearchParams(p); n.set("tab", t); ["task", "assignee", "sub", "kind"].forEach((k) => n.delete(k)); return n; }, { replace: true });
  const openTask = (taskId) => setParams((p) => { const n = new URLSearchParams(p); n.set("task", taskId); return n; }, { replace: true });
  const closeTask = () => setParams((p) => { const n = new URLSearchParams(p); n.delete("task"); return n; }, { replace: true });

  const loadStats = useCallback(async () => {
    try {
      setStats((await api.get(`/teams/${id}/overview`)).data);
    } catch {
      /* the cards just stay as they were */
    }
  }, [id]);

  const refresh = useCallback(() => {
    loadStats();
    setVersion((v) => v + 1);
  }, [loadStats]);

  useEffect(() => {
    setTeam(null);
    setStats(null);
    api.get(`/teams/${id}`).then((r) => setTeam(r.data)).catch((err) => setError(err.response?.status === 404 ? "Project not found, or you are not a member." : errorMessage(err)));
    loadStats();
  }, [id, loadStats]);

  const onTeam = (t) => { setTeam(t); loadStats(); };

  const removeTeam = async () => {
    setBusy(true);
    try {
      await api.delete(`/teams/${id}`);
      navigate("/teams", { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setModal(null);
      setBusy(false);
    }
  };

  if (error && !team) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-10 text-center">
        <p className="text-ink">{error}</p>
        <Link to="/teams" className="mt-3 inline-block text-sm font-medium text-brand underline">Back to projects</Link>
      </main>
    );
  }
  if (!team) return <p className="py-16 text-center text-muted">Loading project...</p>;

  const progress = stats?.progress ?? 0;

  return (
    <div>
      <main className="mx-auto max-w-7xl space-y-4 px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
        {/* Team header */}
        <section className={card}>
          <Link to="/teams" className="text-xs font-medium text-muted hover:text-ink">&larr; All projects</Link>
          <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="break-words text-xl font-semibold text-ink sm:text-2xl">{team.name}</h1>
                <RoleBadge role={team.myRole} title={team.myTitle} />
              </div>
              <p className="mt-1 text-sm text-muted">{team.members.length} {team.members.length === 1 ? "member" : "members"}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {can.addMembers(team.myRole) && <button onClick={() => setModal("add")} className={btnGhost}>+ Add Member</button>}
              <ProjectExport fixed={{ id: team.id }} />
              {team.myAccess !== "view" || team.myRole === "manager" ? <button onClick={() => setModal("create")} className={btnPrimary}>+ Create Task</button> : <span className="rounded-full bg-canvas px-3 py-1 text-xs font-medium text-muted ring-1 ring-line">View only</span>}
              {isTop(team) && (
                <>
                  <button onClick={() => setModal("rename")} className={btnGhost}>Edit</button>
                  <button onClick={() => setModal("delete")} className="min-h-10 rounded-lg border border-high/40 px-4 py-2 text-sm font-medium text-high hover:bg-high-soft">Delete</button>
                </>
              )}
            </div>
          </div>

          <div className="mt-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-ink">Overall project progress</span>
              <span className="font-semibold text-ink">{progress}%</span>
            </div>
            <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-canvas" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Overall project progress">
              <div className="h-full rounded-full bg-low transition-all" style={{ width: `${progress}%` }} />
            </div>
          </div>
        </section>

        {error && <p role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}

        {/* Team overview numbers */}
        <section className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6" aria-label="Project overview">
          {CARDS.map(([k, label, tone]) => (
            <div key={k} className="rounded-xl border border-line bg-surface px-3 py-3 text-center shadow-sm">
              <p className={`text-2xl font-semibold ${tone}`}>{stats ? stats[k] : "-"}</p>
              <p className="mt-0.5 text-xs text-muted">{label}</p>
            </div>
          ))}
        </section>

        {/* Tabs */}
        <div className="scroll-hide -mx-4 overflow-x-auto px-4" role="tablist" aria-label="Project sections">
          <div className="flex min-w-max gap-1 border-b border-line">
            {TABS.map(([t, label]) => (
              <button
                key={t}
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={`relative min-h-11 px-4 text-sm font-medium ${tab === t ? "text-ink after:absolute after:inset-x-3 after:-bottom-px after:h-0.5 after:rounded-full after:bg-gold" : "text-muted hover:text-ink"}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {tab === "overview" && <TeamOverview team={team} stats={stats} version={version} onOpenTask={openTask} />}
        {tab === "tasks" && <TeamTasks key={params.get("assignee") || "all"} team={team} version={version} onOpen={openTask} initialAssignee={params.get("assignee") || ""} />}
        {tab === "members" && (
          <TeamCollab
            team={team}
            stats={stats}
            version={version}
            onTeam={onTeam}
            onLeave={() => navigate("/teams", { replace: true })}
            onAdd={() => setModal("add")}
            onCreateTask={() => setModal("create")}
            onViewTasks={(userId) => setParams((p) => { const n = new URLSearchParams(p); n.set("tab", "tasks"); n.set("assignee", userId); n.delete("sub"); return n; }, { replace: true })}
            onChanged={refresh}
          />
        )}
        {tab === "calendar" && <TeamCalendar team={team} version={version} onOpenTask={openTask} />}
        {tab === "goals" && <TeamGoals team={team} version={version} onOpenTask={openTask} onChanged={loadStats} />}
        {tab === "activity" && <TeamActivity team={team} version={version} onOpenTask={openTask} />}
      </main>

      {modal === "add" && <AddMembers team={team} onTeam={onTeam} onClose={() => setModal(null)} />}
      {modal === "rename" && <RenameTeam team={team} onSaved={(t) => { setTeam(t); setModal(null); }} onClose={() => setModal(null)} />}
      {modal === "delete" && (
        <Confirm title="Delete project?" text={`${team.name} will be deleted for everyone, with its tasks, goals and history.`} action="Delete project" busy={busy} onYes={removeTeam} onClose={() => setModal(null)} />
      )}
      {(modal === "create" || modal?.edit) && (
        <TaskModal
          team={team}
          task={modal.edit || null}
          onClose={() => setModal(null)}
          onSaved={(saved, opts) => {
            refresh();
            if (opts?.keepOpen) return;
            setModal(null);
            if (!modal.edit) setTab("tasks");
          }}
        />
      )}
      {openTaskId && !modal?.edit && (
        <TaskDetail team={team} taskId={openTaskId} onClose={closeTask} onChanged={refresh} onEdit={(task) => { closeTask(); setModal({ edit: task }); }} />
      )}
    </div>
  );
}
