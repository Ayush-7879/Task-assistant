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
}

export default mongoose;
