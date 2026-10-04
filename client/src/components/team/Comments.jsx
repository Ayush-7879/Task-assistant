import { useMemo, useRef, useState } from "react";
import { errorMessage } from "../../api/axios.js";
import { btnPrimary } from "./ui.jsx";

// Text of a comment with the @names that match a member picked out.
export function CommentText({ text, members }) {
  const norm = (s) => s.toLowerCase().replace(/\s+/g, "");
  const known = (token) => {
    const t = norm(token.slice(1)).replace(/[.\-_]+$/, "");
    return members.some((m) => norm(m.name) === t || norm(m.name.split(/\s+/)[0]) === t);
  };
  return (
    <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink">
      {text.split(/(@[\p{L}\p{N}_.-]+)/gu).map((part, i) =>
        part.startsWith("@") && known(part) ? (
          <span key={i} className="rounded bg-brand-soft px-1 font-medium text-brand-dark">{part}</span>
        ) : (
          <span key={i}>{part}</span>
        )
      )}
    </p>
  );
}

// A plain textarea that suggests team members after "@" and inserts the full name when one is picked.
export function MentionTextarea({ members, value, onChange, className = "", ...rest }) {
  const [query, setQuery] = useState(null);
  const ref = useRef(null);
  const suggestions = useMemo(() => {
    if (query === null) return [];
    const q = query.toLowerCase();
    return members.filter((m) => m.name.toLowerCase().replace(/\s+/g, "").startsWith(q) || m.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(q))).slice(0, 5);
  }, [query, members]);

  const change = (e) => {
    onChange(e);
    const before = e.target.value.slice(0, e.target.selectionStart);
    const m = before.match(/(?:^|\s)@([\p{L}\p{N}_.-]*)$/u);
    setQuery(m ? m[1] : null);
  };

  const pick = (m) => {
    const el = ref.current;
    const pos = el.selectionStart;
    const before = value.slice(0, pos).replace(/@([\p{L}\p{N}_.-]*)$/u, "");
    const tag = `@${m.name.replace(/\s+/g, "")} `;
    onChange({ target: { name: el.name, value: before + tag + value.slice(pos) } });
    setQuery(null);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(before.length + tag.length, before.length + tag.length);
    });
  };

  return (
    <div className="relative">
      <textarea ref={ref} value={value} onChange={change} className={className} {...rest} />
      {suggestions.length > 0 && (
        <ul role="listbox" className="absolute left-0 top-full z-20 mt-1 w-64 overflow-hidden rounded-lg border border-line bg-surface shadow-lg">
          {suggestions.map((m) => (
            <li key={m.userId}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(m)} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-canvas">
                <span className="truncate">{m.name}</span>
                <span className="font-mono text-[11px] text-muted">{m.profileId}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function CommentBox({ members, onSend, placeholder = "Write a comment. Type @ to mention someone.", label = "Comment" }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState(null); // text after an "@" being typed, or null
  const ref = useRef(null);

  const suggestions = useMemo(() => {
    if (query === null) return [];
    const q = query.toLowerCase();
    return members.filter((m) => m.name.toLowerCase().replace(/\s+/g, "").startsWith(q) || m.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(q))).slice(0, 5);
  }, [query, members]);

  const onChange = (e) => {
    setText(e.target.value);
    const before = e.target.value.slice(0, e.target.selectionStart);
    const m = before.match(/(?:^|\s)@([\p{L}\p{N}_.-]*)$/u);
    setQuery(m ? m[1] : null);
  };

  const pick = (m) => {
    const el = ref.current;
    const pos = el.selectionStart;
    const before = text.slice(0, pos).replace(/@([\p{L}\p{N}_.-]*)$/u, "");
    const tag = `@${m.name.replace(/\s+/g, "")} `;
    const next = before + tag + text.slice(pos);
    setText(next);
    setQuery(null);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(before.length + tag.length, before.length + tag.length);
    });
  };

  const send = async () => {
    if (!text.trim()) return;
    setBusy(true);
    setError("");
    try {
      await onSend(text.trim());
      setText("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative mt-3">
      <textarea
        ref={ref}
        value={text}
        onChange={onChange}
        onKeyDown={(e) => (e.ctrlKey || e.metaKey) && e.key === "Enter" && send()}
        rows={2}
        maxLength={1000}
        placeholder={placeholder}
        className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
      />
      {suggestions.length > 0 && (
        <ul role="listbox" className="absolute bottom-full left-0 z-10 mb-1 w-64 overflow-hidden rounded-lg border border-line bg-surface shadow-lg">
          {suggestions.map((m) => (
            <li key={m.userId}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(m)} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-canvas">
                <span className="truncate">{m.name}</span>
                <span className="font-mono text-[11px] text-muted">{m.profileId}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className="mt-1 text-xs text-high">{error}</p>}
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <span className="text-xs text-muted">{text.length}/1000</span>
        <button onClick={send} disabled={busy || !text.trim()} className={btnPrimary}>{busy ? "Sending..." : label}</button>
      </div>
    </div>
  );
}
