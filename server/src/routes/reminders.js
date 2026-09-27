import { Router } from "express";
import { asyncHandler as h } from "../middleware/asyncHandler.js";
import { requireAuth } from "../middleware/auth.js";
import { upcoming, snooze } from "../controllers/reminderController.js";

const router = Router();
router.use(requireAuth);

router.get("/upcoming", h(upcoming));
router.post("/:id/snooze", h(snooze));

export default router;
