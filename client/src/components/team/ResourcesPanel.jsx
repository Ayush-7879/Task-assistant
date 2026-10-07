import { useCallback, useEffect, useState } from "react";
import api, { errorMessage } from "../../api/axios.js";
import Modal from "../Modal.jsx";
import { RoleBadge } from "../StatePill.jsx";
import { Confirm } from "./dialogs.jsx";
import FilesSection from "./FilesSection.jsx";
import { btnGhost, btnPrimary, can, card, fmtWhen, inputCls } from "./ui.jsx";

const pill = "inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold";
const KIND = {
  link: { label: "Link", badge: "bg-medium-soft text-medium" },
  document: { label: "Document", badge: "bg-office-soft text-office" },
  note: { label: "Note", badge: "bg-brand-soft text-brand-dark" },
  tutorial: { label: "Tutorial", badge: "bg-home-soft text-home" },
  file: { label: "File", badge: "bg-canvas text-muted ring-1 ring-line" },
  solution: { label: "Solution", badge: "bg-low-soft text-low" },
};

const Who = ({ p }) => (
  <span className="inline-flex flex-wrap items-center gap-1.5">
    <b className="font-medium text-ink">{p?.name}</b>
    <RoleBadge role={p?.role} title={p?.title} />
  </span>
);

// Add or edit a resource. A link and a tutorial need a web address; a note and a solution need text.
function ResourceForm({ team, resource, onSaved, onClose }) {
  const editing = Boolean(resource);
  const [form, setForm] = useState({ title: resource?.title || "", kind: resource?.kind || "link", url: resource?.url || "", description: resource?.description || "", body: resource?.body || "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (e) => setForm({ ...form, [e.target.name]: e.target.value });
  const needsUrl = form.kind === "link" || form.kind === "tutorial";
  const hasText = form.kind === "note" || form.kind === "solution";

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const body = { title: form.title, kind: form.kind, url: form.url.trim() || null, description: form.description || null, body: form.body || null };
      const { data } = editing ? await api.put(`/teams/${team.id}/resources/${resource.id}`, body) : await api.post(`/teams/${team.id}/resources`, body);
      onSaved(data);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal title={editing ? "Edit resource" : "Share a resource"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-medium">
          Type
          <select className={inputCls} name="kind" value={form.kind} onChange={set}>
            {Object.entries(KIND).map(([id, k]) => <option key={id} value={id}>{k.label}</option>)}
          </select>
        </label>
        <label className="block text-sm font-medium">
          Title
          <input className={inputCls} name="title" value={form.title} onChange={set} required maxLength={120} autoFocus />
        </label>
        {(needsUrl || form.kind === "document") && (
          <label className="block text-sm font-medium">
            Web link {!needsUrl && <span className="font-normal text-muted">(optional)</span>}
            <input className={inputCls} type="url" name="url" value={form.url} onChange={set} required={needsUrl} placeholder="https://" maxLength={500} />
          </label>
        )}
        {hasText && (
          <label className="block text-sm font-medium">
            {form.kind === "solution" ? "The solution" : "Note"}
            <textarea className={inputCls} name="body" rows={5} value={form.body} onChange={set} required maxLength={4000} />
          </label>
        )}
        <label className="block text-sm font-medium">
          Short description <span className="font-normal text-muted">(optional)</span>
          <textarea className={inputCls} name="description" rows={2} value={form.description} onChange={set} maxLength={500} />
        </label>
        {!editing && <p className="text-xs text-muted">You can attach files after you save.</p>}
        {error && <p role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}
        <div className="flex gap-2 sm:justify-end">
          <button type="button" onClick={onClose} className={`${btnGhost} flex-1 sm:flex-none`}>Cancel</button>
          <button type="submit" disabled={busy || !form.title.trim()} className={`${btnPrimary} flex-1 sm:flex-none`}>{busy ? "Saving..." : editing ? "Save" : "Share"}</button>
        </div>
      </form>
    </Modal>
  );
}

function ResourceDetail({ team, id, onClose, onChanged }) {
  const me = team.members.find((m) => m.isMe);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData((await api.get(`/teams/${team.id}/resources/${id}`)).data);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [team.id, id]);
  useEffect(() => { load(); }, [load]);

  const remove = async () => {
    setBusy(true);
    try {
      await api.delete(`/teams/${team.id}/resources/${id}`);
      onChanged();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setDeleting(false);
      setBusy(false);
    }
  };

  if (!data) {
    return (
      <Modal title="Resource" onClose={onClose} wide>
        {error ? <p role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p> : <p className="py-10 text-center text-muted">Loading...</p>}
      </Modal>
    );
  }
  const r = data.resource;
  const mayEdit = r.createdBy?.id === me.userId || can.manageTasks(me.role);
  const k = KIND[r.kind] || KIND.link;

  return (
    <Modal title="Resource" onClose={onClose} wide>
      <div className="space-y-4">
        <div>
          <h2 className="break-words text-lg font-semibold text-ink">{r.title}</h2>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
            <span className={`${pill} ${k.badge}`}>{k.label}</span>
            <span>Shared by</span><Who p={r.createdBy} />
            <span>{fmtWhen(r.createdAt)}</span>
          </div>
        </div>
        {error && <p role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}
        {r.description && <p className="whitespace-pre-wrap break-words text-sm text-muted">{r.description}</p>}
        {r.url && (
          <a href={r.url} target="_blank" rel="noopener noreferrer nofollow" className="block break-all rounded-lg bg-canvas px-3 py-2 text-sm font-medium text-brand-dark hover:underline">
            {r.url}
          </a>
        )}
        {r.body && <p className="whitespace-pre-wrap break-words rounded-xl bg-canvas p-3 text-sm text-ink">{r.body}</p>}

        <FilesSection
          base={`/teams/${team.id}/resources/${id}/attachments`}
          files={data.files}
          canRemove={(f) => f.mine || can.manageTasks(me.role)}
          onChanged={() => { load(); onChanged(); }}
        />

        {mayEdit && (
          <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
            <button onClick={() => setEditing(true)} className={btnGhost}>Edit</button>
            <button onClick={() => setDeleting(true)} className="min-h-10 rounded-lg border border-high/40 px-4 py-2 text-sm font-medium text-high hover:bg-high-soft">Remove</button>
          </div>
        )}
      </div>
      {editing && <ResourceForm team={team} resource={r} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); load(); onChanged(); }} />}
      {deleting && <Confirm title="Remove resource?" text={`"${r.title}" and its files will be removed for everyone.`} action="Remove" busy={busy} onYes={remove} onClose={() => setDeleting(false)} />}
    </Modal>
  );
}

export default function ResourcesPanel({ team, version, onChanged }) {
  const [kind, setKind] = useState("");
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  const load = useCallback(async () => {
    try {
      const params = {};
      if (kind) params.kind = kind;
      if (query) params.q = query;
      setItems((await api.get(`/teams/${team.id}/resources`, { params })).data.items);
      setError("");
    } catch (err) {
      setError(errorMessage(err));
      setItems((i) => i ?? []);
    }
  }, [team.id, kind, query]);
  useEffect(() => { load(); }, [load, version]);
  const changed = () => { load(); onChanged(); };

  return (
    <section className={card} aria-label="Project resources">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">Project resources</h2>
        <button onClick={() => setCreating(true)} className={btnPrimary}>+ Share resource</button>
      </div>
      <p className="mt-1 text-xs text-muted">Links, documents, notes, tutorials, files and solutions that can help other people in the project.</p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <div className="scroll-hide -mx-1 flex gap-2 overflow-x-auto px-1" role="group" aria-label="Type">
          {[["", "All"], ...Object.entries(KIND).map(([id, k]) => [id, k.label])].map(([id, label]) => (
            <button key={id || "all"} onClick={() => setKind(id)} aria-pressed={kind === id} className={`min-h-9 shrink-0 rounded-full px-3 text-xs font-medium ${kind === id ? "bg-brand text-on-brand" : "border border-line bg-surface text-muted hover:bg-canvas"}`}>{label}</button>
          ))}
        </div>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search resources" aria-label="Search resources" className="min-h-9 min-w-0 flex-1 basis-40 rounded-lg border border-line bg-surface px-3 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20" />
      </div>

      {error && <p role="alert" className="mt-3 rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}
      {items === null && <p className="py-8 text-center text-sm text-muted">Loading...</p>}
      {items && items.length === 0 && !error && (
        <p className="mt-3 rounded-xl border border-dashed border-line py-8 text-center text-sm text-muted">{kind || query ? "Nothing matches." : "Nothing shared yet. Add a useful link, note or file."}</p>
      )}
      {items && items.length > 0 && (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {items.map((r) => {
            const k = KIND[r.kind] || KIND.link;
            return (
              <li key={r.id}>
                <button onClick={() => setOpen(r.id)} className="flex h-full w-full flex-col rounded-xl border border-line bg-surface p-3 text-left shadow-sm transition hover:shadow-md">
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 flex-1 break-words text-sm font-medium text-ink">{r.title}</p>
                    <span className={`${pill} ${k.badge}`}>{k.label}</span>
                  </div>
                  {(r.description || r.body) && <p className="mt-1 line-clamp-2 break-words text-xs text-muted">{r.description || r.body}</p>}
                  {r.url && <p className="mt-1 truncate text-xs text-brand-dark">{r.url}</p>}
                  <p className="mt-auto pt-2 text-xs text-muted">{r.createdBy?.name} - {fmtWhen(r.createdAt)}{r.files > 0 ? ` - ${r.files} file${r.files === 1 ? "" : "s"}` : ""}</p>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {creating && <ResourceForm team={team} onClose={() => setCreating(false)} onSaved={(r) => { setCreating(false); changed(); setOpen(r.id); }} />}
      {open && <ResourceDetail team={team} id={open} onClose={() => setOpen(null)} onChanged={changed} />}
    </section>
  );
}
