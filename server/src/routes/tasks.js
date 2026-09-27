import { Router } from "express";
import { asyncHandler as h } from "../middleware/asyncHandler.js";
import { requireAuth } from "../middleware/auth.js";
import {
  listTasks,
  getTask,
  createTask,
  updateTask,
  completeTask,
  deleteTask,
} from "../controllers/taskController.js";

const router = Router();

// Every task route needs a logged-in user.
router.use(requireAuth);

router.get("/", h(listTasks));
router.post("/", h(createTask));
router.get("/:id", h(getTask));
router.put("/:id", h(updateTask));
router.patch("/:id/complete", h(completeTask));
router.delete("/:id", h(deleteTask));

export default router;
