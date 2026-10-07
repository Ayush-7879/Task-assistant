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
  const n = sel?.anchorNode;
  if (!n || !root.contains(n)) return {};
  const el = n.nodeType === 1 ? n : n.parentElement;
  return { li: el?.closest("li") || null, ul: el?.closest("ul, ol") || null };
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
    const { ul } = here(el, sel);
    const q = (c) => {
      try { return document.queryCommandState(c); } catch { return false; }
    };
    setOn({
      bold: q("bold"),
      italic: q("italic"),
      bullet: ul?.tagName === "UL" && !ul.classList.contains("chk"),
      num: ul?.tagName === "OL",
      check: ul?.tagName === "UL" && ul.classList.contains("chk"),
    });
  }, []);

  useEffect(() => {
    document.addEventListener("selectionchange", refreshState);
    return () => document.removeEventListener("selectionchange", refreshState);
  }, [refreshState]);

  const run = (cmd) => {
    ref.current?.focus();
    document.execCommand(cmd, false, null);
    emit();
    refreshState();
  };

  const bullet = () => {
    const { ul } = here(ref.current, window.getSelection());
    ref.current.focus();
    if (ul?.classList.contains("chk")) ul.classList.remove("chk"); // a checklist becomes a plain bullet list
    else document.execCommand("insertUnorderedList");
    emit();
    refreshState();
  };

  const checklist = () => {
    const el = ref.current;
    el.focus();
    let { ul } = here(el, window.getSelection());
    if (ul?.tagName === "UL" && ul.classList.contains("chk")) {
      document.execCommand("insertUnorderedList"); // already a checklist: turn it off
    } else {
      if (!ul || ul.tagName !== "UL") {
        document.execCommand("insertUnorderedList");
        ul = here(el, window.getSelection()).ul;
      }
      if (ul) {
        ul.classList.add("chk");
        ul.querySelectorAll(":scope > li").forEach((li) => li.getAttribute("data-d") || li.setAttribute("data-d", "0"));
      }
    }
    emit();
    refreshState();
  };

  // Sub-point: one step in. A plain line first becomes a bullet.
  const subPoint = () => {
    const el = ref.current;
    el.focus();
    if (!here(el, window.getSelection()).li) document.execCommand("insertUnorderedList");
    document.execCommand("indent");
    emit();
    refreshState();
  };

  // Click on a checklist box (the left edge of an item) to tick it.
  const onClick = (e) => {
    const li = e.target;
    if (li.tagName === "LI" && li.parentElement?.classList.contains("chk") && e.nativeEvent.offsetX < 28) {
      li.setAttribute("data-d", li.getAttribute("data-d") === "1" ? "0" : "1");
      emit();
    }
  };

  const onKeyDown = (e) => {
    if (e.key === "Tab") {
      e.preventDefault();
      if (e.shiftKey) run("outdent");
      else subPoint();
    } else if (e.key === "Enter") {
      // The new checklist item starts un-ticked.
      setTimeout(() => {
        const { li, ul } = here(ref.current, window.getSelection());
        if (li && ul?.classList.contains("chk")) li.setAttribute("data-d", "0");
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
        <Btn label="Numbered list" onClick={() => run("insertOrderedList")} active={on.num}><span aria-hidden="true">1.</span> Numbered</Btn>
        <Btn label="Checklist" onClick={checklist} active={on.check}><span aria-hidden="true">☑</span> Checklist</Btn>
        <span className="mx-1 h-5 w-px bg-line" aria-hidden="true" />
        <Btn label="Sub-point (Tab)" title="Sub-point (Tab). Shift+Tab to undo" onClick={subPoint}><span aria-hidden="true">↳</span> Sub-point</Btn>
        <Btn label="Bold (Ctrl+B)" onClick={() => run("bold")} active={on.bold}><b>B</b></Btn>
        <Btn label="Italic (Ctrl+I)" onClick={() => run("italic")} active={on.italic}><i className="font-serif">I</i></Btn>
      </div>
      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label="Agenda"
        data-placeholder={"Write the agenda here. Use the buttons above for a numbered list, bullets, sub-points or a checklist."}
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
