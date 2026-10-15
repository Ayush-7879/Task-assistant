import { useState } from "react";
import Modal from "./Modal.jsx";
import api, { errorMessage } from "../api/axios.js";

const COLORS = ["#FCA311", "#14213D", "#8A5A83", "#3D7A5F", "#B23A48", "#5B677A"];

export default function CategoryManager({ categories, onChanged, onClose }) {
  const [name, setName] = useState("");
  const [color, setColor] = useState(COLORS[0]);
  const [error, setError] = useState("");

  const add = async (e) => {
    e.preventDefault();
    setError("");
    try {
      await api.post("/categories", { name, color });
      setName("");
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const remove = async (c) => {
    setError("");
    try {
      await api.delete(`/categories/${c.id}`);
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Modal title="Categories" onClose={onClose}>
      {error && <p role="alert" className="mb-3 rounded-lg bg-high-soft px-3 py-2 text-sm text-high">{error}</p>}

      <ul className="mb-4 divide-y divide-line rounded-lg border border-line">
        {categories.length === 0 && <li className="px-3 py-3 text-sm text-muted">No categories yet.</li>}
        {categories.map((c) => (
          <li key={c.id} className="flex items-center justify-between px-3 py-2 text-sm">
            <span className="inline-flex items-center gap-2">
              <span className="h-3 w-3 rounded-full" style={{ background: c.color }} />
              {c.name}
            </span>
            <button onClick={() => remove(c)} className="rounded-md px-2 py-1 text-muted hover:bg-high-soft hover:text-high">
              Remove
            </button>
          </li>
        ))}
      </ul>

      <form onSubmit={add} className="space-y-3">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New category name"
          maxLength={50}
          required
          className="w-full rounded-lg border border-line px-3 py-2 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
        />
        <div className="flex items-center justify-between">
          <div className="flex gap-2" role="radiogroup" aria-label="Color">
            {COLORS.map((c) => (
              <button
                type="button"
                key={c}
                onClick={() => setColor(c)}
                aria-label={`Color ${c}`}
                aria-checked={color === c}
                role="radio"
                className={`h-6 w-6 rounded-full ring-offset-2 ${color === c ? "ring-2 ring-ink" : ""}`}
                style={{ background: c }}
              />
            ))}
          </div>
          <button type="submit" className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-on-brand hover:bg-brand-dark">
            Add category
          </button>
        </div>
      </form>
    </Modal>
  );
}
