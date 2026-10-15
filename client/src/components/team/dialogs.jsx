import { useState } from "react";
import api, { errorMessage } from "../../api/axios.js";
import Modal from "../Modal.jsx";
import ProfileIdsInput, { IdsError, idsErrorFrom, splitIds } from "../ProfileIdsInput.jsx";
import { btnGhost, btnPrimary, inputCls } from "./ui.jsx";

export function Confirm({ title, text, action, busy, onYes, onClose, extra = null }) {
  return (
    <Modal title={title} onClose={onClose}>
      <p className="text-sm text-muted">{text}</p>
      {extra && <div className="mt-4">{extra}</div>}
      <div className="mt-5 flex gap-2 sm:justify-end">
        <button onClick={onClose} className={`${btnGhost} flex-1 sm:flex-none`}>Cancel</button>
        <button onClick={onYes} disabled={busy} className="min-h-10 flex-1 rounded-lg bg-high px-4 py-2 text-sm font-medium text-on-high hover:opacity-90 disabled:opacity-60 sm:flex-none">
          {busy ? "Please wait..." : action}
        </button>
      </div>
    </Modal>
  );
}

export function RenameTeam({ team, onSaved, onClose }) {
  const [name, setName] = useState(team.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { data } = await api.put(`/teams/${team.id}`, { name });
      onSaved(data);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };
  return (
    <Modal title="Edit project" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-medium">
          Project name
          <input className={inputCls} value={name} maxLength={80} required autoFocus onChange={(e) => setName(e.target.value)} />
        </label>
        {error && <p role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}
        <div className="flex gap-2 sm:justify-end">
          <button type="button" onClick={onClose} className={`${btnGhost} flex-1 sm:flex-none`}>Cancel</button>
          <button type="submit" disabled={busy || !name.trim()} className={`${btnPrimary} flex-1 sm:flex-none`}>{busy ? "Saving..." : "Save"}</button>
        </div>
      </form>
    </Modal>
  );
}

// "+ Add Member": one or many Profile IDs at once.
export function AddMembers({ team, onTeam, onClose }) {
  const [ids, setIds] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { data } = await api.post(`/teams/${team.id}/members`, { profileIds: splitIds(ids) });
      onTeam(data);
      onClose();
    } catch (err) {
      setError(idsErrorFrom(err, "Could not add them"));
      setBusy(false);
    }
  };
  return (
    <Modal title="Add members" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <ProfileIdsInput value={ids} onChange={setIds} label="Profile IDs" autoFocus hint="Ask each person for the ID on their Profile page. They join as Other after they approve the invitation; a Leader can change their role." />
        <IdsError error={error} />
        <div className="flex gap-2 sm:justify-end">
          <button type="button" onClick={onClose} className={`${btnGhost} flex-1 sm:flex-none`}>Cancel</button>
          <button type="submit" disabled={busy || splitIds(ids).length === 0} className={`${btnPrimary} flex-1 sm:flex-none`}>{busy ? "Adding..." : "Add members"}</button>
        </div>
      </form>
    </Modal>
  );
}
