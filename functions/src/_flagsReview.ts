// Wire form of anti-cheat flags (moderationFlags/{id}, written in shadow mode
// by onClaimCreated in abuse.ts) for the review dashboard's Flags view, and
// the thresholds that wrote them. Read-only: reviewing a flag stays with the
// app's reviewFlag callable for now.

import {
  CLUSTER_MIN_REPEATS,
  OUT_OF_WINDOW_MS,
  REPEATED_DEVICE_MIN_ACCOUNTS,
  SHADOW_TRAVEL_FLAG_M_PER_MIN,
} from "./_abuseSignals";
import { toMs } from "./_reportContext";
import type { FlagDto, FlagThresholdsDto } from "./_reviewTypes";

/** The tunable thresholds behind the stored flags (see _abuseSignals.ts). */
export const ABUSE_THRESHOLDS: FlagThresholdsDto = {
  travelSpeedMPerMin: SHADOW_TRAVEL_FLAG_M_PER_MIN,
  clockSkewMs: OUT_OF_WINDOW_MS,
  coordRepeatCount: CLUSTER_MIN_REPEATS,
  deviceAccountCount: REPEATED_DEVICE_MIN_ACCOUNTS,
};

const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function toFlagDto(id: string, d: Record<string, unknown>): FlagDto {
  const s = (d.signals ?? {}) as Record<string, unknown>;
  return {
    id,
    uid: str(d.uid),
    claimId: str(d.claimId),
    reasons: Array.isArray(d.reasons) ? d.reasons.filter((r): r is string => typeof r === "string") : [],
    severity: str(d.severity),
    shadow: d.shadow === true,
    signals: {
      travelSpeedMPerMin: num(s.travelSpeedMPerMin),
      clockSkewMs: num(s.clockSkewMs),
      coordRepeatCount: num(s.coordRepeatCount),
      deviceAccountCount: num(s.deviceAccountCount),
      queuedForMs: num(s.queuedForMs),
      batchSpeedCv: num(s.batchSpeedCv),
    },
    lat: num(d.lat),
    lng: num(d.lng),
    createdAtMs: toMs(d.createdAt),
    reviewed: d.reviewed === true,
    reviewedBy: str(d.reviewedBy),
    action: str(d.action),
    reviewNote: str(d.reviewNote),
  };
}
