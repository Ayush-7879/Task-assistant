import mongoose from "mongoose";
import { jsonOptions } from "./toJSON.js";

export const DISCUSSION_KINDS = ["question", "idea", "problem", "discussion"];

// A topic in the team discussion board. Replies are comments (Comment.discussion).
const discussionSchema = new mongoose.Schema(
  {
    team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true },
    author: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    body: { type: String, default: null, trim: true, maxlength: 3000 },
    kind: { type: String, enum: DISCUSSION_KINDS, default: "discussion" },
    pinned: { type: Boolean, default: false },
    resolved: { type: Boolean, default: false },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    resolvedAt: { type: Date, default: null },
    lastActivityAt: { type: Date, default: Date.now },
  },
  { timestamps: true, toJSON: jsonOptions }
);

discussionSchema.index({ team: 1, pinned: -1, lastActivityAt: -1 });

export default mongoose.model("Discussion", discussionSchema);
