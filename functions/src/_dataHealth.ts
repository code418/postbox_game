// The review dashboard's Postboxes view: look a box up, and data-health
// checks that find records needing a human. Read-only.
//
// Checks:
//  1. postbox docs and claims with a cypher outside KNOWN_MONARCHS (the raw
//     "no" an early import wrote, say);
//  2. manual_* boxes (added from accepted reports) that now have an osm_* box
//     within 30 m: OSM has mapped them, and the importer doesn't dedup yet;
//  3. boxes pruned from OSM (removedFromOsm) that players claimed in the last
//     30 days: either OSM lost a real box or players are claiming a gone one.

import type { Firestore } from "firebase-admin/firestore";
import { KNOWN_MONARCHS } from "./_getPoints";
import { getLatLng } from "./_geo";
import { getLondonDayOf } from "./_dateUtils";
import { toMs } from "./_reportContext";
import { queryPostboxesNear } from "./_postboxQuery";
import type { DataHealthDto, PostboxDetailDto, PostboxHitDto } from "./_reviewTypes";

export const MANUAL_DUPLICATE_M = 30;
export const PRUNED_CLAIM_DAYS = 30;
const HEALTH_LIMIT = 200;
const DETAIL_CLAIMS_LIMIT = 500;
const RECENT_CLAIMANTS = 10;

const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function toPostboxHit(id: string, d: Record<string, unknown>): PostboxHitDto {
  const pos = getLatLng(d.geopoint as Parameters<typeof getLatLng>[0]);
  return {
    id,
    monarch: str(d.monarch),
    reference: str(d.reference),
    county: str(d.county),
    lat: pos?.lat ?? null,
    lng: pos?.lng ?? null,
    removedFromOsm: d.removedFromOsm === true,
    source: str(d.source),
  };
}

/** Upper case, single spaces: how references are stored. */
const normaliseReference = (s: string) => s.trim().toUpperCase().replace(/\s+/g, " ");

/** Boxes matching a doc id (osm_… / manual_…), a bare OSM node id, or an
 *  exact reference. A box with several references ("A;B") only matches the
 *  whole string. */
export async function lookupPostboxes(db: Firestore, raw: string): Promise<PostboxHitDto[]> {
  const q = raw.trim();
  if (q === "" || q.length > 120) return [];
  const hits = new Map<string, PostboxHitDto>();
  const byId = async (id: string) => {
    if (id.includes("/")) return;
    const snap = await db.collection("postbox").doc(id).get();
    if (snap.exists) hits.set(id, toPostboxHit(id, snap.data() as Record<string, unknown>));
  };
  if (/^(osm|manual)_[^/]+$/.test(q)) await byId(q);
  if (/^\d{1,15}$/.test(q)) await byId(`osm_${q}`);
  const refSnap = await db.collection("postbox").where("reference", "==", normaliseReference(q)).limit(20).get();
  for (const d of refSnap.docs) hits.set(d.id, toPostboxHit(d.id, d.data() as Record<string, unknown>));
  return [...hits.values()];
}

/** One box with its claim count and latest claimants; reports are added by
 *  the route from the dashboard's report mirror. */
export async function postboxDetail(db: Firestore, id: string): Promise<Omit<PostboxDetailDto, "reports"> | null> {
  if (id.includes("/")) return null;
  const snap = await db.collection("postbox").doc(id).get();
  if (!snap.exists) return null;
  const d = snap.data() as Record<string, unknown>;
  // Single-field equality (no composite index); sorted in memory.
  const claimSnap = await db.collection("claims").where("postboxes", "==", `/postbox/${id}`).limit(DETAIL_CLAIMS_LIMIT + 1).get();
  const claims = claimSnap.docs.slice(0, DETAIL_CLAIMS_LIMIT).map((c) => c.data() as Record<string, unknown>);
  claims.sort((a, b) => (str(b.dailyDate) ?? "").localeCompare(str(a.dailyDate) ?? ""));
  return {
    box: {
      ...toPostboxHit(id, d),
      overpassId: num(d.overpass_id),
      correctedBy: str(d.correctedBy),
      correctedAtMs: toMs(d.correctedAt),
      reportId: str(d.reportId),
    },
    claims: {
      total: claims.length,
      truncated: claimSnap.docs.length > DETAIL_CLAIMS_LIMIT,
      recent: claims.slice(0, RECENT_CLAIMANTS).map((c) => ({
        uid: str(c.userid) ?? "unknown",
        displayName: null,
        dailyDate: str(c.dailyDate),
        points: num(c.points),
      })),
    },
  };
}

/** YYYY-MM-DD `days` before `isoDate`. */
function daysBefore(isoDate: string, days: number): string {
  const t = Date.parse(`${isoDate}T00:00:00Z`) - days * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

export async function runDataHealth(db: Firestore, nowMs: number): Promise<DataHealthDto> {
  // Firestore's not-in takes at most 10 values.
  if (KNOWN_MONARCHS.length > 10) throw new Error("KNOWN_MONARCHS has outgrown Firestore's not-in limit: page the check instead");
  const known = [...KNOWN_MONARCHS];
  const since = daysBefore(getLondonDayOf(new Date(nowMs)), PRUNED_CLAIM_DAYS);

  const [badBoxes, badClaims, manual, recentClaims] = await Promise.all([
    db.collection("postbox").where("monarch", "not-in", known).limit(HEALTH_LIMIT + 1).get(),
    db.collection("claims").where("monarch", "not-in", known).limit(HEALTH_LIMIT + 1).get(),
    db.collection("postbox").where("source", "==", "user_report").get(),
    db.collection("claims").where("dailyDate", ">=", since).get(),
  ]);

  const values: Record<string, number> = {};
  for (const c of badClaims.docs.slice(0, HEALTH_LIMIT)) {
    const m = String((c.data() as { monarch?: unknown }).monarch);
    values[m] = (values[m] ?? 0) + 1;
  }

  const manualNowInOsm: DataHealthDto["manualNowInOsm"] = [];
  for (const m of manual.docs) {
    const hit = toPostboxHit(m.id, m.data() as Record<string, unknown>);
    if (hit.lat === null || hit.lng === null) continue;
    // eslint-disable-next-line no-await-in-loop -- a handful of manual boxes; keeps Firestore load gentle
    const near = await queryPostboxesNear(db, hit.lat, hit.lng, MANUAL_DUPLICATE_M);
    const osm = near.filter((n) => n.id.startsWith("osm_") && n.data.removedFromOsm !== true).sort((a, b) => a.distanceM - b.distanceM)[0];
    if (osm) manualNowInOsm.push({ manual: hit, osmId: osm.id, distanceM: Math.round(osm.distanceM) });
  }

  const byBox = new Map<string, { claims: number; last: string | null }>();
  for (const c of recentClaims.docs) {
    const d = c.data() as { postboxes?: unknown; dailyDate?: unknown };
    const id = typeof d.postboxes === "string" ? d.postboxes.replace(/^\/postbox\//, "") : null;
    if (!id || id.includes("/")) continue;
    const e = byBox.get(id) ?? { claims: 0, last: null };
    e.claims++;
    const day = str(d.dailyDate);
    if (day && (e.last === null || day > e.last)) e.last = day;
    byBox.set(id, e);
  }
  const boxIds = [...byBox.keys()];
  const boxSnaps = boxIds.length === 0 ? [] : await db.getAll(...boxIds.map((id) => db.collection("postbox").doc(id)));
  const prunedButClaimed: DataHealthDto["prunedButClaimed"] = boxSnaps
    .filter((b) => b.exists && (b.data() as { removedFromOsm?: unknown }).removedFromOsm === true)
    .map((b) => ({ box: toPostboxHit(b.id, b.data() as Record<string, unknown>), claims: byBox.get(b.id)?.claims ?? 0, lastDailyDate: byBox.get(b.id)?.last ?? null }))
    .sort((a, b) => b.claims - a.claims);

  return {
    generatedAtMs: nowMs,
    unknownCypherBoxes: {
      rows: badBoxes.docs.slice(0, HEALTH_LIMIT).map((b) => toPostboxHit(b.id, b.data() as Record<string, unknown>)),
      truncated: badBoxes.docs.length > HEALTH_LIMIT,
    },
    unknownCypherClaims: { count: Math.min(badClaims.docs.length, HEALTH_LIMIT), truncated: badClaims.docs.length > HEALTH_LIMIT, values },
    manualNowInOsm,
    prunedButClaimed,
  };
}
