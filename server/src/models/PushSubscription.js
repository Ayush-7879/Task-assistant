import mongoose from "mongoose";
import { jsonOptions } from "./toJSON.js";

// One row per browser/device the user has enabled notifications on.
// "endpoint" is unique per browser install, so subscribing again from the
// same browser just replaces the old row instead of creating a duplicate.
const pushSubscriptionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    endpoint: { type: String, required: true, unique: true },
    keys: {
      p256dh: { type: String, required: true },
      auth: { type: String, required: true },
    },
    userAgent: { type: String, default: null, maxlength: 300 },
  },
  { timestamps: true, toJSON: jsonOptions }
);

pushSubscriptionSchema.index({ user: 1 });

export default mongoose.model("PushSubscription", pushSubscriptionSchema);
