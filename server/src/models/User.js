import mongoose from "mongoose";
import { jsonOptions } from "./toJSON.js";

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    // Short readable ID such as "USR-8K3F2Q", used to add people to a team. Set once, never changed.
    profileId: { type: String, unique: true, sparse: true, immutable: true, uppercase: true, trim: true },
    timezone: { type: String, default: "Asia/Kolkata" },
    address: { type: String, default: null, maxlength: 250, trim: true },
    pincode: { type: String, default: null, match: /^\d{6}$/ }, // Indian PIN code
    avatar: { type: String, default: null, maxlength: 100000 }, // small square picture, as a data URL
  },
  { timestamps: true, toJSON: jsonOptions }
);

export default mongoose.model("User", userSchema);
