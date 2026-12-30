// The review dashboard's Players view: find a player, then see their account,
// standing and recent claims in one place. Read-only. Like the reporter panel
// (buildReporterContext, reused here), it never returns email or phone.

import type { Firestore } from "firebase-admin/firestore";
import { normaliseInviteCode } from "./invites";
import { buildReporterContext, type AuthLike, type StoredReport } from "./_reportContext";
import type { PlayerClaimDto, PlayerHitDto, PlayerProfileDto } from "./_reviewTypes";

export const PLAYER_SEARCH_LIMIT = 20;
export const PLAYER_CLAIMS_LIMIT = 500;

const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/**
 * Players matching `raw`: an invite code (as typed in the app, so hyphens and
 * I/L/O look-alikes are fine), an exact uid, or the start of a display name.
 * Name matching is case-sensitive in Firestore, so a lower-case search also
 * tries a capitalised first letter.
 */
export async function searchPlayers(db: Firestore, raw: string): Promise<PlayerHitDto[]> {
  const q = raw.trim();
  if (q === "") return [];
  const hits = new Map<string, PlayerHitDto>();
  const add = (uid: string, displayName: string | null, matchedBy: PlayerHitDto["matchedBy"]) => {
    if (!hits.has(uid)) hits.set(uid, { uid, displayName, matchedBy });
  };
  const nameOf = async (uid: string) => str((await db.collection("users").doc(uid).get()).data()?.displayName);

  const code = normaliseInviteCode(q);
  if (code !== null) {
    const invite = await db.collection("invites").doc(code).get();
    const uid = str(invite.data()?.uid);
    if (invite.exists && uid) add(uid, await nameOf(uid), "invite");
  }

  if (!q.includes("/") && q.length <= 128) {
    const user = await db.collection("users").doc(q).get();
    if (user.exists) add(q, str(user.data()?.displayName), "uid");
  }

  const variants = [...new Set([q, q.charAt(0).toUpperCase() + q.slice(1)])];
  const byName = await Promise.all(
    variants.map((v) =>
      db.collection("users").where("displayName", ">=", v).where("displayName", "<", `${v}\uf8ff`).limit(PLAYER_SEARCH_LIMIT).get(),
    ),
  );
  for (const snap of byName) for (const d of snap.docs) add(d.id, str(d.data()?.displayName), "name");

  return [...hits.values()].slice(0, PLAYER_SEARCH_LIMIT);
}

/** One player's profile: the reporter context plus friends and recent claims. */
export async function buildPlayerProfile(
  db: Firestore,
  auth: AuthLike,
  uid: string,
  allReports: ReadonlyArray<StoredReport>,
): Promise<Omit<PlayerProfileDto, "reports">> {
  const [reporter, userSnap, claimSnap] = await Promise.all([
    buildReporterContext(db, auth, uid, allReports, null),
    db.collection("users").doc(uid).get(),
    // Uses the existing (userid, timestamp DESC) index.
    db.collection("claims").where("userid", "==", uid).orderBy("timestamp", "desc").limit(PLAYER_CLAIMS_LIMIT + 1).get(),
  ]);
  const friends = userSnap.exists ? (userSnap.data() as { friends?: unknown }).friends : undefined;
  const docs = claimSnap.docs.slice(0, PLAYER_CLAIMS_LIMIT);
  const claims: PlayerClaimDto[] = docs.map((d) => {
    const c = d.data() as Record<string, unknown>;
    const box = str(c.postboxes);
    return {
      id: d.id,
      dailyDate: str(c.dailyDate),
      points: num(c.points),
      monarch: str(c.monarch),
      postboxId: box ? box.replace(/^\/postbox\//, "") : null,
      lat: num(c.userLat),
      lng: num(c.userLng),
      offline: c.offline === true,
    };
  });
  return {
    reporter,
    friendsCount: Array.isArray(friends) ? friends.length : userSnap.exists ? 0 : null,
    claims,
    claimsTruncated: claimSnap.docs.length > PLAYER_CLAIMS_LIMIT,
  };
}
