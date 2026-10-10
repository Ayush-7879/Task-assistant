import { useEffect, useRef, useState } from "react";

// A grid button in the header. It opens a small card with links to the INTechGenius website and the pages that
// belong to it (the app itself lives under intechgenius.in/tools/tasktracker). New tools can be added to ITEMS.
const SITE = "https://intechgenius.in";
const ITEMS = [
  { name: "INTechGenius", note: "Main website", href: `${SITE}/`, icon: "home" },
  { name: "Genius Insight", note: "Articles and updates", href: `${SITE}/blog/`, icon: "doc" },
  { name: "Gallery", note: "Photos and events", href: `${SITE}/gallery/`, icon: "image" },
  { name: "Task Tracker", note: "You are here", current: true, icon: "check" },
];

const icons = {
  home: <path d="M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10" />,
  doc: <path d="M7 3h8l4 4v14H7zM15 3v4h4M10 12h6M10 16h6" />,
  image: <path d="M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M9 9.5h.01" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
};

function Icon({ name }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {icons[name]}
    </svg>
  );
}

export default function AppSwitcher() {
  const [open, setOpen] = useState(false);
  const box = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => {
      if (box.current && !box.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="INTechGenius apps and pages"
        aria-expanded={open}
        title="INTechGenius"
        className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-surface text-ink shadow-sm hover:bg-canvas md:h-9 md:w-9"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          {[5, 12, 19].flatMap((cx) => [5, 12, 19].map((cy) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="1.8" />))}
        </svg>
      </button>

      {open && (
        <div role="menu" className="fixed inset-x-3 top-full z-50 mt-2 max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-2xl border border-line bg-surface p-2 shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:w-72">
          <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted">INTechGenius</p>
          {ITEMS.map((it) => {
            const body = (
              <>
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${it.current ? "bg-brand text-on-brand" : "bg-brand-soft text-brand"}`}>
                  <Icon name={it.icon} />
                </span>
                <span className="min-w-0 leading-tight">
                  <span className="block text-sm font-medium text-ink">{it.name}</span>
                  <span className="block text-xs text-muted">{it.note}</span>
                </span>
              </>
            );
            return it.current ? (
              <div key={it.name} role="menuitem" aria-current="page" className="flex items-center gap-3 rounded-xl bg-brand-soft/60 px-3 py-2.5">
                {body}
              </div>
            ) : (
              <a key={it.name} role="menuitem" href={it.href} className="flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-canvas">
                {body}
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
}
