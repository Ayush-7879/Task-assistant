import mongoose from "mongoose";
import { jsonOptions } from "./toJSON.js";

// A comment on a team task, or a reply in a discussion. "mentions" are the team members named with @ in the text.
const commentSchema = new mongoose.Schema(
  {
    team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true },
    task: { type: mongoose.Schema.Types.ObjectId, ref: "Task", default: null },
    discussion: { type: mongoose.Schema.Types.ObjectId, ref: "Discussion", default: null },
    author: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    text: { type: String, required: true, trim: true, maxlength: 1000 },
    mentions: { type: [mongoose.Schema.Types.ObjectId], default: [] },
  },
  { timestamps: { createdAt: true, updatedAt: false }, toJSON: jsonOptions }
);

commentSchema.index({ task: 1, createdAt: 1 });
commentSchema.index({ discussion: 1, createdAt: 1 });

export default mongoose.model("Comment", commentSchema);
