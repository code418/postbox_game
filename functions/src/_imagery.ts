// Aerial imagery for the local review dashboard's map: Google Map Tiles API,
// 2D "satellite" tiles, drawn by Leaflet. Checking a reported spot from above
// often settles whether a box is there.
//
// Billing (checked 2026-12-18): the "Map Tiles API: 2D Map Tiles" Essentials
// SKU has 100,000 free tile loads a month, then $0.60 per 1,000. Session and
// viewport (attribution) requests aren't billed. The dashboard only loads
// aerial tiles when the reviewer switches to them.
//
// Needs GOOGLE_MAPS_API_KEY (the Street View key) with the Map Tiles API
// enabled. The browser sees the key in tile URLs, as it does in the Street
// View embed; nothing outside the reviewer's machine does.
// No firebase-admin imports.

export const MAP_TILES_ORIGIN = "https://tile.googleapis.com";
export const IMAGERY_REQUEST_TIMEOUT_MS = 10_000;
/** Renew a session this long before Google says it expires. */
export const SESSION_RENEW_MARGIN_MS = 60 * 60 * 1000;

export class ImageryError extends Error {}

export interface ImagerySession {
  session: string;
  expiresAtMs: number;
}

export interface Viewport {
  zoom: number;
  north: number;
  south: number;
  east: number;
  west: number;
}

export function buildCreateSessionRequest(key: string): { url: string; body: Record<string, string> } {
  return {
    url: `${MAP_TILES_ORIGIN}/v1/createSession?${new URLSearchParams({ key })}`,
    body: { mapType: "satellite", language: "en-GB", region: "GB" },
  };
}

/** Google API error bodies look like {error: {code, message, status}}. */
function errorMessage(body: unknown): string | null {
  const e = (body as { error?: { message?: unknown } } | null)?.error;
  return typeof e?.message === "string" && e.message.trim() !== "" ? e.message.trim() : null;
}

export function parseImagerySession(body: unknown): ImagerySession {
  const fromGoogle = errorMessage(body);
  if (fromGoogle !== null) {
    throw new ImageryError(`Google refused the aerial imagery session. Check that GOOGLE_MAPS_API_KEY is allowed to use the Map Tiles API. ${fromGoogle}`);
  }
  const b = (body ?? {}) as { session?: unknown; expiry?: unknown };
  const expiry = Number(b.expiry);
  if (typeof b.session !== "string" || b.session === "" || !Number.isFinite(expiry) || expiry <= 0) {
    throw new ImageryError("Google answered the aerial imagery session request without a session.");
  }
  return { session: b.session, expiresAtMs: expiry * 1000 };
}

/** Leaflet's {z}/{x}/{y} template for one session's tiles. */
export function tileUrlTemplate(session: string, key: string): string {
  return `${MAP_TILES_ORIGIN}/v1/2dtiles/{z}/{x}/{y}?${new URLSearchParams({ session, key })}`;
}

export function buildViewportUrl(session: string, key: string, v: Viewport): string {
  const q = new URLSearchParams({
    session,
    key,
    zoom: String(v.zoom),
    north: String(v.north),
    south: String(v.south),
    east: String(v.east),
    west: String(v.west),
  });
  return `${MAP_TILES_ORIGIN}/tile/v1/viewport?${q}`;
}

/** A viewport from the dashboard's query string, or null if anything is
 *  missing or out of range. */
export function parseViewportQuery(get: (key: string) => string | null): Viewport | null {
  const num = (k: string) => {
    const raw = get(k);
    const n = raw === null || raw.trim() === "" ? NaN : Number(raw);
    return Number.isFinite(n) ? n : null;
  };
  const zoom = num("zoom");
  const north = num("north");
  const south = num("south");
  const east = num("east");
  const west = num("west");
  if (zoom === null || north === null || south === null || east === null || west === null) return null;
  if (!Number.isInteger(zoom) || zoom < 0 || zoom > 22) return null;
  if (Math.abs(north) > 90 || Math.abs(south) > 90 || north < south) return null;
  if (Math.abs(east) > 180 || Math.abs(west) > 180) return null;
  return { zoom, north, south, east, west };
}

/** The copyright line Google asks to show for the imagery in view. */
export function parseViewport(body: unknown): { copyright: string } {
  const c = (body as { copyright?: unknown } | null)?.copyright;
  return { copyright: typeof c === "string" ? c : "" };
}

type Fetch = (url: string, init: { method: "GET" | "POST"; headers: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

/** One cached tile session; viewport lookups for the attribution line. */
export class ImageryClient {
  private cached: ImagerySession | null = null;

  constructor(
    private readonly key: string,
    private readonly fetchImpl: Fetch = fetch as unknown as Fetch,
    private readonly now: () => number = Date.now,
    private readonly requestTimeoutMs: number = IMAGERY_REQUEST_TIMEOUT_MS,
  ) {}

  private async call(url: string, method: "GET" | "POST", body?: unknown): Promise<unknown> {
    let res;
    try {
      res = await this.fetchImpl(url, {
        method,
        headers: { Accept: "application/json", ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(this.requestTimeoutMs),
      });
    } catch (e) {
      const timedOut = (e as Error).name === "TimeoutError";
      throw new ImageryError(timedOut ? `Google's tile service didn't answer within ${this.requestTimeoutMs / 1000} s.` : "Google's tile service is unreachable.");
    }
    const json: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      throw new ImageryError(`Google's tile service answered HTTP ${res.status}. ${errorMessage(json) ?? ""}`.trim());
    }
    return json;
  }

  private async session(): Promise<ImagerySession> {
    if (this.cached && this.now() < this.cached.expiresAtMs - SESSION_RENEW_MARGIN_MS) return this.cached;
    const req = buildCreateSessionRequest(this.key);
    this.cached = parseImagerySession(await this.call(req.url, "POST", req.body));
    return this.cached;
  }

  async tiles(): Promise<{ tileUrl: string; expiresAtMs: number }> {
    const s = await this.session();
    return { tileUrl: tileUrlTemplate(s.session, this.key), expiresAtMs: s.expiresAtMs };
  }

  async attribution(v: Viewport): Promise<{ copyright: string }> {
    const s = await this.session();
    return parseViewport(await this.call(buildViewportUrl(s.session, this.key, v), "GET"));
  }
}
