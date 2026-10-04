import { z } from "zod";
import mongoose from "mongoose";
import Category from "../models/Category.js";
import Task from "../models/Task.js";

const DEFAULTS = [
  { name: "Study", color: "#0E7C6B" },
  { name: "Work", color: "#2F4B7C" },
  { name: "Personal", color: "#8A5A83" },
];

const createSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(50),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "Color must look like #0E7C6B")
    .optional(),
});

export async function listCategories(req, res) {
  const user = req.user.id;
  const company = req.company; // null = Main profile
  // Each place (the Main profile, or a company) gets a starter set the first time it loads categories.
  if ((await Category.countDocuments({ user, company })) === 0) {
    await Category.insertMany(DEFAULTS.map((c) => ({ ...c, user, company })));
  }
  res.json(await Category.find({ user, company }).sort({ name: 1 }));
}

export async function createCategory(req, res) {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: { code: "VALIDATION_ERROR", message: parsed.error.issues.map((i) => i.message).join("; ") },
    });
  }
  try {
    const category = await Category.create({ ...parsed.data, user: req.user.id, company: req.company });
    res.status(201).json(category);
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: { code: "DUPLICATE", message: "Category already exists" } });
    }
    throw err;
  }
}

export async function deleteCategory(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    return res.status(404).json({ error: { code: "NOT_FOUND", message: "Category not found" } });
  }
  const result = await Category.deleteOne({ _id: id, user: req.user.id });
  if (result.deletedCount === 0) {
    return res.status(404).json({ error: { code: "NOT_FOUND", message: "Category not found" } });
  }
  // Tasks keep existing, just without a category.
  await Task.updateMany({ user: req.user.id, category: id }, { $set: { category: null } });
  res.status(204).end();
}
