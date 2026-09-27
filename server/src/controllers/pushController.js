import { z } from "zod";
import PushSubscription from "../models/PushSubscription.js";
import { configured, getPublicKey } from "../services/pushService.js";

// The client needs this to call PushManager.subscribe(). Not a secret.
export async function publicKey(req, res) {
  res.json({ configured: configured(), publicKey: configured() ? getPublicKey() : null });
}

const subscribeSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }),
});

// Saves (or replaces) the subscription for this browser. Called once the
// user grants notification permission and the browser hands back a
// PushSubscription object.
export async function subscribe(req, res) {
  const parsed = subscribeSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Invalid push subscription" } });
  }
  if (!configured()) {
    return res.status(503).json({ error: { code: "PUSH_NOT_SET_UP", message: "Push notifications are not set up on this server" } });
  }
  const { endpoint, keys } = parsed.data;
  const userAgent = (req.headers["user-agent"] || "").slice(0, 300);

  await PushSubscription.findOneAndUpdate(
    { endpoint },
    { $set: { user: req.user.id, endpoint, keys, userAgent } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  res.status(201).json({ ok: true });
}

// Called when the user turns notifications off, or the browser reports the
// subscription is no longer valid.
export async function unsubscribe(req, res) {
  const parsed = z.object({ endpoint: z.string().url() }).safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "endpoint is required" } });
  }
  await PushSubscription.deleteOne({ endpoint: parsed.data.endpoint, user: req.user.id });
  res.json({ ok: true });
}
