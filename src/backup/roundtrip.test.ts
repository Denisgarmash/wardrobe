import { beforeEach, expect, test } from 'vitest'
import { addCustomType, listCustomTypes } from '../db/customTypes'
import { db } from '../db/db'
import { addItem, discardItem, getPhotos, listItems, setCutout } from '../db/items'
import { addPlace, listPlaces } from '../db/places'
import { getSettings, patchSettings } from '../db/settings'
import type { Item } from '../domain/types'
import { bytesOf, img, resetDb } from '../test/db'
import { exportWardrobe } from './export'
import { BackupImportError, importWardrobe, readBackupSummary } from './import'

beforeEach(async () => {
  await resetDb()
  await patchSettings({ kind: 'men', theme: 'dark', bgRemoval: false })
})

async function seed() {
  const place = await addPlace('Комод')
  const type = await addCustomType('Припинда')
  const jeans = await addItem({ typeId: 'jeans', placeId: place.id, comment: 'улюблені' }, img(1), img(2))
  const own = await addItem({ typeId: type.id, seasons: ['winter'] }, img(3, 'image/jpeg'), img(4))
  const gone = await addItem({ typeId: 'coat' }, img(5), img(6))
  await setCutout(jeans.id, img(7, 'image/png'), img(8))
  await discardItem(gone.id)
  return { place, type, jeans, own, gone }
}

async function snapshot() {
  return {
    items: await db.items.orderBy('id').toArray(),
    places: await listPlaces(),
    types: await listCustomTypes(),
  }
}

async function expectError(run: Promise<unknown>, code: string) {
  const error = await run.then(
    () => undefined,
    (e: unknown) => e,
  )
  expect(error).toBeInstanceOf(BackupImportError)
  expect((error as BackupImportError).code).toBe(code)
}

test('export then import into an empty database restores everything', async () => {
  const { jeans, own } = await seed()
  const before = await snapshot()
  const file = await exportWardrobe()

  await resetDb()
  expect(await readBackupSummary(file)).toEqual({ itemCount: 3 })
  await importWardrobe(file)

  expect(await snapshot()).toEqual(before)
  expect(await listItems('discarded')).toHaveLength(1)
  const jeansPhotos = await getPhotos(jeans.id)
  expect(bytesOf(jeansPhotos?.photo)).toEqual([1, 1, 1])
  expect(bytesOf(jeansPhotos?.thumb)).toEqual([2, 2, 2])
  expect(bytesOf(jeansPhotos?.cutout)).toEqual([7, 7, 7])
  expect(jeansPhotos?.cutout?.mime).toBe('image/png')
  expect(bytesOf(jeansPhotos?.cutoutThumb)).toEqual([8, 8, 8])
  const ownPhotos = await getPhotos(own.id)
  expect(ownPhotos?.photo.mime).toBe('image/jpeg')
  expect(ownPhotos?.cutout).toBeUndefined()
  expect(await getSettings()).toMatchObject({ kind: 'men', theme: 'dark', bgRemoval: false })
  expect(await db.importPhotos.count()).toBe(0)
})

test('import replaces the current wardrobe', async () => {
  await seed()
  const file = await exportWardrobe()
  await resetDb()
  await patchSettings({ kind: 'women' })
  const other = await addItem({ typeId: 'dress' }, img(9), img(9))
  await addPlace('Балкон')

  await importWardrobe(file)

  const ids = (await db.items.toArray()).map((i) => i.id)
  expect(ids).toHaveLength(3)
  expect(ids).not.toContain(other.id)
  expect(await getPhotos(other.id)).toBeUndefined()
  expect((await listPlaces()).map((p) => p.name)).toEqual(['Комод'])
  expect((await getSettings()).kind).toBe('men')
})

test('import of a text file fails with not-a-backup and changes nothing', async () => {
  await seed()
  const before = await snapshot()
  const file = new Blob(['це не архів, а просто текст'.repeat(20)])
  expect(await readBackupSummary(file)).toEqual({ error: 'not-a-backup' })
  await expectError(importWardrobe(file), 'not-a-backup')
  expect(await snapshot()).toEqual(before)
})

test('import of a truncated zip fails with corrupt and changes nothing', async () => {
  await seed()
  const before = await snapshot()
  const full = await exportWardrobe()
  const truncated = full.slice(0, Math.floor(full.size * 0.6))
  expect(await readBackupSummary(truncated)).toEqual({ error: 'corrupt' })
  await expectError(importWardrobe(truncated), 'corrupt')
  expect(await snapshot()).toEqual(before)
  expect(await db.importPhotos.count()).toBe(0)
})

test('export records the backup and clears the unsaved mark; a later change sets it again', async () => {
  await seed()
  expect((await getSettings()).unsavedSince).toBeTypeOf('number')
  const before = Date.now()
  await exportWardrobe()
  const afterExport = await getSettings()
  expect(afterExport.lastExportAt).toBeGreaterThanOrEqual(before)
  expect(afterExport.unsavedSince).toBeUndefined()
  await addPlace('Балкон')
  expect((await getSettings()).unsavedSince).toBeTypeOf('number')
})

test('import leaves no unsaved mark', async () => {
  await seed()
  const file = await exportWardrobe()
  await addPlace('Балкон')
  await importWardrobe(file)
  expect((await getSettings()).unsavedSince).toBeUndefined()
})

test('export reports progress', async () => {
  await seed()
  const seen: [number, number][] = []
  await exportWardrobe((done, total) => seen.push([done, total]))
  expect(seen.at(-1)).toEqual([3, 3])
})

test('1,000 small things round-trip', async () => {
  const items: Item[] = Array.from({ length: 1000 }, (_, i) => ({
    id: `item-${String(i).padStart(4, '0')}`,
    typeId: 'jeans',
    seasons: [],
    state: 'active',
    cutoutStatus: 'none',
    showOriginal: false,
    createdAt: i,
    updatedAt: i,
  }))
  await db.items.bulkAdd(items)
  await db.photos.bulkAdd(items.map((item, i) => ({ itemId: item.id, photo: img(i % 250), thumb: img(1) })))
  const file = await exportWardrobe()
  await resetDb()
  await importWardrobe(file)
  expect(await db.items.count()).toBe(1000)
  expect(await db.photos.count()).toBe(1000)
  expect(bytesOf((await getPhotos('item-0777'))?.photo)).toEqual([27, 27, 27])
}, 60_000)
