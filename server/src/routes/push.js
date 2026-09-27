import { Router } from "express";
import { asyncHandler as h } from "../middleware/asyncHandler.js";
import { requireAuth } from "../middleware/auth.js";
import { publicKey, subscribe, unsubscribe } from "../controllers/pushController.js";

const router = Router();
router.use(requireAuth);

router.get("/public-key", h(publicKey));
router.post("/subscribe", h(subscribe));
router.post("/unsubscribe", h(unsubscribe));

export default router;
