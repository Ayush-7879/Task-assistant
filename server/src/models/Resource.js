import mongoose from "mongoose";
import { jsonOptions } from "./toJSON.js";

export const RESOURCE_KINDS = ["link", "document", "note", "tutorial", "file", "solution"];

// Something useful the team keeps in one place: a link, a note, a tutorial, a solution, files (Attachment.resource).
const resourceSchema = new mongoose.Schema(
  {
    team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    kind: { type: String, enum: RESOURCE_KINDS, default: "link" },
    url: { type: String, default: null, trim: true, maxlength: 500 }, // http or https only
    description: { type: String, default: null, trim: true, maxlength: 500 },
    body: { type: String, default: null, trim: true, maxlength: 4000 }, // the text of a note or a solution
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true, toJSON: jsonOptions }
);

resourceSchema.index({ team: 1, createdAt: -1 });

export default mongoose.model("Resource", resourceSchema);
