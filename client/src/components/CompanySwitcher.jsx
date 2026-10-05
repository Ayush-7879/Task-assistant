import { useEffect, useRef, useState } from "react";
import { appPath } from "../utils/base.js";
import api, { COMPANY_KEY, errorMessage } from "../api/axios.js";

const readCurrent = () => {
  try {
    return localStorage.getItem(COMPANY_KEY) || "main";
  } catch {
    return "main";
  }
};

// Switch between the Main profile (everything) and a company (only its own tasks, categories, projects, calendar...).
// The choice is kept in this browser and sent with every request (see api/axios.js). Changing it reloads the app so
// every page starts fresh with the right data.
export default function CompanySwitcher({ userName }) {
  const [open, setOpen] = useState(false);
  const [companies, setCompanies] = useState([]);
  const [current] = useState(readCurrent);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [managing, setManaging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const box = useRef(null);

  useEffect(() => {
    api.get("/companies").then((r) => setCompanies(r.data)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!open) return;
    const away = (e) => !box.current?.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const currentCompany = companies.find((c) => c.id === current);
  // A company that was deleted elsewhere falls back to Main on the next request; show Main meanwhile.
  const label = currentCompany ? currentCompany.name : "Main profile";

  const go = (id) => {
    try {
      if (id === "main") localStorage.removeItem(COMPANY_KEY);
      else localStorage.setItem(COMPANY_KEY, id);
    } catch {
      /* storage blocked: the choice just will not stick */
    }
    window.location.assign(appPath("/"));
  };

  const add = async (e) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post("/companies", { name: name.trim() });
      go(data.id);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  // Renaming and deleting happen inside the menu (no browser pop-up boxes, which some browsers and app previews hide).
  const [renaming, setRenaming] = useState(null); // { id, value }
  const [deleting, setDeleting] = useState(null); // company id waiting for "Yes, delete"

  const saveRename = async (e) => {
    e.preventDefault();
    const next = renaming.value.trim();
    const c = companies.find((x) => x.id === renaming.id);
    if (!next || next === c?.name) return setRenaming(null);
    setError("");
    try {
      const { data } = await api.put(`/companies/${renaming.id}`, { name: next });
      setCompanies((list) => list.map((x) => (x.id === data.id ? data : x)));
      setRenaming(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const remove = async (c) => {
    setError("");
    try {
      await api.delete(`/companies/${c.id}`);
      if (c.id === current) return go("main");
      setCompanies((list) => list.filter((x) => x.id !== c.id));
      setDeleting(null);
    } catch (err) {
      setError(errorMessage(err));
      setDeleting(null);
    }
  };

  const row = (active) =>
    `flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-canvas ${active ? "font-semibold text-ink" : "text-ink"}`;
  const tick = (active) => (
    <svg className={active ? "text-brand" : "text-transparent"} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m5 12 5 5L20 7" />
    </svg>
  );

  return (
    <div className="relative min-w-0" ref={box}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        title={currentCompany ? `${currentCompany.name}. Switch company` : "Switch company"}
        className="flex max-w-full items-center gap-1.5 rounded-md text-xs text-muted hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
      >
        {/* Inside a company its name is shown here; in the Main profile the person's own name and "Main profile". */}
        {currentCompany ? (
          <span className="truncate font-medium text-ink">{currentCompany.name}</span>
        ) : (
          <>
            <span className="truncate">{userName}</span>
            <span className="shrink-0 rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand-dark">{label}</span>
          </>
        )}
        <svg className="shrink-0" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div role="menu" className="absolute left-0 top-full z-40 mt-2 w-72 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-line bg-surface shadow-lg">
          <p className="border-b border-line px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-muted">Work in</p>

          <button type="button" role="menuitemradio" aria-checked={current === "main"} onClick={() => go("main")} className={row(current === "main")}>
            {tick(current === "main")}
            <span className="min-w-0">
              <span className="block truncate">Main profile</span>
              <span className="block text-xs font-normal text-muted">Everything from all companies</span>
            </span>
          </button>

          {companies.map((c) =>
            renaming?.id === c.id ? (
              <form key={c.id} onSubmit={saveRename} className="flex gap-2 bg-canvas p-3">
                <input
                  autoFocus
                  value={renaming.value}
                  onChange={(e) => setRenaming({ id: c.id, value: e.target.value })}
                  maxLength={60}
                  aria-label={`New name for ${c.name}`}
                  className="min-h-10 min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                />
                <button type="submit" disabled={!renaming.value.trim()} className="min-h-10 rounded-lg bg-brand px-3 text-sm font-medium text-on-brand hover:bg-brand-dark disabled:opacity-60">Save</button>
                <button type="button" onClick={() => setRenaming(null)} className="min-h-10 rounded-lg border border-line px-3 text-sm text-ink hover:bg-surface">Cancel</button>
              </form>
            ) : deleting === c.id ? (
              <div key={c.id} className="bg-canvas p-3 text-sm">
                <p className="text-ink">Delete <strong>{c.name}</strong>? This works only when it has no tasks or projects.</p>
                <div className="mt-2 flex gap-2">
                  <button type="button" onClick={() => remove(c)} className="min-h-10 rounded-lg bg-high px-3 text-sm font-medium text-white hover:opacity-90">Yes, delete</button>
                  <button type="button" onClick={() => setDeleting(null)} className="min-h-10 rounded-lg border border-line px-3 text-sm text-ink hover:bg-surface">No</button>
                </div>
              </div>
            ) : (
              <div key={c.id} className="flex items-center hover:bg-canvas">
                <button type="button" role="menuitemradio" aria-checked={current === c.id} onClick={() => go(c.id)} className={`${row(current === c.id)} min-w-0 flex-1 hover:bg-transparent`}>
                  {tick(current === c.id)}
                  <span className="truncate">{c.name}</span>
                </button>
                {managing && (
                  <span className="flex shrink-0 gap-1 pr-2 text-xs">
                    <button type="button" onClick={() => { setError(""); setRenaming({ id: c.id, value: c.name }); }} className="rounded px-2 py-1 font-medium text-brand underline">Rename</button>
                    <button type="button" onClick={() => { setError(""); setDeleting(c.id); }} className="rounded px-2 py-1 font-medium text-high underline">Delete</button>
                  </span>
                )}
              </div>
            )
          )}

          <div className="border-t border-line">
            {adding ? (
              <form onSubmit={add} className="flex gap-2 p-3">
                <input
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={60}
                  placeholder="Company name"
                  aria-label="Company name"
                  className="min-h-10 min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                />
                <button type="submit" disabled={busy || !name.trim()} className="min-h-10 rounded-lg bg-brand px-3 text-sm font-medium text-on-brand hover:bg-brand-dark disabled:opacity-60">
                  {busy ? "..." : "Add"}
                </button>
              </form>
            ) : (
              <button type="button" onClick={() => setAdding(true)} className={`${row(false)} font-medium text-brand`}>
                <span className="w-4 text-center text-base leading-none">+</span> Add company
              </button>
            )}
            {companies.length > 0 && !adding && (
              <button type="button" onClick={() => setManaging((m) => !m)} className={`${row(false)} text-xs text-muted`}>
                <span className="w-4" /> {managing ? "Done" : "Rename or delete companies"}
              </button>
            )}
          </div>
          {error && <p role="alert" className="border-t border-line px-3 py-2 text-xs text-high">{error}</p>}
        </div>
      )}
    </div>
  );
}
