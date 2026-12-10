import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { addItem } from '../db/items'
import { getSettings, patchSettings } from '../db/settings'
import { uk } from '../i18n/uk'
import { img, resetDb } from '../test/db'
import { saveBackup } from './backupActions'

const toast = { show: vi.fn() }
const anchorClick = () => vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

function define(name: string, value: unknown) {
  Object.defineProperty(navigator, name, { value, configurable: true })
}

beforeEach(async () => {
  await resetDb()
  await patchSettings({ kind: 'men', bgRemoval: false })
  await addItem({ typeId: 'jeans' }, img(1), img(2))
  toast.show.mockClear()
})

afterEach(() => {
  for (const name of ['standalone', 'canShare', 'share']) delete (navigator as unknown as Record<string, unknown>)[name]
})

test('in a browser the file is downloaded and the backup is recorded', async () => {
  const click = anchorClick()
  await saveBackup(toast)
  expect(click).toHaveBeenCalledOnce()
  expect(toast.show).toHaveBeenCalledWith(uk.backup.exported)
  const settings = await getSettings()
  expect(settings.lastExportAt).toBeTypeOf('number')
  expect(settings.unsavedSince).toBeUndefined()
})

test('in an installed iPhone app the file goes through the share sheet', async () => {
  const click = anchorClick()
  const share = vi.fn().mockResolvedValue(undefined)
  define('standalone', true)
  define('canShare', () => true)
  define('share', share)
  await saveBackup(toast)
  expect(click).not.toHaveBeenCalled()
  const shared = share.mock.calls[0][0].files[0] as File
  expect(shared.name).toMatch(/^garderob-\d{4}-\d{2}-\d{2}\.zip$/)
  expect(toast.show).toHaveBeenCalledWith(uk.backup.exported)
  expect((await getSettings()).lastExportAt).toBeTypeOf('number')
})

test('a cancelled share is not counted as a backup', async () => {
  anchorClick()
  define('standalone', true)
  define('canShare', () => true)
  define('share', vi.fn().mockRejectedValue(new DOMException('cancelled', 'AbortError')))
  await saveBackup(toast)
  expect(toast.show).not.toHaveBeenCalledWith(uk.backup.exported)
  const settings = await getSettings()
  expect(settings.lastExportAt).toBeUndefined()
  expect(settings.unsavedSince).toBeTypeOf('number')
})

test('when sharing is not possible the file is downloaded instead', async () => {
  const click = anchorClick()
  define('standalone', true)
  define('canShare', () => false)
  define('share', vi.fn())
  await saveBackup(toast)
  expect(click).toHaveBeenCalledOnce()
  expect((await getSettings()).lastExportAt).toBeTypeOf('number')
})
