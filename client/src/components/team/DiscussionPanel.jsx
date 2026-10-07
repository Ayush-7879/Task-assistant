import { useCallback, useEffect, useState } from "react";
import api, { errorMessage } from "../../api/axios.js";
import Modal from "../Modal.jsx";
import { RoleBadge } from "../StatePill.jsx";
import { Confirm } from "./dialogs.jsx";
import { CommentBox, CommentText } from "./Comments.jsx";
import ChatPanel from "./ChatPanel.jsx";
import { btnGhost, btnPrimary, can, card, fmtWhen, inputCls } from "./ui.jsx";

const pill = "inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold";
const KIND = {
  question: { label: "Question", badge: "bg-medium-soft text-medium" },
  idea: { label: "Idea", badge: "bg-brand-soft text-brand-dark" },
  problem: { label: "Problem", badge: "bg-high-soft text-high" },
  discussion: { label: "Discussion", badge: "bg-office-soft text-office" },
};
const FILTERS = [["all", "All"], ["open", "Open"], ["resolved", "Resolved"], ["pinned", "Pinned"]];

const Pin = ({ className = "h-3.5 w-3.5" }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M14 3l7 7-3 1-3.5 3.5.5 4.5-1.5 1.5L9 15l-5 5-1-1 5-5-4.5-4.5L5 8l4.5.5L13 5z" />
  </svg>
);

const Who = ({ p }) => (
  <span className="inline-flex flex-wrap items-center gap-1.5">
    <b className="font-medium text-ink">{p?.name}</b>
    <RoleBadge role={p?.role} title={p?.title} />
  </span>
);

function NewDiscussion({ team, onSaved, onClose }) {
  const [form, setForm] = useState({ title: "", body: "", kind: "question" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (e) => setForm({ ...form, [e.target.name]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api.post(`/teams/${team.id}/discussions`, { title: form.title, body: form.body || null, kind: form.kind });
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };
  return (
    <Modal title="New discussion" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-medium">
          Type
          <select className={inputCls} name="kind" value={form.kind} onChange={set}>
            {Object.entries(KIND).map(([id, k]) => <option key={id} value={id}>{k.label}</option>)}
          </select>
        </label>
        <label className="block text-sm font-medium">
          Title
          <input className={inputCls} name="title" value={form.title} onChange={set} required maxLength={140} autoFocus placeholder="Ask a question, share an idea or a problem" />
        </label>
        <label className="block text-sm font-medium">
          Details <span className="font-normal text-muted">(type @ and a name to mention someone)</span>
          <textarea className={inputCls} name="body" rows={4} value={form.body} onChange={set} maxLength={3000} />
        </label>
        {error && <p role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}
        <div className="flex gap-2 sm:justify-end">
          <button type="button" onClick={onClose} className={`${btnGhost} flex-1 sm:flex-none`}>Cancel</button>
          <button type="submit" disabled={busy || !form.title.trim()} className={`${btnPrimary} flex-1 sm:flex-none`}>{busy ? "Posting..." : "Post"}</button>
        </div>
      </form>
    </Modal>
  );
}

function DiscussionDetail({ team, id, onClose, onChanged }) {
  const me = team.members.find((m) => m.isMe);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    try {
      setData((await api.get(`/teams/${team.id}/discussions/${id}`)).data);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [team.id, id]);
  useEffect(() => { load(); }, [load]);

  const change = async (body) => {
    setBusy("change");
    setError("");
    try {
      await api.put(`/teams/${team.id}/discussions/${id}`, body);
      await load();
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy("");
    }
  };

  const reply = async (text) => {
    const { data: r } = await api.post(`/teams/${team.id}/discussions/${id}/replies`, { text });
    setData((d) => ({ ...d, discussion: { ...d.discussion, replies: d.discussion.replies + 1 }, replies: [...d.replies, r] }));
    onChanged();
  };

  const remove = async () => {
    setBusy("delete");
    try {
      await api.delete(`/teams/${team.id}/discussions/${id}`);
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
      <Modal title="Discussion" onClose={onClose} wide>
        {error ? <p role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p> : <p className="py-10 text-center text-muted">Loading...</p>}
      </Modal>
    );
  }
  const d = data.discussion;
  const mine = d.author?.id === me.userId;
  const mod = can.manageEvents(me.role); // Leader or Manager
  const k = KIND[d.kind] || KIND.discussion;

  return (
    <Modal title="Discussion" onClose={onClose} wide>
      <div className="space-y-4">
        <div>
          <h2 className="flex items-start gap-2 break-words text-lg font-semibold text-ink">
            {d.pinned && <span className="mt-1 text-brand" title="Pinned"><Pin className="h-4 w-4" /></span>}
            {d.title}
          </h2>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
            <span className={`${pill} ${k.badge}`}>{k.label}</span>
            {d.resolved && <span className={`${pill} bg-low-soft text-low`}>Resolved</span>}
            <Who p={d.author} />
            <span>{fmtWhen(d.createdAt)}</span>
          </div>
        </div>

        {error && <p role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}
        {d.body && <CommentText text={d.body} members={team.members} />}

        <div className="flex flex-wrap gap-2">
          {(mine || mod) && (
            <button onClick={() => change({ resolved: !d.resolved })} disabled={Boolean(busy)} className={btnGhost}>{d.resolved ? "Reopen" : "Mark as resolved"}</button>
          )}
          {mod && <button onClick={() => change({ pinned: !d.pinned })} disabled={Boolean(busy)} className={btnGhost}>{d.pinned ? "Unpin" : "Pin to top"}</button>}
          {(mine || mod) && <button onClick={() => setDeleting(true)} className="min-h-10 rounded-lg border border-high/40 px-4 py-2 text-sm font-medium text-high hover:bg-high-soft">Delete</button>}
        </div>

        <section aria-label="Replies">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Replies ({data.replies.length})</h3>
          {data.replies.length === 0 ? (
            <p className="mt-2 text-sm text-muted">No replies yet. Be the first to answer.</p>
          ) : (
            <ul className="mt-2 space-y-3">
              {data.replies.map((r) => (
                <li key={r.id} className="rounded-xl bg-canvas px-3 py-2">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
                    <Who p={r.author} />
                    <span>{fmtWhen(r.createdAt)}</span>
                  </div>
                  <CommentText text={r.text} members={team.members} />
                </li>
              ))}
            </ul>
          )}
          <CommentBox members={team.members} onSend={reply} placeholder="Write a reply. Type @ to mention someone." label="Reply" />
        </section>
      </div>
      {deleting && <Confirm title="Delete discussion?" text={`"${d.title}" and its replies will be deleted.`} action="Delete" busy={busy === "delete"} onYes={remove} onClose={() => setDeleting(false)} />}
    </Modal>
  );
}

// The older topic board (questions, ideas, problems with replies). Its topics are still here, under "Topics".
function ThreadBoard({ team, version, onChanged }) {
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  const load = useCallback(async () => {
    try {
      const params = { filter };
      if (query) params.q = query;
      setData((await api.get(`/teams/${team.id}/discussions`, { params })).data);
      setError("");
    } catch (err) {
      setError(errorMessage(err));
      setData((d) => d ?? { total: 0, open: 0, items: [] });
    }
  }, [team.id, filter, query]);
  useEffect(() => { load(); }, [load, version]);
  const changed = () => { load(); onChanged(); };

  return (
    <section className={card} aria-label="Project discussion">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">Team discussion {data && <span className="font-normal text-muted">({data.total})</span>}</h2>
        <button onClick={() => setCreating(true)} className={btnPrimary}>+ New discussion</button>
      </div>
      <p className="mt-1 text-xs text-muted">Ask questions, share ideas and talk through problems. A Leader or Manager can pin important topics.</p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <div className="flex gap-2" role="group" aria-label="Show">
          {FILTERS.map(([id, label]) => (
            <button key={id} onClick={() => setFilter(id)} aria-pressed={filter === id} className={`min-h-9 rounded-full px-3 text-xs font-medium ${filter === id ? "bg-brand text-on-brand" : "border border-line bg-surface text-muted hover:bg-canvas"}`}>{label}</button>
          ))}
        </div>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search discussions" aria-label="Search discussions" className="min-h-9 min-w-0 flex-1 basis-40 rounded-lg border border-line bg-surface px-3 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20" />
      </div>

      {error && <p role="alert" className="mt-3 rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}
      {data === null && <p className="py-8 text-center text-sm text-muted">Loading...</p>}
      {data && data.items.length === 0 && !error && (
        <p className="mt-3 rounded-xl border border-dashed border-line py-8 text-center text-sm text-muted">
          {filter !== "all" || query ? "Nothing matches." : "No discussions yet. Start one with a question or an idea."}
        </p>
      )}
      {data && data.items.length > 0 && (
        <ul className="mt-3 space-y-2">
          {data.items.map((d) => {
            const k = KIND[d.kind] || KIND.discussion;
            return (
              <li key={d.id}>
                <button onClick={() => setOpen(d.id)} className={`w-full rounded-xl border bg-surface p-3 text-left shadow-sm transition hover:shadow-md ${d.pinned ? "border-gold/60" : "border-line"}`}>
                  <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
                    <p className="flex min-w-0 flex-1 basis-48 items-start gap-1.5 break-words text-sm font-medium text-ink">
                      {d.pinned && <span className="mt-0.5 text-brand" title="Pinned"><Pin /></span>}
                      {d.title}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`${pill} ${k.badge}`}>{k.label}</span>
                      {d.resolved && <span className={`${pill} bg-low-soft text-low`}>Resolved</span>}
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                    <Who p={d.author} />
                    <span>{d.replies} {d.replies === 1 ? "reply" : "replies"}</span>
                    <span>Active {fmtWhen(d.lastActivityAt)}</span>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {creating && <NewDiscussion team={team} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); changed(); }} />}
      {open && <DiscussionDetail team={team} id={open} onClose={() => setOpen(null)} onChanged={changed} />}
    </section>
  );
}

const VIEWS = [["chat", "Chat"], ["topics", "Topics"]];

// The Discussion section: team chat with channels, and the older topic board next to it.
export default function DiscussionPanel({ team, version, onChanged }) {
  const [view, setView] = useState("chat");
  return (
    <div className="space-y-3">
      <div className="flex gap-1 rounded-lg border border-line bg-surface p-1 shadow-sm sm:w-fit" role="tablist" aria-label="Discussion view">
        {VIEWS.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={view === id} onClick={() => setView(id)} className={`min-h-9 flex-1 rounded-md px-4 text-sm font-medium sm:flex-none ${view === id ? "bg-brand text-on-brand" : "text-muted hover:bg-canvas"}`}>{label}</button>
        ))}
      </div>
      {view === "chat" ? <ChatPanel team={team} onChanged={onChanged} /> : <ThreadBoard team={team} version={version} onChanged={onChanged} />}
    </div>
  );
}
