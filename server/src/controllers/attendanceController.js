import { z } from "zod";
import Attendance from "../models/Attendance.js";

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-10-01")
  .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v), "Invalid date");

const badRequest = (res, error) =>
  res.status(400).json({ error: { code: "VALIDATION_ERROR", message: error.issues[0].message } });

// GET /api/attendance?from=YYYY-MM-DD&to=YYYY-MM-DD  ->  [{ date, mode }]
export async function listAttendance(req, res) {
  const parsed = z
    .object({ from: dateString, to: dateString })
    .refine((v) => v.to >= v.from, "The end date must not be before the start date")
    .refine((v) => (Date.parse(`${v.to}T00:00:00Z`) - Date.parse(`${v.from}T00:00:00Z`)) / 86400000 <= 400, "Choose a period of up to 400 days")
    .safeParse(req.query);
  if (!parsed.success) return badRequest(res, parsed.error);
  // A company sees its own days. The Main profile "shows everything": its own mark for a day wins, otherwise the mark
  // made in any company is shown, so a day marked inside a company does not look empty in Main.
  const filter = { user: req.user.id, date: { $gte: parsed.data.from, $lte: parsed.data.to } };
  if (req.company) filter.company = req.company;
  const rows = await Attendance.find(filter).sort({ date: 1 }).lean();
  const byDate = new Map();
  for (const r of rows) {
    const have = byDate.get(r.date);
    if (!have || (have.company && !r.company)) byDate.set(r.date, r);
  }
  res.json([...byDate.values()].map((r) => ({ date: r.date, mode: r.mode })));
}

// PUT /api/attendance/:date  { mode: "wfh" | "office" | "school" | "lunch" | ... any short label }
export async function setAttendance(req, res) {
  const date = dateString.safeParse(req.params.date);
  const body = z.object({ mode: z.string().trim().min(1).max(24) }).safeParse(req.body);
  if (!date.success) return badRequest(res, date.error);
  if (!body.success) return res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Give the place a name of up to 24 characters" } });
  const row = await Attendance.findOneAndUpdate(
    { user: req.user.id, company: req.company, date: date.data },
    { $set: { mode: body.data.mode } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  res.json({ date: row.date, mode: row.mode });
}

// DELETE /api/attendance/:date
export async function clearAttendance(req, res) {
  const date = dateString.safeParse(req.params.date);
  if (!date.success) return badRequest(res, date.error);
  await Attendance.deleteOne({ user: req.user.id, company: req.company, date: date.data });
  res.json({ date: date.data, mode: null });
}
