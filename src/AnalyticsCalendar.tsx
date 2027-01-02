import { useState } from "react";
import { dayStats, formatStudy, fromKey, heatLevel, monthCells, monthRange, statusLabel, summarise, weekOf, type Entry } from "./analytics";
import "./AnalyticsCalendar.css";

export type CloudState = "local" | "loading" | "synced" | "unavailable";
type Props = { tasksByDate: Record<string, string[]>; entries: Entry[]; today: string; activeId: string | null; ready: boolean; cloud: CloudState };

const time = (value: string) => new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const longDate = (key: string) => fromKey(key).toLocaleDateString([], { weekday: "long", month: "long", day: "numeric", year: "numeric" });

function Summary({ title, data }: { title: string; data: ReturnType<typeof summarise> }) {
  return <section className="cal-summary">
    <h3>{title}</h3>
    <dl>
      <div><dt>Total study</dt><dd>{formatStudy(data.total)}</dd></div>
      <div><dt>Completed sessions</dt><dd>{data.completed} of {data.sessions}</dd></div>
      <div><dt>Daily average</dt><dd>{formatStudy(data.average)}</dd></div>
      <div><dt>Best day</dt><dd>{data.best ? `${fromKey(data.best.date).toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" })} · ${formatStudy(data.best.seconds)}` : "None yet"}</dd></div>
    </dl>
  </section>;
}

export default function AnalyticsCalendar({ tasksByDate, entries, today, activeId, ready, cloud }: Props) {
  const [month, setMonth] = useState(() => today.slice(0, 7));
  const [selected, setSelected] = useState(today);
  const year = Number(month.slice(0, 4)), monthIndex = Number(month.slice(5, 7)) - 1;
  const days = dayStats(entries);
  const loading = !ready || cloud === "loading";
  const dayList = entries.filter(e => e.date === selected && e.seconds > 0).sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt)));
  const move = (by: number) => {
    const next = new Date(year, monthIndex + by, 1);
    setMonth(`${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`);
  };

  return <div className="feature-card glass cal">
    <div className="cal-head">
      <h2 aria-live="polite">{new Date(year, monthIndex, 1).toLocaleDateString([], { month: "long", year: "numeric" })}</h2>
      <div>
        <button type="button" onClick={() => move(-1)} aria-label="Previous month">‹</button>
        <button type="button" onClick={() => { setMonth(today.slice(0, 7)); setSelected(today); }}>Today</button>
        <button type="button" onClick={() => move(1)} aria-label="Next month">›</button>
      </div>
    </div>
    {loading && <p className="cal-note" role="status">Loading your records. Days may be incomplete.</p>}
    {cloud === "unavailable" && <p className="cal-note" role="status">Cloud sessions could not be loaded. Showing this device's records only.</p>}
    {cloud === "local" && <p className="cal-note">Showing this device's records. Sign in to include other devices.</p>}

    <div className="cal-grid">
      {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(name => <span key={name} className="cal-weekday">{name}</span>)}
      {monthCells(year, monthIndex).map((key, index) => {
        if (!key) return <span key={"pad" + index} />;
        const stats = days.get(key);
        const pending = loading && !stats && key <= today;
        const description = pending ? "still loading" : stats ? `${formatStudy(stats.seconds)} studied, ${stats.completed} completed sessions` : key > today ? "in the future" : "no study recorded";
        return <button type="button" key={key} onClick={() => setSelected(key)} aria-pressed={key === selected} aria-current={key === today ? "date" : undefined}
          aria-label={`${longDate(key)}: ${description}`}
          className={["cal-day", `heat-${heatLevel(stats?.seconds ?? 0)}`, key === today ? "is-today" : "", key === selected ? "is-selected" : "", key > today ? "is-future" : ""].join(" ")}>
          <span>{Number(key.slice(8))}</span>
          {stats ? <><b>{formatStudy(stats.seconds)}</b><small>{stats.completed ? `✓ ${stats.completed}` : ""}</small></> : pending ? <b>…</b> : null}
        </button>;
      })}
    </div>
    <p className="cal-legend">Heat: <i className="heat-1" /> under 1h <i className="heat-2" /> 1h+ <i className="heat-3" /> 2h+ <i className="heat-4" /> 4h+</p>

    <div className="cal-summaries">
      <Summary title={`Week of ${fromKey(weekOf(selected)[0]).toLocaleDateString([], { day: "numeric", month: "short" })}`} data={summarise(days, weekOf(selected), today)} />
      <Summary title={new Date(year, monthIndex, 1).toLocaleDateString([], { month: "long" })} data={summarise(days, monthRange(year, monthIndex), today)} />
    </div>

    <section className="cal-detail">
      <h3>{longDate(selected)}</h3>
      {dayList.length === 0
        ? <p className="empty-state">{loading ? "Still loading records for this day." : selected > today ? "This day has not happened yet." : "No study recorded on this day."}</p>
        : <ul>{dayList.map((entry, i) => <li key={entry.id + i}>
            <span>{entry.legacy ? (entry.startedAt ? `${time(entry.startedAt)} – end not recorded` : "Time not recorded") : `${time(entry.startedAt)} – ${entry.live ? "now" : time(entry.endedAt)}`}</span>
            <b>{formatStudy(entry.seconds)}</b>
            <span>{entry.mode}</span>
            <small>{statusLabel(entry, activeId)}</small>
          </li>)}</ul>}
      {tasksByDate[selected]?.length ? <>
        <h3>Completed tasks</h3>
        <ul className="cal-tasks">{tasksByDate[selected].map(task => <li key={task}>✓ {task}</li>)}</ul>
      </> : null}
    </section>
  </div>;
}
