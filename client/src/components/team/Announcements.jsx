import { useCallback, useEffect, useState } from "react";
import api, { errorMessage } from "../../api/axios.js";
import Modal from "../Modal.jsx";
import { RoleBadge } from "../StatePill.jsx";
import { btnGhost, btnPrimary, can, card, fmtWhen, inputCls } from "./ui.jsx";

function AnnouncementForm({ team, onSaved, onClose }) {
  const [form, setForm] = useState({ title: "", body: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (e) => setForm({ ...form, [e.target.name]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api.post(`/teams/${team.id}/announcements`, { title: form.title, body: form.body || null });
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };
  return (
    <Modal title="Send announcement" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-medium">Title<input className={inputCls} name="title" value={form.title} onChange={set} required maxLength={120} autoFocus /></label>
        <label className="block text-sm font-medium">Message<textarea className={inputCls} name="body" rows={4} value={form.body} onChange={set} maxLength={2000} /></label>
        <p className="text-xs text-muted">Everyone in the project gets a notification.</p>
        {error && <p role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}
        <div className="flex gap-2 sm:justify-end">
          <button type="button" onClick={onClose} className={`${btnGhost} flex-1 sm:flex-none`}>Cancel</button>
          <button type="submit" disabled={busy || !form.title.trim()} className={`${btnPrimary} flex-1 sm:flex-none`}>{busy ? "Sending..." : "Send to project"}</button>
        </div>
      </form>
    </Modal>
  );
}

// Messages from the Leader to everyone. Shown on the Overview tab.
export default function Announcements({ team, version }) {
  const leader = can.announce?.(team.myRole) ?? team.myRole === "leader";
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [all, setAll] = useState(false);

  const load = useCallback(async () => {
    try {
      setItems((await api.get(`/teams/${team.id}/announcements`)).data);
      setError("");
    } catch (err) {
      setError(errorMessage(err));
      setItems((i) => i ?? []);
    }
  }, [team.id]);
  useEffect(() => { load(); }, [load, version]);

  const remove = async (id) => {
    try {
      await api.delete(`/teams/${team.id}/announcements/${id}`);
      load();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  if (items && items.length === 0 && !leader) return null; // nothing to show to a member yet
  const shown = all ? items : items?.slice(0, 2);

  return (
    <section className={card} aria-label="Announcements">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">Announcements</h2>
        {leader && <button onClick={() => setCreating(true)} className={btnGhost}>+ Announcement</button>}
      </div>
      {error && <p role="alert" className="mt-3 rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}
      {items === null && <p className="py-4 text-center text-sm text-muted">Loading...</p>}
      {items && items.length === 0 && <p className="mt-2 text-sm text-muted">No announcements yet. Send one to tell everyone something important.</p>}
      {shown && shown.length > 0 && (
        <ul className="mt-3 space-y-2">
          {shown.map((a) => (
            <li key={a.id} className="rounded-xl border border-l-[3px] border-line border-l-gold bg-brand-soft/40 p-3">
              <div className="flex items-start justify-between gap-2">
                <p className="min-w-0 break-words text-sm font-semibold text-ink">{a.title}</p>
                {leader && <button onClick={() => remove(a.id)} className="shrink-0 text-xs text-muted hover:text-high">Remove</button>}
              </div>
              {a.body && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink">{a.body}</p>}
              <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                {a.author?.name} <RoleBadge role={a.author?.role} title={a.author?.title} /> {fmtWhen(a.createdAt)}
              </p>
            </li>
          ))}
        </ul>
      )}
      {items && items.length > 2 && (
        <button onClick={() => setAll((v) => !v)} className="mt-2 text-xs font-medium text-brand underline">{all ? "Show fewer" : `Show all ${items.length}`}</button>
      )}
      {creating && <AnnouncementForm team={team} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); load(); }} />}
    </section>
  );
}
