import { beforeEach, expect, test } from 'vitest'
import { resetDb } from '../test/db'
import { DEFAULT_SETTINGS, getSettings, patchSettings, touchChange } from './settings'

beforeEach(resetDb)

test('getSettings returns defaults on a fresh database', async () => {
  expect(await getSettings()).toEqual(DEFAULT_SETTINGS)
  expect(DEFAULT_SETTINGS).toMatchObject({
    theme: 'auto',
    bgRemoval: true,
    bgModelConsent: false,
    recentTypeIds: [],
  })
})

test('patchSettings merges', async () => {
  await patchSettings({ kind: 'men' })
  await patchSettings({ theme: 'dark' })
  expect(await getSettings()).toMatchObject({ kind: 'men', theme: 'dark', bgRemoval: true })
})

test('touchChange sets lastChangeAt to now', async () => {
  const before = Date.now()
  await touchChange()
  expect((await getSettings()).lastChangeAt).toBeGreaterThanOrEqual(before)
})
