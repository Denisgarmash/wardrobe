import { beforeEach, expect, test, vi } from 'vitest'
import { addItem, deleteItemForever, discardItem, getItem, getPhotos, setCutout } from '../db/items'
import { patchSettings } from '../db/settings'
import type { StoredImage } from '../domain/types'
import { bytesOf, img, resetDb } from '../test/db'
import { cutOut, CutoutError } from './client'
import { cutOutItem, getWork, media, resetWork, startBulk, stopBulk, subscribeWork, whenWorkIdle } from './work'

vi.mock('./client', async (original) => ({
  ...(await original<typeof import('./client')>()),
  cutOut: vi.fn(),
}))

const send = vi.mocked(cutOut)

beforeEach(async () => {
  await resetDb()
  resetWork()
  send.mockReset()
  await patchSettings({ kind: 'men', serverKey: 'k', serverUrl: 'https://pc.example:1' })
  // The real one needs a canvas. This one marks what it was given, so the test can follow the bytes.
  vi.spyOn(media, 'finish').mockImplementation(async (png: StoredImage) => ({
    cutout: { bytes: png.bytes, mime: 'image/webp' },
    thumb: img(77),
  }))
})

const thing = () => addItem({ typeId: 'jeans' }, img(1), img(2))

async function codeOf(run: Promise<unknown>): Promise<string> {
  const error = await run.then(
    () => undefined,
    (e: unknown) => e,
  )
  expect(error).toBeInstanceOf(CutoutError)
  return (error as CutoutError).code
}

test('the photo goes to the server and the cut-out is stored with its small picture', async () => {
  const item = await thing()
  send.mockResolvedValue(img(9, 'image/png'))
  await cutOutItem(item.id)
  expect(send).toHaveBeenCalledWith('https://pc.example:1', 'k', expect.objectContaining({ mime: 'image/webp' }))
  expect(bytesOf(send.mock.calls[0][2])).toEqual([1, 1, 1])
  const photos = await getPhotos(item.id)
  expect(bytesOf(photos?.cutout)).toEqual([9, 9, 9])
  expect(photos?.cutout?.mime).toBe('image/webp')
  expect(bytesOf(photos?.cutoutThumb)).toEqual([77, 77, 77])
  expect(bytesOf(photos?.photo)).toEqual([1, 1, 1])
  expect((await getItem(item.id))?.cutoutStatus).toBe('done')
})

test('a thing added with a key waits for its cut-out; without a key it does not', async () => {
  expect((await thing()).cutoutStatus).toBe('pending')
  await patchSettings({ serverKey: undefined })
  expect((await thing()).cutoutStatus).toBe('none')
  await patchSettings({ serverKey: '' })
  expect((await thing()).cutoutStatus).toBe('none')
})

test('while a cut-out is being made the thing is marked busy, and not after', async () => {
  const item = await thing()
  let finish: (image: StoredImage) => void = () => {}
  send.mockImplementation(() => new Promise((resolve) => (finish = resolve)))
  const seen: boolean[] = []
  const stop = subscribeWork(() => seen.push(getWork().busy.has(item.id)))
  const run = cutOutItem(item.id)
  expect(getWork().busy.has(item.id)).toBe(true)
  await vi.waitFor(() => expect(send).toHaveBeenCalled())
  finish(img(9, 'image/png'))
  await run
  stop()
  expect(getWork().busy.has(item.id)).toBe(false)
  expect(seen).toContain(true)
  expect(seen.at(-1)).toBe(false)
})

test('a server that is off leaves the photo and the waiting mark as they were', async () => {
  const item = await thing()
  send.mockRejectedValue(new CutoutError('offline'))
  expect(await codeOf(cutOutItem(item.id))).toBe('offline')
  expect((await getItem(item.id))?.cutoutStatus).toBe('pending')
  expect((await getPhotos(item.id))?.cutout).toBeUndefined()
  expect(getWork().busy.size).toBe(0)
})

test('a photo the server cannot handle is marked failed and keeps its original', async () => {
  const item = await thing()
  send.mockRejectedValue(new CutoutError('photo'))
  expect(await codeOf(cutOutItem(item.id))).toBe('photo')
  expect((await getItem(item.id))?.cutoutStatus).toBe('failed')
  expect(bytesOf((await getPhotos(item.id))?.photo)).toEqual([1, 1, 1])
})

test('an answer the phone cannot read as a picture counts as a server failure', async () => {
  const item = await thing()
  send.mockResolvedValue(img(9, 'image/png'))
  vi.mocked(media.finish).mockRejectedValue(new Error('decode'))
  expect(await codeOf(cutOutItem(item.id))).toBe('server')
  expect((await getPhotos(item.id))?.cutout).toBeUndefined()
})

test('without a key nothing is sent', async () => {
  const item = await thing()
  await patchSettings({ serverKey: undefined })
  expect(await codeOf(cutOutItem(item.id))).toBe('key')
  expect(send).not.toHaveBeenCalled()
})

test('a thing deleted meanwhile is simply skipped', async () => {
  const item = await thing()
  send.mockImplementation(async () => {
    await deleteItemForever(item.id)
    return img(9, 'image/png')
  })
  await expect(cutOutItem(item.id)).resolves.toBeUndefined()
  expect(await getPhotos(item.id)).toBeUndefined()
  await expect(cutOutItem('no-such-thing')).resolves.toBeUndefined()
})

test('photos are sent one at a time, and the same thing is not sent twice at once', async () => {
  const a = await thing()
  const b = await thing()
  let inside = 0
  let most = 0
  send.mockImplementation(async () => {
    inside++
    most = Math.max(most, inside)
    await new Promise((done) => setTimeout(done, 10))
    inside--
    return img(9, 'image/png')
  })
  await Promise.all([cutOutItem(a.id), cutOutItem(b.id), cutOutItem(a.id)])
  expect(most).toBe(1)
  expect(send).toHaveBeenCalledTimes(2)
})

test('"cut out all" does every active thing without a cut-out, oldest first, and counts', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(1000)
  const old = await addItem({ typeId: 'a' }, img(1), img(2))
  vi.setSystemTime(2000)
  const done = await addItem({ typeId: 'b' }, img(2), img(2))
  vi.setSystemTime(3000)
  const thrown = await addItem({ typeId: 'c' }, img(3), img(2))
  vi.setSystemTime(4000)
  const fresh = await addItem({ typeId: 'd' }, img(4), img(2))
  vi.useRealTimers()
  await setCutout(done.id, img(5), img(6))
  await discardItem(thrown.id)
  send.mockResolvedValue(img(9, 'image/png'))

  startBulk()
  expect(getWork().bulk).toMatchObject({ running: true })
  await whenWorkIdle()
  expect(send.mock.calls.map((call) => bytesOf(call[2])[0])).toEqual([1, 4])
  expect(getWork().bulk).toEqual({ running: false, total: 2, done: 2, failed: 0 })
  expect((await getItem(old.id))?.cutoutStatus).toBe('done')
  expect((await getItem(fresh.id))?.cutoutStatus).toBe('done')
})

test('in "cut out all" a bad photo is counted and the rest go on', async () => {
  await thing()
  await thing()
  await thing()
  send.mockResolvedValueOnce(img(9, 'image/png')).mockRejectedValueOnce(new CutoutError('photo')).mockResolvedValueOnce(img(9, 'image/png'))
  startBulk()
  await whenWorkIdle()
  expect(getWork().bulk).toEqual({ running: false, total: 3, done: 2, failed: 1 })
})

test('in "cut out all" a server that stops answering ends the run with the reason', async () => {
  await thing()
  await thing()
  await thing()
  send.mockResolvedValueOnce(img(9, 'image/png')).mockRejectedValue(new CutoutError('offline'))
  startBulk()
  await whenWorkIdle()
  expect(getWork().bulk).toEqual({ running: false, total: 3, done: 1, failed: 0, error: 'offline' })
  expect(send).toHaveBeenCalledTimes(2)
})

test('"cut out all" can be stopped; the thing in hand is finished, the rest wait', async () => {
  await thing()
  await thing()
  await thing()
  send.mockImplementation(async () => {
    stopBulk()
    return img(9, 'image/png')
  })
  startBulk()
  await whenWorkIdle()
  expect(send).toHaveBeenCalledTimes(1)
  expect(getWork().bulk).toEqual({ running: false, total: 3, done: 1, failed: 0, stopped: true })
})

test('a second "cut out all" while one runs changes nothing', async () => {
  await thing()
  send.mockResolvedValue(img(9, 'image/png'))
  startBulk()
  startBulk()
  await whenWorkIdle()
  expect(send).toHaveBeenCalledTimes(1)
})
