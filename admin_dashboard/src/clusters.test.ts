import { test } from "node:test";
import assert from "node:assert/strict";
import type { ReportSummaryDto } from "../../functions/src/_reviewTypes";
import { clusterOf, duplicatesFor, findClusters, orderByCluster } from "./clusters.ts";

const row = (id: string, over: Partial<ReportSummaryDto> = {}): ReportSummaryDto => ({
  id, type: "missing_postbox", status: "pending", createdAtMs: 1, reporterUid: "u", reporterName: null,
  lat: null, lng: null, postboxId: null, currentMonarch: null, hasSuggestedMonarch: false, suggestedMonarch: null,
  suggestedReference: null, photoCount: 0, hasNote: false, reviewedAtMs: null, reviewedBy: null, reviewedByName: null,
  reviewNote: null, finalMonarch: null, finalReference: null, osmStatus: null, rescoredClaims: null, affectedUsers: null,
  rescoreTotalDelta: null, osmUploadedAtMs: null, osmSkippedAtMs: null, ...over,
});
// ~11 m per 0.0001° of latitude.
const at = (id: string, dLat: number) => row(id, { lat: 51.5 + dLat, lng: -0.12 });

test("new-box reports within 30 m of each other form one cluster, chained", () => {
  const rows = [at("a", 0), at("far", 0.01), at("b", 0.0002), at("c", 0.0004)];
  // a–b is 22 m and b–c is 22 m: a and c are 44 m apart but linked through b.
  const clusters = findClusters(rows);
  assert.equal(clusters.length, 1);
  assert.deepEqual(clusters[0].memberIds, ["a", "b", "c"]);
  assert.equal(clusters[0].kind, "spot");
});

test("cypher reports on the same box form a cluster; types never mix", () => {
  const rows = [
    row("x", { type: "wrong_cypher", postboxId: "osm_1", lat: 51.5, lng: -0.12 }),
    at("near-x", 0),
    row("y", { type: "wrong_cypher", postboxId: "osm_1" }),
    row("z", { type: "wrong_cypher", postboxId: "osm_2" }),
  ];
  const clusters = findClusters(rows);
  assert.deepEqual(clusters.map((c) => [c.kind, c.memberIds]), [["box", ["x", "y"]]]);
});

test("a report with no location is never clustered", () => {
  assert.deepEqual(findClusters([row("a"), row("b")]), []);
});

test("queue order keeps oldest first but pulls each cluster together", () => {
  const rows = [at("a", 0), at("lone", 0.01), at("b", 0.0001)];
  const clusters = findClusters(rows);
  assert.deepEqual(orderByCluster(rows, clusters).map((r) => r.id), ["a", "b", "lone"]);
  assert.equal(clusterOf("b", clusters)?.memberIds.length, 2);
  assert.equal(clusterOf("lone", clusters), null);
});

test("only reports within 30 m of the accepted one are offered as its duplicates", () => {
  // a–b 22 m, b–c 22 m, a–c 44 m: one chained cluster.
  const rows = [at("a", 0), at("b", 0.0002), at("c", 0.0004)];
  const [cluster] = findClusters(rows);
  assert.deepEqual(duplicatesFor("a", cluster, rows), ["b"], "c is 44 m from a: maybe another box");
  assert.deepEqual(duplicatesFor("b", cluster, rows), ["a", "c"]);
  assert.deepEqual(duplicatesFor("a", cluster, rows.filter((r) => r.id !== "b")), [], "only reports still in the queue");
});

test("every other report on the same box is a duplicate", () => {
  const rows = [row("x", { type: "wrong_cypher", postboxId: "osm_1" }), row("y", { type: "wrong_cypher", postboxId: "osm_1" })];
  const [cluster] = findClusters(rows);
  assert.deepEqual(duplicatesFor("x", cluster, rows), ["y"]);
});
