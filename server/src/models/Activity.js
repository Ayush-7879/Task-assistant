import mongoose from "mongoose";
import { jsonOptions } from "./toJSON.js";

// One line of team history. "text" is what happened, without the person's name (the name is added when it
// is shown, so a renamed person shows correctly).
const activitySchema = new mongoose.Schema(
  {
    team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    type: { type: String, required: true, maxlength: 40 },
    task: { type: mongoose.Schema.Types.ObjectId, ref: "Task", default: null },
    goal: { type: mongoose.Schema.Types.ObjectId, ref: "Goal", default: null },
    taskTitle: { type: String, default: null, maxlength: 255 },
    text: { type: String, required: true, maxlength: 400 },
  },
  { timestamps: { createdAt: true, updatedAt: false }, toJSON: jsonOptions }
);

activitySchema.index({ team: 1, createdAt: -1 });
activitySchema.index({ task: 1, createdAt: -1 });
activitySchema.index({ goal: 1, createdAt: -1 });

export default mongoose.model("Activity", activitySchema);
