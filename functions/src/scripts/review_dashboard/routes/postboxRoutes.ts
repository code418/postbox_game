// The Postboxes view: lookup, one box's detail, and data health (read-only).

import type { Firestore } from "firebase-admin/firestore";
import { lookupPostboxes, postboxDetail, runDataHealth } from "../../../_dataHealth";
import type { StoredReport } from "../../../_reportContext";
import type { DataHealthDto, PostboxDetailDto, ReportSummaryDto } from "../../../_reviewTypes";
import { historyOrder } from "../_dto";
import { HttpError, requireId, sendJson, type Route } from "../_http";
import type { ReportsStore } from "../reportsStore";

export const DATA_HEALTH_TTL_MS = 10 * 60 * 1000;

export interface PostboxDeps {
  db: Firestore;
  store: ReportsStore;
  summarise: (rows: StoredReport[]) => Promise<ReportSummaryDto[]>;
}

export function postboxRoutes(d: PostboxDeps): Route[] {
  let health: { at: number; body: DataHealthDto } | null = null;
  return [
    {
      method: "GET",
      pattern: /^\/api\/postboxes$/,
      handler: async ({ res, query }) => {
        sendJson(res, 200, { postboxes: await lookupPostboxes(d.db, query.get("q") ?? "") });
      },
    },
    {
      method: "GET",
      pattern: /^\/api\/postboxes\/([^/]+)$/,
      handler: async ({ res, params }) => {
        const id = requireId(params[0], "postbox id");
        const detail = await postboxDetail(d.db, id);
        if (!detail) throw new HttpError(404, "not-found", "No such postbox");
        const originReport = id.startsWith("manual_") ? id.slice("manual_".length) : null;
        const about = d.store
          .all()
          .filter((r) => r.data.postboxId === id || r.id === originReport)
          .sort(historyOrder);
        const names = await d.store.resolveNames(detail.claims.recent.map((c) => c.uid));
        const body: PostboxDetailDto = {
          ...detail,
          claims: { ...detail.claims, recent: detail.claims.recent.map((c) => ({ ...c, displayName: names.get(c.uid) ?? null })) },
          reports: await d.summarise(about),
        };
        sendJson(res, 200, body);
      },
    },
    {
      method: "GET",
      pattern: /^\/api\/data-health$/,
      // Several collection scans: cached for 10 minutes unless ?refresh=1.
      handler: async ({ res, query }) => {
        const now = Date.now();
        if (!health || query.get("refresh") === "1" || now - health.at > DATA_HEALTH_TTL_MS) {
          health = { at: now, body: await runDataHealth(d.db, now) };
        }
        sendJson(res, 200, health.body);
      },
    },
  ];
}
