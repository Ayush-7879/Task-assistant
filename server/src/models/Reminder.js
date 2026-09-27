import mongoose from "mongoose";
import { jsonOptions } from "./toJSON.js";

const reminderSchema = new mongoose.Schema(
  {
    task: { type: mongoose.Schema.Types.ObjectId, ref: "Task", required: true },
    remindAt: { type: Date, required: true },
    sent: { type: Boolean, default: false },
    channel: { type: String, enum: ["browser", "email"], default: "browser" },
  },
  { toJSON: jsonOptions }
);

reminderSchema.index({ sent: 1, remindAt: 1 });

export default mongoose.model("Reminder", reminderSchema);
