import { beforeEach, expect, test, vi } from 'vitest'
import { addItem, getItem, getPhotos } from '../db/items'
import { patchSettings } from '../db/settings'
import type { StoredImage } from '../domain/types'
import { bytesOf, img, resetDb } from '../test/db'
import { startQueue, type Remover } from './queue'

beforeEach(async () => {
  await resetDb()
  await patchSettings({ kind: 'men', bgRemoval: true, bgModelConsent: true })
})

/** A remover that answers with the photo's first byte plus 100, and records the order of calls. */
function fakeRemover(failOn: number[] = []) {
  const calls: number[] = []
  const remover: Remover = {
    async remove(photo: StoredImage) {
      const first = new Uint8Array(photo.bytes)[0]
      calls.push(first)
      if (failOn.includes(first)) throw new Error('boom')
      return img(first + 100, 'image/webp')
    },
  }
  return { remover, calls }
}

const thumb = async (cutout: StoredImage) => img(new Uint8Array(cutout.bytes)[0] + 1)

async function addAt(time: number, n: number) {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(time)
  const item = await addItem({ typeId: 'jeans' }, img(n), img(n))
  vi.useRealTimers()
  return item
}

test('processes pending things oldest first and stores the cut-out', async () => {
  const second = await addAt(2000, 2)
  const first = await addAt(1000, 1)
  const { remover, calls } = fakeRemover()
  const queue = startQueue(remover, thumb)
  await queue.whenIdle()
  expect(calls).toEqual([1, 2])
  expect((await getItem(first.id))?.cutoutStatus).toBe('done')
  const photos = await getPhotos(second.id)
  expect(bytesOf(photos?.cutout)).toEqual([102, 102, 102])
  expect(bytesOf(photos?.cutoutThumb)).toEqual([103, 103, 103])
  expect(bytesOf(photos?.photo)).toEqual([2, 2, 2])
})

test('a failing thing is marked failed and the next one is still processed', async () => {
  const bad = await addAt(1000, 1)
  const good = await addAt(2000, 2)
  const { remover } = fakeRemover([1])
  await startQueue(remover, thumb).whenIdle()
  expect((await getItem(bad.id))?.cutoutStatus).toBe('failed')
  expect((await getPhotos(bad.id))?.cutout).toBeUndefined()
  expect((await getItem(good.id))?.cutoutStatus).toBe('done')
})

test('three failures in a row stop the run and leave the rest for later', async () => {
  const items = []
  for (let n = 1; n <= 5; n++) items.push(await addAt(n * 1000, n))
  const { remover, calls } = fakeRemover([1, 2, 3, 4, 5])
  await startQueue(remover, thumb).whenIdle()
  expect(calls).toEqual([1, 2, 3])
  expect((await getItem(items[3].id))?.cutoutStatus).toBe('pending')
})

test('failed things are tried again on the next start', async () => {
  const item = await addAt(1000, 1)
  await startQueue(fakeRemover([1]).remover, thumb).whenIdle()
  expect((await getItem(item.id))?.cutoutStatus).toBe('failed')
  await startQueue(fakeRemover().remover, thumb).whenIdle()
  expect((await getItem(item.id))?.cutoutStatus).toBe('done')
})

test('does nothing without consent', async () => {
  await patchSettings({ bgModelConsent: false })
  const item = await addAt(1000, 1)
  const { remover, calls } = fakeRemover()
  await startQueue(remover, thumb).whenIdle()
  expect(calls).toEqual([])
  expect((await getItem(item.id))?.cutoutStatus).toBe('pending')
})

test('does nothing when the switch is off', async () => {
  const item = await addAt(1000, 1)
  await patchSettings({ bgRemoval: false })
  const { remover, calls } = fakeRemover()
  await startQueue(remover, thumb).whenIdle()
  expect(calls).toEqual([])
  expect((await getItem(item.id))?.cutoutStatus).toBe('pending')
})

test('resumes pending things on start', async () => {
  // The app was closed mid-work: one thing is still pending from the last session.
  const left = await addAt(1000, 1)
  const { remover } = fakeRemover()
  await startQueue(remover, thumb).whenIdle()
  expect((await getItem(left.id))?.cutoutStatus).toBe('done')
})

test('kick during a run picks up new things and never processes one twice', async () => {
  await addAt(1000, 1)
  const { remover, calls } = fakeRemover()
  const queue = startQueue(remover, thumb)
  queue.kick()
  await addAt(2000, 2)
  queue.kick()
  queue.kick()
  await queue.whenIdle()
  expect(calls).toEqual([1, 2])
})

test('a stopped queue does no more work', async () => {
  await addAt(1000, 1)
  const { remover, calls } = fakeRemover()
  const queue = startQueue(remover, thumb)
  queue.stop()
  await queue.whenIdle()
  queue.kick()
  await queue.whenIdle()
  expect(calls.length).toBeLessThanOrEqual(1)
})

test('after giving up, kicks do nothing until a new thing is added', async () => {
  for (let n = 1; n <= 5; n++) await addAt(n * 1000, n)
  const { remover, calls } = fakeRemover([1, 2, 3, 4, 5, 6])
  const queue = startQueue(remover, thumb)
  await queue.whenIdle()
  expect(calls).toEqual([1, 2, 3])
  queue.kick()
  queue.kick()
  await queue.whenIdle()
  expect(calls).toEqual([1, 2, 3])

  await addItem({ typeId: 'jeans' }, img(6), img(6))
  queue.kick()
  await queue.whenIdle()
  expect(calls.length).toBeGreaterThan(3)
})

test('a forced kick tries again after giving up', async () => {
  for (let n = 1; n <= 5; n++) await addAt(n * 1000, n)
  const { remover, calls } = fakeRemover([1, 2, 3, 4, 5])
  const queue = startQueue(remover, thumb)
  await queue.whenIdle()
  expect(calls).toEqual([1, 2, 3])
  queue.kick(true)
  await queue.whenIdle()
  expect(calls).toEqual([1, 2, 3, 4, 5])
})

test('a thing that failed three times is left alone on later starts', async () => {
  const item = await addAt(1000, 1)
  const calls: number[] = []
  for (let start = 0; start < 5; start++) {
    const fake = fakeRemover([1])
    await startQueue(fake.remover, thumb).whenIdle()
    calls.push(...fake.calls)
  }
  expect(calls).toEqual([1, 1, 1])
  expect((await getItem(item.id))?.cutoutStatus).toBe('failed')
})
