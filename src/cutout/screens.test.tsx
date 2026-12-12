import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test, vi } from 'vitest'
import { addItem, getItem, getPhotos, listItems, setCutout, setCutoutStatus } from '../db/items'
import { getSettings, patchSettings } from '../db/settings'
import type { StoredImage } from '../domain/types'
import { things, uk } from '../i18n/uk'
import { compressPhoto } from '../media/compress'
import { bytesOf, img, resetDb } from '../test/db'
import { renderApp } from '../test/render'
import { checkServer, cutOut, CutoutError, DEFAULT_SERVER_URL } from './client'
import { resetServerStatus } from './status'
import { media, resetWork, whenWorkIdle } from './work'

vi.mock('./client', async (original) => ({
  ...(await original<typeof import('./client')>()),
  checkServer: vi.fn(),
  cutOut: vi.fn(),
}))
vi.mock('../media/compress', async (original) => ({
  ...(await original<typeof import('../media/compress')>()),
  compressPhoto: vi.fn(),
}))

const check = vi.mocked(checkServer)
const send = vi.mocked(cutOut)
const s = uk.server

beforeEach(async () => {
  await resetDb()
  resetServerStatus()
  resetWork()
  check.mockReset().mockResolvedValue('on')
  send.mockReset().mockResolvedValue(img(9, 'image/png'))
  vi.spyOn(media, 'finish').mockImplementation(async (png: StoredImage) => ({
    cutout: { bytes: png.bytes, mime: 'image/webp' },
    thumb: img(77),
  }))
  const pixels = { data: new Uint8ClampedArray(64 * 64 * 4), width: 64, height: 64 } as ImageData
  vi.mocked(compressPhoto).mockResolvedValue({ photo: img(1), thumb: img(2), pixels })
  await patchSettings({ kind: 'men' })
})

/** A key of the shape the server makes: 32 random bytes in base64url. */
const WHOLE_KEY = 'q7Zr0dX2mJ-4kLw9_AbCdEfGhIjKlMnOpQrStUvWxYz'

const withKey = () => patchSettings({ serverKey: 'k' })
const thing = () => addItem({ typeId: 'jeans' }, img(1), img(2))

// ---- Settings

test('settings show the server address and ask for the key', async () => {
  renderApp('/settings')
  expect(await screen.findByLabelText(s.url)).toHaveValue(DEFAULT_SERVER_URL)
  expect(screen.getByLabelText(s.key)).toHaveValue('')
  expect(screen.getByText(s.status.unset)).toBeInTheDocument()
  expect(check).not.toHaveBeenCalled()
})

test('the old on-device switch is gone', async () => {
  renderApp('/settings')
  await screen.findByLabelText(s.key)
  expect(screen.queryByRole('switch')).not.toBeInTheDocument()
})

test('entering the key saves it and shows that the server is reachable', async () => {
  renderApp('/settings')
  await userEvent.type(await screen.findByLabelText(s.key), '  my-key ')
  await userEvent.tab()
  await waitFor(async () => expect((await getSettings()).serverKey).toBe('my-key'))
  expect(await screen.findByText(s.status.on)).toBeInTheDocument()
  expect(check).toHaveBeenLastCalledWith(undefined, 'my-key')
})

test('the status line says when the server does not answer or does not know the key', async () => {
  await withKey()
  check.mockResolvedValue('off')
  const view = renderApp('/settings')
  expect(await screen.findByText(s.status.off)).toBeInTheDocument()
  view.unmount()
  resetServerStatus()
  check.mockResolvedValue('key')
  renderApp('/settings')
  expect(await screen.findByText(s.status.key)).toBeInTheDocument()
})

test('a changed address is saved and checked; an emptied one goes back to the default', async () => {
  await withKey()
  renderApp('/settings')
  const url = await screen.findByLabelText(s.url)
  await userEvent.clear(url)
  await userEvent.type(url, 'https://other.example:9/')
  await userEvent.tab()
  await waitFor(async () => expect((await getSettings()).serverUrl).toBe('https://other.example:9'))
  await waitFor(() => expect(check).toHaveBeenLastCalledWith('https://other.example:9', 'k'))
  await userEvent.clear(url)
  await userEvent.tab()
  await waitFor(async () => expect((await getSettings()).serverUrl).toBeUndefined())
  await waitFor(() => expect(url).toHaveValue(DEFAULT_SERVER_URL))
})

test('removing the key switches the server off for the app', async () => {
  await withKey()
  renderApp('/settings')
  await userEvent.clear(await screen.findByLabelText(s.key))
  await userEvent.tab()
  await waitFor(async () => expect((await getSettings()).serverKey).toBeUndefined())
  expect(await screen.findByText(s.status.unset)).toBeInTheDocument()
})

test('"cut out all" tells how many things have no cut-out, does them and reports', async () => {
  await withKey()
  const a = await thing()
  const b = await thing()
  const done = await thing()
  await setCutout(done.id, img(5), img(6))
  renderApp('/settings')
  expect(await screen.findByText(s.allHint(things(2)))).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: new RegExp(s.all) }))
  expect(await screen.findByText(s.finished(2, 0))).toBeInTheDocument()
  expect((await getPhotos(a.id))?.cutout).toBeDefined()
  expect((await getPhotos(b.id))?.cutout).toBeDefined()
  expect(await screen.findByText(s.allNone)).toBeInTheDocument()
})

/** A server that never answers; a request ends only when it is called off. */
function silentServer() {
  send.mockImplementation(
    (_url, _key, _photo, signal) =>
      new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(new CutoutError('stopped')))
      }),
  )
}

test('"cut out all" shows progress and stops at once, even while the server is silent', async () => {
  await withKey()
  await thing()
  await thing()
  await thing()
  silentServer()
  renderApp('/settings')
  await userEvent.click(await screen.findByRole('button', { name: new RegExp(s.all) }))
  expect(await screen.findByText(s.progress(0, 3))).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: new RegExp(s.all) })).not.toBeInTheDocument()
  await waitFor(() => expect(send).toHaveBeenCalledTimes(1))
  await userEvent.click(screen.getByRole('button', { name: s.stop }))
  expect(await screen.findByText(s.stopped(0, 3))).toBeInTheDocument()
  expect(send).toHaveBeenCalledTimes(1)
  // Nothing was lost: all three still wait.
  expect(await screen.findByText(s.allHint(things(3)))).toBeInTheDocument()
})

test('while a stop is taking effect the row says so and the button cannot be pressed twice', async () => {
  await withKey()
  await thing()
  // A request that ignores the stop for a moment, as one that is storing its result would.
  let release: () => void = () => {}
  send.mockImplementation(() => new Promise((_resolve, reject) => (release = () => reject(new CutoutError('stopped')))))
  renderApp('/settings')
  await userEvent.click(await screen.findByRole('button', { name: new RegExp(s.all) }))
  await waitFor(() => expect(send).toHaveBeenCalledTimes(1))
  await userEvent.click(screen.getByRole('button', { name: s.stop }))
  expect(await screen.findByRole('button', { name: s.stopping })).toBeDisabled()
  release()
  expect(await screen.findByText(s.stopped(0, 1))).toBeInTheDocument()
})

test('a run that the server cut short still says how many were done', async () => {
  await withKey()
  await thing()
  await thing()
  send.mockResolvedValueOnce(img(9, 'image/png')).mockRejectedValue(new CutoutError('offline'))
  renderApp('/settings')
  await userEvent.click(await screen.findByRole('button', { name: new RegExp(s.all) }))
  expect(await screen.findByText(`${s.errors.offline} ${s.ended(1)}`)).toBeInTheDocument()
})

test('the result of a run is gone after leaving settings', async () => {
  await withKey()
  await thing()
  send.mockRejectedValue(new CutoutError('offline'))
  const view = renderApp('/settings')
  await userEvent.click(await screen.findByRole('button', { name: new RegExp(s.all) }))
  expect(await screen.findByText(new RegExp(s.errors.offline))).toBeInTheDocument()
  view.unmount()
  renderApp('/settings')
  await screen.findByText(s.allHint(things(1)))
  expect(screen.queryByText(new RegExp(s.errors.offline))).not.toBeInTheDocument()
})

test('things whose photo the server refused are not offered again in bulk, and settings say where to retry', async () => {
  await withKey()
  await thing()
  send.mockRejectedValue(new CutoutError('photo'))
  renderApp('/settings')
  await userEvent.click(await screen.findByRole('button', { name: new RegExp(s.all) }))
  expect(await screen.findByText(s.finished(0, 1))).toBeInTheDocument()
  expect(await screen.findByText(s.allRefused(things(1)))).toBeInTheDocument()
  expect(screen.getByRole('button', { name: new RegExp(s.all) })).toBeDisabled()
})

test('a full phone is named as the reason, on a thing and in "cut out all"', async () => {
  await withKey()
  const item = await thing()
  send.mockRejectedValue(new CutoutError('storage'))
  const view = renderApp(`/item/${item.id}`)
  await userEvent.click(await screen.findByRole('button', { name: uk.item.makeCutout }))
  expect(await screen.findByText(s.errors.storage)).toBeInTheDocument()
  view.unmount()
  renderApp('/settings')
  await userEvent.click(await screen.findByRole('button', { name: new RegExp(s.all) }))
  expect(await screen.findByText(`${s.errors.storage} ${s.ended(0)}`)).toBeInTheDocument()
})

test('a key that is typed or pasted is saved and checked without leaving the field', async () => {
  renderApp('/settings')
  const field = await screen.findByLabelText(s.key)
  await userEvent.click(field)
  await userEvent.paste(`  ${WHOLE_KEY} `)
  expect(field).toHaveFocus()
  await waitFor(async () => expect((await getSettings()).serverKey).toBe(WHOLE_KEY), { timeout: 3000 })
  expect(await screen.findByText(s.status.on)).toBeInTheDocument()
  expect(field).toHaveFocus()
})

test('a key that is only partly typed is not saved or sent; leaving the field or Enter saves what is there', async () => {
  expect(WHOLE_KEY).toHaveLength(43)
  renderApp('/settings')
  const field = await screen.findByLabelText(s.key)
  await userEvent.type(field, WHOLE_KEY.slice(0, 20))
  // Long enough for a save-as-you-type to have fired, had there been one.
  await new Promise((done) => setTimeout(done, 900))
  expect((await getSettings()).serverKey).toBeUndefined()
  expect(check).not.toHaveBeenCalled()
  await userEvent.keyboard('{Enter}')
  await waitFor(async () => expect((await getSettings()).serverKey).toBe(WHOLE_KEY.slice(0, 20)))
  await userEvent.type(field, 'x')
  await userEvent.tab()
  await waitFor(async () => expect((await getSettings()).serverKey).toBe(`${WHOLE_KEY.slice(0, 20)}x`))
})

test('a key typed just before leaving settings is not lost', async () => {
  const view = renderApp('/settings')
  await userEvent.type(await screen.findByLabelText(s.key), 'typed-key')
  view.unmount()
  await waitFor(async () => expect((await getSettings()).serverKey).toBe('typed-key'))
})

test('an address is saved on Enter; one still being typed when settings are left is dropped', async () => {
  await withKey()
  const view = renderApp('/settings')
  const url = await screen.findByLabelText(s.url)
  await waitFor(() => expect(check).toHaveBeenCalled())
  check.mockClear()
  await userEvent.clear(url)
  await userEvent.type(url, 'https://other.example:9')
  // Long enough for a save-as-you-type to have fired, had there been one.
  await new Promise((done) => setTimeout(done, 900))
  expect((await getSettings()).serverUrl).toBeUndefined()
  // The key must not travel to an address that is only half there.
  expect(check).not.toHaveBeenCalled()
  await userEvent.keyboard('{Enter}')
  await waitFor(async () => expect((await getSettings()).serverUrl).toBe('https://other.example:9'))
  // Left in the middle of typing: the key would travel to wherever these letters happen to point.
  await userEvent.clear(url)
  await userEvent.type(url, 'https://other.exam')
  view.unmount()
  await new Promise((done) => setTimeout(done, 100))
  expect((await getSettings()).serverUrl).toBe('https://other.example:9')
})

test('an address that is not https gets a hint; one typed without a scheme gets https', async () => {
  await withKey()
  renderApp('/settings')
  const url = await screen.findByLabelText(s.url)
  expect(screen.queryByText(s.httpsOnly)).not.toBeInTheDocument()
  await userEvent.clear(url)
  await userEvent.type(url, 'http://192.168.1.5:8787{Enter}')
  expect(await screen.findByText(s.httpsOnly)).toBeInTheDocument()
  await userEvent.clear(url)
  await userEvent.type(url, 'pc.example:8787{Enter}')
  await waitFor(() => expect(url).toHaveValue('https://pc.example:8787'))
  expect(screen.queryByText(s.httpsOnly)).not.toBeInTheDocument()
})

test('opening a screen asks the server once, and so does coming back to the front', async () => {
  await withKey()
  renderApp('/settings')
  expect(await screen.findByText(s.status.on)).toBeInTheDocument()
  await new Promise((done) => setTimeout(done, 100))
  expect(check).toHaveBeenCalledTimes(1)
  document.dispatchEvent(new Event('visibilitychange'))
  await new Promise((done) => setTimeout(done, 100))
  expect(check).toHaveBeenCalledTimes(2)
})

test('a wardrobe left by the version that cut out on the phone opens, and its waiting things are done', async () => {
  // What that version kept: its own settings fields, and things it had not finished.
  await patchSettings({ serverKey: 'k', bgRemoval: true, bgModelConsent: true, cutoutDeaths: 2, bgAutoDisabled: true } as never)
  const a = await thing()
  const b = await thing()
  await setCutoutStatus(a.id, 'pending')
  await setCutoutStatus(b.id, 'none')
  renderApp('/settings')
  expect(await screen.findByText(s.status.on)).toBeInTheDocument()
  expect(screen.queryByRole('switch')).not.toBeInTheDocument()
  await userEvent.click(await screen.findByRole('button', { name: new RegExp(s.all) }))
  expect(await screen.findByText(s.finished(2, 0))).toBeInTheDocument()
  expect((await getItem(a.id))?.cutoutStatus).toBe('done')
  expect((await getItem(b.id))?.cutoutStatus).toBe('done')
})

test('"cut out all" with the server off says so in plain words', async () => {
  await withKey()
  await thing()
  send.mockRejectedValue(new CutoutError('offline'))
  renderApp('/settings')
  await userEvent.click(await screen.findByRole('button', { name: new RegExp(s.all) }))
  expect(await screen.findByText(`${s.errors.offline} ${s.ended(0)}`)).toBeInTheDocument()
})

test('"cut out all" counts the photos the server could not handle', async () => {
  await withKey()
  await thing()
  await thing()
  send.mockRejectedValueOnce(new CutoutError('photo')).mockResolvedValueOnce(img(9, 'image/png'))
  renderApp('/settings')
  await userEvent.click(await screen.findByRole('button', { name: new RegExp(s.all) }))
  expect(await screen.findByText(s.finished(1, 1))).toBeInTheDocument()
})

test('without a key there is no "cut out all"', async () => {
  await thing()
  renderApp('/settings')
  await screen.findByLabelText(s.key)
  expect(screen.queryByRole('button', { name: new RegExp(s.all) })).not.toBeInTheDocument()
})

// ---- Item

test('a thing without a cut-out gets one from the server at a tap', async () => {
  await withKey()
  const item = await thing()
  renderApp(`/item/${item.id}`)
  expect(await screen.findByText(s.status.on)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: uk.item.makeCutout }))
  expect(await screen.findByRole('button', { name: uk.item.showOriginal })).toBeInTheDocument()
  expect(bytesOf((await getPhotos(item.id))?.cutout)).toEqual([9, 9, 9])
  expect(screen.queryByRole('button', { name: uk.item.makeCutout })).not.toBeInTheDocument()
})

test('the cut-out button is there as soon as the thing opens, before the server has answered', async () => {
  await withKey()
  const item = await thing()
  check.mockImplementation(() => new Promise(() => {}))
  renderApp(`/item/${item.id}`)
  expect(await screen.findByRole('button', { name: uk.item.makeCutout })).toBeInTheDocument()
})

test('while the cut-out is on its way the thing says so', async () => {
  await withKey()
  const item = await thing()
  let finish: (image: StoredImage) => void = () => {}
  send.mockImplementation(() => new Promise((resolve) => (finish = resolve)))
  renderApp(`/item/${item.id}`)
  await userEvent.click(await screen.findByRole('button', { name: uk.item.makeCutout }))
  expect(await screen.findByText(uk.item.cutoutPending)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: uk.item.makeCutout })).not.toBeInTheDocument()
  await waitFor(() => expect(send).toHaveBeenCalled())
  finish(img(9, 'image/png'))
  await waitFor(() => expect(screen.queryByText(uk.item.cutoutPending)).not.toBeInTheDocument())
})

test.each([
  ['offline', 'pending'],
  ['key', 'pending'],
  ['photo', 'failed'],
  ['server', 'pending'],
] as const)('a failed cut-out (%s) shows a plain message and keeps the original photo', async (code, status) => {
  await withKey()
  const item = await thing()
  send.mockRejectedValue(new CutoutError(code))
  renderApp(`/item/${item.id}`)
  await userEvent.click(await screen.findByRole('button', { name: uk.item.makeCutout }))
  expect(await screen.findByText(s.errors[code])).toBeInTheDocument()
  expect((await getPhotos(item.id))?.cutout).toBeUndefined()
  expect(bytesOf((await getPhotos(item.id))?.photo)).toEqual([1, 1, 1])
  expect((await getItem(item.id))?.cutoutStatus).toBe(status)
  expect(await screen.findByRole('button', { name: uk.item.makeCutout })).toBeInTheDocument()
})

test('the thing shows that the server does not answer', async () => {
  await withKey()
  check.mockResolvedValue('off')
  const item = await thing()
  renderApp(`/item/${item.id}`)
  expect(await screen.findByText(s.status.off)).toBeInTheDocument()
})

test('without a key a thing offers no cut-out and shows no server status', async () => {
  const item = await thing()
  renderApp(`/item/${item.id}`)
  await screen.findByRole('button', { name: uk.item.discard })
  expect(screen.queryByRole('button', { name: uk.item.makeCutout })).not.toBeInTheDocument()
  expect(screen.queryByText(s.status.unset)).not.toBeInTheDocument()
  expect(check).not.toHaveBeenCalled()
})

test('a thing that has its cut-out shows no server status', async () => {
  await withKey()
  const item = await thing()
  await setCutout(item.id, img(5), img(6))
  renderApp(`/item/${item.id}`)
  await screen.findByRole('button', { name: uk.item.showOriginal })
  expect(screen.queryByText(s.status.on)).not.toBeInTheDocument()
})

// ---- Add

async function addThing() {
  renderApp('/add')
  await userEvent.upload(await screen.findByLabelText(uk.add.gallery), new File(['x'], 'p.jpg', { type: 'image/jpeg' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Джинси' }))
}
const save = () => userEvent.click(screen.getByRole('button', { name: uk.add.save }))
const savedThing = async () => {
  await waitFor(async () => expect(await listItems('active')).toHaveLength(1))
  return (await listItems('active'))[0]
}

test('with the server on, a new thing is saved at once and its cut-out follows', async () => {
  await withKey()
  let finish: (image: StoredImage) => void = () => {}
  send.mockImplementation(() => new Promise((resolve) => (finish = resolve)))
  await addThing()
  expect(await screen.findByText(s.status.on)).toBeInTheDocument()
  await save()
  const item = await savedThing()
  // Saved and back in the wardrobe before the server has answered.
  expect(await screen.findByRole('heading', { name: uk.appName })).toBeInTheDocument()
  expect((await getPhotos(item.id))?.cutout).toBeUndefined()
  await waitFor(() => expect(send).toHaveBeenCalled())
  finish(img(9, 'image/png'))
  await waitFor(async () => expect(bytesOf((await getPhotos(item.id))?.cutout)).toEqual([9, 9, 9]))
  expect((await getItem(item.id))?.cutoutStatus).toBe('done')
})

test('with the server off, a new thing is saved with its photo and waits', async () => {
  await withKey()
  check.mockResolvedValue('off')
  await addThing()
  expect(await screen.findByText(s.status.off)).toBeInTheDocument()
  await save()
  const item = await savedThing()
  expect(await screen.findByRole('heading', { name: uk.appName })).toBeInTheDocument()
  await whenWorkIdle()
  expect(send).not.toHaveBeenCalled()
  expect(item.cutoutStatus).toBe('pending')
  expect(bytesOf((await getPhotos(item.id))?.photo)).toEqual([1, 1, 1])
})

test('a server that came up since the last check is found when the thing is saved', async () => {
  await withKey()
  check.mockResolvedValue('off')
  await addThing()
  expect(await screen.findByText(s.status.off)).toBeInTheDocument()
  // The PC was switched on a moment ago; the screen has not asked again yet.
  check.mockResolvedValue('on')
  await save()
  const item = await savedThing()
  await waitFor(async () => expect((await getItem(item.id))?.cutoutStatus).toBe('done'))
  expect(send).toHaveBeenCalledTimes(1)
})

test('a cut-out that fails after saving tells the user and loses nothing', async () => {
  await withKey()
  send.mockRejectedValue(new CutoutError('offline'))
  await addThing()
  await screen.findByText(s.status.on)
  await save()
  const item = await savedThing()
  expect(await screen.findByText(s.errors.offline)).toBeInTheDocument()
  expect(bytesOf((await getPhotos(item.id))?.photo)).toEqual([1, 1, 1])
  expect((await getItem(item.id))?.cutoutStatus).toBe('pending')
})

test('without a key adding works as before and the server is never asked', async () => {
  await addThing()
  await save()
  const item = await savedThing()
  expect(await screen.findByRole('heading', { name: uk.appName })).toBeInTheDocument()
  expect(item.cutoutStatus).toBe('none')
  expect(check).not.toHaveBeenCalled()
  expect(send).not.toHaveBeenCalled()
  expect(screen.queryByText(s.status.unset)).not.toBeInTheDocument()
})

// ---- Whole app

test('nothing asks about downloading a model any more', async () => {
  await thing()
  renderApp('/')
  await screen.findByRole('heading', { name: uk.appName })
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('with a key the server is asked once the app opens, on any screen', async () => {
  await withKey()
  renderApp('/')
  await waitFor(() => expect(check).toHaveBeenCalledWith(undefined, 'k'))
})

// ---- Cutting out again

test('a thing that has a cut-out can be cut out again, and the new cut-out takes the place of the old', async () => {
  await withKey()
  const item = await thing()
  await setCutout(item.id, img(5), img(6))
  renderApp(`/item/${item.id}`)
  await userEvent.click(await screen.findByRole('button', { name: uk.item.makeCutoutAgain }))
  await waitFor(async () => expect(bytesOf((await getPhotos(item.id))?.cutout)).toEqual([9, 9, 9]))
  expect(send).toHaveBeenCalledTimes(1)
})

test('when cutting out again fails, the old cut-out stays and the thing is not marked as failed', async () => {
  await withKey()
  const item = await thing()
  await setCutout(item.id, img(5), img(6))
  send.mockRejectedValue(new CutoutError('photo'))
  renderApp(`/item/${item.id}`)
  await userEvent.click(await screen.findByRole('button', { name: uk.item.makeCutoutAgain }))
  expect(await screen.findByText(s.errors.photo)).toBeInTheDocument()
  expect(bytesOf((await getPhotos(item.id))?.cutout)).toEqual([5, 5, 5])
  expect((await getItem(item.id))?.cutoutStatus).toBe('done')
})

test('without a server key there is no offer to cut out again', async () => {
  const item = await thing()
  await setCutout(item.id, img(5), img(6))
  renderApp(`/item/${item.id}`)
  await screen.findByRole('button', { name: uk.item.showOriginal })
  expect(screen.queryByRole('button', { name: uk.item.makeCutoutAgain })).not.toBeInTheDocument()
})
