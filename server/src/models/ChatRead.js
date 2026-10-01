import mongoose from "mongoose";

// When a person last read a channel. Messages after that, written by others, are their unread count.
const chatReadSchema = new mongoose.Schema(
  {
    team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    channel: { type: String, required: true },
    readAt: { type: Date, default: Date.now },
  },
  { versionKey: false }
);

chatReadSchema.index({ team: 1, user: 1, channel: 1 }, { unique: true });

export default mongoose.model("ChatRead", chatReadSchema);
