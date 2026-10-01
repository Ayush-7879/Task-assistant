import mongoose from "mongoose";
import { jsonOptions } from "./toJSON.js";

export const MILESTONE_STATUS = ["pending", "in_progress", "completed"];

// A smaller step of a team goal, with its own deadline and a person responsible.
const milestoneSchema = new mongoose.Schema(
  {
    team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true },
    goal: { type: mongoose.Schema.Types.ObjectId, ref: "Goal", required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, default: null, trim: true, maxlength: 500 },
    dueAt: { type: Date, default: null },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    status: { type: String, enum: MILESTONE_STATUS, default: "pending" },
    completedAt: { type: Date, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true, toJSON: jsonOptions }
);

milestoneSchema.index({ goal: 1, dueAt: 1, createdAt: 1 });

export default mongoose.model("Milestone", milestoneSchema);
