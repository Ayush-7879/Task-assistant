import mongoose from "mongoose";
import Notification from "../models/Notification.js";

// GET /api/notifications - my latest team notifications and how many are unread
export async function listNotifications(req, res) {
  const [rows, unread] = await Promise.all([
    Notification.find({ user: req.user.id }).sort({ createdAt: -1 }).limit(40).populate("team", "name"),
    Notification.countDocuments({ user: req.user.id, readAt: null }),
  ]);
  res.json({
    unread,
    items: rows.map((n) => ({
      id: String(n._id),
      type: n.type,
      title: n.title,
      message: n.message,
      link: n.link,
      team: n.team?.name || null,
      createdAt: n.createdAt,
      read: Boolean(n.readAt),
    })),
  });
}

// PATCH /api/notifications/:id/read
export async function markRead(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: { code: "NOT_FOUND", message: "Notification not found" } });
  await Notification.updateOne({ _id: req.params.id, user: req.user.id, readAt: null }, { $set: { readAt: new Date() } });
  res.json({ ok: true });
}

// POST /api/notifications/read-all
export async function markAllRead(req, res) {
  await Notification.updateMany({ user: req.user.id, readAt: null }, { $set: { readAt: new Date() } });
  res.json({ ok: true });
}
