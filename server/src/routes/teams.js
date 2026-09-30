import { Router } from "express";
import { asyncHandler as h } from "../middleware/asyncHandler.js";
import { requireAuth } from "../middleware/auth.js";
import {
  listTeams,
  createTeam,
  getTeam,
  renameTeam,
  deleteTeam,
  addMembers,
  changeRole,
  removeMember,
  teamTasks,
} from "../controllers/teamController.js";

const router = Router();
router.use(requireAuth);

router.get("/", h(listTeams));
router.post("/", h(createTeam));
router.get("/:id", h(getTeam));
router.put("/:id", h(renameTeam));
router.delete("/:id", h(deleteTeam));
router.post("/:id/members", h(addMembers));
router.put("/:id/members/:userId", h(changeRole));
router.delete("/:id/members/:userId", h(removeMember));
router.get("/:id/tasks", h(teamTasks));

export default router;
