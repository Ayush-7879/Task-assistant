import mongoose from "mongoose";
import { jsonOptions } from "./toJSON.js";

// Minutes of a meeting (MoM). Images are kept apart (MomImage) so that lists stay light.
const actionItemSchema = new mongoose.Schema(
  {
    text: { type: String, required: true, trim: true, maxlength: 200 },
    owner: { type: String, default: "", trim: true, maxlength: 80 },
    dueDate: { type: String, default: "", maxlength: 10 }, // "YYYY-MM-DD" or ""
    done: { type: Boolean, default: false },
    task: { type: mongoose.Schema.Types.ObjectId, ref: "Task", default: null }, // set when turned into a task
  },
  { _id: true }
);

const momSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", default: null }, // null = Main profile
    title: { type: String, required: true, trim: true, maxlength: 160 },
    meetingAt: { type: Date, default: Date.now },
    location: { type: String, default: "", trim: true, maxlength: 120 },
    attendees: { type: [String], default: [] },
    agenda: { type: String, default: "", maxlength: 3000 },
    notes: { type: String, default: "", maxlength: 20000 },
    summary: { type: String, default: "", maxlength: 2500 },
    keyPoints: { type: [String], default: [] },
    decisions: { type: [String], default: [] },
    actionItems: { type: [actionItemSchema], default: [] },
    pinned: { type: Boolean, default: false },
    aiAt: { type: Date, default: null },
  },
  { timestamps: true, toJSON: jsonOptions }
);

momSchema.index({ user: 1, company: 1, meetingAt: -1 });

export default mongoose.model("Mom", momSchema);
