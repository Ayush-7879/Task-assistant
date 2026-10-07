import { Router } from "express";
import { asyncHandler as h } from "../middleware/asyncHandler.js";
import { requireAuth } from "../middleware/auth.js";
import {
  listTasks,
  exportTasks,
  exportTable,
  bulkTasks,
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
router.post("/export-table", h(exportTable));
router.post("/bulk", h(bulkTasks));
router.get("/export", h(exportTasks)); // before "/:id", which would take "export" as an id
router.get("/:id", h(getTask));
router.put("/:id", h(updateTask));
router.patch("/:id/complete", h(completeTask));
router.delete("/:id", h(deleteTask));

export default router;
