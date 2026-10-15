import { Link } from "react-router-dom";
import Logo from "./Logo.jsx";
import { LightSpeed } from "./ui/light-speed.jsx";

// Shared layout for the login and register pages. With "warp" it sits on the light-speed tunnel (used by Log in).
export default function AuthForm({ title, fields, values, onChange, onSubmit, error, busy, submitLabel, footer, warp = false }) {
  return (
    <main
      className={`relative flex min-h-dvh items-center justify-center p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-[calc(1rem+env(safe-area-inset-top))] ${
        warp ? "overflow-hidden bg-[#04100d]" : ""
      }`}
    >
      {warp && (
        <div className="absolute inset-0">
          <LightSpeed />
        </div>
      )}
      <div className="fade-up relative w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <Logo size={52} />
          <p className={`mt-4 font-display text-2xl font-semibold tracking-tight ${warp ? "text-white" : "text-ink"}`}>ITG Assistant</p>
          <span className="mt-2 h-0.5 w-10 rounded-full bg-gold" aria-hidden="true" />
          <p className={`mt-3 text-sm ${warp ? "text-emerald-100/80" : "text-muted"}`}>Your calm, intelligent companion for the day.</p>
        </div>

        <form onSubmit={onSubmit} className="space-y-4 rounded-2xl border border-line bg-surface/90 p-6 shadow-xl backdrop-blur sm:p-7">
          <h1 className="text-2xl font-semibold text-ink">{title}</h1>

          {error && (
            <p role="alert" className="rounded-lg bg-high-soft px-3 py-2 text-sm text-high">
              {error}
            </p>
          )}

          {fields.map((f) => (
            <label key={f.name} className="block text-sm font-medium text-ink">
              {f.label}
              <input
                className="mt-1 min-h-11 w-full rounded-lg border border-line bg-canvas px-3 py-2 text-ink placeholder:text-muted focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/30"
                name={f.name}
                type={f.type || "text"}
                autoComplete={f.autoComplete}
                value={values[f.name]}
                onChange={onChange}
                required
                minLength={f.minLength}
              />
            </label>
          ))}

          <button
            type="submit"
            disabled={busy}
            className="min-h-11 w-full rounded-lg bg-brand py-2.5 font-medium text-on-brand shadow-md transition hover:bg-brand-dark disabled:opacity-60"
          >
            {busy ? "Please wait..." : submitLabel}
          </button>

          <p className="text-center text-sm text-muted">
            {footer.text} <Link className="font-medium text-brand hover:underline" to={footer.to}>{footer.link}</Link>
          </p>
        </form>
      </div>
    </main>
  );
}
