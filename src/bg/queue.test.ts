import { beforeEach, expect, test, vi } from 'vitest'
import { addItem, deleteItemForever, getItem, getPhotos } from '../db/items'
import { getSettings, patchSettings } from '../db/settings'
import type { StoredImage } from '../domain/types'
import { bytesOf, img, resetDb } from '../test/db'
import { startQueue, type Flight, type Remover } from './queue'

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

test('a forced kick tries again after giving up, starting with the things that failed', async () => {
  for (let n = 1; n <= 5; n++) await addAt(n * 1000, n)
  const { remover, calls } = fakeRemover([1, 2, 3, 4, 5])
  const queue = startQueue(remover, thumb)
  await queue.whenIdle()
  expect(calls).toEqual([1, 2, 3])
  queue.kick(true)
  await queue.whenIdle()
  expect(calls).toEqual([1, 2, 3, 1, 2, 3])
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

test('failures that end in giving up do not use up a thing’s attempts', async () => {
  const items = []
  for (let n = 1; n <= 4; n++) items.push(await addAt(n * 1000, n))
  // Five starts with nothing working, as on a phone with no signal.
  for (let start = 0; start < 5; start++) {
    const broken = fakeRemover([1, 2, 3, 4])
    await startQueue(broken.remover, thumb).whenIdle()
    expect(broken.calls).toEqual([1, 2, 3])
  }
  expect((await getItem(items[0].id))?.cutoutAttempts ?? 0).toBe(0)
  // The signal is back: everything gets its cut-out.
  await startQueue(fakeRemover().remover, thumb).whenIdle()
  for (const item of items) expect((await getItem(item.id))?.cutoutStatus).toBe('done')
})

test('a failure while offline is not held against the thing', async () => {
  const item = await addAt(1000, 1)
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  const broken = fakeRemover([1])
  await startQueue(broken.remover, thumb).whenIdle()
  expect(broken.calls).toEqual([1])
  expect((await getItem(item.id))?.cutoutAttempts ?? 0).toBe(0)
})

test('a forced kick puts failed things back in line', async () => {
  const item = await addAt(1000, 1)
  let broken = true
  const remover: Remover = {
    async remove() {
      if (broken) throw new Error('boom')
      return img(9)
    },
  }
  const queue = startQueue(remover, thumb)
  await queue.whenIdle()
  expect((await getItem(item.id))?.cutoutStatus).toBe('failed')
  broken = false
  queue.kick()
  await queue.whenIdle()
  expect((await getItem(item.id))?.cutoutStatus).toBe('failed')
  queue.kick(true)
  await queue.whenIdle()
  expect((await getItem(item.id))?.cutoutStatus).toBe('done')
})

test('stop during a run finishes the thing in hand and takes no more', async () => {
  await addAt(1000, 1)
  await addAt(2000, 2)
  const calls: number[] = []
  const queue = startQueue(
    {
      async remove(photo) {
        calls.push(new Uint8Array(photo.bytes)[0])
        queue.stop()
        return img(9)
      },
    },
    thumb,
  )
  await queue.whenIdle()
  expect(calls).toEqual([1])
})

test('a thing deleted while its cut-out is being made is not brought back, and the next one is processed', async () => {
  const gone = await addAt(1000, 1)
  const kept = await addAt(2000, 2)
  const remover: Remover = {
    async remove(photo) {
      if (new Uint8Array(photo.bytes)[0] === 1) await deleteItemForever(gone.id)
      return img(9)
    },
  }
  await startQueue(remover, thumb).whenIdle()
  expect(await getItem(gone.id)).toBeUndefined()
  expect(await getPhotos(gone.id)).toBeUndefined()
  expect((await getItem(kept.id))?.cutoutStatus).toBe('done')
})

/** Stands in for the note the browser keeps about the thing in hand. */
function fakeFlight(crashedOn?: string) {
  const log: string[] = []
  const flight: Flight = {
    begin: (id) => void log.push(`begin ${id}`),
    end: () => void log.push('end'),
    crashed: async () => crashedOn,
  }
  return { flight, log }
}

test('the thing in hand is noted while it is worked on and the note is cleared after', async () => {
  const good = await addAt(1000, 1)
  const bad = await addAt(2000, 2)
  const { flight, log } = fakeFlight()
  await startQueue(fakeRemover([2]).remover, thumb, flight).whenIdle()
  expect(log).toEqual([`begin ${good.id}`, 'end', `begin ${bad.id}`, 'end'])
})

test('after the app died in the middle of a cut-out, the next start does not go straight back to it', async () => {
  const first = await addAt(1000, 1)
  await addAt(2000, 2)
  const died = fakeRemover()
  await startQueue(died.remover, thumb, fakeFlight(first.id).flight).whenIdle()
  expect(died.calls).toEqual([])
  expect((await getItem(first.id))?.cutoutStatus).toBe('failed')
  expect((await getItem(first.id))?.cutoutAttempts).toBe(1)
  expect((await getSettings()).cutoutDeaths).toBe(1)

  // The start after that is an ordinary one, and a success clears the count.
  const next = fakeRemover()
  await startQueue(next.remover, thumb, fakeFlight().flight).whenIdle()
  expect(next.calls).toEqual([1, 2])
  expect((await getSettings()).cutoutDeaths).toBe(0)
})

test('three deaths in a row switch removal off and leave a note for the user', async () => {
  const item = await addAt(1000, 1)
  await patchSettings({ cutoutDeaths: 2 })
  const { remover, calls } = fakeRemover()
  await startQueue(remover, thumb, fakeFlight(item.id).flight).whenIdle()
  expect(calls).toEqual([])
  const settings = await getSettings()
  expect(settings.bgRemoval).toBe(false)
  expect(settings.bgAutoDisabled).toBe(true)
})
