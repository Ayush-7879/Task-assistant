import mongoose from "mongoose";
import { jsonOptions } from "./toJSON.js";

// A file on a team task, a help request or a resource. The bytes are kept in the database (the hosting disk is wiped on every deploy),
// so files are small. "data" is left out of normal queries and only read when a file is downloaded.
const attachmentSchema = new mongoose.Schema(
  {
    team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true },
    task: { type: mongoose.Schema.Types.ObjectId, ref: "Task", default: null },
    support: { type: mongoose.Schema.Types.ObjectId, ref: "Support", default: null },
    resource: { type: mongoose.Schema.Types.ObjectId, ref: "Resource", default: null },
    message: { type: mongoose.Schema.Types.ObjectId, ref: "TeamMessage", default: null },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    mime: { type: String, required: true, maxlength: 100 },
    size: { type: Number, required: true },
    data: { type: Buffer, required: true, select: false },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false }, toJSON: jsonOptions }
);

attachmentSchema.index({ task: 1, createdAt: 1 });
attachmentSchema.index({ support: 1, createdAt: 1 });
attachmentSchema.index({ resource: 1, createdAt: 1 });
attachmentSchema.index({ message: 1, createdAt: 1 });

export default mongoose.model("Attachment", attachmentSchema);
