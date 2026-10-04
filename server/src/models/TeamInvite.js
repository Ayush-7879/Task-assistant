import mongoose from "mongoose";
import { jsonOptions } from "./toJSON.js";

// A request to join a team. The person is only added to the team after they approve it.
const teamInviteSchema = new mongoose.Schema(
  {
    team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }, // the person invited
    invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    status: { type: String, enum: ["pending", "accepted", "rejected"], default: "pending" },
    respondedAt: { type: Date, default: null },
  },
  { timestamps: true, toJSON: jsonOptions }
);

teamInviteSchema.index({ user: 1, status: 1, createdAt: -1 });
teamInviteSchema.index({ team: 1, status: 1 });

export default mongoose.model("TeamInvite", teamInviteSchema);
