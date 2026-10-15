import mongoose from "mongoose";
import { jsonOptions } from "./toJSON.js";

const taskSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    category: { type: mongoose.Schema.Types.ObjectId, ref: "Category", default: null },
    title: { type: String, required: true, trim: true, maxlength: 255 },
    description: { type: String, default: null, maxlength: 5000 },
    priority: { type: String, enum: ["low", "medium", "high", "urgent"], default: "medium" }, // "urgent" is for team tasks
    // "review" is only used by team tasks: finished by the assignee, waiting to be checked.
    status: { type: String, enum: ["pending", "in_progress", "review", "completed"], default: "pending" },
    team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", default: null }, // set when it was added inside a team
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", default: null }, // null = Main profile
    // For a team task "user" is the person responsible (the assignee) and createdBy is who made it.
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    goal: { type: mongoose.Schema.Types.ObjectId, ref: "Goal", default: null },
    // Team members who were @mentioned in the task comments. They are added to the task automatically.
    participants: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }], default: [] },
    source: { type: String, enum: ["discussion"], default: null }, // set when the task was made from a chat message
    // Time tracking: finished work time in timeSpentMs, plus the running stretch since timerStartedAt.
    timeSpentMs: { type: Number, default: 0, min: 0 },
    timerStartedAt: { type: Date, default: null },
    endedAt: { type: Date, default: null }, // when the assignee pressed End
    startedAt: { type: Date, default: null },
    heldAt: { type: Date, default: null }, // set while the task is on hold
    place: { type: String, enum: ["home", "office"], default: "home" }, // where the task is done
    dueAt: { type: Date, default: null },
    // Repeating tasks: each day/week/month is its own task, all sharing one seriesId (see utils/recurrence.js).
    repeat: { type: String, enum: ["none", "daily", "weekdays", "weekly", "monthly"], default: "none" },
    repeatUntil: { type: Date, default: null }, // last day the task repeats; null = keeps repeating
    seriesId: { type: mongoose.Schema.Types.ObjectId, default: null },
    seriesStart: { type: Date, default: null }, // the first due time of the series (a month-end task keeps its day)
    seriesGeneratedUntil: { type: Date, default: null }, // how far days were already created, so a deleted day is not made again
    estimatedMinutes: { type: Number, default: null, min: 1 },
    completedAt: { type: Date, default: null },
    subtasks: {
      type: [
        new mongoose.Schema(
          {
            title: { type: String, required: true, trim: true, maxlength: 200 },
            done: { type: Boolean, default: false },
            dueAt: { type: Date, default: null },
            priority: { type: String, enum: ["low", "medium", "high"], default: "medium" },
            estimatedMinutes: { type: Number, default: null, min: 1 },
            startedAt: { type: Date, default: null }, // entered by the user
            heldAt: { type: Date, default: null }, // set while the step is on hold
            completedAt: { type: Date, default: null }, // set when the step is ticked
            overdueNotifiedAt: { type: Date, default: null }, // the one overdue push for this step was sent
          },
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
    lastModifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }, // team tasks: who changed it last
    lastModifiedAt: { type: Date, default: null },
    createdVia: { type: String, enum: ["manual", "ai"], default: "manual" },
  },
  { timestamps: true, toJSON: jsonOptions }
);

taskSchema.index({ user: 1, status: 1, dueAt: 1 });
taskSchema.index({ team: 1, dueAt: 1 });
taskSchema.index({ user: 1, company: 1 });
taskSchema.index({ seriesId: 1, dueAt: 1 });
taskSchema.index({ user: 1, completedAt: 1 }); // Phase 8 stats

export default mongoose.model("Task", taskSchema);
