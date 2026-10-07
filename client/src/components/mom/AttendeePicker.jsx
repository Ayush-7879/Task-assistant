import { useEffect, useMemo, useRef, useState } from "react";
import Avatar from "../Avatar.jsx";
import { ROLE } from "../StatePill.jsx";

// Attendance: type @ to pick project members from a searchable list (one or many), or type a name and press Enter.
// Picked members are shown with their photo and role. Their names are also kept in `attendees` so search, copy and
// print keep working, and nobody is added twice.
export const roleLabel = (p) => (p.role === "member" ? p.title || "Team member" : ROLE[p.role]?.label || "");

export default function AttendeePicker({ attendees, attendeeIds, people, onChange }) {
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const input = useRef(null);

  const byId = useMemo(() => new Map(people.map((p) => [p.userId, p])), [people]);
  const picked = attendeeIds.map((id) => byId.get(id)).filter(Boolean);
  const pickedNames = new Set(picked.map((p) => p.name.toLowerCase()));
  const manual = attendees.filter((n) => !pickedNames.has(n.toLowerCase()));

  // "@ra" (an @ at the start of a word) opens the list and filters it by what follows.
  const at = /(?:^|\s)@([^@\s]*(?:\s[^@\s]*)?)$/.exec(text);
  const query = (at ? at[1] : "").toLowerCase();
  const matches = useMemo(
    () =>
      people.filter((p) => !query || `${p.name} ${p.profileId || ""} ${roleLabel(p)}`.toLowerCase().includes(query)),
    [people, query]
  );
  const listOpen = open && (Boolean(at) || text === "");
  useEffect(() => setActive(0), [query]);

  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => !box.current?.contains(e.target) && setOpen(false);
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  const togglePerson = (p) => {
    const has = attendeeIds.includes(p.userId);
    if (has) {
      onChange({ attendeeIds: attendeeIds.filter((id) => id !== p.userId), attendees: attendees.filter((n) => n.toLowerCase() !== p.name.toLowerCase()) });
    } else {
      const names = attendees.some((n) => n.toLowerCase() === p.name.toLowerCase()) ? attendees : [...attendees, p.name];
      onChange({ attendeeIds: [...attendeeIds, p.userId].slice(0, 40), attendees: names.slice(0, 40) });
    }
    // The list stays open so several people can be picked one after another.
    setText((t) => t.replace(/(^|\s)@[^@]*$/, "$1@"));
    input.current?.focus();
  };

  const addTyped = () => {
    const parts = text.replace(/(^|\s)@[^@]*$/, "$1").split(",").map((s) => s.trim()).filter(Boolean);
    setText("");
    if (!parts.length) return;
    let ids = attendeeIds;
    let names = attendees;
    for (const n of parts) {
      const member = people.find((p) => p.name.toLowerCase() === n.toLowerCase());
      if (member && !ids.includes(member.userId)) ids = [...ids, member.userId];
      if (!names.some((x) => x.toLowerCase() === (member?.name || n).toLowerCase())) names = [...names, member?.name || n];
    }
    onChange({ attendeeIds: ids.slice(0, 40), attendees: names.slice(0, 40) });
  };

  const removeMember = (p) => onChange({ attendeeIds: attendeeIds.filter((id) => id !== p.userId), attendees: attendees.filter((n) => n.toLowerCase() !== p.name.toLowerCase()) });
  const removeName = (n) => onChange({ attendees: attendees.filter((x) => x !== n) });

  const onKeyDown = (e) => {
    if (listOpen && at && matches.length) {
      if (e.key === "ArrowDown") { e.preventDefault(); return setActive((a) => (a + 1) % matches.length); }
      if (e.key === "ArrowUp") { e.preventDefault(); return setActive((a) => (a - 1 + matches.length) % matches.length); }
      if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); return togglePerson(matches[active]); }
    }
    if (e.key === "Escape") return setOpen(false);
    if ((e.key === "Enter" || e.key === ",") && text.trim() && !at) { e.preventDefault(); return addTyped(); }
    if (e.key === "Enter" && at) { e.preventDefault(); return; }
    if (e.key === "Backspace" && !text) {
      if (manual.length) removeName(manual[manual.length - 1]);
      else if (picked.length) removeMember(picked[picked.length - 1]);
    }
  };

  const startMention = () => {
    setText((t) => (/(^|\s)@[^@]*$/.test(t) ? t : `${t}${t && !/\s$/.test(t) ? " " : ""}@`));
    setOpen(true);
    input.current?.focus();
  };

  return (
    <div className="relative" ref={box}>
      <div
        className="flex flex-wrap items-center gap-1.5 rounded-xl border border-line bg-canvas/60 px-2.5 py-2 transition focus-within:border-brand focus-within:bg-surface focus-within:ring-4 focus-within:ring-brand/10"
        onClick={() => input.current?.focus()}
      >
        {picked.map((p) => (
          <span key={p.userId} className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft py-0.5 pl-0.5 pr-1.5 text-xs font-medium text-brand-dark">
            <Avatar user={p} className="h-6 w-6 text-[10px]" />
            <span className="max-w-[10rem] truncate">@ {p.name}</span>
            <button type="button" aria-label={`Remove ${p.name}`} onClick={() => removeMember(p)} className="rounded-full p-0.5 hover:bg-brand/15">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
          </span>
        ))}
        {manual.map((n) => (
          <span key={n} className="inline-flex items-center gap-1 rounded-full bg-canvas py-1 pl-2.5 pr-1.5 text-xs font-medium text-ink ring-1 ring-line">
            {n}
            <button type="button" aria-label={`Remove ${n}`} onClick={() => removeName(n)} className="rounded-full p-0.5 hover:bg-line/60">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
          </span>
        ))}
        <input
          ref={input}
          value={text}
          onChange={(e) => { setText(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          onBlur={() => !open && !at && addTyped()}
          role="combobox"
          aria-expanded={listOpen}
          aria-autocomplete="list"
          aria-label="Add attendees. Type @ to pick project members"
          placeholder={picked.length || manual.length ? "Add another…  (@ to mention)" : "Type @ to mention a member, or a name + Enter"}
          className="min-w-[9rem] flex-1 bg-transparent px-1 py-0.5 text-sm outline-none placeholder:text-muted/70"
        />
        <button
          type="button"
          onClick={startMention}
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-surface px-2.5 text-xs font-semibold text-brand hover:bg-brand-soft"
          title="Mention a project member"
        >
          @ Mention
        </button>
      </div>

      {listOpen && (
        <div className="absolute left-0 right-0 z-30 mt-1 max-h-72 overflow-y-auto rounded-xl border border-line bg-surface py-1 shadow-lg" role="listbox" aria-label="Project members" aria-multiselectable="true">
          {people.length === 0 && <p className="px-3 py-3 text-sm text-muted">No project members yet. Create a project and add people, then they show up here.</p>}
          {people.length > 0 && matches.length === 0 && <p className="px-3 py-3 text-sm text-muted">No member matches "{query}".</p>}
          {matches.map((p, i) => {
            const on = attendeeIds.includes(p.userId);
            return (
              <button
                key={p.userId}
                type="button"
                role="option"
                aria-selected={on}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => togglePerson(p)}
                onMouseEnter={() => setActive(i)}
                className={`flex min-h-12 w-full items-center gap-3 px-3 py-1.5 text-left ${i === active && at ? "bg-canvas" : ""} hover:bg-canvas`}
              >
                <Avatar user={p} className="h-9 w-9 text-xs" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-ink">{p.name}</span>
                  <span className="block truncate text-xs text-muted">{roleLabel(p)}{p.profileId ? ` - ${p.profileId}` : ""}</span>
                </span>
                {on && <span className="shrink-0 text-brand" aria-label="Added"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7" /></svg></span>}
              </button>
            );
          })}
          {people.length > 0 && <p className="border-t border-line px-3 py-1.5 text-[11px] text-muted">Click as many people as you need. Click again to remove.</p>}
        </div>
      )}
    </div>
  );
}
