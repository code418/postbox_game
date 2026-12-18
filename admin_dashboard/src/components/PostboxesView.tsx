import { useState } from "react";
import { CircleMarker, MapContainer, TileLayer } from "react-leaflet";
import type { PostboxHitDto } from "../../../functions/src/_reviewTypes";
import { api } from "../api.ts";
import { useResource } from "../hooks.ts";
import { cypherName } from "../monarchs.ts";
import { coords, dateTime, idEditorUrl, relativeTime } from "../format.ts";
import { SearchBox } from "./Lists.tsx";
import { CopyButton } from "./Chrome.tsx";

function boxLine(b: PostboxHitDto): string {
  const parts = [cypherName(b.monarch)];
  if (b.reference) parts.push(`ref ${b.reference}`);
  if (b.county) parts.push(b.county);
  return parts.join(", ");
}

function BoxLink({ box, onOpen }: { box: PostboxHitDto; onOpen: (id: string) => void }) {
  return (
    <button type="button" className="link" onClick={() => onOpen(box.id)}>
      <code>{box.id}</code>
    </button>
  );
}

function Detail({ id, onOpenPlayer, onOpenReport }: { id: string; onOpenPlayer: (uid: string) => void; onOpenReport: (reportId: string, pending: boolean) => void }) {
  const r = useResource(`postbox:${id}`, () => api.postbox(id));
  if (r.error) return <p className="error-line" role="alert">{r.error.message}</p>;
  if (!r.data) return <p className="muted">Loading the postbox.</p>;
  const { box, claims, reports } = r.data;
  const osmNode = box.overpassId;
  const editor = idEditorUrl({ overpassId: osmNode, lat: box.lat, lng: box.lng });
  return (
    <div className="postbox-detail">
      <header className="report-head">
        <h1>
          <code>{box.id}</code>
          <CopyButton text={box.id} label="postbox id" />
        </h1>
        <p className="report-sub">
          {boxLine(box)} <button type="button" className="link" onClick={r.reload} disabled={r.loading}>Refresh</button>
        </p>
        {box.removedFromOsm && <p className="status-chip status-rejected">Pruned from OSM</p>}
        {box.source === "user_report" && <p className="status-chip status-accepted">Added from a report</p>}
      </header>
      {box.lat !== null && box.lng !== null && (
        <div className="map-wrap">
          <MapContainer className="map map-small" center={[box.lat, box.lng]} zoom={18} maxZoom={19} scrollWheelZoom>
            <TileLayer
              url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
              maxZoom={19}
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            />
            <CircleMarker center={[box.lat, box.lng]} radius={8} pathOptions={{ color: "#fff", weight: 3, fillColor: "#0A1931", fillOpacity: 1 }} />
          </MapContainer>
        </div>
      )}
      <dl className="facts">
        <dt>Position</dt>
        <dd>
          {box.lat !== null && box.lng !== null ? <>{coords(box.lat, box.lng)}<CopyButton text={coords(box.lat, box.lng)} label="coordinates" /></> : "No geopoint"}
        </dd>
        <dt>OSM</dt>
        <dd>
          {osmNode !== null ? <a href={`https://www.openstreetmap.org/node/${osmNode}`} target="_blank" rel="noopener noreferrer">Node {osmNode}</a> : "Not on OSM (yet)"}
          {editor && <> · <a href={editor} target="_blank" rel="noopener noreferrer">Open in iD</a></>}
        </dd>
        {box.correctedBy && (
          <>
            <dt>Corrected</dt>
            <dd>{dateTime(box.correctedAtMs)} by <code>{box.correctedBy}</code></dd>
          </>
        )}
        <dt>Claims</dt>
        <dd>
          {claims.total === 0 ? "Never claimed" : `${claims.total}${claims.truncated ? "+" : ""} in all`}
        </dd>
      </dl>
      {claims.recent.length > 0 && (
        <>
          <h2 className="section-h">Latest claimants</h2>
          <ul className="plain-list">
            {claims.recent.map((c, i) => (
              <li key={`${c.uid}-${i}`}>
                {c.dailyDate ?? "Unknown day"}:{" "}
                <button type="button" className="link" onClick={() => onOpenPlayer(c.uid)}>{c.displayName ?? c.uid}</button>
                {c.points !== null && <span className="muted small"> {c.points} pts</span>}
              </li>
            ))}
          </ul>
        </>
      )}
      <h2 className="section-h">Problem reports</h2>
      {reports.length === 0 ? (
        <p className="muted">None.</p>
      ) : (
        <ul className="plain-list">
          {reports.map((rep) => (
            <li key={rep.id}>
              <button type="button" className="link" onClick={() => onOpenReport(rep.id, rep.status === "pending")}>
                {rep.type === "missing_postbox" ? "Missing postbox" : "Cypher"} <code>{rep.id}</code>
              </button>{" "}
              <span className={`status-chip status-${rep.status}`}>{rep.status}</span>{" "}
              <span className="muted small">{relativeTime(rep.createdAtMs)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function DataHealth({ onOpen }: { onOpen: (id: string) => void }) {
  // Each "Check again" is a new key, so the server's 10-minute cache is skipped.
  const [run, setRun] = useState(0);
  const h = useResource(`data-health:${run}`, () => api.dataHealth(run > 0));
  return (
    <div className="data-health">
      <div className="view-head">
        <h1>Data health</h1>
        <button type="button" className="quiet" onClick={() => setRun((n) => n + 1)} disabled={h.loading}>{h.loading ? "Checking" : "Check again"}</button>
        {h.data && <span className="muted small">As of {dateTime(h.data.generatedAtMs)} (cached for 10 minutes).</span>}
      </div>
      {h.error && <p className="error-line" role="alert">{h.error.message}</p>}
      {!h.data && !h.error && <p className="muted">Scanning postboxes and claims. This takes a few seconds.</p>}
      {h.data && (
        <div className="status-grid">
          <section className="panel status-card">
            <h2>Unknown cyphers</h2>
            <p className="muted small">Postboxes and claims whose cypher isn't one the game knows (the old raw "no", say). They score as plain.</p>
            {h.data.unknownCypherBoxes.rows.length === 0 ? (
              <p className="ok-line">No postboxes.</p>
            ) : (
              <ul className="plain-list">
                {h.data.unknownCypherBoxes.rows.map((b) => (
                  <li key={b.id}><BoxLink box={b} onOpen={onOpen} /> <code>{JSON.stringify(b.monarch)}</code> <span className="muted small">{b.reference ?? ""}</span></li>
                ))}
              </ul>
            )}
            {h.data.unknownCypherBoxes.truncated && <p className="muted small">Only the first 200 are listed.</p>}
            <p>
              {h.data.unknownCypherClaims.count === 0
                ? "No claims."
                : `${h.data.unknownCypherClaims.count}${h.data.unknownCypherClaims.truncated ? "+" : ""} claims: ${Object.entries(h.data.unknownCypherClaims.values).map(([v, n]) => `${JSON.stringify(v)} × ${n}`).join(", ")}`}
            </p>
          </section>
          <section className="panel status-card">
            <h2>Added from reports, now on OSM</h2>
            <p className="muted small">Boxes added from accepted reports with an OSM box within 30 m. The importer doesn't merge them yet, so players may see the box twice.</p>
            {h.data.manualNowInOsm.length === 0 ? (
              <p className="ok-line">None.</p>
            ) : (
              <ul className="plain-list">
                {h.data.manualNowInOsm.map((m) => (
                  <li key={m.manual.id}>
                    <BoxLink box={m.manual} onOpen={onOpen} /> and <button type="button" className="link" onClick={() => onOpen(m.osmId)}><code>{m.osmId}</code></button>
                    <span className="muted small"> {m.distanceM} m apart</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="panel status-card">
            <h2>Pruned but still claimed</h2>
            <p className="muted small">Boxes OSM no longer has that players claimed in the last 30 days. Either OSM lost a real box, or players are claiming one that's gone.</p>
            {h.data.prunedButClaimed.length === 0 ? (
              <p className="ok-line">None.</p>
            ) : (
              <ul className="plain-list">
                {h.data.prunedButClaimed.map((p) => (
                  <li key={p.box.id}>
                    <BoxLink box={p.box} onOpen={onOpen} /> <span className="muted small">{p.claims} claim{p.claims === 1 ? "" : "s"}, last {p.lastDailyDate ?? "unknown"}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

/** Look a postbox up by id, OSM node or reference; with none chosen, the
 *  data-health checks. */
export function PostboxesView({ id, onId, search, onSearch, onOpenPlayer, onOpenReport }: {
  id: string | null;
  onId: (id: string | null) => void;
  search: string;
  onSearch: (q: string) => void;
  onOpenPlayer: (uid: string) => void;
  onOpenReport: (reportId: string, pending: boolean) => void;
}) {
  const results = useResource(search.trim() ? `postboxes?${search.trim()}` : null, () => api.postboxes(search.trim()));
  return (
    <div className="panes panes-two">
      <nav className="pane pane-list" aria-label="Postboxes">
        <div className="list-tools">
          <SearchBox value={search} onChange={onSearch} placeholder="osm_…, OSM node id or reference (/)" />
          <button type="button" className={id === null ? "quiet is-on" : "quiet"} onClick={() => onId(null)}>Data health</button>
        </div>
        {results.error && <p className="error-line">{results.error.message}</p>}
        {search.trim() && results.data?.postboxes.length === 0 && <p className="empty">No postbox matches. References must match exactly.</p>}
        <ul className="rows">
          {results.data?.postboxes.map((b) => (
            <li key={b.id} className={`row${b.id === id ? " is-selected" : ""}`}>
              <button type="button" className="row-main" onClick={() => onId(b.id)} aria-current={b.id === id ? "true" : undefined}>
                <span className="row-text">
                  <span className="row-title"><code>{b.id}</code></span>
                  <span className="row-meta">
                    <span>{boxLine(b)}</span>
                    {b.removedFromOsm && <span className="warn">pruned</span>}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <section className="pane pane-centre" aria-label="Postbox">
        {id ? <Detail key={id} id={id} onOpenPlayer={onOpenPlayer} onOpenReport={onOpenReport} /> : <DataHealth onOpen={onId} />}
      </section>
    </div>
  );
}
