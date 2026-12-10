import { expect, test } from 'vitest'
import { DEFAULT_SETTINGS } from '../db/settings'
import { shouldRemind } from './reminder'

const DAY = 24 * 60 * 60 * 1000
const now = 100 * DAY

test('no unsaved changes → no reminder', () => {
  expect(shouldRemind(DEFAULT_SETTINGS, now)).toBe(false)
})

test('changes unsaved for over 30 days → reminder', () => {
  expect(shouldRemind({ ...DEFAULT_SETTINGS, unsavedSince: now - 31 * DAY }, now)).toBe(true)
  expect(shouldRemind({ ...DEFAULT_SETTINGS, unsavedSince: now - 29 * DAY }, now)).toBe(false)
})

test('dismissed within the last week → no reminder', () => {
  const s = { ...DEFAULT_SETTINGS, unsavedSince: now - 40 * DAY }
  expect(shouldRemind({ ...s, reminderDismissedAt: now - DAY }, now)).toBe(false)
  expect(shouldRemind({ ...s, reminderDismissedAt: now - 8 * DAY }, now)).toBe(true)
})
