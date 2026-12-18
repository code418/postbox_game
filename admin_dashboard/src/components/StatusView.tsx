import type { ReactNode } from "react";
import { api } from "../api.ts";
import { useResource } from "../hooks.ts";
import { cypherName } from "../monarchs.ts";
import { dateTime, relativeTime } from "../format.ts";
import { dayMonth, londonDay, unpackedNextStep } from "../status.ts";

function OnOff({ on, onText = "On", offText = "Off", warnWhenOn = false }: { on: boolean | null; onText?: string; offText?: string; warnWhenOn?: boolean }) {
  if (on === null) return <span className="badge">Unknown</span>;
  return <span className={`badge ${on ? (warnWhenOn ? "badge-red" : "badge-green") : ""}`}>{on ? onText : offText}</span>;
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="panel status-card">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

/** Read-only: the switches and jobs an admin usually checks in three consoles. */
export function StatusView() {
  const status = useResource("status", api.status);
  const s = status.data;
  return (
    <main className="pane pane-wide" aria-labelledby="status-h">
      <div className="view-head">
        <h1 id="status-h">Status</h1>
        <button type="button" className="quiet" onClick={status.reload} disabled={status.loading}>
          {status.loading ? "Refreshing" : "Refresh"}
        </button>
        {s && <span className="muted small">As of {dateTime(s.generatedAtMs)}. Read-only: change these in the Firebase console.</span>}
      </div>
      {status.error && <p className="error-line" role="alert">{status.error.message}</p>}
      {s?.clientTemplateError && <p className="error-line">Couldn't read the client Remote Config template: {s.clientTemplateError}</p>}
      {!s && !status.error && <p className="muted">Loading.</p>}
      {s && (
        <div className="status-grid">
          <Card title="Maintenance mode">
            <dl className="facts compact">
              <dt>Client template</dt>
              <dd><OnOff on={s.maintenance.client} warnWhenOn /> <span className="muted small">What the app's MaintenanceGuard reads: it blocks claims.</span></dd>
              <dt>Server template</dt>
              <dd><OnOff on={s.maintenance.server} warnWhenOn /> <span className="muted small">Read by the offline-claim flush and this dashboard.</span></dd>
            </dl>
          </Card>

          <Card title={`Your Postboxes Unpacked ${s.unpacked.year}`}>
            <p className="status-next">{unpackedNextStep(s.unpacked, londonDay(s.generatedAtMs))}</p>
            <dl className="facts compact">
              <dt>Window</dt>
              <dd>
                {dayMonth(s.unpacked.availableFrom)} to {dayMonth(s.unpacked.availableUntil)} <OnOff on={s.unpacked.open} onText="Open" offText="Closed" />
              </dd>
              <dt>Build</dt>
              <dd>
                {s.unpacked.built
                  ? <>Through {s.unpacked.built.throughDate ? dayMonth(s.unpacked.built.throughDate) : "unknown"}, built {s.unpacked.built.generatedAtMs ? relativeTime(s.unpacked.built.generatedAtMs) : "at an unknown time"}: {s.unpacked.built.players ?? "?"} players, {s.unpacked.built.totalClaims ?? "?"} claims</>
                  : "Not built"}
              </dd>
              <dt><code>unpacked_enabled</code></dt>
              <dd><OnOff on={s.unpacked.enabledFlag} /> <span className="muted small">Shows the recap in the app.</span></dd>
              <dt><code>unpacked_notify_enabled</code></dt>
              <dd><OnOff on={s.unpacked.notifyFlag} /> <span className="muted small">Lets the 10:00 launch push go.</span></dd>
              <dt>Launch push</dt>
              <dd>{s.unpacked.launchPushSent ? "Sent" : "Not sent"}</dd>
            </dl>
          </Card>

          <Card title="Scoring">
            <p className="muted small">
              {s.scoring.pointsOverrideActive
                ? "Points come from the server Remote Config template."
                : "No server template, so the functions score with the built-in points below."}
            </p>
            <dl className="facts compact">
              <dt>Claim radius</dt>
              <dd>{s.scoring.claimRadiusMeters} m</dd>
              <dt>Points</dt>
              <dd>
                <table className="points-table">
                  <tbody>
                    {s.scoring.points.map((p) => (
                      <tr key={p.key}>
                        <th scope="row">{cypherName(p.key)}</th>
                        <td className="num">{p.points}</td>
                      </tr>
                    ))}
                    <tr>
                      <th scope="row">Plain</th>
                      <td className="num">{s.scoring.plainPoints}</td>
                    </tr>
                  </tbody>
                </table>
              </dd>
            </dl>
          </Card>

          <Card title="Offline claims">
            <dl className="facts compact">
              <dt>Kill switch</dt>
              <dd><OnOff on={s.offline.killed} onText="Killed" offText="Off" warnWhenOn /></dd>
              <dt>Grace</dt>
              <dd>{s.offline.graceHours} hours to sync a capture</dd>
              <dt>Daily cap</dt>
              <dd>{s.offline.maxPerDay} offline claims a day</dd>
            </dl>
          </Card>

          <Card title="Reports">
            <dl className="facts compact">
              <dt>Live listener</dt>
              <dd><OnOff on={s.reports.listenerUp} onText="Up" offText="Down, reconnecting" /></dd>
              <dt>Waiting</dt>
              <dd>
                {s.reports.pending}
                {s.reports.oldestPendingMs !== null && s.reports.pending > 0 && <span className="muted small">, oldest came in {relativeTime(s.reports.oldestPendingMs)}</span>}
              </dd>
              <dt>Reviewed today</dt>
              <dd>{s.reports.reviewedToday}</dd>
            </dl>
          </Card>
        </div>
      )}
    </main>
  );
}
