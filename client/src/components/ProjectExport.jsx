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

// Export button for projects: downloads every task of a project as CSV, Excel or PDF.
// On the projects list pass `projects` (a menu picks which one); inside a project pass `fixed`.
export default function ProjectExport({ projects = [], fixed = null, className = "" }) {
  const { open, setOpen, ref } = usePopover();
  const [pick, setPick] = useState(fixed?.id || projects[0]?.id || "");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState(null); // { ok, text }

  useEffect(() => {
    if (!fixed && !projects.some((p) => p.id === pick)) setPick(projects[0]?.id || "");
  }, [projects, pick, fixed]);
  useEffect(() => {
    if (!msg) return undefined;
    const t = setTimeout(() => setMsg(null), 5000);
    return () => clearTimeout(t);
  }, [msg]);

  const run = async (format) => {
    setBusy(format);
    try {
      const { data, headers } = await api.post(`/teams/${pick}/export`, { format }, { responseType: "blob", timeout: 120000 });
      const name = /filename="([^"]+)"/.exec(headers["content-disposition"] || "")?.[1] || `project_tasks.${format}`;
      const url = URL.createObjectURL(data);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      const n = Number(headers["x-export-count"]) || 0;
      setOpen(false);
      setMsg({ ok: true, text: `${n} ${n === 1 ? "task" : "tasks"} exported successfully.` });
    } catch (err) {
      setOpen(false);
      setMsg({ ok: false, text: err.response ? await readError(err) : err.message || errorMessage(err) });
    } finally {
      setBusy("");
    }
  };

  return (
    <div className={`relative ${className}`} ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        disabled={Boolean(busy) || !pick}
        aria-haspopup="menu"
        aria-expanded={open}
        className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-canvas disabled:opacity-60"
      >
        {busy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" /> : (
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12" /><path d="m7 11 5 5 5-5" /><path d="M5 21h14" /></svg>
        )}
        {busy ? "Preparing file..." : "Export"}
      </button>

      {open && (
        <div role="menu" className="absolute right-0 z-30 mt-1 w-64 overflow-hidden rounded-xl border border-line bg-surface py-1 shadow-lg">
          {!fixed && projects.length > 1 && (
            <div className="border-b border-line px-3 pb-2 pt-1.5">
              <label className="text-xs font-semibold uppercase tracking-wide text-muted" htmlFor="export-project">Project</label>
              <select
                id="export-project"
                value={pick}
                onChange={(e) => setPick(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-lg border border-line bg-surface px-2 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
              >
                {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
          )}
          <p className="px-3 pb-1 pt-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
            Export tasks{fixed ? "" : projects.length === 1 ? ` of ${projects[0].name}` : ""}
          </p>
          {FORMATS.map((f) => (
            <button key={f.id} type="button" role="menuitem" onClick={() => run(f.id)} disabled={Boolean(busy)} className="flex min-h-11 w-full flex-col items-start justify-center px-3 py-1.5 text-left text-sm text-ink transition-colors hover:bg-canvas disabled:opacity-50">
              <span className="font-medium">{f.label}</span>
              <span className="text-xs text-muted">{f.hint}</span>
            </button>
          ))}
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
