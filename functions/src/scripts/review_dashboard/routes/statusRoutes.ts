// GET /api/status: the Status view (read-only).

import type { Firestore } from "firebase-admin/firestore";
import type { GameConfig } from "../../../_config";
import { loadOpsStatus } from "../../../_opsStatus";
import type { OpsStatusDto } from "../../../_reviewTypes";
import { queueStats } from "../_dto";
import { sendJson, type Route } from "../_http";
import type { ReportsStore } from "../reportsStore";

export interface StatusDeps {
  db: Firestore;
  store: ReportsStore;
  getConfig: () => Promise<GameConfig>;
  getClientTemplate: () => Promise<{ parameters?: Record<string, { defaultValue?: unknown } | undefined> }>;
}

export function statusRoutes(d: StatusDeps): Route[] {
  return [
    {
      method: "GET",
      pattern: /^\/api\/status$/,
      handler: async ({ res }) => {
        const now = Date.now();
        const all = d.store.all();
        const stats = queueStats(all, now);
        const reports: OpsStatusDto["reports"] = {
          listenerUp: d.store.ready,
          pending: all.filter((r) => r.data.status === "pending").length,
          reviewedToday: stats.reviewedToday,
          oldestPendingMs: stats.oldestPendingMs,
        };
        sendJson(res, 200, await loadOpsStatus(d.db, d.getClientTemplate, await d.getConfig(), reports, now));
      },
    },
  ];
}
