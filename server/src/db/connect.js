import "dotenv/config";
import dns from "node:dns";
import mongoose from "mongoose";

const uri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/task_assistant";

export async function connectDB() {
  // On some Windows setups Node picks up 127.0.0.1 as its DNS server, which refuses
  // the SRV lookup that mongodb+srv:// Atlas URIs need (querySrv ECONNREFUSED).
  // Use public DNS resolvers instead.
  if (uri.startsWith("mongodb+srv://")) {
    dns.setServers(["8.8.8.8", "1.1.1.1"]);
  }

  mongoose.set("strictQuery", true);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  console.log(`MongoDB connected: ${mongoose.connection.name}`);
  await ensureCompanyIndexes();
}

// Companies need two older unique indexes to include the company (the same category name or the same
// attendance day may now exist once per company). Drop the old ones, then build the new ones.
async function ensureCompanyIndexes() {
  try {
    const [{ default: Category }, { default: Attendance }, { default: ChatMessage }, { default: Task }, { default: Company }] = await Promise.all([
      import("../models/Category.js"),
      import("../models/Attendance.js"),
      import("../models/ChatMessage.js"),
      import("../models/Task.js"),
      import("../models/Company.js"),
    ]);
    for (const [model, name] of [[Category, "user_1_name_1"], [Attendance, "user_1_date_1"]]) {
      try {
        await model.collection.dropIndex(name);
      } catch {
        /* already gone, or the collection does not exist yet */
      }
    }
    await Promise.all([Category, Attendance, ChatMessage, Task, Company].map((m) => m.createIndexes()));
  } catch (err) {
    console.error("Could not update the company indexes:", err.message);
  }
}

export default mongoose;
