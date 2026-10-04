import { Router } from "express";
import { asyncHandler as h } from "../middleware/asyncHandler.js";
import { requireAuth } from "../middleware/auth.js";
import { listMyInvites, acceptInvite, rejectInvite } from "../controllers/teamController.js";

const router = Router();
router.use(requireAuth);

router.get("/", h(listMyInvites));
router.post("/:inviteId/accept", h(acceptInvite));
router.post("/:inviteId/reject", h(rejectInvite));

export default router;
