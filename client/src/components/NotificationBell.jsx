import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import api, { errorMessage } from "../api/axios.js";
import { formatMinutes, useReminders } from "../hooks/useReminders.js";
import { usePushNotifications } from "../hooks/usePush.js";
import { notifyTasksChanged } from "../pwa.js";
import { installAudioUnlock, playBeep, setSound, soundOn } from "../utils/beep.js";

// Bell with a count of due-soon and overdue tasks, and a panel to snooze or finish them.
export default function NotificationBell({ onChanged }) {
  const { upcoming, overdue, permission, requestPermission, refresh } = useReminders();
  const push = usePushNotifications();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const boxRef = useRef(null);
  const navigate = useNavigate();

  // Team notifications: new task assigned, deadlines, overdue, completed, mentions, review.
  const [team, setTeam] = useState({ unread: 0, items: [] });
  // A beep when a new team notification arrives. The first load only records what is already there, so opening
  // the app does not beep for old unread items.
  const knownUnread = useRef(null);
  const [sound, setSoundState] = useState(soundOn);
  const toggleSound = () => {
    const next = !sound;
    setSound(next);
    setSoundState(next);
    if (next) playBeep(); // so you hear what it sounds like
  };
  const loadTeam = useCallback(async () => {
    try {
      const data = (await api.get("/notifications")).data;
      const unreadIds = new Set(data.items.filter((n) => !n.read).map((n) => n.id));
      if (knownUnread.current && [...unreadIds].some((id) => !knownUnread.current.has(id))) playBeep();
      knownUnread.current = unreadIds;
      setTeam(data);
    } catch {
      /* offline or logged out: keep what we had */
    }
  }, []);
  useEffect(() => {
    installAudioUnlock();
    loadTeam();
    const timer = setInterval(loadTeam, 20000);
    // A push from the server reached the service worker: look for the new notification right away.
    const onWorker = (e) => e.data?.type === "push" && loadTeam();
    navigator.serviceWorker?.addEventListener("message", onWorker);
    return () => {
      clearInterval(timer);
      navigator.serviceWorker?.removeEventListener("message", onWorker);
    };
  }, [loadTeam]);
  const openTeamItem = async (n) => {
    setOpen(false);
    if (!n.read) api.patch(`/notifications/${n.id}/read`).then(loadTeam).catch(() => {});
    navigate(n.link);
  };
  const readAll = () => api.post("/notifications/read-all").then(loadTeam).catch(() => {});

  const count = upcoming.length + overdue.length + team.unread;

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => boxRef.current && !boxRef.current.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const act = async (fn) => {
    setError("");
    try {
      await fn();
      await refresh();
      onChanged?.();
      notifyTasksChanged(); // let the page behind the bell reload its list
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const snooze = (t) => act(() => api.post(`/reminders/${t.id}/snooze`, { minutes: 10 }));
  const done = (t) => act(() => api.patch(`/tasks/${t.id}/complete`));

  const Row = ({ t, text, late }) => (
    <li className="px-3 py-2.5">
      <p className="text-sm font-medium text-ink">{t.title}</p>
      <p className={`text-xs ${late ? "text-high" : "text-muted"}`}>{text}</p>
      <div className="mt-1.5 flex gap-2 text-xs">
        <button onClick={() => snooze(t)} className="min-h-9 rounded-md border border-line px-3 py-1 hover:bg-canvas">
          Snooze 10 min
        </button>
        <button onClick={() => done(t)} className="min-h-9 rounded-md bg-brand px-3 py-1 text-on-brand hover:bg-brand-dark">
          Done
        </button>
      </div>
    </li>
  );

  return (
    <div className="relative" ref={boxRef}>
      <button
        onClick={() => setOpen((v) => !v)}
        aria-label={`Reminders, ${count} alert${count === 1 ? "" : "s"}`}
        aria-expanded={open}
        className="relative flex h-10 w-10 items-center justify-center rounded-lg border border-line hover:bg-canvas md:h-auto md:w-auto md:p-2"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {count > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-high px-1 text-[11px] font-semibold text-on-high">
            {count > 9 ? "9+" : count}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-x-3 top-full z-40 mt-2 overflow-hidden rounded-xl border border-line bg-surface shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:w-80">
          <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2 text-xs">
            <span className="text-muted">Beep sound for new notifications</span>
            <button
              type="button"
              role="switch"
              aria-checked={sound}
              onClick={toggleSound}
              className={`min-h-8 shrink-0 rounded-md border px-2.5 py-1 font-semibold ${sound ? "border-brand bg-brand-soft text-brand-dark" : "border-line text-muted hover:bg-canvas"}`}
            >
              {sound ? "On" : "Off"}
            </button>
          </div>

          {permission === "default" && (
            <div className="border-b border-line bg-brand-soft px-3 py-2.5 text-xs text-brand-dark">
              Get a pop-up when a task is due.{" "}
              <button onClick={requestPermission} className="font-semibold underline">
                Turn on notifications
              </button>
            </div>
          )}
          {permission === "denied" && (
            <div className="border-b border-line bg-medium-soft px-3 py-2.5 text-xs text-medium">
              Notifications are blocked. Allow them in your browser's site settings to get pop-ups.
            </div>
          )}

          {push.supported && !push.checking && (
            <div className="border-b border-line bg-canvas px-3 py-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted">
                  {push.subscribed ? "Alerts still arrive with the app closed." : "Get alerts even with the app closed."}
                </span>
                <button
                  onClick={push.subscribed ? push.disable : push.enable}
                  disabled={push.busy}
                  className="min-h-8 shrink-0 rounded-md border border-line px-2.5 py-1 font-semibold hover:bg-surface disabled:opacity-60"
                >
                  {push.busy ? "..." : push.subscribed ? "Turn off" : "Turn on"}
                </button>
              </div>
              {push.error && <p className="mt-1.5 text-high">{push.error}</p>}
            </div>
          )}

          {error && <p role="alert" className="border-b border-line bg-high-soft px-3 py-2 text-xs text-high">{error}</p>}

          {upcoming.length + overdue.length + team.items.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-muted">Nothing due soon.</p>
          ) : (
            <div className="max-h-[50dvh] overflow-y-auto sm:max-h-96">
              {team.items.length > 0 && (
                <>
                  <div className="flex items-center justify-between bg-canvas px-3 py-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Project</p>
                    {team.unread > 0 && (
                      <button onClick={readAll} className="text-[11px] font-medium text-brand hover:underline">Mark all read</button>
                    )}
                  </div>
                  <ul className="divide-y divide-line">
                    {team.items.slice(0, 10).map((n) => (
                      <li key={n.id}>
                        <button onClick={() => openTeamItem(n)} className={`flex w-full items-start gap-2 px-3 py-2.5 text-left hover:bg-canvas ${n.read ? "" : "bg-brand-soft/40"}`}>
                          <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read ? "bg-transparent" : "bg-gold"}`} aria-hidden="true" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-ink">{n.title}</span>
                            {n.message && <span className="block truncate text-xs text-muted">{n.message}</span>}
                            <span className="block text-[11px] text-muted">{n.team}</span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {upcoming.length > 0 && (
                <>
                  <p className="bg-canvas px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">Due soon</p>
                  <ul className="divide-y divide-line">
                    {upcoming.map((t) => (
                      <Row key={t.id} t={t} text={`Due in ${formatMinutes(t.minutesLeft)}`} />
                    ))}
                  </ul>
                </>
              )}
              {overdue.length > 0 && (
                <>
                  <p className="bg-canvas px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">Overdue</p>
                  <ul className="divide-y divide-line">
                    {overdue.map((t) => (
                      <Row key={t.id} t={t} late text={`Overdue by ${formatMinutes(t.minutesLate)}`} />
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
