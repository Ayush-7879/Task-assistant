// File attachments: what is allowed, and reading a chosen file so it can be sent.
export const MAX_FILE = 2 * 1024 * 1024;
export const ALLOWED = ["pdf", "png", "jpg", "jpeg", "gif", "webp", "txt", "csv", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "zip"];
export const FILE_HINT = "PDF, image, text, Word, Excel, PowerPoint or ZIP. Up to 2 MB each, 10 files per task.";

// A message when the file cannot be used, or nothing when it is fine.
export function checkFile(file) {
  const ext = file.name.includes(".") ? file.name.split(".").pop().toLowerCase() : "";
  if (!ALLOWED.includes(ext)) return `"${file.name}" is not an allowed file type. ${FILE_HINT}`;
  if (file.size > MAX_FILE) return `"${file.name}" is larger than 2 MB.`;
  if (file.size === 0) return `"${file.name}" is empty.`;
  return "";
}

// The file as base64 text (without the "data:...," start).
export function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = () => reject(new Error("Could not read the file"));
    reader.readAsDataURL(file);
  });
}

export const fmtSize = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`);
