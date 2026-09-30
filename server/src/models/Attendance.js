import mongoose from "mongoose";
import { jsonOptions } from "./toJSON.js";

// One row per user per day: did they work from the office or from home.
const attendanceSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ }, // "YYYY-MM-DD" in the user's own calendar
    mode: { type: String, enum: ["office", "wfh"], required: true },
  },
  { timestamps: true, toJSON: jsonOptions }
);

attendanceSchema.index({ user: 1, date: 1 }, { unique: true });

export default mongoose.model("Attendance", attendanceSchema);
