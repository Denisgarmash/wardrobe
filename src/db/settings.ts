import type { Settings } from '../domain/types'
import { db, write } from './db'

export const DEFAULT_SETTINGS: Settings = {
  theme: 'auto',
  bgRemoval: true,
  bgModelConsent: false,
  recentTypeIds: [],
}

export async function getSettings(): Promise<Settings> {
  const row = await db.settings.get('app')
  if (!row) return { ...DEFAULT_SETTINGS }
  const { key: _key, ...settings } = row
  return { ...DEFAULT_SETTINGS, ...settings }
}

export function patchSettings(patch: Partial<Settings>): Promise<void> {
  return write(() =>
    db.transaction('rw', db.settings, async () => {
      const current = await getSettings()
      await db.settings.put({ ...current, ...patch, key: 'app' })
    }),
  )
}

/** Records that the wardrobe changed, for the backup reminder. */
export function touchChange(): Promise<void> {
  return write(() =>
    db.transaction('rw', db.settings, async () => {
      const current = await getSettings()
      const now = Date.now()
      await db.settings.put({ ...current, lastChangeAt: now, unsavedSince: current.unsavedSince ?? now, key: 'app' })
    }),
  )
}
