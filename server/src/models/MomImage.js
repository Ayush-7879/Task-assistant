import mongoose from "mongoose";
import { jsonOptions } from "./toJSON.js";

// A photo on a MoM (whiteboard, notebook page, slide). Bytes live in the database; "data" is read only when the picture is shown.
const momImageSchema = new mongoose.Schema(
  {
    mom: { type: mongoose.Schema.Types.ObjectId, ref: "Mom", required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    caption: { type: String, default: "", trim: true, maxlength: 200 },
    mime: { type: String, required: true, maxlength: 60 },
    size: { type: Number, required: true },
    data: { type: Buffer, required: true, select: false },
  },
  { timestamps: { createdAt: true, updatedAt: false }, toJSON: jsonOptions }
);

momImageSchema.index({ mom: 1, createdAt: 1 });

export default mongoose.model("MomImage", momImageSchema);
