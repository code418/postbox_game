import "./adminInit";
import { monitorAppCheck } from "./_appCheck";
import * as admin from "firebase-admin";
import * as functions from "firebase-functions";
import * as geohash from "ngeohash";
import { KNOWN_MONARCHS } from "./_getPoints";
import { getTodayLondon } from "./_dateUtils";
import { countySlug } from "./_leaderboardUtils";
import { getLatLng, MAX_GEOHASH_PRECISION } from "./_geo";
import { containsProfanity } from "./_profanityFilter";
import { rescoreAfterCypherChange } from "./_recomputeScores";
import { buildOsmChange, fetchOsmNode, type OsmNode } from "./_osmChange";
import { getGameConfig } from "./_config";
import type { PostboxDoc, ReportPhoto } from "./types";
import type { ReviewReportResult } from "./_reviewTypes";

// Re-exported so existing importers (tests, scripts) keep their import path.
export { buildOsmChange } from "./_osmChange";
export type { OsmChangeInput } from "./_osmChange";

const NOTE_MAX = 280;
const REFERENCE_MAX = 40;
const MAX_PHOTOS = 3;
/** Per-user cap on accepted submitReport calls per London day. Abuse guard:
 *  a malicious or buggy client can't flood the reports collection (and the
 *  admin review queue / Storage with photos) faster than this. */
const MAX_REPORTS_PER_DAY = 10;

/** One-tap reject reasons for the review dashboard. A reviewNote is shown to
 *  the reporter in-app (My reports), so these are friendly and must pass
 *  parseNote (length + profanity), which a test pins. */
export const REJECT_PRESETS: ReadonlyArray<string> = [
  "Thanks! This postbox is already on the map.",
  "Sorry, we couldn't confirm a postbox here from the report.",
  "The location wasn't precise enough to add this box. Please report it again while standing right next to it.",
  "We couldn't make out the cypher. A close-up photo of the crest would help.",
  "Our records already show this cypher.",
  "Thanks, but this looks like a private or business mailbox rather than a Royal Mail postbox.",
];

/** Limits the dashboard mirrors in its form (same values the validators use). */
/** The note the review dashboard sends when it rejects the rest of a cluster
 *  after accepting one: new-box reports at one spot, or cypher reports on one box. */
export const DUPLICATE_REJECT_NOTES = {
  spot: REJECT_PRESETS[0],
  box: REJECT_PRESETS[4],
} as const;

export const REVIEW_LIMITS = { noteMax: NOTE_MAX, referenceMax: REFERENCE_MAX } as const;

// ── input validation ────────────────────────────────────────────────────────

function err(message: string): functions.https.HttpsError {
  return new functions.https.HttpsError("invalid-argument", message);
}

/** Returns the validated monarch: undefined (= "not sure"), null (= plain), or a known key. */
function parseSuggestedMonarch(raw: unknown): string | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === "") return null;
  if (typeof raw !== "string") throw err("suggestedMonarch must be a string, null, or omitted");
  if (!KNOWN_MONARCHS.includes(raw)) throw err(`suggestedMonarch must be one of: ${KNOWN_MONARCHS.join(", ")}`);
  return raw;
}

export function parseNote(raw: unknown): string | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  if (typeof raw !== "string") throw err("note must be a string");
  const note = raw.trim();
  if (note.length === 0) return undefined;
  if (note.length > NOTE_MAX) throw err(`note must be ${NOTE_MAX} characters or fewer`);
  if (containsProfanity(note)) throw err("That note isn't allowed");
  return note;
}

function parseReference(raw: unknown): string | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  if (typeof raw !== "string") throw err("reference must be a string");
  const ref = raw.trim();
  if (ref.length === 0) return undefined;
  if (ref.length > REFERENCE_MAX) throw err(`reference must be ${REFERENCE_MAX} characters or fewer`);
  return ref;
}

function parseLat(raw: unknown): number {
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < -90 || raw > 90) {
    throw err("lat must be a finite number between -90 and 90");
  }
  return raw;
}
function parseLng(raw: unknown): number {
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < -180 || raw > 180) {
    throw err("lng must be a finite number between -180 and 180");
  }
  return raw;
}

/**
 * Validates the photos array shape and that each storagePath sits directly
 * under report_photos/{uid}/ (no path traversal). EXIF coordinates, when
 * present, must be plausible. Does not check Storage existence — callers do
 * that separately so this stays pure & unit-testable.
 */
export function parsePhotos(raw: unknown, uid: string): ReportPhoto[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw err("photos must be an array");
  if (raw.length > MAX_PHOTOS) throw err(`at most ${MAX_PHOTOS} photos are allowed`);
  const prefix = `report_photos/${uid}/`;
  return raw.map((p, i) => {
    if (typeof p !== "object" || p === null) throw err(`photos[${i}] must be an object`);
    const obj = p as Record<string, unknown>;
    const storagePath = obj.storagePath;
    if (typeof storagePath !== "string" || !storagePath.startsWith(prefix)) {
      throw err(`photos[${i}].storagePath must start with ${prefix}`);
    }
    const name = storagePath.slice(prefix.length);
    if (name.length === 0 || name.includes("/") || name.includes("..")) {
      throw err(`photos[${i}].storagePath has an invalid file name`);
    }
    const out: ReportPhoto = { storagePath };
    if (obj.exifLat !== undefined) out.exifLat = parseLat(obj.exifLat);
    if (obj.exifLng !== undefined) out.exifLng = parseLng(obj.exifLng);
    if (obj.takenAt !== undefined) {
      if (typeof obj.takenAt !== "string" || obj.takenAt.length > 40) throw err(`photos[${i}].takenAt must be a short string`);
      out.takenAt = obj.takenAt;
    }
    return out;
  });
}

// ── per-user daily quota ────────────────────────────────────────────────────

export interface QuotaState {
  date: string;
  count: number;
}

/**
 * Pure helper: given the stored quota state for a user (or undefined for a
 * first-ever report), today's London date, and the daily cap, decide whether
 * another report is allowed and return the state to persist.
 *
 * Rolling over to a new day resets the count. When the cap has been hit the
 * returned state is left unchanged (count not incremented) so a rejected
 * attempt doesn't push the stored value past the cap. Exported for unit testing.
 */
export function nextQuotaState(
  current: { date?: unknown; count?: unknown } | undefined,
  today: string,
  max: number
): { allowed: boolean; state: QuotaState } {
  const rawCount = current && current.date === today ? current.count : undefined;
  const prevCount = typeof rawCount === "number" && rawCount > 0 ? Math.floor(rawCount) : 0;
  if (prevCount >= max) {
    return { allowed: false, state: { date: today, count: prevCount } };
  }
  return { allowed: true, state: { date: today, count: prevCount + 1 } };
}

// ── callables ───────────────────────────────────────────────────────────────

interface SubmitReportData {
  type?: string;
  note?: unknown;
  photos?: unknown;
  lat?: unknown;
  lng?: unknown;
  accuracyMeters?: unknown;
  postboxId?: unknown;
  suggestedMonarch?: unknown;
  suggestedReference?: unknown;
}

export const submitReport = functions.https.onCall(async (request) => {
  monitorAppCheck(request, "submitReport");
  const uid = request.auth?.uid;
  if (!uid) throw new functions.https.HttpsError("unauthenticated", "Must be signed in to report a problem");

  const data = (request.data as SubmitReportData) ?? {};
  const type = data.type;
  if (type !== "missing_postbox" && type !== "wrong_cypher") {
    throw err("type must be 'missing_postbox' or 'wrong_cypher'");
  }

  const note = parseNote(data.note);
  const photos = parsePhotos(data.photos, uid);
  const suggestedMonarch = parseSuggestedMonarch(data.suggestedMonarch);
  const suggestedReference = parseReference(data.suggestedReference);

  // Verify the referenced photo blobs actually exist in Storage.
  if (photos.length > 0) {
    const bucket = admin.storage().bucket();
    const exists = await Promise.all(photos.map((p) => bucket.file(p.storagePath).exists().then((r) => r[0]).catch(() => false)));
    const missing = photos.filter((_, i) => !exists[i]);
    if (missing.length > 0) throw err("one or more photo uploads were not found in storage");
  }

  const db = admin.firestore();
  const base: Record<string, unknown> = {
    type,
    status: "pending",
    reporterUid: uid,
    createdAt: admin.firestore.Timestamp.now(),
    photos,
  };
  if (note) base.note = note;
  if (suggestedReference) base.suggestedReference = suggestedReference;
  if (suggestedMonarch !== undefined) base.suggestedMonarch = suggestedMonarch;

  if (type === "missing_postbox") {
    base.lat = parseLat(data.lat);
    base.lng = parseLng(data.lng);
    if (data.accuracyMeters !== undefined && data.accuracyMeters !== null) {
      const acc = data.accuracyMeters;
      if (typeof acc !== "number" || !Number.isFinite(acc) || acc < 0) throw err("accuracyMeters must be a non-negative number");
      base.accuracyMeters = acc;
    }
  } else {
    const postboxId = data.postboxId;
    if (typeof postboxId !== "string" || postboxId.length === 0 || postboxId.includes("/")) throw err("postboxId is required");
    const pbSnap = await db.collection("postbox").doc(postboxId).get();
    if (!pbSnap.exists) throw new functions.https.HttpsError("not-found", "That postbox no longer exists");
    const pb = pbSnap.data() as PostboxDoc;
    base.postboxId = postboxId;
    if (typeof pb.overpass_id === "number") base.overpassId = pb.overpass_id;
    base.currentMonarch = typeof pb.monarch === "string" ? pb.monarch : null;
    // A cypher report has to say *something*: a suggested cypher (incl. "plain"),
    // a note, or photo evidence.
    if (suggestedMonarch === undefined && !note && photos.length === 0) {
      throw err("a cypher report needs a suggested cypher, a note, or a photo");
    }
  }

  // Per-user daily cap. Done in a transaction so two concurrent submissions
  // can't both slip past the limit, and only once all validation has passed so
  // a malformed request never consumes a user's quota.
  const today = getTodayLondon();
  const quotaRef = db.collection("reportQuotas").doc(uid);
  // Generate the report ref up front so its id is stable across transaction
  // retries (and can be returned to the caller without an extra round-trip).
  const reportRef = db.collection("reports").doc();
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(quotaRef);
    const r = nextQuotaState(snap.data() as { date?: unknown; count?: unknown } | undefined, today, MAX_REPORTS_PER_DAY);
    if (!r.allowed) {
      throw new functions.https.HttpsError(
        "resource-exhausted",
        `You've reached the daily limit of ${MAX_REPORTS_PER_DAY} reports. Please try again tomorrow.`
      );
    }
    tx.set(quotaRef, r.state, { merge: false });
    // Write the report inside the same transaction as the quota increment so
    // the two commit atomically: a failed report write can no longer burn a
    // user's daily quota, and a committed quota slot always has a stored report.
    tx.set(reportRef, base);
  });

  return { reportId: reportRef.id };
});

/** Raw (unvalidated) reviewReport input: the callable's request.data, or the
 *  review dashboard's request body plus the route's reportId. */
export interface ReviewReportInput {
  reportId?: unknown;
  decision?: unknown;
  reviewNote?: unknown;
  finalMonarch?: unknown;
  finalReference?: unknown;
}

/** The slice of a Storage bucket performReview writes .osc files through. */
export interface ReviewBucketLike {
  file(path: string): { save(data: string, options: { contentType: string }): Promise<unknown> };
}

/** Seams for tests. Production (the callable and the dashboard) passes none. */
export interface PerformReviewOptions {
  fetchOsmNode?: (id: number) => Promise<OsmNode | null>;
  rescore?: typeof rescoreAfterCypherChange;
  countyForPoint?: (lat: number, lng: number) => string | null;
  today?: string;
}

/**
 * Accept or reject one pending report: the whole of reviewReport after the
 * admin-claim check. Shared by the callable and the local review dashboard
 * (functions/src/scripts/review_dashboard/) so the two can never drift.
 * Throws HttpsError; `adminUid` is stamped as reviewedBy / correctedBy.
 */
export async function performReview(
  db: admin.firestore.Firestore,
  bucket: ReviewBucketLike,
  adminUid: string,
  data: ReviewReportInput,
  opts: PerformReviewOptions = {}
): Promise<ReviewReportResult> {
  const reportId = data.reportId;
  if (typeof reportId !== "string" || reportId.length === 0 || reportId.includes("/")) throw err("reportId is required");
  const decision = data.decision;
  if (decision !== "accept" && decision !== "reject") throw err("decision must be 'accept' or 'reject'");
  const reviewNote = parseNote(data.reviewNote);

  const reportRef = db.collection("reports").doc(reportId);
  const reportSnap = await reportRef.get();
  if (!reportSnap.exists) throw new functions.https.HttpsError("not-found", "Report not found");
  const report = reportSnap.data() as {
    type: "missing_postbox" | "wrong_cypher";
    status: string;
    postboxId?: string;
    overpassId?: number;
    lat?: number;
    lng?: number;
    suggestedMonarch?: string | null;
    suggestedReference?: string;
  };
  if (report.status !== "pending") {
    throw new functions.https.HttpsError("failed-precondition", `Report already ${report.status}`);
  }

  const now = admin.firestore.Timestamp.now();

  if (decision === "reject") {
    const update: Record<string, unknown> = { status: "rejected", reviewedBy: adminUid, reviewedAt: now };
    if (reviewNote) update.reviewNote = reviewNote;
    // Re-check inside a transaction: another reviewer (the app, or a second
    // dashboard) may have accepted it since the read above, and a blind merge
    // would then mark an applied correction "rejected".
    await db.runTransaction(async (tx) => {
      const fresh = await tx.get(reportRef);
      const status = (fresh.data() as { status?: string } | undefined)?.status;
      if (status !== "pending") {
        throw new functions.https.HttpsError("failed-precondition", `Report already ${status ?? "deleted"}`);
      }
      tx.set(reportRef, update, { merge: true });
    });
    return { status: "rejected" };
  }

  // ── accept ────────────────────────────────────────────────────────────────
  const finalMonarch = parseSuggestedMonarch(data.finalMonarch === undefined ? report.suggestedMonarch : data.finalMonarch);
  const finalReference = parseReference(data.finalReference === undefined ? report.suggestedReference : data.finalReference);
  const today = opts.today ?? getTodayLondon();

  let osmEditUrl = "https://www.openstreetmap.org/edit";
  let osmChangesetPath: string | undefined;
  let osmStatus: "changeset_generated" | "changeset_failed" = "changeset_failed";
  let rescoredClaims = 0;
  let affectedUsers = 0;
  let rescoreTotalDelta = 0;

  if (report.type === "wrong_cypher") {
    if (finalMonarch === undefined) throw err("a cypher correction must specify finalMonarch (a key, or null for plain)");
    const postboxKey = report.postboxId;
    if (typeof postboxKey !== "string") throw new functions.https.HttpsError("failed-precondition", "report is missing postboxId");
    const pbRef = db.collection("postbox").doc(postboxKey);
    const pbSnap = await pbRef.get();
    if (!pbSnap.exists) throw new functions.https.HttpsError("not-found", "That postbox no longer exists");
    const pb = pbSnap.data() as PostboxDoc;
    const overpassId = typeof pb.overpass_id === "number" ? pb.overpass_id : (typeof report.overpassId === "number" ? report.overpassId : undefined);
    const countyName = typeof pb.county === "string" ? pb.county : null;
    // Resolve the points config before the first write. Deployed, this just
    // warms the cache (the loader never throws); the dashboard installs a
    // strict loader, so an unreachable Remote Config aborts here rather than
    // after the postbox doc has been corrected.
    await getGameConfig();

    const pbUpdate: Record<string, unknown> = { correctedBy: adminUid, correctedAt: now };
    pbUpdate.monarch = finalMonarch === null ? admin.firestore.FieldValue.delete() : finalMonarch;
    if (finalReference) pbUpdate.reference = finalReference;
    // Accepting a cypher correction is implicit confirmation that the postbox
    // still exists: if it had been soft-pruned by a stale OSM extract, clear
    // the flag so it's claimable again. The next OSM import will reapply the
    // flag only if the node is still missing upstream.
    if (pb.removedFromOsm === true) {
      pbUpdate.removedFromOsm = admin.firestore.FieldValue.delete();
      pbUpdate.removedFromOsmAt = admin.firestore.FieldValue.delete();
    }
    await pbRef.set(pbUpdate, { merge: true });

    // Always rewrite the claims' stored monarch; this also recomputes affected
    // users' totals and leaderboards (a no-op for totals when the new cypher
    // maps to the same points value as the old one).
    const rescore = opts.rescore ?? rescoreAfterCypherChange;
    const r = await rescore(db, postboxKey, finalMonarch, countyName ? countySlug(countyName) : null, countyName, today);
    rescoredClaims = r.rescoredClaims;
    affectedUsers = r.affectedUsers;
    rescoreTotalDelta = r.totalDelta;

    if (overpassId !== undefined) {
      osmEditUrl = `https://www.openstreetmap.org/edit?editor=id&node=${overpassId}`;
      const node = await (opts.fetchOsmNode ?? fetchOsmNode)(overpassId);
      if (node) {
        const tags = { ...node.tags };
        if (finalMonarch === null) delete tags.royal_cypher;
        else tags.royal_cypher = finalMonarch;
        if (finalReference) tags.ref = finalReference;
        const osc = buildOsmChange({ action: "modify", id: overpassId, version: node.version, lat: node.lat, lon: node.lon, tags });
        osmChangesetPath = `osm_changesets/${reportId}.osc`;
        try {
          await bucket.file(osmChangesetPath).save(osc, { contentType: "application/xml" });
          osmStatus = "changeset_generated";
        } catch (e) {
          console.error("osmChange upload failed:", e);
          osmChangesetPath = undefined;
        }
      }
    } else {
      const geo = getLatLng(pb.geopoint);
      if (geo) osmEditUrl = `https://www.openstreetmap.org/edit#map=19/${geo.lat}/${geo.lng}`;
    }
  } else {
    // missing_postbox → create a postbox doc + a node-create changeset.
    const lat = typeof report.lat === "number" ? report.lat : NaN;
    const lng = typeof report.lng === "number" ? report.lng : NaN;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new functions.https.HttpsError("failed-precondition", "report is missing coordinates");
    const newKey = `manual_${reportId}`;
    const pbRef = db.collection("postbox").doc(newKey);
    // Idempotency: an earlier reviewReport run for this report may have
    // already created the postbox doc but then failed to mark the report
    // accepted. Without this check, an admin retry would re-increment
    // meta/stats.totalPostboxes per attempt and silently inflate the
    // denominator.
    const existing = await pbRef.get();
    const isNewBox = !existing.exists;
    const pbData: Record<string, unknown> = {
      // Encode at the canonical max precision so prefix-queries
      // (_lookupPostboxes / routePostboxes) match this doc — see
      // MAX_GEOHASH_PRECISION docs.
      geohash: geohash.encode(lat, lng, MAX_GEOHASH_PRECISION),
      geopoint: new admin.firestore.GeoPoint(lat, lng),
      source: "user_report",
      reportId,
    };
    if (typeof finalMonarch === "string") pbData.monarch = finalMonarch;
    if (finalReference) pbData.reference = finalReference;
    // Tag the county so future claims on this box flow into county
    // leaderboards. Without this, startScoring's per-county aggregation
    // would skip the box (it bails when `county` is absent), leaving these
    // user-reported boxes invisible on the county heatmap / lifetime-by-county
    // rankings even after claims accumulate.
    //
    // Lazy-require so other functions sharing this module (nearbyPostboxes,
    // startScoring, …) don't pay the ~900 kB GeoJSON parse on their cold
    // starts. The util's own `_features` cache then keeps subsequent calls
    // within a single warm reviewReport instance cheap.
    try {
      const countyForPoint = opts.countyForPoint ?? (
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        require("../util/county_lookup") as {
          countyForPoint: (lat: number, lng: number) => string | null;
        }
      ).countyForPoint;
      const county = countyForPoint(lat, lng);
      if (county) pbData.county = county;
    } catch (e) {
      // County lookup is best-effort: NI postboxes legitimately lack a
      // county, the GeoJSON could be missing in some packaging configurations,
      // etc. Fall through without tagging rather than blocking the accept.
      console.error("county lookup failed (non-fatal):", e);
    }
    await pbRef.set(pbData);
    // Keep the lifetime leaderboard's "X of Y boxes (Z%)" denominator
    // accurate immediately rather than waiting for the next OSM reimport.
    // Only fire on first creation so retries don't double-count.
    if (isNewBox) {
      try {
        await db.collection("meta").doc("stats").set(
          { totalPostboxes: admin.firestore.FieldValue.increment(1) },
          { merge: true }
        );
      } catch (e) {
        console.error("meta/stats.totalPostboxes increment failed:", e);
      }
    }

    const tags: Record<string, string> = { amenity: "post_box" };
    if (typeof finalMonarch === "string") tags.royal_cypher = finalMonarch;
    if (finalReference) tags.ref = finalReference;
    const osc = buildOsmChange({ action: "create", id: -1, lat, lon: lng, tags });
    osmChangesetPath = `osm_changesets/${reportId}.osc`;
    try {
      await bucket.file(osmChangesetPath).save(osc, { contentType: "application/xml" });
      osmStatus = "changeset_generated";
    } catch (e) {
      console.error("osmChange upload failed:", e);
      osmChangesetPath = undefined;
    }
    osmEditUrl = `https://www.openstreetmap.org/edit#map=19/${lat}/${lng}`;
  }

  const update: Record<string, unknown> = {
    status: "accepted",
    reviewedBy: adminUid,
    reviewedAt: now,
    appliedToFirestore: true,
    osmStatus,
    osmEditUrl,
    finalMonarch: finalMonarch ?? null,
  };
  if (reviewNote) update.reviewNote = reviewNote;
  if (finalReference) update.finalReference = finalReference;
  if (osmChangesetPath) update.osmChangesetPath = osmChangesetPath;
  if (report.type === "wrong_cypher") {
    // Kept on the doc so the review history can show what an accept did
    // (the callable's response is otherwise the only record).
    update.rescoredClaims = rescoredClaims;
    update.affectedUsers = affectedUsers;
    update.rescoreTotalDelta = rescoreTotalDelta;
  }
  await reportRef.set(update, { merge: true });

  return { status: "accepted", osmEditUrl, osmChangesetPath: osmChangesetPath ?? null, rescoredClaims, affectedUsers, rescoreTotalDelta };
}

/**
 * Puts a rejected report back in the queue. Only rejections: a reject only
 * stamped the report, whereas an accept changed a postbox and rescored claims.
 * The old review moves to `reviewHistory`. `reviewedAt` is deleted, which also
 * keeps the report out of the retention sweep (it ranges on `reviewedAt`)
 * until it's reviewed again. Refused once that sweep has removed the photos
 * and note, since there would be nothing left to review. Used by the local
 * review dashboard; not exposed as a callable.
 */
export async function reopenReport(db: admin.firestore.Firestore, adminUid: string, reportId: string): Promise<void> {
  if (typeof reportId !== "string" || reportId.length === 0 || reportId.includes("/")) throw err("reportId is required");
  const reportRef = db.collection("reports").doc(reportId);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(reportRef);
    if (!snap.exists) throw new functions.https.HttpsError("not-found", "Report not found");
    const report = snap.data() as {
      status?: string;
      reviewedBy?: string;
      reviewedAt?: unknown;
      reviewNote?: string;
      mediaPurgedAt?: unknown;
      reviewHistory?: unknown;
    };
    if (report.status !== "rejected") {
      throw new functions.https.HttpsError("failed-precondition", `Only rejected reports can be reopened; this one is ${report.status ?? "unknown"}`);
    }
    if (report.mediaPurgedAt !== undefined) {
      throw new functions.https.HttpsError("failed-precondition", "Data retention has removed this report's photos and note, so there is nothing left to review");
    }
    const history = Array.isArray(report.reviewHistory) ? report.reviewHistory : [];
    tx.set(reportRef, {
      status: "pending",
      reviewedAt: admin.firestore.FieldValue.delete(),
      reviewedBy: admin.firestore.FieldValue.delete(),
      reviewNote: admin.firestore.FieldValue.delete(),
      reviewHistory: [
        ...history,
        {
          status: "rejected",
          reviewedBy: report.reviewedBy ?? null,
          reviewedAt: report.reviewedAt ?? null,
          reviewNote: report.reviewNote ?? null,
          reopenedBy: adminUid,
          reopenedAt: admin.firestore.Timestamp.now(),
        },
      ],
    }, { merge: true });
  });
}

export const reviewReport = functions.https.onCall({ timeoutSeconds: 300 }, async (request) => {
  monitorAppCheck(request, "reviewReport");
  if (request.auth?.token?.admin !== true) {
    throw new functions.https.HttpsError("permission-denied", "Admin access required");
  }
  return performReview(
    admin.firestore(),
    admin.storage().bucket(),
    request.auth.uid,
    (request.data as ReviewReportInput) ?? {}
  );
});
