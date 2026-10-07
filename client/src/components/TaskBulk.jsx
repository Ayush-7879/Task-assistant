import { useEffect, useRef, useState } from "react";
import api, { errorMessage } from "../api/axios.js";

// Select-all row, bulk-action toolbar and Export menu for the task list (Home page).

const FORMATS = [
  { id: "xlsx", label: "Excel (.xlsx)", hint: "Formatted sheet with filters", ext: "xlsx" },
  { id: "pdf", label: "PDF", hint: "A report to print or send", ext: "pdf" },
];

const Icon = ({ d, className = "h-4 w-4" }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d}
  </svg>
);
const ICON = {
  download: <><path d="M12 3v12" /><path d="m7 11 5 5 5-5" /><path d="M5 21h14" /></>,
  check: <path d="m5 12 5 5 9-10" />,
  undo: <><path d="M9 14 4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></>,
  trash: <><path d="M4 7h16" /><path d="M10 11v6M14 11v6" /><path d="M6 7l1 13h10l1-13" /><path d="M9 7V4h6v3" /></>,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  more: <><circle cx="5" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="19" cy="12" r="1.2" /></>,
  chevron: <path d="m6 9 6 6 6-6" />,
};

const pad = (n) => String(n).padStart(2, "0");
const todayStamp = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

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

// Asks the server for the file, then saves it. ids = null exports every task. Returns { count, name }.
export async function downloadTasks({ format, ids }) {
  const { data, headers } = await api.post("/tasks/export-table", { format, ...(ids && { ids }) }, { responseType: "blob", timeout: 120000 });
  const name = `tasks_export_${todayStamp()}.${format}`;
  const url = URL.createObjectURL(data);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  const count = Number(headers["x-export-count"]);
  return { count: Number.isFinite(count) && count > 0 ? count : ids?.length || 0, name };
}

// Closes a dropdown when the user clicks elsewhere or presses Escape.
export function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => !ref.current?.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return { open, setOpen, ref };
}

const menuCls = "absolute z-30 mt-1 w-64 origin-top overflow-hidden rounded-xl border border-line bg-surface py-1 shadow-lg";
const itemCls = "flex min-h-11 w-full items-center gap-3 px-3 py-1.5 text-left text-sm text-ink transition-colors hover:bg-canvas disabled:opacity-50";

// Export button with a small menu. With tasks ticked it offers "Selected"; it always offers "All tasks".
// fixedScope="selected" is used by the bulk toolbar, where only the ticked tasks make sense.
export function ExportMenu({ selectedIds, fixedScope, label = "Export", onExported, onError, align = "right", buttonClass }) {
  const { open, setOpen, ref } = usePopover();
  const [scope, setScope] = useState(selectedIds.length ? "selected" : "all");
  const [busy, setBusy] = useState("");

  // Follow the selection: ticking tasks switches to "Selected", clearing them back to "All".
  useEffect(() => {
    setScope(selectedIds.length ? "selected" : "all");
  }, [selectedIds.length]);

  const use = fixedScope || scope;
  const run = async (format) => {
    setBusy(format);
    try {
      const result = await downloadTasks({ format, ids: use === "selected" ? selectedIds : null });
      setOpen(false);
      onExported(result);
    } catch (err) {
      setOpen(false);
      onError(err.response ? await readError(err) : err.message || errorMessage(err));
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={Boolean(busy)}
        className={buttonClass || "inline-flex min-h-10 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm font-medium text-ink transition-colors hover:bg-canvas disabled:opacity-60"}
      >
        {busy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" /> : <Icon d={ICON.download} />}
        {busy ? "Preparing file..." : label}
        {!fixedScope && !busy && <Icon d={ICON.chevron} className={`h-3.5 w-3.5 text-muted transition-transform ${open ? "rotate-180" : ""}`} />}
      </button>

      {open && (
        <div role="menu" className={`${menuCls} ${align === "right" ? "right-0" : "left-0"}`}>
          {!fixedScope && (
            <div className="border-b border-line px-3 pb-2 pt-1.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">What to export</p>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="What to export">
                {[
                  ["selected", `Selected (${selectedIds.length})`, selectedIds.length === 0],
                  ["all", "All tasks", false],
                ].map(([id, text, off]) => (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={scope === id}
                    disabled={off}
                    onClick={() => setScope(id)}
                    className={`min-h-9 rounded-lg border px-2 text-xs font-medium transition-colors disabled:opacity-40 ${scope === id ? "border-brand bg-brand-soft text-brand-dark" : "border-line text-muted hover:bg-canvas"}`}
                  >
                    {text}
                  </button>
                ))}
              </div>
              {selectedIds.length === 0 && <p className="mt-1.5 text-xs text-muted">No task is selected, so every task will be exported.</p>}
            </div>
          )}
          {fixedScope && <p className="px-3 pb-1 pt-1.5 text-xs font-semibold uppercase tracking-wide text-muted">Export {selectedIds.length} selected</p>}
          {FORMATS.map((f) => (
            <button key={f.id} type="button" role="menuitem" onClick={() => run(f.id)} disabled={Boolean(busy)} className={itemCls}>
              <span className="flex-1">
                <span className="block font-medium">{f.label}</span>
                <span className="block text-xs text-muted">{f.hint}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// The row above the list: a Select All checkbox (checked, empty or in-between) and the Export button.
export function SelectAllRow({ total, selectedCount, onToggleAll, children }) {
  const box = useRef(null);
  const all = total > 0 && selectedCount === total;
  const some = selectedCount > 0 && !all;
  useEffect(() => {
    if (box.current) box.current.indeterminate = some;
  }, [some]);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <label className="flex min-h-10 cursor-pointer select-none items-center gap-2.5 rounded-lg px-1 pr-3 text-sm font-medium text-ink hover:bg-canvas">
        <input
          ref={box}
          type="checkbox"
          checked={all}
          onChange={onToggleAll}
          disabled={total === 0}
          aria-label="Select all visible tasks"
          className="h-5 w-5 cursor-pointer rounded accent-brand disabled:cursor-not-allowed"
        />
        Select All
        <span className="font-normal text-muted">({total})</span>
      </label>
      {children}
    </div>
  );
}

// Shown while one or more tasks are ticked. Buttons from sm up; one "Actions" menu on phones.
export function BulkToolbar({ ids, busy, onExported, onError, onComplete, onPending, onDelete, onClear }) {
  const actions = useRef(null);
  const menu = usePopover();
  const n = ids.length;
  const [exportBusy, setExportBusy] = useState("");

  const phoneExport = async (format) => {
    menu.setOpen(false);
    setExportBusy(format);
    try {
      onExported(await downloadTasks({ format, ids }));
    } catch (err) {
      onError(err.response ? await readError(err) : err.message || errorMessage(err));
    } finally {
      setExportBusy("");
    }
  };

  const btn = "inline-flex min-h-10 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm font-medium text-ink transition-colors hover:bg-canvas disabled:opacity-50";
  return (
    <div
      role="region"
      aria-label="Bulk actions"
      ref={actions}
      className="sticky top-2 z-20 flex animate-[bulkIn_.18s_ease-out] flex-wrap items-center gap-2 rounded-xl border border-brand/30 bg-brand-soft px-3 py-2 shadow-md"
    >
      <p className="flex items-center gap-2 text-sm font-semibold text-brand-dark" aria-live="polite">
        <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-brand px-1.5 text-xs text-on-brand">{n}</span>
        {n === 1 ? "1 task selected" : `${n} tasks selected`}
      </p>

      {/* sm and up: the buttons in a row */}
      <div className="ml-auto hidden flex-wrap items-center gap-2 sm:flex">
        <ExportMenu selectedIds={ids} fixedScope="selected" label="Export Selected" onExported={onExported} onError={onError} />
        <button type="button" onClick={onComplete} disabled={busy} className={btn}><Icon d={ICON.check} />Mark as Completed</button>
        <button type="button" onClick={onPending} disabled={busy} className={btn}><Icon d={ICON.undo} />Mark as Pending</button>
        <button type="button" onClick={onDelete} disabled={busy} className={`${btn} border-high/40 text-high hover:bg-high-soft`}><Icon d={ICON.trash} />Delete Selected</button>
        <button type="button" onClick={onClear} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-muted transition-colors hover:text-ink"><Icon d={ICON.x} />Clear Selection</button>
      </div>

      {/* phones: one compact menu */}
      <div className="relative ml-auto sm:hidden" ref={menu.ref}>
        <button type="button" onClick={() => menu.setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={menu.open} disabled={busy || Boolean(exportBusy)} className={btn}>
          {exportBusy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" /> : <Icon d={ICON.more} />}
          {exportBusy ? "Preparing..." : "Actions"}
        </button>
        {menu.open && (
          <div role="menu" className={`${menuCls} right-0`}>
            <p className="px-3 pb-1 pt-1.5 text-xs font-semibold uppercase tracking-wide text-muted">Export selected</p>
            {FORMATS.map((f) => (
              <button key={f.id} type="button" role="menuitem" onClick={() => phoneExport(f.id)} className={itemCls}><Icon d={ICON.download} />{f.label}</button>
            ))}
            <div className="my-1 border-t border-line" />
            <button type="button" role="menuitem" onClick={() => { menu.setOpen(false); onComplete(); }} className={itemCls}><Icon d={ICON.check} />Mark as Completed</button>
            <button type="button" role="menuitem" onClick={() => { menu.setOpen(false); onPending(); }} className={itemCls}><Icon d={ICON.undo} />Mark as Pending</button>
            <button type="button" role="menuitem" onClick={() => { menu.setOpen(false); onDelete(); }} className={`${itemCls} text-high`}><Icon d={ICON.trash} />Delete Selected</button>
            <div className="my-1 border-t border-line" />
            <button type="button" role="menuitem" onClick={() => { menu.setOpen(false); onClear(); }} className={itemCls}><Icon d={ICON.x} />Clear Selection</button>
          </div>
        )}
      </div>
    </div>
  );
}
