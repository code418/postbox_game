// GET /api/flags: the Flags view (read-only). The moderationFlags mirror is
// started on first use, so a problem with that listener never blocks the
// dashboard from starting.

import { ABUSE_THRESHOLDS, toFlagDto } from "../../../_flagsReview";
import type { FlagsResponseDto } from "../../../_reviewTypes";
import { sendJson, type Route } from "../_http";
import type { CollectionMirror } from "../collectionMirror";
import type { ReportsStore } from "../reportsStore";

export interface FlagDeps {
  flags: CollectionMirror;
  /** For display names (cached for 10 minutes). */
  store: ReportsStore;
}

export function flagRoutes(d: FlagDeps): Route[] {
  let started: Promise<void> | null = null;
  const ensureStarted = () => {
    if (!started) {
      started = d.flags.start().catch((e: unknown) => {
        started = null; // try again on the next request
        throw e;
      });
    }
    return started;
  };
  return [
    {
      method: "GET",
      pattern: /^\/api\/flags$/,
      handler: async ({ res }) => {
        await ensureStarted();
        const flags = d.flags
          .all()
          .map((f) => toFlagDto(f.id, f.data))
          .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
        const uids = [...new Set(flags.map((f) => f.uid).filter((u): u is string => u !== null))];
        const names = await d.store.resolveNames(uids);
        const body: FlagsResponseDto = {
          flags,
          thresholds: ABUSE_THRESHOLDS,
          names: Object.fromEntries(names),
          listenerUp: d.flags.ready,
        };
        sendJson(res, 200, body);
      },
    },
  ];
}
