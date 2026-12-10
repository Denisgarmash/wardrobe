import { expect, test } from 'vitest'
import type { Item } from '../domain/types'
import { BACKUP_FORMAT, BACKUP_VERSION, photoPath, validateBackup, type BackupData } from './format'

const item: Item = {
  id: 'i1',
  typeId: 'jeans',
  seasons: [],
  state: 'active',
  cutoutStatus: 'none',
  showOriginal: false,
  createdAt: 1,
  updatedAt: 1,
}

const manifest = { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: 1, itemCount: 1 }
const data: BackupData = {
  items: [item],
  places: [],
  customTypes: [],
  settings: { kind: 'men', theme: 'auto', bgRemoval: true },
  photoMimes: { i1: { photo: 'image/webp', thumb: 'image/webp' } },
}
const paths = new Set([photoPath('i1', 'photo'), photoPath('i1', 'thumb')])

test('accepts a valid backup', () => {
  expect(validateBackup(manifest, data, paths)).toBeNull()
})

test('rejects a manifest with another format', () => {
  expect(validateBackup({ ...manifest, format: 'something' }, data, paths)).toBe('not-a-backup')
  expect(validateBackup(undefined, data, paths)).toBe('not-a-backup')
  expect(validateBackup('text', data, paths)).toBe('not-a-backup')
})

test('rejects a newer version', () => {
  expect(validateBackup({ ...manifest, version: BACKUP_VERSION + 1 }, data, paths)).toBe('newer-version')
})

test('rejects an item without its photo', () => {
  expect(validateBackup(manifest, data, new Set([photoPath('i1', 'thumb')]))).toBe('corrupt')
  expect(validateBackup(manifest, data, new Set())).toBe('corrupt')
})

test('rejects malformed data', () => {
  expect(validateBackup(manifest, undefined, paths)).toBe('corrupt')
  expect(validateBackup(manifest, { ...data, items: 'nope' }, paths)).toBe('corrupt')
  expect(validateBackup(manifest, { ...data, items: [{ id: 'i1' }] }, paths)).toBe('corrupt')
  expect(validateBackup(manifest, { ...data, photoMimes: {} }, paths)).toBe('corrupt')
  expect(validateBackup(manifest, { ...data, places: [{ id: 1 }] }, paths)).toBe('corrupt')
})

test('rejects a cut-out that is listed but missing from the file', () => {
  const withCutout = { ...data, photoMimes: { i1: { ...data.photoMimes.i1, cutout: 'image/png' } } }
  expect(validateBackup(manifest, withCutout, paths)).toBe('corrupt')
})
