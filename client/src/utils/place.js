// Where a task is done, and where a day was worked from. "kind" picks the icon and the colour.
export const PLACES = {
  home: { kind: "home", label: "Home" },
  office: { kind: "office", label: "Office" },
};

// Where a day was spent. Home and Office are the one-tap and two-tap choices; the rest are picked from the strip
// above the calendar. Any other saved word is shown as a custom place.
export const DAY_PLACES = {
  wfh: { label: "Home", emoji: "🏠", tint: "bg-home-soft text-home", bar: "bg-home" },
  office: { label: "Office", emoji: "🏢", tint: "bg-office-soft text-office", bar: "bg-office" },
  school: { label: "School", emoji: "🏫", tint: "bg-medium-soft text-medium", bar: "bg-medium" },
  lunch: { label: "Lunch", emoji: "🍽️", tint: "bg-low-soft text-low", bar: "bg-low" },
  travel: { label: "Travel", emoji: "✈️", tint: "bg-brand-soft text-brand-dark", bar: "bg-brand" },
  leave: { label: "Leave", emoji: "🌴", tint: "bg-high-soft text-high", bar: "bg-high" },
  gym: { label: "Gym", emoji: "🏋️", tint: "bg-canvas text-ink ring-1 ring-line", bar: "bg-line-strong" },
  hotel: { label: "Hotel", emoji: "🏨", tint: "bg-office-soft text-office", bar: "bg-office" },
  hospital: { label: "Hospital", emoji: "🏥", tint: "bg-high-soft text-high", bar: "bg-high" },
  shopping: { label: "Shopping", emoji: "🛍️", tint: "bg-medium-soft text-medium", bar: "bg-medium" },
  other: { label: "Other", emoji: "📍", tint: "bg-canvas text-ink ring-1 ring-line", bar: "bg-line-strong" },
};
export const dayPlace = (mode) => DAY_PLACES[mode] || { label: mode, emoji: "📍", tint: "bg-canvas text-ink ring-1 ring-line", bar: "bg-line-strong" };
// Shown in the "Mark a day as" box. Lunch, Leave, Gym, Hospital and Shopping are no longer offered, but stay in
// DAY_PLACES so days saved earlier with them still show their label.
export const EXTRA_PLACES = ["office", "wfh", "school", "travel", "hotel", "other"];

export const ATTENDANCE = {
  office: { kind: "office", label: "Office", sub: "In the office" },
  wfh: { kind: "home", label: "Work from home", sub: "From home" },
};
