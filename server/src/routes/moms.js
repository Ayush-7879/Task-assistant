import { Router } from "express";
import rateLimit from "express-rate-limit";
import { asyncHandler as h } from "../middleware/asyncHandler.js";
import { requireAuth } from "../middleware/auth.js";
import * as c from "../controllers/momController.js";

// Minutes of Meeting. Pictures are sent as base64 text, so their route (see app.js) accepts a bigger body.
const router = Router();
router.use(requireAuth);

// Kept apart from /api/ai so that writing minutes never uses up the chat limit.
const aiLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user.id,
  message: { error: { code: "TOO_MANY_REQUESTS", message: "AI limit reached for this hour. Try again later." } },
});

router.get("/", h(c.list));
router.post("/", h(c.create));
router.get("/:id", h(c.get));
router.put("/:id", h(c.update));
router.delete("/:id", h(c.remove));
router.post("/:id/ai", aiLimit, h(c.assist));
router.post("/:id/actions/:aid/task", h(c.actionToTask));
router.post("/:id/images", h(c.addImage));
router.get("/:id/images/:imageId", h(c.getImage));
router.patch("/:id/images/:imageId", h(c.captionImage));
router.delete("/:id/images/:imageId", h(c.removeImage));

export default router;
