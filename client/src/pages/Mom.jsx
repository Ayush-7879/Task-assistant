import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import api, { errorMessage } from "../api/axios.js";
import { useSpeech } from "../hooks/useSpeech.js";
import { copyText } from "../components/CopyButton.jsx";
import { toInputValue, fromInputValue } from "../utils/dates.js";
import AgendaEditor, { AgendaHtml } from "../components/mom/AgendaEditor.jsx";
import { toText } from "../components/mom/agendaHtml.js";
import AttendeePicker from "../components/mom/AttendeePicker.jsx";

// ---- small helpers ---------------------------------------------------------------------------

const fmtDate = (iso, opts) => new Intl.DateTimeFormat(undefined, opts).format(new Date(iso));
const dayOf = (iso) => fmtDate(iso, { day: "numeric", month: "short" });
const longWhen = (iso) => fmtDate(iso, { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" });

const field =
  "w-full rounded-xl border border-line bg-canvas/60 px-3.5 py-2.5 text-sm text-ink placeholder:text-muted/70 outline-none transition focus:border-brand focus:bg-surface focus:ring-4 focus:ring-brand/10";
const ghostBtn =
  "inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-xs font-medium text-ink transition hover:bg-canvas disabled:opacity-50";

const Icon = ({ d, size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d}
  </svg>
);
const I = {
  plus: <path d="M12 5v14M5 12h14" />,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  mic: <><rect x="9" y="3" width="6" height="12" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>,
  sparkle: <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3ZM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z" />,
  image: <><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="m21 16-5-5-9 9" /></>,
  pin: <path d="M12 17v5M9 3h6l-1 6 3 4H7l3-4-1-6Z" />,
  trash: <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />,
  print: <><path d="M7 9V3h10v6M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2" /><rect x="7" y="14" width="10" height="7" rx="1" /></>,
  back: <path d="m15 18-6-6 6-6" />,
  check: <path d="m5 12 5 5 9-10" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  pinmap: <><path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11Z" /><circle cx="12" cy="10" r="2.5" /></>,
  users: <><circle cx="9" cy="8" r="3.2" /><path d="M3 20a6 6 0 0 1 12 0" /><circle cx="17" cy="9" r="2.4" /><path d="M16 14.2A5 5 0 0 1 21 19" /></>,
  doc: <><path d="M7 3h7l5 5v13H7z" /><path d="M14 3v5h5M10 13h6M10 17h6" /></>,
  task: <><path d="M9 6h11M9 12h11M9 18h11" /><path d="m3.5 6 1 1 2-2M3.5 12l1 1 2-2M3.5 18l1 1 2-2" /></>,
};

// A picture that needs the login token, so it is fetched as a file and shown from memory.
function useBlobUrl(momId, imageId) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let alive = true;
    let made = "";
    api
      .get(`/moms/${momId}/images/${imageId}`, { responseType: "blob" })
      .then((r) => {
        if (!alive) return;
        made = URL.createObjectURL(r.data);
        setUrl(made);
      })
      .catch(() => {});
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [momId, imageId]);
  return url;
}

// Shrinks a photo in the browser (max 1600 px, JPEG) so that phone photos stay small and upload fast.
async function shrink(file) {
  if (!file.type.startsWith("image/")) throw new Error("Only pictures can be added");
  let bmp;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    throw new Error("This picture format cannot be read. Use JPG, PNG or WEBP.");
  }
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close?.();
  const base = (file.name || "photo").replace(/\.[^.]+$/, "") || "photo";
  return { name: `${base}.jpg`, data: canvas.toDataURL("image/jpeg", 0.82) };
}

// The minutes as plain text, for Copy and for sharing in chat or e-mail.
function minutesText(m) {
  const L = [];
  L.push(`MINUTES OF MEETING`, m.title, "");
  if (m.meetingAt) L.push(`Date: ${longWhen(m.meetingAt)}`);
  if (m.location) L.push(`Place: ${m.location}`);
  if (m.attendees.length) L.push(`Attendees: ${m.attendees.join(", ")}`);
  if (toText(m.agenda)) L.push("", "AGENDA", toText(m.agenda));
  if (m.summary.trim()) L.push("", "SUMMARY", m.summary.trim());
  if (m.keyPoints.length) L.push("", "KEY POINTS", ...m.keyPoints.map((k) => `- ${k}`));
  if (m.decisions.length) L.push("", "DECISIONS", ...m.decisions.map((k) => `- ${k}`));
  if (m.actionItems.length)
    L.push("", "ACTION ITEMS", ...m.actionItems.map((a) => `- [${a.done ? "x" : " "}] ${a.text}${a.owner ? ` (${a.owner})` : ""}${a.dueDate ? ` - due ${a.dueDate}` : ""}`));
  if (m.notes.trim()) L.push("", "NOTES", m.notes.trim());
  return L.join("\n");
}

// ---- pieces ----------------------------------------------------------------------------------

function Section({ icon, title, hint, right, children, tone }) {
  return (
    <section className={`rounded-2xl border border-line p-4 shadow-sm sm:p-5 ${tone || "bg-surface"}`}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-soft text-brand">
          <Icon d={icon} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-base font-semibold tracking-tight text-ink">{title}</h3>
          {hint && <p className="text-xs text-muted">{hint}</p>}
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

// Names as small pills. Enter or comma adds one; Backspace on an empty box removes the last.
function Chips({ value, onChange, placeholder }) {
  const [text, setText] = useState("");
  const add = () => {
    const parts = text.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length) onChange([...new Set([...value, ...parts])].slice(0, 40));
    setText("");
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-line bg-canvas/60 px-2.5 py-2 transition focus-within:border-brand focus-within:bg-surface focus-within:ring-4 focus-within:ring-brand/10">
      {value.map((n) => (
        <span key={n} className="inline-flex items-center gap-1 rounded-full bg-brand-soft py-1 pl-2.5 pr-1.5 text-xs font-medium text-brand-dark">
          {n}
          <button type="button" aria-label={`Remove ${n}`} onClick={() => onChange(value.filter((x) => x !== n))} className="rounded-full p-0.5 hover:bg-brand/15">
            <Icon d={I.x} size={12} />
          </button>
        </span>
      ))}
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            add();
          } else if (e.key === "Backspace" && !text && value.length) onChange(value.slice(0, -1));
        }}
        onBlur={add}
        placeholder={value.length ? "Add another…" : placeholder}
        className="min-w-[8rem] flex-1 bg-transparent px-1 py-0.5 text-sm outline-none placeholder:text-muted/70"
      />
    </div>
  );
}

function Thumb({ momId, img, onOpen, onDelete }) {
  const url = useBlobUrl(momId, img.id);
  return (
    <figure className="group relative overflow-hidden rounded-xl border border-line bg-canvas">
      <button type="button" onClick={() => url && onOpen(img, url)} className="block aspect-[4/3] w-full">
        {url ? <img src={url} alt={img.caption || img.name} className="h-full w-full object-cover transition duration-300 group-hover:scale-105" /> : <span className="block h-full w-full animate-pulse bg-line/60" />}
      </button>
      <button
        type="button"
        aria-label="Delete picture"
        onClick={() => onDelete(img)}
        className="absolute right-1.5 top-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-ink/70 text-on-ink opacity-100 backdrop-blur transition hover:bg-high sm:opacity-0 sm:group-hover:opacity-100"
      >
        <Icon d={I.trash} size={14} />
      </button>
      {img.caption && <figcaption className="truncate bg-surface px-2.5 py-1.5 text-xs text-muted">{img.caption}</figcaption>}
    </figure>
  );
}

function Lightbox({ item, onClose, onCaption }) {
  const [cap, setCap] = useState(item.img.caption || "");
  useEffect(() => {
    const k = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/85 p-3 backdrop-blur-sm sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="mb-3 flex items-center gap-3 text-white">
        <input
          value={cap}
          onChange={(e) => setCap(e.target.value)}
          onBlur={() => cap !== (item.img.caption || "") && onCaption(item.img, cap)}
          placeholder="Add a caption (what is this picture?)"
          className="min-w-0 flex-1 rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-sm text-white outline-none placeholder:text-white/50 focus:border-gold"
        />
        <button onClick={onClose} className="rounded-lg bg-white/10 px-3 py-2 text-sm hover:bg-white/20">Close</button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        <img src={item.url} alt={item.img.caption || item.img.name} className="max-h-full max-w-full rounded-lg object-contain shadow-2xl" />
      </div>
    </div>
  );
}

// ---- the editor ------------------------------------------------------------------------------

function Editor({ mom, onChange, onDelete, onBack, onSavedState, saveState }) {
  const [notice, setNotice] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [upBusy, setUpBusy] = useState(false);
  const [lightbox, setLightbox] = useState(null);
  const [lang, setLang] = useState("en-IN");
  const [dragging, setDragging] = useState(false);
  const speech = useSpeech();
  const [people, setPeople] = useState([]); // project members who can be @mentioned
  const fileRef = useRef(null);
  const titleRef = useRef(null);
  const set = (patch, written) => onChange(patch, written);

  // @ lists every member of the projects this person is in.
  useEffect(() => {
    api.get("/moms/people").then((r) => setPeople(r.data)).catch(() => setPeople([]));
  }, []);

  useEffect(() => {
    if (mom.title === "New meeting") titleRef.current?.select();
  }, [mom.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleMic = () => {
    if (speech.listening) return speech.stop();
    const base = mom.notes.trim();
    speech.start(lang, (t) => set({ notes: base ? `${base} ${t}` : t }), undefined, { keepGoing: true }); // keeps listening through pauses until Stop
  };

  const generate = async () => {
    setNotice("");
    setAiBusy(true);
    try {
      await onSavedState.flush();
      const { data } = await api.post(`/moms/${mom.id}/ai`, {}, { timeout: 60000 });
      onSavedState.replace(data);
    } catch (err) {
      setNotice(errorMessage(err));
    } finally {
      setAiBusy(false);
    }
  };

  const upload = async (files) => {
    const list = [...files].filter(Boolean);
    if (!list.length) return;
    setNotice("");
    setUpBusy(true);
    try {
      await onSavedState.flush();
      const added = [];
      for (const f of list) {
        const { name, data } = await shrink(f);
        const r = await api.post(`/moms/${mom.id}/images`, { name, data }, { timeout: 40000 });
        added.push(r.data);
      }
      set({ images: [...mom.images, ...added] }, true);
    } catch (err) {
      setNotice(err.response ? errorMessage(err) : err.message);
    } finally {
      setUpBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  // Ctrl+V of a screenshot or copied picture anywhere on the page adds it.
  useEffect(() => {
    const onPaste = (e) => {
      const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith("image/"));
      if (files.length) {
        e.preventDefault();
        upload(files);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  });

  const removeImage = async (img) => {
    if (!window.confirm("Delete this picture?")) return;
    try {
      await api.delete(`/moms/${mom.id}/images/${img.id}`);
      set({ images: mom.images.filter((x) => x.id !== img.id) }, true);
    } catch (err) {
      setNotice(errorMessage(err));
    }
  };

  const caption = async (img, text) => {
    try {
      const { data } = await api.patch(`/moms/${mom.id}/images/${img.id}`, { caption: text });
      set({ images: mom.images.map((x) => (x.id === img.id ? data : x)) }, true);
    } catch (err) {
      setNotice(errorMessage(err));
    }
  };

  const toTask = async (i) => {
    setNotice("");
    try {
      await onSavedState.flush();
      const cur = onSavedState.current();
      const row = cur.actionItems[i];
      if (!row?.id) throw new Error("Wait a second for the item to save, then try again");
      await api.post(`/moms/${mom.id}/actions/${row.id}/task`);
      set({ actionItems: cur.actionItems.map((x) => (x.id === row.id ? { ...x, task: "linked" } : x)) }, true);
      setNotice("Added to your Tasks.");
    } catch (err) {
      setNotice(err.response ? errorMessage(err) : err.message);
    }
  };

  const setAction = (i, patch) => set({ actionItems: mom.actionItems.map((a, n) => (n === i ? { ...a, ...patch } : a)) });
  const openActions = mom.actionItems.filter((a) => !a.done).length;
  const hasAi = mom.summary || mom.keyPoints.length || mom.decisions.length;

  return (
    <div
      className="space-y-4"
      onDragOver={(e) => {
        if ([...(e.dataTransfer?.types || [])].includes("Files")) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        upload(e.dataTransfer.files);
      }}
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={onBack} className={`${ghostBtn} lg:hidden`}>
          <Icon d={I.back} /> All meetings
        </button>
        <span className="text-xs text-muted" aria-live="polite">
          {saveState === "saving" ? "Saving…" : saveState === "error" ? "Not saved — check your connection" : "All changes saved"}
        </span>
        <div className="ml-auto flex flex-wrap gap-2">
          <button onClick={() => set({ pinned: !mom.pinned })} className={`${ghostBtn} ${mom.pinned ? "border-gold text-gold" : ""}`}>
            <Icon d={I.pin} /> {mom.pinned ? "Pinned" : "Pin"}
          </button>
          <button onClick={async () => setNotice((await copyText(minutesText(mom))) ? "Minutes copied. Paste them in WhatsApp, email or chat." : "Press Ctrl+C to copy")} className={ghostBtn}>
            <Icon d={I.doc} /> Copy minutes
          </button>
          <button onClick={() => window.print()} className={ghostBtn}>
            <Icon d={I.print} /> Print / PDF
          </button>
          <button onClick={onDelete} className={`${ghostBtn} text-high`}>
            <Icon d={I.trash} /> Delete
          </button>
        </div>
      </div>

      {notice && (
        <p role="status" className="flex items-start gap-2 rounded-xl border border-line bg-brand-soft px-3.5 py-2.5 text-sm text-brand-dark">
          <span className="flex-1">{notice}</span>
          <button onClick={() => setNotice("")} aria-label="Dismiss" className="shrink-0 opacity-70 hover:opacity-100"><Icon d={I.x} size={14} /></button>
        </p>
      )}

      {/* Title + details */}
      <section className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
        <div className="h-1.5" style={{ background: "linear-gradient(90deg, var(--color-brand), var(--color-gold))" }} aria-hidden="true" />
        <div className="space-y-4 p-4 sm:p-5">
          <input
            ref={titleRef}
            value={mom.title}
            onChange={(e) => set({ title: e.target.value })}
            aria-label="Meeting title"
            placeholder="Meeting title"
            className="w-full bg-transparent font-display text-2xl font-semibold tracking-tight text-ink outline-none placeholder:text-muted/60 sm:text-3xl"
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted"><Icon d={I.calendar} size={13} /> Date and time</span>
              <input type="datetime-local" value={toInputValue(mom.meetingAt)} onChange={(e) => e.target.value && set({ meetingAt: fromInputValue(e.target.value) })} className={field} />
            </label>
            <label className="block">
              <span className="mb-1 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted"><Icon d={I.pinmap} size={13} /> Place or link</span>
              <input value={mom.location} onChange={(e) => set({ location: e.target.value })} placeholder="Office, Google Meet, Zoom…" maxLength={120} className={field} />
            </label>
          </div>
          <div>
            <span className="mb-1 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted"><Icon d={I.users} size={13} /> Attendance</span>
            <AttendeePicker attendees={mom.attendees} attendeeIds={mom.attendeeIds || []} people={people} onChange={(patch) => set(patch)} />
          </div>
        </div>
      </section>

      {/* Agenda */}
      <Section icon={I.task} title="Agenda" hint="What was this meeting meant to cover? Use the buttons for a numbered list, bullets or a checklist.">
        <AgendaEditor value={mom.agenda} onChange={(agenda) => set({ agenda })} />
      </Section>


      {/* Notes */}
      <Section
        icon={I.doc}
        title="Notes"
        hint="Write or speak what was discussed. The AI can turn it into minutes."
        right={
          speech.supported && (
            <div className="flex items-center gap-2">
              <select value={lang} onChange={(e) => setLang(e.target.value)} disabled={speech.listening} aria-label="Speaking language" className="min-h-9 rounded-lg border border-line bg-surface px-2 text-xs">
                <option value="en-IN">English</option>
                <option value="hi-IN">हिन्दी</option>
              </select>
              <button onClick={toggleMic} className={`${ghostBtn} ${speech.listening ? "border-high bg-high-soft text-high" : ""}`}>
                <Icon d={I.mic} /> {speech.listening ? "Stop" : "Speak"}
              </button>
            </div>
          )
        }
      >
        <textarea value={mom.notes} onChange={(e) => set({ notes: e.target.value })} rows={10} maxLength={20000} placeholder="Ravi shared the Q3 numbers. Priya will send the revised budget by Friday. We agreed to launch on the 15th…" className={`${field} resize-y leading-relaxed`} />
        {speech.error && <p className="mt-1.5 text-xs text-high">{speech.error}</p>}
        <p className="mt-1.5 text-right text-xs text-muted">{mom.notes.length.toLocaleString()} / 20,000</p>
      </Section>

      {/* AI summary */}
      <section className="overflow-hidden rounded-2xl border border-gold/50 shadow-md" style={{ background: "linear-gradient(135deg, var(--color-brand-soft), var(--color-surface) 70%)" }}>
        <div className="p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl text-on-brand shadow" style={{ background: "linear-gradient(135deg, var(--color-brand), var(--color-brand-dark))" }}>
              <Icon d={I.sparkle} size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="font-display text-base font-semibold tracking-tight text-ink">AI minutes</h3>
              <p className="text-xs text-muted">{mom.aiAt ? `Written ${fmtDate(mom.aiAt, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}` : "Summary, key points, decisions and action items from your notes"}</p>
            </div>
            <button
              onClick={generate}
              disabled={aiBusy || mom.notes.trim().length < 20}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-on-brand shadow transition hover:bg-brand-dark disabled:opacity-50"
            >
              <Icon d={I.sparkle} /> {aiBusy ? "Reading your notes…" : hasAi ? "Write again" : "Generate with AI"}
            </button>
          </div>
          {mom.notes.trim().length < 20 && !hasAi && <p className="mt-3 text-xs text-muted">Add a few lines of notes above to enable this.</p>}
          {hasAi && (
            <div className="mt-4 space-y-4">
              <div>
                <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Summary</h4>
                <textarea value={mom.summary} onChange={(e) => set({ summary: e.target.value })} rows={Math.min(10, Math.max(3, Math.ceil(mom.summary.length / 90)))} className="w-full resize-y rounded-xl border border-transparent bg-surface/70 px-3.5 py-2.5 text-sm leading-relaxed text-ink outline-none focus:border-brand" />
              </div>
              {[["Key points", "keyPoints"], ["Decisions", "decisions"]].map(
                ([label, k]) =>
                  mom[k].length > 0 && (
                    <div key={k}>
                      <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">{label}</h4>
                      <ul className="space-y-1.5">
                        {mom[k].map((t, i) => (
                          <li key={i} className="flex items-start gap-2 rounded-lg bg-surface/70 px-3 py-2 text-sm text-ink">
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-gold" aria-hidden="true" />
                            <span className="flex-1">{t}</span>
                            <button aria-label="Remove" onClick={() => set({ [k]: mom[k].filter((_, n) => n !== i) })} className="shrink-0 text-muted hover:text-high"><Icon d={I.x} size={14} /></button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )
              )}
            </div>
          )}
        </div>
      </section>

      {/* Action items */}
      <Section
        icon={I.check}
        title="Action items"
        hint={mom.actionItems.length ? `${openActions} open of ${mom.actionItems.length}` : "Who does what, by when"}
        right={
          <button onClick={() => set({ actionItems: [...mom.actionItems, { text: "", owner: "", dueDate: "", done: false, task: null }] })} className={ghostBtn}>
            <Icon d={I.plus} /> Add
          </button>
        }
      >
        {mom.actionItems.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">No action items yet. Add one, or let the AI find them in your notes.</p>
        ) : (
          <ul className="space-y-2">
            {mom.actionItems.map((a, i) => (
              <li key={a.id || `n${i}`} className={`rounded-xl border border-line p-2.5 transition ${a.done ? "bg-canvas/70" : "bg-surface"}`}>
                <div className="flex items-start gap-2.5">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={a.done}
                    aria-label="Done"
                    onClick={() => setAction(i, { done: !a.done })}
                    className={`mt-1.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition ${a.done ? "border-brand bg-brand text-on-brand" : "border-line-strong hover:border-brand"}`}
                  >
                    {a.done && <Icon d={I.check} size={12} />}
                  </button>
                  <div className="min-w-0 flex-1 space-y-2">
                    <input value={a.text} onChange={(e) => setAction(i, { text: e.target.value })} maxLength={200} placeholder="What needs to be done?" className={`w-full bg-transparent py-1 text-sm outline-none placeholder:text-muted/70 ${a.done ? "text-muted line-through" : "text-ink"}`} />
                    <div className="flex flex-wrap items-center gap-2">
                      <input value={a.owner} onChange={(e) => setAction(i, { owner: e.target.value })} maxLength={80} placeholder="Owner" list="mom-people" className="min-h-9 w-32 rounded-lg border border-line bg-canvas/60 px-2.5 text-xs outline-none focus:border-brand" />
                      <input type="date" value={a.dueDate} onChange={(e) => setAction(i, { dueDate: e.target.value })} aria-label="Due date" className="min-h-9 rounded-lg border border-line bg-canvas/60 px-2 text-xs outline-none focus:border-brand" />
                      {a.task ? (
                        <span className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-low-soft px-2.5 text-xs font-medium text-low"><Icon d={I.check} size={13} /> In your Tasks</span>
                      ) : (
                        <button onClick={() => toTask(i)} disabled={!a.text.trim()} className={ghostBtn}><Icon d={I.task} size={14} /> Make task</button>
                      )}
                      <button aria-label="Delete action item" onClick={() => set({ actionItems: mom.actionItems.filter((_, n) => n !== i) })} className="ml-auto flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-high-soft hover:text-high"><Icon d={I.trash} size={15} /></button>
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
        <datalist id="mom-people">{mom.attendees.map((n) => <option key={n} value={n} />)}</datalist>
      </Section>

      {/* Pictures */}
      <Section
        icon={I.image}
        title="Pictures"
        hint="Whiteboard, notebook page, slide or screenshot — up to 8"
        right={
          <>
            <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => upload(e.target.files)} />
            <button onClick={() => fileRef.current?.click()} disabled={upBusy || mom.images.length >= 8} className={ghostBtn}>
              <Icon d={I.plus} /> {upBusy ? "Uploading…" : "Add picture"}
            </button>
          </>
        }
      >
        {mom.images.length === 0 ? (
          <button onClick={() => fileRef.current?.click()} className="flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed border-line px-4 py-8 text-center text-sm text-muted transition hover:border-brand hover:bg-brand-soft/50">
            <Icon d={I.image} size={28} />
            <span><span className="font-medium text-ink">Tap to add</span> a photo, drag it here, or paste with Ctrl+V</span>
          </button>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {mom.images.map((img) => (
              <Thumb key={img.id} momId={mom.id} img={img} onOpen={(i, url) => setLightbox({ img: i, url })} onDelete={removeImage} />
            ))}
          </div>
        )}
      </Section>

      {lightbox && <Lightbox item={lightbox} onClose={() => setLightbox(null)} onCaption={caption} />}

      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-brand/20 backdrop-blur-sm">
          <p className="rounded-2xl border-2 border-dashed border-brand bg-surface px-8 py-6 font-display text-lg font-semibold text-brand shadow-xl">Drop pictures to add them to this meeting</p>
        </div>
      )}
    </div>
  );
}

// The sheet that is printed or saved as PDF. Hidden on screen.
function PrintSheet({ mom }) {
  return (
    <article id="mom-print" className="hidden bg-white p-8 text-black print:block">
      <p style={{ color: "#14213d", letterSpacing: ".18em", fontSize: 11, fontWeight: 700 }}>MINUTES OF MEETING · ITG ASSISTANT</p>
      <h1 style={{ fontSize: 26, fontWeight: 700, margin: "6px 0 4px" }}>{mom.title}</h1>
      <p style={{ fontSize: 13, color: "#444" }}>{longWhen(mom.meetingAt)}{mom.location ? ` · ${mom.location}` : ""}</p>
      {mom.attendees.length > 0 && <p style={{ fontSize: 13, marginTop: 4 }}><b>Attendees:</b> {mom.attendees.join(", ")}</p>}
      <hr style={{ margin: "14px 0", borderColor: "#fca311" }} />
      {toText(mom.agenda) && <div style={{ marginBottom: 12 }}><h2 style={{ fontWeight: 700, fontSize: 15 }}>Agenda</h2><AgendaHtml value={mom.agenda} /></div>}
      {mom.summary.trim() && <div style={{ marginBottom: 12 }}><h2 style={{ fontWeight: 700, fontSize: 15 }}>Summary</h2><p style={{ whiteSpace: "pre-wrap", fontSize: 13 }}>{mom.summary}</p></div>}
      {[["Key points", mom.keyPoints], ["Decisions", mom.decisions]].map(([h, l]) => l.length > 0 && (
        <div key={h} style={{ marginBottom: 12 }}><h2 style={{ fontWeight: 700, fontSize: 15 }}>{h}</h2><ul style={{ fontSize: 13, paddingLeft: 18, listStyle: "disc" }}>{l.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
      ))}
      {mom.actionItems.length > 0 && (
        <div style={{ marginBottom: 12 }}>
          <h2 style={{ fontWeight: 700, fontSize: 15 }}>Action items</h2>
          <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse", marginTop: 4 }}>
            <tbody>
              {mom.actionItems.map((a, i) => (
                <tr key={i} style={{ borderBottom: "1px solid #ddd" }}>
                  <td style={{ padding: "4px 0", width: 22 }}>{a.done ? "☑" : "☐"}</td>
                  <td>{a.text}</td><td style={{ width: 120 }}>{a.owner}</td><td style={{ width: 90 }}>{a.dueDate}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {mom.notes.trim() && <div style={{ marginBottom: 12 }}><h2 style={{ fontWeight: 700, fontSize: 15 }}>Notes</h2><p style={{ whiteSpace: "pre-wrap", fontSize: 13 }}>{mom.notes}</p></div>}
      {mom.images.length > 0 && (
        <div>
          <h2 style={{ fontWeight: 700, fontSize: 15, marginBottom: 6 }}>Pictures</h2>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            {mom.images.map((img) => <PrintImg key={img.id} momId={mom.id} img={img} />)}
          </div>
        </div>
      )}
    </article>
  );
}
function PrintImg({ momId, img }) {
  const url = useBlobUrl(momId, img.id);
  return <figure style={{ breakInside: "avoid" }}>{url && <img src={url} alt="" style={{ width: "100%", borderRadius: 6 }} />}{img.caption && <figcaption style={{ fontSize: 11 }}>{img.caption}</figcaption>}</figure>;
}

// ---- the page --------------------------------------------------------------------------------

export default function Mom() {
  const [list, setList] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [q, setQ] = useState("");
  const [error, setError] = useState("");
  const [mom, setMom] = useState(null); // the meeting being edited
  const [saveState, setSaveState] = useState("saved"); // saved | saving | error
  const momRef = useRef(null);
  const dirty = useRef(false);
  const rev = useRef(0);
  const timer = useRef(null);
  const inflight = useRef(null);

  const refresh = useCallback(async (search = "") => {
    try {
      const { data } = await api.get("/moms", { params: search ? { q: search } : {} });
      setList(data);
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => refresh(q.trim()), q ? 250 : 0);
    return () => clearTimeout(t);
  }, [q, refresh]);

  // Writes the open meeting to the server. Several quick edits become one request.
  const save = useCallback(async () => {
    clearTimeout(timer.current);
    if (inflight.current) await inflight.current;
    const m = momRef.current;
    if (!m || !dirty.current) return;
    const sentRev = rev.current;
    dirty.current = false;
    setSaveState("saving");
    const run = (async () => {
      try {
        const { id, title, meetingAt, location, attendees, attendeeIds, agenda, notes, summary, keyPoints, decisions, actionItems, pinned } = m;
        const { data } = await api.put(`/moms/${id}`, {
          title: title.trim() || "Untitled meeting", meetingAt, location, attendees, attendeeIds: attendeeIds || [], agenda, notes, summary, keyPoints, decisions, pinned,
          actionItems: actionItems.filter((a) => a.text.trim()),
        });
        // Give brand-new action items their real ids (and links) without touching anything typed meanwhile.
        const cur = momRef.current;
        if (cur && cur.id === id) {
          const real = data.actionItems;
          const kept = cur.actionItems.filter((a) => a.text.trim());
          const merged = cur.actionItems.map((a) => {
            const at = kept.indexOf(a);
            const r = at >= 0 && real.length === kept.length && real[at].text === a.text.trim() ? real[at] : null;
            return r && !a.id ? { ...a, id: r.id, task: r.task } : a;
          });
          momRef.current = { ...cur, actionItems: merged };
          if (rev.current === sentRev) setMom(momRef.current);
        }
        setSaveState(dirty.current ? "saving" : "saved");
        refresh(q.trim());
      } catch (err) {
        dirty.current = true;
        setSaveState("error");
        setError(errorMessage(err));
      }
    })();
    inflight.current = run;
    await run;
    inflight.current = null;
  }, [refresh, q]);

  // `written` means the change was already sent by its own request (pictures, "make task"): only the screen and list update.
  const edit = (patch, written) => {
    if (!momRef.current) return;
    momRef.current = { ...momRef.current, ...patch };
    setMom(momRef.current);
    if (written) return void refresh(q.trim());
    dirty.current = true;
    rev.current += 1;
    setSaveState("saving");
    clearTimeout(timer.current);
    timer.current = setTimeout(save, 900);
  };

  // Save before the tab closes or the page changes.
  useEffect(() => {
    const onHide = () => dirty.current && save();
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      if (dirty.current) save();
    };
  }, [save]);

  const open = async (id) => {
    await save();
    try {
      const { data } = await api.get(`/moms/${id}`);
      momRef.current = data;
      dirty.current = false;
      setMom(data);
      setSaveState("saved");
      window.scrollTo({ top: 0 });
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const create = async () => {
    await save();
    try {
      const { data } = await api.post("/moms", { title: "New meeting", meetingAt: new Date().toISOString() });
      momRef.current = data;
      dirty.current = false;
      setMom(data);
      setSaveState("saved");
      await refresh(q.trim());
      window.scrollTo({ top: 0 });
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const remove = async () => {
    if (!window.confirm(`Delete "${mom.title}" with its notes and pictures? This cannot be undone.`)) return;
    try {
      await api.delete(`/moms/${mom.id}`);
      dirty.current = false;
      momRef.current = null;
      setMom(null);
      refresh(q.trim());
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const flushApi = {
    flush: save,
    current: () => momRef.current,
    replace: (data) => {
      momRef.current = data;
      dirty.current = false;
      setMom(data);
      setSaveState("saved");
      refresh(q.trim());
    },
  };

  const stats = useMemo(
    () => ({
      meetings: list.length,
      open: list.reduce((n, m) => n + m.actionsOpen, 0),
      pics: list.reduce((n, m) => n + m.images, 0),
    }),
    [list]
  );

  return (
    <main className="mx-auto max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
      <div className="print:hidden">
        {/* Hero */}
        <section className="relative overflow-hidden rounded-3xl p-5 shadow-lg sm:p-7" style={{ background: "linear-gradient(120deg, var(--color-brand-dark) 0%, var(--color-brand) 100%)" }}>
          <div className="pointer-events-none absolute -right-10 -top-16 h-56 w-56 rounded-full opacity-30 blur-2xl" style={{ background: "var(--color-gold)" }} aria-hidden="true" />
          <div className="relative flex flex-wrap items-end justify-between gap-4 text-on-brand">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em]" style={{ color: "var(--color-gold)" }}>Minutes of Meeting</p>
              <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight sm:text-3xl">Every meeting, captured.</h1>
              <p className="mt-1 max-w-xl text-sm opacity-80">Notes, photos of the whiteboard, and AI-written minutes with decisions and action items — all in one place.</p>
            </div>
            <button onClick={create} className="inline-flex min-h-11 items-center gap-2 rounded-xl px-5 text-sm font-semibold shadow-md transition hover:brightness-105 active:scale-[0.98]" style={{ background: "var(--color-gold)", color: "#2b2208" }}>
              <Icon d={I.plus} size={18} /> New MoM
            </button>
          </div>
          <dl className="relative mt-5 grid grid-cols-3 gap-2 text-on-brand sm:max-w-md">
            {[["Meetings", stats.meetings], ["Open actions", stats.open], ["Pictures", stats.pics]].map(([l, v]) => (
              <div key={l} className="rounded-xl bg-white/10 px-3 py-2 ring-1 ring-white/15 backdrop-blur">
                <dd className="font-display text-xl font-semibold leading-none">{v}</dd>
                <dt className="mt-1 text-[11px] uppercase tracking-wide opacity-75">{l}</dt>
              </div>
            ))}
          </dl>
        </section>

        {error && <p role="alert" className="mt-4 rounded-xl border border-high/30 bg-high-soft px-4 py-2.5 text-sm text-high">{error}</p>}

        <div className="mt-5 grid gap-5 lg:grid-cols-[340px_minmax(0,1fr)] lg:items-start">
          {/* List */}
          <aside className={`${mom ? "hidden lg:block" : ""} lg:sticky lg:top-24`}>
            <div className="relative mb-3">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"><Icon d={I.search} /></span>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search meetings, people, notes…" aria-label="Search meetings" className={`${field} pl-10`} />
            </div>
            {!loaded ? (
              <div className="space-y-3">{[0, 1, 2].map((n) => <div key={n} className="h-24 animate-pulse rounded-2xl bg-line/50" />)}</div>
            ) : list.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-line-strong bg-surface px-5 py-10 text-center">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand"><Icon d={I.doc} size={24} /></span>
                <p className="mt-3 font-display text-base font-semibold text-ink">{q ? "No meetings match" : "No meetings yet"}</p>
                <p className="mt-1 text-sm text-muted">{q ? "Try a different word." : "Tap New MoM to write your first minutes."}</p>
              </div>
            ) : (
              <ul className="space-y-2.5 lg:max-h-[calc(100dvh-8rem)] lg:overflow-y-auto lg:pr-1">
                {list.map((m) => {
                  const active = mom?.id === m.id;
                  return (
                    <li key={m.id} className="fade-up">
                      <button onClick={() => open(m.id)} className={`group w-full rounded-2xl border p-3.5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${active ? "border-brand bg-brand-soft" : "border-line bg-surface"}`}>
                        <div className="flex items-start gap-3">
                          <div className="flex w-12 shrink-0 flex-col items-center rounded-xl bg-canvas py-1.5 ring-1 ring-line">
                            <span className="text-[10px] font-semibold uppercase tracking-wide text-gold">{fmtDate(m.meetingAt, { month: "short" })}</span>
                            <span className="font-display text-lg font-semibold leading-none text-ink">{fmtDate(m.meetingAt, { day: "numeric" })}</span>
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="flex items-center gap-1.5 truncate font-semibold text-ink">
                              {m.pinned && <span className="text-gold"><Icon d={I.pin} size={13} /></span>}
                              <span className="truncate">{m.title}</span>
                            </p>
                            <p className="mt-0.5 line-clamp-2 text-xs text-muted">{m.preview || "No notes yet"}</p>
                          </div>
                        </div>
                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                          {m.hasSummary && <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2 py-0.5 font-medium text-brand-dark"><Icon d={I.sparkle} size={11} /> AI minutes</span>}
                          {m.actionsTotal > 0 && <span className={`rounded-full px-2 py-0.5 font-medium ${m.actionsOpen ? "bg-medium-soft text-medium" : "bg-low-soft text-low"}`}>{m.actionsOpen ? `${m.actionsOpen} open` : "All done"}</span>}
                          {m.images > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-canvas px-2 py-0.5 text-muted ring-1 ring-line"><Icon d={I.image} size={11} /> {m.images}</span>}
                          {m.attendees.length > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-canvas px-2 py-0.5 text-muted ring-1 ring-line"><Icon d={I.users} size={11} /> {m.attendees.length}</span>}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </aside>

          {/* Editor */}
          <div className={!mom ? "hidden lg:block" : ""}>
            {mom ? (
              <Editor key={mom.id} mom={mom} onChange={edit} onDelete={remove} onBack={async () => { await save(); momRef.current = null; setMom(null); }} onSavedState={flushApi} saveState={saveState} />
            ) : (
              <div className="flex min-h-[22rem] flex-col items-center justify-center rounded-3xl border border-dashed border-line-strong bg-surface px-6 py-14 text-center">
                <span className="flex h-16 w-16 items-center justify-center rounded-3xl text-on-brand shadow-md" style={{ background: "linear-gradient(135deg, var(--color-brand), var(--color-brand-dark))" }}><Icon d={I.doc} size={30} /></span>
                <h2 className="mt-4 font-display text-xl font-semibold text-ink">Pick a meeting, or start a new one</h2>
                <p className="mt-1 max-w-sm text-sm text-muted">Add notes by typing or speaking, attach photos, then let the AI write the summary and action items.</p>
                <button onClick={create} className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-on-brand shadow hover:bg-brand-dark"><Icon d={I.plus} size={18} /> New MoM</button>
              </div>
            )}
          </div>
        </div>
      </div>
      {mom && <PrintSheet mom={mom} />}
    </main>
  );
}
