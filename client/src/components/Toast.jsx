import { useEffect } from "react";
import { formatDue } from "../utils/dates.js";

// Confirmation after the AI saves a task, with Undo and Edit. Disappears after 8 seconds.
// On phones it sits above the bottom tab bar.
export default function Toast({ task, onUndo, onEdit, onClose }) {
  useEffect(() => {
    const t = setTimeout(onClose, 8000);
    return () => clearTimeout(t);
  }, [task.id, onClose]);

  return (
    <div
      role="status"
      className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 rounded-xl bg-brand p-4 text-on-brand shadow-xl md:bottom-4"
    >
      <p className="text-sm font-medium">Task added: {task.title}</p>
      <p className="mt-0.5 text-xs text-on-brand/70">
        {formatDue(task.dueAt)}
        {task.category ? ` - ${task.category.name}` : ""} - {task.priority} priority
      </p>
      <div className="mt-3 flex gap-2 text-sm">
        <button onClick={onEdit} className="min-h-10 rounded-md bg-on-ink/10 px-4 hover:bg-on-ink/20">Edit</button>
        <button onClick={onUndo} className="min-h-10 rounded-md bg-on-ink/10 px-4 hover:bg-on-ink/20">Undo</button>
        <button onClick={onClose} className="ml-auto min-h-10 rounded-md px-3 text-on-brand/70 hover:text-on-brand">Dismiss</button>
      </div>
    </div>
  );
}
