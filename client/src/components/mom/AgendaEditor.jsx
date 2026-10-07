import { useCallback, useEffect, useRef, useState } from "react";
import { isEmptyHtml, sanitize, toHtml } from "./agendaHtml.js";

// What you type is what you see: bold really is bold, lists really are lists and a checklist has boxes you can tick.
// (Lines are not marked with ** or - any more.) The agenda is saved as a small safe piece of HTML; see agendaHtml.js.

const Btn = ({ onClick, active, label, children, title }) => (
  <button
    type="button"
    onMouseDown={(e) => e.preventDefault()} // keeps the cursor and selection in the text while the button is pressed
    onClick={onClick}
    title={title || label}
    aria-label={label}
    aria-pressed={Boolean(active)}
    className={`inline-flex h-9 min-w-9 items-center justify-center gap-1 rounded-lg px-2 text-xs font-semibold transition-colors ${active ? "bg-brand text-on-brand" : "text-ink hover:bg-line/60"}`}
  >
    {children}
  </button>
);

// The <li> / <ul> around the cursor, if the cursor is inside the editor.
const here = (root, sel) => {
  let n = sel?.anchorNode;
  if (!n || !root.contains(n)) return {};
  // After Tab or a list change the cursor can sit between elements ("inside the list, before child 2"). Step into
  // the element it points at, so the line the cursor is really on is found.
  if (n.nodeType === 1 && n.childNodes.length) {
    const at = sel.anchorOffset;
    n = at < n.childNodes.length ? n.childNodes[at] : n.childNodes[n.childNodes.length - 1];
    while (n.nodeType === 1 && n.childNodes.length && !["LI"].includes(n.tagName)) n = at < sel.anchorNode.childNodes.length ? n.firstChild : n.lastChild;
  }
  const el = n.nodeType === 1 ? n : n.parentElement;
  return { li: el?.closest("li") || null, ul: el?.closest("ul, ol") || null };
};

// The list items the cursor or selection touches (just the current one when nothing is selected).
const selectedLis = (root) => {
  const sel = window.getSelection();
  if (!sel?.rangeCount || !root.contains(sel.anchorNode)) return [];
  const { li } = here(root, sel);
  if (sel.isCollapsed) return li ? [li] : [];
  const all = [...root.querySelectorAll("li")].filter((x) => sel.containsNode(x, true));
  // A parent item contains its sub-items; only the innermost ones are the lines that were selected.
  return all.filter((x) => !all.some((y) => y !== x && x.contains(y)));
};

// A read-only copy of the agenda (used for printing).
export function AgendaHtml({ value }) {
  return <div className="agenda-ed text-sm leading-relaxed" dangerouslySetInnerHTML={{ __html: toHtml(value) }} />;
}

export default function AgendaEditor({ value, onChange }) {
  const ref = useRef(null);
  const last = useRef(null); // the last value this editor produced, so typing is never overwritten by its own echo
  const [on, setOn] = useState({}); // which toolbar buttons are lit for the text under the cursor

  useEffect(() => {
    const el = ref.current;
    if (!el || value === last.current) return;
    el.innerHTML = toHtml(value);
    last.current = value;
  }, [value]);

  useEffect(() => {
    try {
      document.execCommand("defaultParagraphSeparator", false, "div");
      document.execCommand("styleWithCSS", false, false);
    } catch {
      /* the browser default is fine */
    }
  }, []);

  const emit = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const html = sanitize(el.innerHTML);
    const out = isEmptyHtml(html) ? "" : html;
    if (!out && el.innerHTML) el.innerHTML = "";
    last.current = out;
    onChange(out);
  }, [onChange]);

  const refreshState = useCallback(() => {
    const el = ref.current;
    const sel = window.getSelection();
    if (!el || !sel?.anchorNode || !el.contains(sel.anchorNode)) return;
    const { ul, li } = here(el, sel);
    const q = (c) => {
      try { return document.queryCommandState(c); } catch { return false; }
    };
    const near = (tag) => {
      const n = sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement;
      return Boolean(n?.closest(tag) && el.contains(n.closest(tag)));
    };
    setOn({
      bold: q("bold") || near("b"),
      italic: q("italic") || near("i"),
      bullet: ul?.tagName === "UL" && !li?.hasAttribute("data-d"),
      num: ul?.tagName === "OL" && !li?.hasAttribute("data-d"),
      check: Boolean(li?.hasAttribute("data-d")),
    });
  }, []);

  useEffect(() => {
    document.addEventListener("selectionchange", refreshState);
    return () => document.removeEventListener("selectionchange", refreshState);
  }, [refreshState]);

  const done = () => {
    emit();
    refreshState();
  };

  // Bold and Italic. On a selection they switch it on or off. With only the cursor inside text that is already bold
  // (or italic) the whole formatted piece is selected first, so one click really takes the style away.
  const style = (cmd, tag) => {
    const el = ref.current;
    el.focus();
    const sel = window.getSelection();
    if (sel?.isCollapsed && sel.anchorNode && el.contains(sel.anchorNode)) {
      const n = sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement;
      const wrap = n?.closest(tag);
      if (wrap && el.contains(wrap)) {
        const r = document.createRange();
        r.selectNodeContents(wrap);
        sel.removeAllRanges();
        sel.addRange(r);
        document.execCommand(cmd);
        sel.collapseToEnd();
        return done();
      }
    }
    document.execCommand(cmd);
    done();
  };

  // Takes the current line(s) out of every list, however deep, so they are normal text again.
  const leaveList = () => {
    const el = ref.current;
    for (let i = 0; i < 6 && here(el, window.getSelection()).li; i += 1) document.execCommand("outdent");
  };

  // Bullet, Numbered and Checklist change only the line(s) you are on. Pressing the same one again makes it normal text.
  const bullet = () => {
    const el = ref.current;
    el.focus();
    const lis = selectedLis(el);
    const isBullet = lis.length > 0 && lis.every((li) => li.parentElement?.tagName === "UL" && !li.hasAttribute("data-d"));
    if (isBullet) leaveList();
    else {
      lis.forEach((li) => li.removeAttribute("data-d")); // a box or numbered item becomes a plain bullet
      if (lis.some((li) => li.parentElement?.tagName === "OL") || !lis.length) document.execCommand("insertUnorderedList");
    }
    done();
  };

  const numbered = () => {
    const el = ref.current;
    el.focus();
    const lis = selectedLis(el);
    const isNum = lis.length > 0 && lis.every((li) => li.parentElement?.tagName === "OL" && !li.hasAttribute("data-d"));
    if (isNum) leaveList();
    else {
      lis.forEach((li) => li.removeAttribute("data-d"));
      if (lis.some((li) => li.parentElement?.tagName === "UL") || !lis.length) document.execCommand("insertOrderedList");
    }
    done();
  };

  const checklist = () => {
    const el = ref.current;
    el.focus();
    let lis = selectedLis(el);
    if (!lis.length) {
      document.execCommand("insertUnorderedList"); // a plain line first becomes a list item
      lis = selectedLis(el);
    }
    const allBoxes = lis.length > 0 && lis.every((li) => li.hasAttribute("data-d"));
    if (allBoxes) {
      lis.forEach((li) => li.removeAttribute("data-d"));
      leaveList(); // the boxes go and the line is normal text again
    } else {
      lis.forEach((li) => li.setAttribute("data-d", li.getAttribute("data-d") || "0"));
    }
    done();
  };

  // Click on a checklist box (the left edge of an item) to tick it.
  const onClick = (e) => {
    const li = e.target;
    if (li.tagName === "LI" && li.hasAttribute("data-d") && e.nativeEvent.offsetX < 28) {
      li.setAttribute("data-d", li.getAttribute("data-d") === "1" ? "0" : "1");
      emit();
    }
  };

  const onKeyDown = (e) => {
    if (e.key === "Enter") {
      // A bullet or checkbox belongs to the line it was put on: Enter starts the next line as normal text.
      // (Numbered lists keep counting, and Enter on an empty item still just ends the list.)
      setTimeout(() => {
        const { li, ul } = here(ref.current, window.getSelection());
        if (li && ul?.tagName === "UL" && !li.textContent.trim()) {
          const prev = li.previousElementSibling;
          if (prev && prev.textContent.trim()) leaveList();
        }
        emit();
      }, 0);
    }
  };

  // Pasted text goes in as plain text, so no outside styles or colours come with it.
  const onPaste = (e) => {
    e.preventDefault();
    document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
  };

  return (
    <div className="rounded-xl border border-line bg-canvas/60 transition focus-within:border-brand focus-within:bg-surface focus-within:ring-4 focus-within:ring-brand/10">
      <div className="flex flex-wrap items-center gap-0.5 border-b border-line px-1.5 py-1" role="toolbar" aria-label="Agenda formatting">
        <Btn label="Bullet list" onClick={bullet} active={on.bullet}><span aria-hidden="true">•</span> Bullet</Btn>
        <Btn label="Numbered list" onClick={numbered} active={on.num}><span aria-hidden="true">1.</span> Numbered</Btn>
        <Btn label="Checklist" onClick={checklist} active={on.check}><span aria-hidden="true">☑</span> Checklist</Btn>
        <span className="mx-1 h-5 w-px bg-line" aria-hidden="true" />
        <Btn label="Bold (Ctrl+B)" onClick={() => style("bold", "b")} active={on.bold}><b>B</b></Btn>
        <Btn label="Italic (Ctrl+I)" onClick={() => style("italic", "i")} active={on.italic}><i className="font-serif">I</i></Btn>
      </div>
      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label="Agenda"
        data-placeholder={"Write the agenda here. Use the buttons above for a numbered list, bullets or a checklist."}
        onInput={emit}
        onKeyDown={onKeyDown}
        onKeyUp={refreshState}
        onClick={onClick}
        onPaste={onPaste}
        onBlur={emit}
        className="agenda-ed min-h-[9rem] px-3.5 py-2.5 text-sm leading-relaxed text-ink outline-none"
      />
    </div>
  );
}
