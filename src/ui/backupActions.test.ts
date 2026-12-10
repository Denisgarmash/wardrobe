import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { addItem } from '../db/items'
import { getSettings, patchSettings } from '../db/settings'
import { uk } from '../i18n/uk'
import { img, resetDb } from '../test/db'
import { saveBackup } from './backupActions'
import type { ToastAction } from './toast'

const toast = { show: vi.fn() }
const anchorClick = () => vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

function define(name: string, value: unknown) {
  Object.defineProperty(navigator, name, { value, configurable: true })
}

function installedIphone(share: (data: ShareData) => Promise<void>, canShare = true) {
  define('standalone', true)
  define('canShare', () => canShare)
  define('share', share)
}

/** The "save the file" button the app offers once the file is ready. */
function offeredAction(): ToastAction {
  const call = toast.show.mock.calls.find(([message]) => message === uk.backupShare.ready)
  expect(call).toBeDefined()
  return call![1] as ToastAction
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

test('in an installed iPhone app the file is shared only on a fresh tap', async () => {
  const click = anchorClick()
  const share = vi.fn().mockResolvedValue(undefined)
  installedIphone(share)
  await saveBackup(toast)
  // Building the file takes a while, so sharing waits for a new tap; nothing is recorded yet.
  expect(share).not.toHaveBeenCalled()
  expect((await getSettings()).lastExportAt).toBeUndefined()

  offeredAction().run()
  expect(share).toHaveBeenCalledOnce()
  const shared = share.mock.calls[0][0].files[0] as File
  expect(shared.name).toMatch(/^garderob-\d{4}-\d{2}-\d{2}\.zip$/)
  await vi.waitFor(() => expect(toast.show).toHaveBeenCalledWith(uk.backup.exported))
  expect((await getSettings()).lastExportAt).toBeTypeOf('number')
  expect(click).not.toHaveBeenCalled()
})

test('a cancelled share is not counted as a backup', async () => {
  installedIphone(vi.fn().mockRejectedValue(new DOMException('cancelled', 'AbortError')))
  await saveBackup(toast)
  offeredAction().run()
  await new Promise((r) => setTimeout(r, 20))
  expect(toast.show).not.toHaveBeenCalledWith(uk.backup.exported)
  expect((await getSettings()).lastExportAt).toBeUndefined()
  expect((await getSettings()).unsavedSince).toBeTypeOf('number')
})

test('a share that fails says so and is not counted as a backup', async () => {
  const click = anchorClick()
  installedIphone(vi.fn().mockRejectedValue(new DOMException('no gesture', 'NotAllowedError')))
  await saveBackup(toast)
  offeredAction().run()
  await vi.waitFor(() => expect(toast.show).toHaveBeenCalledWith(uk.backupShare.failed))
  expect(toast.show).not.toHaveBeenCalledWith(uk.backup.exported)
  expect((await getSettings()).lastExportAt).toBeUndefined()
  expect(click).not.toHaveBeenCalled()
})

test('when sharing is not possible the file is downloaded instead', async () => {
  const click = anchorClick()
  installedIphone(vi.fn(), false)
  await saveBackup(toast)
  expect(click).toHaveBeenCalledOnce()
  expect((await getSettings()).lastExportAt).toBeTypeOf('number')
})

test('a second tap while the backup is being made does not make a second file', async () => {
  const click = anchorClick()
  await Promise.all([saveBackup(toast), saveBackup(toast)])
  expect(click).toHaveBeenCalledOnce()
})
