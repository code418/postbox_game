import { useMemo, useState } from "react";
import { CircleMarker, MapContainer, TileLayer } from "react-leaflet";
import type { FlagDto, FlagThresholdsDto } from "../../../functions/src/_reviewTypes";
import { api } from "../api.ts";
import { useResource } from "../hooks.ts";
import { dateTime, relativeTime } from "../format.ts";
import { REASON_LABEL, aggregateFlags, filterFlags, whatIf, type FlagFilters } from "../flags.ts";
import { SearchBox } from "./Lists.tsx";
import { CopyButton } from "./Chrome.tsx";

const ROW_LIMIT = 300;
const label = (r: string) => REASON_LABEL[r] ?? r;
const SEVERITY_LABEL: Record<string, string> = { high: "High", med: "Medium", low: "Low" };

/** Each tunable signal: how it shows, and the slider for loosening it. */
const SIGNALS: Array<{ key: keyof FlagThresholdsDto; title: string; unit: string; max: number; step: number; scale?: number; fires: string }> = [
  { key: "travelSpeedMPerMin", title: "Travel speed", unit: "m/min", max: 20_000, step: 100, fires: "at or above" },
  { key: "clockSkewMs", title: "Clock skew", unit: "min", max: 60 * 60_000, step: 60_000, scale: 60_000, fires: "above" },
  { key: "coordRepeatCount", title: "Claims from one spot", unit: "claims", max: 30, step: 1, fires: "at or above" },
  { key: "deviceAccountCount", title: "Accounts on one device", unit: "accounts", max: 20, step: 1, fires: "at or above" },
];

const show = (v: number | null, scale = 1) => (v === null ? "not recorded" : String(Math.round((v / scale) * 10) / 10));

function Detail({ f, thresholds, names, onBack, onOpenPlayer }: {
  f: FlagDto;
  thresholds: FlagThresholdsDto;
  names: Readonly<Record<string, string | null>>;
  onBack: () => void;
  onOpenPlayer: (uid: string) => void;
}) {
  return (
    <div>
      <p><button type="button" className="link" onClick={onBack}>Back to the overview</button></p>
      <header className="report-head">
        <h1>{f.reasons.map(label).join(", ") || "Flag"}</h1>
        <p className="report-sub">
          {dateTime(f.createdAtMs)}, {f.uid ? <button type="button" className="link" onClick={() => onOpenPlayer(f.uid as string)}>{names[f.uid] ?? f.uid}</button> : "unknown player"}
        </p>
        <p className={`status-chip ${f.severity === "high" ? "status-rejected" : "status-pending"}`}>{SEVERITY_LABEL[f.severity ?? ""] ?? f.severity ?? "Unknown"} severity</p>
      </header>
      <table className="osm-table">
        <thead>
          <tr>
            <th scope="col">Signal</th>
            <th scope="col" className="num">Value</th>
            <th scope="col" className="num">Fires</th>
          </tr>
        </thead>
        <tbody>
          {SIGNALS.map((s) => {
            const v = f.signals[s.key];
            const breached = v !== null && (s.key === "clockSkewMs" ? v > thresholds[s.key] : v >= thresholds[s.key]);
            return (
              <tr key={s.key} className={breached ? "warn" : undefined}>
                <td>{s.title}</td>
                <td className="num">{show(v, s.scale)} {v !== null && s.unit}</td>
                <td className="num">{s.fires} {show(thresholds[s.key], s.scale)}</td>
              </tr>
            );
          })}
          <tr>
            <td>Queued before sync</td>
            <td className="num">{show(f.signals.queuedForMs, 3_600_000)} {f.signals.queuedForMs !== null && "h"}</td>
            <td className="num muted">near the grace limit</td>
          </tr>
          <tr>
            <td>Batch speed variation</td>
            <td className="num">{show(f.signals.batchSpeedCv)}</td>
            <td className="num muted">very steady batches</td>
          </tr>
        </tbody>
      </table>
      <dl className="facts">
        <dt>Claim</dt>
        <dd>{f.claimId ? <><code>{f.claimId}</code><CopyButton text={f.claimId} label="claim id" /></> : "unknown"}</dd>
        <dt>Mode</dt>
        <dd>{f.shadow ? "Shadow: recorded only, the claim stood" : "Enforced"}</dd>
        <dt>Review</dt>
        <dd>
          {f.reviewed ? <>Reviewed{f.reviewedBy && <> by <code>{f.reviewedBy}</code></>}{f.action && <>: {f.action}</>}{f.reviewNote && <>. {f.reviewNote}</>}</> : "Not reviewed (mark it in the app's Abuse review screen)"}
        </dd>
      </dl>
      {f.lat !== null && f.lng !== null && (
        <div className="map-wrap">
          <MapContainer className="map map-small" center={[f.lat, f.lng]} zoom={16} maxZoom={19} scrollWheelZoom>
            <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={19} attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' />
            <CircleMarker center={[f.lat, f.lng]} radius={8} pathOptions={{ color: "#fff", weight: 3, fillColor: "#C8102E", fillOpacity: 1 }} />
          </MapContainer>
        </div>
      )}
    </div>
  );
}

function Overview({ flags, all, thresholds, names, onOpenPlayer }: {
  flags: ReadonlyArray<FlagDto>;
  all: ReadonlyArray<FlagDto>;
  thresholds: FlagThresholdsDto;
  names: Readonly<Record<string, string | null>>;
  onOpenPlayer: (uid: string) => void;
}) {
  const agg = useMemo(() => aggregateFlags(flags), [flags]);
  const [t, setT] = useState<FlagThresholdsDto>(thresholds);
  const result = useMemo(() => whatIf(all, t), [all, t]);
  const allPlayers = useMemo(() => new Set(all.map((f) => f.uid).filter(Boolean)).size, [all]);
  const maxWeek = Math.max(1, ...agg.byWeek.map((w) => w.count));
  return (
    <div>
      <div className="view-head">
        <h1>Anti-cheat flags</h1>
        <span className="muted small">Shadow mode: flags are recorded but never block a claim. Kept for 180 days.</span>
      </div>
      <div className="status-grid">
        <section className="panel status-card">
          <h2>{agg.total} flag{agg.total === 1 ? "" : "s"} shown, {agg.unreviewed} unreviewed</h2>
          <h3>By reason</h3>
          <ul className="plain-list">
            {Object.entries(agg.byReason).sort(([, a], [, b]) => b - a).map(([r, n]) => <li key={r}>{label(r)}: {n}</li>)}
          </ul>
          <h3>By severity</h3>
          <p>{Object.entries(agg.bySeverity).map(([s, n]) => `${SEVERITY_LABEL[s] ?? s} ${n}`).join(", ") || "None"}</p>
        </section>
        <section className="panel status-card">
          <h2>By week</h2>
          {agg.byWeek.length === 0 ? <p className="muted">None.</p> : (
            <ul className="week-bars">
              {agg.byWeek.slice(-12).map((w) => (
                <li key={w.weekStart}>
                  <span className="week-label">{w.weekStart}</span>
                  <span className="week-bar" style={{ width: `${(w.count / maxWeek) * 100}%` }} />
                  <span className="num">{w.count}</span>
                </li>
              ))}
            </ul>
          )}
          <h3>Most flagged players</h3>
          <ol className="plain-list">
            {agg.topPlayers.map((p) => (
              <li key={p.uid}><button type="button" className="link" onClick={() => onOpenPlayer(p.uid)}>{names[p.uid] ?? p.uid}</button>: {p.count}</li>
            ))}
          </ol>
        </section>
        <section className="panel status-card what-if">
          <h2>What if the thresholds were looser?</h2>
          <p className="muted small">
            Flags only exist where today's thresholds were breached, so this can only show what loosening them would remove. It counts every stored flag, whatever the filters.
          </p>
          {SIGNALS.map((s) => (
            <label key={s.key} className="field">
              <span className="field-label">
                {s.title}: fires {s.fires} {show(t[s.key], s.scale)} {s.unit}
                {t[s.key] !== thresholds[s.key] && <span className="muted"> (today {show(thresholds[s.key], s.scale)})</span>}
              </span>
              <input
                type="range"
                min={thresholds[s.key]}
                max={Math.max(s.max, thresholds[s.key])}
                step={s.step}
                value={t[s.key]}
                onChange={(e) => setT({ ...t, [s.key]: Number(e.target.value) })}
              />
            </label>
          ))}
          <p className="impact-headline">
            {result.flags} of {all.length} flags, {result.players} of {allPlayers} players would still be flagged.
          </p>
          <ul className="plain-list">
            {Object.entries(result.byReason).sort(([, a], [, b]) => b - a).map(([r, n]) => <li key={r}>{label(r)}: {n}</li>)}
          </ul>
          <button type="button" className="quiet" onClick={() => setT(thresholds)}>Back to today's thresholds</button>
        </section>
      </div>
    </div>
  );
}

/** Read-only triage of the shadow-mode anti-cheat flags. */
export function FlagsView({ onOpenPlayer }: { onOpenPlayer: (uid: string) => void }) {
  const r = useResource("flags", api.flags);
  const [filters, setFilters] = useState<FlagFilters>({ reviewed: "unreviewed", severity: "all", reason: "all", player: "" });
  const [selected, setSelected] = useState<string | null>(null);
  const data = r.data;
  const shown = useMemo(() => (data ? filterFlags(data.flags, filters, data.names) : []), [data, filters]);
  const current = data?.flags.find((f) => f.id === selected) ?? null;
  const reasons = useMemo(() => [...new Set((data?.flags ?? []).flatMap((f) => f.reasons))].sort(), [data]);
  return (
    <div className="panes panes-two">
      <nav className="pane pane-list" aria-label="Flags">
        <div className="list-tools">
          <div className="seg" role="group" aria-label="Review state">
            {(["unreviewed", "reviewed", "all"] as const).map((v) => (
              <button key={v} type="button" aria-pressed={filters.reviewed === v} className={filters.reviewed === v ? "is-on" : undefined} onClick={() => setFilters({ ...filters, reviewed: v })}>
                {v === "unreviewed" ? "To review" : v === "reviewed" ? "Reviewed" : "All"}
              </button>
            ))}
          </div>
          <select value={filters.severity} onChange={(e) => setFilters({ ...filters, severity: e.target.value })} aria-label="Severity">
            <option value="all">Any severity</option>
            <option value="high">High</option>
            <option value="med">Medium</option>
            <option value="low">Low</option>
          </select>
          <select value={filters.reason} onChange={(e) => setFilters({ ...filters, reason: e.target.value })} aria-label="Reason">
            <option value="all">Any reason</option>
            {reasons.map((x) => <option key={x} value={x}>{label(x)}</option>)}
          </select>
          <SearchBox value={filters.player} onChange={(player) => setFilters({ ...filters, player })} placeholder="Player name or uid (/)" />
          <button type="button" className="quiet" onClick={r.reload} disabled={r.loading}>{r.loading ? "Loading" : "Reload"}</button>
        </div>
        {r.error && <p className="error-line">{r.error.message}</p>}
        {data && !data.listenerUp && <p className="error-line small">The flags listener is down, so this may be out of date.</p>}
        {data && <p className="list-count muted small">{shown.length} of {data.flags.length} flags{shown.length > ROW_LIMIT ? `, showing the newest ${ROW_LIMIT}` : ""}</p>}
        {data && shown.length === 0 && <p className="empty">No flags match.</p>}
        <ul className="rows">
          {shown.slice(0, ROW_LIMIT).map((f) => (
            <li key={f.id} className={`row${f.id === selected ? " is-selected" : ""}`}>
              <button type="button" className="row-main" onClick={() => setSelected(f.id)} aria-current={f.id === selected ? "true" : undefined}>
                <span className={`row-kind sev-${f.severity ?? "unknown"}`} aria-hidden="true" />
                <span className="row-text">
                  <span className="row-title">{f.reasons.map(label).join(", ") || "No reason recorded"}</span>
                  <span className="row-meta">
                    <span>{relativeTime(f.createdAtMs)}</span>
                    <span>{f.uid ? data?.names[f.uid] ?? f.uid : "unknown player"}</span>
                    {f.reviewed && <span>reviewed</span>}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <section className="pane pane-centre" aria-label="Flag">
        {!data ? (
          <p className="muted">{r.error ? "" : "Loading the flags."}</p>
        ) : current ? (
          <Detail f={current} thresholds={data.thresholds} names={data.names} onBack={() => setSelected(null)} onOpenPlayer={onOpenPlayer} />
        ) : (
          <Overview flags={shown} all={data.flags} thresholds={data.thresholds} names={data.names} onOpenPlayer={onOpenPlayer} />
        )}
      </section>
    </div>
  );
}
