import { Router } from "express";
import { asyncHandler as h } from "../middleware/asyncHandler.js";
import { requireAuth } from "../middleware/auth.js";
import { recommendations } from "../controllers/recommendationController.js";

const router = Router();
router.use(requireAuth);

router.get("/", h(recommendations));

export default router;
