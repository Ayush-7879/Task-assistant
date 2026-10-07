import { useCallback, useEffect, useState } from "react";
import api, { errorMessage } from "../../api/axios.js";
import Modal from "../Modal.jsx";
import { RoleBadge } from "../StatePill.jsx";
import { Confirm } from "./dialogs.jsx";
import { CommentBox, CommentText } from "./Comments.jsx";
import FilesSection from "./FilesSection.jsx";
import {
  OverdueBadge, PriorityBadge, STATUS, StatusBadge, TimerBadge, btnGhost, btnPrimary, can, fmtDuration, fmtWhen, isTop, liveMs, moves, readOnly, useTick,
} from "./ui.jsx";
import { STATE } from "../StatePill.jsx";
import { formatDue } from "../../utils/dates.js";

const H = ({ children }) => <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{children}</h3>;

function Person({ label, p }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-sm font-medium text-ink">
        <span className="truncate">{p?.name || "-"}</span>
        {p && <RoleBadge role={p.role} title={p.title} />}
      </p>
    </div>
  );
}

export default function TaskDetail({ team, taskId, onClose, onChanged, onEdit }) {
  const me = team.members.find((m) => m.isMe);
  const [data, setData] = useState(null); // { task, files, history }
  const [comments, setComments] = useState(null);
  const [receivedAt, setReceivedAt] = useState(Date.now());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    try {
      const [d, c] = await Promise.all([api.get(`/teams/${team.id}/tasks/${taskId}`), api.get(`/teams/${team.id}/tasks/${taskId}/comments`)]);
      setData(d.data);
      setComments(c.data);
      setReceivedAt(Date.now());
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [team.id, taskId]);

  useEffect(() => { load(); }, [load]);

  const task = data?.task;
  const running = task?.timer.state === "running";
  const now = useTick(running);
  const view = readOnly(me);
  const isAssignee = task && task.assignee?.id === me.userId && !view;
  const onTask = task && (isAssignee || task.participants?.some((p) => p.id === me.userId));
  const mayEdit = !view && (can.manageTasks(me.role) || onTask);

  // Runs an action, then shows the task as the server now has it.
  const act = async (name, fn) => {
    setBusy(name);
    setError("");
    try {
      await fn();
      await load();
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy("");
    }
  };

  const timer = (action) => act(action, () => api.post(`/teams/${team.id}/tasks/${taskId}/timer`, { action }));
  const move = (status) => act(status, () => api.post(`/teams/${team.id}/tasks/${taskId}/status`, { status }));

  const sendComment = async (text) => {
    const { data: c } = await api.post(`/teams/${team.id}/tasks/${taskId}/comments`, { text });
    setComments((list) => [...(list || []), c]);
    if (c.mentions?.length) await load(); // people @mentioned are added to the task
    onChanged();
  };

  const removeTask = async () => {
    setBusy("delete");
    try {
      await api.delete(`/teams/${team.id}/tasks/${taskId}`);
      onChanged();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setDeleting(false);
      setBusy("");
    }
  };

  if (!task) {
    return (
      <Modal title="Task" onClose={onClose} wide>
        {error ? <p role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p> : <p className="py-10 text-center text-muted">Loading task...</p>}
      </Modal>
    );
  }

  const t = task.timer;
  const total = liveMs(t, receivedAt, now);
  const targets = view ? [] : moves({ status: task.status, role: me.role, isAssignee });
  const finished = task.status === "completed";
  const ended = task.status === "review" || finished;
  const tbtn = "min-h-10 rounded-lg border px-4 text-sm font-semibold disabled:opacity-40";
  const label = (to) => (task.status === "review" && to === "completed" ? "Approve and complete" : task.status === "review" && to === "in_progress" ? (can.review(me.role) ? "Send back" : "Take back to In Progress") : task.status === "completed" && to === "in_progress" ? "Reopen" : `Move to ${STATUS[to].label}`);

  return (
    <Modal title="Task details" onClose={onClose} wide>
      <div className="space-y-5">
        <div>
          <h2 className={`break-words text-lg font-semibold ${finished ? "text-muted line-through" : "text-ink"}`}>{task.title}</h2>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <StatusBadge status={task.status} />
            <PriorityBadge priority={task.priority} />
            {task.overdue && <OverdueBadge />}
          </div>
        </div>

        {error && <p role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}

        <div className="grid gap-3 rounded-xl bg-canvas p-3 sm:grid-cols-2">
          <Person label="Created by" p={task.createdBy} />
          <Person label="Responsible" p={task.assignee} />
          {task.participants?.length > 0 && (
            <div className="sm:col-span-2">
              <p className="text-xs text-muted">Also on this task (added by @mention)</p>
              <p className="mt-0.5 flex flex-wrap gap-1.5">
                {task.participants.map((p) => (
                  <span key={p.id} className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-medium text-brand-dark">{p.name}</span>
                ))}
              </p>
            </div>
          )}
          <div>
            <p className="text-xs text-muted">Due</p>
            <p className={`mt-0.5 text-sm font-medium ${task.overdue ? "text-high" : "text-ink"}`}>{task.dueAt ? formatDue(task.dueAt) : "No due date"}</p>
          </div>
          <div>
            <p className="text-xs text-muted">Goal</p>
            <p className="mt-0.5 text-sm font-medium text-ink">{task.goal?.title || "None"}</p>
          </div>
          {task.lastModified && (
            <div className="sm:col-span-2">
              <p className="text-xs text-muted">Last changed by</p>
              <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-sm font-medium text-ink">
                {task.lastModified.by?.name || "Someone"} <RoleBadge role={task.lastModified.by?.role} title={task.lastModified.by?.title} />
                <span className="text-xs font-normal text-muted">- {fmtWhen(task.lastModified.at)}</span>
              </p>
            </div>
          )}
        </div>

        {task.description && <p className="whitespace-pre-wrap break-words text-sm text-ink">{task.description}</p>}

        {/* Status */}
        <section className="space-y-2" aria-label="Status">
          <H>Status</H>
          {targets.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {targets.map((to) => (
                <button key={to} onClick={() => move(to)} disabled={Boolean(busy)} className={btnGhost}>
                  {busy === to ? "Please wait..." : label(to)}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted">
              {view ? "You have View access only." : finished ? "This task is completed." : task.status === "review" ? "Waiting for a Leader, Manager or Reviewer to check it." : "You cannot change this task's status."}
            </p>
          )}
        </section>

        {/* Time tracking */}
        <section className="space-y-3 rounded-xl border border-line p-3" aria-label="Time tracking">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <H>Time tracking</H>
            <TimerBadge state={t.state} />
          </div>
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <div><dt className="text-xs text-muted">Start time</dt><dd className="font-medium text-ink">{fmtWhen(t.startedAt)}</dd></div>
            <div><dt className="text-xs text-muted">End time</dt><dd className="font-medium text-ink">{fmtWhen(t.endedAt)}</dd></div>
            <div><dt className="text-xs text-muted">Total time spent</dt><dd className="font-mono font-semibold text-ink" aria-live="off">{fmtDuration(total)}</dd></div>
            <div><dt className="text-xs text-muted">Estimate</dt><dd className="font-medium text-ink">{task.estimatedMinutes ? `${task.estimatedMinutes} min` : "-"}</dd></div>
          </dl>
          {isAssignee ? (
            <div className="flex flex-wrap gap-2">
              <button onClick={() => timer("start")} disabled={Boolean(busy) || running || finished} className={`${tbtn} ${running ? STATE.start.on : STATE.start.idle}`}>
                {t.state === "hold" ? "Resume" : "Start"}
              </button>
              <button onClick={() => timer("hold")} disabled={Boolean(busy) || !running} className={`${tbtn} ${t.state === "hold" ? STATE.hold.on : STATE.hold.idle}`}>Hold</button>
              <button onClick={() => timer("end")} disabled={Boolean(busy) || ended || !t.startedAt} className={`${tbtn} ${ended ? STATE.end.on : STATE.end.idle}`}>End</button>
            </div>
          ) : (
            <p className="text-xs text-muted">Only {task.assignee?.name || "the person responsible"} can start, hold or end the timer. End sends the task for review.</p>
          )}
        </section>

        {/* Attachments */}
        <FilesSection
          base={`/teams/${team.id}/tasks/${taskId}/attachments`}
          files={data.files}
          canRemove={(f) => !view && (f.mine || can.manageTasks(me.role))}
          onChanged={() => { load(); onChanged(); }}
        />

        {/* Comments */}
        <section aria-label="Comments">
          <H>Comments {comments ? `(${comments.length})` : ""}</H>
          {comments === null ? (
            <p className="mt-2 text-sm text-muted">Loading...</p>
          ) : comments.length === 0 ? (
            <p className="mt-2 text-sm text-muted">No comments yet.</p>
          ) : (
            <ul className="mt-2 space-y-3">
              {comments.map((c) => (
                <li key={c.id} className="rounded-xl bg-canvas px-3 py-2">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
                    <b className="text-sm font-semibold text-ink">{c.author.name}</b>
                    <RoleBadge role={c.author.role} title={c.author.title} />
                    <span>{fmtWhen(c.createdAt)}</span>
                  </div>
                  <CommentText text={c.text} members={team.members} />
                </li>
              ))}
            </ul>
          )}
          <CommentBox members={team.members} onSend={sendComment} />
        </section>

        {/* This task's history */}
        {data.history.length > 0 && (
          <details className="rounded-xl border border-line px-3 py-2" open={me.role === "manager"}>
            <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wide text-muted">Who changed what ({data.history.length})</summary>
            <ul className="mt-2 space-y-1.5 text-sm">
              {data.history.map((h) => (
                <li key={h.id} className="text-ink"><b className="font-medium">{h.actor}</b> {h.text} <span className="text-xs text-muted">- {fmtWhen(h.createdAt)}</span></li>
              ))}
            </ul>
          </details>
        )}

        {mayEdit && (
          <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
            <button onClick={() => onEdit(task)} className={btnGhost}>Edit task</button>
            {isTop(team) && <button onClick={() => setDeleting(true)} className="min-h-10 rounded-lg border border-high/40 px-4 py-2 text-sm font-medium text-high hover:bg-high-soft">Delete task</button>}
          </div>
        )}
      </div>

      {deleting && <Confirm title="Delete task?" text={`"${task.title}" will be deleted for everyone, with its comments and files.`} action="Delete task" busy={busy === "delete"} onYes={removeTask} onClose={() => setDeleting(false)} />}
    </Modal>
  );
}
