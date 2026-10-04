import { Router } from "express";
import rateLimit from "express-rate-limit";
import { asyncHandler as h } from "../middleware/asyncHandler.js";
import { requireAuth } from "../middleware/auth.js";
import { register, login, me, updateProfile, changePassword, removeAccount, myDataCounts, clearData } from "../controllers/authController.js";

const router = Router();

// Slow down password guessing: 20 attempts per 15 minutes per IP.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  skip: () => process.env.DISABLE_RATE_LIMIT === "1", // only ever set by the automated tests
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: "TOO_MANY_REQUESTS", message: "Too many attempts, try again later" } },
});

router.post("/register", authLimiter, h(register));
router.post("/login", authLimiter, h(login));
router.get("/me", requireAuth, h(me));
router.put("/profile", requireAuth, h(updateProfile));
router.post("/delete-account", requireAuth, authLimiter, h(removeAccount));
router.get("/my-data", requireAuth, h(myDataCounts));
router.post("/clear-data", requireAuth, authLimiter, h(clearData));
router.put("/password", requireAuth, authLimiter, h(changePassword));

export default router;
