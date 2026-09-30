import { Router } from "express";
import { asyncHandler as h } from "../middleware/asyncHandler.js";
import { requireAuth } from "../middleware/auth.js";
import { listAttendance, setAttendance, clearAttendance } from "../controllers/attendanceController.js";

const router = Router();
router.use(requireAuth);

router.get("/", h(listAttendance));
router.put("/:date", h(setAttendance));
router.delete("/:date", h(clearAttendance));

export default router;
