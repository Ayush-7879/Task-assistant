import { Router } from "express";
import { asyncHandler as h } from "../middleware/asyncHandler.js";
import { requireAuth } from "../middleware/auth.js";
import { listCategories, createCategory, deleteCategory } from "../controllers/categoryController.js";

const router = Router();
router.use(requireAuth);

router.get("/", h(listCategories));
router.post("/", h(createCategory));
router.delete("/:id", h(deleteCategory));

export default router;
