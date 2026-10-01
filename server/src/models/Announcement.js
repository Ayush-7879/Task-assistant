import mongoose from "mongoose";
import { jsonOptions } from "./toJSON.js";

// A message from the Leader to the whole team.
const announcementSchema = new mongoose.Schema(
  {
    team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true },
    author: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    body: { type: String, default: null, trim: true, maxlength: 2000 },
  },
  { timestamps: { createdAt: true, updatedAt: false }, toJSON: jsonOptions }
);

announcementSchema.index({ team: 1, createdAt: -1 });

export default mongoose.model("Announcement", announcementSchema);
