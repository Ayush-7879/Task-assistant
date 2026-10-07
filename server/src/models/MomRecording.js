import mongoose from "mongoose";
import { jsonOptions } from "./toJSON.js";

// One speaker's audio on a MoM. The recording is made in the browser from the moment the user presses Start
// until the user presses Stop (silence never ends it). The bytes live in the database; "data" is read only when played.
const momRecordingSchema = new mongoose.Schema(
  {
    mom: { type: mongoose.Schema.Types.ObjectId, ref: "Mom", required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }, // who made the recording
    speaker: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }, // the speaker, when a project member
    speakerName: { type: String, required: true, trim: true, maxlength: 80 },
    startedAt: { type: Date, required: true },
    endedAt: { type: Date, required: true },
    durationMs: { type: Number, required: true, min: 0 },
    mime: { type: String, required: true, maxlength: 40 },
    size: { type: Number, required: true },
    endReason: { type: String, enum: ["stopped", "mic-lost", "limit", "page-closed"], default: "stopped" },
    data: { type: Buffer, required: true, select: false },
  },
  { timestamps: { createdAt: true, updatedAt: false }, toJSON: jsonOptions }
);

momRecordingSchema.index({ mom: 1, startedAt: 1 });

export default mongoose.model("MomRecording", momRecordingSchema);
