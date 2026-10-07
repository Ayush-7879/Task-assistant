import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import mongoose from "mongoose";
import Task from "./models/Task.js";
import authRoutes from "./routes/auth.js";
import taskRoutes from "./routes/tasks.js";
import categoryRoutes from "./routes/categories.js";
import aiRoutes from "./routes/ai.js";
import reminderRoutes from "./routes/reminders.js";
import statsRoutes from "./routes/stats.js";
import recommendationRoutes from "./routes/recommendations.js";
import chatRoutes from "./routes/chat.js";
import pushRoutes from "./routes/push.js";
import attendanceRoutes from "./routes/attendance.js";
import teamRoutes from "./routes/teams.js";
import inviteRoutes from "./routes/invites.js";
import notificationRoutes from "./routes/notifications.js";
import companyRoutes from "./routes/companies.js";
import momRoutes from "./routes/moms.js";

const app = express();
// Comma-separated list, e.g. "http://localhost:5173,http://localhost:4173"
// (5173 = vite dev, 4173 = vite preview).
const CLIENT_URLS = (process.env.CLIENT_URL || "http://localhost:5173,http://localhost:4173")
  .split(",")
  .map((url) => url.trim())
  .filter(Boolean)
  // The list may hold full addresses with a folder (https://intechgenius.in/tools/tasktracker). The browser's Origin has no folder.
  .map((url) => {
    try {
      return new URL(url).origin;
    } catch {
      return url;
    }
  });

// Behind Render's (or any host's) proxy, so the login rate limit sees each
// user's real IP instead of treating everyone as the proxy.
if (process.env.TRUST_PROXY) app.set("trust proxy", Number(process.env.TRUST_PROXY) || 1);

app.use(helmet());
// Any localhost port is fine too: vite moves to 5174, 5175... when 5173 is busy. Login uses a bearer token, not cookies.
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\]):\d+$/;
app.use(cors({ origin: (origin, cb) => cb(null, !origin || CLIENT_URLS.includes(origin) || LOCAL_ORIGIN.test(origin)), exposedHeaders: ["Content-Disposition", "X-Export-Count"] }));
// Files are sent as base64 text, so that one route accepts a bigger body. It comes first; everything else keeps the default limit.
app.use(
  ["/api/teams/:id/tasks/:taskId/attachments", "/api/teams/:id/support/:sid/attachments", "/api/teams/:id/resources/:rid/attachments", "/api/teams/:id/chat/:channel/messages", "/api/moms/:id/images"],
  express.json({ limit: "3.5mb" })
);
// Speaker recordings arrive as the raw audio file (up to 25 MB), so that route reads the body as bytes.
app.post("/api/moms/:id/recordings", express.raw({ type: () => true, limit: "26mb" }));
app.use(express.json());

// Phase 1 connection test. The React app calls this on load.
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", service: "task-assistant-api", time: new Date().toISOString() });
});

// Phase 2 database connection test
app.get("/api/health/db", async (req, res, next) => {
  try {
    const tasks = await Task.countDocuments();
    res.json({ status: "ok", database: mongoose.connection.name, tasks });
  } catch (err) {
    next(err);
  }
});

app.use("/api/auth", authRoutes);
app.use("/api/companies", companyRoutes);
app.use("/api/tasks", taskRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/reminders", reminderRoutes);
app.use("/api/stats", statsRoutes);
app.use("/api/recommendations", recommendationRoutes);
app.use("/api/chat", chatRoutes);
app.use("/api/push", pushRoutes);
app.use("/api/attendance", attendanceRoutes);
app.use("/api/teams", teamRoutes);
app.use("/api/invites", inviteRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/moms", momRoutes);

// Unknown routes
app.use((req, res) => {
  res.status(404).json({ error: { code: "NOT_FOUND", message: "Route not found" } });
});

// Central error handler
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  // Bad requests get a clear 4xx instead of a generic 500.
  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({ error: { code: "INVALID_JSON", message: "Request body is not valid JSON" } });
  }
  if (err?.type === "entity.too.large") {
    return res.status(413).json({ error: { code: "PAYLOAD_TOO_LARGE", message: "Request body is too large" } });
  }
  // Anything else is logged here but never sent to the client.
  console.error(err);
  res.status(500).json({ error: { code: "SERVER_ERROR", message: "Something went wrong" } });
});

export default app;
