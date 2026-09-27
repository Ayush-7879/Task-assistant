import { Router } from "express";
import { asyncHandler as h } from "../middleware/asyncHandler.js";
import { requireAuth } from "../middleware/auth.js";
import { history, clearHistory } from "../controllers/chatController.js";

// Saved chat history. Kept apart from /api/ai so that reading it never uses up the hourly AI limit.
const router = Router();
router.use(requireAuth);

router.get("/history", h(history));
router.delete("/history", h(clearHistory));

export default router;
