import mongoose from "mongoose";
import { jsonOptions } from "./toJSON.js";

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    timezone: { type: String, default: "Asia/Kolkata" },
  },
  { timestamps: true, toJSON: jsonOptions }
);

export default mongoose.model("User", userSchema);
