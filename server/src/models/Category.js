import mongoose from "mongoose";
import { jsonOptions } from "./toJSON.js";

const categorySchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", default: null }, // null = Main profile
    name: { type: String, required: true, trim: true, maxlength: 50 },
    color: { type: String, default: "#64748b" },
  },
  { toJSON: jsonOptions }
);

// The same name may exist in two companies, but only once inside one company.
categorySchema.index({ user: 1, company: 1, name: 1 }, { unique: true });

export default mongoose.model("Category", categorySchema);
