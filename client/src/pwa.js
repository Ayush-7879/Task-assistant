import { useCallback, useEffect, useState } from "react";

// Register the service worker in production builds only. In dev it would cache stale modules.
export function registerServiceWorker() {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch((err) => console.warn("Service worker failed:", err));
  });
}

export const isStandalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true);

const isIos = () =>
  typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;

const DISMISS_KEY = "ta_install_dismissed";
const readDismissed = () => {
  try {
    return localStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
};

// "Add to Home Screen" support. Chrome and Edge give us a prompt to trigger.
// iOS Safari has no prompt, so we show manual steps instead.
export function useInstallPrompt() {
  const [deferred, setDeferred] = useState(null);
  const [installed, setInstalled] = useState(isStandalone());
  const [dismissed, setDismissed] = useState(readDismissed);

  useEffect(() => {
    const onPrompt = (e) => {
      e.preventDefault();
      setDeferred(e);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const install = useCallback(async () => {
    if (!deferred) return;
    deferred.prompt();
    await deferred.userChoice;
    setDeferred(null);
  }, [deferred]);

  const dismiss = useCallback(() => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      /* storage unavailable: the banner may return next visit */
    }
  }, []);

  const ios = isIos();
  return {
    canInstall: !installed && Boolean(deferred),
    showIosHelp: !installed && ios,
    visible: !installed && !dismissed && (Boolean(deferred) || ios),
    install,
    dismiss,
  };
}

export function useOnline() {
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);
  return online;
}

// Pages call this to reload when something changed elsewhere (for example the reminder bell).
export const TASKS_CHANGED = "tasks:changed";
export const notifyTasksChanged = () => window.dispatchEvent(new Event(TASKS_CHANGED));

export function useOnTasksChanged(handler) {
  useEffect(() => {
    window.addEventListener(TASKS_CHANGED, handler);
    return () => window.removeEventListener(TASKS_CHANGED, handler);
  }, [handler]);
}
