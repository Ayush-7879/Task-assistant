import mongoose from "mongoose";
import { jsonOptions } from "./toJSON.js";

// One model for the three ways of asking for help inside a team:
//   help    - "Need Help": posted for the whole team, a Leader can give it to someone
//   ask     - "Ask a Teammate": sent straight to one person
//   blocker - a problem that stops a team goal; always linked to that goal
export const SUPPORT_KINDS = ["help", "ask", "blocker"];
export const SUPPORT_STATUS = ["open", "in_progress", "resolved"];

const supportSchema = new mongoose.Schema(
  {
    team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true },
    kind: { type: String, enum: SUPPORT_KINDS, required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, default: null, trim: true, maxlength: 2000 },
    priority: { type: String, enum: ["low", "medium", "high", "urgent"], default: "medium" },
    task: { type: mongoose.Schema.Types.ObjectId, ref: "Task", default: null }, // the task it is about, if any
    goal: { type: mongoose.Schema.Types.ObjectId, ref: "Goal", default: null },
    requester: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }, // who asked / reported
    assignee: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }, // who is helping
    status: { type: String, enum: SUPPORT_STATUS, default: "open" },
    resolution: { type: String, default: null, trim: true, maxlength: 1000 },
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true, toJSON: jsonOptions }
);

supportSchema.index({ team: 1, createdAt: -1 });
supportSchema.index({ goal: 1, createdAt: -1 });

export default mongoose.model("Support", supportSchema);
