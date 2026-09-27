// Run once with: npm run db:setup
// Creates the collections and indexes. Users now register through the app (Phase 3).
import { connectDB } from "./connect.js";
import mongoose from "mongoose";
import User from "../models/User.js";
import Category from "../models/Category.js";
import Task from "../models/Task.js";
import Reminder from "../models/Reminder.js";

try {
  await connectDB();
  await Promise.all([User.init(), Category.init(), Task.init(), Reminder.init()]);
  console.log("Database is ready.");
} catch (err) {
  console.error("Setup failed:", err.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
