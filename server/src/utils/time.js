// Offset (ms) of a time zone from UTC at a given instant.
function tzOffsetMs(ts, timeZone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(ts));
  const v = Object.fromEntries(parts.map((p) => [p.type, Number(p.value)]));
  const asUtc = Date.UTC(v.year, v.month - 1, v.day, v.hour, v.minute, v.second);
  return asUtc - Math.floor(ts / 1000) * 1000;
}

// "2026-09-26T10:00" written in `timeZone` -> Date (UTC instant). Returns null if invalid.
export function zonedToUtc(local, timeZone) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(local || "");
  if (!m) return null;
  const [Y, M, D, h, min] = m.slice(1).map(Number);
  const guess = Date.UTC(Y, M - 1, D, h, min);
  const first = guess - tzOffsetMs(guess, timeZone);
  const date = new Date(guess - tzOffsetMs(first, timeZone)); // second pass handles DST edges
  return Number.isNaN(date.getTime()) ? null : date;
}

// Human-readable "now" for prompts, e.g. "Friday, 2026-09-25 16:43 (Asia/Kolkata)".
export function describeNow(timeZone) {
  const now = new Date();
  const date = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "long" }).format(now);
  return `${weekday}, ${date} ${time} (${timeZone})`;
}

export function isValidTimeZone(tz) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
