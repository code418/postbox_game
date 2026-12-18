import { CircleMarker, MapContainer, Popup, TileLayer } from "react-leaflet";
import type { PlayerClaimDto } from "../../../functions/src/_reviewTypes";
import { api } from "../api.ts";
import { useResource } from "../hooks.ts";
import { cypherName } from "../monarchs.ts";
import { relativeTime } from "../format.ts";
import { ReporterPanel } from "./Panels.tsx";
import { SearchBox } from "./Lists.tsx";

const MATCHED: Record<string, string> = { uid: "uid", invite: "invite code", name: "name" };

/** Where the player stood for each claim that recorded a position. */
function ClaimsMap({ claims }: { claims: ReadonlyArray<PlayerClaimDto> }) {
  const placed = claims.filter((c) => c.lat !== null && c.lng !== null);
  if (placed.length === 0) return <div className="map map-empty">None of these claims has a position.</div>;
  const lats = placed.map((c) => c.lat as number);
  const lngs = placed.map((c) => c.lng as number);
  const bounds: [[number, number], [number, number]] = [[Math.min(...lats), Math.min(...lngs)], [Math.max(...lats), Math.max(...lngs)]];
  return (
    <div className="map-wrap">
      <MapContainer className="map" bounds={bounds} boundsOptions={{ padding: [24, 24], maxZoom: 16 }} scrollWheelZoom>
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        />
        {placed.map((c) => (
          <CircleMarker
            key={c.id}
            center={[c.lat as number, c.lng as number]}
            radius={6}
            pathOptions={{ color: "#fff", weight: 2, fillColor: c.offline ? "#E0A100" : "#C8102E", fillOpacity: 0.9 }}
          >
            <Popup>
              {c.dailyDate ?? "Unknown day"}: {cypherName(c.monarch)}, {c.points ?? "?"} pts
              <br />
              <code>{c.postboxId}</code>
              {c.offline && <> (offline capture)</>}
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>
      <ul className="map-legend">
        <li><span className="dot" style={{ background: "#C8102E" }} />Claim, where the player stood</li>
        <li><span className="dot" style={{ background: "#E0A100" }} />Offline capture</li>
        <li className="legend-rings">{placed.length} of {claims.length} claims have a position</li>
      </ul>
    </div>
  );
}

function Profile({ uid, onOpenReport }: { uid: string; onOpenReport: (reportId: string, pending: boolean) => void }) {
  const p = useResource(`player:${uid}`, () => api.player(uid));
  if (p.error) return <p className="error-line" role="alert">Couldn't load the player: {p.error.message}</p>;
  if (!p.data) return <p className="muted">Loading the player.</p>;
  const d = p.data;
  return (
    <div className="player-profile">
      <div className="player-side">
        <p><button type="button" className="quiet" onClick={p.reload} disabled={p.loading}>{p.loading ? "Refreshing" : "Refresh"}</button></p>
        <ReporterPanel ctx={d.reporter} loading={false} title="Player" />
        <section className="panel">
          <h2>Friends</h2>
          <p>{d.friendsCount === null ? "No user doc" : `${d.friendsCount} on their list`}</p>
        </section>
      </div>
      <div className="player-main">
        <h2 className="section-h">Recent claims</h2>
        <ClaimsMap claims={d.claims} />
        {d.claims.length === 0 ? (
          <p className="muted">No claims.</p>
        ) : (
          <table className="osm-table">
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Postbox</th>
                <th scope="col">Cypher</th>
                <th scope="col" className="num">Points</th>
                <th scope="col">How</th>
              </tr>
            </thead>
            <tbody>
              {d.claims.slice(0, 100).map((c) => (
                <tr key={c.id}>
                  <td>{c.dailyDate ?? "unknown"}</td>
                  <td><code>{c.postboxId}</code></td>
                  <td>{cypherName(c.monarch)}</td>
                  <td className="num">{c.points ?? "?"}</td>
                  <td>{c.offline ? "Offline capture" : "Live"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="muted small">
          {d.claims.length > 100 ? `Table shows the newest 100 of ${d.claims.length}. ` : ""}
          {d.claimsTruncated ? "Only their newest 500 claims are loaded." : ""}
        </p>
        <h2 className="section-h">Problem reports</h2>
        {d.reports.length === 0 ? (
          <p className="muted">None.</p>
        ) : (
          <ul className="plain-list">
            {d.reports.map((r) => (
              <li key={r.id}>
                <button type="button" className="link" onClick={() => onOpenReport(r.id, r.status === "pending")}>
                  {r.type === "missing_postbox" ? "Missing postbox" : "Cypher"} <code>{r.id}</code>
                </button>{" "}
                <span className={`status-chip status-${r.status}`}>{r.status}</span>{" "}
                <span className="muted small">{relativeTime(r.createdAtMs)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** Find a player by name, uid or invite code, then see their profile. */
export function PlayersView({ uid, onUid, search, onSearch, onOpenReport }: {
  uid: string | null;
  onUid: (uid: string) => void;
  search: string;
  onSearch: (q: string) => void;
  onOpenReport: (reportId: string, pending: boolean) => void;
}) {
  const results = useResource(search.trim() ? `players?${search.trim()}` : null, () => api.players(search.trim()));
  return (
    <div className="panes panes-two">
      <nav className="pane pane-list" aria-label="Players">
        <div className="list-tools">
          <SearchBox value={search} onChange={onSearch} placeholder="Name, uid or invite code (/)" />
        </div>
        {results.error && <p className="error-line">{results.error.message}</p>}
        {!search.trim() && <p className="empty">Search for a player by the start of their display name (it's case-sensitive, so both cases are tried), their uid or an invite code.</p>}
        {search.trim() && results.data?.players.length === 0 && <p className="empty">No players match.</p>}
        <ul className="rows">
          {results.data?.players.map((h) => (
            <li key={h.uid} className={`row${h.uid === uid ? " is-selected" : ""}`}>
              <button type="button" className="row-main" onClick={() => onUid(h.uid)} aria-current={h.uid === uid ? "true" : undefined}>
                <span className="row-text">
                  <span className="row-title">{h.displayName ?? "No display name"}</span>
                  <span className="row-meta">
                    <code>{h.uid}</code>
                    <span>by {MATCHED[h.matchedBy]}</span>
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <section className="pane pane-centre" aria-label="Player">
        {uid ? <Profile key={uid} uid={uid} onOpenReport={onOpenReport} /> : <p className="muted">Pick a player.</p>}
      </section>
    </div>
  );
}
