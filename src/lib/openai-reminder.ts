// When a recipient is owed a no-credit WhatsApp. Pure, no imports, so
// scripts/test-openai-reminder.mjs can run it directly under Node.

const IST_OFFSET_MS = 5.5 * 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

/** The scheduled check (18:00 IST) that repeats the alert for an unresolved episode. */
export const REMINDER_HOUR_IST = 18;

const istDay = (ms: number) => Math.floor((ms + IST_OFFSET_MS) / DAY_MS);
const istHour = (ms: number) => new Date(ms + IST_OFFSET_MS).getUTCHours();

/**
 * Not yet told about this episode → due now, at any hour. Already told → due
 * again only on the 18:00 IST check of a LATER IST day, so a project still dry
 * gets one reminder a day and the first one waits for the next day's 18:00.
 */
export function isAlertDue(alertedAt: string | null, now: Date = new Date()): boolean {
  if (!alertedAt) return true;
  const t = now.getTime();
  return istHour(t) === REMINDER_HOUR_IST && istDay(new Date(alertedAt).getTime()) < istDay(t);
}
