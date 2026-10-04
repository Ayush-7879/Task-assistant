import { Router } from "express";
import { asyncHandler as h } from "../middleware/asyncHandler.js";
import { requireAuth } from "../middleware/auth.js";
import { listCompanies, createCompany, updateCompany, deleteCompany } from "../controllers/companyController.js";

const router = Router();
router.use(requireAuth);

router.get("/", h(listCompanies));
router.post("/", h(createCompany));
router.put("/:id", h(updateCompany));
router.delete("/:id", h(deleteCompany));

export default router;
