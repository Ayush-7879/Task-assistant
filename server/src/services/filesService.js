// File attachments, shared by team tasks, help requests and resources.
// The bytes are kept in the database (the hosting disk is wiped on every deploy), so files are small.
import mongoose from "mongoose";
import { z } from "zod";
import Attachment from "../models/Attachment.js";

export const MAX_FILE = 2 * 1024 * 1024; // 2 MB
export const MAX_FILES = 10;
// The type is decided from the file ending here, never taken from what the browser claims.
export const FILE_TYPES = {
  pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp",
  txt: "text/plain", csv: "text/csv", doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  zip: "application/zip",
};

const bodySchema = z.object({ name: z.string().trim().min(1).max(200), data: z.string().min(1) });

// scope says what the file belongs to: { task: id } or { support: id } or { resource: id }.
// Returns { file } or { error: [status, code, message] }.
export async function saveAttachment({ team, scope, body, userId }) {
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return { error: [400, "VALIDATION_ERROR", "Choose a file to attach"] };

  const name = parsed.data.name.replace(/[\\/\u0000-\u001f]/g, "_").slice(-160);
  const ext = name.includes(".") ? name.split(".").pop().toLowerCase() : "";
  if (!FILE_TYPES[ext]) return { error: [400, "BAD_FILE_TYPE", "That file type is not allowed. Use PDF, image, text, Word, Excel, PowerPoint or ZIP files."] };

  const buffer = Buffer.from(parsed.data.data.replace(/^data:[^,]*,/, ""), "base64");
  if (buffer.length === 0) return { error: [400, "VALIDATION_ERROR", "The file is empty"] };
  if (buffer.length > MAX_FILE) return { error: [413, "FILE_TOO_LARGE", "Files can be up to 2 MB"] };
  if ((await Attachment.countDocuments(scope)) >= MAX_FILES) return { error: [400, "TOO_MANY_FILES", `Up to ${MAX_FILES} files can be attached here`] };

  const file = await Attachment.create({ team, ...scope, name, mime: FILE_TYPES[ext], size: buffer.length, data: buffer, uploadedBy: userId });
  return { file };
}

// What a screen needs to know about a file (never the bytes).
export const attachmentView = (f, userId, uploaderName) => ({
  id: String(f._id),
  name: f.name,
  mime: f.mime,
  size: f.size,
  createdAt: f.createdAt,
  uploadedBy: uploaderName ?? f.uploadedBy?.name ?? "Unknown",
  mine: String(f.uploadedBy?._id || f.uploadedBy) === String(userId),
});

export async function listAttachments(scope, userId) {
  const files = await Attachment.find(scope).populate("uploadedBy", "name").sort({ createdAt: 1 });
  return files.map((f) => attachmentView(f, userId));
}

export async function findAttachment(scope, fileId, { withData = false } = {}) {
  if (!mongoose.isValidObjectId(fileId)) return null;
  const q = Attachment.findOne({ _id: fileId, ...scope });
  return withData ? q.select("+data") : q;
}

export function sendAttachment(res, file) {
  res.set({
    "Content-Type": file.mime,
    "Content-Length": String(file.size),
    "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    "Cache-Control": "private, no-store",
  });
  res.send(file.data);
}
