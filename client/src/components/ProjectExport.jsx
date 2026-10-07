import { useEffect, useState } from "react";
import api, { errorMessage } from "../api/axios.js";
import { usePopover } from "./TaskBulk.jsx";

const FORMATS = [
  { id: "xlsx", label: "Excel (.xlsx)", hint: "Formatted sheet with filters" },
  { id: "pdf", label: "PDF", hint: "A report to print or send" },
];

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

// "Export / Share" for projects: one file (Excel or PDF) with the tasks of the projects ticked in the menu.
// On the projects list pass `projects` (tick all, or one by one); inside a project pass `fixed`.
export default function ProjectExport({ projects = [], fixed = null, className = "" }) {
  const { open, setOpen, ref } = usePopover();
  const [picked, setPicked] = useState(() => new Set(fixed ? [fixed.id] : projects.length === 1 ? [projects[0].id] : []));
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState(null); // { ok, text }
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function" && typeof navigator.canShare === "function";

  // Forget ticks for projects that are gone.
  useEffect(() => {
    if (fixed) return;
    setPicked((prev) => {
      const ids = new Set(projects.map((p) => p.id));
      const next = new Set([...prev].filter((id) => ids.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [projects, fixed]);
  useEffect(() => {
    if (!msg) return undefined;
    const t = setTimeout(() => setMsg(null), 5000);
    return () => clearTimeout(t);
  }, [msg]);

  const allTicked = !fixed && projects.length > 0 && picked.size === projects.length;
  const toggle = (id) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleAll = () => setPicked(allTicked ? new Set() : new Set(projects.map((p) => p.id)));

  // mode: "download" saves the file, "share" opens the phone's share sheet.
  const run = async (format, mode) => {
    setBusy(`${mode}-${format}`);
    try {
      const body = allTicked && projects.length > 1 ? { format, all: true } : { format, ids: [...picked] };
      const { data, headers } = await api.post("/teams/export", body, { responseType: "blob", timeout: 120000 });
      const name = /filename="([^"]+)"/.exec(headers["content-disposition"] || "")?.[1] || `project_tasks.${format}`;
      const n = Number(headers["x-export-count"]) || 0;
      const done = `${n} ${n === 1 ? "task" : "tasks"} ${mode === "share" ? "ready to share" : "exported successfully"}.`;
      if (mode === "share") {
        const file = new File([data], name, { type: data.type });
        if (!navigator.canShare({ files: [file] })) throw new Error("This device cannot share files. Use Download instead.");
        try {
          await navigator.share({ files: [file], title: name });
        } catch (err) {
          if (err?.name === "AbortError") return; // the person closed the share sheet
          throw err;
        }
      } else {
        const url = URL.createObjectURL(data);
        const a = document.createElement("a");
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      }
      setOpen(false);
      setMsg({ ok: true, text: done });
    } catch (err) {
      setOpen(false);
      setMsg({ ok: false, text: err.response ? await readError(err) : err.message || errorMessage(err) });
    } finally {
      setBusy("");
    }
  };

  const none = picked.size === 0;
  const itemCls = "flex min-h-11 w-full items-center justify-between px-3 py-1.5 text-left text-sm text-ink transition-colors hover:bg-canvas disabled:opacity-50";
  return (
    <div className={`relative ${className}`} ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        disabled={Boolean(busy) || (!fixed && projects.length === 0)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-canvas disabled:opacity-60"
      >
        {busy ? (
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />
        ) : (
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12" /><path d="m7 11 5 5 5-5" /><path d="M5 21h14" /></svg>
        )}
        {busy ? "Preparing file..." : "Export / Share"}
      </button>

      {open && (
        <div role="menu" className="absolute right-0 z-30 mt-1 w-72 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-line bg-surface py-1 shadow-lg">
          {!fixed && (
            <div className="border-b border-line px-3 pb-2 pt-1.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">Projects</p>
                {projects.length > 1 && (
                  <button type="button" onClick={toggleAll} className="text-xs font-semibold text-brand hover:underline">
                    {allTicked ? "Clear all" : "Select all"}
                  </button>
                )}
              </div>
              <ul className="mt-1 max-h-48 overflow-y-auto">
                {projects.map((p) => (
                  <li key={p.id}>
                    <label className="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-md px-1 text-sm text-ink hover:bg-canvas">
                      <input type="checkbox" checked={picked.has(p.id)} onChange={() => toggle(p.id)} className="h-4 w-4 accent-brand" />
                      <span className="truncate">{p.name}</span>
                    </label>
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-xs text-muted">{none ? "Tick one or more projects" : `${picked.size} of ${projects.length} selected`}</p>
            </div>
          )}
          <p className="px-3 pb-1 pt-1.5 text-xs font-semibold uppercase tracking-wide text-muted">Download</p>
          {FORMATS.map((f) => (
            <button key={f.id} type="button" role="menuitem" onClick={() => run(f.id, "download")} disabled={Boolean(busy) || none} className={`${itemCls} flex-col !items-start !justify-center`}>
              <span className="font-medium">{f.label}</span>
              <span className="text-xs text-muted">{f.hint}</span>
            </button>
          ))}
          {canShare && (
            <>
              <p className="border-t border-line px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-muted">Share</p>
              {FORMATS.map((f) => (
                <button key={f.id} type="button" role="menuitem" onClick={() => run(f.id, "share")} disabled={Boolean(busy) || none} className={itemCls}>
                  <span className="font-medium">Share {f.id === "xlsx" ? "Excel" : "PDF"}</span>
                  <span className="text-xs text-muted">WhatsApp, email...</span>
                </button>
              ))}
            </>
          )}
        </div>
      )}

      {msg && (
        <div role={msg.ok ? "status" : "alert"} className={`fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 animate-[bulkIn_.2s_ease-out] rounded-xl p-4 text-sm font-medium shadow-xl md:bottom-4 ${msg.ok ? "bg-brand text-on-brand" : "bg-high-soft text-high"}`}>
          {msg.text}
        </div>
      )}
    </div>
  );
}
