import { beforeEach, expect, test, vi } from 'vitest'
import { bytesOf, img, resetDb } from '../test/db'
import { db, StorageFullError } from './db'
import {
  addItem,
  deleteItemForever,
  discardItem,
  getItem,
  getPhotos,
  getThumb,
  listItems,
  listWithoutCutout,
  restoreItem,
  setCutout,
  setCutoutStatus,
  updateItem,
} from './items'
import { getSettings, patchSettings } from './settings'

beforeEach(resetDb)

test('addItem stores item and photos', async () => {
  const item = await addItem({ typeId: 'jeans' }, img(1), img(2))
  const stored = await getItem(item.id)
  expect(stored).toMatchObject({ typeId: 'jeans', state: 'active', seasons: [], showOriginal: false })
  const photos = await getPhotos(item.id)
  expect(bytesOf(photos?.photo)).toEqual([1, 1, 1])
  expect(bytesOf(photos?.thumb)).toEqual([2, 2, 2])
})

test('addItem keeps the optional fields it is given', async () => {
  const item = await addItem(
    { typeId: 'coat', purpose: 'out', colour: 'blue', size: 'L', seasons: ['winter'], comment: 'теплий' },
    img(1),
    img(2),
  )
  expect(await getItem(item.id)).toMatchObject({
    purpose: 'out',
    colour: 'blue',
    size: 'L',
    seasons: ['winter'],
    comment: 'теплий',
  })
})

test('a new thing waits for a cut-out only when there is a server to ask', async () => {
  const withoutServer = await addItem({ typeId: 'jeans' }, img(1), img(2))
  expect(withoutServer.cutoutStatus).toBe('none')
  await patchSettings({ serverKey: 'k' })
  const withServer = await addItem({ typeId: 'jeans' }, img(1), img(2))
  expect(withServer.cutoutStatus).toBe('pending')
})

test('addItem remembers recents, place, purpose', async () => {
  for (const typeId of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'b']) {
    await addItem({ typeId, placeId: 'p1', purpose: 'home' }, img(1), img(2))
  }
  const s = await getSettings()
  expect(s.recentTypeIds).toEqual(['b', 'g', 'f', 'e', 'd', 'c'])
  expect(s.lastPlaceId).toBe('p1')
  expect(s.lastPurpose).toBe('home')
})

test('listItems is newest first and by state', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(1000)
  const first = await addItem({ typeId: 'a' }, img(1), img(2))
  vi.setSystemTime(2000)
  const second = await addItem({ typeId: 'b' }, img(1), img(2))
  vi.setSystemTime(3000)
  const third = await addItem({ typeId: 'c' }, img(1), img(2))
  await discardItem(second.id)
  vi.useRealTimers()
  expect((await listItems('active')).map((i) => i.id)).toEqual([third.id, first.id])
  expect((await listItems('discarded')).map((i) => i.id)).toEqual([second.id])
})

test('discard then restore', async () => {
  const item = await addItem({ typeId: 'a' }, img(1), img(2))
  await discardItem(item.id)
  const discarded = await getItem(item.id)
  expect(discarded?.state).toBe('discarded')
  expect(discarded?.discardedAt).toBeTypeOf('number')
  await restoreItem(item.id)
  const restored = await getItem(item.id)
  expect(restored?.state).toBe('active')
  expect(restored?.discardedAt).toBeUndefined()
})

test('updateItem changes fields and can clear an optional one', async () => {
  const item = await addItem({ typeId: 'a', comment: 'x', size: 'M' }, img(1), img(2))
  await updateItem(item.id, { typeId: 'b', comment: undefined, showOriginal: true })
  const updated = await getItem(item.id)
  expect(updated).toMatchObject({ typeId: 'b', size: 'M', showOriginal: true })
  expect(updated?.comment).toBeUndefined()
})

test('deleteItemForever removes item and photos', async () => {
  const item = await addItem({ typeId: 'a' }, img(1), img(2))
  await deleteItemForever(item.id)
  expect(await getItem(item.id)).toBeUndefined()
  expect(await getPhotos(item.id)).toBeUndefined()
})

test('getThumb prefers the cut-out', async () => {
  const item = await addItem({ typeId: 'a' }, img(1), img(2))
  expect(bytesOf(await getThumb(item.id))).toEqual([2, 2, 2])
  await setCutout(item.id, img(3), img(4))
  expect((await getItem(item.id))?.cutoutStatus).toBe('done')
  expect(bytesOf(await getThumb(item.id))).toEqual([4, 4, 4])
  await updateItem(item.id, { showOriginal: true })
  expect(bytesOf(await getThumb(item.id))).toEqual([2, 2, 2])
})

test('listWithoutCutout returns the active things that wait for a cut-out, oldest first, without the refused ones', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(1000)
  const first = await addItem({ typeId: 'a' }, img(1), img(2))
  vi.setSystemTime(2000)
  const second = await addItem({ typeId: 'b' }, img(1), img(2))
  vi.setSystemTime(3000)
  const third = await addItem({ typeId: 'c' }, img(1), img(2))
  vi.useRealTimers()
  const fourth = await addItem({ typeId: 'd' }, img(1), img(2))
  const fifth = await addItem({ typeId: 'e' }, img(1), img(2))
  await setCutoutStatus(second.id, 'none')
  await setCutout(third.id, img(3), img(4))
  await discardItem(fourth.id)
  await setCutoutStatus(fifth.id, 'failed')
  expect((await listWithoutCutout()).map((i) => i.id)).toEqual([first.id, second.id])
})

test('setCutout on a thing deleted meanwhile does nothing', async () => {
  const item = await addItem({ typeId: 'a' }, img(1), img(2))
  await deleteItemForever(item.id)
  await setCutout(item.id, img(3), img(4))
  expect(await getPhotos(item.id)).toBeUndefined()
})

test('writes touch lastChangeAt', async () => {
  expect((await getSettings()).lastChangeAt).toBeUndefined()
  const item = await addItem({ typeId: 'a' }, img(1), img(2))
  const afterAdd = (await getSettings()).lastChangeAt
  expect(afterAdd).toBeTypeOf('number')
  await patchSettings({ lastChangeAt: 1 })
  await discardItem(item.id)
  expect((await getSettings()).lastChangeAt).toBeGreaterThan(1)
})

test('quota error becomes StorageFullError and writes nothing', async () => {
  vi.spyOn(db.photos, 'add').mockImplementation(() => {
    throw new DOMException('full', 'QuotaExceededError')
  })
  await expect(addItem({ typeId: 'a' }, img(1), img(2))).rejects.toBeInstanceOf(StorageFullError)
  expect(await db.items.count()).toBe(0)
  expect((await getSettings()).recentTypeIds).toEqual([])
})
