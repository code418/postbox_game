// GET /api/players?q= and /api/players/:uid: the Players view (read-only).

import type { Firestore } from "firebase-admin/firestore";
import { buildPlayerProfile, searchPlayers } from "../../../_playerContext";
import type { AuthLike, StoredReport } from "../../../_reportContext";
import type { PlayerProfileDto, ReportSummaryDto } from "../../../_reviewTypes";
import { historyOrder } from "../_dto";
import { HttpError, requireId, sendJson, type Route } from "../_http";
import type { ReportsStore } from "../reportsStore";

export interface PlayerDeps {
  db: Firestore;
  auth: AuthLike;
  store: ReportsStore;
  /** Report docs → summaries (resolves names and box positions). */
  summarise: (rows: StoredReport[]) => Promise<ReportSummaryDto[]>;
}

export function playerRoutes(d: PlayerDeps): Route[] {
  return [
    {
      method: "GET",
      pattern: /^\/api\/players$/,
      handler: async ({ res, query }) => {
        const q = (query.get("q") ?? "").slice(0, 128);
        sendJson(res, 200, { players: await searchPlayers(d.db, q) });
      },
    },
    {
      method: "GET",
      pattern: /^\/api\/players\/([^/]+)$/,
      handler: async ({ res, params }) => {
        const uid = requireId(params[0], "uid");
        if (uid.length > 128) throw new HttpError(400, "invalid-argument", "Invalid uid");
        const all = d.store.all();
        // Pending first (newest first within), then reviewed, newest first.
        const theirs = all
          .filter((r) => r.data.reporterUid === uid)
          .sort((a, b) => Number(b.data.status === "pending") - Number(a.data.status === "pending") || historyOrder(a, b));
        const [profile, reports] = await Promise.all([buildPlayerProfile(d.db, d.auth, uid, all), d.summarise(theirs)]);
        const body: PlayerProfileDto = { ...profile, reports };
        sendJson(res, 200, body);
      },
    },
  ];
}
