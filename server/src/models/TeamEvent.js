import mongoose from "mongoose";
import { jsonOptions } from "./toJSON.js";

export const EVENT_KINDS = ["meeting", "event", "reminder"];

// A meeting, event or important reminder on the team calendar (task deadlines are added from the tasks).
const eventSchema = new mongoose.Schema(
  {
    team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    kind: { type: String, enum: EVENT_KINDS, default: "meeting" },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, default: null },
    notes: { type: String, default: null, trim: true, maxlength: 500 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true, toJSON: jsonOptions }
);

eventSchema.index({ team: 1, startsAt: 1 });

export default mongoose.model("TeamEvent", eventSchema);
