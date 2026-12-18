// The review dashboard's Status view: the switches and scheduled jobs an
// admin usually checks in three consoles, in one read-only summary.
// Maintenance mode in both Remote Config templates, the scoring config the
// functions actually use, and where this year's Unpacked recap stands.

import type { Firestore } from "firebase-admin/firestore";
import { KNOWN_MONARCHS } from "./_getPoints";
import {
  KEY_MAINTENANCE_MODE,
  KEY_UNPACKED_ENABLED,
  KEY_UNPACKED_NOTIFY_ENABLED,
  clientTemplateFlag,
  resolvePointsForMonarch,
  type GameConfig,
} from "./_config";
import { getLondonDayOf } from "./_dateUtils";
import { isWithinWindow, recapYearToBuild, unpackedWindow } from "./_unpacked";
import { toMs } from "./_reportContext";
import type { OpsStatusDto } from "./_reviewTypes";

type ClientTemplate = { parameters?: Record<string, { defaultValue?: unknown } | undefined> };

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/**
 * Reads what the Status view shows. `getClientTemplate` is
 * admin.remoteConfig().getTemplate(): if it fails, the client-template
 * values come back null with the reason, and the rest still loads.
 */
export async function loadOpsStatus(
  db: Firestore,
  getClientTemplate: () => Promise<ClientTemplate>,
  config: GameConfig,
  reports: OpsStatusDto["reports"],
  nowMs: number,
): Promise<OpsStatusDto> {
  const today = getLondonDayOf(new Date(nowMs));
  const year = recapYearToBuild(today);
  const window = unpackedWindow(year);

  let template: ClientTemplate | null = null;
  let clientTemplateError: string | null = null;
  try {
    template = await getClientTemplate();
  } catch (e) {
    clientTemplateError = (e as Error).message;
  }
  const flag = (key: string) => (template === null ? null : clientTemplateFlag(template, key));

  const [summarySnap, notifySnap] = await Promise.all([
    db.collection("unpacked").doc(String(year)).get(),
    db.collection("notificationState").doc("unpacked").get(),
  ]);
  const summary = summarySnap.exists ? (summarySnap.data() as Record<string, unknown>) : null;
  const sentYears = (notifySnap.exists ? (notifySnap.data() as { sentYears?: unknown }).sentYears : undefined) ?? [];

  return {
    generatedAtMs: nowMs,
    clientTemplateError,
    maintenance: { server: config.maintenanceMode, client: flag(KEY_MAINTENANCE_MODE) },
    scoring: {
      pointsOverrideActive: config.pointsOverride !== null,
      points: KNOWN_MONARCHS.map((key) => ({ key, points: resolvePointsForMonarch(config, key) })),
      plainPoints: resolvePointsForMonarch(config, null),
      claimRadiusMeters: config.claimRadiusMeters,
    },
    offline: { killed: config.offlineClaimsKilled, graceHours: config.offlineGraceHours, maxPerDay: config.maxOfflineClaimsPerDay },
    unpacked: {
      year,
      availableFrom: window.availableFrom,
      availableUntil: window.availableUntil,
      open: isWithinWindow(today, window),
      enabledFlag: flag(KEY_UNPACKED_ENABLED),
      notifyFlag: flag(KEY_UNPACKED_NOTIFY_ENABLED),
      built: summary === null
        ? null
        : {
            throughDate: typeof summary.throughDate === "string" ? summary.throughDate : null,
            generatedAtMs: toMs(summary.generatedAt),
            players: num(summary.players),
            totalClaims: num(summary.totalClaims),
          },
      launchPushSent: Array.isArray(sentYears) && sentYears.includes(year),
    },
    reports,
  };
}
