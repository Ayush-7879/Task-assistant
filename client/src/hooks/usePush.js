import { useCallback, useEffect, useState } from "react";
import api, { errorMessage } from "../api/axios.js";

// Real push notifications (Phase 10): unlike useReminders' polling + browser
// Notification, these still arrive when every tab is closed. They need the
// production service worker (see client/src/pwa.js -> registerServiceWorker,
// which only registers in a `vite build` + `vite preview`, never in dev) and
// a VAPID key pair set up on the server (server/.env, see README).
const isSupported = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

// PushManager wants the VAPID public key as a Uint8Array, but the server
// hands it out as a base64url string.
function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

// Resolves to the service worker registration, or null if none is
// registered yet (for example: running `npm run dev`, or the very first
// moment after a production page load, before it activates).
async function getRegistration() {
  if (!("serviceWorker" in navigator)) return null;
  const existing = await navigator.serviceWorker.getRegistration("/");
  if (existing) return existing;
  return Promise.race([navigator.serviceWorker.ready, new Promise((resolve) => setTimeout(() => resolve(null), 3000))]);
}

export function usePushNotifications() {
  const supported = isSupported();
  const [permission, setPermission] = useState(supported ? Notification.permission : "unsupported");
  const [subscribed, setSubscribed] = useState(false);
  const [checking, setChecking] = useState(supported);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    if (!supported) return;
    setChecking(true);
    try {
      const reg = await getRegistration();
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      setSubscribed(Boolean(sub));
    } finally {
      setChecking(false);
    }
  }, [supported]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const enable = useCallback(async () => {
    if (!supported) return;
    setError("");
    setBusy(true);
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result !== "granted") return;

      const reg = await getRegistration();
      if (!reg) {
        setError("Build and preview the app first (see \"Use it on your phone\" in the README) — push needs the installable version.");
        return;
      }

      const { data: keyRes } = await api.get("/push/public-key");
      if (!keyRes.configured || !keyRes.publicKey) {
        setError("Push notifications are not set up on the server yet.");
        return;
      }

      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(keyRes.publicKey),
        });
      }
      await api.post("/push/subscribe", sub.toJSON());
      setSubscribed(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }, [supported]);

  const disable = useCallback(async () => {
    setError("");
    setBusy(true);
    try {
      const reg = await getRegistration();
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (sub) {
        await api.post("/push/unsubscribe", { endpoint: sub.endpoint }).catch(() => {});
        await sub.unsubscribe();
      }
      setSubscribed(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }, []);

  return { supported, permission, subscribed, checking, busy, error, enable, disable };
}
