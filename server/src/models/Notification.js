import mongoose from "mongoose";
import { jsonOptions } from "./toJSON.js";

export const NOTIFICATION_TYPES = [
  "assigned", "deadline", "overdue", "completed", "mention", "review", "returned",
  "help", "blocker", "announcement", "discussion", "goal", "joined", "invite", "changed",
];

// Something a person should know about in a team. "dedupeKey" stops the same alert being created twice
// (for example the same deadline reminder on every run of the reminder job).
const notificationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true },
    task: { type: mongoose.Schema.Types.ObjectId, ref: "Task", default: null },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    title: { type: String, required: true, maxlength: 200 },
    message: { type: String, default: "", maxlength: 400 },
    link: { type: String, default: "" },
    dedupeKey: { type: String, default: undefined },
    readAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, toJSON: jsonOptions }
);

notificationSchema.index({ user: 1, createdAt: -1 });
notificationSchema.index({ user: 1, dedupeKey: 1 }, { unique: true, partialFilterExpression: { dedupeKey: { $type: "string" } } });

export default mongoose.model("Notification", notificationSchema);
