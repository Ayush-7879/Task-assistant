import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import Company from "../models/Company.js";

// Requires "Authorization: Bearer <token>". Sets req.user = { id }.
// It also reads the optional "X-Company" header: a company id means "work inside that company";
// no header (or "main") is the Main profile. The result is req.company: an ObjectId, or null for Main.
export async function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const [scheme, token] = header.split(" ");

  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ error: { code: "UNAUTHORIZED", message: "Login required" } });
  }
  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ error: { code: "INVALID_TOKEN", message: "Session expired, please log in again" } });
  }
  req.user = { id: payload.sub };
  req.company = null;

  const raw = String(req.headers["x-company"] || "").trim();
  if (raw && raw !== "main") {
    try {
      const ok = mongoose.isValidObjectId(raw) && (await Company.exists({ _id: raw, user: payload.sub }));
      if (!ok) {
        return res.status(404).json({ error: { code: "COMPANY_NOT_FOUND", message: "That company was not found. Switch to the Main profile." } });
      }
      req.company = new mongoose.Types.ObjectId(raw);
    } catch (err) {
      return next(err);
    }
  }
  next();
}
