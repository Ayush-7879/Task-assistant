import { useState } from "react";
import api, { errorMessage } from "../../api/axios.js";
import { checkFile, FILE_HINT, fmtSize, readFileAsBase64 } from "./files.js";
import { btnGhost, fmtWhen } from "./ui.jsx";

// A list of attached files with upload, download and remove. Used on tasks, help requests and resources.
// "base" is the API path of the file list, e.g. /teams/<id>/support/<id>/attachments
export default function FilesSection({ base, files, canRemove, onChanged, title = "Attachments", canAttach = true }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const download = async (f) => {
    try {
      const { data: blob } = await api.get(`${base}/${f.id}`, { responseType: "blob" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = f.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const upload = async (e) => {
    const picked = [...e.target.files];
    e.target.value = "";
    const bad = picked.map(checkFile).find(Boolean);
    if (bad) return setError(bad);
    setBusy("upload");
    setError("");
    try {
      for (const f of picked) await api.post(base, { name: f.name, data: await readFileAsBase64(f) }, { timeout: 60000 });
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy("");
    }
  };

  const remove = async (f) => {
    setBusy(f.id);
    setError("");
    try {
      await api.delete(`${base}/${f.id}`);
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy("");
    }
  };

  return (
    <section className="space-y-2" aria-label={title}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{title} ({files.length})</h3>
        {canAttach && (
          <label className={`${btnGhost} cursor-pointer text-xs`}>
            {busy === "upload" ? "Uploading..." : "+ Attach file"}
            <input type="file" multiple onChange={upload} disabled={busy === "upload"} className="sr-only" />
          </label>
        )}
      </div>
      {error && <p role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-xs text-high">{error}</p>}
      {files.length === 0 ? (
        <p className="text-sm text-muted">No files yet. <span className="text-xs">{FILE_HINT}</span></p>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {files.map((f) => (
            <li key={f.id} className="flex items-center gap-3 px-3 py-2">
              <button onClick={() => download(f)} className="min-w-0 flex-1 text-left">
                <span className="block truncate text-sm font-medium text-brand-dark hover:underline">{f.name}</span>
                <span className="block text-xs text-muted">{fmtSize(f.size)} - {f.uploadedBy} - {fmtWhen(f.createdAt)}</span>
              </button>
              {canRemove(f) && (
                <button onClick={() => remove(f)} disabled={Boolean(busy)} className="shrink-0 rounded-md px-2 py-1 text-xs text-muted hover:bg-high-soft hover:text-high">Remove</button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
