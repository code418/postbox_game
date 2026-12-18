// Pure helpers behind the queue: dropping stale responses, keeping the batch
// and selections honest, and wording batch results. Unit tested.

import type { BatchItemResultDto } from "../../functions/src/_reviewTypes";

/**
 * Lets only the newest request's response through. `bump()` marks a local
 * change (a decision): a response to a request that started before it would
 * put the decided report back in the queue, so it is dropped too.
 */
export function createLatestGate(): { begin(): number; bump(): void; isCurrent(token: number): boolean } {
  let seq = 0;
  return {
    begin: () => ++seq,
    bump: () => {
      seq++;
    },
    isCurrent: (token) => token === seq,
  };
}

/** The batch minus reports that are no longer pending, or null if nothing went. */
export function pruneBatch(batch: ReadonlySet<string>, pendingIds: Iterable<string>): Set<string> | null {
  const pending = new Set(pendingIds);
  const next = new Set([...batch].filter((id) => pending.has(id)));
  return next.size === batch.size ? null : next;
}

const REASON: Record<string, string> = {
  "failed-precondition": "already reviewed elsewhere",
  "not-found": "not found",
  unavailable: "blocked by maintenance mode",
  "permission-denied": "refused (admin claim)",
};

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** "Rejected 1 report. 3 failed: 2 already reviewed elsewhere, 1 not found." */
export function summariseBatchResults(results: ReadonlyArray<BatchItemResultDto>): { text: string; ok: boolean } {
  const ok = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok);
  let text = `Rejected ${plural(ok, "report")}.`;
  if (failed.length === 0) return { text, ok: true };
  const byReason = new Map<string, number>();
  for (const f of failed) {
    const label = REASON[f.code ?? ""] ?? f.message ?? "unknown error";
    byReason.set(label, (byReason.get(label) ?? 0) + 1);
  }
  text += ` ${failed.length} failed: ${[...byReason].map(([label, n]) => `${n} ${label}`).join(", ")}.`;
  return { text, ok: false };
}

/** A selection carried across a reload: everything on first load, then the
 *  user's own picks minus rows that have gone. */
export function keepSelection(previous: ReadonlySet<string> | null, rowIds: ReadonlyArray<string>): Set<string> {
  if (previous === null) return new Set(rowIds);
  const ids = new Set(rowIds);
  return new Set([...previous].filter((id) => ids.has(id)));
}

/** How long a toast stays up; null = until dismissed (it carries an action). */
export function toastLifetimeMs(t: { tone: "ok" | "error"; links?: ReadonlyArray<unknown> }): number | null {
  if (t.links && t.links.length > 0) return null;
  return t.tone === "error" ? 15_000 : 9_000;
}
