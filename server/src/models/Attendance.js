import mongoose from "mongoose";
import { jsonOptions } from "./toJSON.js";

// One row per user per day: where were they: home, office, school, lunch, or anything they name.
const attendanceSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", default: null }, // null = Main profile
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ }, // "YYYY-MM-DD" in the user's own calendar
    mode: { type: String, required: true, trim: true, maxlength: 24 }, // "wfh" (home), "office", a preset such as "school", or any short label
  },
  { timestamps: true, toJSON: jsonOptions }
);

attendanceSchema.index({ user: 1, company: 1, date: 1 }, { unique: true });

export default mongoose.model("Attendance", attendanceSchema);
