import mongoose from "mongoose";
import { jsonOptions } from "./toJSON.js";

// The channels of the team chat. They are the same for every team.
export const CHANNELS = [
  { key: "hub", name: "Project Hub", description: "Everyday talk, code, APIs, bugs and updates" },
  { key: "help", name: "Help", description: "Ask for help and answer questions" },
  { key: "announcements", name: "Announcements", description: "Important news. Only a Leader or Manager posts here" },
];
export const CHANNEL_KEYS = CHANNELS.map((c) => c.key);

// One message in a team channel. Files are Attachment documents (Attachment.message). A deleted message is kept
// as an empty shell so replies to it, and everybody's screen, stay in step.
const reactionSchema = new mongoose.Schema(
  {
    emoji: { type: String, required: true, maxlength: 8 },
    users: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }], default: [] },
  },
  { _id: false }
);

const teamMessageSchema = new mongoose.Schema(
  {
    team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true },
    channel: { type: String, enum: CHANNEL_KEYS, required: true },
    author: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    text: { type: String, default: "", trim: true, maxlength: 2000 },
    replyTo: { type: mongoose.Schema.Types.ObjectId, ref: "TeamMessage", default: null },
    mentions: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }], default: [] },
    reactions: { type: [reactionSchema], default: [] },
    pinned: { type: Boolean, default: false },
    pinnedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    pinnedAt: { type: Date, default: null },
    editedAt: { type: Date, default: null },
    deleted: { type: Boolean, default: false },
    task: { type: mongoose.Schema.Types.ObjectId, ref: "Task", default: null }, // the task made from this message
  },
  { timestamps: true, toJSON: jsonOptions }
);

teamMessageSchema.index({ team: 1, channel: 1, createdAt: -1 });
teamMessageSchema.index({ team: 1, channel: 1, updatedAt: -1 });
teamMessageSchema.index({ team: 1, channel: 1, pinned: 1 });

export default mongoose.model("TeamMessage", teamMessageSchema);
