// Pure helpers for the Flags view: filtering, totals and the threshold
// what-if. Unit tested.

import type { FlagDto, FlagThresholdsDto } from "../../functions/src/_reviewTypes";

export const REASON_LABEL: Record<string, string> = {
  impossible_travel: "Impossible travel",
  out_of_window: "Clock out of step",
  coord_cluster: "Same spot again and again",
  repeated_device: "Many accounts on one device",
  queued_near_ceiling: "Offline capture flushed near the deadline",
  constant_batch_speed: "Offline batch at a constant speed",
};

export interface FlagFilters {
  reviewed: "all" | "unreviewed" | "reviewed";
  severity: "all" | string;
  reason: "all" | string;
  /** Matches a player's uid or display name, case ignored. */
  player: string;
}

export function filterFlags(flags: ReadonlyArray<FlagDto>, f: FlagFilters, names: Readonly<Record<string, string | null>>): FlagDto[] {
  const p = f.player.trim().toLowerCase();
  return flags.filter((x) =>
    (f.reviewed === "all" || (f.reviewed === "reviewed") === x.reviewed) &&
    (f.severity === "all" || x.severity === f.severity) &&
    (f.reason === "all" || x.reasons.includes(f.reason)) &&
    (p === "" || (x.uid ?? "").toLowerCase().includes(p) || (names[x.uid ?? ""] ?? "").toLowerCase().includes(p)),
  );
}

/** Monday of the (UTC) week, as YYYY-MM-DD. */
export function weekStart(ms: number): string {
  const d = new Date(ms);
  const back = (d.getUTCDay() + 6) % 7; // Monday = 0
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - back)).toISOString().slice(0, 10);
}

const bump = (m: Record<string, number>, k: string) => {
  m[k] = (m[k] ?? 0) + 1;
};

export function aggregateFlags(flags: ReadonlyArray<FlagDto>): {
  total: number;
  unreviewed: number;
  byReason: Record<string, number>;
  bySeverity: Record<string, number>;
  byWeek: Array<{ weekStart: string; count: number }>;
  topPlayers: Array<{ uid: string; count: number }>;
} {
  const byReason: Record<string, number> = {};
  const bySeverity: Record<string, number> = {};
  const weeks: Record<string, number> = {};
  const players: Record<string, number> = {};
  for (const f of flags) {
    f.reasons.forEach((r) => bump(byReason, r));
    bump(bySeverity, f.severity ?? "unknown");
    if (f.createdAtMs !== null) bump(weeks, weekStart(f.createdAtMs));
    if (f.uid) bump(players, f.uid);
  }
  return {
    total: flags.length,
    unreviewed: flags.filter((f) => !f.reviewed).length,
    byReason,
    bySeverity,
    byWeek: Object.entries(weeks).sort(([a], [b]) => a.localeCompare(b)).map(([w, count]) => ({ weekStart: w, count })),
    topPlayers: Object.entries(players)
      .sort(([ua, a], [ub, b]) => b - a || ua.localeCompare(ub))
      .slice(0, 10)
      .map(([uid, count]) => ({ uid, count })),
  };
}

/** Whether a tunable reason would still fire at these thresholds. Reasons
 *  without a tunable threshold, or whose signal wasn't stored, stay. */
function stillFires(reason: string, f: FlagDto, t: FlagThresholdsDto): boolean {
  const s = f.signals;
  switch (reason) {
    case "impossible_travel":
      return s.travelSpeedMPerMin === null || s.travelSpeedMPerMin >= t.travelSpeedMPerMin;
    case "out_of_window":
      return s.clockSkewMs === null || s.clockSkewMs > t.clockSkewMs;
    case "coord_cluster":
      return s.coordRepeatCount === null || s.coordRepeatCount >= t.coordRepeatCount;
    case "repeated_device":
      return s.deviceAccountCount === null || s.deviceAccountCount >= t.deviceAccountCount;
    default:
      return true;
  }
}

/**
 * How many of the stored flags (and players) would still be flagged at other
 * thresholds. Flags only exist where today's thresholds were breached, so this
 * can only show the effect of loosening them.
 */
export function whatIf(flags: ReadonlyArray<FlagDto>, t: FlagThresholdsDto): { flags: number; players: number; byReason: Record<string, number> } {
  const byReason: Record<string, number> = {};
  const players = new Set<string>();
  let count = 0;
  for (const f of flags) {
    const remaining = f.reasons.filter((r) => stillFires(r, f, t));
    if (remaining.length === 0) continue;
    count++;
    if (f.uid) players.add(f.uid);
    remaining.forEach((r) => bump(byReason, r));
  }
  return { flags: count, players: players.size, byReason };
}
