import mongoose from "mongoose";
import { jsonOptions } from "./toJSON.js";

// The planner's plan for one day, saved so it is still there after a reload. Plans of days that have passed are
// deleted automatically (see cleanOldPlans in aiController.js), so only today and later days are kept.
const dayPlanSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", default: null }, // null = Main profile
    date: { type: String, required: true }, // "YYYY-MM-DD" in the user's time zone
    startHour: { type: Number, default: 9 },
    endHour: { type: Number, default: 18 },
    plan: { type: mongoose.Schema.Types.Mixed, required: true },
  },
  { timestamps: true, toJSON: jsonOptions }
);

dayPlanSchema.index({ user: 1, company: 1, date: 1 }, { unique: true });

export default mongoose.model("DayPlan", dayPlanSchema);
