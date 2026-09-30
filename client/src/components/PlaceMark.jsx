import { PLACES } from "../utils/place.js";

// Colour classes for each kind, so every badge and button uses the same pair of colours.
export const TONE = {
  home: { fg: "text-home", soft: "bg-home-soft", solid: "bg-home", border: "border-home", hover: "hover:bg-home-soft" },
  office: { fg: "text-office", soft: "bg-office-soft", solid: "bg-office", border: "border-office", hover: "hover:bg-office-soft" },
};

// A small house or office-building line icon.
export function PlaceIcon({ kind, className = "h-4 w-4" }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {kind === "office" ? (
        <path d="M5 21V4a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v17M15 9h3a1 1 0 0 1 1 1v11M3 21h18M9 7h2M9 11h2M9 15h2" />
      ) : (
        <path d="M3 11.5 12 4l9 7.5M5 10v10h14V10M10 20v-5h4v5" />
      )}
    </svg>
  );
}

// The sign shown in front of a task title. A task with no place saved counts as Home.
export function PlaceMark({ place, className = "" }) {
  const info = PLACES[place] || PLACES.home;
  const tone = TONE[info.kind];
  return (
    <span
      title={`${info.label} task`}
      aria-label={`${info.label} task`}
      className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md align-[-4px] ${tone.soft} ${tone.fg} ${className}`}
    >
      <PlaceIcon kind={info.kind} className="h-3.5 w-3.5" />
    </span>
  );
}
