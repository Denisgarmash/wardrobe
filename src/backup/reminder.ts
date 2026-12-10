import type { Settings } from '../domain/types'

const DAY = 24 * 60 * 60 * 1000
export const REMIND_AFTER = 30 * DAY
export const SNOOZE = 7 * DAY

/** True when changes have gone without a backup for over 30 days and the reminder was not dismissed in the last week. */
export function shouldRemind(s: Settings, now: number): boolean {
  if (s.unsavedSince === undefined) return false
  if (now - s.unsavedSince <= REMIND_AFTER) return false
  return s.reminderDismissedAt === undefined || now - s.reminderDismissedAt > SNOOZE
}
