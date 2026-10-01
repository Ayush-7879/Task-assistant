import { useEffect, useRef, useState } from "react";
import api, { errorMessage } from "../../api/axios.js";
import Avatar from "../Avatar.jsx";
import { RoleBadge } from "../StatePill.jsx";
import { CommentText } from "./Comments.jsx";
import { fmtSize } from "./files.js";
import { StatusBadge, btnGhost, btnPrimary } from "./ui.jsx";

export const EMOJIS = ["👍", "❤️", "😂", "🎉", "👀", "✅"];

export const timeOf = (iso) => new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date(iso));
export const dayLabel = (iso) => {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86400000);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" }).format(d);
};

const kindOf = (mime) => (mime.startsWith("image/") ? "IMG" : mime === "application/pdf" ? "PDF" : mime.includes("sheet") || mime.includes("excel") || mime === "text/csv" ? "XLS" : mime.includes("presentation") || mime.includes("powerpoint") ? "PPT" : mime.includes("word") ? "DOC" : mime === "application/zip" ? "ZIP" : "TXT");

// One file inside a message: image preview when it is a picture, otherwise a small card. Open and Download both fetch with the login token.
function FileCard({ base, f }) {
  const [src, setSrc] = useState(null);
  const [error, setError] = useState("");
  const isImage = f.mime.startsWith("image/");

  useEffect(() => {
    if (!isImage) return undefined;
    let url;
    let gone = false;
    api.get(`${base}/${f.id}`, { responseType: "blob" })
      .then(({ data }) => {
        if (gone) return;
        url = URL.createObjectURL(data);
        setSrc(url);
      })
      .catch(() => {});
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [base, f.id, isImage]);

  const fetchBlob = async () => (await api.get(`${base}/${f.id}`, { responseType: "blob" })).data;
  const open = async () => {
    const w = window.open("", "_blank"); // opened first so the browser does not block it
    try {
      const url = URL.createObjectURL(await fetchBlob());
      if (w) w.location.href = url;
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      w?.close();
      setError(errorMessage(err));
    }
  };
  const download = async () => {
    try {
      const url = URL.createObjectURL(await fetchBlob());
      const a = document.createElement("a");
      a.href = url;
      a.download = f.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <div className="mt-2 max-w-sm overflow-hidden rounded-xl border border-line bg-surface">
      {isImage && src && <button onClick={open} className="block w-full bg-canvas" aria-label={`Open ${f.name}`}><img src={src} alt={f.name} className="max-h-48 w-full object-contain" /></button>}
      <div className="flex items-center gap-3 px-3 py-2">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-[11px] font-bold text-brand-dark" aria-hidden="true">{kindOf(f.mime)}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-ink" title={f.name}>{f.name}</p>
          <p className="text-xs text-muted">{kindOf(f.mime)} - {fmtSize(f.size)}</p>
        </div>
        <div className="flex shrink-0 gap-1">
          <button onClick={open} className="min-h-8 rounded-md px-2 text-xs font-medium text-brand hover:bg-canvas">Open</button>
          <button onClick={download} className="min-h-8 rounded-md px-2 text-xs font-medium text-brand hover:bg-canvas">Download</button>
        </div>
      </div>
      {error && <p role="alert" className="px-3 pb-2 text-xs text-high">{error}</p>}
    </div>
  );
}

const act = "min-h-8 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium text-muted hover:bg-canvas hover:text-ink";

// A message in the channel. Actions show on hover (desktop) or when the message is tapped (phone).
export default function ChatMessage({
  team, m, me, compact, active, onActive, filesBase, readOnly, flash,
  onReply, onReact, onEdit, onDelete, onPin, onTask, onJump,
}) {
  const [picker, setPicker] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ref = useRef(null);
  const mine = m.author.id === me.userId;
  const mod = me.role === "leader" || me.role === "manager";
  const mentionsMe = m.mentions.includes(me.userId);

  useEffect(() => {
    if (flash) ref.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [flash]);

  if (m.deleted) {
    return (
      <div ref={ref} id={`msg-${m.id}`} className="px-4 py-1 text-xs italic text-muted sm:pl-[68px]">This message was deleted.</div>
    );
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(m.text);
    } catch {
      const t = document.createElement("textarea");
      t.value = m.text;
      document.body.appendChild(t);
      t.select();
      document.execCommand("copy");
      t.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const save = async () => {
    const text = draft.trim();
    if (!text || text === m.text) return setEditing(false);
    setBusy(true);
    setError("");
    try {
      await onEdit(m, text);
      setEditing(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      ref={ref}
      id={`msg-${m.id}`}
      onClick={() => !readOnly && onActive(active ? null : m.id)}
      className={`group relative px-3 transition-colors hover:bg-canvas/60 sm:px-4 ${compact ? "py-0.5" : "pt-3 pb-0.5"} ${active ? "bg-canvas/60" : ""} ${flash ? "bg-brand-soft" : ""}`}
    >
      <div className="flex gap-3">
        <div className="w-9 shrink-0">{!compact && <Avatar user={{ name: m.author.name }} className="h-9 w-9 text-xs" />}</div>
        <div className="min-w-0 flex-1">
          {!compact && (
            <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="text-sm font-semibold text-ink">{m.author.name}</span>
              <RoleBadge role={m.author.role} title={m.author.title} />
              <span className="text-xs text-muted" title={new Date(m.createdAt).toLocaleString()}>{timeOf(m.createdAt)}</span>
              {m.pinned && <span className="text-xs font-medium text-brand">Pinned</span>}
            </p>
          )}

          {m.replyTo && (
            <button
              onClick={(e) => { e.stopPropagation(); m.replyTo.gone ? null : onJump?.(m.replyTo.id); }}
              className="mt-1 flex w-full max-w-md items-start gap-2 rounded-lg border-l-2 border-gold bg-canvas px-2.5 py-1 text-left text-xs text-muted"
            >
              <span className="min-w-0 truncate">
                {m.replyTo.gone ? <i>Original message was deleted</i> : <><b className="font-semibold text-ink">{m.replyTo.author}</b> {m.replyTo.text}</>}
              </span>
            </button>
          )}

          {editing ? (
            <div className="mt-1" onClick={(e) => e.stopPropagation()}>
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setEditing(false);
                  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); save(); }
                }}
                autoFocus
                rows={2}
                maxLength={2000}
                aria-label="Edit message"
                className="w-full resize-none rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
              />
              {error && <p role="alert" className="mt-1 text-xs text-high">{error}</p>}
              <div className="mt-1 flex gap-2">
                <button onClick={save} disabled={busy || !draft.trim()} className={`${btnPrimary} min-h-8 px-3 py-1 text-xs`}>{busy ? "Saving..." : "Save"}</button>
                <button onClick={() => setEditing(false)} className={`${btnGhost} min-h-8 px-3 py-1 text-xs`}>Cancel</button>
                <span className="self-center text-xs text-muted">Esc to cancel, Enter to save</span>
              </div>
            </div>
          ) : (
            <>
              {m.text && (
                <div className={mentionsMe ? "mt-0.5 rounded-lg border-l-2 border-brand bg-brand-soft/50 px-2 py-0.5" : ""}>
                  <CommentText text={m.text} members={team.members} />
                  {m.edited && <span className="text-[11px] text-muted"> (edited)</span>}
                </div>
              )}
              {m.files.map((f) => <FileCard key={f.id} base={`${filesBase}/${m.id}/attachments`} f={f} />)}
            </>
          )}

          {m.task && (
            <p className="mt-1.5 inline-flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs text-muted">
              Task created: <b className="font-semibold text-ink">{m.task.title}</b> <StatusBadge status={m.task.status} />
            </p>
          )}

          {m.reactions.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1.5" onClick={(e) => e.stopPropagation()}>
              {m.reactions.map((r) => (
                <button
                  key={r.emoji}
                  onClick={() => !readOnly && onReact(m, r.emoji)}
                  title={r.by.join(", ")}
                  aria-pressed={r.mine}
                  className={`inline-flex min-h-7 items-center gap-1 rounded-full border px-2 text-xs ${r.mine ? "border-brand bg-brand-soft text-brand-dark" : "border-line bg-surface text-muted hover:bg-canvas"}`}
                >
                  <span>{r.emoji}</span><span className="font-semibold">{r.count}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {!readOnly && !editing && (
        <div
          onClick={(e) => e.stopPropagation()}
          className={`absolute right-2 -top-3 z-10 flex-wrap items-center gap-0.5 rounded-lg border border-line bg-surface p-0.5 shadow-md ${active || picker ? "flex" : "hidden group-hover:flex"}`}
          role="toolbar"
          aria-label="Message actions"
        >
          {picker ? (
            <>
              {EMOJIS.map((e) => (
                <button key={e} onClick={() => { setPicker(false); onReact(m, e); }} className="min-h-8 min-w-8 rounded-md text-base hover:bg-canvas" aria-label={`React ${e}`}>{e}</button>
              ))}
              <button onClick={() => setPicker(false)} className={act}>Close</button>
            </>
          ) : (
            <>
              <button onClick={() => setPicker(true)} className={act}>React</button>
              <button onClick={() => onReply(m)} className={act}>Reply</button>
              {m.text && <button onClick={copy} className={act}>{copied ? "Copied" : "Copy"}</button>}
              {(mod || mine) && <button onClick={() => onPin(m)} className={act}>{m.pinned ? "Unpin" : "Pin"}</button>}
              <button onClick={() => onTask(m)} className={`${act} text-brand`}>Create Task</button>
              {mine && m.text && <button onClick={() => { setDraft(m.text); setEditing(true); }} className={act}>Edit</button>}
              {(mine || mod) && <button onClick={() => onDelete(m)} className={`${act} hover:text-high`}>Delete</button>}
            </>
          )}
        </div>
      )}
    </div>
  );
}
