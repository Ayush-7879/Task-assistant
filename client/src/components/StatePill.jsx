// Task states in a team, with one colour each. These are the same colours the Start / Hold / End buttons
// on task steps use: Start emerald green, Hold gold, End dark maroon, Overdue crimson.
// (Class names are written out in full so Tailwind can see them.)
export const STATE = {
  start: {
    label: "Start",
    pill: "bg-low-soft text-low",
    dot: "bg-low",
    idle: "border-low text-low hover:bg-low-soft",
    on: "border-low bg-low text-on-brand",
    stripe: "border-l-low",
  },
  hold: {
    label: "Hold",
    pill: "bg-brand-soft text-brand-dark",
    dot: "bg-gold",
    idle: "border-brand text-brand hover:bg-brand-soft",
    on: "border-brand bg-brand text-on-brand",
    stripe: "border-l-gold",
  },
  end: {
    label: "End",
    pill: "bg-ended-soft text-ended",
    dot: "bg-ended",
    idle: "border-ended text-ended hover:bg-ended-soft",
    on: "border-ended bg-ended text-on-brand",
    stripe: "border-l-ended",
  },
  overdue: {
    label: "Overdue",
    pill: "bg-high-soft text-high",
    dot: "bg-high",
    idle: "border-high text-high hover:bg-high-soft",
    on: "border-high bg-high text-on-high",
    stripe: "border-l-high",
  },
  notstarted: {
    label: "Not started",
    pill: "bg-canvas text-muted",
    dot: "bg-line-strong",
    idle: "",
    on: "",
    stripe: "border-l-line-strong",
  },
};

export function StatePill({ state }) {
  const s = STATE[state] || STATE.notstarted;
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.pill}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} aria-hidden="true" />
      {s.label}
    </span>
  );
}

// Team roles. Leader is gold, Manager indigo, Other neutral (stored as "member").
export const ROLE = {
  leader: { label: "Leader", badge: "bg-brand-soft text-brand-dark" },
  manager: { label: "Manager", badge: "bg-office-soft text-office" },
  reviewer: { label: "Reviewer", badge: "bg-home-soft text-home" },
  member: { label: "Team Member", badge: "bg-canvas text-muted ring-1 ring-line" },
};

// "Other" shows the person's own post (for example "Designer") when one was set.
export function RoleBadge({ role, title }) {
  const r = ROLE[role];
  if (!r) return <span className="rounded-full bg-canvas px-2 py-0.5 text-xs text-muted ring-1 ring-line">Former member</span>;
  const label = role === "member" && title ? title : r.label;
  return <span className={`inline-flex max-w-full shrink-0 items-center truncate rounded-full px-2 py-0.5 text-xs font-semibold ${r.badge}`}>{label}</span>;
}
