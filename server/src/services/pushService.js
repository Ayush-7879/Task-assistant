// Web Push (real background notifications, even with the app fully closed).
// Needs VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT in server/.env
// and the `web-push` package (npm install in server). Falls back to "off"
// with a clear log line if any of that is missing, same pattern as the
// email reminders in reminderJob.js.
import PushSubscription from "../models/PushSubscription.js";

let webpush = null;
let ready = false;

export const configured = () =>
  Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT);

async function getWebPush() {
  if (webpush) return webpush;
  // Loaded lazily so the app still starts if the package is not installed yet.
  const mod = await import("web-push");
  webpush = mod.default ?? mod;
  return webpush;
}

async function ensureReady() {
  if (ready) return true;
  if (!configured()) return false;
  const wp = await getWebPush();
  wp.setVapidDetails(process.env.VAPID_SUBJECT, process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
  ready = true;
  return true;
}

// The public key the client needs to call PushManager.subscribe().
export function getPublicKey() {
  return process.env.VAPID_PUBLIC_KEY || null;
}

// Sends one notification to every device the user has enabled push on.
// Returns how many actually went out. Subscriptions the browser has thrown
// away (410 Gone, or 404 Not Found) are removed so they are not retried
// forever.
export async function sendToUser(userId, payload) {
  if (!(await ensureReady())) return 0;
  const wp = await getWebPush();
  const subs = await PushSubscription.find({ user: userId });
  if (subs.length === 0) return 0;

  const body = JSON.stringify(payload);
  let sent = 0;
  await Promise.all(
    subs.map(async (sub) => {
      try {
        await wp.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, body);
        sent += 1;
      } catch (err) {
        const status = err?.statusCode;
        if (status === 404 || status === 410) {
          await PushSubscription.deleteOne({ _id: sub._id });
        } else {
          console.error("Push send failed:", status || err.message);
        }
      }
    })
  );
  return sent;
}
