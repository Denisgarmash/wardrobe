import { strToU8, zipSync } from 'fflate'
import { beforeEach, expect, test, vi } from 'vitest'
import { addCustomType, listCustomTypes } from '../db/customTypes'
import { db, StorageFullError } from '../db/db'
import { addItem, discardItem, getPhotos, listItems, setCutout } from '../db/items'
import { addPlace, listPlaces } from '../db/places'
import { getSettings, patchSettings } from '../db/settings'
import type { Item } from '../domain/types'
import { bytesOf, img, resetDb } from '../test/db'
import { exportWardrobe, recordExport } from './export'
import { BACKUP_FORMAT, BACKUP_VERSION } from './format'
import { BackupImportError, clearImportLeftovers, importWardrobe, readBackupSummary } from './import'

beforeEach(async () => {
  await resetDb()
  await patchSettings({ kind: 'men', theme: 'dark' })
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
  expect(await getSettings()).toMatchObject({ kind: 'men', theme: 'dark' })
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

test('recording an export clears the unsaved mark; a later change sets it again', async () => {
  await seed()
  expect((await getSettings()).unsavedSince).toBeTypeOf('number')
  const before = Date.now()
  await exportWardrobe()
  expect((await getSettings()).unsavedSince).toBeTypeOf('number')
  await recordExport()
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

test('a full disk during import leaves the wardrobe as it was', async () => {
  await seed()
  const file = await exportWardrobe()
  await addPlace('Балкон')
  const before = await snapshot()
  vi.spyOn(db.importPhotos, 'put').mockImplementation(() => {
    throw new DOMException('full', 'QuotaExceededError')
  })
  await expect(importWardrobe(file)).rejects.toBeInstanceOf(StorageFullError)
  vi.restoreAllMocks()
  expect(await snapshot()).toEqual(before)
  expect(await db.importPhotos.count()).toBe(0)
})

/** A hand-made backup: valid zip, valid shape, with whatever manifest and items the test wants. */
function craftedBackup(
  version: number,
  itemIds: string[],
  { cutoutStatus = 'none', settings = { kind: 'men', theme: 'auto', bgRemoval: false } as object } = {},
): Blob {
  const items = itemIds.map((id) => ({
    id,
    typeId: 'jeans',
    seasons: [],
    state: 'active',
    cutoutStatus,
    showOriginal: false,
    createdAt: 1,
    updatedAt: 1,
  }))
  const files: Record<string, Uint8Array> = {
    'manifest.json': strToU8(JSON.stringify({ format: BACKUP_FORMAT, version, exportedAt: 1, itemCount: items.length })),
    'data.json': strToU8(
      JSON.stringify({
        items,
        places: [],
        customTypes: [],
        settings,
        photoMimes: Object.fromEntries(itemIds.map((id) => [id, { photo: 'image/webp', thumb: 'image/webp' }])),
      }),
    ),
  }
  for (const id of new Set(itemIds)) {
    files[`photos/${id}/photo`] = new Uint8Array([1])
    files[`photos/${id}/thumb`] = new Uint8Array([2])
  }
  return new Blob([zipSync(files, { level: 0 })])
}

test('a hand-made backup of the current version imports', async () => {
  await importWardrobe(craftedBackup(BACKUP_VERSION, ['a', 'b']))
  expect(await db.items.count()).toBe(2)
})

test('things an old backup marks as given up on by the phone wait for the server after import', async () => {
  // A backup made when the phone cut out on its own says so by its settings.
  await importWardrobe(craftedBackup(BACKUP_VERSION, ['a'], { cutoutStatus: 'failed' }))
  expect((await db.items.get('a'))?.cutoutStatus).toBe('pending')
  // In a backup made since, the mark means the server refused the photo, and it stays.
  await importWardrobe(craftedBackup(BACKUP_VERSION, ['b'], { cutoutStatus: 'failed', settings: { kind: 'men', theme: 'auto' } }))
  expect((await db.items.get('b'))?.cutoutStatus).toBe('failed')
})

test('a backup from a newer version is refused and changes nothing', async () => {
  await seed()
  const before = await snapshot()
  const file = craftedBackup(BACKUP_VERSION + 1, ['a'])
  expect(await readBackupSummary(file)).toEqual({ error: 'newer-version' })
  await expectError(importWardrobe(file), 'newer-version')
  expect(await snapshot()).toEqual(before)
})

test('a backup with the same thing twice is refused and changes nothing', async () => {
  await seed()
  const before = await snapshot()
  await expectError(importWardrobe(craftedBackup(BACKUP_VERSION, ['a', 'a'])), 'corrupt')
  expect(await snapshot()).toEqual(before)
  expect(await db.photos.count()).toBe(3)
  expect(await db.importPhotos.count()).toBe(0)
})

test('a second import while one is running is refused and the first one completes', async () => {
  await seed()
  const file = await exportWardrobe()
  const count = await db.items.count()
  const first = importWardrobe(file)
  await expectError(importWardrobe(file), 'busy')
  await first
  expect(await db.items.count()).toBe(count)
  expect(await db.photos.count()).toBe(count)
  // The lock is released: the next import works.
  await importWardrobe(file)
})

test('photos left over from an import that was cut short are cleared at the next start', async () => {
  await db.importPhotos.put({ itemId: 'x', photo: img(1), thumb: img(2) })
  await clearImportLeftovers()
  expect(await db.importPhotos.count()).toBe(0)
})

test('photos that vanish from the holding table just before the swap abort the import', async () => {
  await seed()
  const file = await exportWardrobe()
  await addPlace('Балкон')
  const before = await snapshot()
  // Another tab clears the holding table at the last moment.
  const transaction = db.transaction.bind(db)
  vi.spyOn(db, 'transaction').mockImplementationOnce(((...args: Parameters<typeof db.transaction>) =>
    db.importPhotos.clear().then(() => transaction(...args))) as typeof db.transaction)
  await expectError(importWardrobe(file), 'corrupt')
  vi.restoreAllMocks()
  expect(await snapshot()).toEqual(before)
})
