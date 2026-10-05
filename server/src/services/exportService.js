// Builds the Excel and PDF files for "Export tasks". Pure functions: rows in, Buffer out.
import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { localDateTime } from "../utils/localDate.js";

const NAVY = "FF0A3631";
const GOLD = "FFC8A24A";
const INK = "FF1B2430";
const BAND = "FFF4F6F9";
const LINE = "FFD9DEE6";

const STATUS_FILL = {
  Completed: { bg: "FFE2F0E9", fg: "FF33694F" },
  Overdue: { bg: "FFF8E4E7", fg: "FFB23A48" },
  "In progress": { bg: "FFE3EBF7", fg: "FF34609E" },
  Pending: { bg: "FFFFF4D6", fg: "FF8F6614" },
};
const PRIORITY_FG = { High: "FFB23A48", Medium: "FF34609E", Low: "FF33694F" };

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : "");

export function taskStatus(t, now) {
  if (t.status === "completed") return "Completed";
  if (t.dueAt && t.dueAt < now) return "Overdue";
  return t.status === "in_progress" ? "In progress" : "Pending";
}

export function stepStatus(s, now) {
  if (s.done) return "Completed";
  if (s.dueAt && s.dueAt < now) return "Overdue";
  if (s.heldAt) return "On hold";
  return s.startedAt ? "In progress" : "Pending";
}

// "13 Sep 2026, 09:30" in the user's time zone (empty when there is no date).
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dmy = (y, m, d) => `${String(d).padStart(2, "0")} ${MONTHS[m - 1]} ${y}`;
export function niceDateTime(date, tz) {
  if (!date) return "";
  const [d, t] = localDateTime(date, tz).split(" ");
  const [y, m, day] = d.split("-").map(Number);
  return `${dmy(y, m, day)}, ${t}`;
}
export function niceDate(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return dmy(y, m, d);
}

// Excel stores a date as a number with no time zone, so shift the moment to the user's wall clock.
function excelDate(date, tz) {
  if (!date) return null;
  const [d, t] = localDateTime(date, tz).split(" ");
  const [y, m, day] = d.split("-").map(Number);
  const [h, min] = t.split(":").map(Number);
  return new Date(Date.UTC(y, m - 1, day, h, min));
}

function summarize(tasks, now) {
  const total = tasks.length;
  const completed = tasks.filter((t) => t.status === "completed").length;
  const overdue = tasks.filter((t) => taskStatus(t, now) === "Overdue").length;
  const pending = total - completed - overdue;
  const minutes = tasks.reduce((s, t) => s + (t.estimatedMinutes || 0), 0);
  const rate = total ? Math.round((completed / total) * 100) : 0;
  return { total, completed, overdue, pending, minutes, rate };
}

const hoursText = (m) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`);

// ---------------------------------------------------------------- Excel
// One sheet laid out exactly like the PDF: title block, six summary cards, then the task table with
// each task's steps listed underneath it. The sheet is an 18-column grid so the cards are equal
// (3 columns each) and every table column is a merge of a few grid columns.

// Same dash clean-up as the PDF, so both files show identical text.
const xl = (v) => String(v ?? "").replace(/[‐‑‒―]/g, "-");

const COLS = 18;
const COL_W = 7;
// [first grid column, last grid column] of each table column, 1-based.
const SPAN = { no: [1, 1], task: [2, 7], category: [8, 9], priority: [10, 11], status: [12, 13], due: [14, 16], min: [17, 17], steps: [18, 18] };

export async function buildXlsx({ tasks, meta, now = new Date() }) {
  const { tz, from, to, filterLabel, owner } = meta;
  const sum = summarize(tasks, now);
  const period = `${niceDate(from)} to ${niceDate(to)}`;

  const wb = new ExcelJS.Workbook();
  wb.creator = "ITG Assistant";
  wb.created = now;
  wb.title = "Task report";
  const ws = wb.addWorksheet("Task Report", { views: [{ showGridLines: false }] });
  ws.columns = Array.from({ length: COLS }, () => ({ width: COL_W }));

  const fill = (argb) => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
  const font = (o = {}) => ({ name: "Calibri", size: 10.5, color: { argb: INK }, ...o });
  const line = { style: "thin", color: { argb: LINE } };
  const merge = (row, [c1, c2]) => {
    if (c2 > c1) ws.mergeCells(row, c1, row, c2);
    return ws.getCell(row, c1);
  };
  const paintRow = (row, argb) => {
    for (let c = 1; c <= COLS; c++) ws.getCell(row, c).fill = fill(argb);
  };

  // ---- Title block
  ws.getRow(1).height = 10;
  let cell = merge(2, [1, COLS]);
  cell.value = meta.companyName ? xl(meta.companyName) : "Task Report";
  cell.font = font({ size: 24, bold: true, color: { argb: NAVY } });
  cell.alignment = { vertical: "middle" };
  ws.getRow(2).height = 36;
  cell = merge(3, [1, COLS]);
  cell.value = meta.companyName ? "Task Report  |  ITG Assistant" : "ITG Assistant";
  cell.font = font({ size: 11, color: { argb: "FF5B677A" } });
  paintRow(4, GOLD);
  ws.getRow(4).height = 4;
  ws.getRow(5).height = 8;
  cell = merge(6, [1, COLS]);
  cell.value = `Prepared by: ${owner}`;
  cell.font = font({ size: 10.5 });
  cell = merge(7, [1, COLS]);
  cell.value = `Period: ${period}    |    Tasks: ${filterLabel}    |    Generated: ${niceDateTime(now, tz)}`;
  cell.font = font({ size: 10.5 });
  ws.getRow(8).height = 10;

  // ---- Summary cards (label row + value row, 3 grid columns each; white edges make the gaps)
  const cards = [
    ["TOTAL", String(sum.total), "FFE3EBF7", "FF34609E"],
    ["COMPLETED", String(sum.completed), "FFE2F0E9", "FF33694F"],
    ["PENDING", String(sum.pending), "FFFFF4D6", "FF8F6614"],
    ["OVERDUE", String(sum.overdue), "FFF8E4E7", "FFB23A48"],
    ["COMPLETION", `${sum.rate}%`, "FFEDE7F6", "FF5A3E8A"],
    ["EST. EFFORT", sum.minutes ? hoursText(sum.minutes) : "-", BAND, INK],
  ];
  const white = { style: "medium", color: { argb: "FFFFFFFF" } };
  const labelRow = 9;
  const valueRow = 10;
  ws.getRow(labelRow).height = 20;
  ws.getRow(valueRow).height = 30;
  cards.forEach(([label, value, bg, fg], i) => {
    const span = [i * 3 + 1, i * 3 + 3];
    const l = merge(labelRow, span);
    l.value = label;
    l.font = font({ size: 8.5, color: { argb: "FF5B677A" } });
    l.alignment = { vertical: "bottom", horizontal: "left", indent: 1 };
    const v = merge(valueRow, span);
    v.value = value;
    v.font = font({ size: 16, bold: true, color: { argb: fg } });
    v.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    for (const row of [labelRow, valueRow]) {
      for (let c = span[0]; c <= span[1]; c++) {
        const x = ws.getCell(row, c);
        x.fill = fill(bg);
        x.border = { left: c === span[0] ? white : undefined, right: c === span[1] ? white : undefined };
      }
    }
  });
  ws.getRow(11).height = 12;

  // ---- Table header
  const HEAD = 12;
  const heads = [
    ["no", "#", "center"],
    ["task", "Task", "left"],
    ["category", "Category", "left"],
    ["priority", "Priority", "center"],
    ["status", "Status", "center"],
    ["due", "Due date & time", "center"],
    ["min", "Min", "center"],
    ["steps", "Steps", "center"],
  ];
  paintRow(HEAD, NAVY);
  ws.getRow(HEAD).height = 22;
  for (const [key, label, align] of heads) {
    const c = merge(HEAD, SPAN[key]);
    c.value = label;
    c.font = font({ size: 9.5, bold: true, color: { argb: "FFFFFFFF" } });
    c.alignment = { vertical: "middle", horizontal: align, indent: align === "left" ? 1 : 0 };
  }

  // ---- Rows
  let r = HEAD + 1;
  if (tasks.length === 0) {
    cell = merge(r, [1, COLS]);
    cell.value = "No tasks in this period.";
    cell.font = font({ size: 11, italic: true, color: { argb: "FF5B677A" } });
    cell.alignment = { horizontal: "center", vertical: "middle" };
    ws.getRow(r).height = 34;
    r += 1;
  }

  // Merged cells do not grow to fit their text, so estimate the height from the text length.
  const lines = (text, chars) => Math.max(1, Math.ceil(String(text).length / chars));
  const TASK_CHARS = 40;
  const STEP_CHARS = 52;

  tasks.forEach((t, i) => {
    const status = taskStatus(t, now);
    const steps = t.subtasks || [];
    const band = i % 2 === 0;

    const rowTask = r;
    if (band) paintRow(rowTask, BAND);
    ws.getRow(rowTask).height = Math.max(22, lines(t.title, TASK_CHARS) * 14 + 8);
    const vals = {
      no: [i + 1, "center", {}],
      task: [xl(t.title), "left", { bold: true }],
      category: [xl(t.category?.name) || "-", "left", {}],
      priority: [cap(t.priority), "center", { bold: true, color: { argb: PRIORITY_FG[cap(t.priority)] || INK } }],
      status: [status, "center", { bold: true, color: { argb: STATUS_FILL[status].fg } }],
      due: [t.dueAt ? niceDateTime(t.dueAt, tz) : "-", "center", {}],
      min: [t.estimatedMinutes || "-", "center", {}],
      steps: [steps.length ? `${steps.filter((x) => x.done).length}/${steps.length}` : "-", "center", {}],
    };
    for (const [key, [value, align, f]] of Object.entries(vals)) {
      const c = merge(rowTask, SPAN[key]);
      c.value = value;
      c.font = font({ size: key === "task" ? 10.5 : 10, ...f });
      c.alignment = { vertical: "middle", horizontal: align, wrapText: key === "task", indent: align === "left" ? 1 : 0 };
    }
    r += 1;

    // One small row per step, under the task
    steps.forEach((st) => {
      if (band) paintRow(r, BAND);
      ws.getRow(r).height = Math.max(17, lines(st.title, STEP_CHARS) * 12 + 5);
      const label = merge(r, [2, 7]);
      label.value = `${st.done ? "[x]" : "[ ]"} ${xl(st.title)}`;
      label.font = font({ size: 9, color: { argb: "FF334155" } });
      label.alignment = { vertical: "middle", horizontal: "left", wrapText: true, indent: 3 };
      const info = merge(r, [8, COLS]);
      info.value = [
        st.dueAt ? niceDateTime(st.dueAt, tz) : "",
        st.estimatedMinutes ? `${st.estimatedMinutes} min` : "",
        st.done ? "done" : stepStatus(st, now).toLowerCase(),
      ]
        .filter(Boolean)
        .join("  |  ");
      info.font = font({ size: 8.5, color: { argb: "FF5B677A" } });
      info.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
      r += 1;
    });

    // Thin rule under the whole task, like the PDF
    for (let c = 1; c <= COLS; c++) ws.getCell(r - 1, c).border = { bottom: line };
  });

  const last = r - 1;
  ws.pageSetup = {
    orientation: "landscape",
    paperSize: 9,
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.3, footer: 0.3 },
    printArea: `A1:${ws.getColumn(COLS).letter}${last}`,
    printTitlesRow: `${HEAD}:${HEAD}`,
  };
  ws.headerFooter.oddFooter = "&L&8ITG Assistant&R&8Page &P of &N";

  return Buffer.from(await wb.xlsx.writeBuffer());
}

// ---------------------------------------------------------------- PDF

// The built-in PDF fonts only know Western characters. Swap common punctuation, and show "?" for the rest.
const pdfText = (s) =>
  String(s ?? "")
    .replace(/[‐‑‒―]/g, "-")
    .replace(/[→⟶]/g, "->")
    .replace(/[^\x20-\x7E\xA0-\xFF‘’“”–—•€]/g, "?");

export function buildPdf({ tasks, meta, now = new Date() }) {
  const { tz, from, to, filterLabel, owner } = meta;
  const sum = summarize(tasks, now);
  const period = `${niceDate(from)} to ${niceDate(to)}`;
  const hex = (argb) => `#${argb.slice(2)}`;

  const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 36, bufferPages: true, info: { Title: "Task report", Author: "ITG Assistant" } });
  const chunks = [];
  doc.on("data", (c) => chunks.push(c));
  const done = new Promise((resolve) => doc.on("end", () => resolve(Buffer.concat(chunks))));

  const L = doc.page.margins.left;
  const W = doc.page.width - L - doc.page.margins.right;
  const bottom = () => doc.page.height - doc.page.margins.bottom - 14;

  // Title block
  doc.font("Helvetica-Bold").fontSize(22).fillColor(hex(NAVY)).text(meta.companyName ? pdfText(meta.companyName) : "Task Report", L, 36, { width: W, lineBreak: false, ellipsis: true });
  doc.font("Helvetica").fontSize(10).fillColor("#5b677a").text(meta.companyName ? "Task Report  |  ITG Assistant" : "ITG Assistant", L, 62);
  doc.rect(L, 78, W, 3).fill(hex(GOLD));
  doc.font("Helvetica").fontSize(9.5).fillColor("#1b2430");
  doc.text(pdfText(`Prepared by: ${owner}`), L, 90);
  doc.text(`Period: ${period}    |    Tasks: ${filterLabel}    |    Generated: ${niceDateTime(now, tz)}`, L, 104);

  // Summary cards
  const cards = [
    ["Total", String(sum.total), "#E3EBF7", "#34609E"],
    ["Completed", String(sum.completed), "#E2F0E9", "#33694F"],
    ["Pending", String(sum.pending), "#FFF4D6", "#8F6614"],
    ["Overdue", String(sum.overdue), "#F8E4E7", "#B23A48"],
    ["Completion", `${sum.rate}%`, "#EDE7F6", "#5A3E8A"],
    ["Est. effort", sum.minutes ? hoursText(sum.minutes) : "-", "#F4F6F9", "#1B2430"],
  ];
  const gap = 8;
  const cw = (W - gap * (cards.length - 1)) / cards.length;
  cards.forEach(([label, value, bg, fg], i) => {
    const x = L + i * (cw + gap);
    doc.roundedRect(x, 126, cw, 44, 5).fill(bg);
    doc.font("Helvetica").fontSize(8.5).fillColor("#5b677a").text(label.toUpperCase(), x + 8, 133, { width: cw - 16 });
    doc.font("Helvetica-Bold").fontSize(15).fillColor(fg).text(value, x + 8, 146, { width: cw - 16 });
  });

  // Table
  const cols = [
    { h: "#", w: 24, align: "center" },
    { h: "Task", w: 250 },
    { h: "Category", w: 80 },
    { h: "Priority", w: 55, align: "center" },
    { h: "Status", w: 68, align: "center" },
    { h: "Due date & time", w: 100, align: "center" },
    { h: "Min", w: 34, align: "center" },
    { h: "Steps", w: 40, align: "center" },
  ];
  const total = cols.reduce((s, c) => s + c.w, 0);
  cols.forEach((c) => (c.w = (c.w / total) * W));

  const drawHeader = (y) => {
    doc.rect(L, y, W, 20).fill(hex(NAVY));
    let x = L;
    doc.font("Helvetica-Bold").fontSize(8.5).fillColor("#ffffff");
    for (const c of cols) {
      doc.text(c.h, x + 4, y + 6, { width: c.w - 8, align: c.align || "left", lineBreak: false });
      x += c.w;
    }
    return y + 20;
  };

  let y = drawHeader(184);
  const newPage = () => {
    doc.addPage();
    y = drawHeader(doc.page.margins.top);
  };

  if (tasks.length === 0) {
    doc.font("Helvetica-Oblique").fontSize(11).fillColor("#5b677a").text("No tasks in this period.", L, y + 20, { width: W, align: "center" });
  }

  tasks.forEach((t, i) => {
    const status = taskStatus(t, now);
    const steps = t.subtasks || [];
    const titleH = doc.font("Helvetica-Bold").fontSize(9).heightOfString(pdfText(t.title), { width: cols[1].w - 8 });
    const rowH = Math.max(20, titleH + 10);
    const stepLines = steps.map((s) => {
      const label = `${s.done ? "[x]" : "[ ]"} ${pdfText(s.title)}`;
      const meta2 = [s.dueAt ? niceDateTime(s.dueAt, tz) : "", s.estimatedMinutes ? `${s.estimatedMinutes} min` : "", s.done ? "done" : stepStatus(s, now).toLowerCase()].filter(Boolean).join("  |  ");
      return { label, meta2 };
    });
    const stepsH = stepLines.length * 13 + (stepLines.length ? 4 : 0);
    if (y + rowH + Math.min(stepsH, 40) > bottom()) newPage();

    if (i % 2 === 0) doc.rect(L, y, W, rowH + stepsH).fill(hex(BAND));
    const vals = [
      String(i + 1),
      pdfText(t.title),
      pdfText(t.category?.name || "-"),
      cap(t.priority),
      status,
      t.dueAt ? niceDateTime(t.dueAt, tz) : "-",
      t.estimatedMinutes ? String(t.estimatedMinutes) : "-",
      steps.length ? `${steps.filter((s) => s.done).length}/${steps.length}` : "-",
    ];
    let x = L;
    cols.forEach((c, k) => {
      let color = "#1b2430";
      let font = "Helvetica";
      if (k === 1) font = "Helvetica-Bold";
      if (k === 3) { color = hex(PRIORITY_FG[cap(t.priority)] || INK); font = "Helvetica-Bold"; }
      if (k === 4) { color = hex(STATUS_FILL[status].fg); font = "Helvetica-Bold"; }
      doc.font(font).fontSize(k === 1 ? 9 : 8.5).fillColor(color).text(vals[k], x + 4, y + 5, { width: c.w - 8, align: c.align || "left" });
      x += c.w;
    });
    y += rowH;

    stepLines.forEach((s) => {
      if (y + 13 > bottom()) newPage();
      doc.font("Helvetica").fontSize(8).fillColor("#334155").text(s.label, L + cols[0].w + 10, y + 1, { width: cols[1].w + cols[2].w - 20, lineBreak: false, ellipsis: true });
      doc.font("Helvetica").fontSize(7.5).fillColor("#5b677a").text(s.meta2, L + cols[0].w + cols[1].w + cols[2].w, y + 1.5, { width: W - cols[0].w - cols[1].w - cols[2].w - 6, lineBreak: false, ellipsis: true });
      y += 13;
    });
    if (stepLines.length) y += 4;
    doc.moveTo(L, y).lineTo(L + W, y).lineWidth(0.4).strokeColor(hex(LINE)).stroke();
  });

  // Footer with page numbers on every page
  const range = doc.bufferedPageRange();
  for (let p = 0; p < range.count; p++) {
    doc.switchToPage(p);
    doc.page.margins.bottom = 0; // otherwise text this low starts a new page
    doc.font("Helvetica").fontSize(8).fillColor("#5b677a");
    doc.text("ITG Assistant", L, doc.page.height - 26, { lineBreak: false });
    doc.text(`Page ${p + 1} of ${range.count}`, L, doc.page.height - 26, { width: W, align: "right", lineBreak: false });
  }
  doc.end();
  return done;
}
