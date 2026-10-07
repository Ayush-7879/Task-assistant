// A box for typing or pasting several Profile IDs at once, plus how an error from the server is shown.
export const splitIds = (text) => text.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);

const field =
  "mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20";

export default function ProfileIdsInput({ value, onChange, label = "Add people", hint, autoFocus }) {
  const count = splitIds(value).length;
  return (
    <label className="block text-sm font-medium">
      {label}
      <textarea
        className={`${field} min-h-24 font-mono text-[13px] uppercase placeholder:normal-case`}
        rows={3}
        value={value}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
        placeholder="USR-8K3F2Q, USR-7HD29X"
        spellCheck={false}
        autoCapitalize="characters"
      />
      <span className="mt-1 flex flex-wrap justify-between gap-x-3 text-xs font-normal text-muted">
        <span>{hint || "Separate IDs with commas, spaces or new lines."}</span>
        <span>{count ? `${count} ${count === 1 ? "ID" : "IDs"} entered` : ""}</span>
      </span>
    </label>
  );
}

// The message, and each problem on its own line when the server sends details.
export function IdsError({ error }) {
  if (!error) return null;
  const d = error.details;
  const lines = d
    ? [
        d.invalid?.length && `Not a valid Profile ID: ${d.invalid.join(", ")}`,
        d.duplicate?.length && `Entered more than once: ${d.duplicate.join(", ")}`,
        d.notFound?.length && `No user has this ID: ${d.notFound.join(", ")}`,
        d.self?.length && `That is your own ID: ${d.self.join(", ")}`,
        d.alreadyInTeam?.length && `Already in this project: ${d.alreadyInTeam.join(", ")}`,
      ].filter(Boolean)
    : [];
  return (
    <div role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">
      {lines.length ? (
        <ul className="list-disc space-y-0.5 pl-4">
          {lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      ) : (
        error.message
      )}
    </div>
  );
}

// Turns an axios error into { message, details } for IdsError.
export const idsErrorFrom = (err, fallback) => ({
  message: err.response?.data?.error?.message || (err.request ? "Cannot reach the server" : err.message) || fallback,
  details: err.response?.data?.error?.details || null,
});
