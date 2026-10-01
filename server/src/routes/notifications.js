import { Router } from "express";
import { asyncHandler as h } from "../middleware/asyncHandler.js";
import { requireAuth } from "../middleware/auth.js";
import { listNotifications, markRead, markAllRead } from "../controllers/notificationController.js";

const router = Router();
router.use(requireAuth);

router.get("/", h(listNotifications));
router.post("/read-all", h(markAllRead));
router.patch("/:id/read", h(markRead));

export default router;
