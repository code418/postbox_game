import { test } from "node:test";
import assert from "node:assert/strict";
import type { FlagDto, FlagThresholdsDto } from "../../functions/src/_reviewTypes";
import { aggregateFlags, filterFlags, weekStart, whatIf } from "./flags.ts";

const signals = { travelSpeedMPerMin: 0, clockSkewMs: 0, coordRepeatCount: 0, deviceAccountCount: 0, queuedForMs: 0, batchSpeedCv: 0 };
const flag = (id: string, over: Partial<FlagDto> = {}): FlagDto => ({
  id, uid: "u1", claimId: "c", reasons: [], severity: "low", shadow: true, signals, lat: null, lng: null,
  createdAtMs: Date.UTC(2026, 11, 16), reviewed: false, reviewedBy: null, action: null, reviewNote: null, ...over,
});
const thresholds: FlagThresholdsDto = { travelSpeedMPerMin: 1500, clockSkewMs: 120_000, coordRepeatCount: 3, deviceAccountCount: 3 };

const flags = [
  flag("fast", { uid: "u1", reasons: ["impossible_travel"], severity: "high", signals: { ...signals, travelSpeedMPerMin: 2000 } }),
  flag("faster", { uid: "u2", reasons: ["impossible_travel"], severity: "high", signals: { ...signals, travelSpeedMPerMin: 9000 } }),
  flag("both", { uid: "u2", reasons: ["impossible_travel", "coord_cluster"], severity: "med", signals: { ...signals, travelSpeedMPerMin: 1600, coordRepeatCount: 5 }, reviewed: true }),
  flag("queued", { uid: "u3", reasons: ["queued_near_ceiling"], createdAtMs: Date.UTC(2026, 11, 7) }),
];

test("filters by review state, severity, reason and player", () => {
  const names = { u1: "Pat", u2: "Sam" };
  assert.deepEqual(filterFlags(flags, { reviewed: "unreviewed", severity: "all", reason: "all", player: "" }, names).map((f) => f.id), ["fast", "faster", "queued"]);
  assert.deepEqual(filterFlags(flags, { reviewed: "all", severity: "high", reason: "all", player: "" }, names).map((f) => f.id), ["fast", "faster"]);
  assert.deepEqual(filterFlags(flags, { reviewed: "all", severity: "all", reason: "coord_cluster", player: "" }, names).map((f) => f.id), ["both"]);
  assert.deepEqual(filterFlags(flags, { reviewed: "all", severity: "all", reason: "all", player: "sam" }, names).map((f) => f.id), ["faster", "both"], "by name");
  assert.deepEqual(filterFlags(flags, { reviewed: "all", severity: "all", reason: "all", player: "u3" }, names).map((f) => f.id), ["queued"], "by uid");
});

test("totals by reason, severity, week and player", () => {
  const a = aggregateFlags(flags);
  assert.equal(a.total, 4);
  assert.equal(a.unreviewed, 3);
  assert.deepEqual(a.byReason, { impossible_travel: 3, coord_cluster: 1, queued_near_ceiling: 1 });
  assert.deepEqual(a.bySeverity, { high: 2, med: 1, low: 1 });
  assert.deepEqual(a.byWeek, [{ weekStart: "2026-12-07", count: 1 }, { weekStart: "2026-12-14", count: 3 }]);
  assert.deepEqual(a.topPlayers[0], { uid: "u2", count: 2 });
});

test("weeks start on Monday", () => {
  assert.equal(weekStart(Date.UTC(2026, 11, 13)), "2026-12-07", "a Sunday belongs to the week before");
  assert.equal(weekStart(Date.UTC(2026, 11, 14)), "2026-12-14");
});

test("what-if: loosening a threshold drops the flags that no longer breach it", () => {
  assert.deepEqual(whatIf(flags, thresholds), { flags: 4, players: 3, byReason: { impossible_travel: 3, coord_cluster: 1, queued_near_ceiling: 1 } });
  // At 2000 m/min, the 1600 breach goes, but "both" still fires on coord_cluster.
  const looser = whatIf(flags, { ...thresholds, travelSpeedMPerMin: 2000 });
  assert.deepEqual(looser, { flags: 4, players: 3, byReason: { impossible_travel: 2, coord_cluster: 1, queued_near_ceiling: 1 } });
  const loosest = whatIf(flags, { ...thresholds, travelSpeedMPerMin: 10_000, coordRepeatCount: 10 });
  assert.deepEqual(loosest, { flags: 1, players: 1, byReason: { queued_near_ceiling: 1 } }, "reasons with no tunable threshold always stay");
});
