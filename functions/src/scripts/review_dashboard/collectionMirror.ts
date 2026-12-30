// An in-memory mirror of one Firestore collection, kept live by a listener,
// for the dashboard's read-only views (the same pattern as ReportsStore, which
// adds report-specific caches on top). Resubscribes after a listener error.

import type { firestore } from "firebase-admin";

const RESUBSCRIBE_MS = 5_000;

export interface MirroredDoc {
  id: string;
  data: Record<string, unknown>;
}

export class CollectionMirror {
  private readonly docs = new Map<string, MirroredDoc>();
  private unsubscribe: (() => void) | null = null;
  private stopped = false;
  private retryTimer: NodeJS.Timeout | null = null;
  ready = false;

  constructor(
    private readonly db: firestore.Firestore,
    private readonly collection: string,
    private readonly resubscribeMs: number = RESUBSCRIBE_MS,
  ) {}

  /** Subscribes and resolves once the first snapshot has landed. */
  start(): Promise<void> {
    return new Promise((resolve, reject) => {
      let first = true;
      const subscribe = () => {
        this.retryTimer = null;
        if (this.stopped) return;
        let initial = true;
        this.unsubscribe = this.db.collection(this.collection).onSnapshot(
          (snap) => {
            if (initial) {
              initial = false;
              this.docs.clear();
              for (const d of snap.docs) this.docs.set(d.id, { id: d.id, data: d.data() as Record<string, unknown> });
            } else {
              for (const ch of snap.docChanges()) {
                if (ch.type === "removed") this.docs.delete(ch.doc.id);
                else this.docs.set(ch.doc.id, { id: ch.doc.id, data: ch.doc.data() as Record<string, unknown> });
              }
            }
            this.ready = true;
            if (first) {
              first = false;
              resolve();
            }
          },
          (err) => {
            console.error(`[review-dashboard] ${this.collection} listener failed:`, err.message);
            if (first) {
              first = false;
              reject(err);
              return;
            }
            this.ready = false;
            if (!this.stopped) this.retryTimer = setTimeout(subscribe, this.resubscribeMs);
          },
        );
      };
      subscribe();
    });
  }

  stop(): void {
    this.stopped = true;
    // A pending resubscribe would otherwise listen again after the stop.
    if (this.retryTimer !== null) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.unsubscribe?.();
  }

  all(): MirroredDoc[] {
    return [...this.docs.values()];
  }
}
