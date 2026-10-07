import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import api, { errorMessage } from "../../api/axios.js";
import { Confirm } from "./dialogs.jsx";
import ChatMessage, { dayLabel } from "./ChatMessage.jsx";
import ChatTaskModal from "./ChatTaskModal.jsx";
import ChatAI from "./ChatAI.jsx";
import { checkFile, fmtSize, readFileAsBase64 } from "./files.js";
import { btnGhost } from "./ui.jsx";

// Same three channels as the server (server/src/models/TeamMessage.js). Shown at once, before the server has answered.
const CHANNELS = [
  { key: "hub", name: "Project Hub", description: "Everyday talk, code, APIs, bugs and updates", canPost: true, unread: 0 },
  { key: "help", name: "Help", description: "Ask for help and answer questions", canPost: true, unread: 0 },
  { key: "announcements", name: "Announcements", description: "Important news. Only a Leader or Manager posts here", canPost: true, unread: 0 },
];
const POLL_MS = 4000;

const Icon = ({ d, className = "h-4 w-4" }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
const ICON = {
  search: "M11 19a8 8 0 100-16 8 8 0 000 16zM21 21l-4.3-4.3",
  clip: "M21 11l-8.5 8.5a5 5 0 01-7-7L14 4a3.5 3.5 0 015 5l-8.5 8.5a2 2 0 01-3-3L15 7",
  send: "M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z",
  pin: "M12 17v5M9 3h6l-1 7 3 3H7l3-3-1-7z",
  x: "M18 6L6 18M6 6l12 12",
};

const Dots = () => (
  <span className="inline-flex gap-0.5" aria-hidden="true">
    {[0, 150, 300].map((d) => <span key={d} className="h-1 w-1 animate-bounce rounded-full bg-muted" style={{ animationDelay: `${d}ms` }} />)}
  </span>
);

const typingText = (names) => (names.length === 1 ? `${names[0]} is typing` : names.length === 2 ? `${names[0]} and ${names[1]} are typing` : "Several people are typing");

// ---- The box at the bottom: text, @mentions, a file, and the reply you are writing ------------

function Composer({ team, channel, canPost, reply, onCancelReply, onSend, onTyping }) {
  const [text, setText] = useState("");
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState(null);
  const ref = useRef(null);

  const suggestions = useMemo(() => {
    if (query === null) return [];
    const q = query.toLowerCase();
    return team.members.filter((m) => m.name.toLowerCase().replace(/\s+/g, "").startsWith(q) || m.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(q))).slice(0, 5);
  }, [query, team.members]);

  useEffect(() => {
    if (reply) ref.current?.focus();
  }, [reply]);

  const grow = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  };

  const change = (e) => {
    setText(e.target.value);
    const before = e.target.value.slice(0, e.target.selectionStart);
    const m = before.match(/(?:^|\s)@([\p{L}\p{N}_.-]*)$/u);
    setQuery(m ? m[1] : null);
    if (e.target.value.trim()) onTyping();
    grow();
  };

  const pick = (m) => {
    const el = ref.current;
    const pos = el.selectionStart;
    const before = text.slice(0, pos).replace(/@([\p{L}\p{N}_.-]*)$/u, "");
    const tag = `@${m.name.replace(/\s+/g, "")} `;
    setText(before + tag + text.slice(pos));
    setQuery(null);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(before.length + tag.length, before.length + tag.length);
    });
  };

  const choose = (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    const bad = checkFile(f);
    if (bad) return setError(bad);
    setError("");
    setFile(f);
  };

  const send = async () => {
    if ((!text.trim() && !file) || busy) return;
    setBusy(true);
    setError("");
    try {
      await onSend({ text: text.trim(), file });
      setText("");
      setFile(null);
      setQuery(null);
      requestAnimationFrame(grow);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (!canPost) {
    return <p className="border-t border-line bg-canvas/50 px-4 py-3 text-center text-sm text-muted">Only a Leader or Manager can post in #{channel}. You can still react and reply in other channels.</p>;
  }

  return (
    <div className="relative border-t border-line bg-surface p-3">
      {reply && (
        <div className="mb-2 flex items-start gap-2 rounded-lg border-l-2 border-gold bg-canvas px-3 py-1.5 text-xs text-muted">
          <span className="min-w-0 flex-1 truncate">Replying to <b className="font-semibold text-ink">{reply.author.name}</b>: {reply.text || "a file"}</span>
          <button onClick={onCancelReply} aria-label="Cancel reply" className="shrink-0 text-muted hover:text-ink"><Icon d={ICON.x} className="h-3.5 w-3.5" /></button>
        </div>
      )}
      {file && (
        <div className="mb-2 flex items-center gap-2 rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs text-ink">
          <Icon d={ICON.clip} className="h-3.5 w-3.5 text-muted" />
          <span className="min-w-0 flex-1 truncate">{file.name} <span className="text-muted">({fmtSize(file.size)})</span></span>
          <button onClick={() => setFile(null)} aria-label="Remove file" className="text-muted hover:text-high"><Icon d={ICON.x} className="h-3.5 w-3.5" /></button>
        </div>
      )}
      {error && <p role="alert" className="mb-2 rounded-lg bg-high-soft px-3 py-1.5 text-xs text-high">{error}</p>}

      {suggestions.length > 0 && (
        <ul className="absolute bottom-full left-3 right-3 z-20 mb-1 overflow-hidden rounded-xl border border-line bg-surface shadow-lg sm:right-auto sm:w-64" role="listbox" aria-label="Mention a member">
          {suggestions.map((m) => (
            <li key={m.userId}>
              <button onMouseDown={(e) => { e.preventDefault(); pick(m); }} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm text-ink hover:bg-canvas">
                <span className="truncate">{m.name}</span><span className="font-mono text-[11px] text-muted">{m.profileId}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex items-end gap-2">
        <label className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-line bg-surface text-muted hover:bg-canvas hover:text-ink" title="Attach a file (PDF, image, document)">
          <Icon d={ICON.clip} className="h-[18px] w-[18px]" />
          <span className="sr-only">Attach a file</span>
          <input type="file" onChange={choose} className="sr-only" />
        </label>
        <textarea
          ref={ref}
          value={text}
          onChange={change}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              if (suggestions.length) { e.preventDefault(); pick(suggestions[0]); } else { e.preventDefault(); send(); }
            }
            if (e.key === "Escape") { setQuery(null); if (reply) onCancelReply(); }
          }}
          rows={1}
          maxLength={2000}
          placeholder={`Message #${channel}. Type @ to mention someone.`}
          aria-label={`Message #${channel}`}
          className="max-h-36 min-h-10 min-w-0 flex-1 resize-none rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
        />
        <button onClick={send} disabled={busy || (!text.trim() && !file)} className="flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-brand px-3 text-sm font-medium text-on-brand hover:bg-brand-dark disabled:opacity-50" aria-label="Send message">
          <Icon d={ICON.send} className="h-4 w-4" /><span className="hidden sm:inline">{busy ? "Sending..." : "Send"}</span>
        </button>
      </div>
      <p className="mt-1 hidden text-[11px] text-muted sm:block">Enter to send, Shift+Enter for a new line.</p>
    </div>
  );
}

// ---- The chat -----------------------------------------------------------------------------------

export default function ChatPanel({ team, onChanged }) {
  const me = team.members.find((m) => m.isMe);
  const [channel, setChannel] = useState("hub");
  const [channels, setChannels] = useState(CHANNELS);
  const [online, setOnline] = useState([]);
  const [messages, setMessages] = useState([]);
  const [pins, setPins] = useState([]);
  const [typing, setTyping] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reply, setReply] = useState(null);
  const [active, setActive] = useState(null);
  const [flash, setFlash] = useState(null);
  const [pinsOpen, setPinsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [q, setQ] = useState("");
  const [results, setResults] = useState(null);
  const [taskFor, setTaskFor] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [newCount, setNewCount] = useState(0);

  const base = `/teams/${team.id}/chat`;
  const chRef = useRef(channel);
  chRef.current = channel;
  const sinceRef = useRef(null);
  const stickRef = useRef(true);
  const listRef = useRef(null);
  const lastIdRef = useRef(null);
  const typedAt = useRef(0);
  const keepScroll = useRef(null);
  const searching = results !== null || q.trim().length >= 2;

  const current = channels.find((c) => c.key === channel) || channels[0];
  const scrollBottom = useCallback((behavior = "auto") => {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior });
    setNewCount(0);
  }, []);

  const merge = useCallback((incoming) => {
    setMessages((prev) => {
      const map = new Map(prev.map((m) => [m.id, m]));
      incoming.forEach((m) => map.set(m.id, m));
      return [...map.values()].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    });
  }, []);

  const next = (data) => { sinceRef.current = new Date(Date.parse(data.serverTime) - 3000).toISOString(); };

  const loadChannels = useCallback(async () => {
    try {
      const { data } = await api.get(`${base}/channels`);
      setChannels(data.channels);
      setOnline(data.online);
    } catch {
      /* the list keeps what it had */
    }
  }, [base]);
  useEffect(() => {
    loadChannels();
    const t = setInterval(() => !document.hidden && loadChannels(), 8000);
    return () => clearInterval(t);
  }, [loadChannels]);

  // Open a channel: its latest messages, marked as read.
  useEffect(() => {
    let dead = false;
    setLoading(true);
    setError("");
    setMessages([]);
    setPins([]);
    setTyping([]);
    setReply(null);
    setActive(null);
    setQ("");
    setResults(null);
    setSearchOpen(false);
    sinceRef.current = null;
    lastIdRef.current = null;
    stickRef.current = true;
    api.get(`${base}/${channel}/messages`, { params: { read: "1" } })
      .then(({ data }) => {
        if (dead) return;
        setMessages(data.messages);
        setPins(data.pins || []);
        setHasMore(data.hasMore);
        setTyping(data.typing);
        setOnline(data.online);
        next(data);
        setLoading(false);
        loadChannels();
      })
      .catch((err) => {
        if (dead) return;
        setError(errorMessage(err));
        setLoading(false);
      });
    return () => { dead = true; };
  }, [base, channel, loadChannels]);

  // New and changed messages, typing and who is online, every few seconds while the page is visible.
  useEffect(() => {
    const t = setInterval(async () => {
      if (document.hidden || searching || !sinceRef.current) return;
      const ch = chRef.current;
      try {
        const { data } = await api.get(`${base}/${ch}/messages`, { params: { since: sinceRef.current, read: "1" } });
        if (chRef.current !== ch) return;
        if (data.messages.length) merge(data.messages);
        setPins(data.pins || []);
        setTyping(data.typing);
        setOnline(data.online);
        next(data);
        setError("");
      } catch (err) {
        if (err?.response?.status === 404) setError(errorMessage(err));
      }
    }, POLL_MS);
    return () => clearInterval(t);
  }, [base, merge, searching]);

  // Search inside this channel.
  useEffect(() => {
    const text = q.trim();
    if (text.length < 2) { setResults(null); return undefined; }
    let dead = false;
    const t = setTimeout(() => {
      api.get(`${base}/${channel}/messages`, { params: { q: text } })
        .then(({ data }) => !dead && setResults(data.messages))
        .catch((err) => !dead && setError(errorMessage(err)));
    }, 300);
    return () => { dead = true; clearTimeout(t); };
  }, [q, base, channel]);

  // Stay at the newest message, unless the person scrolled up to read; then offer a button.
  useEffect(() => {
    const last = messages[messages.length - 1];
    if (!last) return;
    if (keepScroll.current !== null) {
      const el = listRef.current;
      if (el) el.scrollTop = el.scrollHeight - keepScroll.current;
      keepScroll.current = null;
      return;
    }
    if (last.id === lastIdRef.current) return;
    const first = lastIdRef.current === null;
    lastIdRef.current = last.id;
    if (first || stickRef.current || last.author.id === me.userId) requestAnimationFrame(() => scrollBottom(first ? "auto" : "smooth"));
    else setNewCount((c) => c + 1);
  }, [messages, me.userId, scrollBottom]);

  const onScroll = (e) => {
    const el = e.currentTarget;
    stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (stickRef.current) setNewCount(0);
  };

  const loadEarlier = async () => {
    try {
      const { data } = await api.get(`${base}/${channel}/messages`, { params: { before: messages[0].createdAt } });
      keepScroll.current = listRef.current.scrollHeight - listRef.current.scrollTop;
      setHasMore(data.hasMore);
      merge(data.messages);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const onTyping = () => {
    if (Date.now() - typedAt.current < 2500) return;
    typedAt.current = Date.now();
    api.post(`${base}/${channel}/typing`).catch(() => {});
  };

  const send = async ({ text, file }) => {
    const body = { text, replyTo: reply?.id || null };
    if (file) body.file = { name: file.name, data: await readFileAsBase64(file) };
    const { data } = await api.post(`${base}/${channel}/messages`, body, { timeout: 60000 });
    stickRef.current = true;
    merge([data]);
    setReply(null);
    loadChannels();
  };

  const replaceIn = (m) => {
    merge([m]);
    setResults((r) => r && r.map((x) => (x.id === m.id ? m : x)));
  };
  const run = async (fn) => {
    setError("");
    try {
      return await fn();
    } catch (err) {
      setError(errorMessage(err));
      return null;
    }
  };
  const react = (m, emoji) => run(async () => replaceIn((await api.post(`${base}/messages/${m.id}/react`, { emoji })).data));
  const edit = async (m, text) => replaceIn((await api.put(`${base}/messages/${m.id}`, { text })).data);
  const pin = (m) => run(async () => {
    const { data } = await api.post(`${base}/messages/${m.id}/pin`, { pinned: !m.pinned });
    replaceIn(data);
    setPins((p) => (data.pinned ? [data, ...p.filter((x) => x.id !== data.id)] : p.filter((x) => x.id !== data.id)));
  });
  const remove = async () => {
    const m = deleting;
    await run(async () => {
      replaceIn((await api.delete(`${base}/messages/${m.id}`)).data);
      setPins((p) => p.filter((x) => x.id !== m.id));
      if (reply?.id === m.id) setReply(null);
    });
    setDeleting(null);
  };
  const jump = (id) => {
    if (!messages.some((m) => m.id === id)) return;
    setFlash(id);
    setTimeout(() => setFlash(null), 1800);
  };

  const names = team.members;
  const onlineSet = new Set(online);
  const people = [...names].sort((a, b) => (onlineSet.has(b.userId) - onlineSet.has(a.userId)) || a.name.localeCompare(b.name));
  const list = results ?? messages;
  const readOnly = results !== null;

  const rows = [];
  list.forEach((m, i) => {
    const prev = list[i - 1];
    const newDay = !prev || new Date(prev.createdAt).toDateString() !== new Date(m.createdAt).toDateString();
    if (newDay && !readOnly) rows.push(<div key={`d-${m.id}`} className="flex justify-center pt-3"><span className="rounded-full border border-line bg-surface px-3 py-0.5 text-[11px] font-medium text-muted shadow-sm">{dayLabel(m.createdAt)}</span></div>);
    const compact = !readOnly && !newDay && !m.deleted && !prev.deleted && prev.author.id === m.author.id && !m.replyTo && new Date(m.createdAt) - new Date(prev.createdAt) < 5 * 60000;
    rows.push(
      <ChatMessage
        key={m.id}
        team={team}
        m={m}
        me={me}
        compact={compact}
        active={active === m.id}
        onActive={setActive}
        filesBase={`${base}/messages`}
        readOnly={readOnly}
        flash={flash === m.id}
        onReply={(x) => { setReply(x); setActive(null); }}
        onReact={react}
        onEdit={edit}
        onDelete={setDeleting}
        onPin={pin}
        onTask={setTaskFor}
        onJump={jump}
      />
    );
  });

  return (
    <section aria-label="Project chat" className="overflow-hidden rounded-xl border border-line bg-surface shadow-sm md:grid md:grid-cols-[14rem_minmax(0,1fr)]">
      {/* Channels (a scrolling strip on phones) and members */}
      <aside className="border-b border-line bg-canvas/50 md:flex md:h-[calc(100dvh-13rem)] md:max-h-[48rem] md:min-h-[30rem] md:flex-col md:overflow-y-auto md:border-b-0 md:border-r" aria-label="Channels">
        <p className="hidden px-4 pt-4 text-[11px] font-semibold uppercase tracking-wide text-muted md:block">Channels</p>
        <nav className="scroll-hide flex gap-1.5 overflow-x-auto p-2 md:flex-col md:gap-0.5 md:overflow-visible md:px-2 md:pb-3 md:pt-2" role="tablist" aria-label="Channels">
          {channels.map((c) => {
            const unread = c.key === channel ? 0 : c.unread;
            const on = c.key === channel;
            return (
              <button
                key={c.key}
                role="tab"
                aria-selected={on}
                onClick={() => setChannel(c.key)}
                className={`flex min-h-10 shrink-0 items-center justify-between gap-2 rounded-lg px-3 text-sm transition-colors ${on ? "bg-brand font-semibold text-on-brand" : "text-muted hover:bg-surface hover:text-ink"} ${unread ? "font-semibold text-ink" : ""}`}
              >
                <span className="truncate"><span className="opacity-60">#</span> {c.name}</span>
                {unread > 0 && <span className="min-w-5 rounded-full bg-brand px-1.5 py-0.5 text-center text-[11px] font-bold leading-none text-on-brand" aria-label={`${unread} unread`}>{unread > 99 ? "99+" : unread}</span>}
              </button>
            );
          })}
        </nav>
        <div className="hidden min-h-0 flex-1 border-t border-line px-4 py-3 md:block">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Members ({names.length})</p>
          <ul className="mt-2 space-y-1.5">
            {people.map((m) => (
              <li key={m.userId} className="flex items-center gap-2 text-sm text-ink">
                <span className={`h-2 w-2 shrink-0 rounded-full ${onlineSet.has(m.userId) || m.isMe ? "bg-low" : "bg-line-strong"}`} aria-hidden="true" />
                <span className="truncate">{m.name}{m.isMe ? " (you)" : ""}</span>
                <span className="sr-only">{onlineSet.has(m.userId) || m.isMe ? "online" : "offline"}</span>
              </li>
            ))}
          </ul>
        </div>
      </aside>

      {/* The conversation */}
      <div className="flex h-[calc(100dvh-13rem)] max-h-[48rem] min-h-[30rem] min-w-0 flex-col">
        <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-3 py-2.5 sm:px-4">
          <div className="min-w-0 flex-1 basis-44">
            <h2 className="truncate text-base font-semibold text-ink"><span className="text-muted">#</span> {current.name}</h2>
            <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
              <span>{names.length} {names.length === 1 ? "member" : "members"}</span>
              <span className="inline-flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-low" aria-hidden="true" />{Math.max(online.length, 1)} online</span>
              <span className="hidden truncate sm:inline">{current.description}</span>
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button onClick={() => setSearchOpen((o) => !o)} aria-pressed={searchOpen} aria-label="Search messages" title="Search messages" className={`${btnGhost} flex h-10 w-10 items-center justify-center px-0 py-0 ${searchOpen ? "bg-canvas" : ""}`}><Icon d={ICON.search} /></button>
            <button onClick={() => setPinsOpen((o) => !o)} aria-pressed={pinsOpen} title="Pinned messages" className={`${btnGhost} flex h-10 items-center gap-1.5 px-3 py-0 text-xs ${pinsOpen ? "bg-canvas" : ""}`}><Icon d={ICON.pin} className="h-3.5 w-3.5" />{pins.length}<span className="sr-only"> pinned</span></button>
            <button onClick={() => setAiOpen(true)} className="flex h-10 items-center gap-1 rounded-lg bg-brand-soft px-3 text-sm font-semibold text-brand-dark hover:opacity-90">✨ AI</button>
          </div>
        </header>

        {searchOpen && (
          <div className="flex items-center gap-2 border-b border-line bg-canvas/40 px-3 py-2 sm:px-4">
            <input value={q} onChange={(e) => setQ(e.target.value)} autoFocus placeholder={`Search in #${current.name}`} aria-label="Search messages" className="min-h-9 min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20" />
            <button onClick={() => { setQ(""); setResults(null); setSearchOpen(false); }} className="min-h-9 rounded-lg px-3 text-xs font-medium text-muted hover:bg-canvas">Close</button>
          </div>
        )}

        {pins.length > 0 && !readOnly && (
          <div className="border-b border-line bg-brand-soft/40 px-3 py-1.5 sm:px-4">
            {!pinsOpen ? (
              <button onClick={() => setPinsOpen(true)} className="flex w-full items-center gap-2 text-left text-xs text-ink">
                <Icon d={ICON.pin} className="h-3.5 w-3.5 shrink-0 text-brand" />
                <span className="min-w-0 flex-1 truncate"><b className="font-semibold">{pins[0].author.name}:</b> {pins[0].text || "a file"}</span>
                {pins.length > 1 && <span className="shrink-0 text-muted">+{pins.length - 1} more</span>}
              </button>
            ) : (
              <ul className="max-h-40 space-y-1 overflow-y-auto" aria-label="Pinned messages">
                {pins.map((p) => (
                  <li key={p.id} className="flex items-start gap-2 text-xs text-ink">
                    <Icon d={ICON.pin} className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" />
                    <button onClick={() => jump(p.id)} className="min-w-0 flex-1 text-left"><b className="font-semibold">{p.author.name}:</b> <span className="break-words">{p.text || "a file"}</span></button>
                    {(me.role === "leader" || me.role === "manager" || p.author.id === me.userId) && <button onClick={() => pin(p)} className="shrink-0 font-medium text-muted hover:text-ink">Unpin</button>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {readOnly && (
          <div className="flex items-center justify-between gap-2 border-b border-line bg-canvas/40 px-4 py-1.5 text-xs text-muted">
            <span>{results.length} {results.length === 1 ? "result" : "results"} for "{q.trim()}"</span>
            <button onClick={() => { setQ(""); setResults(null); }} className="font-medium text-brand underline">Clear search</button>
          </div>
        )}

        {error && <p role="alert" className="mx-3 mt-2 rounded-lg bg-high-soft px-3 py-2 text-sm text-high sm:mx-4">{error}</p>}

        <div className="relative min-h-0 flex-1">
          <div ref={listRef} onScroll={onScroll} className="h-full overflow-y-auto overscroll-contain pb-2" role="log" aria-live="polite" aria-label={`Messages in ${current.name}`}>
            {loading && <p className="py-10 text-center text-sm text-muted">Loading messages...</p>}
            {!loading && !readOnly && hasMore && (
              <div className="flex justify-center py-3"><button onClick={loadEarlier} className="rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-muted hover:bg-canvas">Load earlier messages</button></div>
            )}
            {!loading && list.length === 0 && !error && (
              <div className="flex h-full min-h-48 flex-col items-center justify-center px-6 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-soft text-lg text-brand-dark" aria-hidden="true">#</span>
                <p className="mt-3 text-sm font-medium text-ink">{readOnly ? "Nothing matches your search." : "No messages yet. Start the discussion with your project."}</p>
                {!readOnly && <p className="mt-1 text-xs text-muted">{current.description}</p>}
              </div>
            )}
            {rows}
          </div>
          {newCount > 0 && (
            <button onClick={() => scrollBottom("smooth")} className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-brand px-4 py-1.5 text-xs font-semibold text-on-brand shadow-lg">
              {newCount} new {newCount === 1 ? "message" : "messages"}
            </button>
          )}
        </div>

        <div className="h-6 px-4 text-xs text-muted" aria-live="polite">
          {typing.length > 0 && <span className="inline-flex items-center gap-1.5">{typingText(typing)} <Dots /></span>}
        </div>

        <Composer team={team} channel={current.name} canPost={current.canPost} reply={reply} onCancelReply={() => setReply(null)} onSend={send} onTyping={onTyping} />
      </div>

      {taskFor && <ChatTaskModal team={team} message={taskFor} channel={current.name} me={me} onClose={() => setTaskFor(null)} onCreated={(m) => { replaceIn(m); setTaskFor(null); onChanged?.(); }} />}
      {aiOpen && <ChatAI team={team} channel={channel} me={me} onClose={() => setAiOpen(false)} onChanged={() => onChanged?.()} />}
      {deleting && <Confirm title="Delete message?" text="It will be removed for everyone in the channel." action="Delete" onYes={remove} onClose={() => setDeleting(null)} />}
    </section>
  );
}
