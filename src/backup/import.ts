import { strFromU8 } from 'fflate'
import { db, StorageFullError, write } from '../db/db'
import { getSettings } from '../db/settings'
import type { ItemPhotos, StoredImage } from '../domain/types'
import {
  DATA_PATH,
  MANIFEST_PATH,
  PHOTO_KINDS,
  photoPath,
  validateBackup,
  type BackupData,
  type BackupError,
  type BackupManifest,
} from './format'
import { readZipDirectory, readZipEntry, type ZipEntry } from './zip'

export class BackupImportError extends Error {
  code: BackupError
  constructor(code: BackupError) {
    super(code)
    this.name = 'BackupImportError'
    this.code = code
  }
}

/** Far above what 1,000 things need; a file that claims more is not a wardrobe. */
const MAX_JSON_BYTES = 64 * 1024 * 1024
const MAX_PHOTO_BYTES = 32 * 1024 * 1024

/** One import at a time: two would share the holding table and swap in a mix. */
let importing = false

/** Clears photos left in the holding table by an import that was cut short. For the start of the app. */
export async function clearImportLeftovers(): Promise<void> {
  const clear = () => db.importPhotos.clear().catch(() => {})
  if (importing) return
  const locks = webLocks()
  if (!locks) return clear()
  // Another tab of the app may be in the middle of an import: then the table is not ours to clear.
  await locks.request(IMPORT_LOCK, { ifAvailable: true }, (lock) => (lock ? clear() : undefined))
}

const IMPORT_LOCK = 'wardrobe-import'
const webLocks = () => (typeof navigator === 'undefined' ? undefined : navigator.locks)

interface Opened {
  entries: Map<string, ZipEntry>
  manifest: BackupManifest
  data: BackupData
}

/** Reads and checks the file's table of contents and its two JSON entries. Touches nothing in the database. */
async function open(file: Blob): Promise<Opened | { error: BackupError }> {
  const directory = await readZipDirectory(file)
  if (!directory.ok) return { error: directory.reason === 'not-zip' ? 'not-a-backup' : 'corrupt' }
  const entries = new Map(directory.entries.map((e) => [e.name, e]))

  const json = async (path: string): Promise<unknown> => {
    const entry = entries.get(path)
    if (!entry) return undefined
    try {
      return JSON.parse(strFromU8(await readZipEntry(file, entry, MAX_JSON_BYTES)))
    } catch {
      return undefined
    }
  }
  const manifest = await json(MANIFEST_PATH)
  const data = await json(DATA_PATH)
  const error = validateBackup(manifest, data, new Set(entries.keys()))
  if (error) return { error }
  return { entries, manifest: manifest as BackupManifest, data: data as BackupData }
}

/** What the file holds, for the "replace N things with M" question. */
export async function readBackupSummary(file: Blob): Promise<{ itemCount: number } | { error: BackupError }> {
  const opened = await open(file)
  return 'error' in opened ? opened : { itemCount: opened.data.items.length }
}

/**
 * Replaces the wardrobe with the one in the file.
 *
 * The photos are first copied into a holding table. Only when every one of them has been read is the
 * live wardrobe swapped, in a single transaction, so a bad file or a full disk leaves it as it was.
 */
export async function importWardrobe(file: Blob, onProgress?: (done: number, total: number) => void): Promise<void> {
  if (importing) throw new BackupImportError('busy')
  importing = true
  try {
    const locks = webLocks()
    if (!locks) return await runImport(file, onProgress)
    // The lock covers the other tabs of the app, which the flag above cannot see.
    await locks.request(IMPORT_LOCK, { ifAvailable: true }, (lock) => {
      if (!lock) throw new BackupImportError('busy')
      return runImport(file, onProgress)
    })
  } finally {
    importing = false
  }
}

async function runImport(file: Blob, onProgress?: (done: number, total: number) => void): Promise<void> {
  const opened = await open(file)
  if ('error' in opened) throw new BackupImportError(opened.error)
  const { entries, manifest, data } = opened

  await db.importPhotos.clear()
  try {
    let done = 0
    for (const item of data.items) {
      const row: ItemPhotos = { itemId: item.id } as ItemPhotos
      for (const kind of PHOTO_KINDS) {
        const mime = data.photoMimes[item.id][kind]
        if (!mime) continue
        const bytes = await readZipEntry(file, entries.get(photoPath(item.id, kind))!, MAX_PHOTO_BYTES)
        row[kind] = { bytes: bytes.buffer, mime } satisfies StoredImage
      }
      await write(() => db.importPhotos.put(row))
      onProgress?.(++done, data.items.length)
    }

    await write(() =>
      db.transaction('rw', [db.items, db.photos, db.places, db.customTypes, db.settings, db.importPhotos], async () => {
        // Every photo must still be in the holding table: two things with the same id would have overwritten
        // each other, and another tab of the app may have cleared it. Throwing here leaves the wardrobe as it was.
        if ((await db.importPhotos.count()) !== data.items.length) throw new Error('staging-mismatch')
        const current = await getSettings()
        await Promise.all([db.items.clear(), db.photos.clear(), db.places.clear(), db.customTypes.clear()])
        // A backup from the time the phone cut out on its own (it still has that switch in its settings):
        // "failed" there means the phone gave up, which says nothing about the server.
        const fromPhoneEra = data.settings.bgRemoval !== undefined
        await db.items.bulkAdd(
          fromPhoneEra ? data.items.map((item) => (item.cutoutStatus === 'failed' ? { ...item, cutoutStatus: 'pending' as const } : item)) : data.items,
        )
        await db.places.bulkAdd(data.places)
        await db.customTypes.bulkAdd(data.customTypes)
        for (const itemId of await db.importPhotos.toCollection().primaryKeys()) {
          const row = await db.importPhotos.get(itemId)
          if (row) await db.photos.put(row)
        }
        await db.importPhotos.clear()
        await db.settings.put({
          ...current,
          kind: data.settings.kind ?? current.kind,
          theme: data.settings.theme ?? current.theme,
          recentTypeIds: [],
          lastPlaceId: undefined,
          lastExportAt: manifest.exportedAt,
          lastChangeAt: undefined,
          unsavedSince: undefined,
          reminderDismissedAt: undefined,
          key: 'app',
        })
      }),
    )
  } catch (e) {
    await db.importPhotos.clear().catch(() => {})
    if (e instanceof StorageFullError) throw e
    throw new BackupImportError('corrupt')
  }
}
