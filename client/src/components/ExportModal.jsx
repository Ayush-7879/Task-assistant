import { useEffect, useMemo, useRef, useState } from "react";
import { formatDue } from "../utils/dates.js";
import Modal from "./Modal.jsx";
import api, { errorMessage } from "../api/axios.js";

const FORMATS = [
  { id: "xlsx", label: "Excel", hint: "Formatted sheets, ready to filter", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
  { id: "pdf", label: "PDF", hint: "A clean report to print or send", mime: "application/pdf" },
];
const STATUSES = [
  { id: "all", label: "All" },
  { id: "upcoming", label: "Upcoming" },
  { id: "pending", label: "Pending" },
  { id: "completed", label: "Completed" },
];

// Upcoming: not done and due from now on. Pending: everything not done yet, late ones included.
const matches = (t, status) => {
  const done = t.status === "completed";
  if (status === "completed") return done;
  if (status === "pending") return !done;
  if (status === "upcoming") return !done && t.dueAt && new Date(t.dueAt) >= new Date();
  return true;
};

const pad = (n) => String(n).padStart(2, "0");
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const niceDay = (d) => new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" }).format(d);
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

// An error from a file download arrives as a Blob, so read the message out of it.
async function readError(err) {
  const data = err.response?.data;
  if (data instanceof Blob) {
    try {
      const body = JSON.parse(await data.text());
      if (body?.error?.message) return body.error.message;
    } catch {
      /* not JSON: fall through */
    }
  }
  return errorMessage(err);
}

const field =
  "mt-1 min-h-11 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20";
const seg = (on) =>
  `min-h-10 flex-1 rounded-lg border px-3 text-sm font-medium ${on ? "border-ink bg-brand text-on-brand" : "border-line bg-surface text-muted hover:bg-canvas"}`;

const dot = { high: "bg-high", medium: "bg-medium", low: "bg-low" };

// Pick a period, tick the tasks to include, choose a file type, then download the file or share it.
export default function ExportModal({ onClose }) {
  const now = new Date();
  const [from, setFrom] = useState(dayKey(new Date(now.getFullYear(), now.getMonth(), 1)));
  const [to, setTo] = useState(dayKey(new Date(now.getFullYear(), now.getMonth() + 1, 0)));
  const [allYears, setAllYears] = useState(false); // every task of every year, with or without a due date
  const [list, setList] = useState(null); // tasks in the period, or null while loading
  const [picked, setPicked] = useState(() => new Set()); // ids of the ticked tasks
  const [status, setStatus] = useState("all");
  const [format, setFormat] = useState("xlsx");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const today = new Date();
  const ranges = [
    { label: "Next month", from: new Date(today.getFullYear(), today.getMonth() + 1, 1), to: new Date(today.getFullYear(), today.getMonth() + 2, 0) },
    { label: "This month", from: new Date(today.getFullYear(), today.getMonth(), 1), to: new Date(today.getFullYear(), today.getMonth() + 1, 0) },
    { label: "Next 7 days", from: today, to: addDays(today, 6) },
    { label: "Next 30 days", from: today, to: addDays(today, 29) },
    { label: "Last 7 days", from: addDays(today, -6), to: today },
    { label: "Last 30 days", from: addDays(today, -29), to: today },
    { label: "This year", from: new Date(today.getFullYear(), 0, 1), to: new Date(today.getFullYear(), 11, 31) },
  ];

  // Which quick period the dates match right now ("custom" when they were typed by hand).
  const current = ranges.find((r) => dayKey(r.from) === from && dayKey(r.to) === to)?.label || "custom";

  const [periodOpen, setPeriodOpen] = useState(false);
  const periodRef = useRef(null);
  useEffect(() => {
    if (!periodOpen) return undefined;
    const away = (e) => !periodRef.current?.contains(e.target) && setPeriodOpen(false);
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [periodOpen]);
  const pickPeriod = (id) => {
    setPeriodOpen(false);
    if (id === "all") return setAllYears(true);
    const r = ranges.find((x) => x.label === id);
    if (!r) return;
    setAllYears(false);
    setFrom(dayKey(r.from));
    setTo(dayKey(r.to));
  };

  const invalid = !allYears && (!from || !to || to < from);

  // Show the tasks that fall in the period, all ticked to begin with.
  useEffect(() => {
    if (invalid) return undefined;
    let current = true;
    setList(null);
    const start = new Date(`${from}T00:00:00`);
    const end = new Date(`${to}T23:59:59.999`);
    api
      .get("/tasks", { params: allYears ? {} : { from: start.toISOString(), to: end.toISOString() } })
      .then(({ data }) => {
        if (!current) return;
        const rows = data.filter((t) => (allYears || t.dueAt) && matches(t, status));
        setList(rows);
        setPicked(new Set(rows.map((t) => t.id)));
      })
      .catch((err) => current && (setList([]), setError(errorMessage(err))));
    return () => {
      current = false;
    };
  }, [from, to, status, invalid, allYears]);

  const toggle = (id) =>
    setPicked((p) => {
      const next = new Set(p);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const allPicked = list && list.length > 0 && picked.size === list.length;
  const nothing = !list || picked.size === 0;
  const chosen = useMemo(() => (list ? list.filter((t) => picked.has(t.id)) : []), [list, picked]);
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  const build = async () => {
    // Everything ticked is asked for by period (or "all"), not by a long list of ids that would not fit in the address.
    const everyOne = list && chosen.length === list.length;
    const params = allYears
      ? everyOne ? { all: 1, status, format } : { all: 1, status, format, ids: chosen.map((t) => t.id).join(",") }
      : everyOne ? { from, to, status, format } : { from, to, status, format, ids: chosen.map((t) => t.id).join(",") };
    const { data } = await api.get("/tasks/export", { params, responseType: "blob", timeout: 120000 });
    const info = FORMATS.find((f) => f.id === format);
    return new File([data], allYears ? `tasks_all_years.${format}` : `tasks_${from}_to_${to}.${format}`, { type: info.mime });
  };

  // The browser only opens the share sheet right after a tap, so on phones the file is built ahead of
  // time (as soon as the choice settles) and Share uses it at once instead of waiting for the server.
  const key = `${allYears}|${from}|${to}|${format}|${chosen.map((t) => t.id).join(",")}`;
  const [ready, setReady] = useState(null); // { key, file }
  useEffect(() => {
    if (!canShare || invalid || nothing) return undefined;
    let current = true;
    const timer = setTimeout(() => {
      build()
        .then((file) => current && setReady({ key, file }))
        .catch(() => {});
    }, 350);
    return () => {
      current = false;
      clearTimeout(timer);
    };
    // build() reads the same values that are in key
  }, [key, canShare, invalid, nothing]);
  const prepared = ready && ready.key === key ? ready.file : null;

  const save = (file) => {
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  // Try the file as it is, then with a plain type, because some browsers only accept known types.
  const shareFile = async (file) => {
    const data = { title: "Task report", text: allYears ? "All my tasks" : `Tasks from ${from} to ${to}` };
    const options = [file, new File([file], file.name, { type: "application/octet-stream" })];
    for (const f of options) {
      if (!navigator.canShare || navigator.canShare({ files: [f] })) {
        await navigator.share({ ...data, files: [f] });
        return true;
      }
    }
    return false;
  };

  const run = async (action) => {
    setBusy(action);
    setError("");
    setDone("");
    try {
      const file = action === "share" && prepared ? prepared : await build();
      if (action === "share") {
        if (await shareFile(file)) {
          setDone("Shared.");
        } else {
          // This browser cannot share this kind of file: save it, so it can be attached anywhere.
          save(file);
          setDone(`This browser cannot share ${format === "pdf" ? "PDF" : "Excel"} files directly, so ${file.name} was downloaded. Attach it in WhatsApp or Email.`);
        }
      } else {
        save(file);
        setDone(`Downloaded ${file.name}`);
      }
    } catch (err) {
      if (err.name === "NotAllowedError") setError("The share window did not open. Tap Share again.");
      else if (err.name !== "AbortError") setError(err.response ? await readError(err) : err.message || errorMessage(err)); // AbortError = the share sheet was closed
    } finally {
      setBusy("");
    }
  };

  return (
    <Modal title="Export tasks" onClose={onClose}>
      <p className="text-sm text-muted">Pick a period (or All years), tick the tasks you want, then download or share them. A period only has tasks with a due date; All years has every task.</p>

      <div className="mt-4">
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm font-medium">
            From
            <input
              type="date"
              value={from}
              disabled={allYears}
              onChange={(e) => {
                setAllYears(false);
                setFrom(e.target.value);
                if (e.target.value && to && e.target.value > to) setTo(e.target.value); // keep the period valid
              }}
              className={field}
            />
          </label>
          <label className="block text-sm font-medium">
            To
            <input
              type="date"
              value={to}
              disabled={allYears}
              onChange={(e) => {
                setAllYears(false);
                setTo(e.target.value);
                if (e.target.value && from && e.target.value < from) setFrom(e.target.value);
              }}
              className={field}
            />
          </label>
        </div>
        <div className="relative mt-2" ref={periodRef}>
          <button
            type="button"
            onClick={() => setPeriodOpen((o) => !o)}
            aria-haspopup="listbox"
            aria-expanded={periodOpen}
            className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 text-sm hover:bg-canvas"
          >
            <span className="min-w-0 truncate">
              <span className="text-muted">Period: </span>
              <b className="font-semibold text-ink">{allYears ? "All years (every task)" : current === "custom" ? "Custom dates" : current}</b>
            </span>
            <svg className={`shrink-0 text-muted transition-transform ${periodOpen ? "rotate-180" : ""}`} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
          </button>
          {periodOpen && (
            <ul role="listbox" aria-label="Period" className="absolute left-0 right-0 z-20 mt-1 max-h-64 overflow-y-auto rounded-xl border border-line bg-surface py-1 shadow-lg">
              {[...ranges.map((r) => ({ id: r.label, label: r.label, hint: `${niceDay(r.from)} - ${niceDay(r.to)}` })), { id: "all", label: "All years (every task)", hint: "Every task, with or without a due date" }].map((o) => {
                const on = o.id === "all" ? allYears : !allYears && current === o.id;
                return (
                  <li key={o.id} role="option" aria-selected={on}>
                    <button
                      type="button"
                      onClick={() => pickPeriod(o.id)}
                      className={`flex min-h-11 w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-sm hover:bg-canvas ${on ? "bg-brand-soft/50 font-semibold text-ink" : "text-ink"}`}
                    >
                      <span>{o.label}</span>
                      <span className="flex items-center gap-2 text-xs font-normal text-muted">
                        <span className="hidden sm:inline">{o.hint}</span>
                        {on && <span className="text-brand" aria-hidden="true">✓</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        {to && from && to < from && <p className="mt-2 text-xs text-high">The end date must not be before the start date.</p>}
      </div>

      <div className="mt-4">
        <p className="text-sm font-medium">Tasks</p>
        <div className="mt-1 flex flex-wrap gap-2" role="group" aria-label="Which tasks">
          {STATUSES.map((s) => (
            <button key={s.id} type="button" onClick={() => setStatus(s.id)} aria-pressed={status === s.id} className={seg(status === s.id)}>
              {s.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-medium">
            Choose tasks {list ? <span className="font-normal text-muted">({picked.size} of {list.length} selected)</span> : ""}
          </p>
          {list && list.length > 0 && (
            <button
              type="button"
              onClick={() => setPicked(allPicked ? new Set() : new Set(list.map((t) => t.id)))}
              className="min-h-9 rounded-md px-2 text-xs font-medium text-brand hover:bg-brand-soft"
            >
              {allPicked ? "Clear all" : "Select all"}
            </button>
          )}
        </div>
        <div className="mt-1 max-h-56 overflow-y-auto rounded-xl border border-line">
          {list === null && !invalid && <p className="px-3 py-6 text-center text-sm text-muted">Loading tasks...</p>}
          {invalid && <p className="px-3 py-6 text-center text-sm text-muted">Choose a valid period.</p>}
          {list && list.length === 0 && <p className="px-3 py-6 text-center text-sm text-muted">{allYears ? "No tasks yet." : "No tasks in this period."}</p>}
          {list && list.length > 0 && (
            <ul className="divide-y divide-line">
              {list.map((t) => {
                const isDone = t.status === "completed";
                return (
                  <li key={t.id}>
                    <label className="flex cursor-pointer items-start gap-3 px-3 py-2.5 hover:bg-canvas">
                      <input type="checkbox" checked={picked.has(t.id)} onChange={() => toggle(t.id)} className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-brand" />
                      <span className="min-w-0 flex-1">
                        <span className={`block break-words text-sm font-medium ${isDone ? "text-muted line-through" : "text-ink"}`}>{t.title}</span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
                          <span className={`inline-block h-2 w-2 rounded-full ${dot[t.priority] || dot.medium}`} />
                          {t.dueAt ? formatDue(t.dueAt) : "No due date"}
                          {t.category ? ` · ${t.category.name}` : ""}
                        </span>
                      </span>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${isDone ? "bg-low-soft text-low" : "bg-medium-soft text-medium"}`}>
                        {isDone ? "Done" : "Pending"}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      <div className="mt-4">
        <p className="text-sm font-medium">File type</p>
        <div className="mt-1 grid grid-cols-2 gap-2" role="group" aria-label="File type">
          {FORMATS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFormat(f.id)}
              aria-pressed={format === f.id}
              className={`rounded-xl border p-3 text-left ${format === f.id ? "border-brand bg-brand-soft ring-1 ring-brand/40" : "border-line bg-surface hover:bg-canvas"}`}
            >
              <span className="block text-sm font-semibold text-ink">{f.label}</span>
              <span className="mt-0.5 block text-xs text-muted">{f.hint}</span>
            </button>
          ))}
        </div>
      </div>

      {error && <p role="alert" className="mt-4 rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}
      {done && <p role="status" className="mt-4 rounded-lg bg-low-soft px-3 py-2 text-sm text-low">{done}</p>}

      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button onClick={onClose} className="min-h-11 rounded-lg border border-line px-4 py-2 text-sm hover:bg-canvas">Close</button>
        {canShare && (
          <button
            onClick={() => run("share")}
            disabled={invalid || nothing || Boolean(busy)}
            className="min-h-11 rounded-lg border border-brand px-4 py-2 text-sm font-medium text-brand hover:bg-brand-soft disabled:opacity-50"
          >
            {busy === "share" ? "Sharing..." : !prepared && !nothing && !invalid ? "Preparing file..." : `Share ${picked.size}`}
          </button>
        )}
        <button
          onClick={() => run("download")}
          disabled={invalid || nothing || Boolean(busy)}
          className="min-h-11 rounded-lg bg-brand px-4 py-2 text-sm font-medium text-on-brand hover:bg-brand-dark disabled:opacity-50"
        >
          {busy === "download" ? "Preparing..." : `Download ${format === "pdf" ? "PDF" : "Excel"} (${picked.size})`}
        </button>
      </div>
    </Modal>
  );
}
