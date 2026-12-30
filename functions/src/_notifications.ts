import "./adminInit";
import { monitorAppCheck } from "./_appCheck";
import * as admin from "firebase-admin";
import * as functions from "firebase-functions";
import { onDocumentUpdated } from "firebase-functions/v2/firestore";
import { FIRESTORE_TRIGGER_REGION } from "./_region";
import { getTodayLondon } from "./_dateUtils";

const database = admin.firestore();

// ── Pure helpers (exported for unit testing) ──────────────────────────────

/**
 * Returns the updated fcmTokens array after adding `token`.
 * Deduplicates and caps at `max` (dropping the oldest when over).
 */
export function updateFcmTokens(existing: string[], token: string, max = 5): string[] {
  if (existing.includes(token)) return existing;
  const updated = [...existing, token];
  return updated.length > max ? updated.slice(updated.length - max) : updated;
}

/**
 * The app version a client sent with its token (`PackageInfo.version`, e.g.
 * "1.6.0"), or null when absent or not a short dotted-numeric string. Never
 * throws: builds before the annual recap send no version, and a malformed
 * value is ignored rather than failing the token registration.
 */
export function sanitiseAppVersion(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim();
  return v.length <= 32 && /^\d+(\.\d+){0,3}$/.test(v) ? v : null;
}

/**
 * The fields registerFcmToken merges into `fcmTokens/{uid}`, or null when
 * neither the token list nor the reported app version changed (skip the
 * write). A null [appVersion] (an older build) never clears a stored one.
 */
export function fcmTokenDocUpdate(
  existing: { tokens?: unknown; appVersion?: unknown } | undefined,
  token: string,
  appVersion: string | null,
): { tokens: string[]; appVersion?: string } | null {
  const current = Array.isArray(existing?.tokens) ? (existing.tokens as string[]) : [];
  const tokens = updateFcmTokens(current, token);
  const versionChanged = appVersion !== null && appVersion !== existing?.appVersion;
  if (tokens === current && !versionChanged) return null;
  return appVersion !== null ? { tokens, appVersion } : { tokens };
}

/**
 * Returns UIDs present in `after` but not in `before`.
 */
export function diffFriends(before: string[], after: string[]): string[] {
  const beforeSet = new Set(before);
  return after.filter((f) => !beforeSet.has(f));
}

// ── Internal FCM send helper ──────────────────────────────────────────────

/**
 * The screen a tapped notification opens. The app parses these names
 * (NotificationTarget in lib/services/notification_taps.dart); builds from
 * before targets ignore them and open on their first tab.
 */
export const PUSH_TARGETS = ["claim", "scores", "friends", "unpacked"] as const;
export type PushTarget = typeof PUSH_TARGETS[number];

/**
 * The multicast message for one notification. iOS alerts are silent unless
 * the APNs payload names a sound (Android plays its channel's sound), so
 * `aps.sound` is set to keep the two platforms alike.
 */
export function buildPushMessage(
  tokens: string[],
  title: string,
  body: string,
  target: PushTarget
): admin.messaging.MulticastMessage {
  return {
    tokens,
    notification: { title, body },
    data: { target },
    apns: { payload: { aps: { sound: "default" } } },
  };
}

/**
 * True for the FCM error codes that mean the token will never work again.
 * not-registered: the app was uninstalled or the token revoked;
 * invalid-registration-token: the string was never a valid FCM token.
 */
export function isStaleTokenError(code: string | undefined): boolean {
  return (
    code === "messaging/registration-token-not-registered" ||
    code === "messaging/invalid-registration-token"
  );
}

/**
 * Sends a push notification to all valid FCM tokens registered for `uid`.
 * Prunes any tokens that FCM reports as no longer registered.
 *
 * Tokens are stored in a separate `fcmTokens/{uid}` collection rather than
 * on the user document so they are not exposed to other authenticated users
 * through the world-readable `users/{uid}` Firestore rules.
 */
export async function sendToUser(
  uid: string,
  title: string,
  body: string,
  target: PushTarget
): Promise<void> {
  const doc = await database.collection("fcmTokens").doc(uid).get();
  const tokens: string[] = (doc.data()?.tokens as string[] | undefined) ?? [];
  if (tokens.length === 0) return;

  const response = await admin.messaging().sendEachForMulticast(
    buildPushMessage(tokens, title, body, target)
  );

  const staleTokens: string[] = [];
  response.responses.forEach((r, idx) => {
    if (r.success) return;
    const code = r.error?.code;
    if (isStaleTokenError(code)) {
      // Permanent: prune it so we stop sending to it.
      staleTokens.push(tokens[idx]);
    } else {
      // Anything else (e.g. messaging/third-party-auth-error when the APNs
      // key is wrong) would otherwise vanish without trace. Never log the
      // token itself.
      console.warn(
        `[sendToUser] FCM send failed for ${uid}: ${code ?? "unknown"}`,
        r.error?.message
      );
    }
  });

  if (staleTokens.length > 0) {
    await database.collection("fcmTokens").doc(uid).update({
      tokens: admin.firestore.FieldValue.arrayRemove(...staleTokens),
    });
  }
}

// ── Notification eligibility helpers (exported for unit testing) ─────────

type UserData = Record<string, unknown> | undefined;

/**
 * Returns true if a friend should receive the "first claim of the day"
 * notification. False when the friend has already claimed today or has
 * explicitly disabled the notification.
 *
 * "Claimed today" is determined by EITHER the dailyDate marker (written
 * in the lifetime tx alongside dailyPoints) OR lastClaimDate (written in
 * the separate streak tx) matching today. Either of the two transactions
 * succeeding is evidence the user has actually claimed today; relying on
 * only one would miss the case where the other half of the pair failed.
 * Without a todayLondon argument we fall back to "dailyPoints > 0" (also
 * a per-day stale-prone field, hence the optional explicit date).
 */
export function shouldNotifyFirstClaim(fdata: UserData, todayLondon?: string): boolean {
  const dailyDate = fdata?.dailyDate as string | undefined;
  const lastClaimDate = fdata?.lastClaimDate as string | undefined;
  const hasClaimedToday = todayLondon !== undefined
    ? dailyDate === todayLondon || lastClaimDate === todayLondon
    : ((fdata?.dailyPoints as number | undefined) ?? 0) > 0;
  if (hasClaimedToday) return false;
  // Already notified about a different friend's first claim today — skip so
  // the notification text ("first of your friends") stays accurate.
  if (todayLondon !== undefined) {
    const alreadyNotified = fdata?.lastFirstClaimNotifiedDate as string | undefined;
    if (alreadyNotified === todayLondon) return false;
  }
  const prefs = fdata?.notificationPrefs as Record<string, boolean> | undefined;
  if (prefs?.friendFirstScore === false) return false;
  return true;
}

/**
 * Returns true if a friend should receive the "overtaken" notification.
 *
 * Fires only when this claim crossed the threshold: `prevDailyPoints <= friendDaily`
 * AND `newDailyPoints > friendDaily`. Without the prev check, a user already ahead
 * of a friend would re-trigger the notification on every subsequent claim of the day.
 *
 * When `todayLondon` is provided, the friend's stored `dailyPoints` is trusted
 * only if their `dailyDate` marker matches today. The previous version trusted
 * `lastClaimDate` instead, which is written by a separate streak transaction —
 * if a friend's streak tx commits but the lifetime tx fails, `lastClaimDate`
 * is today while `dailyPoints` is still yesterday's value, and we'd wrongly
 * compare against an inflated threshold. Fall back to `lastClaimDate` for
 * legacy users with no `dailyDate` field yet.
 */
export function shouldNotifyOvertake(
  fdata: UserData,
  prevDailyPoints: number,
  newDailyPoints: number,
  todayLondon?: string
): boolean {
  if (!fdata) return false;
  const dailyDate = fdata.dailyDate as string | undefined;
  const lastClaimDate = fdata.lastClaimDate as string | undefined;
  const friendClaimedToday = todayLondon === undefined
    ? true
    : dailyDate !== undefined
      ? dailyDate === todayLondon
      : lastClaimDate === todayLondon;
  const friendDaily = friendClaimedToday
    ? ((fdata.dailyPoints as number | undefined) ?? 0)
    : 0;
  if (friendDaily === 0 || newDailyPoints <= friendDaily) return false;
  // Already ahead before this claim — notification already fired (or should have).
  if (prevDailyPoints > friendDaily) return false;
  const prefs = fdata.notificationPrefs as Record<string, boolean> | undefined;
  if (prefs?.friendOvertakes === false) return false;
  return true;
}

// ── Notification event functions ──────────────────────────────────────────

/**
 * Notifies users who have `uid` in their friends list (i.e. the recipient
 * added `uid`, not the other way round — friendships are one-directional
 * in this app, and the notification text "first of YOUR friends" only makes
 * sense to a recipient who actually has `uid` on their list).
 * Skips recipients who already have dailyPoints > 0 or have opted out.
 *
 * Call only when `uid` is making their first claim of the day
 * (i.e. userClaimsSnap.docs.length === 0 in startScoring).
 */
export async function notifyFriendsFirstClaim(
  uid: string,
  displayName: string
): Promise<void> {
  const followersSnap = await database
    .collection("users")
    .where("friends", "array-contains", uid)
    .get();
  if (followersSnap.empty) return;

  const todayLondon = getTodayLondon();

  await Promise.allSettled(
    followersSnap.docs.map(async (doc) => {
      const recipientRef = database.collection("users").doc(doc.id);
      // Atomically claim the "first friend" notification slot for today so two
      // concurrent friend claims can't both send the recipient a duplicate
      // "first of your friends" notification. Only the winning transaction
      // proceeds to sendToUser; the loser sees lastFirstClaimNotifiedDate
      // already set and bails.
      const shouldSend = await database.runTransaction(async (tx) => {
        const snap = await tx.get(recipientRef);
        const fdata = snap.data();
        if (!shouldNotifyFirstClaim(fdata, todayLondon)) return false;
        tx.update(recipientRef, { lastFirstClaimNotifiedDate: todayLondon });
        return true;
      });
      if (!shouldSend) return;
      await sendToUser(
        doc.id,
        "First find of the day!",
        `${displayName} was the first of your friends to find a postbox today!`,
        "friends"
      );
    })
  );
}

/**
 * Notifies users who have `uid` in their friends list and whom this claim
 * just overtook on today's leaderboard. Direction matters: the recipient
 * follows `uid`, so seeing `uid` climb past them on the "Friends" leaderboard
 * view is meaningful; the reverse isn't.
 *
 * `prevDailyPoints` is the user's total BEFORE this claim session;
 * `newDailyPoints` is the total AFTER. The notification fires only for
 * followers whose score sits in the `(prevDailyPoints, newDailyPoints]` range
 * — those the user just crossed.
 */
export async function notifyFriendOvertake(
  uid: string,
  displayName: string,
  prevDailyPoints: number,
  newDailyPoints: number
): Promise<void> {
  const followersSnap = await database
    .collection("users")
    .where("friends", "array-contains", uid)
    .get();
  if (followersSnap.empty) return;

  const todayLondon = getTodayLondon();

  await Promise.allSettled(
    followersSnap.docs.map(async (doc) => {
      const fdata = doc.data();
      if (!shouldNotifyOvertake(fdata, prevDailyPoints, newDailyPoints, todayLondon)) return;
      await sendToUser(
        doc.id,
        "Overtaken!",
        `${displayName} just overtook you on today's leaderboard!`,
        "scores"
      );
    })
  );
}

/**
 * Notifies `newFriendUid` that `adderDisplayName` added them as a friend.
 */
export async function notifyFriendOfAddition(
  newFriendUid: string,
  adderDisplayName: string
): Promise<void> {
  const doc = await database.collection("users").doc(newFriendUid).get();
  const prefs = doc.data()?.notificationPrefs as
    | Record<string, boolean>
    | undefined;
  if (prefs?.addedAsFriend === false) return;
  await sendToUser(
    newFriendUid,
    "New friend!",
    `${adderDisplayName} added you as a friend.`,
    "friends"
  );
}

// ── Callable: register device FCM token ──────────────────────────────────

export const registerFcmToken = functions.https.onCall(async (request) => {
  monitorAppCheck(request, "registerFcmToken");
  const uid = request.auth?.uid;
  if (!uid) {
    throw new functions.https.HttpsError(
      "unauthenticated",
      "Must be signed in to register a notification token"
    );
  }
  const token = (request.data as { token?: unknown })?.token;
  if (typeof token !== "string" || token.length === 0) {
    throw new functions.https.HttpsError(
      "invalid-argument",
      "token must be a non-empty string"
    );
  }

  // Optional, from builds that ship the annual recap on: the recap's launch
  // push only goes to players whose app reported a version (see
  // hasRecapCapableApp in _unpacked.ts).
  const appVersion = sanitiseAppVersion((request.data as { appVersion?: unknown })?.appVersion);

  const tokenRef = database.collection("fcmTokens").doc(uid);
  // Transaction prevents a race when the same user signs in on two devices
  // concurrently — a plain read-modify-write would drop whichever write
  // committed first. fcmTokenDocUpdate returns null when neither the token
  // list nor the app version changed, so we skip the write in that case to
  // avoid a needless transaction commit.
  await database.runTransaction(async (tx) => {
    const tokenDoc = await tx.get(tokenRef);
    const update = fcmTokenDocUpdate(tokenDoc.data(), token, appVersion);
    if (update === null) return;
    tx.set(tokenRef, update, { merge: true });
  });
});

// ── Firestore trigger: friend added ──────────────────────────────────────

// 2nd-gen Firestore trigger in europe-west4 (eur3's Eventarc region); eur3 has
// no Gen1 Firestore triggers. See FIRESTORE_TRIGGER_REGION in _region.ts.
export const onFriendAdded = onDocumentUpdated(
  { document: "users/{uid}", region: FIRESTORE_TRIGGER_REGION },
  async (event) => {
    const uid = event.params.uid;
    const before =
      (event.data?.before.data()?.friends as string[] | undefined) ?? [];
    const after =
      (event.data?.after.data()?.friends as string[] | undefined) ?? [];

    const newFriends = diffFriends(before, after);
    if (newFriends.length === 0) return;

    const adderDisplayName =
      (event.data?.after.data()?.displayName as string | undefined) ||
      `Player_${uid.slice(0, 6)}`;

    await Promise.allSettled(
      newFriends.map((fuid) => notifyFriendOfAddition(fuid, adderDisplayName))
    );
  },
);
