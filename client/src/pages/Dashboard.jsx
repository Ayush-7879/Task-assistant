import { useCallback, useEffect, useState } from "react";
import api, { errorMessage } from "../api/axios.js";
import { useOnTasksChanged } from "../pwa.js";

const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

function Stat({ label, value, hint, tone }) {
  return (
    <div className="rounded-xl border border-line bg-surface shadow-sm p-4 shadow-sm">
      <span className="mb-2 block h-0.5 w-6 rounded-full bg-gold" aria-hidden="true" />
      <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
      <p className={`mt-1 font-display text-3xl font-semibold ${tone || "text-ink"}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

function Card({ title, children }) {
  return (
    <section className="rounded-xl border border-line bg-surface shadow-sm p-4">
      <h2 className="text-sm font-semibold text-ink">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

// Horizontal bar list, used for priority and category breakdowns.
function Bars({ rows, empty }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (rows.every((r) => r.value === 0)) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.label} className="text-sm">
          <div className="flex justify-between">
            <span className="text-ink">{r.label}</span>
            <span className="text-muted">{r.value}</span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-canvas">
            <div className="h-2 rounded-full" style={{ width: `${(r.value / max) * 100}%`, background: r.color }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

// Grouped bars: created (grey) vs completed (brand) for each day.
function TrendChart({ data }) {
  const W = 640, H = 180, padL = 24, padB = 22, padT = 8;
  const max = Math.max(1, ...data.flatMap((d) => [d.created, d.completed]));
  const slot = (W - padL) / data.length;
  const bw = Math.max(3, slot / 2 - 2);
  const y = (v) => padT + (H - padT - padB) * (1 - v / max);
  const label = (iso) => iso.slice(8) + "/" + iso.slice(5, 7);
  const total = data.reduce((s, d) => s + d.completed + d.created, 0);

  if (total === 0) return <p className="text-sm text-muted">No activity in this period yet.</p>;

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Tasks created and completed per day">
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={padL} x2={W} y1={y(max * f)} y2={y(max * f)} stroke="var(--color-line)" />
            <text x={0} y={y(max * f) + 4} fontSize="10" fill="var(--color-muted)">{Math.round(max * f)}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = padL + i * slot + slot / 2;
          return (
            <g key={d.date}>
              <rect x={x - bw - 1} y={y(d.created)} width={bw} height={H - padB - y(d.created)} rx="2" fill="var(--color-line-strong)">
                <title>{`${d.date}: ${d.created} created`}</title>
              </rect>
              <rect x={x + 1} y={y(d.completed)} width={bw} height={H - padB - y(d.completed)} rx="2" fill="var(--color-brand)">
                <title>{`${d.date}: ${d.completed} completed`}</title>
              </rect>
              {(i % Math.ceil(data.length / 7) === 0 || i === data.length - 1) && (
                <text x={x} y={H - 6} fontSize="10" textAnchor="middle" fill="var(--color-muted)">{label(d.date)}</text>
              )}
            </g>
          );
        })}
      </svg>
      <div className="mt-2 flex gap-4 text-xs text-muted">
        <span className="flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-sm" style={{ background: "var(--color-line-strong)" }} /> Created</span>
        <span className="flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-sm bg-brand" /> Completed</span>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const [stats, setStats] = useState(null);
  const [trend, setTrend] = useState(null);
  const [cats, setCats] = useState(null);
  const [days, setDays] = useState(14);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const [o, t, c] = await Promise.all([
        api.get("/stats/overview", { params: { tz } }),
        api.get("/stats/trend", { params: { tz, days } }),
        api.get("/stats/by-category"),
      ]);
      setStats(o.data);
      setTrend(t.data);
      setCats(c.data);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [days]);

  useEffect(() => { load(); }, [load]);
  useOnTasksChanged(load);

  const loading = !stats && !error;

  return (
    <div>
      <main className="mx-auto max-w-7xl px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
        <h1 className="text-xl font-semibold text-ink sm:text-2xl">Dashboard</h1>

        {error && (
          <p role="alert" className="mt-4 flex items-center justify-between rounded-lg bg-high-soft px-3 py-2 text-sm text-high">
            {error}
            <button onClick={load} className="min-h-10 px-2 font-medium underline">Retry</button>
          </p>
        )}
        {loading && <p className="py-10 text-center text-muted">Loading your stats...</p>}

        {stats && (
          <>
            {stats.total === 0 && (
              <p className="mt-4 rounded-xl border border-dashed border-line py-6 text-center text-sm text-muted">
                No tasks yet. Add a few and your stats will appear here.
              </p>
            )}

            <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="Done today" value={stats.completed.today} hint={`${stats.completed.week} this week · ${stats.completed.month} this month`} />
              <Stat label="Due today" value={stats.dueToday} hint="Still open" />
              <Stat label="Overdue" value={stats.overdue} tone={stats.overdue > 0 ? "text-high" : undefined} hint={stats.overdue > 0 ? "Needs attention" : "All caught up"} />
              <Stat
                label="Streak"
                value={`${stats.streak} ${stats.streak === 1 ? "day" : "days"}`}
                hint="Days in a row with a task done"
              />
            </div>

            <div className="mt-3 grid gap-3 lg:grid-cols-3">
              <div className="lg:col-span-2">
                <Card title="Created vs completed">
                  <div className="mb-2 flex gap-1">
                    {[7, 14, 30].map((n) => (
                      <button
                        key={n}
                        onClick={() => setDays(n)}
                        className={`min-h-9 rounded-md px-3 py-1 text-xs ${days === n ? "bg-brand text-on-brand" : "border border-line text-muted hover:bg-canvas"}`}
                      >
                        {n} days
                      </button>
                    ))}
                  </div>
                  {trend && <TrendChart data={trend} />}
                </Card>
              </div>

              <Card title="On-time completion">
                {stats.onTimeRate === null ? (
                  <p className="text-sm text-muted">Complete tasks that have a due date to see this.</p>
                ) : (
                  <>
                    <p className="text-4xl font-semibold text-brand">{stats.onTimeRate}%</p>
                    <p className="mt-1 text-xs text-muted">
                      of {stats.onTimeSample} due-dated tasks finished on time in the last 90 days
                    </p>
                  </>
                )}
              </Card>

              <Card title="Open tasks by priority">
                <Bars
                  empty="No open tasks."
                  rows={[
                    { label: "High", value: stats.priority.high, color: "var(--color-high)" },
                    { label: "Medium", value: stats.priority.medium, color: "var(--color-medium)" },
                    { label: "Low", value: stats.priority.low, color: "var(--color-low)" },
                  ]}
                />
              </Card>

              <Card title="Status">
                <Bars
                  empty="No tasks."
                  rows={[
                    { label: "Pending", value: stats.status.pending, color: "var(--color-medium)" },
                    { label: "In progress", value: stats.status.in_progress, color: "var(--color-brand)" },
                    { label: "Completed", value: stats.status.completed, color: "var(--color-low)" },
                  ]}
                />
              </Card>

              <Card title="By category">
                <Bars
                  empty="No tasks."
                  rows={(cats || []).map((c) => ({ label: c.name, value: c.count, color: c.color || "var(--color-brand)" }))}
                />
              </Card>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
