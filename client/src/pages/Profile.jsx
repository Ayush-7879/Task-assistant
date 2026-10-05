import { useEffect, useMemo, useState } from "react";
import { appPath } from "../utils/base.js";
import { useNavigate } from "react-router-dom";
import api, { COMPANY_KEY, errorMessage } from "../api/axios.js";
import { useAuth } from "../context/AuthContext.jsx";
import Avatar from "../components/Avatar.jsx";
import Modal from "../components/Modal.jsx";
import CopyButton from "../components/CopyButton.jsx";
import ExportModal from "../components/ExportModal.jsx";

const field =
  "mt-1 min-h-11 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 disabled:bg-canvas disabled:text-muted";
const card = "rounded-xl border border-line bg-surface p-4 shadow-sm sm:p-5";
const primaryBtn = "min-h-11 rounded-lg bg-brand px-5 py-2 text-sm font-medium text-on-brand hover:bg-brand-dark disabled:opacity-60";

const memberSince = (iso) =>
  iso ? new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(new Date(iso)) : "";

// All time zones the browser knows, with the user's current one always in the list.
function zoneList(current) {
  let zones = [];
  try {
    zones = Intl.supportedValuesOf("timeZone");
  } catch {
    zones = [];
  }
  const browser = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return [...new Set([current, browser, ...zones].filter(Boolean))].sort();
}

// Crop the middle square of the chosen picture and shrink it to 256 px, as a small JPEG data URL.
function pictureToDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (!/^image\//.test(file.type)) return reject(new Error("Choose an image file."));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const side = Math.min(img.width, img.height);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 256;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, 256, 256);
      ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 256, 256);
      URL.revokeObjectURL(url);
      for (const q of [0.85, 0.7, 0.55]) {
        const data = canvas.toDataURL("image/jpeg", q);
        if (data.length <= 85000) return resolve(data);
      }
      reject(new Error("That picture is too detailed. Try another one."));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read that picture."));
    };
    img.src = url;
  });
}

function EditProfile({ user, zones, onSaved, onClose }) {
  const [form, setForm] = useState({ name: user.name, email: user.email, timezone: user.timezone || "Asia/Kolkata", address: user.address || "", pincode: user.pincode || "", currentPassword: "" });
  const [avatar, setAvatar] = useState(user.avatar || null); // null = no picture
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const emailChanged = form.email.trim().toLowerCase() !== user.email;

  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError("");
    try {
      setAvatar(await pictureToDataUrl(file));
    } catch (err) {
      setError(err.message);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const body = { name: form.name, timezone: form.timezone, avatar, address: form.address, pincode: form.pincode };
      if (emailChanged) Object.assign(body, { email: form.email, currentPassword: form.currentPassword });
      const { data } = await api.put("/auth/profile", body);
      onSaved(data.user);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal title="Edit profile" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div className="flex items-center gap-4">
          <Avatar user={{ name: form.name, avatar }} className="h-20 w-20 text-2xl" />
          <div className="flex flex-wrap gap-2">
            <label className="min-h-10 cursor-pointer rounded-lg border border-line px-4 py-2 text-sm font-medium text-ink hover:bg-canvas">
              {avatar ? "Change photo" : "Add photo"}
              <input type="file" accept="image/*" onChange={pick} className="sr-only" />
            </label>
            {avatar && (
              <button type="button" onClick={() => setAvatar(null)} className="min-h-10 rounded-lg px-3 py-2 text-sm text-muted hover:bg-high-soft hover:text-high">
                Remove
              </button>
            )}
          </div>
        </div>

        <label className="block text-sm font-medium">
          Name
          <input className={field} value={form.name} maxLength={100} required onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </label>
        <label className="block text-sm font-medium">
          Email
          <input className={field} type="email" value={form.email} required onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <span className="mt-1 block text-xs font-normal text-muted">This is also your login and where reminder emails are sent.</span>
        </label>
        {emailChanged && (
          <label className="block text-sm font-medium">
            Current password
            <input className={field} type="password" autoComplete="current-password" value={form.currentPassword} required onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} />
            <span className="mt-1 block text-xs font-normal text-muted">Needed to confirm the new email.</span>
          </label>
        )}
        <label className="block text-sm font-medium">
          Address
          <textarea
            className={field}
            rows={3}
            maxLength={250}
            value={form.address}
            placeholder="House / street, area, city, state"
            onChange={(e) => setForm({ ...form, address: e.target.value })}
          />
        </label>
        <label className="block text-sm font-medium">
          Pincode
          <input
            className={field}
            inputMode="numeric"
            autoComplete="postal-code"
            maxLength={6}
            pattern="\d{6}"
            title="6 digits"
            placeholder="e.g. 245101"
            value={form.pincode}
            onChange={(e) => setForm({ ...form, pincode: e.target.value.replace(/\D/g, "").slice(0, 6) })}
          />
        </label>
        <label className="block text-sm font-medium">
          Time zone
          <select className={field} value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })}>
            {zones.map((z) => (
              <option key={z} value={z}>{z.replaceAll("_", " ")}</option>
            ))}
          </select>
          <span className="mt-1 block text-xs font-normal text-muted">Used for reminders, the planner and the times in exported files.</span>
        </label>

        {error && <p role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}
        <div className="flex gap-2 pt-1 sm:justify-end">
          <button type="button" onClick={onClose} className="min-h-11 flex-1 rounded-lg border border-line px-4 py-2 text-sm hover:bg-canvas sm:flex-none">Cancel</button>
          <button type="submit" disabled={busy || !form.name.trim()} className={`${primaryBtn} flex-1 sm:flex-none`}>{busy ? "Saving..." : "Save"}</button>
        </div>
      </form>
    </Modal>
  );
}

// Edit the details of one company (shown in a pop-up, like "Your details").
const COMPANY_FIELDS = [
  ["name", "Company name", { required: true, maxLength: 60 }],
  ["address", "Address", { rows: 2, maxLength: 250 }],
  ["pincode", "PIN code", { maxLength: 6, inputMode: "numeric", placeholder: "6 digits" }],
  ["phone", "Phone", { maxLength: 20, inputMode: "tel", placeholder: "+91 98765 43210" }],
  ["email", "Company email", { maxLength: 120, type: "email" }],
  ["website", "Website", { maxLength: 200, placeholder: "www.example.com" }],
  ["gstin", "GST number", { maxLength: 15, placeholder: "15 letters and digits" }],
  ["about", "About the company", { rows: 3, maxLength: 500 }],
];

function CompanyForm({ company, onSaved, onClose }) {
  const [form, setForm] = useState(() => Object.fromEntries(COMPANY_FIELDS.map(([k]) => [k, company[k] || ""])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { data } = await api.put(`/companies/${company.id}`, form);
      onSaved(data);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal title={`${company.name}: details`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <p role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}
        {COMPANY_FIELDS.map(([key, label, props]) => {
          const { rows, ...rest } = props;
          return (
            <label key={key} className="block text-sm font-medium">
              {label}
              {rows ? (
                <textarea className={field} name={key} rows={rows} value={form[key]} onChange={set} {...rest} />
              ) : (
                <input className={field} name={key} value={form[key]} onChange={set} {...rest} />
              )}
            </label>
          );
        })}
        <div className="flex gap-2 pt-2 sm:justify-end">
          <button type="button" onClick={onClose} className="min-h-11 flex-1 rounded-lg border border-line px-4 py-2 text-sm hover:bg-canvas sm:flex-none">Cancel</button>
          <button type="submit" disabled={busy} className={`${primaryBtn} flex-1 sm:flex-none`}>{busy ? "Saving..." : "Save details"}</button>
        </div>
      </form>
    </Modal>
  );
}

// The companies linked to this account. Tap one to work in it. Add a company here, and while a company is open
// its details can be filled in below.
function Companies() {
  const [list, setList] = useState(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState("");
  let current = "main";
  try {
    current = localStorage.getItem(COMPANY_KEY) || "main";
  } catch {
    /* storage blocked: treat as the Main profile */
  }
  useEffect(() => {
    api.get("/companies").then((r) => setList(r.data)).catch(() => setList([]));
  }, []);

  // Choose a company and reload on the page you give (the dashboard, or the Profile to fill in a new company).
  const openCompany = (id, page = "/") => {
    try {
      if (id === "main") localStorage.removeItem(COMPANY_KEY);
      else localStorage.setItem(COMPANY_KEY, id);
    } catch {
      /* storage blocked: the choice just will not stick */
    }
    window.location.assign(appPath(page));
  };

  const add = async (e) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post("/companies", { name: name.trim() });
      openCompany(data.id, "/profile"); // land on the new company's Profile, ready to fill in its details
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  const item = (id, title, sub) => (
    <li key={id}>
      <button
        type="button"
        onClick={() => openCompany(id)}
        aria-label={current === id ? `${title}, open now. Go to its dashboard` : `Open ${title}`}
        className="-mx-2 flex min-h-12 w-[calc(100%+1rem)] items-center justify-between gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-canvas focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
      >
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-ink">{title}</span>
          {sub && <span className="block text-xs text-muted">{sub}</span>}
        </span>
        <span className="flex shrink-0 items-center gap-2 text-muted">
          {current === id && <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand-dark">Open now</span>}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m9 6 6 6-6 6" />
          </svg>
        </span>
      </button>
    </li>
  );

  const open = list?.find((c) => c.id === current);
  const rows = open && [
    ["Company name", open.name],
    ["Address", open.address || "Not added"],
    ["PIN code", open.pincode || "Not added"],
    ["Phone", open.phone || "Not added"],
    ["Company email", open.email || "Not added"],
    ["Website", open.website || "Not added"],
    ["GST number", open.gstin || "Not added"],
    ["About", open.about || "Not added"],
  ];

  return (
    <>
      <section className={card} aria-label="Linked account">
        <h2 className="text-sm font-semibold text-ink">Linked account</h2>
        {list === null ? (
          <p className="mt-3 text-sm text-muted">Loading...</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {item("main", "Main profile", "Shows everything from all companies")}
            {list.map((c) => item(c.id, c.name))}
          </ul>
        )}

        <div className="mt-3 border-t border-line pt-3">
          {adding ? (
            <form onSubmit={add} className="flex gap-2">
              <input
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={60}
                placeholder="Company name"
                aria-label="Company name"
                className="min-h-11 min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
              />
              <button type="submit" disabled={busy || !name.trim()} className={primaryBtn}>{busy ? "Adding..." : "Add"}</button>
              <button type="button" onClick={() => { setAdding(false); setError(""); }} className="min-h-11 rounded-lg border border-line px-3 text-sm text-ink hover:bg-canvas">Cancel</button>
            </form>
          ) : (
            <button type="button" onClick={() => setAdding(true)} className="min-h-11 rounded-lg border border-line px-4 py-2 text-sm font-medium text-brand hover:bg-canvas">+ Add company</button>
          )}
          {error && <p role="alert" className="mt-2 text-sm text-high">{error}</p>}
          {list && list.length > 0 && !adding && <p className="mt-2 text-xs text-muted">Tap a company to open it.</p>}
        </div>
      </section>

      {open && (
        <section className={card} aria-label="Company details">
          <div className="flex items-center justify-between gap-3">
            <h2 className="min-w-0 truncate text-sm font-semibold text-ink">{open.name}: company details</h2>
            <button onClick={() => { setNote(""); setEditing(true); }} className="min-h-11 shrink-0 rounded-lg border border-line px-4 py-2 text-sm font-medium text-ink hover:bg-canvas">Edit</button>
          </div>
          {note && <p role="status" className="mt-2 rounded-lg bg-brand-soft px-3 py-2 text-sm text-brand-dark">{note}</p>}
          <dl className="mt-3 divide-y divide-line text-sm">
            {rows.map(([k, v]) => (
              <div key={k} className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 py-2.5">
                <dt className="text-muted">{k}</dt>
                <dd className={`whitespace-pre-line break-words text-right font-medium ${v === "Not added" ? "text-muted" : "text-ink"}`}>{v}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {editing && open && (
        <CompanyForm
          company={open}
          onClose={() => setEditing(false)}
          onSaved={(c) => {
            setList((l) => l.map((x) => (x.id === c.id ? c : x)));
            setEditing(false);
            setNote("Company details saved.");
          }}
        />
      )}
    </>
  );
}

// Delete all tasks and/or all projects in one go, keeping the account. First choose what, with a chance to
// download a copy; then confirm by typing DELETE.
function ClearData({ onClose, onDone }) {
  const [counts, setCounts] = useState(null);
  const [pick, setPick] = useState({ tasks: false, projects: false });
  const [step, setStep] = useState(1);
  const [confirm, setConfirm] = useState("");
  const [exporting, setExporting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api.get("/auth/my-data").then((r) => setCounts(r.data)).catch((err) => { setCounts({ tasks: 0, projects: 0 }); setError(errorMessage(err)); });
  }, []);

  const run = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post("/auth/clear-data", { ...pick, confirm });
      onDone(data.deleted);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  const chosen = [pick.tasks && "all your tasks", pick.projects && "all your projects"].filter(Boolean).join(" and ");
  const row = (id, title, text, n) => (
    <label className={`flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 ${pick[id] ? "border-high/50 bg-high-soft/40" : "border-line hover:bg-canvas"}`}>
      <input type="checkbox" checked={pick[id]} onChange={(e) => setPick({ ...pick, [id]: e.target.checked })} className="mt-1 h-4 w-4 accent-brand" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-ink">{title} {counts && <span className="font-normal text-muted">({n})</span>}</span>
        <span className="block text-xs text-muted">{text}</span>
      </span>
    </label>
  );

  return (
    <>
      <Modal title={step === 1 ? "Delete my data" : "Are you sure?"} onClose={busy ? () => {} : onClose}>
        {step === 1 ? (
          <form onSubmit={(e) => { e.preventDefault(); setStep(2); }} className="space-y-4">
            <p className="text-sm text-muted">What do you want to delete? Your account stays.</p>
            <div className="space-y-2">
              {row("tasks", "All my tasks", "Your own tasks, with their reminders and categories.", counts?.tasks)}
              {row("projects", "All my projects", "You leave every project and your tasks and messages in them are deleted. A project where you are the only member is deleted. Projects with other people stay for them.", counts?.projects)}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-canvas px-3 py-2">
              <p className="text-xs text-muted">Want to keep a copy? Download your tasks first.</p>
              <button type="button" onClick={() => setExporting(true)} className="min-h-10 rounded-lg border border-line bg-surface px-3 text-sm font-medium text-ink hover:bg-canvas">Export (PDF / Excel)</button>
            </div>
            {error && <p role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}
            <div className="flex gap-2 sm:justify-end">
              <button type="button" onClick={onClose} className="min-h-11 flex-1 rounded-lg border border-line px-4 text-sm hover:bg-canvas sm:flex-none">Cancel</button>
              <button type="submit" disabled={!pick.tasks && !pick.projects} className="min-h-11 flex-1 rounded-lg bg-brand px-5 text-sm font-medium text-on-brand hover:bg-brand-dark disabled:opacity-60 sm:flex-none">Continue</button>
            </div>
          </form>
        ) : (
          <form onSubmit={run} className="space-y-4">
            <p className="text-sm text-ink">You are about to delete <b>{chosen}</b>. This cannot be undone.</p>
            <label className="block text-sm font-medium">
              Type <b className="font-mono">DELETE</b> to confirm
              <input className={field} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" placeholder="DELETE" autoFocus required />
            </label>
            {error && <p role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}
            <div className="flex gap-2 sm:justify-end">
              <button type="button" onClick={() => setStep(1)} disabled={busy} className="min-h-11 flex-1 rounded-lg border border-line px-4 text-sm hover:bg-canvas disabled:opacity-60 sm:flex-none">No, go back</button>
              <button type="submit" disabled={busy || confirm !== "DELETE"} className="min-h-11 flex-1 rounded-lg bg-high px-5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50 sm:flex-none">
                {busy ? "Deleting..." : "Yes, delete"}
              </button>
            </div>
          </form>
        )}
      </Modal>
      {exporting && <ExportModal onClose={() => setExporting(false)} />}
    </>
  );
}

const LEAVE_REASONS = [
  ["not_useful", "It is not useful for me"],
  ["too_complicated", "It is too complicated"],
  ["found_other", "I found another app"],
  ["privacy", "Privacy concerns"],
  ["too_many_notifications", "Too many notifications"],
  ["temporary", "I only needed it for a short time"],
  ["other", "Something else"],
];

// Deleting the account is a two-step form: first say why (feedback), then confirm with the password.
function DeleteAccount({ onClose, onDeleted }) {
  const [step, setStep] = useState(0); // 0 = are you sure, 1 = feedback, 2 = password
  const [reason, setReason] = useState("");
  const [comment, setComment] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const remove = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api.post("/auth/delete-account", { reason, comment: comment.trim() || undefined, password, confirm });
      onDeleted();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal title={step === 0 ? "Are you sure?" : step === 1 ? "Before you go" : "Delete account permanently"} onClose={busy ? () => {} : onClose}>
      {step === 0 ? (
        <div className="space-y-4">
          <p className="text-sm text-ink">Do you really want to delete your account? Your data will be removed for good and this cannot be undone.</p>
          <div className="flex gap-2 sm:justify-end">
            <button type="button" onClick={onClose} className="min-h-11 flex-1 rounded-lg border border-line px-4 text-sm hover:bg-canvas sm:flex-none">No, keep it</button>
            <button type="button" onClick={() => setStep(1)} className="min-h-11 flex-1 rounded-lg bg-high px-5 text-sm font-medium text-white hover:opacity-90 sm:flex-none">Yes, I am sure</button>
          </div>
        </div>
      ) : step === 1 ? (
        <form onSubmit={(e) => { e.preventDefault(); setStep(2); }} className="space-y-4">
          <p className="text-sm text-muted">We are sorry to see you go. Please tell us why: it helps us improve. This takes a few seconds.</p>
          <fieldset>
            <legend className="text-sm font-medium text-ink">Why are you deleting your account?</legend>
            <div className="mt-2 space-y-1.5">
              {LEAVE_REASONS.map(([id, label]) => (
                <label key={id} className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 text-sm ${reason === id ? "border-brand bg-brand-soft/50" : "border-line hover:bg-canvas"}`}>
                  <input type="radio" name="reason" value={id} checked={reason === id} onChange={() => setReason(id)} className="h-4 w-4 accent-brand" required />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="block text-sm font-medium">
            Anything else you want to tell us? <span className="font-normal text-muted">(optional)</span>
            <textarea className={field} rows={3} value={comment} maxLength={1000} onChange={(e) => setComment(e.target.value)} />
          </label>
          <div className="flex gap-2 sm:justify-end">
            <button type="button" onClick={onClose} className="min-h-11 flex-1 rounded-lg border border-line px-4 text-sm hover:bg-canvas sm:flex-none">Keep my account</button>
            <button type="submit" disabled={!reason} className="min-h-11 flex-1 rounded-lg bg-brand px-5 text-sm font-medium text-on-brand hover:bg-brand-dark disabled:opacity-60 sm:flex-none">Continue</button>
          </div>
        </form>
      ) : (
        <form onSubmit={remove} className="space-y-4">
          <div className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">
            <p className="font-semibold">This cannot be undone.</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs">
              <li>Your profile, tasks, categories, reminders and chat history are deleted.</li>
              <li>You are removed from every project. If you are the only member, that project is deleted too.</li>
              <li>Projects with other people stay for them, and the longest-standing Manager becomes Leader if you were the only Leader.</li>
              <li>Your messages and comments in projects are deleted.</li>
            </ul>
          </div>
          <label className="block text-sm font-medium">
            Your password
            <input className={field} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus />
          </label>
          <label className="block text-sm font-medium">
            Type <b className="font-mono">DELETE</b> to confirm
            <input className={field} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" placeholder="DELETE" required />
          </label>
          {error && <p role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}
          <div className="flex gap-2 sm:justify-end">
            <button type="button" onClick={() => setStep(1)} disabled={busy} className="min-h-11 flex-1 rounded-lg border border-line px-4 text-sm hover:bg-canvas disabled:opacity-60 sm:flex-none">Back</button>
            <button type="submit" disabled={busy || !password || confirm !== "DELETE"} className="min-h-11 flex-1 rounded-lg bg-high px-5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50 sm:flex-none">
              {busy ? "Deleting..." : "Delete my account"}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export default function Profile() {
  const { user, updateUser, logout } = useAuth();
  const navigate = useNavigate();

  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [showId, setShowId] = useState(false); // the Profile ID is hidden until the eye is pressed
  const [saved, setSaved] = useState("");

  const [pw, setPw] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState({ type: "", text: "" });

  const zones = useMemo(() => zoneList(user.timezone), [user.timezone]);

  const savePassword = async (e) => {
    e.preventDefault();
    setPwMsg({ type: "", text: "" });
    if (pw.newPassword.length < 8) return setPwMsg({ type: "error", text: "New password must be at least 8 characters." });
    if (pw.newPassword !== pw.confirm) return setPwMsg({ type: "error", text: "The two new passwords do not match." });
    setPwBusy(true);
    try {
      await api.put("/auth/password", { currentPassword: pw.currentPassword, newPassword: pw.newPassword });
      setPw({ currentPassword: "", newPassword: "", confirm: "" });
      setPwMsg({ type: "ok", text: "Password changed." });
    } catch (err) {
      setPwMsg({ type: "error", text: errorMessage(err) });
    } finally {
      setPwBusy(false);
    }
  };

  const signOut = () => {
    logout();
    navigate("/login", { replace: true });
  };

  return (
    <div>
      <main className="mx-auto max-w-4xl space-y-4 px-4 py-4 sm:px-6 sm:py-6">
        <h1 className="text-xl font-semibold text-ink sm:text-2xl">Profile</h1>

        {/* Who you are */}
        <section className={`${card} flex flex-wrap items-center gap-4`}>
          <Avatar user={user} className="h-16 w-16 text-2xl sm:h-20 sm:w-20" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-lg font-semibold text-ink">{user.name}</p>
            <p className="truncate text-sm text-muted">{user.email}</p>
            {user.createdAt && <p className="mt-0.5 text-xs text-muted">Member since {memberSince(user.createdAt)}</p>}
          </div>
          <button onClick={() => { setSaved(""); setEditing(true); }} className="min-h-11 rounded-lg border border-line px-4 py-2 text-sm font-medium text-ink hover:bg-canvas max-sm:w-full">
            Edit profile
          </button>
        </section>
        {saved && <p role="status" className="rounded-lg bg-low-soft px-3 py-2 text-sm text-low">{saved}</p>}

        {/* The ID other people use to add you to a team. It never changes. */}
        <section className={`${card} flex flex-wrap items-center justify-between gap-3`} aria-label="Profile ID">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-ink">Your Profile ID</h2>
            <p className="mt-0.5 flex items-center gap-2">
              <span className="font-mono text-xl font-semibold tracking-wider text-brand-dark" data-testid="profile-id">
                {user.profileId ? (showId ? user.profileId : "•".repeat(user.profileId.length)) : "Creating..."}
              </span>
              {user.profileId && (
                <button
                  type="button"
                  onClick={() => setShowId((v) => !v)}
                  aria-label={showId ? "Hide Profile ID" : "Show Profile ID"}
                  aria-pressed={showId}
                  title={showId ? "Hide ID" : "Show ID"}
                  className="flex h-10 w-10 items-center justify-center rounded-full text-muted hover:bg-canvas hover:text-ink"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
                    <circle cx="12" cy="12" r="3" />
                    {!showId && <path d="M4 4l16 16" />}
                  </svg>
                </button>
              )}
            </p>
          </div>
          {user.profileId && <CopyButton text={user.profileId} label="Copy ID" />}
        </section>

        {/* Companies */}
        <Companies />

        {/* Details */}
        <section className={card}>
          <h2 className="text-sm font-semibold text-ink">Your details</h2>
          <dl className="mt-3 divide-y divide-line text-sm">
            {[
              ["Name", user.name],
              ["Email", user.email],
              ["Address", user.address || "Not added"],
              ["Pincode", user.pincode || "Not added"],
              ["Time zone", (user.timezone || "Asia/Kolkata").replaceAll("_", " ")],
            ].map(([k, v]) => (
              <div key={k} className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 py-2.5">
                <dt className="text-muted">{k}</dt>
                <dd className={`whitespace-pre-line break-words text-right font-medium ${v === "Not added" ? "text-muted" : "text-ink"}`}>{v}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Password */}
        <form onSubmit={savePassword} className={card}>
          <h2 className="text-sm font-semibold text-ink">Change password</h2>
          <div className="mt-3 space-y-4">
            <label className="block text-sm font-medium">
              Current password
              <input className={field} type="password" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} required />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium">
                New password
                <input className={field} type="password" autoComplete="new-password" minLength={8} maxLength={72} value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} required />
              </label>
              <label className="block text-sm font-medium">
                Confirm new password
                <input className={field} type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} required />
              </label>
            </div>
            <p className="text-xs text-muted">At least 8 characters.</p>
          </div>
          {pwMsg.text && (
            <p role={pwMsg.type === "error" ? "alert" : "status"} className={`mt-4 rounded-lg px-3 py-2 text-sm ${pwMsg.type === "error" ? "bg-high-soft text-high" : "bg-low-soft text-low"}`}>
              {pwMsg.text}
            </p>
          )}
          <div className="mt-4 flex justify-end">
            <button type="submit" disabled={pwBusy} className={primaryBtn}>{pwBusy ? "Changing..." : "Change password"}</button>
          </div>
        </form>

        <section className={`${card} flex flex-wrap items-center justify-between gap-3`} aria-label="INTechGenius website">
          <div className="min-w-0 flex-1 basis-56">
            <h2 className="text-sm font-semibold text-ink">INTechGenius website</h2>
            <p className="text-xs text-muted">Go back to intechgenius.in. You stay signed in here.</p>
          </div>
          <a
            href="https://intechgenius.in"
            className="inline-flex min-h-11 items-center rounded-lg bg-brand px-5 py-2 text-sm font-medium text-on-brand hover:bg-brand-dark"
          >
            Open website
          </a>
        </section>

        <section className={`${card} flex flex-wrap items-center justify-between gap-3`}>
          <div>
            <h2 className="text-sm font-semibold text-ink">Sign out</h2>
            <p className="text-xs text-muted">You will need to log in again on this device.</p>
          </div>
          <button onClick={signOut} className="min-h-11 rounded-lg border border-brand/40 px-5 py-2 text-sm font-medium text-brand hover:bg-brand-soft">
            Log out
          </button>
        </section>

        {/* Clear data, keep the account */}
        <section className={`${card} flex flex-wrap items-center justify-between gap-3`} aria-label="Delete my data">
          <div className="min-w-0 flex-1 basis-56">
            <h2 className="text-sm font-semibold text-ink">Delete my data</h2>
            <p className="text-xs text-muted">Delete all your tasks and projects at once. Your account stays.</p>
          </div>
          <button onClick={() => setClearing(true)} className="min-h-11 rounded-lg border border-brand/40 px-5 py-2 text-sm font-medium text-brand hover:bg-brand-soft">
            Delete data
          </button>
        </section>

        {/* Danger zone */}
        <section className={`${card} flex flex-wrap items-center justify-between gap-3 border-high/30`} aria-label="Delete account">
          <div className="min-w-0 flex-1 basis-56">
            <h2 className="text-sm font-semibold text-high">Delete account permanently</h2>
          </div>
          <button onClick={() => setDeleting(true)} className="min-h-11 rounded-lg border border-high/40 px-5 py-2 text-sm font-medium text-high hover:bg-high-soft">
            Delete account
          </button>
        </section>
      </main>

      {clearing && (
        <ClearData
          onClose={() => setClearing(false)}
          onDone={(d) => {
            setClearing(false);
            setSaved(`Deleted ${d.tasks} ${d.tasks === 1 ? "task" : "tasks"} and ${d.projects} ${d.projects === 1 ? "project" : "projects"}.`);
          }}
        />
      )}

      {deleting && (
        <DeleteAccount
          onClose={() => setDeleting(false)}
          onDeleted={() => {
            logout();
            navigate("/register", { replace: true });
          }}
        />
      )}

      {editing && (
        <EditProfile
          user={user}
          zones={zones}
          onClose={() => setEditing(false)}
          onSaved={(next) => {
            updateUser(next);
            setEditing(false);
            setSaved("Profile updated.");
          }}
        />
      )}
    </div>
  );
}
