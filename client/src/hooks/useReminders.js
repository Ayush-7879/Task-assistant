import { useCallback, useEffect, useRef, useState } from "react";
import api from "../api/axios.js";
import { playBeep } from "../utils/beep.js";

const SEEN_KEY = "ta_notified";
const BEEPED_KEY = "ta_beeped"; // alerts that already made a beep (kept even when pop-ups are not allowed)
const POLL_MS = 20 * 1000; // the page asks for due-soon and overdue tasks every 20 seconds, so the beep comes close to the time
const MAX_POPUPS_PER_CHECK = 3;

const supported = typeof window !== "undefined" && "Notification" in window;

const readSeen = () => {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || "[]"));
  } catch {
    return new Set();
  }
};
const writeSeen = (set) => {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...set].slice(-200)));
  } catch {
    /* storage unavailable: alerts may repeat after a reload */
  }
};

const readBeeped = () => {
  try {
    return new Set(JSON.parse(localStorage.getItem(BEEPED_KEY) || "[]"));
  } catch {
    return new Set();
  }
};
const writeBeeped = (set) => {
  try {
    localStorage.setItem(BEEPED_KEY, JSON.stringify([...set].slice(-200)));
  } catch {
    /* storage unavailable: a beep may repeat after a reload */
  }
};

export function formatMinutes(m) {
  if (m < 60) return `${m} min`;
  if (m < 1440) {
    const h = Math.floor(m / 60);
    const r = m % 60;
    return r ? `${h} h ${r} min` : `${h} h`;
  }
  const d = Math.floor(m / 1440);
  return `${d} day${d === 1 ? "" : "s"}`;
}

// Polls the server every minute for due-soon and overdue tasks and shows a
// browser notification once for each new alert (when permission is granted).
export function useReminders() {
  const [data, setData] = useState({ upcoming: [], overdue: [] });
  const [permission, setPermission] = useState(supported ? Notification.permission : "unsupported");
  const seen = useRef(readSeen());
  const beeped = useRef(readBeeped());

  // Android Chrome and installed apps only allow notifications through a service worker,
  // so use that when it is registered and fall back to the plain Notification otherwise.
  const popup = useCallback((title, body, key) => {
    const options = { body, tag: key, icon: "/icon-192.png", badge: "/icon-192.png" };
    const plain = () => {
      try {
        new Notification(title, options);
      } catch {
        /* this browser cannot show notifications right now */
      }
    };
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .getRegistration()
        .then((reg) => (reg ? reg.showNotification(title, options) : plain()))
        .catch(plain);
    } else {
      plain();
    }
  }, []);

  // A timer for the exact moment the server says the next alert starts (a reminder window opens, a task turns
  // overdue, or a snooze ends), so the alarm and beep come right then and not at the next 20 second check.
  const exactTimer = useRef(null);
  const checkAgain = useRef(null);

  const refresh = useCallback(async () => {
    try {
      const { data: res } = await api.get("/reminders/upcoming");
      setData({ upcoming: res.upcoming, overdue: res.overdue });

      clearTimeout(exactTimer.current);
      if (res.nextAt) {
        // Measured on the server's clock, so a wrong clock on this device does not matter. +150 ms so the server
        // sees the moment as already passed.
        const wait = new Date(res.nextAt).getTime() - new Date(res.now).getTime() + 150;
        if (wait > 0 && wait < 6 * 60 * 60 * 1000) exactTimer.current = setTimeout(() => checkAgain.current?.(), wait);
      }

      // A beep for every new alert (due soon, overdue, or an overdue step), once for each.
      const alertKeys = [
        ...res.upcoming.map((t) => `soon:${t.id}:${t.dueAt}:${t.snoozedUntil || ""}`),
        ...res.overdue.map((t) => `late:${t.id}:${t.dueAt}:${t.snoozedUntil || ""}`),
        ...(res.steps || []).map((s) => s.key),
      ];
      const fresh = alertKeys.filter((k) => !beeped.current.has(k));
      if (fresh.length) {
        fresh.forEach((k) => beeped.current.add(k));
        writeBeeped(beeped.current);
        playBeep();
      }

      if (supported && Notification.permission === "granted") {
        const items = [
          ...res.upcoming.map((t) => ({ t, kind: "soon" })),
          ...res.overdue.map((t) => ({ t, kind: "late" })),
        ];
        let shown = 0;
        for (const { t, kind } of items) {
          const key = `${kind}:${t.id}:${t.dueAt}:${t.snoozedUntil || ""}`;
          if (seen.current.has(key)) continue;
          seen.current.add(key);
          if (shown >= MAX_POPUPS_PER_CHECK) continue; // mark as seen without a popup
          shown += 1;
          if (kind === "soon") popup(`Due soon: ${t.title}`, `Due in ${formatMinutes(t.minutesLeft)}`, key);
          else popup(`Overdue: ${t.title}`, `Was due ${formatMinutes(t.minutesLate)} ago`, key);
        }
        // Steps inside a task: one pop-up when a step becomes overdue.
        for (const s of res.steps || []) {
          if (seen.current.has(s.key)) continue;
          seen.current.add(s.key);
          if (shown >= MAX_POPUPS_PER_CHECK) continue;
          shown += 1;
          popup(`Step overdue: ${s.title}`, s.taskTitle, s.key);
        }
        writeSeen(seen.current);
      }
    } catch {
      /* offline or logged out: keep the last known alerts */
    }
  }, [popup]);

  useEffect(() => {
    checkAgain.current = refresh;
    refresh();
    const timer = setInterval(refresh, POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      clearTimeout(exactTimer.current);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  const requestPermission = useCallback(async () => {
    if (!supported) return;
    const result = await Notification.requestPermission();
    setPermission(result);
    if (result === "granted") refresh();
  }, [refresh]);

  return { ...data, permission, requestPermission, refresh };
}
