// Plain table exports of tasks (CSV, Excel, PDF) with the same columns in every format:
// Title, Description, Priority, Status, Due Date, Category, Created Date, Assigned To.
// Pure functions: tasks in, Buffer out. (The styled report used by "Export / Share" lives in exportService.js.)
import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { niceDateTime, taskStatus } from "./exportService.js";

export const TABLE_COLUMNS = ["Task Title", "Description", "Priority", "Status", "Due Date", "Category", "Created Date", "Assigned To"];

// Exports that join several projects get an extra "Project" column.
const columnsFor = (meta) => (meta.showProject ? [...TABLE_COLUMNS, "Project"] : TABLE_COLUMNS);

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : "");

// One task as a row of plain text, dates in the user's time zone.
export function taskRow(t, { tz, now, project = false }) {
  const assignee = t.user?.name || "";
  const row = [
    t.title || "",
    t.description || "",
    cap(t.priority),
    taskStatus(t, now),
    t.dueAt ? niceDateTime(t.dueAt, tz) : "",
    t.category?.name || "",
    t.createdAt ? niceDateTime(t.createdAt, tz) : "",
    assignee,
  ];
  if (project) row.push(t.projectName || "");
  return row;
}

// ---- CSV -------------------------------------------------------------------------------------

// A cell that starts with = + - @ would be run as a formula by Excel, so it is shown as text.
const csvCell = (v) => {
  let s = String(v ?? "").replace(/\r?\n/g, " ");
  if (/^[=+\-@\t]/.test(s)) s = `'${s}`;
  return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function buildTableCsv({ tasks, meta, now = new Date() }) {
  const rows = [columnsFor(meta), ...tasks.map((t) => taskRow(t, { tz: meta.tz, now, project: meta.showProject }))];
  // The byte order mark makes Excel open the file as UTF-8 (Hindi names and so on).
  return Buffer.from(`﻿${rows.map((r) => r.map(csvCell).join(",")).join("\r\n")}\r\n`, "utf8");
}

// ---- Excel -----------------------------------------------------------------------------------

const BRAND = "FF0A5C53";
const BAND = "FFF4F6F9";
const LINE = "FFD9DEE6";

export async function buildTableXlsx({ tasks, meta, now = new Date() }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "ITG Assistant";
  wb.created = now;
  const ws = wb.addWorksheet("Tasks", { views: [{ state: "frozen", ySplit: 3 }] });
  const widths = meta.showProject ? [34, 48, 11, 13, 20, 18, 20, 20, 22] : [34, 48, 11, 13, 20, 18, 20, 20];
  ws.columns = widths.map((width) => ({ width }));

  ws.mergeCells(1, 1, 1, widths.length);
  const title = ws.getCell(1, 1);
  title.value = `Tasks export - ${meta.owner}${meta.companyName ? ` (${meta.companyName})` : ""}`;
  title.font = { name: "Calibri", size: 14, bold: true, color: { argb: BRAND } };
  title.alignment = { vertical: "middle" };
  ws.getRow(1).height = 26;
  ws.mergeCells(2, 1, 2, widths.length);
  const sub = ws.getCell(2, 1);
  sub.value = `${meta.label} - ${tasks.length} ${tasks.length === 1 ? "task" : "tasks"} - generated ${niceDateTime(now, meta.tz)}`;
  sub.font = { name: "Calibri", size: 10, color: { argb: "FF5B677A" } };

  const head = ws.getRow(3);
  columnsFor(meta).forEach((label, i) => {
    const c = head.getCell(i + 1);
    c.value = label;
    c.font = { name: "Calibri", size: 10.5, bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BRAND } };
    c.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  });
  head.height = 22;

  tasks.forEach((t, i) => {
    const row = ws.getRow(4 + i);
    taskRow(t, { tz: meta.tz, now, project: meta.showProject }).forEach((v, k) => {
      const c = row.getCell(k + 1);
      c.value = v;
      c.font = { name: "Calibri", size: 10 };
      c.alignment = { vertical: "top", wrapText: true, horizontal: "left", indent: 1 };
      c.border = { bottom: { style: "thin", color: { argb: LINE } } };
      if (i % 2) c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BAND } };
    });
    const longest = Math.max(Math.ceil(String(t.title || "").length / 34), Math.ceil(String(t.description || "").length / 48), 1);
    row.height = Math.min(15 * longest + 4, 140);
  });

  ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3, column: widths.length } };
  ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  return Buffer.from(await wb.xlsx.writeBuffer());
}

// ---- PDF -------------------------------------------------------------------------------------

export function buildTablePdf({ tasks, meta, now = new Date() }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 28, bufferPages: true });
    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const left = doc.page.margins.left;
    const width = doc.page.width - left - doc.page.margins.right;
    // Widths add up to 1: title, description, priority, status, due, category, created, assigned.
    const share = meta.showProject ? [0.15, 0.2, 0.07, 0.08, 0.11, 0.08, 0.11, 0.09, 0.11] : [0.17, 0.25, 0.07, 0.08, 0.12, 0.09, 0.12, 0.1];
    const cols = share.map((s) => s * width);
    const bottom = doc.page.height - doc.page.margins.bottom - 14;

    doc.font("Helvetica-Bold").fontSize(15).fillColor("#0A5C53").text(`Tasks export - ${meta.owner}${meta.companyName ? ` (${meta.companyName})` : ""}`, left, 28);
    doc.font("Helvetica").fontSize(9).fillColor("#5B677A").text(`${meta.label} - ${tasks.length} ${tasks.length === 1 ? "task" : "tasks"} - generated ${niceDateTime(now, meta.tz)}`);
    let y = doc.y + 10;

    const header = () => {
      doc.rect(left, y, width, 20).fill("#0A5C53");
      doc.font("Helvetica-Bold").fontSize(8.5).fillColor("#FFFFFF");
      let x = left;
      columnsFor(meta).forEach((label, i) => {
        doc.text(label, x + 4, y + 6, { width: cols[i] - 8, lineBreak: false });
        x += cols[i];
      });
      y += 20;
    };
    header();

    tasks.forEach((t, n) => {
      const cells = taskRow(t, { tz: meta.tz, now, project: meta.showProject }).map((v, i) => (i === 1 && v.length > 220 ? `${v.slice(0, 217)}...` : v));
      doc.font("Helvetica").fontSize(8);
      const h = Math.min(Math.max(...cells.map((v, i) => doc.heightOfString(v, { width: cols[i] - 8 }))) + 8, 90);
      if (y + h > bottom) {
        doc.addPage();
        y = doc.page.margins.top;
        header();
      }
      if (n % 2) doc.rect(left, y, width, h).fill("#F4F6F9");
      doc.fillColor("#1B2430").font("Helvetica").fontSize(8);
      let x = left;
      cells.forEach((v, i) => {
        doc.text(v, x + 4, y + 4, { width: cols[i] - 8, height: h - 6, ellipsis: true });
        x += cols[i];
      });
      doc.moveTo(left, y + h).lineTo(left + width, y + h).lineWidth(0.4).strokeColor("#D9DEE6").stroke();
      y += h;
    });

    if (tasks.length === 0) doc.font("Helvetica-Oblique").fontSize(10).fillColor("#5B677A").text("No tasks to show.", left, y + 12);

    const pages = doc.bufferedPageRange();
    for (let i = 0; i < pages.count; i += 1) {
      doc.switchToPage(pages.start + i);
      doc.page.margins.bottom = 0; // the footer sits in the margin; without this pdfkit would add a blank page
      doc.font("Helvetica").fontSize(7.5).fillColor("#8A94A4").text(`ITG Assistant - page ${i + 1} of ${pages.count}`, left, doc.page.height - 24, { width, align: "center", lineBreak: false });
    }
    doc.end();
  });
}
