// One-time migration: gives every existing user a Profile ID. Safe to run again (it skips users who have one).
//   npm run db:migrate-profile-ids
import "dotenv/config";
import mongoose, { connectDB } from "./connect.js";
import User from "../models/User.js";
import { generateUniqueProfileId } from "../utils/profileId.js";

await connectDB();

const users = await User.find({ $or: [{ profileId: null }, { profileId: { $exists: false } }] }).select("_id email");
let done = 0;
for (const u of users) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const profileId = await generateUniqueProfileId(User);
      const res = await User.updateOne({ _id: u._id, profileId: null }, { $set: { profileId } }, { overwriteImmutable: true });
      if (res.modifiedCount) done += 1;
      break;
    } catch (err) {
      if (err.code !== 11000) throw err; // the same ID was taken a moment ago: try another
    }
  }
}

// Make sure the unique index is in place, even if the server has not created it yet.
await User.createIndexes();

const left = await User.countDocuments({ $or: [{ profileId: null }, { profileId: { $exists: false } }] });
console.log(`Profile IDs given to ${done} of ${users.length} users. Users still without one: ${left}.`);
await mongoose.disconnect();
