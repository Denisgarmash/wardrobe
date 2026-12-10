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
