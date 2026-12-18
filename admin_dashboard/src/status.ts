// Pure helpers for the Status view.

import type { OpsStatusDto } from "../../functions/src/_reviewTypes";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2026-12-19" → "19 December". */
export function dayMonth(isoDate: string): string {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(isoDate);
  return m ? `${Number(m[2])} ${MONTHS[Number(m[1]) - 1]}` : isoDate;
}

/** Today's date in London as YYYY-MM-DD. */
export function londonDay(ms: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
}

/** One line on what the recap needs next, following the rollout in CLAUDE.md. */
export function unpackedNextStep(u: OpsStatusDto["unpacked"], todayLondon: string): string {
  if (todayLondon > u.availableUntil) return `Closed on ${dayMonth(u.availableUntil)}. Nothing to do until next December.`;
  if (!u.open) {
    return u.built
      ? `Built early (through ${dayMonth(u.built.throughDate ?? "")}) for an admin preview. The final build runs itself at 03:00 on ${dayMonth(u.availableFrom)}.`
      : `Not built yet. It builds itself at 03:00 on ${dayMonth(u.availableFrom)}.`;
  }
  if (!u.built) return "Open, but there's no build yet: force-run the buildUnpacked Cloud Scheduler job.";
  if (u.enabledFlag === null || u.notifyFlag === null) return "Can't read the client template, so the flags are unknown.";
  if (u.launchPushSent) return "Launch push sent. The recap closes by itself.";
  if (!u.enabledFlag) return "Built. Next: set unpacked_enabled to true in the client template, at least an hour before the 10:00 push.";
  if (!u.notifyFlag) return "Visible in the app. Next: set unpacked_notify_enabled to true before 10:00 for the launch push.";
  return "Both flags on: waiting for the 10:00 launch push (it runs daily until it has sent).";
}
