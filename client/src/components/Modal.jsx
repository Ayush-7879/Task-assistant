import { useEffect } from "react";

// Centered dialog on desktop, bottom sheet on phones.
export default function Modal({ title, onClose, children, wide = false }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Keep the page behind the sheet from scrolling.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-0 sm:items-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`sheet-in max-h-[92dvh] w-full ${wide ? "max-w-2xl" : "max-w-lg"} overflow-y-auto overscroll-contain rounded-t-2xl bg-surface px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-2 shadow-xl ring-1 ring-line sm:rounded-2xl sm:p-6`}
      >
        <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-line sm:hidden" aria-hidden="true" />
        <div className="sticky top-0 z-10 -mx-5 mb-3 flex items-center justify-between bg-surface px-5 py-2 sm:static sm:mx-0 sm:mb-4 sm:p-0">
          <h2 className="font-display text-xl font-semibold tracking-tight text-ink">{title}</h2>
          <button onClick={onClose} className="min-h-10 rounded-md px-3 text-sm text-muted hover:bg-canvas hover:text-ink sm:min-h-0 sm:px-2 sm:py-1">
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
