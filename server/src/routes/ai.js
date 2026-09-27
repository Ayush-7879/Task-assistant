import { Router } from "express";
import rateLimit from "express-rate-limit";
import { asyncHandler as h } from "../middleware/asyncHandler.js";
import { requireAuth } from "../middleware/auth.js";
import { AiError } from "../services/aiService.js";
import { parseTask, breakdown, prioritize, summary, chat, plan } from "../controllers/aiController.js";

const router = Router();
router.use(requireAuth);

// Protect your OpenAI bill: 40 AI calls per hour per user.
router.use(
  rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 40,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => req.user.id,
    validate: { keyGeneratorIpFallback: false },
    message: { error: { code: "TOO_MANY_REQUESTS", message: "AI limit reached for this hour. Try again later." } },
  })
);

router.post("/parse-task", h(parseTask));
router.post("/breakdown/:id", h(breakdown));
router.post("/prioritize", h(prioritize));
router.get("/summary", h(summary));
router.post("/chat", h(chat));
router.post("/plan", h(plan));

// Turn AI failures into clean JSON errors.
// eslint-disable-next-line no-unused-vars
router.use((err, req, res, next) => {
  if (err instanceof AiError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message } });
  }
  next(err);
});

export default router;
