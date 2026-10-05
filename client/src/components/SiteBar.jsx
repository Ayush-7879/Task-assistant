// Slim bar above the app that leads back to the INTechGenius website (the app lives under intechgenius.in/tools/tasktracker).
const SITE = "https://intechgenius.in";

export default function SiteBar({ className = "" }) {
  return (
    <div className={`bg-brand text-on-brand ${className}`}>
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-1.5 text-xs">
        <a href={SITE} className="inline-flex items-center gap-1.5 font-medium hover:underline" title="Go to the INTechGenius website">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M19 12H5M12 19l-7-7 7-7" />
          </svg>
          INTechGenius
        </a>
        <span className="hidden opacity-80 sm:inline">Resources / Tools / Task Tracker</span>
      </div>
    </div>
  );
}
