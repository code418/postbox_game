// Server-side game-balance config, backed by Firebase Remote Config.
//
// v1.4 ship gate: `claim_radius_meters` and `points_by_monarch` are driven
// end-to-end (client + Cloud Functions) with safety bounds enforced. This
// module is the SERVER half — it reads the Remote Config *server* template,
// caches the evaluated values in-memory for 5 minutes (so hot callables pay
// nothing), and NEVER throws: on any fetch/parse failure it returns the
// hard-coded fallbacks so scoring degrades to today's behaviour.
//
// The hard-coded fallbacks (DEFAULT_CLAIM_RADIUS_METERS here, getPoints in
// _getPoints.ts) remain the canonical values guarded by
// test/cross_language_sync_test.dart. Remote Config is only an override on top.

import "./adminInit";
import * as admin from "firebase-admin";
import { KNOWN_MONARCHS, pointsForMonarch } from "./_getPoints";

/** Remote Config parameter keys (must match the client + the RC templates). */
export const KEY_CLAIM_RADIUS = "claim_radius_meters";
export const KEY_POINTS_BY_MONARCH = "points_by_monarch";
export const KEY_KILL_SWITCH_OFFLINE = "kill_switch_offline_claims";
export const KEY_OFFLINE_GRACE_HOURS = "offline_claim_grace_hours";
export const KEY_MAX_OFFLINE_PER_DAY = "max_offline_claims_per_day";
export const KEY_MAINTENANCE_MODE = "maintenance_mode";

/** Remote Config key that shows the recap in-app (the app's
 *  `RemoteConfigService.keyUnpackedEnabled`). The launch push
 *  (buildUnpacked.ts) needs it on as well, so nobody is pinged about a recap
 *  they can't open. Client template only. */
export const KEY_UNPACKED_ENABLED = "unpacked_enabled";

/** Remote Config key gating the recap's launch push. Separate from
 *  [KEY_UNPACKED_ENABLED] so the recap can be soft-launched (visible in-app)
 *  before anyone is pinged about it. Client template only. */
export const KEY_UNPACKED_NOTIFY_ENABLED = "unpacked_notify_enabled";

/** Canonical claim radius (metres). Must match AppPreferences.claimRadiusMeters
 *  in lib/app_preferences.dart and CLAIM_RADIUS_METERS in startScoring.ts. */
export const DEFAULT_CLAIM_RADIUS_METERS = 30;

/** Safety band for a Remote-Config-supplied claim radius. A value outside this
 *  band is treated as a misconfiguration and ignored (fall back to default). */
export const MIN_CLAIM_RADIUS_METERS = 10;
export const MAX_CLAIM_RADIUS_METERS = 100;

/** Safety band for a Remote-Config-supplied per-monarch point value. */
export const MIN_MONARCH_POINTS = 1;
export const MAX_MONARCH_POINTS = 50;

/** How long an evaluated config is reused before the next fetch. */
export const CONFIG_CACHE_TTL_MS = 5 * 60 * 1000;

// ── Offline-claims tunables (ROADMAP v1.5) ──────────────────────────────────
// Mirrored client-side in lib/remote_config_service.dart + the RC template.

/** How long a captured offline claim stays flushable. */
export const DEFAULT_OFFLINE_GRACE_HOURS = 36;
export const MIN_OFFLINE_GRACE_HOURS = 1;
export const MAX_OFFLINE_GRACE_HOURS = 168;

/** Per-user daily cap on flushed offline claims. */
export const DEFAULT_MAX_OFFLINE_CLAIMS_PER_DAY = 30;
export const MIN_MAX_OFFLINE_CLAIMS_PER_DAY = 1;
export const MAX_MAX_OFFLINE_CLAIMS_PER_DAY = 200;

export interface GameConfig {
  claimRadiusMeters: number;
  /** Recognised-monarch -> points overrides, or null to use the hard-coded
   *  points wholesale (invalid / absent Remote Config). */
  pointsOverride: Record<string, number> | null;
  /** Emergency kill switch for the offline flush path. */
  offlineClaimsKilled: boolean;
  offlineGraceHours: number;
  maxOfflineClaimsPerDay: number;
  /** Server-side mirror of the client maintenance flag: MaintenanceGuard is
   *  client-only, so an offline user can queue during maintenance and flush
   *  into a mid-migration server unless the flush re-checks it here. */
  maintenanceMode: boolean;
}

const FALLBACK_CONFIG: GameConfig = {
  claimRadiusMeters: DEFAULT_CLAIM_RADIUS_METERS,
  pointsOverride: null,
  offlineClaimsKilled: false,
  offlineGraceHours: DEFAULT_OFFLINE_GRACE_HOURS,
  maxOfflineClaimsPerDay: DEFAULT_MAX_OFFLINE_CLAIMS_PER_DAY,
  maintenanceMode: false,
};

/** Clamp a Remote-Config claim radius into the safety band, or fall back to the
 *  default when it is missing / non-finite / out of band. */
export function sanitiseClaimRadius(raw: unknown): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    return DEFAULT_CLAIM_RADIUS_METERS;
  }
  if (raw < MIN_CLAIM_RADIUS_METERS || raw > MAX_CLAIM_RADIUS_METERS) {
    return DEFAULT_CLAIM_RADIUS_METERS;
  }
  return raw;
}

/** Parse+validate the `points_by_monarch` JSON string. Returns a map of
 *  recognised monarch -> points (integers in [1,50]); unknown keys are dropped.
 *  Returns null (=> use the hard-coded points wholesale) if the string is
 *  absent, not a JSON object, or ANY value is a non-integer / out of range. */
export function parsePointsOverride(raw: unknown): Record<string, number> | null {
  if (typeof raw !== "string" || raw.trim().length === 0) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return null;
  }
  const known = new Set<string>(KNOWN_MONARCHS);
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (!known.has(key)) continue; // drop unknown keys
    if (typeof value !== "number" || !Number.isInteger(value)) return null;
    if (value < MIN_MONARCH_POINTS || value > MAX_MONARCH_POINTS) return null;
    out[key] = value;
  }
  return out;
}

/** Pure resolution: the override value for [monarch] if present, else the
 *  hard-coded fallback (pointsForMonarch). */
export function resolvePointsForMonarch(
  cfg: GameConfig,
  monarch: string | null | undefined,
): number {
  if (
    cfg.pointsOverride &&
    typeof monarch === "string" &&
    Object.prototype.hasOwnProperty.call(cfg.pointsOverride, monarch)
  ) {
    return cfg.pointsOverride[monarch];
  }
  return pointsForMonarch(monarch);
}

/** Clamp a Remote-Config offline grace window (hours) into its safety band. */
export function sanitiseGraceHours(raw: unknown): number {
  if (typeof raw !== "number" || !Number.isFinite(raw) || !Number.isInteger(raw)) {
    return DEFAULT_OFFLINE_GRACE_HOURS;
  }
  if (raw < MIN_OFFLINE_GRACE_HOURS || raw > MAX_OFFLINE_GRACE_HOURS) {
    return DEFAULT_OFFLINE_GRACE_HOURS;
  }
  return raw;
}

/** Clamp a Remote-Config per-day offline-claim cap into its safety band. */
export function sanitiseMaxOfflinePerDay(raw: unknown): number {
  if (typeof raw !== "number" || !Number.isFinite(raw) || !Number.isInteger(raw)) {
    return DEFAULT_MAX_OFFLINE_CLAIMS_PER_DAY;
  }
  if (raw < MIN_MAX_OFFLINE_CLAIMS_PER_DAY || raw > MAX_MAX_OFFLINE_CLAIMS_PER_DAY) {
    return DEFAULT_MAX_OFFLINE_CLAIMS_PER_DAY;
  }
  return raw;
}

/** Build a GameConfig from raw Remote Config values via the pure sanitisers. */
export function buildGameConfig(
  rawRadius: unknown,
  rawPoints: unknown,
  rawOffline?: {
    killSwitch?: unknown;
    graceHours?: unknown;
    maxPerDay?: unknown;
    maintenanceMode?: unknown;
  },
): GameConfig {
  return {
    claimRadiusMeters: sanitiseClaimRadius(rawRadius),
    pointsOverride: parsePointsOverride(rawPoints),
    offlineClaimsKilled: rawOffline?.killSwitch === true,
    offlineGraceHours: sanitiseGraceHours(rawOffline?.graceHours),
    maxOfflineClaimsPerDay: sanitiseMaxOfflinePerDay(rawOffline?.maxPerDay),
    maintenanceMode: rawOffline?.maintenanceMode === true,
  };
}

export type ConfigLoader = () => Promise<GameConfig>;

/** A boolean parameter's default value in a CLIENT Remote Config template
 *  (admin.remoteConfig().getTemplate()), the template the app reads. Missing,
 *  in-app-default or non-"true" values read as false. */
export function clientTemplateFlag(
  template: { parameters?: Record<string, { defaultValue?: unknown } | undefined> },
  key: string,
): boolean {
  const v = template.parameters?.[key]?.defaultValue as { value?: unknown } | undefined;
  return typeof v?.value === "string" && v.value.trim().toLowerCase() === "true";
}

/** True for the Admin SDK error a project with no published SERVER template
 *  returns (the client template is a separate one). */
export function isMissingServerTemplate(e: unknown): boolean {
  return (e as { code?: unknown } | null)?.code === "remote-config/not-found";
}

/** Read + evaluate the Remote Config server template. Throws on any failure
 *  except a missing server template, which is a project-wide state every
 *  caller sees alike, so it yields the fallbacks just as the deployed path
 *  does. For callers that must not silently score with the fallback points
 *  when production wouldn't: the local review dashboard installs it via
 *  setConfigLoader, because a rescore run with fallbacks (say, credentials
 *  that can't read Remote Config) while production uses overrides would
 *  mis-point claims with no error anywhere. Deployed functions use the
 *  never-throw wrapper. */
export async function loadGameConfigFromRemoteConfig(): Promise<GameConfig> {
  let template;
  try {
    template = await admin.remoteConfig().getServerTemplate();
  } catch (e) {
    if (!isMissingServerTemplate(e)) throw e;
    console.warn("[_config] No Remote Config server template is published; using fallbacks.");
    return FALLBACK_CONFIG;
  }
  const config = template.evaluate();
  const rawRadius = config.getValue(KEY_CLAIM_RADIUS).asNumber();
  const rawPoints = config.getValue(KEY_POINTS_BY_MONARCH).asString();
  return buildGameConfig(rawRadius, rawPoints, {
    killSwitch: config.getValue(KEY_KILL_SWITCH_OFFLINE).asBoolean(),
    graceHours: config.getValue(KEY_OFFLINE_GRACE_HOURS).asNumber(),
    maxPerDay: config.getValue(KEY_MAX_OFFLINE_PER_DAY).asNumber(),
    maintenanceMode: config.getValue(KEY_MAINTENANCE_MODE).asBoolean(),
  });
}

/** Real loader: read + evaluate the Remote Config server template. Never throws
 *  — any failure yields the fallback config. */
async function fetchGameConfigFromRemoteConfig(): Promise<GameConfig> {
  try {
    return await loadGameConfigFromRemoteConfig();
  } catch (e) {
    console.warn("[_config] Remote Config fetch failed; using fallbacks:", e);
    return FALLBACK_CONFIG;
  }
}

let loader: ConfigLoader = fetchGameConfigFromRemoteConfig;
let cache: { value: GameConfig; fetchedAtMs: number } | null = null;

/** The evaluated game config, cached for CONFIG_CACHE_TTL_MS. `nowMs` is
 *  injectable for tests; production passes the default Date.now(). */
export async function getGameConfig(nowMs: number = Date.now()): Promise<GameConfig> {
  if (cache && nowMs - cache.fetchedAtMs < CONFIG_CACHE_TTL_MS) {
    return cache.value;
  }
  const value = await loader();
  cache = { value, fetchedAtMs: nowMs };
  return value;
}

export async function getClaimRadiusMeters(): Promise<number> {
  return (await getGameConfig()).claimRadiusMeters;
}

export async function getPointsForMonarch(monarch: string | null | undefined): Promise<number> {
  return resolvePointsForMonarch(await getGameConfig(), monarch);
}

/** Swap the config loader and drop the cache. Used by the local review
 *  dashboard (strict loader) and by tests. */
export function setConfigLoader(l: ConfigLoader): void {
  loader = l;
  cache = null;
}

/** Test hook: swap the config loader (dependency injection for cache tests). */
export function setConfigLoaderForTest(l: ConfigLoader): void {
  setConfigLoader(l);
}

/** Test hook: clear the in-memory cache (leaves the loader as-is). */
export function resetConfigCacheForTest(): void {
  cache = null;
}
