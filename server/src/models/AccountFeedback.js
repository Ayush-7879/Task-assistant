import mongoose from "mongoose";

export const LEAVE_REASONS = ["not_useful", "too_complicated", "found_other", "privacy", "too_many_notifications", "temporary", "other"];

// Why someone deleted their account. Kept after the account is gone, so it holds no name, email or ID.
const accountFeedbackSchema = new mongoose.Schema(
  {
    reason: { type: String, enum: LEAVE_REASONS, required: true },
    comment: { type: String, default: "", maxlength: 1000, trim: true },
    daysUsed: { type: Number, default: 0 },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export default mongoose.model("AccountFeedback", accountFeedbackSchema);
