import { z } from "zod";
import mongoose from "mongoose";
import Company from "../models/Company.js";
import Task from "../models/Task.js";
import Category from "../models/Category.js";
import Attendance from "../models/Attendance.js";
import ChatMessage from "../models/ChatMessage.js";
import Team from "../models/Team.js";

const nameSchema = z.object({ name: z.string().trim().min(1, "Give the company a name").max(60, "Use up to 60 characters") });

const badRequest = (res, error) => res.status(400).json({ error: { code: "VALIDATION_ERROR", message: error.issues[0].message } });
const notFound = (res) => res.status(404).json({ error: { code: "NOT_FOUND", message: "Company not found" } });
const duplicate = (res) => res.status(409).json({ error: { code: "DUPLICATE", message: "You already have a company with this name" } });

// GET /api/companies  ->  the user's companies (the Main profile is implied and is not listed)
export async function listCompanies(req, res) {
  res.json(await Company.find({ user: req.user.id }).sort({ createdAt: 1 }));
}

export async function createCompany(req, res) {
  const parsed = nameSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed.error);
  if ((await Company.countDocuments({ user: req.user.id })) >= 20) {
    return res.status(400).json({ error: { code: "LIMIT", message: "You can have up to 20 companies" } });
  }
  try {
    res.status(201).json(await Company.create({ user: req.user.id, name: parsed.data.name }));
  } catch (err) {
    if (err.code === 11000) return duplicate(res);
    throw err;
  }
}

// Empty text means "not filled in": it is stored as null so the field can be cleared again.
const optionalText = (max, rule) =>
  z
    .string()
    .trim()
    .max(max, `Use up to ${max} characters`)
    .nullable()
    .optional()
    .transform((v) => (v === undefined ? undefined : v === "" || v === null ? null : v)) // a field that was not sent stays as it is
    .refine((v) => v === null || v === undefined || !rule || rule.test(v), { message: "Invalid value" });

const detailsSchema = z.object({
  name: z.string().trim().min(1, "Give the company a name").max(60, "Use up to 60 characters").optional(),
  address: optionalText(250),
  pincode: optionalText(6, /^\d{6}$/),
  phone: optionalText(20, /^[+\d][\d\s()-]{5,19}$/),
  email: optionalText(120, /^[^\s@]+@[^\s@]+\.[^\s@]+$/),
  website: optionalText(200, /^(https?:\/\/)?[^\s/$.?#][^\s]*\.[^\s]{2,}$/i),
  gstin: optionalText(15, /^[0-9A-Za-z]{15}$/),
  about: optionalText(500),
});

// Each field says what is wrong with it in plain words.
const FIELD_MESSAGES = {
  pincode: "The PIN code must be 6 digits",
  phone: "Enter a valid phone number, for example +91 98765 43210",
  email: "Enter a valid email address",
  website: "Enter a valid website, for example www.example.com",
  gstin: "A GST number has 15 letters and digits",
};

// PUT /api/companies/:id  { name?, address?, pincode?, phone?, email?, website?, gstin?, about? }
// Only the fields that are sent are changed; an empty text clears that field.
export async function updateCompany(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return notFound(res);
  const parsed = detailsSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = issue.path[0];
    return res.status(400).json({ error: { code: "VALIDATION_ERROR", message: FIELD_MESSAGES[field] || issue.message } });
  }
  const changes = Object.fromEntries(Object.entries(parsed.data).filter(([, v]) => v !== undefined));
  if (Object.keys(changes).length === 0) {
    return res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Nothing to update" } });
  }
  try {
    const c = await Company.findOneAndUpdate({ _id: req.params.id, user: req.user.id }, { $set: changes }, { new: true });
    if (!c) return notFound(res);
    res.json(c);
  } catch (err) {
    if (err.code === 11000) return duplicate(res);
    throw err;
  }
}

// A company can be deleted only when it has no tasks and no projects, so nothing is ever lost by accident.
// Its empty categories, attendance days and chat are removed with it.
export async function deleteCompany(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) return notFound(res);
  const company = await Company.findOne({ _id: id, user: req.user.id });
  if (!company) return notFound(res);

  const [tasks, teams] = await Promise.all([
    Task.countDocuments({ user: req.user.id, company: company._id }),
    Team.countDocuments({ members: { $elemMatch: { user: req.user.id, company: company._id } } }),
  ]);
  if (tasks || teams) {
    return res.status(409).json({
      error: { code: "NOT_EMPTY", message: `${company.name} still has ${tasks} task${tasks === 1 ? "" : "s"} and ${teams} project${teams === 1 ? "" : "s"}. Remove them first.` },
    });
  }
  await Promise.all([
    Category.deleteMany({ user: req.user.id, company: company._id }),
    Attendance.deleteMany({ user: req.user.id, company: company._id }),
    ChatMessage.deleteMany({ user: req.user.id, company: company._id }),
  ]);
  await company.deleteOne();
  res.status(204).end();
}
