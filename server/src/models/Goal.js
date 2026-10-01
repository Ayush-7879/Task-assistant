import mongoose from "mongoose";
import { jsonOptions } from "./toJSON.js";

// A team goal such as "Complete Module 1". Its progress comes from the tasks linked to it (Task.goal) and its milestones.
const goalSchema = new mongoose.Schema(
  {
    team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, default: null, trim: true, maxlength: 500 },
    dueAt: { type: Date, default: null },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }, // the person who answers for the goal
    contributors: { type: [mongoose.Schema.Types.ObjectId], default: [] },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true, toJSON: jsonOptions }
);

goalSchema.index({ team: 1, createdAt: -1 });

export default mongoose.model("Goal", goalSchema);
