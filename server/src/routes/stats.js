import { Router } from "express";
import { asyncHandler as h } from "../middleware/asyncHandler.js";
import { requireAuth } from "../middleware/auth.js";
import { overview, trend, byCategory } from "../controllers/statsController.js";

const router = Router();
router.use(requireAuth);

router.get("/overview", h(overview));
router.get("/trend", h(trend));
router.get("/by-category", h(byCategory));

export default router;
