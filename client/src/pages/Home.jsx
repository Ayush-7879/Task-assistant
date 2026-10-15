import { useCallback, useEffect, useMemo, useState } from "react";
import api, { errorMessage } from "../api/axios.js";
import TaskCard from "../components/TaskCard.jsx";
import TaskForm from "../components/TaskForm.jsx";
import CategoryManager from "../components/CategoryManager.jsx";
import QuickAdd from "../components/QuickAdd.jsx";
import AiPanel from "../components/AiPanel.jsx";
import BreakdownModal from "../components/BreakdownModal.jsx";
import ExportModal from "../components/ExportModal.jsx";
import Toast from "../components/Toast.jsx";
import { Confirm } from "../components/team/dialogs.jsx";
import { useOnTasksChanged } from "../pwa.js";

const select =
  "min-h-11 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 sm:min-h-0";

const chipBtn =
  "shrink-0 rounded-full border border-line bg-surface px-4 py-2 text-sm hover:bg-canvas sm:rounded-lg sm:px-3";

// Quick filters: Pending and Completed set the status; Today and Upcoming filter by due date.
const QUICK = [
  { id: "all", label: "All" },
  { id: "pending", label: "Pending" },
  { id: "completed", label: "Completed" },
  { id: "today", label: "Today" },
  { id: "upcoming", label: "Upcoming" },
];

// Due-date range for Today and Upcoming, in the browser's local time.
function whenRange(when) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const tomorrow = new Date(start);
  tomorrow.setDate(start.getDate() + 1);
  if (when === "today") return { from: start.toISOString(), to: new Date(tomorrow.getTime() - 1).toISOString() };
  return { from: tomorrow.toISOString() }; // upcoming: from tomorrow onwards
}

// The task screen. The top bar and navigation come from AppShell.
export default function Home() {
  const [tasks, setTasks] = useState(null);
  const [categories, setCategories] = useState([]);
  const [error, setError] = useState("");
  const [filters, setFilters] = useState({ q: "", status: "", priority: "", category: "", when: "" });
  const [query, setQuery] = useState(""); // debounced search text
  const [showFilters, setShowFilters] = useState(false); // phones only; always visible from sm up
  const [editing, setEditing] = useState(null); // task object, or {} for a new task
  const [showCategories, setShowCategories] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [showAi, setShowAi] = useState(false);
  const [breakdownTask, setBreakdownTask] = useState(null);
  const [notice, setNotice] = useState("");
  const [added, setAdded] = useState(null); // task the AI just saved
  const [deleting, setDeleting] = useState(null); // task waiting for the "Yes, delete" answer
  const [deleteBusy, setDeleteBusy] = useState(false);
  // Bulk selection: ids of the ticked tasks. Only tasks that are in the list right now can stay ticked,
  // so "Select All" always means the tasks that match the current filters and search.
  const [selected, setSelected] = useState(() => new Set());
  const [selectMode, setSelectMode] = useState(false); // while on, each task shows a select box instead of its done box
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkDelete, setBulkDelete] = useState(false);
  const [success, setSuccess] = useState("");
  const visibleIds = useMemo(() => (tasks || []).map((t) => t.id), [tasks]);
  const selectedIds = useMemo(() => visibleIds.filter((id) => selected.has(id)), [visibleIds, selected]);

  useEffect(() => {
    setSelected((s) => {
      const keep = visibleIds.filter((id) => s.has(id));
      return keep.length === s.size ? s : new Set(keep);
    });
  }, [visibleIds]);
  useEffect(() => {
    if (!success) return undefined;
    const t = setTimeout(() => setSuccess(""), 5000);
    return () => clearTimeout(t);
  }, [success]);

  const toggleSelect = (id) =>
    setSelected((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const toggleAll = () => {
    setSelectMode(true);
    setSelected(selectedIds.length === visibleIds.length ? new Set() : new Set(visibleIds));
  };
  const clearSelection = () => {
    setSelected(new Set());
    setSelectMode(false);
  };

  const exported = ({ count }) => {
    setError("");
    setSuccess(`${count} ${count === 1 ? "task" : "tasks"} exported successfully.`);
  };

  // Complete / Pending / Delete for every ticked task, in one request.
  const bulk = async (action) => {
    setBulkBusy(true);
    setError("");
    try {
      const { data } = await api.post("/tasks/bulk", { action, ids: selectedIds });
      const verb = action === "delete" ? "deleted" : action === "complete" ? "marked as completed" : "marked as pending";
      const note = data.skipped ? ` ${data.skipped} project ${data.skipped === 1 ? "task was" : "tasks were"} skipped: change those on the project page.` : "";
      setSuccess(`${data.affected} ${data.affected === 1 ? "task" : "tasks"} ${verb}.${note}`);
      setBulkDelete(false);
      clearSelection();
      loadTasks();
    } catch (err) {
      setBulkDelete(false);
      setError(errorMessage(err));
    } finally {
      setBulkBusy(false);
    }
  };

  // Wait 300 ms after typing before searching.
  useEffect(() => {
    const t = setTimeout(() => setQuery(filters.q), 300);
    return () => clearTimeout(t);
  }, [filters.q]);

  const loadTasks = useCallback(async () => {
    setError("");
    try {
      const params = {};
      if (query) params.q = query;
      if (filters.status) params.status = filters.status;
      if (filters.priority) params.priority = filters.priority;
      if (filters.category) params.category = filters.category;
      if (filters.when) Object.assign(params, whenRange(filters.when));
      const { data } = await api.get("/tasks", { params });
      // Upcoming means still to do, so finished tasks are left out.
      setTasks(filters.when === "upcoming" ? data.filter((t) => t.status !== "completed") : data);
    } catch (err) {
      setError(errorMessage(err));
      setTasks((t) => t ?? []);
    }
  }, [query, filters.status, filters.priority, filters.category, filters.when]);

  const loadCategories = useCallback(async () => {
    try {
      const { data } = await api.get("/categories");
      setCategories(data);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  useEffect(() => { loadTasks(); }, [loadTasks]);
  useEffect(() => { loadCategories(); }, [loadCategories]);
  useOnTasksChanged(loadTasks); // the reminder bell completed or snoozed something

  const setFilter = (e) => setFilters({ ...filters, [e.target.name]: e.target.value });

  const activeQuick = filters.when
    ? filters.when
    : filters.status === "pending" || filters.status === "completed"
      ? filters.status
      : filters.status
        ? null // "in progress" is chosen in the Status list, so no chip is highlighted
        : "all";

  const pickQuick = (id) =>
    setFilters((f) => ({
      ...f,
      status: id === "pending" || id === "completed" ? id : "",
      when: id === "today" || id === "upcoming" ? id : "",
    }));

  const save = async (payload) => {
    try {
      if (editing?.id) await api.put(`/tasks/${editing.id}`, payload);
      else await api.post("/tasks", editing?.draft ? { ...payload, createdVia: "ai" } : payload);
    } catch (err) {
      throw new Error(errorMessage(err));
    }
    setEditing(null);
    loadTasks();
  };

  // The box on a task goes round: open -> Completed -> On hold -> Reopened (open again) -> Completed ...
  const toggle = async (task) => {
    try {
      if (task.status === "completed") {
        await api.put(`/tasks/${task.id}`, { status: "pending", heldAt: new Date().toISOString() });
        setSuccess("Task put on hold. Click the box again to reopen it.");
      } else if (task.heldAt) {
        await api.put(`/tasks/${task.id}`, { status: "pending", heldAt: null });
        setSuccess("Task reopened. Click the box to complete it.");
      } else {
        await api.patch(`/tasks/${task.id}/complete`);
      }
      loadTasks();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const toggleSubtask = async (task, index) => {
    const subtasks = task.subtasks.map((st, i) => (i === index ? { ...st, done: !st.done } : st));
    try {
      await api.put(`/tasks/${task.id}`, { subtasks });
      loadTasks();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const onDraft = (draft, clarification) => {
    setNotice(clarification || "Check the details, then save.");
    setEditing({ draft: true, ...draft });
  };

  const onCreated = (task) => {
    setAdded(task);
    loadTasks();
  };

  const undoAdded = async () => {
    try {
      await api.delete(`/tasks/${added.id}`);
      setAdded(null);
      loadTasks();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  // Delete asks first; the task is only removed after "Yes, delete".
  const remove = async (series = false) => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await api.delete(`/tasks/${deleting.id}${series ? "?series=1" : ""}`);
      setDeleting(null);
      loadTasks();
    } catch (err) {
      setDeleting(null);
      setError(errorMessage(err));
    } finally {
      setDeleteBusy(false);
    }
  };

  const activeFilters = [filters.status, filters.priority, filters.category].filter(Boolean).length;
  const filtered = Boolean(query || activeFilters || filters.when);
  const hiddenOnPhone = showFilters ? "" : "hidden sm:block";

  return (
    <div>
      <main className="mx-auto max-w-7xl px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-xl font-semibold text-ink sm:text-2xl">Your tasks</h1>
          <div className="hidden items-center gap-2 sm:flex">
            <button
              onClick={() => setShowExport(true)}
              className="rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-canvas"
            >
              Export / Share
            </button>
            <button
              onClick={() => setEditing({})}
              className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-on-brand hover:bg-brand-dark"
            >
              New task
            </button>
          </div>
        </div>

        <div className="scroll-hide -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
          <button onClick={() => setShowAi(true)} className={chipBtn}>AI insights</button>
          <button onClick={() => setShowCategories(true)} className={chipBtn}>Categories</button>
          <button onClick={() => setShowExport(true)} className={`${chipBtn} sm:hidden`}>Export / Share</button>
        </div>

        <div className="mt-3">
          <QuickAdd onDraft={onDraft} onCreated={onCreated} />
        </div>

        <div className="scroll-hide -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0" role="group" aria-label="Quick filters">
          {QUICK.map((c) => (
            <button
              key={c.id}
              onClick={() => pickQuick(c.id)}
              aria-pressed={activeQuick === c.id}
              className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-medium ${
                activeQuick === c.id ? "bg-brand text-on-brand" : "border border-line bg-surface text-muted hover:bg-canvas"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
          <input
            name="q"
            value={filters.q}
            onChange={setFilter}
            placeholder="Search tasks"
            aria-label="Search tasks"
            className={`${select} col-span-2 sm:col-span-1`}
          />
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
            className="min-h-11 rounded-lg border border-line bg-surface px-3 text-sm hover:bg-canvas sm:hidden"
          >
            Filters{activeFilters ? ` (${activeFilters})` : ""}
          </button>
          <select name="status" value={filters.status} onChange={setFilter} aria-label="Status" className={`${select} col-span-3 sm:col-span-1 ${hiddenOnPhone}`}>
            <option value="">Any status</option>
            <option value="pending">Pending</option>
            <option value="in_progress">In progress</option>
            <option value="completed">Completed</option>
          </select>
          <select name="priority" value={filters.priority} onChange={setFilter} aria-label="Priority" className={`${select} col-span-3 sm:col-span-1 ${hiddenOnPhone}`}>
            <option value="">Any priority</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          <select name="category" value={filters.category} onChange={setFilter} aria-label="Category" className={`${select} col-span-3 sm:col-span-1 ${hiddenOnPhone}`}>
            <option value="">Any category</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>

        {error && (
          <p role="alert" className="mt-4 flex items-center justify-between rounded-lg bg-high-soft px-3 py-2 text-sm text-high">
            {error}
            <button onClick={loadTasks} className="min-h-10 px-2 font-medium underline">Retry</button>
          </p>
        )}

        <div className="mt-4">
          {tasks === null && <p className="py-10 text-center text-muted">Loading tasks...</p>}

          {tasks && tasks.length === 0 && !error && (
            <div className="rounded-xl border border-dashed border-line py-12 text-center">
              <p className="font-medium text-ink">{filtered ? "No tasks match these filters" : "No tasks yet"}</p>
              <p className="mt-1 text-sm text-muted">
                {filtered ? "Try another filter, or pick All." : "Add your first task to get started."}
              </p>
            </div>
          )}

          {tasks && tasks.length > 0 && (
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
              {tasks.map((t) => (
                <TaskCard key={t.id} task={t} onToggle={toggle}
                  
                  onEdit={(t) => { setNotice(""); setEditing(t); }}
                  onDelete={setDeleting}
                  onBreakdown={setBreakdownTask}
                  onToggleSubtask={toggleSubtask}
                />
              ))}
            </ul>
          )}
        </div>
      </main>

      {/* Phones: floating add button above the tab bar */}
      <button
        onClick={() => setEditing({})}
        aria-label="New task"
        className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-linear-to-br from-gold to-brand text-on-brand shadow-lg ring-1 ring-black/5 active:opacity-90 sm:hidden"
      >
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>

      {editing && (
        <TaskForm
          task={editing.id || editing.draft ? editing : null}
          categories={categories}
          notice={editing.draft ? notice : ""}
          onSave={save}
          onClose={() => setEditing(null)}
        />
      )}
      {added && (
        <Toast
          task={added}
          onUndo={undoAdded}
          onEdit={() => { setNotice(""); setEditing(added); setAdded(null); }}
          onClose={() => setAdded(null)}
        />
      )}
      {showExport && <ExportModal onClose={() => setShowExport(false)} />}
      {showAi && <AiPanel onApplied={loadTasks} onClose={() => setShowAi(false)} />}
      {breakdownTask && (
        <BreakdownModal
          task={breakdownTask}
          onChanged={loadTasks}
          onSaved={() => { setBreakdownTask(null); loadTasks(); }}
          onClose={() => setBreakdownTask(null)}
        />
      )}
      {success && (
        <div role="status" className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 animate-[bulkIn_.2s_ease-out] items-center gap-3 rounded-xl bg-brand p-4 text-sm font-medium text-on-brand shadow-xl md:bottom-4">
          <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>
          <span className="min-w-0 flex-1">{success}</span>
          <button onClick={() => setSuccess("")} className="min-h-9 shrink-0 rounded-md px-2 text-on-brand/70 hover:text-on-brand">Dismiss</button>
        </div>
      )}
      {bulkDelete && (
        <Confirm
          title={`Delete ${selectedIds.length} ${selectedIds.length === 1 ? "task" : "tasks"}?`}
          text={`The ${selectedIds.length} selected ${selectedIds.length === 1 ? "task" : "tasks"} will be deleted. This cannot be undone.`}
          action={`Yes, delete ${selectedIds.length}`}
          busy={bulkBusy}
          onYes={() => bulk("delete")}
          onClose={() => !bulkBusy && setBulkDelete(false)}
        />
      )}
      {deleting && (
        <Confirm
          title="Delete task?"
          text={`Are you sure you want to delete "${deleting.title}"? This cannot be undone.`}
          action="Yes, delete"
          busy={deleteBusy}
          onYes={() => remove(false)}
          onClose={() => !deleteBusy && setDeleting(null)}
          extra={
            deleting.seriesId && deleting.repeat !== "none" ? (
              <button type="button" disabled={deleteBusy} onClick={() => remove(true)} className="min-h-10 w-full rounded-lg border border-high px-3 text-sm font-medium text-high hover:bg-high-soft">
                Delete this and all upcoming repeats
              </button>
            ) : null
          }
        />
      )}
      {showCategories && (
        <CategoryManager
          categories={categories}
          onChanged={() => { loadCategories(); loadTasks(); }}
          onClose={() => setShowCategories(false)}
        />
      )}
    </div>
  );
}
