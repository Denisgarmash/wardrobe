import { strToU8, zipSync } from 'fflate'
import { expect, test } from 'vitest'
import { BACKUP_FORMAT, BACKUP_VERSION, validateBackup } from './format'
import { readZipDirectory, readZipEntry } from './zip'

const manifest = { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: 1, itemCount: 1 }
const item = { id: 'a', typeId: 'jeans', seasons: ['summer'], state: 'active', cutoutStatus: 'none', showOriginal: false, createdAt: 1, updatedAt: 1 }
const paths = new Set(['photos/a/photo', 'photos/a/thumb'])

function data(change: { item?: object; settings?: object; mimes?: object; place?: object } = {}) {
  return {
    items: [{ ...item, ...change.item }],
    places: change.place ? [change.place] : [],
    customTypes: [],
    settings: { kind: 'men', theme: 'auto', bgRemoval: false, ...change.settings },
    photoMimes: { a: { photo: 'image/webp', thumb: 'image/webp', ...change.mimes } },
  }
}

test('a well-formed backup passes', () => {
  expect(validateBackup(manifest, data(), paths)).toBeNull()
  expect(validateBackup(manifest, data({ item: { comment: 'ок', size: 'M', purpose: 'home', colour: 'red', placeId: 'p' } }), paths)).toBeNull()
})

test.each([
  ['a comment that is not text', { item: { comment: {} } }],
  ['a size that is not text', { item: { size: 5 } }],
  ['an unknown season', { item: { seasons: ['monsoon'] } }],
  ['an unknown purpose', { item: { purpose: 'party' } }],
  ['an unknown colour', { item: { colour: {} } }],
  ['a place id that is not text', { item: { placeId: 7 } }],
  ['an unknown cut-out state', { item: { cutoutStatus: 'maybe' } }],
  ['a picture that is not an image', { mimes: { photo: 'text/html' } }],
  ['an unknown theme', { settings: { theme: 'pink' } }],
  ['an unknown wardrobe kind', { settings: { kind: 'robots' } }],
  ['a place without a name', { place: { id: 'p', name: 5 } }],
])('%s makes the backup corrupt', (_name, change) => {
  expect(validateBackup(manifest, data(change), paths)).toBe('corrupt')
})

async function zipWith(bytes: Uint8Array, level: 0 | 9) {
  const file = new Blob([zipSync({ 'data.json': bytes }, { level })])
  const directory = await readZipDirectory(file)
  if (!directory.ok) throw new Error('not a zip')
  return { file, entry: directory.entries[0] }
}

test('an entry larger than the caller allows is not unpacked', async () => {
  const { file, entry } = await zipWith(new Uint8Array(200_000), 9)
  expect(entry.size).toBe(200_000)
  await expect(readZipEntry(file, entry, 100_000)).rejects.toThrow('zip-entry-too-large')
  expect((await readZipEntry(file, entry, 300_000)).length).toBe(200_000)
})

test('an entry that lies about its size never unpacks to more than it declared', async () => {
  const { file, entry } = await zipWith(new Uint8Array(5_000_000), 9)
  const lying = { ...entry, size: 1000 }
  const result = await readZipEntry(file, lying, 100_000).catch(() => new Uint8Array(0))
  expect(result.length).toBeLessThanOrEqual(1000)
})

test('a stored entry is read as it is', async () => {
  const { file, entry } = await zipWith(strToU8('hello'), 0)
  expect([...(await readZipEntry(file, entry, 100))]).toEqual([...strToU8('hello')])
})

test('a backup made before the checks were tightened still passes', () => {
  const old = {
    items: [
      {
        id: 'a', typeId: 'own:1', seasons: ['winter', 'summer'], state: 'discarded', discardedAt: 5, cutoutStatus: 'failed',
        cutoutAttempts: 3, showOriginal: true, createdAt: 1, updatedAt: 2, purpose: 'out', colour: 'black', placeId: 'p',
      },
    ],
    places: [{ id: 'p', name: 'Комод', createdAt: 1 }],
    customTypes: [{ id: 'own:1', name: 'Припинда', createdAt: 1 }],
    settings: { theme: 'dark', bgRemoval: true },
    photoMimes: { a: { photo: 'image/jpeg', thumb: 'image/webp', cutout: 'image/png', cutoutThumb: 'image/png' } },
  }
  const all = new Set(['photo', 'thumb', 'cutout', 'cutoutThumb'].map((kind) => `photos/a/${kind}`))
  expect(validateBackup(manifest, old, all)).toBeNull()
})

test('a colour name the app does not know makes the backup corrupt', () => {
  expect(validateBackup(manifest, data({ item: { colour: 'teal' } }), paths)).toBe('corrupt')
})

test('a stored entry whose length differs from what it declares is refused', async () => {
  const { file, entry } = await zipWith(strToU8('hello'), 0)
  await expect(readZipEntry(file, { ...entry, size: 3 }, 100)).rejects.toThrow('zip-entry')
})

test('a backup carries the backdrop chosen for a thing, and an unknown one is refused', () => {
  expect(validateBackup(manifest, data({ item: { backdrop: 'light' } }), paths)).toBeNull()
  expect(validateBackup(manifest, data({ item: { backdrop: 'pink' } }), paths)).not.toBeNull()
})

test('a backup with one of the newer colours passes', () => {
  expect(validateBackup(manifest, data({ item: { colour: 'navy' } }), paths)).toBeNull()
  expect(validateBackup(manifest, data({ item: { colour: 'multi' } }), paths)).toBeNull()
})
