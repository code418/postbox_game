// Groups pending reports that are probably about the same postbox, so one can
// be accepted and the rest rejected as duplicates. Pure, unit tested.

import type { ReportSummaryDto } from "../../functions/src/_reviewTypes";
import { metresBetween } from "./geo.ts";

/** New-box reports this close are treated as one spot (the 30 m map ring). */
export const CLUSTER_RADIUS_M = 30;

export interface ReportCluster {
  /** "spot": new-box reports near each other; "box": cypher reports on one box. */
  kind: "spot" | "box";
  /** In queue order. */
  memberIds: string[];
}

/** Clusters of two or more: new-box reports single-linked within `radiusM`,
 *  cypher reports by postbox. Rows are assumed to be in queue order. */
export function findClusters(rows: ReadonlyArray<ReportSummaryDto>, radiusM = CLUSTER_RADIUS_M): ReportCluster[] {
  const clusters: ReportCluster[] = [];

  // New boxes: union-find over every pair within the radius.
  const spots = rows.filter((r) => r.type === "missing_postbox" && r.lat !== null && r.lng !== null);
  const parent = spots.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < spots.length; i++) {
    for (let j = i + 1; j < spots.length; j++) {
      const a = spots[i];
      const b = spots[j];
      if (metresBetween({ lat: a.lat as number, lng: a.lng as number }, { lat: b.lat as number, lng: b.lng as number }) <= radiusM) {
        parent[find(j)] = find(i);
      }
    }
  }
  const groups = new Map<number, string[]>();
  spots.forEach((r, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), r.id]));
  for (const ids of groups.values()) if (ids.length > 1) clusters.push({ kind: "spot", memberIds: ids });

  // Cypher reports: by postbox.
  const byBox = new Map<string, string[]>();
  for (const r of rows) {
    if (r.type === "wrong_cypher" && r.postboxId) byBox.set(r.postboxId, [...(byBox.get(r.postboxId) ?? []), r.id]);
  }
  for (const ids of byBox.values()) if (ids.length > 1) clusters.push({ kind: "box", memberIds: ids });

  // Order clusters by their first member's place in the queue.
  const pos = new Map(rows.map((r, i) => [r.id, i]));
  return clusters.sort((a, b) => (pos.get(a.memberIds[0]) ?? 0) - (pos.get(b.memberIds[0]) ?? 0));
}

export function clusterOf(id: string, clusters: ReadonlyArray<ReportCluster>): ReportCluster | null {
  return clusters.find((c) => c.memberIds.includes(id)) ?? null;
}

/** Queue order, except that each cluster's members follow its first member. */
export function orderByCluster(rows: ReadonlyArray<ReportSummaryDto>, clusters: ReadonlyArray<ReportCluster>): ReportSummaryDto[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const placed = new Set<string>();
  const out: ReportSummaryDto[] = [];
  for (const r of rows) {
    if (placed.has(r.id)) continue;
    const c = clusterOf(r.id, clusters);
    for (const id of c ? c.memberIds : [r.id]) {
      const m = byId.get(id);
      if (m && !placed.has(id)) {
        placed.add(id);
        out.push(m);
      }
    }
  }
  return out;
}

/**
 * The reports an accept of `reportId` may reject as its duplicates: the other
 * members still in `rows` (the queue). For new boxes, only those within
 * `radiusM` of this report itself. Clusters chain, so a member can sit 30 m+
 * away and be a different box.
 */
export function duplicatesFor(
  reportId: string,
  cluster: ReportCluster,
  rows: ReadonlyArray<ReportSummaryDto>,
  radiusM = CLUSTER_RADIUS_M,
): string[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const self = byId.get(reportId);
  return cluster.memberIds.filter((id) => {
    if (id === reportId) return false;
    const other = byId.get(id);
    if (!other) return false;
    if (cluster.kind === "box") return true;
    if (!self || self.lat === null || self.lng === null || other.lat === null || other.lng === null) return false;
    return metresBetween({ lat: self.lat, lng: self.lng }, { lat: other.lat, lng: other.lng }) <= radiusM;
  });
}
