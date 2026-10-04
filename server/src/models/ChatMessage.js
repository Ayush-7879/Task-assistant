import mongoose from "mongoose";
import { jsonOptions } from "./toJSON.js";

// One line of the chat with the assistant (Step 4 of the plan: ChatHistory).
// `actions` records what the assistant did for this message, so the chat looks the same after a reload.
const actionSchema = new mongoose.Schema(
  {
    kind: {
      type: String,
      enum: ["created", "completed", "reminder", "delete_request", "deleted", "delete_skipped"],
      required: true,
    },
    taskId: { type: mongoose.Schema.Types.ObjectId, default: null },
    title: { type: String, default: "", maxlength: 255 },
    dueAt: { type: Date, default: null },
    remindAt: { type: Date, default: null },
  },
  { _id: false }
);

const chatMessageSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", default: null }, // null = Main profile
    role: { type: String, enum: ["user", "assistant"], required: true },
    content: { type: String, required: true, maxlength: 2000 },
    actions: { type: [actionSchema], default: [] },
  },
  { timestamps: true, toJSON: jsonOptions }
);

chatMessageSchema.index({ user: 1, company: 1, createdAt: -1 });

export default mongoose.model("ChatMessage", chatMessageSchema);
