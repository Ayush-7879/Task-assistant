import "dotenv/config";
import app from "./app.js";
import { connectDB } from "./db/connect.js";
import { startReminderJob } from "./services/reminderJob.js";

const PORT = process.env.PORT || 5000;

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 16) {
  console.error("JWT_SECRET is missing or too short. Set a long random value in server/.env");
  process.exit(1);
}

try {
  await connectDB();
} catch (err) {
  console.error("Could not connect to MongoDB:", err.message);
  console.error("Is MongoDB running? Check MONGODB_URI in server/.env");
  process.exit(1);
}

app.listen(PORT, () => {
  console.log(`API running on http://localhost:${PORT}`);
  startReminderJob();
});
