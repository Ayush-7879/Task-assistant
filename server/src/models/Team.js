import mongoose from "mongoose";
import { jsonOptions } from "./toJSON.js";

// "member" is shown as "Other" (with an optional post). A Reviewer checks tasks that were sent for review.
export const ROLES = ["leader", "manager", "reviewer", "member"];

// The role belongs to the membership, so one user can be Leader in one team and Member in another.
const memberSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    role: { type: String, enum: ROLES, default: "member" },
    // Only used by the "Other" role (stored as "member"): the person's own post, such as "Designer".
    title: { type: String, default: null, trim: true, maxlength: 40 },
    // "view" = read only. A Manager sets it; a Manager always has full access. Everyone starts with "edit".
    access: { type: String, enum: ["view", "edit"], default: "edit" },
    // The company (or Main profile, null) in which this person sees the team. Each member chooses their own.
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", default: null },
    joinedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const teamSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    members: { type: [memberSchema], default: [] },
  },
  { timestamps: true, toJSON: jsonOptions }
);

teamSchema.index({ "members.user": 1 });

export default mongoose.model("Team", teamSchema);
