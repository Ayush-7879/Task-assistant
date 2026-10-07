import { useCallback, useEffect, useMemo, useState } from "react";
import api, { errorMessage } from "../../api/axios.js";
import Modal from "../Modal.jsx";
import { fromInputValue, toInputValue } from "../../utils/dates.js";
import { Confirm } from "./dialogs.jsx";
import { STATUS, btnGhost, btnPrimary, can, card, fmtWhen, inputCls } from "./ui.jsx";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const pad = (n) => String(n).padStart(2, "0");
const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const timeOf = (iso) => new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date(iso));

function buildGrid(year, month) {
  const offset = (new Date(year, month, 1).getDay() + 6) % 7; // Monday first
  const start = new Date(year, month, 1 - offset);
  return Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
}

// Meetings, events and reminders get their own colour; tasks use the status colour.
const KIND = {
  meeting: { label: "Meeting", chip: "bg-office-soft text-office", dot: "bg-office" },
  event: { label: "Event", chip: "bg-home-soft text-home", dot: "bg-home" },
  reminder: { label: "Reminder", chip: "bg-brand-soft text-brand-dark", dot: "bg-gold" },
};
const TASK_CHIP = { pending: "bg-canvas text-ink ring-1 ring-line", in_progress: "bg-medium-soft text-medium", review: "bg-office-soft text-office", completed: "bg-low-soft text-low line-through" };

function EventForm({ team, day, onSaved, onClose }) {
  const [form, setForm] = useState({ title: "", kind: "meeting", startsAt: toInputValue(new Date(day.getFullYear(), day.getMonth(), day.getDate(), 10, 0).toISOString()), endsAt: "", notes: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (e) => setForm({ ...form, [e.target.name]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api.post(`/teams/${team.id}/events`, { title: form.title, kind: form.kind, startsAt: fromInputValue(form.startsAt), endsAt: fromInputValue(form.endsAt), notes: form.notes || null });
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };
  return (
    <Modal title="Add to project calendar" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-medium">Title<input className={inputCls} name="title" value={form.title} onChange={set} required maxLength={120} autoFocus /></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium">Type
            <select className={inputCls} name="kind" value={form.kind} onChange={set}>{Object.entries(KIND).map(([id, k]) => <option key={id} value={id}>{k.label}</option>)}</select>
          </label>
          <span />
          <label className="block text-sm font-medium">Starts<input className={inputCls} type="datetime-local" name="startsAt" value={form.startsAt} onChange={set} required /></label>
          <label className="block text-sm font-medium">Ends (optional)<input className={inputCls} type="datetime-local" name="endsAt" value={form.endsAt} onChange={set} /></label>
        </div>
        <label className="block text-sm font-medium">Notes<textarea className={inputCls} name="notes" rows={2} value={form.notes} onChange={set} maxLength={500} /></label>
        {error && <p role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}
        <div className="flex gap-2 sm:justify-end">
          <button type="button" onClick={onClose} className={`${btnGhost} flex-1 sm:flex-none`}>Cancel</button>
          <button type="submit" disabled={busy || !form.title.trim()} className={`${btnPrimary} flex-1 sm:flex-none`}>{busy ? "Saving..." : "Add"}</button>
        </div>
      </form>
    </Modal>
  );
}

function EventDetail({ team, event, onDeleted, onClose }) {
  const me = team.members.find((m) => m.isMe);
  const k = KIND[event.kind] || KIND.event;
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const mayDelete = event.createdById === me.userId || can.manageTasks(me.role);
  const remove = async () => {
    setBusy(true);
    try {
      await api.delete(`/teams/${team.id}/events/${event.id}`);
      onDeleted();
    } catch (err) {
      setError(errorMessage(err));
      setAsking(false);
      setBusy(false);
    }
  };
  return (
    <Modal title={k.label} onClose={onClose}>
      <h2 className="break-words text-lg font-semibold text-ink">{event.title}</h2>
      <p className="mt-1 text-sm text-muted">{fmtWhen(event.startsAt)}{event.endsAt ? ` to ${fmtWhen(event.endsAt)}` : ""}</p>
      {event.notes && <p className="mt-3 whitespace-pre-wrap break-words text-sm text-ink">{event.notes}</p>}
      <p className="mt-3 text-xs text-muted">Added by {event.createdBy}</p>
      {error && <p role="alert" className="mt-3 rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}
      {mayDelete && <div className="mt-4 flex justify-end"><button onClick={() => setAsking(true)} className="min-h-10 rounded-lg border border-high/40 px-4 text-sm font-medium text-high hover:bg-high-soft">Delete</button></div>}
      {asking && <Confirm title="Delete from calendar?" text={`"${event.title}" will be removed for everyone.`} action="Delete" busy={busy} onYes={remove} onClose={() => setAsking(false)} />}
    </Modal>
  );
}

// Team Calendar: task deadlines, meetings, events and reminders. Click one to open it.
export default function TeamCalendar({ team, version, onOpenTask }) {
  const now = new Date();
  const todayKey = key(now);
  const [cursor, setCursor] = useState({ year: now.getFullYear(), month: now.getMonth() });
  const [selected, setSelected] = useState(todayKey);
  const [data, setData] = useState({ tasks: [], events: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(null); // a Date
  const [openEvent, setOpenEvent] = useState(null);
  const grid = useMemo(() => buildGrid(cursor.year, cursor.month), [cursor]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get(`/teams/${team.id}/calendar`, { params: { from: key(grid[0]), to: key(grid[41]) } });
      setData(data);
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [team.id, grid]);
  useEffect(() => { load(); }, [load, version]);

  const byDay = useMemo(() => {
    const map = {};
    const put = (d, item) => (map[key(new Date(d))] ||= []).push(item);
    for (const t of data.tasks) put(t.dueAt, { type: "task", at: t.dueAt, t });
    for (const e of data.events) put(e.startsAt, { type: "event", at: e.startsAt, e });
    for (const list of Object.values(map)) list.sort((a, b) => new Date(a.at) - new Date(b.at));
    return map;
  }, [data]);

  const step = (n) => {
    const d = new Date(cursor.year, cursor.month + n, 1);
    setCursor({ year: d.getFullYear(), month: d.getMonth() });
    setSelected(key(d));
  };
  const monthLabel = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(new Date(cursor.year, cursor.month, 1));
  const selectedDate = new Date(...selected.split("-").map((v, i) => (i === 1 ? Number(v) - 1 : Number(v))));
  const selectedItems = byDay[selected] || [];
  const open = (item) => (item.type === "task" ? onOpenTask(item.t.id) : setOpenEvent(item.e));
  const nav = "flex h-10 min-w-10 items-center justify-center rounded-lg border border-line bg-surface px-3 text-sm hover:bg-canvas";

  const label = (item) => (item.type === "task" ? item.t.title : item.e.title);
  const chipCls = (item) => (item.type === "task" ? TASK_CHIP[item.t.status] : KIND[item.e.kind]?.chip);
  const dotCls = (item) => (item.type === "task" ? STATUS[item.t.status].dot : KIND[item.e.kind]?.dot);

  return (
    <section className={card} aria-label="Project calendar">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-ink">{monthLabel}</h2>
        <div className="flex flex-wrap items-center gap-2">
          {can.manageEvents(team.myRole) && <button onClick={() => setAdding(selectedDate)} className={btnGhost}>+ Add event</button>}
          <button onClick={() => step(-1)} aria-label="Previous month" className={nav}>&lsaquo;</button>
          <button onClick={() => { setCursor({ year: now.getFullYear(), month: now.getMonth() }); setSelected(todayKey); }} className={nav}>Today</button>
          <button onClick={() => step(1)} aria-label="Next month" className={nav}>&rsaquo;</button>
        </div>
      </div>

      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-medium" /> Task deadline</span>
        {Object.values(KIND).map((k) => <span key={k.label} className="flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${k.dot}`} /> {k.label}</span>)}
      </p>

      {error && <p role="alert" className="mt-3 rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}

      <div className={`mt-3 overflow-hidden rounded-xl border border-line ${loading ? "opacity-70" : ""}`}>
        <div className="grid grid-cols-7 border-b border-line bg-canvas text-center text-[11px] font-medium uppercase tracking-wide text-muted sm:text-xs">
          {WEEKDAYS.map((w) => <div key={w} className="py-2">{w}</div>)}
        </div>
        <div className="grid grid-cols-7">
          {grid.map((day, i) => {
            const k = key(day);
            const list = byDay[k] || [];
            const inMonth = day.getMonth() === cursor.month;
            return (
              <div
                key={k}
                onClick={() => setSelected(k)}
                className={`min-h-14 cursor-pointer border-b border-r border-line p-1 sm:min-h-24 ${inMonth ? "" : "bg-canvas/60"} ${i % 7 === 6 ? "border-r-0" : ""} ${k === selected ? "bg-brand-soft/50 sm:ring-2 sm:ring-inset sm:ring-brand/40" : ""}`}
              >
                <span className={`mx-auto flex h-6 w-6 items-center justify-center rounded-full text-xs sm:mx-0 ${k === todayKey ? "bg-brand font-semibold text-on-brand" : inMonth ? "text-ink" : "text-muted"}`}>{day.getDate()}</span>
                <div className="mt-1 flex flex-wrap justify-center gap-0.5 sm:hidden">
                  {list.slice(0, 4).map((item, n) => <span key={n} className={`h-1.5 w-1.5 rounded-full ${dotCls(item)}`} />)}
                </div>
                <ul className="mt-1 hidden space-y-0.5 sm:block">
                  {list.slice(0, 3).map((item, n) => (
                    <li key={n}>
                      <button onClick={(e) => { e.stopPropagation(); open(item); }} title={label(item)} className={`block w-full truncate rounded px-1 py-0.5 text-left text-xs ${chipCls(item)}`}>
                        {timeOf(item.at)} {label(item)}
                      </button>
                    </li>
                  ))}
                  {list.length > 3 && <li className="px-1 text-xs text-muted">+{list.length - 3} more</li>}
                </ul>
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-4">
        <h3 className="text-sm font-semibold text-ink">{new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long" }).format(selectedDate)}</h3>
        {selectedItems.length === 0 ? (
          <p className="mt-2 rounded-xl border border-dashed border-line py-5 text-center text-sm text-muted">Nothing on this day.</p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {selectedItems.map((item, n) => (
              <li key={n}>
                <button onClick={() => open(item)} className="flex w-full items-center gap-3 rounded-lg border border-line bg-surface px-3 py-2 text-left text-sm hover:shadow-sm">
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dotCls(item)}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-ink">{label(item)}</span>
                    <span className="block text-xs text-muted">{timeOf(item.at)} - {item.type === "task" ? `Task deadline - ${item.t.assignee?.name}` : KIND[item.e.kind]?.label}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {adding && <EventForm team={team} day={adding} onSaved={() => { setAdding(null); load(); }} onClose={() => setAdding(null)} />}
      {openEvent && <EventDetail team={team} event={openEvent} onDeleted={() => { setOpenEvent(null); load(); }} onClose={() => setOpenEvent(null)} />}
    </section>
  );
}
