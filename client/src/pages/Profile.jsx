import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import api, { errorMessage } from "../api/axios.js";
import { useAuth } from "../context/AuthContext.jsx";
import Avatar from "../components/Avatar.jsx";
import Modal from "../components/Modal.jsx";
import CopyButton from "../components/CopyButton.jsx";

const field =
  "mt-1 min-h-11 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 disabled:bg-canvas disabled:text-muted";
const card = "rounded-xl border border-line bg-surface p-4 shadow-sm sm:p-5";
const primaryBtn = "min-h-11 rounded-lg bg-ink px-5 py-2 text-sm font-medium text-on-ink hover:bg-brand disabled:opacity-60";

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

function Stat({ label, value, tone }) {
  return (
    <div className="rounded-xl border border-line bg-canvas px-3 py-3 text-center">
      <p className={`text-2xl font-semibold ${tone || "text-ink"}`}>{value}</p>
      <p className="mt-0.5 text-xs text-muted">{label}</p>
    </div>
  );
}

export default function Profile() {
  const { user, updateUser, logout } = useAuth();
  const navigate = useNavigate();

  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState("");

  const [pw, setPw] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState({ type: "", text: "" });

  const [tasks, setTasks] = useState(null);
  const zones = useMemo(() => zoneList(user.timezone), [user.timezone]);

  useEffect(() => {
    api.get("/tasks").then((r) => setTasks(r.data)).catch(() => setTasks([]));
  }, []);

  const stats = useMemo(() => {
    if (!tasks) return null;
    const now = new Date();
    const done = tasks.filter((t) => t.status === "completed").length;
    const overdue = tasks.filter((t) => t.status !== "completed" && t.dueAt && new Date(t.dueAt) < now).length;
    return { total: tasks.length, done, overdue, pending: tasks.length - done - overdue };
  }, [tasks]);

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
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-4 sm:py-6">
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
            <p className="mt-0.5 font-mono text-xl font-semibold tracking-wider text-brand-dark" data-testid="profile-id">{user.profileId || "Creating..."}</p>
          </div>
          {user.profileId && <CopyButton text={user.profileId} label="Copy ID" />}
        </section>

        {/* Numbers */}
        <section className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Your tasks">
          <Stat label="Total tasks" value={stats ? stats.total : "-"} />
          <Stat label="Completed" value={stats ? stats.done : "-"} tone="text-low" />
          <Stat label="Pending" value={stats ? stats.pending : "-"} tone="text-medium" />
          <Stat label="Overdue" value={stats ? stats.overdue : "-"} tone={stats?.overdue ? "text-high" : undefined} />
        </section>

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

        <section className={`${card} flex flex-wrap items-center justify-between gap-3`}>
          <div>
            <h2 className="text-sm font-semibold text-ink">Sign out</h2>
            <p className="text-xs text-muted">You will need to log in again on this device.</p>
          </div>
          <button onClick={signOut} className="min-h-11 rounded-lg border border-high/40 px-5 py-2 text-sm font-medium text-high hover:bg-high-soft">
            Log out
          </button>
        </section>
      </main>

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
