// The agenda is saved as a small, safe piece of HTML: <b> <i> <ul> <ol> <li> <br> <div> (and class="chk" on a checklist,
// data-d="1" on a ticked item). Agendas written before that are plain text ("1. item", "• item", "- [ ] item",
// **bold**, *italic*); they are turned into the same HTML when they are opened, so nothing is lost.

const KEEP = { B: "b", STRONG: "b", I: "i", EM: "i", UL: "ul", OL: "ol", LI: "li", BR: "br", DIV: "div", P: "div" };

export const looksHtml = (s) => /<(b|i|strong|em|ul|ol|li|div|br|p)[\s>/]/i.test(String(s || ""));

// Only the tags above survive. Everything else is removed but its text stays, and scripts, styles and
// attributes (except the two used for checklists) are dropped.
export function sanitize(html) {
  const doc = new DOMParser().parseFromString(`<body>${html || ""}</body>`, "text/html");
  const out = document.createElement("div");
  const walk = (from, into) => {
    for (const n of from.childNodes) {
      if (n.nodeType === 3) {
        into.appendChild(document.createTextNode(n.nodeValue));
      } else if (n.nodeType === 1) {
        const tag = n.tagName;
        if (tag === "SCRIPT" || tag === "STYLE") continue;
        const keep = KEEP[tag];
        if (!keep) {
          walk(n, into); // unwrap
          continue;
        }
        const el = document.createElement(keep);
        // A tick box belongs to one item. (Older saves marked the whole list with class="chk"; that is read as "every item has a box".)
        const wholeListBoxes = keep === "li" && n.parentElement?.classList?.contains("chk");
        if (keep === "li" && (n.getAttribute("data-d") === "1" || n.getAttribute("data-d") === "0")) el.setAttribute("data-d", n.getAttribute("data-d"));
        else if (wholeListBoxes) el.setAttribute("data-d", "0");
        if (keep !== "br") walk(n, el);
        into.appendChild(el);
      }
    }
  };
  walk(doc.body, out);
  // Browsers put a sub-list straight inside the list ("Tab"). A list may only hold items, so it moves into the item before it.
  for (const sub of [...out.querySelectorAll("ul > ul, ul > ol, ol > ul, ol > ol")]) {
    const prev = sub.previousElementSibling;
    if (prev?.tagName === "LI") prev.appendChild(sub);
    else {
      const li = document.createElement("li");
      sub.replaceWith(li);
      li.appendChild(sub);
    }
  }
  // There are no sub-points: an item inside an item (from an older agenda) is moved up to the main list, in the same order.
  let nested;
  while ((nested = out.querySelector("li > ul, li > ol"))) {
    const parent = nested.parentElement; // the <li> that holds it
    let after = parent;
    for (const item of [...nested.children]) {
      after.after(item);
      after = item;
    }
    nested.remove();
  }
  return out.innerHTML;
}

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const inline = (s) => esc(s).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/\*([^*\s][^*]*)\*/g, "<i>$1</i>");

// Old plain-text agenda -> HTML. Lists are rebuilt from the marks; an indented bullet becomes a sub-point.
export function plainToHtml(text) {
  let out = "";
  const stack = []; // open lists: { tag, cls, depth }
  const closeTo = (depth, keepTop) => {
    while (stack.length && (stack[stack.length - 1].depth > depth || (!keepTop && stack[stack.length - 1].depth === depth))) {
      out += "</li></ul>".replace("ul", stack.pop().tag);
    }
  };
  for (const raw of String(text || "").split("\n")) {
    let m;
    let tag = null;
    let cls = "";
    let body = "";
    let done = null;
    let depth = 0;
    if ((m = /^(\s*)(?:[•*-])\s\[( |x|X)\]\s(.*)$/.exec(raw))) { tag = "ul"; done = m[2] !== " "; body = m[3]; depth = 0; }
    else if ((m = /^(\s*)(\d+)\.\s(.*)$/.exec(raw))) { tag = "ol"; body = m[3]; depth = 0; }
    else if ((m = /^(\s*)[•*-]\s(.*)$/.exec(raw))) { tag = "ul"; body = m[2]; depth = 0; }
    if (!tag) {
      closeTo(-1, false);
      out += raw.trim() ? `<div>${inline(raw.trim())}</div>` : "<div><br></div>";
      continue;
    }
    const top = stack[stack.length - 1];
    if (!top) {
      out += `<${tag}${cls ? ` class="${cls}"` : ""}>`;
      stack.push({ tag, cls, depth });
    } else if (depth > top.depth) {
      out += `<${tag}${cls ? ` class="${cls}"` : ""}>`; // nested inside the open item
      stack.push({ tag, cls, depth });
    } else {
      closeTo(depth, true);
      const cur = stack[stack.length - 1];
      if (cur && cur.depth === depth && (cur.tag !== tag || cur.cls !== cls)) {
        closeTo(depth, false);
        out += `<${tag}${cls ? ` class="${cls}"` : ""}>`;
        stack.push({ tag, cls, depth });
      } else if (cur) {
        out += "</li>";
      } else {
        out += `<${tag}${cls ? ` class="${cls}"` : ""}>`;
        stack.push({ tag, cls, depth });
      }
    }
    out += `<li${done === null ? "" : ` data-d="${done ? 1 : 0}"`}>${inline(body)}`;
  }
  closeTo(-1, false);
  return out;
}

export const toHtml = (value) => (!value ? "" : sanitize(looksHtml(value) ? value : plainToHtml(value)));

// The agenda as plain text, for Copy minutes.
export function toText(value) {
  if (!value) return "";
  if (!looksHtml(value)) return String(value).trim();
  const doc = new DOMParser().parseFromString(`<body>${sanitize(value)}</body>`, "text/html");
  const lines = [];
  const list = (ul, depth) => {
    let n = 0;
    for (const li of ul.children) {
      n += 1;
      const own = [...li.childNodes].filter((c) => !(c.nodeType === 1 && (c.tagName === "UL" || c.tagName === "OL"))).map((c) => c.textContent).join("").trim();
      const mark = li.hasAttribute("data-d") ? (li.getAttribute("data-d") === "1" ? "[x]" : "[ ]") : ul.tagName === "OL" ? `${n}.` : "•";
      lines.push(`${"   ".repeat(depth)}${mark} ${own}`);
      for (const sub of li.children) if (sub.tagName === "UL" || sub.tagName === "OL") list(sub, depth + 1);
    }
  };
  const block = (parent) => {
    for (const n of parent.childNodes) {
      if (n.nodeType === 3) {
        if (n.nodeValue.trim()) lines.push(n.nodeValue.trim());
      } else if (n.tagName === "UL" || n.tagName === "OL") list(n, 0);
      else if (n.tagName === "BR") continue;
      else if (n.tagName === "DIV") lines.push(n.textContent.trim());
      else if (n.textContent.trim()) lines.push(n.textContent.trim());
    }
  };
  block(doc.body);
  return lines.join("\n").trim();
}

export const isEmptyHtml = (html) => !/<li[\s>]/i.test(html) && !String(html).replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim();
