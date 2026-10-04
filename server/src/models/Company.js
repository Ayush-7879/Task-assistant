import mongoose from "mongoose";
import { jsonOptions } from "./toJSON.js";

// A company (workspace) the user works for. The "Main profile" is not stored: it is the view with no company
// chosen, which shows everything, while a company shows only its own tasks, categories, projects and so on.
const companySchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    // Details the person fills in on the Profile page while this company is open. All optional.
    address: { type: String, default: null, trim: true, maxlength: 250 },
    pincode: { type: String, default: null, match: /^\d{6}$/ }, // Indian PIN code
    phone: { type: String, default: null, trim: true, maxlength: 20 },
    email: { type: String, default: null, trim: true, lowercase: true, maxlength: 120 },
    website: { type: String, default: null, trim: true, maxlength: 200 },
    gstin: { type: String, default: null, trim: true, uppercase: true, maxlength: 15 }, // GST number
    about: { type: String, default: null, trim: true, maxlength: 500 },
  },
  { timestamps: true, toJSON: jsonOptions }
);

// One name per user, ignoring upper and lower case.
companySchema.index({ user: 1, name: 1 }, { unique: true, collation: { locale: "en", strength: 2 } });

export default mongoose.model("Company", companySchema);
