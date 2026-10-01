import mongoose from "mongoose";
import { jsonOptions } from "./toJSON.js";

// A progress note on a goal, such as "Backend completed, now working on testing."
const goalUpdateSchema = new mongoose.Schema(
  {
    team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true },
    goal: { type: mongoose.Schema.Types.ObjectId, ref: "Goal", required: true },
    author: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    text: { type: String, required: true, trim: true, maxlength: 500 },
  },
  { timestamps: { createdAt: true, updatedAt: false }, toJSON: jsonOptions }
);

goalUpdateSchema.index({ goal: 1, createdAt: -1 });

export default mongoose.model("GoalUpdate", goalUpdateSchema);
