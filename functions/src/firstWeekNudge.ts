import "./adminInit";
import * as admin from "firebase-admin";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { logger } from "firebase-functions";
import { getTodayLondon, previousDay } from "./_dateUtils";
import { sendToUser } from "./_notifications";

const db = admin.firestore();

/**
 * Days after a player's first claim on which they get a nudge, if they
 * haven't claimed again. Never 1: the day after a claim belongs to the
 * streak reminder (streakReminder.ts), so the two can't land together.
 */
export const NUDGE_DAYS = [2, 5] as const;
export type NudgeDay = typeof NUDGE_DAYS[number];

/** The London day `days` before `today` ("YYYY-MM-DD"). */
export function daysBefore(today: string, days: number): string {
  let day = today;
  for (let i = 0; i < days; i++) day = previousDay(day);
  return day;
}

/** True unless the player switched these off in Settings. */
export function shouldNotifyFirstWeek(fdata: Record<string, unknown> | undefined): boolean {
  const prefs = fdata?.notificationPrefs as Record<string, boolean> | undefined;
  return prefs?.firstWeek !== false;
}

export function firstWeekNudgeCopy(day: NudgeDay): { title: string; body: string } {
  return day === 2
    ? {
      title: "Fancy another postbox? 📮",
      body: "You're off the mark. Find another today and your streak starts again.",
    }
    : {
      title: "There's a postbox with your name on it 📮",
      body: "The compass will point you towards one you haven't claimed yet.",
    };
}

/**
 * Players whose only claiming day so far was `day`: their last claim was that
 * day and nothing is recorded before it. That makes the nudges stateless. A
 * player matches once per NUDGE_DAYS entry and, once they claim on a second
 * day, never again. Exported for unit testing.
 */
export async function findFirstWeekRecipients(
  day: string,
  database: admin.firestore.Firestore = db
): Promise<string[]> {
  const snap = await database.collection("users").where("lastClaimDate", "==", day).get();
  const candidates = snap.docs.filter((d) => shouldNotifyFirstWeek(d.data()));
  const firstTimers = await Promise.all(
    candidates.map(async (d) => {
      const earlier = await database
        .collection("claims")
        .where("userid", "==", d.id)
        .where("dailyDate", "<", day)
        .limit(1)
        .get();
      return earlier.empty;
    })
  );
  return candidates.filter((_, i) => firstTimers[i]).map((d) => d.id);
}

/** Sends today's nudges. Returns how many players were nudged. */
export async function sendFirstWeekNudges(
  today: string,
  database: admin.firestore.Firestore = db,
  send: typeof sendToUser = sendToUser
): Promise<number> {
  let sent = 0;
  for (const days of NUDGE_DAYS) {
    // eslint-disable-next-line no-await-in-loop
    const uids = await findFirstWeekRecipients(daysBefore(today, days), database);
    const { title, body } = firstWeekNudgeCopy(days);
    // One failed push mustn't stop the rest.
    // eslint-disable-next-line no-await-in-loop
    await Promise.allSettled(uids.map((uid) => send(uid, title, body, "claim")));
    sent += uids.length;
  }
  return sent;
}

// Late morning: daylight all year, and well clear of the evening reminder.
export const firstWeekNudge = onSchedule(
  { schedule: "0 11 * * *", timeZone: "Europe/London" },
  async () => {
    const sent = await sendFirstWeekNudges(getTodayLondon());
    logger.info(`First-week nudge: ${sent} players nudged`);
  }
);
