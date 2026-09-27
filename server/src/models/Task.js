import mongoose from "mongoose";
import { jsonOptions } from "./toJSON.js";

const taskSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    category: { type: mongoose.Schema.Types.ObjectId, ref: "Category", default: null },
    title: { type: String, required: true, trim: true, maxlength: 255 },
    description: { type: String, default: null, maxlength: 5000 },
    priority: { type: String, enum: ["low", "medium", "high"], default: "medium" },
    status: { type: String, enum: ["pending", "in_progress", "completed"], default: "pending" },
    dueAt: { type: Date, default: null },
    estimatedMinutes: { type: Number, default: null, min: 1 },
    completedAt: { type: Date, default: null },
    subtasks: {
      type: [
        new mongoose.Schema(
          { title: { type: String, required: true, trim: true, maxlength: 200 }, done: { type: Boolean, default: false } },
          { _id: false }
        ),
      ],
      default: [],
    },
    // Reminders (Phase 7)
    remindBefore: { type: Number, default: 30, min: 0, max: 10080 }, // minutes before dueAt
    snoozedUntil: { type: Date, default: null },
    emailedDueSoonAt: { type: Date, default: null },
    emailedOverdueAt: { type: Date, default: null },
    // Push notifications (Phase 10)
    pushedDueSoonAt: { type: Date, default: null },
    pushedOverdueAt: { type: Date, default: null },
    createdVia: { type: String, enum: ["manual", "ai"], default: "manual" },
  },
  { timestamps: true, toJSON: jsonOptions }
);

taskSchema.index({ user: 1, status: 1, dueAt: 1 });
taskSchema.index({ user: 1, completedAt: 1 }); // Phase 8 stats

export default mongoose.model("Task", taskSchema);
