// Pure mappers from stored report docs to the dashboard's wire DTOs.

import { toMs, postboxInfo, type StoredReport } from "../../_reportContext";
import { getLatLng } from "../../_geo";
import { getLondonDayOf } from "../../_dateUtils";
import type { OsmStatus, ReportDetailDto, ReportSummaryDto } from "../../_reviewTypes";
import type { PostboxDoc } from "../../types";

type LatLng = { lat: number; lng: number };

const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function toSummary(
  r: StoredReport,
  names: ReadonlyMap<string, string | null>,
  boxPositions: ReadonlyMap<string, LatLng>
): ReportSummaryDto {
  const d = r.data;
  const postboxId = str(d.postboxId);
  const pos = d.type === "missing_postbox"
    ? (num(d.lat) !== null && num(d.lng) !== null ? { lat: d.lat as number, lng: d.lng as number } : null)
    : (postboxId ? boxPositions.get(postboxId) ?? null : null);
  const hasSuggestedMonarch = "suggestedMonarch" in d && d.suggestedMonarch !== undefined;
  const reviewedBy = str(d.reviewedBy);
  const osmStatus = str(d.osmStatus);
  return {
    id: r.id,
    type: d.type,
    status: d.status,
    createdAtMs: toMs(d.createdAt),
    reporterUid: d.reporterUid,
    reporterName: names.get(d.reporterUid) ?? null,
    lat: pos?.lat ?? null,
    lng: pos?.lng ?? null,
    postboxId,
    currentMonarch: str(d.currentMonarch),
    hasSuggestedMonarch,
    suggestedMonarch: hasSuggestedMonarch ? str(d.suggestedMonarch) : null,
    suggestedReference: str(d.suggestedReference),
    photoCount: Array.isArray(d.photos) ? d.photos.length : 0,
    hasNote: typeof d.note === "string" && d.note.length > 0,
    reviewedAtMs: toMs(d.reviewedAt),
    reviewedBy,
    reviewedByName: reviewedBy ? names.get(reviewedBy) ?? null : null,
    reviewNote: str(d.reviewNote),
    finalMonarch: str(d.finalMonarch),
    finalReference: str(d.finalReference),
    osmStatus: osmStatus === "not_started" || osmStatus === "changeset_generated" || osmStatus === "changeset_failed" ? (osmStatus as OsmStatus) : null,
    rescoredClaims: num(d.rescoredClaims),
    affectedUsers: num(d.affectedUsers),
    rescoreTotalDelta: num(d.rescoreTotalDelta),
    osmUploadedAtMs: toMs(d.osmUploadedAt),
    osmSkippedAtMs: toMs(d.osmSkippedAt),
  };
}

export function toDetail(
  r: StoredReport,
  names: ReadonlyMap<string, string | null>,
  boxPositions: ReadonlyMap<string, LatLng>,
  postbox: { id: string; data: PostboxDoc & Record<string, unknown> } | null
): ReportDetailDto {
  const d = r.data;
  const photos = Array.isArray(d.photos) ? d.photos : [];
  const boxPos = postbox ? getLatLng(postbox.data.geopoint) : null;
  return {
    ...toSummary(r, names, boxPositions),
    note: str(d.note),
    // Distances/EXIF analysis come with the context call; here, metadata only.
    photos: photos.map((p, index) => ({
      index,
      exifLat: num(p.exifLat),
      exifLng: num(p.exifLng),
      takenAt: str(p.takenAt),
      distanceM: null,
      hoursBeforeReport: null,
    })),
    accuracyMeters: num(d.accuracyMeters),
    overpassId: num(d.overpassId),
    postbox: postbox && boxPos ? postboxInfo(postbox.id, postbox.data, boxPos) : null,
    osmEditUrl: str(d.osmEditUrl),
    osmChangesetPath: str(d.osmChangesetPath),
    osmChangesetId: num(d.osmChangesetId),
    osmNodeId: num(d.osmNodeId),
    osmSkipReason: str(d.osmSkipReason),
    // The retention sweep deletes the photos field outright 30 days after
    // review; submitReport always writes one (possibly []).
    mediaPurged: d.status !== "pending" && !Array.isArray(d.photos),
  };
}

/** Pending queue order: oldest first (first in, first reviewed). */
export function pendingOrder(a: StoredReport, b: StoredReport): number {
  return (toMs(a.data.createdAt) ?? 0) - (toMs(b.data.createdAt) ?? 0) || a.id.localeCompare(b.id);
}

/** History order: most recently reviewed first. */
export function historyOrder(a: StoredReport, b: StoredReport): number {
  return (toMs(b.data.reviewedAt) ?? 0) - (toMs(a.data.reviewedAt) ?? 0) || a.id.localeCompare(b.id);
}

/**
 * The history paging cursor: the last row of the previous page. It needs the
 * id as well as the time, because a batch reject stamps several reports in
 * the same millisecond and a time-only cursor would skip the rest of them.
 */
export interface HistoryCursor {
  ms: number;
  id: string;
}

export function formatHistoryCursor(c: HistoryCursor): string {
  return `${c.ms}:${c.id}`;
}

/** Parses "<ms>:<id>"; anything else (including an old bare-ms cursor) is null. */
export function parseHistoryCursor(raw: string | null): HistoryCursor | null {
  if (raw === null) return null;
  const m = /^(\d{1,16}):(.+)$/.exec(raw);
  return m ? { ms: Number(m[1]), id: m[2] } : null;
}

export interface HistoryQuery {
  status: "accepted" | "rejected" | "all";
  type: "missing_postbox" | "wrong_cypher" | "all";
  /** Only rows after this one in history order: the paging cursor. */
  before: HistoryCursor | null;
  limit: number;
  /** Free-text search (see matchesHistorySearch); null or blank = everything. */
  search?: string | null;
}

/** Lower case, no spaces: "SW1A 1AA" and "sw1a1aa" match. */
const squash = (s: string) => s.toLowerCase().replace(/\s+/g, "");

/** Does a reviewed report match the History search box? It looks at the
 *  report id, the reporter's uid and display name, the postbox id and the
 *  suggested and final references. */
export function matchesHistorySearch(r: StoredReport, search: string, names: ReadonlyMap<string, string | null>): boolean {
  const q = squash(search);
  if (q === "") return true;
  const d = r.data;
  const fields = [r.id, d.reporterUid, names.get(d.reporterUid) ?? null, d.postboxId, d.finalReference, d.suggestedReference];
  return fields.some((f) => typeof f === "string" && squash(f).includes(q));
}

/** True when `r` comes after the cursor row in history order. */
function afterCursor(r: StoredReport, c: HistoryCursor): boolean {
  const ms = toMs(r.data.reviewedAt) ?? 0;
  return ms < c.ms || (ms === c.ms && r.id.localeCompare(c.id) > 0);
}

export function selectHistory(
  all: ReadonlyArray<StoredReport>,
  q: HistoryQuery,
  names: ReadonlyMap<string, string | null> = new Map(),
): { reports: StoredReport[]; nextBefore: HistoryCursor | null } {
  const before = q.before;
  const search = q.search ?? "";
  const rows = all
    .filter((r) => r.data.status !== "pending")
    .filter((r) => matchesHistorySearch(r, search, names))
    .filter((r) => q.status === "all" || r.data.status === q.status)
    .filter((r) => q.type === "all" || r.data.type === q.type)
    .filter((r) => before === null || afterCursor(r, before))
    .sort(historyOrder);
  const page = rows.slice(0, q.limit);
  const last = page[page.length - 1];
  return {
    reports: page,
    nextBefore: rows.length > page.length && last ? { ms: toMs(last.data.reviewedAt) ?? 0, id: last.id } : null,
  };
}

/** For the queue header: reports reviewed today (London) and when the oldest
 *  pending one came in. */
export function queueStats(all: ReadonlyArray<StoredReport>, nowMs: number): { reviewedToday: number; oldestPendingMs: number | null } {
  const today = getLondonDayOf(new Date(nowMs));
  let reviewedToday = 0;
  let oldestPendingMs: number | null = null;
  for (const r of all) {
    if (r.data.status === "pending") {
      const at = toMs(r.data.createdAt);
      if (at !== null && (oldestPendingMs === null || at < oldestPendingMs)) oldestPendingMs = at;
      continue;
    }
    const reviewed = toMs(r.data.reviewedAt);
    if (reviewed !== null && getLondonDayOf(new Date(reviewed)) === today) reviewedToday++;
  }
  return { reviewedToday, oldestPendingMs };
}

/** Accepted reports whose OSM follow-up hasn't been uploaded or skipped. */
export function isOsmPending(r: StoredReport): boolean {
  return r.data.status === "accepted" && r.data.osmUploadedAt === undefined && r.data.osmSkippedAt === undefined;
}
