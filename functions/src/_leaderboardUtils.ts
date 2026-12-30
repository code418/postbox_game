import * as admin from "firebase-admin";

type Firestore = admin.firestore.Firestore;

/** Returns YYYY-MM-DD of the Monday of the week containing the given date string. */
export function getWeekStart(today: string): string {
  const d = new Date(today + "T00:00:00Z");
  const day = d.getUTCDay(); // 0=Sun, 1=Mon...
  const diff = day === 0 ? -6 : 1 - day; // shift to Monday
  d.setUTCDate(d.getUTCDate() + diff);
  return d.toISOString().slice(0, 10);
}

/** Returns YYYY-MM-DD of the 1st of the month containing the given date string. */
export function getMonthStart(today: string): string {
  return today.slice(0, 7) + "-01";
}

/**
 * Returns a stable key string for the given period — used to detect when the
 * period has rolled over so stale entries from the previous period can be
 * discarded.
 *   daily   → "2026-04-11"
 *   weekly  → "week:2026-04-06"  (Monday of the week)
 *   monthly → "month:2026-04"
 */
export function getPeriodKey(name: string, startDate: string): string {
  if (name === "daily") return startDate;
  if (name === "weekly") return `week:${startDate}`;
  return `month:${startDate.slice(0, 7)}`;
}

/** A user's avatar: {slot: part id}. Embedded in leaderboard entries so the
 *  global tab can draw avatars without reading every users/{uid}. */
export type AvatarMap = Record<string, string>;

/** Avatar slots. Keep in step with AvatarSlot in lib/avatar/avatar_config.dart
 *  and validAvatar in firestore.rules (pinned by cross_language_sync_test). */
export const AVATAR_SLOTS = [
  "bg", "skin", "head", "hair", "hairColor",
  "eyes", "nose", "facial", "glasses", "hat",
] as const;

/**
 * The storable part of a client-written `users/{uid}.avatar`: known slots with
 * short plain ids, or undefined when there are none. Leaderboard documents are
 * shared, so nothing a player writes goes into one unchecked. Part ids are not
 * checked against the catalogue, so new art needs no functions deploy.
 */
export function sanitiseAvatar(raw: unknown): AvatarMap | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const out: AvatarMap = {};
  for (const slot of AVATAR_SLOTS) {
    const id = (raw as Record<string, unknown>)[slot];
    if (typeof id === "string" && /^[A-Za-z0-9_-]{1,32}$/.test(id)) out[slot] = id;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export interface LeaderboardEntry {
  uid: string;
  displayName: string;
  points: number;
  avatar?: AvatarMap;
}

/**
 * Pure function: upsert a user's entry into a period leaderboard snapshot.
 * Exported for unit testing. The Firestore transaction wrapper calls this
 * with the existing snapshot entries, then writes the returned array.
 *
 * - Removes any prior entry for `uid`.
 * - Adds a new entry if `userPoints > 0`; omits it if zero (name-change
 *   before first claim in a period should not add a 0-point entry).
 * - Sorts descending by points, with ties broken deterministically by `uid`
 *   (ascending) so two users on identical scores get a stable ranking that
 *   doesn't shift on every leaderboard refresh.
 * - Caps at `limit` entries (default 100).
 */
export function mergePeriodEntries(
  existing: LeaderboardEntry[],
  uid: string,
  displayName: string,
  userPoints: number,
  limit = 100,
  avatar?: AvatarMap
): LeaderboardEntry[] {
  const others = existing.filter((e) => e.uid !== uid);
  return [
    ...others,
    ...(userPoints > 0
      ? [{ uid, displayName, points: userPoints, ...(avatar ? { avatar } : {}) }]
      : []),
  ]
    .sort((a, b) => (b.points - a.points) || (a.uid < b.uid ? -1 : a.uid > b.uid ? 1 : 0))
    .slice(0, limit);
}

export interface PeriodSums {
  dailyPoints: number;
  weeklyPoints: number;
  monthlyPoints: number;
}

/**
 * Recomputes the current user's total points for each leaderboard period from
 * the claims collection, upserts their entry in leaderboards/{period}, and
 * returns the authoritative period sums so callers can write them to
 * users/{uid} alongside the lifetime counters.
 *
 * Returning the sums lets startScoring SET dailyPoints/weeklyPoints/
 * monthlyPoints directly instead of using FieldValue.increment — the sum is
 * the source of truth, so it can't drift away from the claims collection.
 */
export async function updateUserLeaderboards(
  uid: string,
  displayName: string,
  today: string,
  db: Firestore,
  avatar?: AvatarMap
): Promise<PeriodSums> {
  const weekStart = getWeekStart(today);
  const monthStart = getMonthStart(today);

  const periods: Array<{ name: "daily" | "weekly" | "monthly"; startDate: string; exact?: boolean }> = [
    { name: "daily", startDate: today, exact: true },
    { name: "weekly", startDate: weekStart },
    { name: "monthly", startDate: monthStart },
  ];

  // allSettled so a single period failure doesn't abort the other two.
  // Each period's sum is computed before its transaction runs, so a
  // leaderboard write failure does not lose the sum — callers still get
  // authoritative totals for users/{uid}.
  const results = await Promise.allSettled(
    periods.map(async ({ name, startDate, exact }) => {
      // Sum points from claims for this user in the period.
      // Daily: equality query. Weekly/monthly: range query with an upper bound
      // of today to exclude any claims that somehow carry a future dailyDate.
      const claimsSnap = await (exact
        ? db.collection("claims").where("userid", "==", uid).where("dailyDate", "==", startDate)
        : db.collection("claims").where("userid", "==", uid).where("dailyDate", ">=", startDate).where("dailyDate", "<=", today)
      ).get();

      const userPoints = claimsSnap.docs.reduce(
        (sum, d) => sum + ((d.data().points as number | undefined) ?? 0),
        0
      );

      const leaderboardRef = db.collection("leaderboards").doc(name);
      const currentPeriodKey = getPeriodKey(name, startDate);

      try {
        await db.runTransaction(async (tx) => {
          const leaderboardSnap = await tx.get(leaderboardRef);
          const data = leaderboardSnap.data();

          // If the stored periodKey differs from the current period, the leaderboard
          // belongs to a previous period — discard all stale entries so users who
          // haven't played this period don't carry over old scores.
          const storedPeriodKey = data?.periodKey as string | undefined;
          const existing: LeaderboardEntry[] =
            storedPeriodKey === currentPeriodKey
              ? ((data?.entries as LeaderboardEntry[]) ?? [])
              : [];

          // Upsert this user's entry, or remove it if they have 0 points (e.g.
          // updateDisplayName called before any claim in this period).
          const updatedEntries = mergePeriodEntries(existing, uid, displayName, userPoints, 100, avatar);
          tx.set(leaderboardRef, { periodKey: currentPeriodKey, entries: updatedEntries }, { merge: false });
        });
      } catch (err) {
        console.error(`leaderboard period update failed (${name}):`, err);
      }

      return { name, userPoints };
    })
  );

  const sums: PeriodSums = { dailyPoints: 0, weeklyPoints: 0, monthlyPoints: 0 };
  for (const result of results) {
    if (result.status === "fulfilled") {
      const { name, userPoints } = result.value;
      if (name === "daily") sums.dailyPoints = userPoints;
      else if (name === "weekly") sums.weeklyPoints = userPoints;
      else sums.monthlyPoints = userPoints;
    } else {
      console.error("leaderboard period update failed:", result.reason);
    }
  }
  return sums;
}

/**
 * Slugify a UK county / unitary authority name into the form used as the
 * Firestore document ID under leaderboards/lifetime_by_county/{slug} and
 * users/{uid}/countyStats/{slug}.
 *
 * Lower-cases, strips diacritics, and collapses non-alphanumeric runs to a
 * single hyphen. Must stay in sync with the slug() helper in
 * functions/util/county_lookup.js (server import) and the slugs baked into
 * assets/uk_counties_simplified.geojson (Flutter heatmap).
 *
 *   "City of Edinburgh"   → "city-of-edinburgh"
 *   "Bristol, City of"    → "bristol-city-of"
 *   "  Cornwall  "        → "cornwall"
 */
export function countySlug(name: string): string | null {
  if (!name) return null;
  const slug = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return slug || null;
}

export interface LifetimeLeaderboardEntry {
  uid: string;
  displayName: string;
  uniquePostboxesClaimed: number;
  totalPoints: number;
  avatar?: AvatarMap;
}

/**
 * Pure function: upsert a user's entry into the lifetime leaderboard snapshot.
 * Exported for unit testing.
 *
 * - Removes any prior entry for `uid`.
 * - Adds an entry if either `uniquePostboxesClaimed > 0` or `totalPoints > 0`.
 * - Sorts descending by `uniquePostboxesClaimed`, then descending by
 *   `totalPoints`, then ascending by `uid` so identical scores get a stable
 *   ranking that doesn't shift on every leaderboard refresh.
 * - Caps at `limit` entries (default 100).
 */
export function mergeLifetimeEntries(
  existing: LifetimeLeaderboardEntry[],
  uid: string,
  displayName: string,
  uniquePostboxesClaimed: number,
  totalPoints: number,
  limit = 100,
  avatar?: AvatarMap
): LifetimeLeaderboardEntry[] {
  const others = existing.filter((e) => e.uid !== uid);
  return [
    ...others,
    ...(uniquePostboxesClaimed > 0 || totalPoints > 0
      ? [{ uid, displayName, uniquePostboxesClaimed, totalPoints, ...(avatar ? { avatar } : {}) }]
      : []),
  ]
    .sort((a, b) => {
      if (b.uniquePostboxesClaimed !== a.uniquePostboxesClaimed) {
        return b.uniquePostboxesClaimed - a.uniquePostboxesClaimed;
      }
      if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
      return a.uid < b.uid ? -1 : a.uid > b.uid ? 1 : 0;
    })
    .slice(0, limit);
}

