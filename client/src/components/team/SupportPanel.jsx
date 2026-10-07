import { useCallback, useEffect, useMemo, useState } from "react";
import api, { errorMessage } from "../../api/axios.js";
import Modal from "../Modal.jsx";
import { RoleBadge } from "../StatePill.jsx";
import { Confirm } from "./dialogs.jsx";
import FilesSection from "./FilesSection.jsx";
import { checkFile, FILE_HINT, readFileAsBase64 } from "./files.js";
import {
  PRIORITY, PriorityBadge, SUPPORT_KIND, SupportKindBadge, SupportStatusBadge, btnGhost, btnPrimary, can, card, fmtWhen, inputCls, selectCls,
} from "./ui.jsx";

const Person = ({ p, empty = "-" }) =>
  p ? (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <b className="font-medium text-ink">{p.name}</b>
      <RoleBadge role={p.role} title={p.title} />
    </span>
  ) : (
    <span className="text-muted">{empty}</span>
  );

// ---- New request: Need Help, Ask a Teammate or (from a goal) Report a blocker ----------------

export function SupportForm({ team, kind, goal, onSaved, onClose }) {
  const [form, setForm] = useState({ title: "", description: "", priority: "medium", taskId: "", assigneeId: "" });
  const [tasks, setTasks] = useState([]);
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const others = team.members.filter((m) => !m.isMe);
  const heading = { help: "Need help", ask: "Ask a teammate", blocker: "Report a blocker" }[kind];

  useEffect(() => {
    api.get(`/teams/${team.id}/tasks`).then((r) => setTasks(r.data.tasks)).catch(() => {});
  }, [team.id]);

  const set = (e) => setForm({ ...form, [e.target.name]: e.target.value });
  const pick = (e) => {
    const picked = [...e.target.files];
    e.target.value = "";
    const bad = picked.map(checkFile).find(Boolean);
    if (bad) return setError(bad);
    setError("");
    setFiles((f) => [...f, ...picked].slice(0, 10));
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const body = { kind, title: form.title, description: form.description || null, priority: form.priority, taskId: form.taskId || null };
      if (kind === "ask") body.assigneeId = form.assigneeId;
      if (kind === "blocker") body.goalId = goal.id;
      const { data } = await api.post(`/teams/${team.id}/support`, body);
      const failed = [];
      for (const f of files) {
        try {
          await api.post(`/teams/${team.id}/support/${data.id}/attachments`, { name: f.name, data: await readFileAsBase64(f) }, { timeout: 60000 });
        } catch (err) {
          failed.push(`${f.name}: ${errorMessage(err)}`);
        }
      }
      if (failed.length) {
        setError(`The request was sent, but some files did not upload. ${failed.join("; ")}`);
        setBusy(false);
        onSaved(data, { keepOpen: true });
        return;
      }
      onSaved(data);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal title={heading} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {kind === "blocker" && <p className="rounded-lg bg-canvas px-3 py-2 text-sm text-ink">Goal: <b>{goal.title}</b></p>}
        {kind === "ask" && (
          <label className="block text-sm font-medium">
            Ask who?
            <select className={inputCls} name="assigneeId" value={form.assigneeId} onChange={set} required>
              <option value="">Choose a teammate</option>
              {others.map((m) => (
                <option key={m.userId} value={m.userId}>{m.name}</option>
              ))}
            </select>
          </label>
        )}
        <label className="block text-sm font-medium">
          Title
          <input className={inputCls} name="title" value={form.title} onChange={set} required maxLength={120} autoFocus placeholder={kind === "blocker" ? "What is blocking the goal?" : "What do you need help with?"} />
        </label>
        <label className="block text-sm font-medium">
          Description
          <textarea className={inputCls} name="description" rows={3} value={form.description} onChange={set} maxLength={2000} />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium">
            Priority
            <select className={inputCls} name="priority" value={form.priority} onChange={set}>
              {Object.entries(PRIORITY).map(([id, p]) => (
                <option key={id} value={id}>{p.label}</option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium">
            Related task <span className="font-normal text-muted">(optional)</span>
            <select className={inputCls} name="taskId" value={form.taskId} onChange={set}>
              <option value="">None</option>
              {tasks.map((t) => (
                <option key={t.id} value={t.id}>{t.title}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="text-sm font-medium">
          Attachment <span className="font-normal text-muted">(optional)</span>
          <label className="mt-1 flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-dashed border-line-strong px-3 py-2 text-sm text-muted hover:bg-canvas">
            Choose files
            <input type="file" multiple onChange={pick} className="sr-only" />
          </label>
          <p className="mt-1 text-xs font-normal text-muted">{FILE_HINT}</p>
          {files.length > 0 && (
            <ul className="mt-2 space-y-1">
              {files.map((f, i) => (
                <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-2 rounded-lg bg-canvas px-3 py-1.5 text-xs font-normal">
                  <span className="truncate">{f.name}</span>
                  <button type="button" onClick={() => setFiles(files.filter((_, k) => k !== i))} className="shrink-0 text-muted hover:text-high">Remove</button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {error && <p role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}
        <div className="flex gap-2 sm:justify-end">
          <button type="button" onClick={onClose} className={`${btnGhost} flex-1 sm:flex-none`}>Cancel</button>
          <button type="submit" disabled={busy || !form.title.trim() || (kind === "ask" && !form.assigneeId)} className={`${btnPrimary} flex-1 sm:flex-none`}>
            {busy ? "Sending..." : kind === "ask" ? "Send request" : kind === "blocker" ? "Report blocker" : "Ask for help"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ---- One request: who, what, status and what each person may do --------------------------------

export function SupportDetail({ team, id, onClose, onChanged }) {
  const me = team.members.find((m) => m.isMe);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [assignTo, setAssignTo] = useState("");
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get(`/teams/${team.id}/support/${id}`);
      setData(data);
      setAssignTo(data.request.assignee?.id || "");
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [team.id, id]);
  useEffect(() => { load(); }, [load]);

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
  const put = (body) => api.put(`/teams/${team.id}/support/${id}`, body);

  const remove = async () => {
    setBusy("delete");
    try {
      await api.delete(`/teams/${team.id}/support/${id}`);
      onChanged();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setDeleting(false);
      setBusy("");
    }
  };

  if (!data) {
    return (
      <Modal title="Request" onClose={onClose}>
        {error ? <p role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p> : <p className="py-10 text-center text-muted">Loading...</p>}
      </Modal>
    );
  }

  const r = data.request;
  const leader = can.manageTasks(me.role);
  const isRequester = r.requester?.id === me.userId;
  const isAssignee = r.assignee?.id === me.userId;
  const canTake = r.kind !== "ask" && r.status === "open" && !r.assignee && !isRequester;

  return (
    <Modal title={SUPPORT_KIND[r.kind].label} onClose={onClose} wide>
      <div className="space-y-5">
        <div>
          <h2 className="break-words text-lg font-semibold text-ink">{r.title}</h2>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <SupportKindBadge kind={r.kind} />
            <SupportStatusBadge status={r.status} kind={r.kind} />
            <PriorityBadge priority={r.priority} />
          </div>
        </div>

        {error && <p role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}

        <div className="grid gap-3 rounded-xl bg-canvas p-3 text-sm sm:grid-cols-2">
          <div><p className="text-xs text-muted">{r.kind === "blocker" ? "Reported by" : "Asked by"}</p><Person p={r.requester} /></div>
          <div><p className="text-xs text-muted">{r.kind === "ask" ? "Asked to" : "Helping"}</p><Person p={r.assignee} empty="Nobody yet" /></div>
          <div><p className="text-xs text-muted">Related task</p><p className="font-medium text-ink">{r.task?.title || "None"}</p></div>
          <div><p className="text-xs text-muted">{r.goal ? "Goal" : "Sent"}</p><p className="font-medium text-ink">{r.goal?.title || fmtWhen(r.createdAt)}</p></div>
        </div>

        {r.description && <p className="whitespace-pre-wrap break-words text-sm text-ink">{r.description}</p>}
        {r.status === "resolved" && (
          <div className="rounded-xl border border-low/40 bg-low-soft px-3 py-2 text-sm text-low">
            <b>Resolved</b> {fmtWhen(r.resolvedAt)}{r.resolution ? `: ${r.resolution}` : ""}
          </div>
        )}

        {/* What this person can do */}
        <section className="space-y-3" aria-label="Actions">
          {canTake && (
            <button onClick={() => act("take", () => api.post(`/teams/${team.id}/support/${id}/take`))} disabled={Boolean(busy)} className={btnPrimary}>
              {busy === "take" ? "Please wait..." : "I can help"}
            </button>
          )}
          {(isAssignee || leader) && r.status === "open" && r.assignee && (
            <button onClick={() => act("accept", () => put({ status: "in_progress" }))} disabled={Boolean(busy)} className={btnPrimary}>
              {busy === "accept" ? "Please wait..." : r.kind === "ask" ? "Accept request" : "Start helping"}
            </button>
          )}
          {(isAssignee || isRequester || leader) && r.status !== "resolved" && (
            <div className="space-y-2">
              <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={1000} placeholder="How was it solved? (optional)" className={`${inputCls} mt-0`} />
              <div className="flex flex-wrap gap-2">
                <button onClick={() => act("resolve", () => put({ status: "resolved", resolution: note || null }))} disabled={Boolean(busy)} className={btnPrimary}>
                  {busy === "resolve" ? "Please wait..." : "Mark resolved"}
                </button>
                {(isAssignee || leader) && r.status === "in_progress" && (
                  <button onClick={() => act("release", () => put({ status: "open" }))} disabled={Boolean(busy)} className={btnGhost}>Put back to Open</button>
                )}
              </div>
            </div>
          )}
          {r.status === "resolved" && (isRequester || leader) && (
            <button onClick={() => act("reopen", () => put({ status: "open" }))} disabled={Boolean(busy)} className={btnGhost}>Reopen</button>
          )}
          {leader && (
            <div className="flex flex-wrap items-end gap-2 rounded-xl border border-line p-3">
              <label className="min-w-0 flex-1 basis-48 text-xs font-medium text-muted">
                Assign to a teammate (Leader)
                <select value={assignTo} onChange={(e) => setAssignTo(e.target.value)} className={`${selectCls} mt-1 w-full`}>
                  {r.kind !== "ask" && <option value="">Nobody</option>}
                  {team.members.map((m) => (
                    <option key={m.userId} value={m.userId}>{m.name}{m.isMe ? " (you)" : ""}</option>
                  ))}
                </select>
              </label>
              <button onClick={() => act("assign", () => put({ assigneeId: assignTo || null }))} disabled={Boolean(busy) || assignTo === (r.assignee?.id || "")} className={btnGhost}>
                {busy === "assign" ? "Saving..." : "Assign"}
              </button>
            </div>
          )}
        </section>

        <FilesSection
          base={`/teams/${team.id}/support/${id}/attachments`}
          files={data.files}
          canRemove={(f) => f.mine || leader}
          onChanged={() => { load(); onChanged(); }}
        />

        {(leader || (isRequester && r.status !== "resolved")) && (
          <div className="flex justify-end border-t border-line pt-4">
            <button onClick={() => setDeleting(true)} className="min-h-10 rounded-lg border border-high/40 px-4 py-2 text-sm font-medium text-high hover:bg-high-soft">Delete request</button>
          </div>
        )}
      </div>
      {deleting && <Confirm title="Delete request?" text={`"${r.title}" will be deleted with its files.`} action="Delete" busy={busy === "delete"} onYes={remove} onClose={() => setDeleting(false)} />}
    </Modal>
  );
}

// ---- The list --------------------------------------------------------------------------------

const KIND_FILTERS = [["", "All"], ["help", "Need Help"], ["ask", "Ask a Teammate"], ["blocker", "Blockers"]];

export function SupportRow({ r, onOpen }) {
  return (
    <li>
      <button onClick={() => onOpen(r.id)} className="w-full rounded-xl border border-line bg-surface p-3 text-left shadow-sm transition hover:shadow-md">
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
          <p className={`min-w-0 flex-1 basis-48 break-words text-sm font-medium ${r.status === "resolved" ? "text-muted line-through" : "text-ink"}`}>{r.title}</p>
          <div className="flex flex-wrap items-center gap-1.5">
            <SupportKindBadge kind={r.kind} />
            <PriorityBadge priority={r.priority} />
            <SupportStatusBadge status={r.status} kind={r.kind} />
          </div>
        </div>
        <div className="mt-2 grid gap-x-4 gap-y-1 text-xs text-muted sm:grid-cols-2">
          <span className="flex flex-wrap items-center gap-1.5">{r.kind === "blocker" ? "Reported by" : "Asked by"} <Person p={r.requester} /></span>
          <span className="flex flex-wrap items-center gap-1.5">{r.kind === "ask" ? "Asked to" : "Helping"} <Person p={r.assignee} empty="Nobody yet" /></span>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
          <span>{fmtWhen(r.createdAt)}</span>
          {r.task && <span>Task: {r.task.title}</span>}
          {r.goal && <span>Goal: {r.goal.title}</span>}
          {r.files > 0 && <span>{r.files} file{r.files === 1 ? "" : "s"}</span>}
        </div>
      </button>
    </li>
  );
}

export default function SupportPanel({ team, version, onChanged, initialKind = "" }) {
  const [kind, setKind] = useState(initialKind);
  const [status, setStatus] = useState("");
  const [mine, setMine] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [form, setForm] = useState(null); // "help" | "ask"
  const [open, setOpen] = useState(null);
  const leader = can.manageTasks(team.myRole);

  const load = useCallback(async () => {
    try {
      const params = {};
      if (kind) params.kind = kind;
      if (status) params.status = status;
      if (mine) params.mine = "1";
      setData((await api.get(`/teams/${team.id}/support`, { params })).data);
      setError("");
    } catch (err) {
      setError(errorMessage(err));
      setData((d) => d ?? { counts: {}, items: [] });
    }
  }, [team.id, kind, status, mine]);
  useEffect(() => { load(); }, [load, version]);

  const counts = data?.counts || {};
  const changed = () => { load(); onChanged(); };
  const tiles = useMemo(
    () => [
      ["Open", counts.open, "text-brand-dark"],
      ["In progress", counts.in_progress, "text-medium"],
      ["Resolved", counts.resolved, "text-low"],
      ["Open blockers", counts.blockersOpen, counts.blockersOpen ? "text-high" : "text-ink"],
    ],
    [counts]
  );

  return (
    <section className={card} aria-label="Help requests">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">Help requests</h2>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setForm("help")} className={btnPrimary}>+ Need Help</button>
          <button onClick={() => setForm("ask")} className={btnGhost}>+ Ask a Teammate</button>
        </div>
      </div>
      <p className="mt-1 text-xs text-muted">
        {leader ? "You can see every request and blocker, and give one to a teammate." : "Ask the whole project for help, or ask one teammate directly. A teammate can pick up an open request."}
      </p>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {tiles.map(([label, value, tone]) => (
          <div key={label} className="rounded-xl bg-canvas px-3 py-2 text-center">
            <p className={`text-xl font-semibold ${tone}`}>{value ?? "-"}</p>
            <p className="text-[11px] text-muted">{label}</p>
          </div>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <div className="scroll-hide -mx-1 flex gap-2 overflow-x-auto px-1" role="group" aria-label="Type">
          {KIND_FILTERS.map(([id, label]) => (
            <button key={id || "all"} onClick={() => setKind(id)} aria-pressed={kind === id} className={`min-h-9 shrink-0 rounded-full px-3 text-xs font-medium ${kind === id ? "bg-brand text-on-brand" : "border border-line bg-surface text-muted hover:bg-canvas"}`}>
              {label}{id && counts[id] !== undefined ? ` ${counts[id]}` : ""}
            </button>
          ))}
        </div>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className={selectCls} aria-label="Status">
          <option value="">Any status</option>
          <option value="open">Open / Pending</option>
          <option value="in_progress">In Progress / Accepted</option>
          <option value="resolved">Resolved</option>
        </select>
        <label className="flex min-h-9 items-center gap-2 text-xs font-medium text-muted">
          <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} className="h-4 w-4 accent-brand" />
          Only mine
        </label>
      </div>

      {error && <p role="alert" className="mt-3 rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}
      {data === null && <p className="py-8 text-center text-sm text-muted">Loading...</p>}
      {data && data.items.length === 0 && !error && (
        <p className="mt-3 rounded-xl border border-dashed border-line py-8 text-center text-sm text-muted">
          {kind || status || mine ? "No requests match these filters." : "No requests yet. Use Need Help or Ask a Teammate when you are stuck."}
        </p>
      )}
      {data && data.items.length > 0 && (
        <ul className="mt-3 space-y-2">
          {data.items.map((r) => (
            <SupportRow key={r.id} r={r} onOpen={setOpen} />
          ))}
        </ul>
      )}

      {form && <SupportForm team={team} kind={form} onClose={() => setForm(null)} onSaved={(d, opts) => { changed(); if (!opts?.keepOpen) setForm(null); }} />}
      {open && <SupportDetail team={team} id={open} onClose={() => setOpen(null)} onChanged={changed} />}
    </section>
  );
}
